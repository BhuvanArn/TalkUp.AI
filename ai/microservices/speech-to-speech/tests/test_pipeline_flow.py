##
## Talkup Project, 2026
## TalkUp.AI
## Interview flow wiring in the pipeline, with the models stubbed.
##

from __future__ import annotations

import asyncio
import base64
import importlib
import json
import sys
from types import ModuleType, SimpleNamespace

import pytest

from engine import session_context
from engine.interview_flow import InterviewFlowStore
from engine.transcription_validation import REPEAT_PROMPT
from engine.turn_cancel import TurnCancels
from engine.ws_auth import WsSessionClaims

INTERVIEW_ID = "int-pipeline"
GREETING = "Bonjour, pourriez-vous vous presenter ?"


class FakeClock:
	def __init__(self) -> None:
		self.now = 1000.0

	def __call__(self) -> float:
		return self.now


def _stub_module(monkeypatch: pytest.MonkeyPatch, name: str, **attributes) -> None:
	module = ModuleType(name)
	module.__dict__.update(attributes)
	monkeypatch.setitem(sys.modules, name, module)


@pytest.fixture
def pipeline(monkeypatch: pytest.MonkeyPatch):
	"""engine.pipeline without torch, whisper, pocket-tts or pydub."""
	_stub_module(
		monkeypatch,
		"engine.models",
		STSModels=object,
		load_models=lambda settings: None,
		stream_ai_sentences=lambda models, messages: iter(["Tres bien, continuez."]),
		synthesize_tts_chunks=lambda models, text, voice_id=None: [b"audio"],
	)
	_stub_module(monkeypatch, "engine.audio_decode", decode_audio_to_float32=lambda data: data)
	monkeypatch.delitem(sys.modules, "engine.pipeline", raising=False)
	module = importlib.import_module("engine.pipeline")
	# No Nest backend in tests.
	monkeypatch.setattr(session_context, "fetch_session_context", lambda interview_id: None)
	InterviewFlowStore.clear(INTERVIEW_ID)
	yield module
	InterviewFlowStore.clear(INTERVIEW_ID)
	sys.modules.pop("engine.pipeline", None)


def _reply_with(monkeypatch: pytest.MonkeyPatch, pipeline, reply) -> None:
	"""The LLM's reply is `reply(models, messages)`, as one sentence."""

	def sentences(models, messages):
		text = reply(models, messages)
		return iter([text] if text else [])

	monkeypatch.setattr(pipeline, "stream_ai_sentences", sentences)


def _use_history(
	monkeypatch: pytest.MonkeyPatch, pipeline, history: list[dict[str, str]]
) -> None:
	monkeypatch.setattr(pipeline, "fetch_session_history", lambda interview_id: list(history))
	monkeypatch.setattr(pipeline, "find_stored_opening_greeting", lambda interview_id: GREETING)


def _greeted_flow(monkeypatch: pytest.MonkeyPatch):
	clock = FakeClock()
	monkeypatch.setattr(InterviewFlowStore, "clock", clock)
	flow = InterviewFlowStore.get(INTERVIEW_ID)
	flow.greeting_sent = True
	flow.start_clock()
	clock.now += 20 * 60
	return flow


