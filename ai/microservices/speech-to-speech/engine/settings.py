##
## Talkup Project, 2026
## TalkUp.AI
## File description:
## Speech-to-Speech processing module settings and configuration loader.
##

from __future__ import annotations

import json
import os

from dataclasses import dataclass
from pathlib import Path

from .enumMcs import EnumMcs
from .notifications import Notifications
from .personas import (
	VOICE_PROMPT_LOUIS,
	VOICE_PROMPT_MARC,
	VOICE_PROMPT_SOPHIE,
	fallback_system_prompt,
)

NOTIFIER = Notifications()

@dataclass(frozen=True)
class STSSettings:
	"""
	Settings for the Speech-to-Speech processing module.
	"""
	llm_path: str
	system_prompt: str
	tts_language: str
	tts_voice_sophie: str
	tts_voice_louis: str
	tts_voice_marc: str
	# None keeps the French model's own recommended value.
	tts_temperature: float | None
	tts_sampler_decode_steps: int
	tts_noise_clamp: float | None
	tts_eos_threshold: float | None
	tts_quantize: bool
	tts_frames_after_eos: int | None
	# True copies the voice state per utterance so the next turn stays stable.
	tts_copy_state: bool
	whisper_model_path: str
	llm_backend: str
	llm_gpu_max_memory: str
	llm_cpu_max_memory: str
	llm_max_new_tokens: int
	queue_maxsize: int
	openrouter_api_key: str
	openrouter_model: str
	openrouter_base_url: str

DEFAULT_SETTINGS = STSSettings(
	llm_path="/app/llm/sup-it-v3-merged",
	system_prompt=fallback_system_prompt(),
	tts_language="french",
	tts_voice_sophie="/app/models/pocket/sophie.safetensors",
	tts_voice_louis="/app/models/pocket/louis.safetensors",
	tts_voice_marc="/app/models/pocket/marc.safetensors",
	tts_temperature=None,
	tts_sampler_decode_steps=1,
	tts_noise_clamp=None,
	tts_eos_threshold=None,
	tts_quantize=False,
	tts_frames_after_eos=None,
	tts_copy_state=True,
	whisper_model_path="/app/models/whisper/faster-whisper-large-v3",
	llm_backend="auto",
	llm_gpu_max_memory="2GiB",
	llm_cpu_max_memory="16GiB",
	llm_max_new_tokens=320,
	queue_maxsize=32,
	openrouter_api_key="",
	openrouter_model="mistralai/mistral-small-3.2-24b-instruct",
	openrouter_base_url="https://openrouter.ai/api/v1",
)

def _normalize_llm_backend(raw: str) -> str:
	"""openrouter = remote API. auto/hf = on-pod Transformers. vLLM is not shipped."""
	value = (raw or "auto").strip().lower()
	if value in {"local", "vllm"}:
		return "auto"
	return value


def _as_bool(value: object) -> bool:
	if isinstance(value, bool):
		return value
	return str(value).strip().lower() in {"1", "true", "yes", "on"}


def _optional_float(value: object) -> float | None:
	if value is None:
		return None
	if isinstance(value, str) and value.strip().lower() in {"", "none", "null"}:
		return None
	return float(value)


def _optional_int(value: object) -> int | None:
	if value is None:
		return None
	if isinstance(value, str) and value.strip().lower() in {"", "none", "null"}:
		return None
	return int(value)


def _env_override(key: str, defaults: dict[str, object]) -> None:
	value = os.environ.get(key)
	if value is not None and str(value).strip() != "":
		defaults[key] = value


