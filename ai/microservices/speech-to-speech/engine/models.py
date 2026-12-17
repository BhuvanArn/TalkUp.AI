##
## Talkup Project, 2025
## TalkUp.AI
## File description:
## Defines the core models and utilities for the Speech-to-Speech processing module
## including model loading and response generation.
##

from __future__ import annotations

import gc
import threading
import traceback
import torch

from dataclasses import dataclass
from pathlib import Path
import re
from faster_whisper import WhisperModel
from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig

from .enumMcs import EnumMcs
from .notifications import Notifications
from .openrouter import generate_openrouter_response
from .personas import (
	VOICE_MALE,
	VOICE_MARC,
	VOICE_PROMPT_LOUIS,
	VOICE_PROMPT_MARC,
	VOICE_PROMPT_SOPHIE,
	index_tts_voices,
	select_voice,
)
from .spoken_text import spell_for_speech
from .settings import STSSettings
from .tts_audio import _resolve_voice_prompt, _samples_to_wav, _warm_up_tts

NOTIFIER = Notifications()
_TTS_LOCK = threading.Lock()

@dataclass
class STSModels:
	"""
	Represents the collection of models used for speech-to-speech processing.
	"""
	settings: STSSettings
	whisper_model: WhisperModel
	tts_model: object
	tts_voice: object
	tts_voices: dict[str, object]
	llm_backend: str
	hf_model: object | None
	hf_tokenizer: object | None


_ROLE_LABEL_PATTERN = re.compile(r"(?im)(?:^|[\n\t])\s*(system|user|assistant)\s*:\s*")
_BRACKET_PLACEHOLDER_PATTERN = re.compile(r"\[[^\]]+\]")


def _strip_bracket_placeholders(text: str) -> str:
	"""Remove LLM placeholders like [Prenom du candidat] from spoken output."""
	cleaned = _BRACKET_PLACEHOLDER_PATTERN.sub("", text)
	cleaned = re.sub(r"\s{2,}", " ", cleaned)
	cleaned = re.sub(r"Bonjour\s+!", "Bonjour !", cleaned, flags=re.IGNORECASE)
	return cleaned.strip()


def _sanitize_llm_response(text: str) -> str:
	"""
	Removes accidental role markers and dialogue continuation from the generated text.
	"""
	if not text:
		return ""

	cleaned = text.replace("\r", "\n").strip()
	cleaned = cleaned.replace("\t", " ")
	match = _ROLE_LABEL_PATTERN.search(cleaned)
	if match:
		cleaned = cleaned[: match.start()].strip()

	lines = [line.strip() for line in cleaned.splitlines() if line.strip()]
	filtered_lines: list[str] = []
	for line in lines:
		if line.lower().startswith(("system:", "user:", "assistant:")):
			break
		filtered_lines.append(line)

	cleaned = " ".join(filtered_lines).strip()
	cleaned = re.sub(r"\s{2,}", " ", cleaned)
	return _strip_bracket_placeholders(cleaned)


def _is_valid_llm_model_dir(model_path: str) -> tuple[bool, str]:
	"""Checks that a local Transformers model directory is a full checkpoint."""
	path = Path(model_path)

	if not path.is_dir():
		return False, f"LLM path does not exist: {model_path}"

	if (path / "config.json").is_file():
		return True, "ok"

	if (path / "adapter_config.json").is_file():
		return False, (
			f"LLM path {model_path} looks like a LoRA adapter only (adapter_config.json found, "
			"config.json missing). Mount a full base model directory."
		)

	return False, f"Invalid LLM directory at {model_path}: missing config.json"

def _free_gpu_memory() -> None:
	"""
	Frees up GPU memory by collecting garbage and emptying the CUDA cache.
	"""
	gc.collect()
	if torch.cuda.is_available():
		torch.cuda.empty_cache()

