##
## Talkup Project, 2026
## TalkUp.AI
## Interview flow wiring in the pipeline, with the models stubbed.
##

from __future__ import annotations

import importlib
import sys
from types import ModuleType, SimpleNamespace

import pytest

from engine import session_context
from engine.interview_flow import InterviewFlowStore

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
	"""engine.pipeline without torch, whisper, piper or pydub."""
	_stub_module(
		monkeypatch,
		"engine.models",
		STSModels=object,
		generate_ai_response=lambda models, messages: "Tres bien, continuez.",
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
