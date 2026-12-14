##
## Talkup Project, 2026
## TalkUp.AI
## Interview flow unit tests.
##

from __future__ import annotations

import pytest

from engine.interview_flow import (
	CLOSING_AFTER_SECONDS,
	FAREWELL_AFTER_SECONDS,
	FAREWELL_TURN_THRESHOLD,
	MOTIVATION_AFTER_SECONDS,
	PHASES,
	QUESTIONS_AFTER_SECONDS,
	SKILLS_AFTER_SECONDS,
	InterviewFlowStore,
	count_user_turns,
	get_phase_instruction,
	get_turn_instruction,
	is_farewell_due,
	looks_like_name_only,
	mark_presentation_done,
	resolve_phase,
)


class FakeClock:
	def __init__(self) -> None:
		self.now = 1000.0

	def __call__(self) -> float:
		return self.now


def test_count_user_turns() -> None:
	history = [
		{"role": "assistant", "content": "Bonjour"},
		{"role": "user", "content": "Bonjour"},
		{"role": "assistant", "content": "Parlez-moi de vous"},
		{"role": "user", "content": "Je suis dev"},
	]
	assert count_user_turns(history) == 2


def test_looks_like_name_only() -> None:
	assert looks_like_name_only("Bonjour, je m'appelle Mathéo.") is True
	assert looks_like_name_only("Je m'appelle Mathéo") is True
	assert looks_like_name_only("Mathéo") is True
	assert looks_like_name_only("Oui bien sur.") is False
	assert looks_like_name_only("Je pense que oui") is False
	assert looks_like_name_only("Sans souci.") is False
	assert looks_like_name_only(
		"Je suis Mathéo, diplômé en informatique à Nantes, "
		"je travaille depuis 3 ans en développement web."
	) is False


def test_short_acknowledgement_stays_in_presentation_not_name_only() -> None:
	instruction = get_phase_instruction(
		user_turn_count=1,
		presentation_done=False,
		latest_user_text="Oui bien sur.",
	)
	assert "PRESENTATION" in instruction
	assert "prenom" not in instruction.lower()


def test_presentation_phase_before_experience() -> None:
	instruction = get_phase_instruction(
		user_turn_count=1,
		presentation_done=False,
		latest_user_text="Bonjour, je m'appelle Mathéo.",
	)
	assert "PRESENTATION" in instruction
	assert "experiences professionnelles" in instruction.lower()

	still_presenting = get_phase_instruction(
		user_turn_count=3,
		presentation_done=False,
		latest_user_text="Je suis en master informatique cette annee.",
	)
	assert "PRESENTATION" in still_presenting
	assert "PARCOURS" not in still_presenting

	parcours = get_phase_instruction(
		user_turn_count=3,
		presentation_done=True,
		latest_user_text="Je suis développeur depuis 3 ans.",
	)
	assert "PARCOURS" in parcours


def test_closing_instruction_after_threshold() -> None:
	instruction = get_turn_instruction(
		[],
		FAREWELL_TURN_THRESHOLD,
		"Merci beaucoup",
		farewell_sent=False,
		presentation_done=True,
	)
	assert "conclure" in instruction.lower()
	assert "historique" in instruction.lower()


def test_farewell_ack_when_farewell_sent() -> None:
	instruction = get_turn_instruction(
		[],
		5,
		"Au revoir",
		farewell_sent=True,
		presentation_done=True,
	)
	assert "termine" in instruction.lower()


def test_mark_presentation_done() -> None:
	InterviewFlowStore.clear("int-test")
	state = InterviewFlowStore.get("int-test")
	assert state.presentation_done is False
	mark_presentation_done(
		"int-test",
		"Je suis Mathéo, développeur .NET avec 4 ans d'expérience en React et C#.",
	)
	assert InterviewFlowStore.get("int-test").presentation_done is True
	InterviewFlowStore.clear("int-test")


def test_short_reply_does_not_mark_presentation_done() -> None:
	# Experience keywords are matched as whole words, not substrings, so the
	# "ans" keyword must NOT fire inside "dans"/"sans" and a trivial reply must
	# leave the candidate in the PRESENTATION phase.
	for reply in ("Sans souci.", "J'habite dans le sud.", "Oui bien sur.", "De Nantes."):
		interview_id = "int-short-" + reply[:5]
		InterviewFlowStore.clear(interview_id)
		mark_presentation_done(interview_id, reply)
		assert (
			InterviewFlowStore.get(interview_id).presentation_done is False
		), reply
		InterviewFlowStore.clear(interview_id)

	# A genuine experience keyword ("ans" as a standalone token) still counts.
	InterviewFlowStore.clear("int-short-exp")
	mark_presentation_done("int-short-exp", "J'ai 3 ans d'experience en developpement.")
	assert InterviewFlowStore.get("int-short-exp").presentation_done is True
	InterviewFlowStore.clear("int-short-exp")