def _load_whisper_model(model_path: str) -> WhisperModel:
	"""
	Loads the Whisper model from the specified path.
	Tries multiple device and compute type combinations to find a compatible configuration.
	"""
	# Prefer the GPU: int8_float16 fits comfortably on a 4 GB card and is far
	# faster and more accurate than CPU int8. float16 is the next best when
	# memory allows, and CPU int8 is the last-resort fallback.
	attempts = [
		("cuda", "int8_float16"),
		("cuda", "float16"),
		("cpu", "int8"),
	]
	last_error = None

	for device, compute_type in attempts:
		try:
			NOTIFIER.send_notification(
				EnumMcs.MicroservicesNames.STS,
				0,
				f"Trying Whisper on {device} with {compute_type}...",
			)
			return WhisperModel(model_path, device=device, compute_type=compute_type)
		except Exception as err:
			last_error = err
			NOTIFIER.send_notification(
				EnumMcs.MicroservicesNames.STS,
				1,
				f"Whisper load failed on {device}/{compute_type}: {err}",
			)
	raise RuntimeError(f"Unable to load Whisper model from {model_path}: {last_error}")

def _init_hf_offload(settings: STSSettings):
	is_valid_llm_dir, llm_reason = _is_valid_llm_model_dir(settings.llm_path)
	if not is_valid_llm_dir:
		NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 1, f"Transformers initialization skipped: {llm_reason}")
		return None, None, "none"

	try:
		NOTIFIER.send_notification(
			EnumMcs.MicroservicesNames.STS,
			0,
			"Trying Transformers backend with GPU+CPU offload "
			f"(GPU={settings.llm_gpu_max_memory}, CPU={settings.llm_cpu_max_memory})...",
		)

		hf_tokenizer = AutoTokenizer.from_pretrained(
			settings.llm_path,
			trust_remote_code=True,
			local_files_only=True,
		)

		has_cuda = torch.cuda.is_available()
		quant_cfg = None
		if has_cuda:
			quant_cfg = BitsAndBytesConfig(
				load_in_4bit=True,
				bnb_4bit_quant_type="nf4",
				bnb_4bit_use_double_quant=True,
				bnb_4bit_compute_dtype=torch.float16,
			)

		max_memory = {"cpu": settings.llm_cpu_max_memory}
		if has_cuda:
			max_memory[0] = settings.llm_gpu_max_memory

		hf_model = AutoModelForCausalLM.from_pretrained(
			settings.llm_path,
			trust_remote_code=True,
			local_files_only=True,
			low_cpu_mem_usage=True,
			device_map="auto",
			max_memory=max_memory,
			quantization_config=quant_cfg,
			torch_dtype=torch.float16 if has_cuda else torch.float32,
		)
		hf_model.eval()
		NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 0, "Transformers offload backend initialized successfully")
		return hf_model, hf_tokenizer, "hf"
	except Exception as err:
		NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 1, f"Transformers offload init failed ({type(err).__name__}): {err}")
		NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 1, traceback.format_exc().strip())
		_free_gpu_memory()
		return None, None, "none"

