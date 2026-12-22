"""Pocket TTS settings: French model, three voices, library generation knobs."""

from __future__ import annotations

import json

from engine.settings import load_settings


def test_defaults_keep_pocket_generation_knobs(tmp_path) -> None:
	config = tmp_path / "config.json"
	config.write_text("{}\n", encoding="utf-8")

	settings = load_settings(config)

	assert settings.tts_language == "french"
	assert settings.tts_voice_sophie.endswith("sophie.safetensors")
	assert settings.tts_voice_louis.endswith("louis.safetensors")
	assert settings.tts_voice_marc.endswith("marc.safetensors")
	assert settings.tts_temperature is None
	assert settings.tts_noise_clamp is None
	assert settings.tts_eos_threshold is None
	assert settings.tts_frames_after_eos is None
	assert settings.tts_sampler_decode_steps == 1
	assert settings.tts_quantize is False
	assert settings.tts_copy_state is True


def test_config_can_override_generation_knobs(tmp_path) -> None:
	config = tmp_path / "config.json"
	config.write_text(
		json.dumps(
			{
				"TTS_LANGUAGE": "french_24l",
				"TTS_TEMPERATURE": 0.4,
				"TTS_SAMPLER_DECODE_STEPS": 2,
				"TTS_NOISE_CLAMP": 0.5,
				"TTS_EOS_THRESHOLD": -3.5,
				"TTS_QUANTIZE": True,
				"TTS_FRAMES_AFTER_EOS": 2,
				"TTS_COPY_STATE": False,
			}
		),
		encoding="utf-8",
	)

	settings = load_settings(config)

	assert settings.tts_language == "french_24l"
	assert settings.tts_temperature == 0.4
	assert settings.tts_sampler_decode_steps == 2
	assert settings.tts_noise_clamp == 0.5
	assert settings.tts_eos_threshold == -3.5
	assert settings.tts_quantize is True
	assert settings.tts_frames_after_eos == 2
	assert settings.tts_copy_state is False


def test_retired_vllm_backend_uses_transformers(tmp_path) -> None:
	config = tmp_path / "config.json"
	config.write_text('{"LLM_BACKEND": "vllm"}\n', encoding="utf-8")

	settings = load_settings(config)

	assert settings.llm_backend == "auto"
