##
## Talkup Project, 2026
## TalkUp.AI
## File description:
## The recruiter's reply as a stream of spoken sentences: cleaning of the LLM
## text, sentence splitting while the tokens arrive, and a read-ahead thread so
## the LLM keeps writing while a sentence is synthesized.
##

from __future__ import annotations

import queue
import re
import threading
from collections.abc import Iterable, Iterator
from typing import TypeVar

T = TypeVar("T")

_ROLE_LABEL_PATTERN = re.compile(r"(?im)(?:^|[\n\t])\s*(system|user|assistant)\s*:\s*")
_BRACKET_PLACEHOLDER_PATTERN = re.compile(r"\[[^\]]+\]")

# End of a sentence: . ! ? or … (possibly repeated), closing quotes or
# brackets, then a space. A line break ends one too.
_SENTENCE_END = re.compile(r"[.!?…]+[\"»)\]]*\s+|\n+")
# A dot after these words does not end the sentence ("M. Durand").
_ABBREVIATIONS = frozenset({"m", "mm", "mme", "mmes", "mlle", "dr", "pr", "me", "st", "ste", "cf", "ex", "p", "n", "vs"})
_WORD_BEFORE_DOT = re.compile(r"([\wÀ-ÿ°]+)\.$")
# A sentence this short waits for the next one: Pocket TTS phrases a lone
# "Bien." poorly.
MIN_SENTENCE_CHARS = 12
# A sentence this long without an end is cut at a comma, so the voice does
# not wait for the whole of it.
MAX_SENTENCE_CHARS = 160
_CLAUSE_END = re.compile(r"[,;:]\s+")
_MIN_CLAUSE_CHARS = 40


def strip_bracket_placeholders(text: str) -> str:
	"""Remove LLM placeholders like [Prenom du candidat] from spoken output."""
	cleaned = _BRACKET_PLACEHOLDER_PATTERN.sub("", text)
	cleaned = re.sub(r"\s{2,}", " ", cleaned)
	cleaned = re.sub(r"Bonjour\s+!", "Bonjour !", cleaned, flags=re.IGNORECASE)
	return cleaned.strip()


def sanitize_llm_response(text: str) -> str:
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
	return strip_bracket_placeholders(cleaned)


def _ends_on_abbreviation(text: str) -> bool:
	match = _WORD_BEFORE_DOT.search(text.rstrip())
	if not match:
		return False
	word = match.group(1)
	if word.isdigit():
		# "1. " opens a list item; "en 2020. " ends a sentence.
		line = text.rstrip()[: match.start()].rsplit("\n", 1)[-1]
		return not line.strip()
	return word.lower() in _ABBREVIATIONS


def _next_cut(buffer: str, start: int) -> int | None:
	"""Index just after the first sentence end in `buffer` past `start`."""
	for match in _SENTENCE_END.finditer(buffer, start):
		head = buffer[: match.end()]
		if "\n" not in match.group(0) and _ends_on_abbreviation(head):
			continue
		if len(strip_bracket_placeholders(head)) < MIN_SENTENCE_CHARS:
			continue
		return match.end()
	if len(buffer) >= MAX_SENTENCE_CHARS:
		clauses = [
			m.end() for m in _CLAUSE_END.finditer(buffer) if m.end() >= _MIN_CLAUSE_CHARS
		]
		if clauses:
			return clauses[-1]
	return None


def split_sentences(pieces: Iterable[str]) -> Iterator[str]:
	"""
	Cleaned sentences of a reply whose text arrives in `pieces` (LLM tokens or
	the whole text at once). A role marker ("user:") ends the reply, as
	sanitize_llm_response does for a whole text.
	"""
	buffer = ""
	for piece in pieces:
		if not piece:
			continue
		buffer += piece.replace("\r", "\n").replace("\t", " ")
		marker = _ROLE_LABEL_PATTERN.search(buffer)
		if marker:
			buffer = buffer[: marker.start()]
		while True:
			cut = _next_cut(buffer, 0)
			if cut is None:
				break
			sentence = sanitize_llm_response(buffer[:cut])
			buffer = buffer[cut:]
			if sentence:
				yield sentence
		if marker:
			break
	sentence = sanitize_llm_response(buffer)
	if sentence:
		yield sentence


_DONE = object()


class _Raised:
	def __init__(self, error: BaseException) -> None:
		self.error = error


def prefetch(items: Iterable[T]) -> Iterator[T]:
	"""
	Reads `items` ahead in a thread: the next sentence is being written while
	the current one is synthesized. Stopping early (break, close) stops the
	reading after the item in progress. An error is raised where it happened.
	"""
	inbox: queue.Queue[object] = queue.Queue()
	stop = threading.Event()

	def read() -> None:
		source = iter(items)
		try:
			for item in source:
				inbox.put(item)
				if stop.is_set():
					break
		except BaseException as err:  # noqa: BLE001 - re-raised by the reader
			inbox.put(_Raised(err))
		finally:
			close = getattr(source, "close", None)
			if close is not None:
				try:
					close()
				except Exception:
					pass
			inbox.put(_DONE)

	reader = threading.Thread(target=read, name="reply-prefetch", daemon=True)
	reader.start()
	try:
		while True:
			item = inbox.get()
			if item is _DONE:
				return
			if isinstance(item, _Raised):
				raise item.error
			yield item  # type: ignore[misc]
	finally:
		stop.set()