def test_greeting_replayed_without_answer_restarts_the_clock(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	_use_history(monkeypatch, pipeline, [{"role": "assistant", "content": GREETING}])
	flow = _greeted_flow(monkeypatch)

	result = pipeline.generate_opening_greeting(SimpleNamespace(), INTERVIEW_ID)

	assert result.ai_response == GREETING
	assert flow.elapsed_seconds() == 0


def test_greeting_after_an_answer_keeps_the_clock(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	_use_history(
		monkeypatch,
		pipeline,
		[
			{"role": "assistant", "content": GREETING},
			{"role": "user", "content": "Je suis developpeur."},
		],
	)
	flow = _greeted_flow(monkeypatch)

	result = pipeline.generate_opening_greeting(SimpleNamespace(), INTERVIEW_ID)

	assert result.ai_response == ""
	assert flow.elapsed_seconds() == 20 * 60


class FakeWhisper:
	def __init__(self, text: str) -> None:
		self.text = text

	def transcribe(self, audio, **options):
		segment = SimpleNamespace(text=self.text, no_speech_prob=0.1, avg_logprob=-0.2)
		return [segment], None


def _models(heard: str) -> SimpleNamespace:
	return SimpleNamespace(
		whisper_model=FakeWhisper(heard),
		settings=SimpleNamespace(system_prompt="Tu es un recruteur."),
	)


ANSWER = "Je travaille comme developpeur depuis trois ans."


def _run_answer(monkeypatch: pytest.MonkeyPatch, pipeline, reply: str):
	"""One answer six minutes in, on a flow still in the background phase."""
	clock = FakeClock()
	monkeypatch.setattr(InterviewFlowStore, "clock", clock)
	flow = InterviewFlowStore.get(INTERVIEW_ID)
	flow.start_clock()
	flow.presentation_done = True
	flow.phase = "background"
	clock.now += 6 * 60
	_use_history(monkeypatch, pipeline, [{"role": "user", "content": ANSWER}])
	monkeypatch.setattr(pipeline, "append_session_history", lambda *turn: None)
	_reply_with(monkeypatch, pipeline, lambda models, messages: reply)
	return pipeline.process_sts_request(_models(ANSWER), b"audio", INTERVIEW_ID), flow


def test_answered_turn_returns_and_keeps_its_phase(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	result, flow = _run_answer(monkeypatch, pipeline, "Quels langages utilisez-vous ?")

	assert result.phase == "skills"
	assert flow.phase == "skills"


def test_failed_turn_does_not_write_the_phase(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	result, flow = _run_answer(monkeypatch, pipeline, "")

	assert result.ai_response == ""
	assert flow.phase == "background"


@pytest.mark.parametrize("heard", ["", "euh euh euh"])
def test_noise_after_the_interview_creates_no_flow(pipeline, heard: str) -> None:
	result = pipeline.process_sts_request(_models(heard), b"audio", INTERVIEW_ID)

	assert result.transcription == ""
	assert result.phase is None
	assert InterviewFlowStore.peek(INTERVIEW_ID) is None


@pytest.fixture
def sts_process(monkeypatch: pytest.MonkeyPatch, pipeline):
	names = ("engine.stsProcess", "engine.queueService")
	for name in names:
		monkeypatch.delitem(sys.modules, name, raising=False)
	yield importlib.import_module("engine.stsProcess")
	for name in names:
		sys.modules.pop(name, None)


def _reply_to_turn(
	monkeypatch: pytest.MonkeyPatch,
	sts_process,
	result,
	audio: bytes | None = None,
	request_id: int | None = None,
	interview_id: str | None = None,
	heard: str | None = None,
	said: list[str] | None = None,
	turn_id: str | None = None,
) -> tuple[list[dict], list[bytes]]:
	"""Messages sent for one turn, and the audio that reached the queue.

	`heard` is reported early and each sentence of `said` is spoken (with the
	sentence's bytes as audio), from a worker thread as the pipeline does; a
	`result` that is an exception is raised by the queue.
	"""
	submitted: list[bytes] = []
	sent: list[dict] = []

	async def submit(
		audio_bytes: bytes,
		interview_id: str | None = None,
		on_transcription=None,
		on_reply_chunk=None,
		turn_id=None,
	):
		submitted.append(audio_bytes)
		if heard is not None and on_transcription:
			await asyncio.to_thread(on_transcription, heard)
		for index, sentence in enumerate(said or []):
			await asyncio.to_thread(
				on_reply_chunk, index, sentence, [sentence.encode()]
			)
		if isinstance(result, Exception):
			raise result
		return result

	async def send_text(text: str) -> None:
		sent.append(json.loads(text))

	async def reply() -> None:
		await sts_process._process_stream_and_reply(
			SimpleNamespace(send_text=send_text),
			asyncio.Lock(),
			bytes(sts_process.MIN_AUDIO_BYTES) if audio is None else audio,
			request_id,
			interview_id,
			turn_id,
		)
		await asyncio.gather(*(asyncio.all_tasks() - {asyncio.current_task()}))

	monkeypatch.setattr(sts_process.queue_service, "submit", submit)
	asyncio.run(reply())
	return sent, submitted


def test_phase_is_sent_in_the_sts_result(
	monkeypatch: pytest.MonkeyPatch, pipeline, sts_process
) -> None:
	result = pipeline.STSResult(
		transcription="Bonjour",
		ai_response="Bonjour !",
		audio_chunks=[],
		phase="skills",
	)

	sent, _ = _reply_to_turn(monkeypatch, sts_process, result)

	assert [message.get("phase") for message in sent] == ["skills"]


def _forbid_models(monkeypatch: pytest.MonkeyPatch, pipeline) -> None:
	def fail(*args, **kwargs):
		raise AssertionError("no model work after the end of the interview")

	for name in (
		"decode_audio_to_float32",
		"stream_ai_sentences",
		"synthesize_tts_chunks",
		"append_session_history",
		"append_assistant_turn",
	):
		monkeypatch.setattr(pipeline, name, fail)


def _assert_ignored(result, transcription: str = "") -> None:
	assert result.ignored is True
	assert result.transcription == transcription
	assert result.ai_response == ""
	assert result.audio_chunks == []
	assert result.phase is None
	assert result.simulation_complete is False
	assert InterviewFlowStore.peek(INTERVIEW_ID) is None


def test_late_turn_after_the_farewell_is_ignored(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	flow = InterviewFlowStore.get(INTERVIEW_ID)
	flow.farewell_sent = True
	_use_history(monkeypatch, pipeline, [{"role": "user", "content": ANSWER}])
	monkeypatch.setattr(pipeline, "append_session_history", lambda *turn: None)

	last = pipeline.process_sts_request(_models(ANSWER), b"audio", INTERVIEW_ID)
	assert last.simulation_complete is True
	assert last.ignored is False

	_forbid_models(monkeypatch, pipeline)
	_assert_ignored(pipeline.process_sts_request(_models(ANSWER), b"audio", INTERVIEW_ID))
	_assert_ignored(pipeline.generate_opening_greeting(SimpleNamespace(), INTERVIEW_ID))


def test_end_during_the_transcription_drops_the_turn(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	_forbid_models(monkeypatch, pipeline)
	monkeypatch.setattr(pipeline, "decode_audio_to_float32", lambda data: data)
	models = _models(ANSWER)
	transcribe = models.whisper_model.transcribe

	def transcribe_then_end(audio, **options):
		InterviewFlowStore.end(INTERVIEW_ID)
		return transcribe(audio, **options)

	models.whisper_model.transcribe = transcribe_then_end

	_assert_ignored(
		pipeline.process_sts_request(models, b"audio", INTERVIEW_ID), ANSWER
	)


def test_end_during_the_transcription_of_noise_keeps_nothing(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	_forbid_models(monkeypatch, pipeline)
	monkeypatch.setattr(pipeline, "decode_audio_to_float32", lambda data: data)
	models = _models("euh euh euh")
	transcribe = models.whisper_model.transcribe

	def transcribe_then_end(audio, **options):
		InterviewFlowStore.end(INTERVIEW_ID)
		return transcribe(audio, **options)

	models.whisper_model.transcribe = transcribe_then_end

	_assert_ignored(pipeline.process_sts_request(models, b"audio", INTERVIEW_ID))


def test_end_during_the_reply_drops_the_turn(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	_forbid_models(monkeypatch, pipeline)
	monkeypatch.setattr(pipeline, "decode_audio_to_float32", lambda data: data)
	_use_history(monkeypatch, pipeline, [])

	def reply_then_end(models, messages):
		InterviewFlowStore.end(INTERVIEW_ID)
		return "Tres bien."

	_reply_with(monkeypatch, pipeline, reply_then_end)

	_assert_ignored(
		pipeline.process_sts_request(_models(ANSWER), b"audio", INTERVIEW_ID), ANSWER
	)


def test_end_during_the_synthesis_drops_the_turn(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	_forbid_models(monkeypatch, pipeline)
	monkeypatch.setattr(pipeline, "decode_audio_to_float32", lambda data: data)
	_reply_with(monkeypatch, pipeline, lambda models, messages: "Bien.")
	_use_history(monkeypatch, pipeline, [])

	def synthesize_then_end(models, text, voice_id=None):
		InterviewFlowStore.end(INTERVIEW_ID)
		return [b"audio"]

	monkeypatch.setattr(pipeline, "synthesize_tts_chunks", synthesize_then_end)

	_assert_ignored(
		pipeline.process_sts_request(_models(ANSWER), b"audio", INTERVIEW_ID), ANSWER
	)


def test_end_during_the_greeting_drops_it(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	_forbid_models(monkeypatch, pipeline)
	_use_history(monkeypatch, pipeline, [])

	def reply_then_end(models, messages):
		InterviewFlowStore.end(INTERVIEW_ID)
		return GREETING

	_reply_with(monkeypatch, pipeline, reply_then_end)

	_assert_ignored(pipeline.generate_opening_greeting(_models(""), INTERVIEW_ID))


SILENT_REPLY = {
	"type": "sts_result",
	"transcription": "",
	"response": "",
	"audio_chunks": [],
	"request_id": 7,
}


@pytest.mark.parametrize("audio", [b"", None], ids=["too_short", "full"])
def test_late_audio_gets_a_silent_reply_without_queueing(
	monkeypatch: pytest.MonkeyPatch, sts_process, audio: bytes | None
) -> None:
	InterviewFlowStore.end(INTERVIEW_ID)

	sent, submitted = _reply_to_turn(
		monkeypatch, sts_process, None, audio, 7, INTERVIEW_ID
	)

	assert sent == [SILENT_REPLY]
	assert submitted == []


def test_turn_ignored_by_the_pipeline_gets_a_silent_reply(
	monkeypatch: pytest.MonkeyPatch, pipeline, sts_process
) -> None:
	result = pipeline.STSResult(
		transcription="", ai_response="", audio_chunks=[], ignored=True
	)

	sent, _ = _reply_to_turn(
		monkeypatch, sts_process, result, None, 7, INTERVIEW_ID
	)

	assert sent == [SILENT_REPLY]


def test_answer_cut_off_by_the_end_still_reaches_the_analyzer(
	monkeypatch: pytest.MonkeyPatch, pipeline, sts_process
) -> None:
	result = pipeline.STSResult(
		transcription=ANSWER, ai_response="", audio_chunks=[], ignored=True
	)
	monkeypatch.setattr(
		sts_process, "analyze_transcription", lambda *args: {"heard": args[1]}
	)

	sent, _ = _reply_to_turn(
		monkeypatch, sts_process, result, None, 7, INTERVIEW_ID
	)

	assert sent == [
		SILENT_REPLY,
		{
			"type": "va_result",
			"interview_id": INTERVIEW_ID,
			"data": {"heard": ANSWER},
			"request_id": 7,
		},
	]


def _send_session_end(
	monkeypatch: pytest.MonkeyPatch, sts_process, claims=None
) -> tuple[list[dict], list[str]]:
	"""Messages sent back and interviews finalized for one session_end."""
	incoming = [
		{
			"type": "websocket.receive",
			"text": json.dumps({"type": "session_end", "interview_id": INTERVIEW_ID}),
		},
	]
	sent: list[dict] = []
	finalized: list[str] = []

	async def authenticate(websocket):
		return True, claims

	async def accept() -> None:
		pass

	async def receive():
		if incoming:
			return incoming.pop()
		raise RuntimeError("closed")

	async def send_text(text: str) -> None:
		sent.append(json.loads(text))

	monkeypatch.setattr(sts_process, "authenticate_websocket", authenticate)
	monkeypatch.setattr(sts_process, "finalize_session", finalized.append)
	InterviewFlowStore.get(INTERVIEW_ID)

	asyncio.run(
		sts_process.websocket_endpoint(
			SimpleNamespace(accept=accept, receive=receive, send_text=send_text)
		)
	)

	return sent, finalized


def _reply_to_session_start(
	monkeypatch: pytest.MonkeyPatch, sts_process
) -> list[dict]:
	sent: list[dict] = []

	async def send_text(text: str) -> None:
		sent.append(json.loads(text))

	async def reply() -> None:
		await sts_process._process_session_start_and_reply(
			SimpleNamespace(send_text=send_text), asyncio.Lock(), INTERVIEW_ID, 7
		)

	asyncio.run(reply())
	return sent


def test_session_start_on_an_ended_interview_completes_the_simulation(
	monkeypatch: pytest.MonkeyPatch, pipeline, sts_process
) -> None:
	_forbid_models(monkeypatch, pipeline)
	InterviewFlowStore.end(INTERVIEW_ID)

	sent = _reply_to_session_start(monkeypatch, sts_process)

	assert sent == [{**SILENT_REPLY, "simulation_complete": True}]


def test_session_start_mid_interview_does_not_complete_the_simulation(
	monkeypatch: pytest.MonkeyPatch, pipeline, sts_process
) -> None:
	_forbid_models(monkeypatch, pipeline)
	_use_history(monkeypatch, pipeline, [{"role": "user", "content": "Bonjour"}])

	sent = _reply_to_session_start(monkeypatch, sts_process)

	assert sent == [SILENT_REPLY]


def test_session_end_marks_the_interview_as_ended(
	monkeypatch: pytest.MonkeyPatch, sts_process
) -> None:
	sent, finalized = _send_session_end(monkeypatch, sts_process)

	assert InterviewFlowStore.is_ended(INTERVIEW_ID) is True
	assert InterviewFlowStore.peek(INTERVIEW_ID) is None
	assert [message["type"] for message in sent] == ["session_end_ack"]
	assert finalized == [INTERVIEW_ID]


def test_session_end_for_another_interview_is_refused(
	monkeypatch: pytest.MonkeyPatch, sts_process
) -> None:
	claims = WsSessionClaims("int-other", "user-1", "simulation_ws")

	sent, finalized = _send_session_end(monkeypatch, sts_process, claims)

	assert sent == [
		{"type": "error", "text": "interview_id does not match session token"}
	]
	assert InterviewFlowStore.is_ended(INTERVIEW_ID) is False
	assert InterviewFlowStore.peek(INTERVIEW_ID) is not None
	assert finalized == []


def _run_with_early_transcription(
	monkeypatch: pytest.MonkeyPatch, pipeline, heard: str
) -> tuple[object, list[tuple[str, str]]]:
	"""Calls of the early transcription callback and of the reply, in order."""
	calls: list[tuple[str, str]] = []
	_use_history(monkeypatch, pipeline, [])
	monkeypatch.setattr(pipeline, "append_session_history", lambda *turn: None)

	def reply(models, messages):
		calls.append(("reply", ""))
		return "Tres bien, continuez."

	_reply_with(monkeypatch, pipeline, reply)
	result = pipeline.process_sts_request(
		_models(heard),
		b"audio",
		INTERVIEW_ID,
		lambda text: calls.append(("transcription", text)),
	)
	return result, calls


def test_speech_is_reported_before_the_reply(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	result, calls = _run_with_early_transcription(monkeypatch, pipeline, ANSWER)

	assert calls == [("transcription", ANSWER), ("reply", "")]
	assert result.transcription == ANSWER


@pytest.mark.parametrize("heard", ["", "euh euh euh"], ids=["silence", "noise"])
def test_noise_is_not_reported_early(
	monkeypatch: pytest.MonkeyPatch, pipeline, heard: str
) -> None:
	_, calls = _run_with_early_transcription(monkeypatch, pipeline, heard)

	assert [name for name, _ in calls if name == "transcription"] == []


def test_speech_after_the_end_is_not_reported_early(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	InterviewFlowStore.end(INTERVIEW_ID)
	reported: list[str] = []

	pipeline.process_sts_request(
		_models(ANSWER), b"audio", INTERVIEW_ID, reported.append
	)

	assert reported == []


def test_end_during_the_transcription_is_not_reported_early(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	monkeypatch.setattr(pipeline, "decode_audio_to_float32", lambda data: data)
	models = _models(ANSWER)
	transcribe = models.whisper_model.transcribe

	def transcribe_then_end(audio, **options):
		InterviewFlowStore.end(INTERVIEW_ID)
		return transcribe(audio, **options)

	models.whisper_model.transcribe = transcribe_then_end
	reported: list[str] = []

	pipeline.process_sts_request(models, b"audio", INTERVIEW_ID, reported.append)

	assert reported == []


EARLY_TRANSCRIPTION = {"type": "transcription", "text": ANSWER, "request_id": 7}


def test_transcription_is_sent_before_the_reply(
	monkeypatch: pytest.MonkeyPatch, pipeline, sts_process
) -> None:
	result = pipeline.STSResult(
		transcription=ANSWER, ai_response="Tres bien.", audio_chunks=[]
	)

	sent, _ = _reply_to_turn(
		monkeypatch, sts_process, result, None, 7, None, heard=ANSWER
	)

	assert [message["type"] for message in sent] == ["transcription", "sts_result"]
	assert sent[0] == EARLY_TRANSCRIPTION
	assert sent[1]["transcription"] == ANSWER


def test_transcription_is_sent_before_the_silent_reply_of_an_ended_turn(
	monkeypatch: pytest.MonkeyPatch, pipeline, sts_process
) -> None:
	result = pipeline.STSResult(
		transcription="", ai_response="", audio_chunks=[], ignored=True
	)

	sent, _ = _reply_to_turn(
		monkeypatch, sts_process, result, None, 7, INTERVIEW_ID, heard=ANSWER
	)

	assert sent == [EARLY_TRANSCRIPTION, SILENT_REPLY]


def test_transcription_is_sent_before_the_warning_of_a_failed_reply(
	monkeypatch: pytest.MonkeyPatch, sts_process
) -> None:
	sent, _ = _reply_to_turn(
		monkeypatch,
		sts_process,
		RuntimeError("llm down"),
		None,
		7,
		None,
		heard=ANSWER,
	)

	assert [message["type"] for message in sent] == ["transcription", "warning"]
	# The core matches it to the turn, which ends the wait on the web.
	assert sent[1]["request_id"] == 7


# --- The reply spoken sentence by sentence (#312) ---

REPLY = ["Tres bien, merci pour cette presentation.", "Parlez-moi de votre dernier poste."]


def _speak_sentences(
	monkeypatch: pytest.MonkeyPatch, pipeline, sentences: list[str]
) -> list[str]:
	"""The LLM writes `sentences`; returns the texts the TTS was given."""
	synthesized: list[str] = []

	def synthesize(models, text, voice_id=None):
		synthesized.append(text)
		return [text.encode()]

	monkeypatch.setattr(pipeline, "stream_ai_sentences", lambda models, messages: iter(sentences))
	monkeypatch.setattr(pipeline, "synthesize_tts_chunks", synthesize)
	return synthesized


def test_each_sentence_leaves_with_its_audio(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	_use_history(monkeypatch, pipeline, [])
	history: list[tuple] = []
	monkeypatch.setattr(pipeline, "append_session_history", lambda *turn: history.append(turn))
	_speak_sentences(monkeypatch, pipeline, REPLY)
	chunks: list[tuple[int, str, list[bytes]]] = []

	result = pipeline.process_sts_request(
		_models(ANSWER),
		b"audio",
		INTERVIEW_ID,
		on_reply_chunk=lambda *chunk: chunks.append(chunk),
	)

	assert chunks == [(0, REPLY[0], [REPLY[0].encode()]), (1, REPLY[1], [REPLY[1].encode()])]
	# The audio already left: the result has the whole text only.
	assert result.ai_response == " ".join(REPLY)
	assert result.audio_chunks == []
	assert history == [(INTERVIEW_ID, ANSWER, " ".join(REPLY))]


def test_without_a_chunk_callback_the_result_keeps_the_audio(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	_use_history(monkeypatch, pipeline, [])
	monkeypatch.setattr(pipeline, "append_session_history", lambda *turn: None)
	_speak_sentences(monkeypatch, pipeline, REPLY)

	result = pipeline.process_sts_request(_models(ANSWER), b"audio", INTERVIEW_ID)

	assert result.audio_chunks == [sentence.encode() for sentence in REPLY]


def test_end_between_two_sentences_stops_the_reply(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	_use_history(monkeypatch, pipeline, [])
	monkeypatch.setattr(
		pipeline,
		"append_session_history",
		lambda *turn: pytest.fail("a cut reply is not recorded"),
	)
	synthesized = _speak_sentences(monkeypatch, pipeline, REPLY)
	chunks: list[str] = []

	def on_reply_chunk(index, text, audio):
		chunks.append(text)
		InterviewFlowStore.end(INTERVIEW_ID)

	result = pipeline.process_sts_request(
		_models(ANSWER), b"audio", INTERVIEW_ID, on_reply_chunk=on_reply_chunk
	)

	assert chunks == [REPLY[0]]
	assert synthesized == [REPLY[0]]
	_assert_ignored(result, ANSWER)


def test_a_reply_that_turns_into_the_candidate_stops_there(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	_use_history(monkeypatch, pipeline, [])
	monkeypatch.setattr(pipeline, "append_session_history", lambda *turn: None)
	pitch = "En tant que candidat, je suis developpeur depuis cinq ans."
	_speak_sentences(monkeypatch, pipeline, [REPLY[0], pitch])

	result = pipeline.process_sts_request(_models(ANSWER), b"audio", INTERVIEW_ID)

	assert result.ai_response == REPLY[0]


def test_the_greeting_is_spoken_sentence_by_sentence(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	_use_history(monkeypatch, pipeline, [])
	monkeypatch.setattr(pipeline, "append_assistant_turn", lambda *turn: None)
	_speak_sentences(monkeypatch, pipeline, REPLY)
	chunks: list[str] = []

	result = pipeline.generate_opening_greeting(
		_models(""), INTERVIEW_ID, lambda index, text, audio: chunks.append(text)
	)

	assert chunks == REPLY
	assert result.ai_response == " ".join(REPLY)
	assert result.audio_chunks == []


def _b64(text: str) -> str:
	return base64.b64encode(text.encode()).decode("ascii")


def test_sentences_are_sent_between_the_transcription_and_the_result(
	monkeypatch: pytest.MonkeyPatch, pipeline, sts_process
) -> None:
	result = pipeline.STSResult(
		transcription=ANSWER, ai_response=" ".join(REPLY), audio_chunks=[]
	)

	sent, _ = _reply_to_turn(
		monkeypatch, sts_process, result, None, 7, None, heard=ANSWER, said=REPLY
	)

	assert sent[:3] == [
		EARLY_TRANSCRIPTION,
		{"type": "sts_chunk", "index": 0, "text": REPLY[0], "audio_chunks": [_b64(REPLY[0])], "request_id": 7},
		{"type": "sts_chunk", "index": 1, "text": REPLY[1], "audio_chunks": [_b64(REPLY[1])], "request_id": 7},
	]
	assert sent[3]["type"] == "sts_result"
	assert sent[3]["response"] == " ".join(REPLY)
	assert sent[3]["audio_chunks"] == []


def test_sentences_already_sent_come_before_the_warning(
	monkeypatch: pytest.MonkeyPatch, sts_process
) -> None:
	sent, _ = _reply_to_turn(
		monkeypatch,
		sts_process,
		RuntimeError("tts down"),
		None,
		7,
		None,
		heard=ANSWER,
		said=REPLY[:1],
	)

	assert [message["type"] for message in sent] == ["transcription", "sts_chunk", "warning"]
	assert sent[2]["request_id"] == 7


def test_greeting_sentences_are_sent_before_its_result(
	monkeypatch: pytest.MonkeyPatch, pipeline, sts_process
) -> None:
	_use_history(monkeypatch, pipeline, [])
	monkeypatch.setattr(pipeline, "append_assistant_turn", lambda *turn: None)
	_speak_sentences(monkeypatch, pipeline, REPLY)
	monkeypatch.setattr(sts_process, "models", _models(""))

	sent = _reply_to_session_start(monkeypatch, sts_process)

	assert [(m["type"], m.get("text")) for m in sent] == [
		("sts_chunk", REPLY[0]),
		("sts_chunk", REPLY[1]),
		("sts_result", None),
	]
	assert sent[-1]["response"] == " ".join(REPLY)
	assert {m["request_id"] for m in sent} == {7}


def test_a_failed_greeting_warns_with_its_request_id(
	monkeypatch: pytest.MonkeyPatch, pipeline, sts_process
) -> None:
	_use_history(monkeypatch, pipeline, [])

	def fail(models, text, voice_id=None):
		raise RuntimeError("tts down")

	monkeypatch.setattr(pipeline, "synthesize_tts_chunks", fail)
	monkeypatch.setattr(pipeline, "stream_ai_sentences", lambda models, messages: iter(REPLY))
	monkeypatch.setattr(sts_process, "models", _models(""))

	sent = _reply_to_session_start(monkeypatch, sts_process)

	assert [(m["type"], m.get("request_id")) for m in sent] == [("warning", 7)]


# A candidate who goes on speaking after a pause (#321).

TURN_A = "turn-a"
TURN_B = "turn-b"
START = "Alors, ce que j'ai fait, c'est"
REST = "migrer toute la facturation vers un nouveau service."


@pytest.fixture(autouse=True)
def _no_cancels():
	TurnCancels._interviews.clear()
	yield
	TurnCancels._interviews.clear()


@pytest.fixture
def _live_interview(request: pytest.FixtureRequest):
	"""A cancel needs a live interview, started by its greeting in production."""
	# After the pipeline fixture, which clears the interview.
	if "pipeline" in request.fixturenames:
		request.getfixturevalue("pipeline")
	InterviewFlowStore.get(INTERVIEW_ID)
	yield
	InterviewFlowStore.clear(INTERVIEW_ID)


class _Turn:
	"""One answer through the pipeline, with what it sent and recorded."""

	def __init__(self) -> None:
		self.transcriptions: list[tuple[str, bool]] = []
		self.chunks: list[str] = []
		self.history: list[tuple] = []
		self.prompts: list[str] = []
		self.result = None


def _answer(
	monkeypatch: pytest.MonkeyPatch,
	pipeline,
	heard: str,
	turn_id: str | None,
	*,
	audio: bytes = b"audio",
	sentences: list[str] | None = None,
	on_sentence=None,
	on_sent=None,
	whisper=None,
) -> _Turn:
	"""Runs one answer. `on_sentence(index)` runs as the LLM writes a sentence,
	`on_sent(index)` once a sentence has left."""
	turn = _Turn()
	_use_history(monkeypatch, pipeline, [])
	monkeypatch.setattr(
		pipeline, "append_session_history", lambda *entry: turn.history.append(entry)
	)
	written = sentences or REPLY

	def stream(models, messages):
		turn.prompts.append(messages[-1]["content"])
		for index, sentence in enumerate(written):
			if on_sentence:
				on_sentence(index)
			yield sentence

	monkeypatch.setattr(pipeline, "stream_ai_sentences", stream)
	models = _models(heard)
	if whisper is not None:
		models.whisper_model = whisper

	def on_transcription(text, merged=False):
		turn.transcriptions.append((text, merged))

	turn.result = pipeline.process_sts_request(
		models,
		audio,
		INTERVIEW_ID,
		on_transcription,
		lambda index, text, chunk: (
			turn.chunks.append(text),
			on_sent and on_sent(index),
		),
		turn_id,
	)
	return turn


def _assert_cancelled(turn: _Turn) -> None:
	assert turn.result.cancelled is True
	assert turn.result.transcription == ""
	assert turn.result.ai_response == ""
	assert turn.result.phase is None
	assert turn.chunks == []
	assert turn.history == []


class _CancellingWhisper(FakeWhisper):
	"""The candidate speaks again while their answer is transcribed."""

	def transcribe(self, audio, **options):
		TurnCancels.cancel(INTERVIEW_ID, TURN_A)
		return super().transcribe(audio, **options)


@pytest.mark.usefixtures("_live_interview")
def test_cancel_during_the_transcription_skips_the_llm(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	turn = _answer(
		monkeypatch, pipeline, START, TURN_A, whisper=_CancellingWhisper(START)
	)

	_assert_cancelled(turn)
	assert turn.prompts == []
	# Still shown: the next turn's text replaces it.
	assert turn.transcriptions == [(START, False)]
	assert TurnCancels.has_text(INTERVIEW_ID)


def test_cancel_while_the_llm_writes_stops_before_the_first_sentence(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	synthesized = _speak_sentences(monkeypatch, pipeline, REPLY)

	def cancel(index):
		TurnCancels.cancel(INTERVIEW_ID, TURN_A)

	turn = _answer(monkeypatch, pipeline, START, TURN_A, on_sentence=cancel)

	_assert_cancelled(turn)
	assert synthesized == []
	assert InterviewFlowStore.peek(INTERVIEW_ID).phase == "presentation"


def test_cancel_during_the_first_synthesis_drops_it(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	_speak_sentences(monkeypatch, pipeline, REPLY)
	monkeypatch.setattr(
		pipeline,
		"synthesize_tts_chunks",
		lambda models, text, voice_id=None: [TurnCancels.cancel(INTERVIEW_ID, TURN_A) and b""],
	)

	turn = _answer(monkeypatch, pipeline, START, TURN_A)

	_assert_cancelled(turn)


def test_cancel_after_the_first_sentence_is_refused(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	_speak_sentences(monkeypatch, pipeline, REPLY)
	refused: list[bool] = []

	def cancel(index):
		if index == 0:
			refused.append(TurnCancels.cancel(INTERVIEW_ID, TURN_A))

	turn = _answer(monkeypatch, pipeline, START, TURN_A, on_sent=cancel)

	assert refused == [False]
	assert turn.result.cancelled is False
	assert turn.chunks == REPLY
	assert turn.history == [(INTERVIEW_ID, START, " ".join(REPLY))]
	assert not TurnCancels.has_text(INTERVIEW_ID)


@pytest.mark.usefixtures("_live_interview")
def test_a_cancel_sent_before_the_turn_arrives_applies_to_it(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	assert TurnCancels.cancel(INTERVIEW_ID, TURN_A) is True

	turn = _answer(monkeypatch, pipeline, START, TURN_A)

	_assert_cancelled(turn)


@pytest.mark.usefixtures("_live_interview")
def test_the_next_turn_answers_both_parts_as_one(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	_speak_sentences(monkeypatch, pipeline, REPLY)
	TurnCancels.cancel(INTERVIEW_ID, TURN_A)
	_answer(monkeypatch, pipeline, START, TURN_A)

	turn = _answer(monkeypatch, pipeline, REST, TURN_B)

	whole = f"{START} {REST}"
	assert turn.transcriptions == [(whole, True)]
	assert turn.prompts == [whole]
	assert turn.result.transcription == whole
	assert turn.history == [(INTERVIEW_ID, whole, " ".join(REPLY))]
	assert not TurnCancels.has_text(INTERVIEW_ID)


@pytest.mark.usefixtures("_live_interview")
def test_several_pauses_keep_adding_up(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	_speak_sentences(monkeypatch, pipeline, REPLY)
	TurnCancels.cancel(INTERVIEW_ID, TURN_A)
	_answer(monkeypatch, pipeline, START, TURN_A)
	TurnCancels.cancel(INTERVIEW_ID, TURN_B)
	middle = _answer(monkeypatch, pipeline, "euh, en fait,", TURN_B)

	turn = _answer(monkeypatch, pipeline, REST, "turn-c")

	assert middle.transcriptions == [(f"{START} euh, en fait,", True)]
	assert turn.result.transcription == f"{START} euh, en fait, {REST}"


@pytest.mark.usefixtures("_live_interview")
def test_noise_after_a_pause_answers_the_start_of_the_answer(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	_speak_sentences(monkeypatch, pipeline, REPLY)
	TurnCancels.cancel(INTERVIEW_ID, TURN_A)
	_answer(monkeypatch, pipeline, START, TURN_A)

	turn = _answer(monkeypatch, pipeline, "", TURN_B)

	assert turn.transcriptions == [(START, True)]
	assert turn.chunks == REPLY
	assert REPEAT_PROMPT not in turn.chunks


@pytest.mark.usefixtures("_live_interview")
def test_empty_audio_answers_the_kept_text_without_decoding(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	_speak_sentences(monkeypatch, pipeline, REPLY)
	TurnCancels.cancel(INTERVIEW_ID, TURN_A)
	_answer(monkeypatch, pipeline, START, TURN_A)
	monkeypatch.setattr(
		pipeline,
		"decode_audio_to_float32",
		lambda data: pytest.fail("nothing to decode"),
	)

	turn = _answer(monkeypatch, pipeline, "", TURN_B, audio=b"")

	assert turn.result.transcription == START
	assert turn.chunks == REPLY


@pytest.mark.usefixtures("_live_interview")
def test_a_cancelled_please_repeat_keeps_nothing(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	TurnCancels.cancel(INTERVIEW_ID, TURN_A)

	turn = _answer(monkeypatch, pipeline, "", TURN_A)

	_assert_cancelled(turn)
	assert turn.transcriptions == []
	assert not TurnCancels.has_text(INTERVIEW_ID)


def test_a_turn_without_id_cannot_be_cancelled(
	monkeypatch: pytest.MonkeyPatch, pipeline
) -> None:
	_speak_sentences(monkeypatch, pipeline, REPLY)

	turn = _answer(monkeypatch, pipeline, START, None)

	assert turn.result.cancelled is False
	assert turn.chunks == REPLY


def test_a_cancelled_turn_gets_a_silent_cancelled_result_without_analysis(
	monkeypatch: pytest.MonkeyPatch, pipeline, sts_process
) -> None:
	result = pipeline.STSResult(
		transcription="", ai_response="", audio_chunks=[], cancelled=True
	)
	monkeypatch.setattr(
		sts_process,
		"analyze_transcription",
		lambda *args: pytest.fail("the merged turn is analyzed, not this one"),
	)

	sent, _ = _reply_to_turn(
		monkeypatch,
		sts_process,
		result,
		None,
		7,
		INTERVIEW_ID,
		heard=START,
		turn_id=TURN_A,
	)

	assert sent == [
		{"type": "transcription", "text": START, "request_id": 7, "turn_id": TURN_A},
		{**SILENT_REPLY, "turn_id": TURN_A, "cancelled": True},
	]


def test_every_message_of_a_turn_names_it(
	monkeypatch: pytest.MonkeyPatch, pipeline, sts_process
) -> None:
	result = pipeline.STSResult(
		transcription=START, ai_response=REPLY[0], audio_chunks=[]
	)

	sent, _ = _reply_to_turn(
		monkeypatch,
		sts_process,
		result,
		None,
		7,
		None,
		heard=START,
		said=[REPLY[0]],
		turn_id=TURN_A,
	)

	assert [(m["type"], m.get("turn_id")) for m in sent] == [
		("transcription", TURN_A),
		("sts_chunk", TURN_A),
		("sts_result", TURN_A),
	]


def test_short_audio_after_a_pause_still_answers(
	monkeypatch: pytest.MonkeyPatch, pipeline, sts_process
) -> None:
	TurnCancels.keep_text(INTERVIEW_ID, START)
	result = pipeline.STSResult(transcription=START, ai_response="Bien.", audio_chunks=[])

	sent, submitted = _reply_to_turn(
		monkeypatch, sts_process, result, b"tiny", 7, INTERVIEW_ID, turn_id=TURN_B
	)

	assert submitted == [b""]
	assert sent[-1]["type"] == "sts_result"


@pytest.mark.usefixtures("_live_interview")
def test_short_audio_already_cancelled_ends_silently(
	monkeypatch: pytest.MonkeyPatch, pipeline, sts_process
) -> None:
	TurnCancels.cancel(INTERVIEW_ID, TURN_B)

	sent, submitted = _reply_to_turn(
		monkeypatch, sts_process, None, b"tiny", 7, INTERVIEW_ID, turn_id=TURN_B
	)

	assert submitted == []
	assert sent == [{**SILENT_REPLY, "turn_id": TURN_B, "cancelled": True}]


def test_errors_name_their_turn(
	monkeypatch: pytest.MonkeyPatch, pipeline, sts_process
) -> None:
	# The web ends the turn an error names, not the oldest one.
	short, _ = _reply_to_turn(
		monkeypatch, sts_process, None, b"tiny", 7, INTERVIEW_ID, turn_id=TURN_A
	)
	unheard, _ = _reply_to_turn(
		monkeypatch,
		sts_process,
		pipeline.STSResult(transcription="", ai_response="", audio_chunks=[]),
		request_id=8,
		interview_id=INTERVIEW_ID,
		turn_id=TURN_A,
	)
	failed, _ = _reply_to_turn(
		monkeypatch,
		sts_process,
		RuntimeError("tts down"),
		request_id=9,
		interview_id=INTERVIEW_ID,
		turn_id=TURN_A,
	)

	assert [(m["type"], m.get("turn_id")) for m in short + unheard + failed] == [
		("error", TURN_A),
		("error", TURN_A),
		("warning", TURN_A),
	]


def _send_messages(
	monkeypatch: pytest.MonkeyPatch, sts_process, messages: list[dict], claims=None
) -> list[dict]:
	"""What the STS sends back for these client messages."""
	incoming = [
		{"type": "websocket.receive", "text": json.dumps(message)}
		for message in reversed(messages)
	]
	sent: list[dict] = []

	async def authenticate(websocket):
		return True, claims

	async def accept() -> None:
		pass

	async def receive():
		if incoming:
			return incoming.pop()
		raise RuntimeError("closed")

	async def send_text(text: str) -> None:
		sent.append(json.loads(text))

	monkeypatch.setattr(sts_process, "authenticate_websocket", authenticate)
	monkeypatch.setattr(sts_process, "finalize_session", lambda interview_id: None)
	asyncio.run(
		sts_process.websocket_endpoint(
			SimpleNamespace(accept=accept, receive=receive, send_text=send_text)
		)
	)
	return sent


def _cancel_message(interview_id: str = INTERVIEW_ID) -> dict:
	return {"type": "turn_cancel", "interview_id": interview_id, "turn_id": TURN_A}


@pytest.mark.usefixtures("_live_interview")
def test_turn_cancel_is_recorded_without_a_reply(
	monkeypatch: pytest.MonkeyPatch, sts_process
) -> None:
	sent = _send_messages(monkeypatch, sts_process, [_cancel_message()])

	assert sent == []
	assert TurnCancels.is_cancelled(INTERVIEW_ID, TURN_A)


def test_turn_cancel_for_another_interview_is_refused(
	monkeypatch: pytest.MonkeyPatch, sts_process
) -> None:
	claims = WsSessionClaims("int-other", "user-1", "simulation_ws")

	sent = _send_messages(monkeypatch, sts_process, [_cancel_message()], claims)

	assert sent == [{"type": "error", "text": "interview_id does not match session token"}]
	assert not TurnCancels.is_cancelled(INTERVIEW_ID, TURN_A)


def test_session_end_forgets_the_kept_text(
	monkeypatch: pytest.MonkeyPatch, sts_process
) -> None:
	TurnCancels.keep_text(INTERVIEW_ID, START)

	_send_messages(
		monkeypatch,
		sts_process,
		[_cancel_message(), {"type": "session_end", "interview_id": INTERVIEW_ID}],
	)

	assert not TurnCancels.has_text(INTERVIEW_ID)
	assert not TurnCancels.is_cancelled(INTERVIEW_ID, TURN_A)
