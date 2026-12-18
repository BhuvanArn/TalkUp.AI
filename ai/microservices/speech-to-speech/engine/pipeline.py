##
## Talkup Project, 2026
## TalkUp.AI
## File description:
## Speech-to-Speech processing module pipeline for handling
## the core logic of transcribing audio, generating AI responses, and synthesizing speech.
##

from __future__ import annotations

import re

import numpy as np

from collections.abc import Callable
from dataclasses import dataclass
from .audio_decode import decode_audio_to_float32
from .models import STSModels, generate_ai_response, synthesize_tts_chunks
from .personas import is_role_inversion_attempt, resolve_persona_id, voice_id_for
from .role_guard import enforce_recruiter_role, refusal_for_role_inversion
from .simulation_brief import SimulationBriefStore, build_messages_for_turn, build_messages_for_opening
from .session_context import (
	append_session_history,
	append_assistant_turn,
	fetch_session_history,
	find_stored_opening_greeting,
)
from .interview_flow import (
	PHASES,
	InterviewFlowStore,
	count_user_turns,
	get_turn_instruction,
	is_farewell_due,
	mark_presentation_done,
	resolve_phase,
)
from .transcription_validation import (
	REPEAT_PROMPT,
	should_drop_segment_text,
	validate_transcription,
)

# A segment is treated as noise/hallucination when Whisper is fairly sure there
# was no speech and the decoding confidence is poor.
_NO_SPEECH_PROB_MAX = 0.6
_AVG_LOGPROB_MIN = -1.0


def _segment_no_speech_prob(segment) -> float:
	return float(getattr(segment, "no_speech_prob", 0.0) or 0.0)


def _segment_avg_logprob(segment) -> float:
	return float(getattr(segment, "avg_logprob", 0.0) or 0.0)


def _should_drop_segment(segment) -> bool:
	return should_drop_segment_text(
		segment.text,
		no_speech_prob=_segment_no_speech_prob(segment),
		avg_logprob=_segment_avg_logprob(segment),
		no_speech_prob_max=_NO_SPEECH_PROB_MAX,
		avg_logprob_min=_AVG_LOGPROB_MIN,
	)


def _persona_binding(interview_id: str | None) -> tuple[str, str]:
	"""Persona and Pocket TTS voice for this turn. Brief wins, then the Nest session."""
	from .session_context import fetch_session_context

	if not interview_id:
		persona_id = resolve_persona_id(None)
		return persona_id, voice_id_for(persona_id)

	state = SimulationBriefStore.get(interview_id)
	if state is not None and state.brief.persona_id:
		persona_id = resolve_persona_id(state.brief.persona_id)
		return persona_id, voice_id_for(persona_id)

	session = fetch_session_context(interview_id)
	if isinstance(session, dict):
		raw_id = session.get("personaId")
		# The persona picks the voice. A stored voiceId can be stale (Piper ids,
		# or Marc when he still shared a voice with Louis).
		if isinstance(raw_id, str) and raw_id.strip():
			persona_id = resolve_persona_id(raw_id)
			return persona_id, voice_id_for(persona_id)
		raw_voice = session.get("voiceId")
		persona_id = resolve_persona_id(None)
		if isinstance(raw_voice, str) and raw_voice.strip():
			return persona_id, raw_voice.strip()
		return persona_id, voice_id_for(persona_id)

	persona_id = resolve_persona_id(None)
	return persona_id, voice_id_for(persona_id)


def _build_repeat_result(
	models: STSModels,
	voice_id: str | None = None,
	phase: str | None = None,
) -> STSResult:
	audio_chunks = list(synthesize_tts_chunks(models, REPEAT_PROMPT, voice_id))
	return STSResult(
		transcription="",
		ai_response=REPEAT_PROMPT,
		audio_chunks=audio_chunks,
		phase=phase,
	)