def load_models(settings: STSSettings) -> STSModels:
	"""
	Loads all required models for the Speech-to-Speech processing module.
	"""
	whisper_model = _load_whisper_model(settings.whisper_model_path)

	hf_model = None
	hf_tokenizer = None
	llm_backend = "none"

	if settings.llm_backend == "openrouter":
		if settings.openrouter_api_key:
			llm_backend = "openrouter"
			NOTIFIER.send_notification(
				EnumMcs.MicroservicesNames.STS,
				0,
				f"LLM: ACTIVE (OpenRouter model={settings.openrouter_model})",
			)
		else:
			NOTIFIER.send_notification(
				EnumMcs.MicroservicesNames.STS,
				1,
				"LLM_BACKEND=openrouter but OPENROUTER_API_KEY is missing",
			)

	if llm_backend == "none" and settings.llm_backend in {"auto", "hf"}:
		hf_model, hf_tokenizer, llm_backend = _init_hf_offload(settings)

	if llm_backend == "none" and settings.llm_backend != "openrouter":
		NOTIFIER.send_notification(
			EnumMcs.MicroservicesNames.STS,
			1,
			"LLM initialization failed for all backends, STS will use fallback text responses",
		)

	NOTIFIER.send_notification(
		EnumMcs.MicroservicesNames.STS,
		0,
		f"Loading Kyutai Pocket TTS ({settings.tts_language})...",
	)
	tts_model = _load_pocket_model(settings)
	sophie_voice = _load_pocket_voice(
		tts_model,
		settings.tts_voice_sophie,
		VOICE_PROMPT_SOPHIE,
		"Sophie",
	)
	if sophie_voice is None:
		raise RuntimeError("Unable to load the Sophie Pocket TTS voice")
	tts_voices = index_tts_voices(
		sophie_voice,
		{
			VOICE_MALE: _load_pocket_voice(
				tts_model,
				settings.tts_voice_louis,
				VOICE_PROMPT_LOUIS,
				"Louis",
			),
			VOICE_MARC: _load_pocket_voice(
				tts_model,
				settings.tts_voice_marc,
				VOICE_PROMPT_MARC,
				"Marc",
			),
		},
	)
	NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 0, "Kyutai Pocket TTS loaded")
	_warm_up_tts(tts_model, sophie_voice)

	NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 0, "============================================================")
	NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 0, "All models loaded successfully!")
	if llm_backend == "openrouter":
		pass  # already logged
	elif llm_backend == "hf":
		NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 0, "LLM: ACTIVE (Transformers offload)")
	elif llm_backend == "none":
		NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 2, "LLM: DISABLED (fallback mode)")
	NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 0, "STT: ACTIVE")
	NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 0, "TTS: ACTIVE")
	NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 0, "============================================================")

	return STSModels(
		settings=settings,
		whisper_model=whisper_model,
		tts_model=tts_model,
		tts_voice=sophie_voice,
		tts_voices=tts_voices,
		llm_backend=llm_backend,
		hf_model=hf_model,
		hf_tokenizer=hf_tokenizer,
	)

def generate_ai_response(models: STSModels, messages: list[dict[str, str]]) -> str:
	"""
	Generates an AI response based on the provided messages and models.
	"""
	if models.llm_backend == "openrouter":
		try:
			text = generate_openrouter_response(
				messages,
				api_key=models.settings.openrouter_api_key,
				model=models.settings.openrouter_model,
				max_tokens=models.settings.llm_max_new_tokens,
				base_url=models.settings.openrouter_base_url,
			)
			return _sanitize_llm_response(text)
		except Exception:
			return "Je rencontre une indisponibilite temporaire du modele de reponse. Peux-tu reformuler ta phrase ?"

	if models.llm_backend == "hf" and models.hf_model is not None and models.hf_tokenizer is not None:
		try:
			if hasattr(models.hf_tokenizer, "apply_chat_template") and getattr(models.hf_tokenizer, "chat_template", None):
				prompt = models.hf_tokenizer.apply_chat_template(
					messages,
					tokenize=False,
					add_generation_prompt=True,
				)
			else:
				prompt = "\n".join([f"{m['role']}: {m['content']}" for m in messages]) + "\nassistant:"

			inputs = models.hf_tokenizer(prompt, return_tensors="pt")
			target_device = models.hf_model.device
			if hasattr(target_device, "type") and target_device.type != "meta":
				inputs = {k: v.to(target_device) for k, v in inputs.items()}

			with torch.inference_mode():
				output = models.hf_model.generate(
					**inputs,
					do_sample=True,
					temperature=0.75,
					top_p=0.92,
					max_new_tokens=models.settings.llm_max_new_tokens,
					pad_token_id=models.hf_tokenizer.eos_token_id,
				)

			prompt_tokens = inputs["input_ids"].shape[1]
			generated_tokens = output[0][prompt_tokens:]
			text = models.hf_tokenizer.decode(generated_tokens, skip_special_tokens=True).strip()
			if text:
				return _sanitize_llm_response(text)
		except Exception as err:
			NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 1, f"Transformers generation failed ({type(err).__name__}): {err}")
			NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 1, traceback.format_exc().strip())
			_free_gpu_memory()

	return "Je rencontre une indisponibilite temporaire du modele de reponse. Peux-tu reformuler ta phrase ?"

