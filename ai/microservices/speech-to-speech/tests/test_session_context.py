##
## Talkup Project, 2026
## TalkUp.AI
## Session context unit tests.
##

from __future__ import annotations

from engine.session_context import find_stored_opening_greeting
from engine.simulation_brief import SimulationBrief, SimulationBriefStore


def test_find_stored_opening_greeting_returns_first_assistant_turn() -> None:
	interview_id = "int-opening-restore"
	SimulationBriefStore.clear(interview_id)
	SimulationBriefStore.register(interview_id, SimulationBrief())
	SimulationBriefStore.append_assistant(
		interview_id,
		"Bonjour, bienvenue dans cet entretien.",
	)
	SimulationBriefStore.append_turn(
		interview_id,
		"Bonjour, je m'appelle Mathéo.",
		"Merci Mathéo, pouvez-vous vous presenter ?",
	)

	assert (
		find_stored_opening_greeting(interview_id)
		== "Bonjour, bienvenue dans cet entretien."
	)
	SimulationBriefStore.clear(interview_id)


def test_find_stored_opening_greeting_returns_none_without_history() -> None:
	interview_id = "int-no-history"
	SimulationBriefStore.clear(interview_id)

	assert find_stored_opening_greeting(interview_id) is None