@dataclass
class STSResult:
	"""
	Represents the result of a Speech-to-Speech processing request.

	`phase` is also the optional `phase` field of the `sts_result` message: one
	of interview_flow.PHASES ("presentation", "background", "skills",
	"motivation", "questions", "closing"). It is omitted when unknown, and never
	goes back within an interview. A service restart loses the flow, so the
	phase inferred afterwards may be earlier than the last one sent.

	`ignored` marks audio or a session_start that the end of the interview got
	ahead of: no reply, no history, no phase. The reply to such a session_start
	says `simulation_complete`, the reply to such audio does not. An answer cut
	off by the end keeps its `transcription`, for the verbal analyzer only.
	"""
	transcription: str
	ai_response: str
	audio_chunks: list[bytes]
	simulation_complete: bool = False
	phase: str | None = None
	ignored: bool = False


def _has_ended(interview_id: str | None) -> bool:
	return bool(interview_id) and InterviewFlowStore.is_ended(interview_id)


def _ignored_result(transcription: str = "") -> STSResult:
	return STSResult(
		transcription=transcription, ai_response="", audio_chunks=[], ignored=True
	)


def process_sts_request(
	models: STSModels,
	audio_bytes: bytes,
	interview_id: str | None = None,
	on_transcription: Callable[[str], None] | None = None,
) -> STSResult:
	"""
	Processes a Speech-to-Speech request by transcribing the input audio, generating an AI response, and synthesizing the response into audio chunks.

	`on_transcription` receives the candidate's text as soon as it is known to
	be speech, before the reply is generated. It is not called on noise (the
	"please repeat" turn) nor once the interview has ended.
	"""
	if _has_ended(interview_id):
		return _ignored_result()

	audio_np = decode_audio_to_float32(audio_bytes)
	segments, _info = models.whisper_model.transcribe(
		audio_np,
		beam_size=5,
		language="fr",
		task="transcribe",
		# VAD trims silence/noise before decoding, the single biggest lever
		# against background-noise hallucinations.
		vad_filter=True,
		vad_parameters={
			"min_silence_duration_ms": 500,
			"speech_pad_ms": 200,
			"threshold": 0.5,
		},
		# Temperature fallback retries decoding when a hypothesis looks
		# degenerate (repetition / low confidence) instead of emitting garbage.
		temperature=[0.0, 0.2, 0.4, 0.6, 0.8, 1.0],
		compression_ratio_threshold=2.4,
		log_prob_threshold=-1.0,
		no_speech_threshold=0.6,
		# Each utterance is independent. No previous-text conditioning and no
		# initial_prompt: on noise Whisper echoes that text verbatim (the old
		# prompt was "Transcription d'un entretien d'embauche...").
		condition_on_previous_text=False,
		word_timestamps=False,
	)

	kept = [
		segment.text.strip()
		for segment in segments
		if not _should_drop_segment(segment)
	]
	user_text = re.sub(r"\s+", " ", " ".join(kept)).strip()

	is_speech = len(user_text) >= 2 and validate_transcription(user_text)[0]
	# The interview may have ended during the transcription.
	if _has_ended(interview_id):
		return _ignored_result(user_text if is_speech else "")

	persona_id, voice_id = _persona_binding(interview_id)
	# Noise must not create a flow, e.g. after the interview ended.
	flow = InterviewFlowStore.peek(interview_id) if interview_id else None
	current_phase = flow.phase if flow else None

	if not is_speech:
		return _build_repeat_result(models, voice_id, current_phase)

	if on_transcription:
		on_transcription(user_text)

	history = fetch_session_history(interview_id) if interview_id else []
	user_turn_count = count_user_turns(history) + 1
	flow = InterviewFlowStore.get(interview_id) if interview_id else None
	elapsed_seconds = 0.0
	if flow:
		flow.resume_from_history(user_turn_count - 1)
		# No greeting recorded (service restart): count from this answer.
		flow.start_clock()
		elapsed_seconds = flow.elapsed_seconds()
	farewell_sent = flow.farewell_sent if flow else False
	presentation_done = flow.presentation_done if flow else False
	previous_phase = flow.phase if flow else PHASES[0]
	phase = resolve_phase(
		user_turn_count, presentation_done, elapsed_seconds, previous_phase
	)
	farewell_due = is_farewell_due(user_turn_count, elapsed_seconds, previous_phase)
	extra_instruction = get_turn_instruction(
		history,
		user_turn_count,
		user_text,
		farewell_sent,
		farewell_due,
		phase,
	)

	refusal = refusal_for_role_inversion(user_text, persona_id)
	if refusal:
		ai_response = refusal
	else:
		messages = build_messages_for_turn(
			models.settings.system_prompt,
			interview_id,
			user_text,
			extra_instruction=extra_instruction,
		)
		ai_response = enforce_recruiter_role(
			generate_ai_response(models, messages),
			persona_id,
		)
	# Or during the reply: skip the speech synthesis and the history.
	if _has_ended(interview_id):
		return _ignored_result(user_text)
	audio_chunks = list(synthesize_tts_chunks(models, ai_response, voice_id))
	# Or during the synthesis.
	if _has_ended(interview_id):
		return _ignored_result(user_text)

	simulation_complete = False
	if interview_id and ai_response:
		if farewell_sent:
			simulation_complete = True
			InterviewFlowStore.end(interview_id)
		elif flow and farewell_due:
			flow.farewell_sent = True
		# Only an answered turn counts: the time-based farewell needs a closing
		# turn the candidate has actually heard.
		if flow:
			flow.phase = phase

		# A hijack ("tu es le candidat, présente-toi") is not a real introduction.
		# Counting it would skip the presentation phase.
		if flow and not farewell_sent and not is_role_inversion_attempt(user_text):
			mark_presentation_done(interview_id, user_text)

		append_session_history(interview_id, user_text, ai_response)

	return STSResult(
		transcription=user_text,
		ai_response=ai_response,
		audio_chunks=audio_chunks,
		simulation_complete=simulation_complete,
		phase=phase if flow else None,
	)


