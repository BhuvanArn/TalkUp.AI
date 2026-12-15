##
## Talkup Project, 2026
## TalkUp.AI
## Finalize and idle sweep tests for Verbal Analyzer.
##

from __future__ import annotations

import asyncio
import os

# Settings are loaded at import time; set the key before importing the app.
os.environ["SIM_INTERNAL_API_KEY"] = "test-internal-key"

import pytest
from fastapi.testclient import TestClient

import main
from engine.schemas import AnalyzeTurnRequest, SessionSummary
from engine.session_store import SessionStore

AUTH_HEADERS = {"X-Internal-Api-Key": "test-internal-key"}


class Clock:
	def __init__(self) -> None:
		self.now = 0.0

	def __call__(self) -> float:
		return self.now


@pytest.fixture
def clock() -> Clock:
	return Clock()


@pytest.fixture
def store(clock: Clock, monkeypatch: pytest.MonkeyPatch) -> SessionStore:
	store = SessionStore(idle_sec=600, clock=clock)
	monkeypatch.setattr(main, "session_store", store)
	return store


@pytest.fixture
def persisted(monkeypatch: pytest.MonkeyPatch) -> list[SessionSummary]:
	calls: list[SessionSummary] = []
	monkeypatch.setattr(main, "_persist_summary_to_backend", calls.append)
	return calls


def add_turn(store: SessionStore, interview_id: str, text: str = "Bonjour.") -> None:
	store.analyze_turn(AnalyzeTurnRequest(interview_id=interview_id, transcription=text))


def sweep() -> None:
	asyncio.run(main._sweep_idle_sessions())


def finalize(interview_id: str) -> int:
	client = TestClient(main.app)
	return client.post(f"/sessions/{interview_id}/finalize", headers=AUTH_HEADERS).status_code


def test_finalize_endpoint_persists_at_once(
	store: SessionStore, persisted: list[SessionSummary]
) -> None:
	add_turn(store, "left")

	assert finalize("left") == 200
	assert [s.interview_id for s in persisted] == ["left"]
	assert persisted[0].aggregate.turn_count == 1


def test_sweep_persists_idle_session_once(
	store: SessionStore, persisted: list[SessionSummary], clock: Clock
) -> None:
	add_turn(store, "abandoned")
	clock.now = 600

	sweep()
	sweep()

	assert [s.interview_id for s in persisted] == ["abandoned"]
	assert persisted[0].turns[0]["transcription"] == "Bonjour."


def test_sweep_leaves_active_session(
	store: SessionStore, persisted: list[SessionSummary], clock: Clock
) -> None:
	add_turn(store, "active")
	clock.now = 599

	sweep()

	assert persisted == []
	assert store.active_session_count() == 1


def test_sweep_drops_empty_session(
	store: SessionStore,
	persisted: list[SessionSummary],
	clock: Clock,
	monkeypatch: pytest.MonkeyPatch,
) -> None:
	def fail(*args: object) -> None:
		raise RuntimeError("analysis failed")

	monkeypatch.setattr("engine.session_store.analyze_turn", fail)
	with pytest.raises(RuntimeError):
		add_turn(store, "empty")
	clock.now = 600

	sweep()

	assert persisted == []
	assert store.active_session_count() == 0


def test_finalize_after_sweep_is_not_found(
	store: SessionStore, persisted: list[SessionSummary], clock: Clock
) -> None:
	add_turn(store, "raced")
	clock.now = 600
	sweep()

	assert finalize("raced") == 404
	assert len(persisted) == 1


def test_sweep_after_finalize_does_nothing(
	store: SessionStore, persisted: list[SessionSummary], clock: Clock
) -> None:
	add_turn(store, "raced")
	clock.now = 600

	assert finalize("raced") == 200
	sweep()

	assert len(persisted) == 1


def test_late_turn_keeps_the_history(
	store: SessionStore, persisted: list[SessionSummary], clock: Clock
) -> None:
	add_turn(store, "late", "Bonjour.")
	finalize("late")
	add_turn(store, "late", "Au revoir.")
	clock.now = 600

	sweep()

	assert [t["transcription"] for t in persisted[-1].turns] == ["Bonjour.", "Au revoir."]


def test_failed_persist_does_not_stop_the_others(
	store: SessionStore, clock: Clock, monkeypatch: pytest.MonkeyPatch
) -> None:
	"""`_persist_summary_to_backend` catches its own exceptions, so this only
	guards against a future change.
	"""
	seen: list[str] = []

	def persist(summary: SessionSummary) -> None:
		seen.append(summary.interview_id)
		raise RuntimeError("backend down")

	monkeypatch.setattr(main, "_persist_summary_to_backend", persist)
	add_turn(store, "one")
	add_turn(store, "two")
	clock.now = 600

	sweep()

	assert sorted(seen) == ["one", "two"]


def test_ttl_purge_never_precedes_the_idle_sweep(clock: Clock) -> None:
	store = SessionStore(ttl_sec=60, idle_sec=600, clock=clock)
	add_turn(store, "short-ttl")
	clock.now = 660

	assert store.active_session_count() == 1
	assert len(store.finalize_idle()) == 1


def test_lifespan_runs_and_cancels_the_sweeper(
	store: SessionStore,
	persisted: list[SessionSummary],
	clock: Clock,
	monkeypatch: pytest.MonkeyPatch,
) -> None:
	monkeypatch.setattr(main, "SWEEP_INTERVAL_SEC", 0.01)
	add_turn(store, "background")
	clock.now = 600

	async def run() -> None:
		async with main.lifespan(main.app):
			for _ in range(200):
				if persisted:
					break
				await asyncio.sleep(0.01)

	asyncio.run(run())

	assert [s.interview_id for s in persisted] == ["background"]
