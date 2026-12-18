##
## Talkup Project, 2026
## TalkUp.AI
## Cancels of a candidate's turn and the text kept for the next one.
##

from __future__ import annotations

import pytest

from engine.interview_flow import IDLE_TTL_SECONDS, InterviewFlowStore
from engine.turn_cancel import TurnCancels

INTERVIEW = "int-cancel"


class FakeClock:
	def __init__(self) -> None:
		self.now = 1000.0

	def __call__(self) -> float:
		return self.now


@pytest.fixture(autouse=True)
def clock(monkeypatch: pytest.MonkeyPatch) -> FakeClock:
	fake = FakeClock()
	monkeypatch.setattr(TurnCancels, "clock", fake)
	monkeypatch.setattr(InterviewFlowStore, "clock", fake)
	TurnCancels._interviews.clear()
	# A cancel needs a live interview.
	InterviewFlowStore.get(INTERVIEW)
	yield fake
	TurnCancels._interviews.clear()
	InterviewFlowStore.clear(INTERVIEW)


def test_a_cancel_wins_over_a_reply_not_started() -> None:
	assert TurnCancels.cancel(INTERVIEW, "a") is True
	assert TurnCancels.start_reply(INTERVIEW, "a") is False
	assert TurnCancels.is_cancelled(INTERVIEW, "a") is True


def test_a_started_reply_refuses_the_cancel() -> None:
	assert TurnCancels.start_reply(INTERVIEW, "a") is True
	assert TurnCancels.cancel(INTERVIEW, "a") is False
	assert TurnCancels.is_cancelled(INTERVIEW, "a") is False


def test_a_cancel_names_one_turn_only() -> None:
	TurnCancels.cancel(INTERVIEW, "a")

	assert TurnCancels.start_reply(INTERVIEW, "b") is True
	assert TurnCancels.is_cancelled("int-other", "a") is False


def test_without_ids_nothing_is_cancelled() -> None:
	assert TurnCancels.is_cancelled(INTERVIEW, None) is False
	assert TurnCancels.is_cancelled(None, "a") is False
	assert TurnCancels.start_reply(INTERVIEW, None) is True


def test_the_kept_text_is_taken_once() -> None:
	TurnCancels.keep_text(INTERVIEW, "Alors")

	assert TurnCancels.has_text(INTERVIEW) is True
	assert TurnCancels.take_text(INTERVIEW) == "Alors"
	assert TurnCancels.take_text(INTERVIEW) == ""
	assert TurnCancels.has_text(INTERVIEW) is False


def test_only_the_last_turns_are_remembered() -> None:
	for index in range(40):
		TurnCancels.start_reply(INTERVIEW, f"t{index}")

	assert len(TurnCancels._interviews[INTERVIEW].turns) == 16
	assert TurnCancels.cancel(INTERVIEW, "t39") is False


def test_an_idle_interview_is_forgotten(clock: FakeClock) -> None:
	TurnCancels.keep_text(INTERVIEW, "Alors")
	clock.now += IDLE_TTL_SECONDS + 1

	TurnCancels.is_cancelled("int-other", "a")

	assert TurnCancels.has_text(INTERVIEW) is False


def test_clear_forgets_the_interview() -> None:
	TurnCancels.cancel(INTERVIEW, "a")
	TurnCancels.keep_text(INTERVIEW, "Alors")

	TurnCancels.clear(INTERVIEW)

	assert TurnCancels.is_cancelled(INTERVIEW, "a") is False
	assert TurnCancels.has_text(INTERVIEW) is False


def test_a_cancel_for_an_unknown_interview_creates_nothing() -> None:
	assert TurnCancels.cancel("made-up", "a") is False
	assert "made-up" not in TurnCancels._interviews


def test_a_cancel_after_the_interview_ended_is_refused() -> None:
	InterviewFlowStore.end(INTERVIEW)
	try:
		assert TurnCancels.cancel(INTERVIEW, "a") is False
		assert INTERVIEW not in TurnCancels._interviews
	finally:
		InterviewFlowStore.clear(INTERVIEW)


def test_a_cancel_after_the_farewell_is_refused() -> None:
	# The interview had turns, so it has an entry, then ended by itself.
	TurnCancels.keep_text(INTERVIEW, "")
	InterviewFlowStore.end(INTERVIEW)
	try:
		assert TurnCancels.cancel(INTERVIEW, "a") is False
		assert TurnCancels.is_cancelled(INTERVIEW, "a") is False
	finally:
		InterviewFlowStore.clear(INTERVIEW)


def test_an_overlong_id_is_refused() -> None:
	assert TurnCancels.cancel(INTERVIEW, "a" * 129) is False
	assert TurnCancels.cancel("i" * 129, "a") is False
	assert TurnCancels.is_cancelled(INTERVIEW, "a" * 129) is False
