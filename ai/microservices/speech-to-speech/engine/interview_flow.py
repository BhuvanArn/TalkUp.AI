##
## Talkup Project, 2026
## TalkUp.AI
## Interview flow state and dynamic phase instructions.
##

from __future__ import annotations

import re
import time
from dataclasses import dataclass
from threading import Lock

# Stable ids sent to the browser, in interview order. A phase never goes back.
PHASES = (
	"presentation",
	"background",
	"skills",
	"motivation",
	"questions",
	"closing",
)

# The interview aims at ~15 min: a phase opens when its answer number OR its
# elapsed time is reached, whichever comes first. A turn is the number of the
# candidate's answer, the current one included. Background has neither: it
# starts as soon as the presentation is done.
SKILLS_FROM_TURN = 7
SKILLS_FROM_SECONDS = 5 * 60
MOTIVATION_FROM_TURN = 13
MOTIVATION_FROM_SECONDS = 9 * 60
QUESTIONS_FROM_TURN = 17
QUESTIONS_FROM_SECONDS = 12 * 60
CLOSING_FROM_TURN = 21
CLOSING_FROM_SECONDS = 13 * 60
# The farewell is said on this answer, not after it. Both thresholds are later
# than the closing ones, to leave a wrap-up turn before the goodbye.
FAREWELL_FROM_TURN = 22
FAREWELL_FROM_SECONDS = 14 * 60

# An interview left without session_end (tab closed, connection lost) is evicted
# from the in-memory stores after this long without activity. Twice the length of
# an interview, so a candidate who is still there is never dropped.
IDLE_TTL_SECONDS = 30 * 60

# How long an ended interview is remembered, so that late audio is ignored. It
# also covers a page reload after the update to "completed" failed: the browser
# keeps the id, the interview stays in_progress in Nest and session_start is sent
# again. As long as the verbal analyzer keeps its sessions.
ENDED_TTL_SECONDS = 2 * 60 * 60

# (phase, from turn, from seconds), in interview order.
_PHASE_OPENINGS = (
	("skills", SKILLS_FROM_TURN, SKILLS_FROM_SECONDS),
	("motivation", MOTIVATION_FROM_TURN, MOTIVATION_FROM_SECONDS),
	("questions", QUESTIONS_FROM_TURN, QUESTIONS_FROM_SECONDS),
	("closing", CLOSING_FROM_TURN, CLOSING_FROM_SECONDS),
)

MEMORY_INSTRUCTION = (
	"Consigne de coherence : tu as acces a l'historique complet de la conversation. "
	"Utilise-le pour enchainer logiquement : reprends le prenom et les elements deja "
	"mentionnes par le candidat, ne repose pas une question deja posee, "
	"ne contredis pas ce qui a ete dit, et rebondis sur sa derniere reponse "
	"avant de poser la suivante."
)

OPENING_TRIGGER = (
	"L'entretien commence. Le candidat vient de rejoindre la visioconference. "
	"Accueille-le chaleureusement avec un « Bonjour » (sans prenom — interdiction "
	"d'utiliser des crochets ou placeholders). Remercie-le pour sa presence, "
	"presente-toi brievement, presente l'entreprise et le poste, "
	"explique le deroulement (~15 minutes). "
	"IMPORTANT : ne pose AUCUNE question sur le parcours professionnel, "
	"l'experience ou les competences techniques. "
	"Ta seule question finale doit inviter le candidat a se presenter "
	"(par exemple : « Pour commencer, pourriez-vous vous presenter ? »)."
)

FAREWELL_ACK_TRIGGER = (
	"Le candidat vient de repondre a tes salutations de fin d'entretien. "
	"Remercie-le une derniere fois brievement et dis-lui au revoir. "
	"L'entretien est termine."
)

_NAME_ONLY_PATTERNS = (
	re.compile(
		r"^(?:bonjour|salut|hello|bonsoir)[,!.]?\s*(?:je\s+(?:m'appelle|m'|me\s+nomme)\s+)?"
		r"([a-zàâäéèêëïîôùûüç\-']+)[.!]?$",
		re.IGNORECASE,
	),
	re.compile(
		r"^(?:je\s+(?:m'appelle|m'|me\s+nomme)\s+)([a-zàâäéèêëïîôùûüç\-']+)[.!]?$",
		re.IGNORECASE,
	),
)