def load_settings(config_path: Path | None = None) -> STSSettings:
	"""
	Loads the settings for the Speech-to-Speech processing module.
	"""
	resolved_config_path = config_path or Path(__file__).resolve().parent.parent / "config.json"
	# config.json (and the reads below) use UPPERCASE keys; map the lowercase
	# dataclass fields so the defaults survive a missing/empty/invalid config.
	defaults = {
		"LLM_PATH": DEFAULT_SETTINGS.llm_path,
		"SYSTEM_PROMPT": DEFAULT_SETTINGS.system_prompt,
		"TTS_LANGUAGE": DEFAULT_SETTINGS.tts_language,
		"TTS_VOICE_SOPHIE": DEFAULT_SETTINGS.tts_voice_sophie,
		"TTS_VOICE_LOUIS": DEFAULT_SETTINGS.tts_voice_louis,
		"TTS_VOICE_MARC": DEFAULT_SETTINGS.tts_voice_marc,
		"TTS_TEMPERATURE": DEFAULT_SETTINGS.tts_temperature,
		"TTS_SAMPLER_DECODE_STEPS": DEFAULT_SETTINGS.tts_sampler_decode_steps,
		"TTS_NOISE_CLAMP": DEFAULT_SETTINGS.tts_noise_clamp,
		"TTS_EOS_THRESHOLD": DEFAULT_SETTINGS.tts_eos_threshold,
		"TTS_QUANTIZE": DEFAULT_SETTINGS.tts_quantize,
		"TTS_FRAMES_AFTER_EOS": DEFAULT_SETTINGS.tts_frames_after_eos,
		"TTS_COPY_STATE": DEFAULT_SETTINGS.tts_copy_state,
		"WHISPER_MODEL_PATH": DEFAULT_SETTINGS.whisper_model_path,
		"LLM_BACKEND": DEFAULT_SETTINGS.llm_backend,
		"LLM_GPU_MAX_MEMORY": DEFAULT_SETTINGS.llm_gpu_max_memory,
		"LLM_CPU_MAX_MEMORY": DEFAULT_SETTINGS.llm_cpu_max_memory,
		"LLM_MAX_NEW_TOKENS": DEFAULT_SETTINGS.llm_max_new_tokens,
		"QUEUE_MAXSIZE": DEFAULT_SETTINGS.queue_maxsize,
		"OPENROUTER_API_KEY": DEFAULT_SETTINGS.openrouter_api_key,
		"OPENROUTER_MODEL": DEFAULT_SETTINGS.openrouter_model,
		"OPENROUTER_BASE_URL": DEFAULT_SETTINGS.openrouter_base_url,
	}

	try:
		raw_config = resolved_config_path.read_text(encoding="utf-8")
		if raw_config.strip():
			loaded_config = json.loads(raw_config)
			if isinstance(loaded_config, dict):
				defaults.update(loaded_config)
			else:
				NOTIFIER.send_notification(
					EnumMcs.MicroservicesNames.STS,
					1,
					f"Invalid config format in {resolved_config_path}, expected JSON object",
				)
		else:
			NOTIFIER.send_notification(
				EnumMcs.MicroservicesNames.STS,
				1,
				f"Config file is empty ({resolved_config_path}), using default values",
			)
	except FileNotFoundError:
		NOTIFIER.send_notification(
			EnumMcs.MicroservicesNames.STS,
			1,
			f"Config file not found ({resolved_config_path}), using default values",
		)
	except Exception as err:
		NOTIFIER.send_notification(
			EnumMcs.MicroservicesNames.STS,
			1,
			f"Unable to load config file {resolved_config_path}: {err}. Using default values",
		)

	# Environment / .env wins over config.json (e.g. LLM_BACKEND=openrouter).
	for env_key in (
		"LLM_PATH",
		"SYSTEM_PROMPT",
		"TTS_LANGUAGE",
		"TTS_VOICE_SOPHIE",
		"TTS_VOICE_LOUIS",
		"TTS_VOICE_MARC",
		"TTS_TEMPERATURE",
		"TTS_SAMPLER_DECODE_STEPS",
		"TTS_NOISE_CLAMP",
		"TTS_EOS_THRESHOLD",
		"TTS_QUANTIZE",
		"TTS_FRAMES_AFTER_EOS",
		"TTS_COPY_STATE",
		"WHISPER_MODEL_PATH",
		"LLM_BACKEND",
		"LLM_GPU_MAX_MEMORY",
		"LLM_CPU_MAX_MEMORY",
		"LLM_MAX_NEW_TOKENS",
		"QUEUE_MAXSIZE",
		"OPENROUTER_API_KEY",
		"OPENROUTER_MODEL",
		"OPENROUTER_BASE_URL",
	):
		_env_override(env_key, defaults)

	backend = _normalize_llm_backend(str(defaults["LLM_BACKEND"]))
	key_set = bool(str(defaults["OPENROUTER_API_KEY"]).strip())
	NOTIFIER.send_notification(
		EnumMcs.MicroservicesNames.STS,
		0,
		f"STS config: LLM_BACKEND={backend}, OPENROUTER_API_KEY={'set' if key_set else 'MISSING'}",
	)

	return STSSettings(
		llm_path=str(defaults["LLM_PATH"]),
		system_prompt=str(defaults["SYSTEM_PROMPT"]),
		tts_language=str(defaults["TTS_LANGUAGE"]).strip() or "french",
		tts_voice_sophie=str(defaults["TTS_VOICE_SOPHIE"]).strip() or VOICE_PROMPT_SOPHIE,
		tts_voice_louis=str(defaults["TTS_VOICE_LOUIS"]).strip() or VOICE_PROMPT_LOUIS,
		tts_voice_marc=str(defaults["TTS_VOICE_MARC"]).strip() or VOICE_PROMPT_MARC,
		tts_temperature=_optional_float(defaults["TTS_TEMPERATURE"]),
		tts_sampler_decode_steps=int(defaults["TTS_SAMPLER_DECODE_STEPS"]),
		tts_noise_clamp=_optional_float(defaults["TTS_NOISE_CLAMP"]),
		tts_eos_threshold=_optional_float(defaults["TTS_EOS_THRESHOLD"]),
		tts_quantize=_as_bool(defaults["TTS_QUANTIZE"]),
		tts_frames_after_eos=_optional_int(defaults["TTS_FRAMES_AFTER_EOS"]),
		tts_copy_state=_as_bool(defaults["TTS_COPY_STATE"]),
		whisper_model_path=str(defaults["WHISPER_MODEL_PATH"]),
		llm_backend=_normalize_llm_backend(str(defaults["LLM_BACKEND"])),
		llm_gpu_max_memory=str(defaults["LLM_GPU_MAX_MEMORY"]),
		llm_cpu_max_memory=str(defaults["LLM_CPU_MAX_MEMORY"]),
		llm_max_new_tokens=int(defaults["LLM_MAX_NEW_TOKENS"]),
		queue_maxsize=int(defaults["QUEUE_MAXSIZE"]),
		openrouter_api_key=str(defaults["OPENROUTER_API_KEY"]).strip(),
		openrouter_model=str(defaults["OPENROUTER_MODEL"]).strip(),
		openrouter_base_url=str(defaults["OPENROUTER_BASE_URL"]).strip(),
	)
