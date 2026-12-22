##
## Talkup Project, 2026
## TalkUp.AI
## OpenRouter chat completions (remote LLM).
##

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from collections.abc import Iterator

from .enumMcs import EnumMcs
from .notifications import Notifications

NOTIFIER = Notifications()

DEFAULT_BASE_URL = "https://openrouter.ai/api/v1"
DEFAULT_MODEL = "mistralai/mistral-small-3.2-24b-instruct"


def _delta_text(event: dict) -> str:
	"""Text of one streamed chat completion event."""
	error = event.get("error")
	if error:
		message = error.get("message") if isinstance(error, dict) else error
		raise ValueError(f"OpenRouter stream error: {message}")
	choices = event.get("choices") or []
	if not choices:
		return ""
	content = (choices[0].get("delta") or {}).get("content") or ""
	if isinstance(content, list):
		content = "".join(
			p.get("text", "")
			for p in content
			if isinstance(p, dict) and p.get("type") == "text"
		)
	return content if isinstance(content, str) else ""


def iter_sse_text(lines) -> Iterator[str]:
	"""Text deltas of an OpenRouter server-sent event stream, line by line."""
	for raw in lines:
		line = raw.decode("utf-8", errors="replace") if isinstance(raw, bytes) else raw
		line = line.strip()
		# Blank lines separate events; ": OPENROUTER PROCESSING" is a keep-alive.
		if not line or line.startswith(":") or not line.startswith("data:"):
			continue
		data = line[len("data:"):].strip()
		if data == "[DONE]":
			return
		try:
			event = json.loads(data)
		except json.JSONDecodeError:
			continue
		text = _delta_text(event)
		if text:
			yield text


def stream_openrouter_response(
	messages: list[dict[str, str]],
	*,
	api_key: str,
	model: str,
	max_tokens: int,
	base_url: str = DEFAULT_BASE_URL,
) -> Iterator[str]:
	"""
	Calls OpenRouter /chat/completions with `stream: true` and yields the text as
	the model writes it. Raises when the request fails or nothing is written.
	"""
	url = f"{base_url.rstrip('/')}/chat/completions"
	payload = {
		"model": model,
		"messages": messages,
		"max_tokens": max_tokens,
		"temperature": 0.75,
		"top_p": 0.92,
		"stream": True,
	}
	headers = {
		"Authorization": f"Bearer {api_key}",
		"Content-Type": "application/json",
		"Accept": "text/event-stream",
		"HTTP-Referer": os.environ.get("OPENROUTER_HTTP_REFERER", "https://talkup.ai"),
		"X-Title": os.environ.get("OPENROUTER_APP_TITLE", "TalkUp.AI"),
	}
	req = urllib.request.Request(
		url, data=json.dumps(payload).encode("utf-8"), headers=headers, method="POST"
	)

	wrote = False
	try:
		with urllib.request.urlopen(req, timeout=120) as resp:
			for text in iter_sse_text(resp):
				wrote = True
				yield text
	except urllib.error.HTTPError as err:
		detail = err.read().decode("utf-8", errors="replace")[:500]
		NOTIFIER.send_notification(
			EnumMcs.MicroservicesNames.STS,
			1,
			f"OpenRouter HTTP {err.code}: {detail}",
		)
		raise
	except Exception as err:
		NOTIFIER.send_notification(
			EnumMcs.MicroservicesNames.STS,
			1,
			f"OpenRouter stream failed: {err}",
		)
		raise

	if not wrote:
		raise ValueError("OpenRouter returned empty content")