_EXPERIENCE_KEYWORDS = frozenset({
	"experience", "experiences", "travaille", "poste", "entreprise",
	"stage", "alternance", "diplome", "formation", "projet", "developpeur",
	"developpement", "ingenieur", "ans", "annee", "annees", "carriere", "parcours",
	"competence", "competences", "mission", "missions", "cdi", "cdd",
})

# Split on any non-letter so keywords are matched as whole words, not
# substrings. Without this, "ans" would match inside common words like
# "dans"/"sans" and wrongly flag a trivial reply as an experience intro.
_WORD_TOKEN_PATTERN = re.compile(r"[^a-zàâäéèêëïîôùûüç]+")

_NAME_LIKE_TOKEN = re.compile(r"^[a-zàâäéèêëïîôùûüç\-']{2,}$", re.IGNORECASE)

# Common French function words and short acknowledgements that are not names.
_SHORT_REPLY_STOPWORDS = frozenset({
	"a", "ai", "au", "aux", "avec", "bien", "bonjour", "bonsoir", "ce", "cette",
	"dans", "de", "des", "du", "en", "et", "habite", "hello", "ici", "il", "je",
	"la", "le", "les", "mais", "me", "merci", "mon", "non", "nos", "notre", "oui",
	"par", "pas", "peut", "pour", "pense", "que", "qui", "quoi", "salut", "sans",
	"se", "si", "son", "sont", "souci", "suis", "sur", "tes", "toi", "ton", "tu",
	"un", "une", "vos", "votre", "vous",
})


def _has_experience_keyword(normalized: str) -> bool:
	tokens = {tok for tok in _WORD_TOKEN_PATTERN.split(normalized) if tok}
	return not tokens.isdisjoint(_EXPERIENCE_KEYWORDS)


def _has_name_like_token(normalized: str) -> bool:
	for token in _WORD_TOKEN_PATTERN.split(normalized):
		if not token or token in _SHORT_REPLY_STOPWORDS:
			continue
		if _NAME_LIKE_TOKEN.match(token):
			return True
	return False


@dataclass
class InterviewFlowState:
	greeting_sent: bool = False
	farewell_sent: bool = False
	presentation_done: bool = False
	# Set when the greeting is sent, on the InterviewFlowStore clock. A greeting
	# (re)played before the first answer sets it again.
	started_at: float | None = None
	phase: str = PHASES[0]
	# Last time the store handed out this flow, on the InterviewFlowStore clock.
	last_access: float = 0.0

	def start_clock(self) -> None:
		if self.started_at is None:
			self.started_at = InterviewFlowStore.clock()

	def restart_clock(self) -> None:
		"""For a greeting heard before any answer: the interview starts now."""
		self.started_at = InterviewFlowStore.clock()

	def elapsed_seconds(self) -> float:
		if self.started_at is None:
			return 0.0
		return InterviewFlowStore.clock() - self.started_at

	def resume_from_history(self, answer_count: int) -> None:
		"""Recover a flow lost mid-interview (service restart).

		`answer_count` is the answers already in the history, the current one
		excluded. A fresh flow (clock never started) with at least two of them is
		past the presentation, at the phase that count had reached, and has said
		goodbye if the count reached the farewell answer. The clock is left as
		is: only answer-count thresholds apply until start_clock runs.
		"""
		if self.started_at is None and answer_count >= 2:
			self.presentation_done = True
			self.phase = resolve_phase(answer_count, True, previous_phase=self.phase)
			self.farewell_sent = answer_count >= FAREWELL_FROM_TURN