def _load_pocket_model(settings: STSSettings):
	"""Load the French Pocket TTS weights. Generation knobs stay on the model."""
	try:
		from pocket_tts import TTSModel
	except ImportError as err:
		raise RuntimeError(
			"pocket-tts is not installed. Install speech-to-speech/requirements.txt"
		) from err

	kwargs: dict[str, object] = {
		"language": settings.tts_language,
		"sampler_decode_steps": settings.tts_sampler_decode_steps,
		"quantize": settings.tts_quantize,
	}
	if settings.tts_temperature is not None:
		kwargs["temp"] = settings.tts_temperature
	if settings.tts_noise_clamp is not None:
		kwargs["noise_clamp"] = settings.tts_noise_clamp
	if settings.tts_eos_threshold is not None:
		kwargs["eos_threshold"] = settings.tts_eos_threshold
	return TTSModel.load_model(**kwargs)


def _load_pocket_voice(model, prompt: str, fallback: str, label: str):
	resolved = _resolve_voice_prompt(prompt, fallback, label)
	try:
		state = model.get_state_for_audio_prompt(resolved)
	except Exception as err:
		if resolved == fallback:
			NOTIFIER.send_notification(
				EnumMcs.MicroservicesNames.STS,
				1,
				f"Pocket {label} voice failed ({resolved}): {err}",
			)
			return None
		NOTIFIER.send_notification(
			EnumMcs.MicroservicesNames.STS,
			1,
			f"Pocket {label} voice failed ({resolved}): {err}. Retrying {fallback}",
		)
		try:
			state = model.get_state_for_audio_prompt(fallback)
		except Exception as fallback_err:
			NOTIFIER.send_notification(
				EnumMcs.MicroservicesNames.STS,
				1,
				f"Pocket {label} fallback failed ({fallback}): {fallback_err}",
			)
			return None
		resolved = fallback
	NOTIFIER.send_notification(
		EnumMcs.MicroservicesNames.STS,
		0,
		f"Pocket {label} voice loaded ({resolved})",
	)
	return state


def synthesize_tts_chunks(models: STSModels, text: str, voice_id: str | None = None):
	"""
	Synthesizes TTS chunks from the given text using Kyutai Pocket TTS.

	Every yielded chunk is a self-contained WAV so the web client can decode it
	directly with AudioContext.decodeAudioData.

	voice_id selects Sophie (estelle), Louis (charles) or Marc (javert). An unknown
	id, or a prompt that failed to load, falls back to Sophie.
	"""
	cleaned = spell_for_speech(text or "")
	if not cleaned:
		return

	voice = select_voice(models.tts_voices, voice_id, models.tts_voice)
	model = models.tts_model
	sample_rate = int(model.sample_rate)
	kwargs: dict[str, object] = {"copy_state": models.settings.tts_copy_state}
	if models.settings.tts_frames_after_eos is not None:
		kwargs["frames_after_eos"] = models.settings.tts_frames_after_eos

	# One generation at a time: Pocket TTS mutates model state and is not thread-safe.
	with _TTS_LOCK:
		stream = getattr(model, "generate_audio_stream", None)
		if stream is not None:
			for chunk in stream(voice, cleaned, **kwargs):
				wav_bytes = _samples_to_wav(chunk, sample_rate)
				if wav_bytes:
					yield wav_bytes
			return

		audio = model.generate_audio(voice, cleaned, **kwargs)
		wav_bytes = _samples_to_wav(audio, sample_rate)
		if wav_bytes:
			yield wav_bytes
