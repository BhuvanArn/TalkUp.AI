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

# The interview aims at ~15 min: each phase starts when its turn count OR its
# elapsed time is reached, whichever comes first. A turn count is the number of
# candidate answers, the current one included. Background has no time
# threshold: it starts as soon as the presentation is done.
# *_UNTIL_TURN is the last answer of a phase: the next one starts on the answer
# after it (skills on the 7th, ..., closing on the 21st).
BACKGROUND_UNTIL_TURN = 6
SKILLS_UNTIL_TURN = 12
MOTIVATION_UNTIL_TURN = 16
QUESTIONS_UNTIL_TURN = 20
# The farewell is said on this answer (22nd), not after it.
FAREWELL_TURN_THRESHOLD = 22
SKILLS_AFTER_SECONDS = 5 * 60
MOTIVATION_AFTER_SECONDS = 9 * 60
QUESTIONS_AFTER_SECONDS = 12 * 60
CLOSING_AFTER_SECONDS = 13 * 60
# Later than the closing phase, to leave a wrap-up turn before the goodbye.
FAREWELL_AFTER_SECONDS = 14 * 60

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
	# Set when the greeting is sent, on the InterviewFlowStore clock.
	started_at: float | None = None
	phase: str = PHASES[0]

	def start_clock(self) -> None:
		if self.started_at is None:
			self.started_at = InterviewFlowStore.clock()

	def elapsed_seconds(self) -> float:
		if self.started_at is None:
			return 0.0
		return InterviewFlowStore.clock() - self.started_at


class InterviewFlowStore:
	_lock = Lock()
	_sessions: dict[str, InterviewFlowState] = {}
	# Monotonic so a wall-clock change cannot move the interview. Tests replace it.
	clock = staticmethod(time.monotonic)

	@classmethod
	def get(cls, interview_id: str) -> InterviewFlowState:
		with cls._lock:
			state = cls._sessions.get(interview_id)
			if state is None:
				state = InterviewFlowState()
				cls._sessions[interview_id] = state
			return state

	@classmethod
	def clear(cls, interview_id: str) -> None:
		with cls._lock:
			cls._sessions.pop(interview_id, None)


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

	True from answer FAREWELL_TURN_THRESHOLD, or from FAREWELL_AFTER_SECONDS
	once an earlier turn was already in the closing phase: a long answer that
	jumps past both time thresholds gets the wrap-up first.
	"""
	return user_turn_count >= FAREWELL_TURN_THRESHOLD or (
		elapsed_seconds >= FAREWELL_AFTER_SECONDS and previous_phase == "closing"
	)


def resolve_phase(
	user_turn_count: int,
	presentation_done: bool,
	elapsed_seconds: float = 0.0,
	previous_phase: str = PHASES[0],
) -> str:
	"""Phase of the current turn, never earlier than `previous_phase`."""
	if elapsed_seconds >= CLOSING_AFTER_SECONDS or user_turn_count > QUESTIONS_UNTIL_TURN:
		phase = "closing"
	elif not presentation_done or user_turn_count <= 0:
		phase = "presentation"
	elif user_turn_count > MOTIVATION_UNTIL_TURN or elapsed_seconds >= QUESTIONS_AFTER_SECONDS:
		phase = "questions"
	elif user_turn_count > SKILLS_UNTIL_TURN or elapsed_seconds >= MOTIVATION_AFTER_SECONDS:
		phase = "motivation"
	elif user_turn_count > BACKGROUND_UNTIL_TURN or elapsed_seconds >= SKILLS_AFTER_SECONDS:
		phase = "skills"
	else:
		phase = "background"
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
	presentation_done: bool,
	latest_user_text: str = "",
	phase: str | None = None,
) -> str:
	if user_turn_count <= 0:
		return ""

	phase = phase or resolve_phase(user_turn_count, presentation_done)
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
	presentation_done: bool,
	elapsed_seconds: float = 0.0,
	phase: str | None = None,
	previous_phase: str = PHASES[0],
) -> str:
	"""`previous_phase` is the phase of the turn before this one."""
	if farewell_sent:
		return f"{MEMORY_INSTRUCTION}\n\n{FAREWELL_ACK_TRIGGER}"
	if is_farewell_due(user_turn_count, elapsed_seconds, previous_phase):
		return (
			f"{MEMORY_INSTRUCTION}\n\n"
			"C'est le moment de conclure l'entretien. Remercie le candidat pour son temps, "
			"resume brievement les prochaines etapes du processus de recrutement "
			"et dis-lui au revoir chaleureusement."
		)
	phase = phase or resolve_phase(user_turn_count, presentation_done, elapsed_seconds)
	instruction = get_phase_instruction(
		user_turn_count, presentation_done, latest_user_text, phase
	)
	return f"{MEMORY_INSTRUCTION}\n\n{instruction}"
