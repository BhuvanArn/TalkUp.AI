##
## Talkup Project, 2026
## TalkUp.AI
## File description:
## A candidate who speaks again before the recruiter's reply is heard: the
## reply is cancelled and the candidate's text waits for the rest of the answer.
##

from __future__ import annotations

import time
from threading import Lock

from .interview_flow import IDLE_TTL_SECONDS, InterviewFlowStore

_CANCELLED = "cancelled"
_REPLYING = "replying"
# Turns remembered per interview: a cancel only ever names one of the last few.
_MAX_TURNS = 16
# The web's turn ids are UUIDs and interview ids come from the server: longer
# ones are not ours.
_MAX_ID_LENGTH = 128


class _Interview:
	def __init__(self, now: float) -> None:
		# Turn id -> _CANCELLED or _REPLYING, oldest first.
		self.turns: dict[str, str] = {}
		# What the candidate said in cancelled turns, for the next one.
		self.text = ""
		self.last_access = now


class TurnCancels:
	"""
	Cancels of a candidate's turn, by the turn id the web gives each answer.

	The cancel and the reply's first sentence race: the first one wins, under
	the lock. A cancel that comes after the first sentence left is refused, so
	a reply is either heard whole or not at all.

	In-memory, for one process, like InterviewFlowStore. An interview idle for
	IDLE_TTL_SECONDS is forgotten.
	"""

	_lock = Lock()
	_interviews: dict[str, _Interview] = {}
	clock = staticmethod(time.monotonic)

	@classmethod
	def _entry(cls, interview_id: str) -> _Interview:
		"""Call with the lock held."""
		now = cls.clock()
		expired = [
			key
			for key, entry in cls._interviews.items()
			if now - entry.last_access > IDLE_TTL_SECONDS
		]
		for key in expired:
			cls._interviews.pop(key, None)
		entry = cls._interviews.get(interview_id)
		if entry is None:
			entry = _Interview(now)
			cls._interviews[interview_id] = entry
		entry.last_access = now
		return entry

	@classmethod
	def _mark(cls, entry: _Interview, turn_id: str, state: str) -> None:
		entry.turns.pop(turn_id, None)
		entry.turns[turn_id] = state
		while len(entry.turns) > _MAX_TURNS:
			entry.turns.pop(next(iter(entry.turns)))

	@classmethod
	def cancel(cls, interview_id: str, turn_id: str) -> bool:
		"""Cancels the turn's reply, unless it has started. The turn may not
		have arrived yet: it is cancelled when it does.

		Refused for an interview with no live flow (made up, or ended), so a
		cancel never creates state on its own. Only possible miss: right after
		an STS restart, before the interview's next turn starts its flow.
		"""
		if len(interview_id) > _MAX_ID_LENGTH or len(turn_id) > _MAX_ID_LENGTH:
			return False
		# Ended by its farewell, the interview may still have an entry here.
		if InterviewFlowStore.is_ended(interview_id):
			return False
		with cls._lock:
			known = interview_id in cls._interviews
		if not known and InterviewFlowStore.peek(interview_id) is None:
			return False
		with cls._lock:
			entry = cls._entry(interview_id)
			if entry.turns.get(turn_id) == _REPLYING:
				return False
			cls._mark(entry, turn_id, _CANCELLED)
			return True

	@classmethod
	def is_cancelled(cls, interview_id: str | None, turn_id: str | None) -> bool:
		if not interview_id or not turn_id:
			return False
		with cls._lock:
			return cls._entry(interview_id).turns.get(turn_id) == _CANCELLED

	@classmethod
	def start_reply(cls, interview_id: str | None, turn_id: str | None) -> bool:
		"""The reply's first sentence is about to leave: from now on the turn
		cannot be cancelled. False when it was cancelled first."""
		if not interview_id or not turn_id:
			return True
		with cls._lock:
			entry = cls._entry(interview_id)
			if entry.turns.get(turn_id) == _CANCELLED:
				return False
			cls._mark(entry, turn_id, _REPLYING)
			return True

	@classmethod
	def keep_text(cls, interview_id: str, text: str) -> None:
		"""The candidate's text in a cancelled turn, for the next turn."""
		with cls._lock:
			cls._entry(interview_id).text = text

	@classmethod
	def has_text(cls, interview_id: str | None) -> bool:
		if not interview_id:
			return False
		with cls._lock:
			entry = cls._interviews.get(interview_id)
			return bool(entry and entry.text)

	@classmethod
	def take_text(cls, interview_id: str | None) -> str:
		"""The text kept for this turn, once."""
		if not interview_id:
			return ""
		with cls._lock:
			entry = cls._entry(interview_id)
			text, entry.text = entry.text, ""
			return text

	@classmethod
	def clear(cls, interview_id: str) -> None:
		"""The interview ended: nothing waits any more."""
		with cls._lock:
			cls._interviews.pop(interview_id, None)