def test_farewell_ack_does_not_revive_cleared_flow() -> None:
	interview_id = "int-farewell-clear"
	InterviewFlowStore.clear(interview_id)
	flow = InterviewFlowStore.get(interview_id)
	flow.farewell_sent = True
	flow.presentation_done = True

	farewell_sent = flow.farewell_sent
	InterviewFlowStore.clear(interview_id)

	if not farewell_sent:
		mark_presentation_done(
			interview_id,
			"Je suis Mathéo, développeur .NET avec 4 ans d'expérience en React et C#.",
		)

	revived = InterviewFlowStore.get(interview_id)
	assert revived.presentation_done is False
	assert revived.farewell_sent is False
	InterviewFlowStore.clear(interview_id)


def test_elapsed_time_counts_from_the_greeting(monkeypatch: pytest.MonkeyPatch) -> None:
	clock = FakeClock()
	monkeypatch.setattr(InterviewFlowStore, "clock", clock)
	interview_id = "int-clock"
	InterviewFlowStore.clear(interview_id)
	state = InterviewFlowStore.get(interview_id)
	assert state.elapsed_seconds() == 0.0

	state.start_clock()
	clock.now += 90
	state.start_clock()  # a replayed greeting does not restart the clock
	assert state.elapsed_seconds() == 90
	InterviewFlowStore.clear(interview_id)


@pytest.mark.parametrize(
	("elapsed", "expected"),
	[
		(0, "background"),
		(SKILLS_AFTER_SECONDS - 1, "background"),
		(SKILLS_AFTER_SECONDS, "skills"),
		(MOTIVATION_AFTER_SECONDS, "motivation"),
		(QUESTIONS_AFTER_SECONDS, "questions"),
		(CLOSING_AFTER_SECONDS, "closing"),
	],
)
def test_elapsed_time_moves_the_phase(elapsed: float, expected: str) -> None:
	assert resolve_phase(2, True, elapsed) == expected


@pytest.mark.parametrize(
	("turn", "expected"),
	[
		(6, "background"),
		(7, "skills"),
		(13, "motivation"),
		(17, "questions"),
		(21, "closing"),
	],
)
def test_turn_count_still_moves_the_phase(turn: int, expected: str) -> None:
	assert resolve_phase(turn, True, 0) == expected


def test_time_does_not_skip_the_presentation() -> None:
	assert resolve_phase(3, False, QUESTIONS_AFTER_SECONDS) == "presentation"
	# The closing time wins, so a short-spoken candidate still gets an ending.
	assert resolve_phase(3, False, CLOSING_AFTER_SECONDS) == "closing"


def test_phase_never_goes_back() -> None:
	for previous in PHASES:
		phase = resolve_phase(1, False, 0, previous)
		assert phase == previous


def test_farewell_is_due_on_turns() -> None:
	assert is_farewell_due(FAREWELL_TURN_THRESHOLD - 1, 0, "closing") is False
	assert is_farewell_due(FAREWELL_TURN_THRESHOLD, 0, "closing") is True


def test_farewell_is_due_on_time_after_a_closing_turn() -> None:
	assert is_farewell_due(3, FAREWELL_AFTER_SECONDS - 1, "closing") is False
	assert is_farewell_due(3, FAREWELL_AFTER_SECONDS, "closing") is True
	# A long answer jumped past both thresholds: wrap up before the goodbye.
	assert is_farewell_due(3, FAREWELL_AFTER_SECONDS, "questions") is False


def _run_turn(turn: int, elapsed: float, previous: str) -> tuple[str, str]:
	phase = resolve_phase(turn, True, elapsed, previous)
	instruction = get_turn_instruction(
		[],
		turn,
		"Merci",
		farewell_sent=False,
		presentation_done=True,
		elapsed_seconds=elapsed,
		phase=phase,
		previous_phase=previous,
	)
	return phase, instruction


def test_closing_comes_before_the_farewell_on_turns() -> None:
	phase, instruction = _run_turn(21, 0, "questions")
	assert phase == "closing"
	assert "CONCLUSION" in instruction

	phase, instruction = _run_turn(FAREWELL_TURN_THRESHOLD, 0, phase)
	assert phase == "closing"
	assert "conclure" in instruction


def test_closing_comes_before_the_farewell_on_time() -> None:
	phase, instruction = _run_turn(5, CLOSING_AFTER_SECONDS, "questions")
	assert phase == "closing"
	assert "CONCLUSION" in instruction

	phase, instruction = _run_turn(6, FAREWELL_AFTER_SECONDS, phase)
	assert phase == "closing"
	assert "conclure" in instruction


def test_late_turn_wraps_up_before_the_farewell() -> None:
	phase, instruction = _run_turn(5, FAREWELL_AFTER_SECONDS + 60, "questions")
	assert phase == "closing"
	assert "CONCLUSION" in instruction


def test_time_based_instruction_follows_the_phase() -> None:
	instruction = get_turn_instruction(
		[],
		3,
		"J'ai mene ce projet.",
		farewell_sent=False,
		presentation_done=True,
		elapsed_seconds=MOTIVATION_AFTER_SECONDS,
	)
	assert "MOTIVATION" in instruction