class InterviewFlowStore:
	"""In-memory flow store, for one process: uvicorn without --workers and one
	queue worker.

	A flow idle for IDLE_TTL_SECONDS is evicted, on the next access to the store.
	An interview closed with `end` is remembered for ENDED_TTL_SECONDS, and no
	flow is stored for it meanwhile, not even after a new session_start (e.g. a
	reload), which is answered as a completed simulation: a new call gets a new
	interview id from the server.

	Lost on restart. The clock restarts with the opening greeting, or with the
	next answer when the interview is already under way, and the phase is
	inferred again from the answer count. So is the farewell, except one
	triggered by time: it cannot be recovered and may be said a second time.

	Without a service restart, the clock only restarts when the greeting is
	(re)played to a candidate who has not answered yet.
	"""

	_lock = Lock()
	_sessions: dict[str, InterviewFlowState] = {}
	# Ended interviews, with the time they ended.
	_ended: dict[str, float] = {}
	# Monotonic so a wall-clock change cannot move the interview. Tests replace it.
	clock = staticmethod(time.monotonic)

	@classmethod
	def _purge_expired(cls) -> None:
		"""Call with the lock held."""
		now = cls.clock()
		expired = [
			interview_id
			for interview_id, state in cls._sessions.items()
			if now - state.last_access > IDLE_TTL_SECONDS
		]
		for interview_id in expired:
			cls._sessions.pop(interview_id, None)
		over = [
			interview_id
			for interview_id, ended_at in cls._ended.items()
			if now - ended_at > ENDED_TTL_SECONDS
		]
		for interview_id in over:
			cls._ended.pop(interview_id, None)

	@classmethod
	def get(cls, interview_id: str) -> InterviewFlowState:
		"""The interview's flow, created if needed.

		An ended interview gets a throwaway one, in case it ended while a turn
		was being processed.
		"""
		with cls._lock:
			cls._purge_expired()
			state = cls._sessions.get(interview_id)
			if state is None:
				state = InterviewFlowState()
				if interview_id not in cls._ended:
					cls._sessions[interview_id] = state
			state.last_access = cls.clock()
			return state

	@classmethod
	def peek(cls, interview_id: str) -> InterviewFlowState | None:
		"""Like get, but never creates a flow."""
		with cls._lock:
			cls._purge_expired()
			state = cls._sessions.get(interview_id)
			if state is not None:
				state.last_access = cls.clock()
			return state

	@classmethod
	def end(cls, interview_id: str) -> None:
		"""The interview is over: drop its flow and ignore what comes after."""
		with cls._lock:
			cls._purge_expired()
			cls._sessions.pop(interview_id, None)
			cls._ended[interview_id] = cls.clock()

	@classmethod
	def is_ended(cls, interview_id: str) -> bool:
		with cls._lock:
			cls._purge_expired()
			return interview_id in cls._ended

	@classmethod
	def clear(cls, interview_id: str) -> None:
		"""Test helper: forget the interview entirely, its end included."""
		with cls._lock:
			cls._sessions.pop(interview_id, None)
			cls._ended.pop(interview_id, None)


def count_user_turns(history: list[dict[str, str]]) -> int:
	return sum(
		1
		for turn in history
		if turn.get("role") == "user" and isinstance(turn.get("content"), str)
	)


def _normalize_text(text: str) -> str:
	decomposed = text.lower().strip()
	return re.sub(r"\s+", " ", decomposed)


def looks_like_name_only(text: str) -> bool:
	return _looks_like_name_only(text)


def _looks_like_name_only(text: str) -> bool:
	normalized = _normalize_text(text)
	if len(normalized.split()) > 12:
		return False

	for pattern in _NAME_ONLY_PATTERNS:
		if pattern.match(normalized):
			return True

	if (
		len(normalized.split()) <= 6
		and not _has_experience_keyword(normalized)
		and _has_name_like_token(normalized)
	):
		return True

	return False


def _user_has_substantial_intro(text: str) -> bool:
	normalized = _normalize_text(text)
	if len(normalized.split()) >= 20:
		return True
	return _has_experience_keyword(normalized)


def mark_presentation_done(interview_id: str, user_text: str) -> None:
	if _user_has_substantial_intro(user_text) or (
		not _looks_like_name_only(user_text) and len(_normalize_text(user_text).split()) >= 10
	):
		state = InterviewFlowStore.get(interview_id)
		state.presentation_done = True