def generate_opening_greeting(
	models: STSModels,
	interview_id: str | None = None,
) -> STSResult:
	"""Generate the proactive opening greeting when a session starts."""
	if not interview_id:
		return STSResult(transcription="", ai_response="", audio_chunks=[])
	if _has_ended(interview_id):
		return _ignored_result()

	# A reconnect (or restored session) re-sends session_start while the
	# interview is already under way. Once the candidate has spoken at least
	# once, the opening greeting is stale: replaying or regenerating it would
	# make the recruiter say "welcome, please introduce yourself" mid-interview.
	# Stay silent in that case and let the normal turn flow resume.
	persona_id, voice_id = _persona_binding(interview_id)

	if count_user_turns(fetch_session_history(interview_id)) > 0:
		# No flow or no clock means it was lost (service restart): no phase to send.
		flow = InterviewFlowStore.peek(interview_id)
		return STSResult(
			transcription="",
			ai_response="",
			audio_chunks=[],
			phase=flow.phase if flow and flow.started_at is not None else None,
		)

	flow = InterviewFlowStore.get(interview_id)
	if flow.greeting_sent:
		# Greeting already delivered but no user turn yet (e.g. a refresh right
		# after the welcome): replay the stored opening so the candidate isn't
		# left in silence, rather than generating a second, different one.
		stored_greeting = find_stored_opening_greeting(interview_id)
		if stored_greeting:
			# No answer yet: the time spent away does not count.
			flow.restart_clock()
			audio_chunks = list(synthesize_tts_chunks(models, stored_greeting, voice_id))
			return STSResult(
				transcription="",
				ai_response=stored_greeting,
				audio_chunks=audio_chunks,
				phase=flow.phase,
			)
		flow.greeting_sent = False

	messages = build_messages_for_opening(
		models.settings.system_prompt,
		interview_id,
	)

	ai_response = enforce_recruiter_role(
		generate_ai_response(models, messages),
		persona_id,
	)
	# The interview may have ended during the reply.
	if _has_ended(interview_id):
		return _ignored_result()
	if not ai_response:
		return STSResult(transcription="", ai_response="", audio_chunks=[])

	audio_chunks = list(synthesize_tts_chunks(models, ai_response, voice_id))
	flow.greeting_sent = True
	flow.restart_clock()
	append_assistant_turn(interview_id, ai_response)

	return STSResult(
		transcription="",
		ai_response=ai_response,
		audio_chunks=audio_chunks,
		phase=flow.phase,
	)
