"""WAV wrapping, catalog voice prompts and TTS warm-up."""

from __future__ import annotations

import io
import wave

import numpy as np

from engine.tts_audio import _resolve_voice_prompt, _samples_to_wav, _warm_up_tts


def test_samples_to_wav_is_mono_pcm() -> None:
	wav_bytes = _samples_to_wav([0.0, 1.0, -1.0, 2.0], 24000)

	with wave.open(io.BytesIO(wav_bytes), "rb") as wav_file:
		assert wav_file.getnchannels() == 1
		assert wav_file.getsampwidth() == 2
		assert wav_file.getframerate() == 24000
		frames = wav_file.readframes(wav_file.getnframes())

	assert np.frombuffer(frames, dtype=np.int16).tolist() == [0, 32767, -32767, 32767]


def test_empty_waveform_is_not_a_wav() -> None:
	assert _samples_to_wav([], 24000) == b""
	assert _samples_to_wav(np.array([], dtype=np.float32), 16000) == b""


def test_resolve_voice_prompt_keeps_catalog_names_and_urls() -> None:
	assert _resolve_voice_prompt("", "javert", "Marc") == "javert"
	assert _resolve_voice_prompt("   ", "estelle", "Sophie") == "estelle"
	assert _resolve_voice_prompt("javert", "estelle", "Marc") == "javert"
	assert _resolve_voice_prompt("charles", "estelle", "Louis") == "charles"
	remote = "hf://kyutai/tts-voices/vctk/p254_023_enhanced.wav"
	assert _resolve_voice_prompt(remote, "charles", "Louis") == remote
	assert _resolve_voice_prompt("https://example.com/voice.wav", "charles", "Louis") == (
		"https://example.com/voice.wav"
	)


def test_resolve_voice_prompt_uses_a_file_or_the_fallback(tmp_path) -> None:
	voice = tmp_path / "marc.safetensors"
	voice.write_bytes(b"state")
	assert _resolve_voice_prompt(str(voice), "javert", "Marc") == str(voice)
	missing = tmp_path / "missing.safetensors"
	assert _resolve_voice_prompt(str(missing), "javert", "Marc") == "javert"


class _VoiceModel:
	def __init__(self, explode: bool = False) -> None:
		self.calls: list[tuple[object, str]] = []
		self.explode = explode

	def generate_audio(self, voice, text: str):
		self.calls.append((voice, text))
		if self.explode:
			raise RuntimeError("cold")
		return [0.0]


def test_warm_up_is_skipped_when_tts_is_missing() -> None:
	_warm_up_tts(None, object())
	_warm_up_tts(object(), object())
	_warm_up_tts(_VoiceModel(), None)


def test_warm_up_synthesizes_a_short_phrase() -> None:
	model = _VoiceModel()
	voice = object()

	_warm_up_tts(model, voice)

	assert model.calls == [(voice, "Bonjour.")]


def test_warm_up_failure_does_not_raise() -> None:
	_warm_up_tts(_VoiceModel(explode=True), object())