def is_farewell_due(
	user_turn_count: int,
	elapsed_seconds: float,
	previous_phase: str,
) -> bool:
	"""Whether the recruiter says goodbye on this turn.

	True from answer FAREWELL_FROM_TURN, or from FAREWELL_FROM_SECONDS
	once an earlier turn was already in the closing phase: a long answer that
	jumps past both time thresholds gets the wrap-up first.
	"""
	return user_turn_count >= FAREWELL_FROM_TURN or (
		elapsed_seconds >= FAREWELL_FROM_SECONDS and previous_phase == "closing"
	)


def resolve_phase(
	user_turn_count: int,
	presentation_done: bool,
	elapsed_seconds: float = 0.0,
	previous_phase: str = PHASES[0],
) -> str:
	"""Phase of the current turn, never earlier than `previous_phase`."""
	phase = "background"
	for opened_phase, from_turn, from_seconds in _PHASE_OPENINGS:
		if user_turn_count >= from_turn or elapsed_seconds >= from_seconds:
			phase = opened_phase
	# Only the closing skips an unfinished presentation, so a short-spoken
	# candidate still gets an ending.
	if phase != "closing" and (not presentation_done or user_turn_count <= 0):
		phase = "presentation"
	return max(phase, previous_phase, key=PHASES.index)


_PHASE_INSTRUCTIONS = {
	"background": (
		"Phase actuelle : PARCOURS. Le candidat s'est presente. "
		"Explore maintenant ses experiences passees, formations et evolutions de carriere. "
		"Pose des questions de suivi sur ses reponses."
	),
	"skills": (
		"Phase actuelle : COMPETENCES. Pose des questions techniques ou metier "
		"adaptees au poste. Challenge gentiment avec des cas concrets."
	),
	"motivation": (
		"Phase actuelle : MOTIVATION. Explore les motivations du candidat, "
		"son projet professionnel et ses soft skills."
	),
	"questions": (
		"Phase actuelle : ECHANGE. Propose au candidat de poser ses questions "
		"sur le poste, l'equipe ou l'entreprise."
	),
	"closing": (
		"Phase actuelle : CONCLUSION. Prepare la fin de l'entretien : "
		"resume brievement, remercie le candidat et annonce les prochaines etapes. "
		"Ne lui dis pas encore au revoir."
	),
}


def get_phase_instruction(
	user_turn_count: int,
	phase: str,
	latest_user_text: str = "",
) -> str:
	if user_turn_count <= 0:
		return ""

	if phase != "presentation":
		return _PHASE_INSTRUCTIONS[phase]

	if _looks_like_name_only(latest_user_text):
		return (
			"Phase actuelle : PRESENTATION. Le candidat vient de donner son prenom "
			"ou une presentation tres breve. Remercie-le chaleureusement, "
			"utilise son prenom, et invite-le a se presenter un peu plus "
			"(qui il est, sa formation, sa situation actuelle en quelques phrases). "
			"Ne pose pas encore de questions sur le detail de ses experiences professionnelles."
		)
	return (
		"Phase actuelle : PRESENTATION. Le candidat est en train de se presenter. "
		"Rebondis sur ce qu'il vient de dire. Si sa presentation est incomplete, "
		"pose une question de relance douce pour en savoir plus sur lui. "
		"N'abord pas encore les experiences professionnelles en detail."
	)


def get_turn_instruction(
	history: list[dict[str, str]],
	user_turn_count: int,
	latest_user_text: str,
	farewell_sent: bool,
	farewell_due: bool,
	phase: str,
) -> str:
	"""`phase` and `farewell_due` come from resolve_phase and is_farewell_due."""
	if farewell_sent:
		return f"{MEMORY_INSTRUCTION}\n\n{FAREWELL_ACK_TRIGGER}"
	if farewell_due:
		return (
			f"{MEMORY_INSTRUCTION}\n\n"
			"C'est le moment de conclure l'entretien. Remercie le candidat pour son temps, "
			"resume brievement les prochaines etapes du processus de recrutement "
			"et dis-lui au revoir chaleureusement."
		)
	instruction = get_phase_instruction(user_turn_count, phase, latest_user_text)
	return f"{MEMORY_INSTRUCTION}\n\n{instruction}"
