##
## Talkup Project, 2026
## TalkUp.AI
## Pocket TTS voice prompts, warm-up and WAV wrapping.
##
## Kept separate from engine.models so these helpers can be tested without
## torch, faster-whisper or transformers.
##

from __future__ import annotations

import io
import wave
from pathlib import Path

import numpy as np

from .enumMcs import EnumMcs
from .notifications import Notifications

NOTIFIER = Notifications()


def _resolve_voice_prompt(prompt: str, fallback: str, label: str) -> str:
	text = (prompt or "").strip()
	if not text:
		return fallback
	if text.startswith(("hf://", "http://", "https://")):
		return text
	# Built-in name (estelle, charles, javert). A filename always has a dot or a slash.
	if "/" not in text and "\\" not in text and "." not in Path(text).name:
		return text
	if Path(text).is_file():
		return text
	NOTIFIER.send_notification(
		EnumMcs.MicroservicesNames.STS,
		1,
		f"Pocket {label} voice missing at {text}, using {fallback}",
	)
	return fallback


def _warm_up_tts(tts_model, voice) -> None:
	"""One short synthesis so the first greeting is not a cold start.

	A missing model, a mock without generate_audio, or a failed call must not
	stop load_models.
	"""
	if tts_model is None or voice is None:
		return
	generate = getattr(tts_model, "generate_audio", None)
	if not callable(generate):
		return
	try:
		generate(voice, "Bonjour.")
	except Exception as err:
		NOTIFIER.send_notification(
			EnumMcs.MicroservicesNames.STS,
			1,
			f"Pocket TTS warm-up skipped: {err}",
		)


def _samples_to_wav(samples, sample_rate: int) -> bytes:
	"""
	Wrap a Pocket TTS float waveform in a self-contained WAV.

	The web client decodes each chunk via AudioContext.decodeAudioData, which
	only accepts self-contained encoded files (WAV/Ogg/...), not raw PCM frames.
	Pocket TTS streams 24 kHz mono float audio in [-1, 1].
	"""
	audio = _as_float32(samples)
	if audio.size == 0:
		return b""
	pcm = (np.clip(audio, -1.0, 1.0) * 32767.0).round().astype(np.int16).tobytes()
	wav_buffer = io.BytesIO()
	with wave.open(wav_buffer, "wb") as wav_file:
		wav_file.setnchannels(1)
		wav_file.setsampwidth(2)
		wav_file.setframerate(sample_rate)
		wav_file.writeframes(pcm)
	return wav_buffer.getvalue()


def _as_float32(samples):
	try:
		import torch
	except ImportError:
		torch = None
	if torch is not None and isinstance(samples, torch.Tensor):
		return samples.detach().to(device="cpu", dtype=torch.float32).reshape(-1).numpy()
	return np.asarray(samples, dtype=np.float32).reshape(-1)
