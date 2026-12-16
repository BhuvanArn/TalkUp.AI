##
## Talkup Project, 2026
## TalkUp.AI
## Interview flow wiring in the pipeline, with the models stubbed.
##

from __future__ import annotations

import asyncio
import importlib
import json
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
		load_models=lambda settings: None,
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
	monkeypatch.setattr(pipeline, "generate_ai_response", lambda models, messages: reply)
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


def test_phase_is_sent_in_the_sts_result(monkeypatch: pytest.MonkeyPatch, pipeline) -> None:
	for name in ("engine.stsProcess", "engine.queueService"):
		monkeypatch.delitem(sys.modules, name, raising=False)
	sts_process = importlib.import_module("engine.stsProcess")
	result = pipeline.STSResult(
		transcription="Bonjour",
		ai_response="Bonjour !",
		audio_chunks=[],
		phase="skills",
	)

	async def submit(audio_bytes: bytes, interview_id: str | None = None):
		return result

	sent: list[dict] = []

	async def send_text(text: str) -> None:
		sent.append(json.loads(text))

	async def reply() -> None:
		await sts_process._process_stream_and_reply(
			SimpleNamespace(send_text=send_text),
			asyncio.Lock(),
			bytes(sts_process.MIN_AUDIO_BYTES),
		)

	monkeypatch.setattr(sts_process.queue_service, "submit", submit)
	try:
		asyncio.run(reply())
	finally:
		for name in ("engine.stsProcess", "engine.queueService"):
			sys.modules.pop(name, None)

	assert [message.get("phase") for message in sent] == ["skills"]
