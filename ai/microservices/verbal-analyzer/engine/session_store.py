##
## Talkup Project, 2026
## TalkUp.AI
## In-memory per-session store for Verbal Analyzer.
##

from __future__ import annotations

import time
from collections.abc import Callable
from dataclasses import dataclass, field
from threading import Lock

from .analyzer import analyze_turn, build_session_aggregate
from .schemas import (
	AnalyzeTurnRequest,
	SessionAggregate,
	SessionSummary,
	TurnAnalysis,
	VerbalAnalysisResult,
)


@dataclass
class _SessionState:
	interview_id: str
	user_id: str | None = None
	turn_analyses: list[TurnAnalysis] = field(default_factory=list)
	transcriptions: list[str] = field(default_factory=list)
	last_access: float = 0.0


class SessionStore:
	"""Thread-safe in-memory store isolated by interview_id.

	A finalized session is kept aside until the TTL and restored, history
	included, if a late turn arrives: each persist replaces the whole backend
	record, so starting over would shrink the analysis to the late turns only.
	Late turns do happen:
	- the analysis of the last answer can land after the finalize sent on
	  session_end (they are separate tasks in the STS);
	- a candidate can come back after the idle finalize here (10 min by default)
	  and before the STS evicts the interview (30 min).
	"""

	def __init__(
		self,
		ttl_sec: int = 7200,
		history_max_turns: int = 30,
		idle_sec: int = 600,
		clock: Callable[[], float] = time.monotonic,
	) -> None:
		self._ttl_sec = ttl_sec
		# The TTL purge drops data without persisting it: never let it run
		# before the idle sweep has had a chance to finalize the session.
		self._purge_after_sec = max(ttl_sec, idle_sec * 2)
		self._idle_sec = idle_sec
		self._history_max_turns = history_max_turns
		self._clock = clock
		self._lock = Lock()
		self._sessions: dict[str, _SessionState] = {}
		self._finalized: dict[str, _SessionState] = {}

	def _purge_expired(self) -> None:
		now = self._clock()
		for store in (self._sessions, self._finalized):
			expired = [
				sid
				for sid, state in store.items()
				if now - state.last_access > self._purge_after_sec
			]
			for sid in expired:
				store.pop(sid, None)

	def clear(self, interview_id: str) -> bool:
		with self._lock:
			finalized = self._finalized.pop(interview_id, None)
			active = self._sessions.pop(interview_id, None)
			return active is not None or finalized is not None

	def active_session_count(self) -> int:
		with self._lock:
			self._purge_expired()
			return len(self._sessions)

	def analyze_turn(self, request: AnalyzeTurnRequest) -> VerbalAnalysisResult:
		with self._lock:
			self._purge_expired()
			state = self._sessions.get(request.interview_id)
			if state is None:
				state = self._finalized.pop(request.interview_id, None) or _SessionState(
					interview_id=request.interview_id,
					user_id=request.user_id,
				)
				self._sessions[request.interview_id] = state

			state.last_access = self._clock()
			if request.user_id:
				state.user_id = request.user_id

			turn_analysis = analyze_turn(request.transcription, request.job_context)
			state.turn_analyses.append(turn_analysis)
			state.transcriptions.append(request.transcription)

			if len(state.turn_analyses) > self._history_max_turns:
				state.turn_analyses = state.turn_analyses[-self._history_max_turns :]
				state.transcriptions = state.transcriptions[-self._history_max_turns :]

			turn_index = (
				request.turn_index
				if request.turn_index is not None
				else len(state.turn_analyses)
			)
			aggregate = build_session_aggregate(state.turn_analyses)

		return VerbalAnalysisResult(
			interview_id=request.interview_id,
			request_id=request.request_id,
			turn_index=turn_index,
			turn=turn_analysis,
			aggregate=aggregate,
		)

	def finalize(self, interview_id: str) -> SessionSummary | None:
		with self._lock:
			state = self._sessions.pop(interview_id, None)
			if state is None:
				return None
			return self._close(state)

	def finalize_idle(self) -> list[SessionSummary]:
		"""Finalize the sessions idle for too long and return those to persist.

		Sessions are popped under the lock, so that a concurrent finalize and
		this sweep never both get the same one. Empty sessions are dropped.
		"""
		with self._lock:
			now = self._clock()
			idle = [
				sid
				for sid, state in self._sessions.items()
				if now - state.last_access >= self._idle_sec
			]
			states = [self._sessions.pop(sid) for sid in idle]
			return [self._close(state) for state in states if state.turn_analyses]

	def _close(self, state: _SessionState) -> SessionSummary:
		"""Build the summary of a popped session. Call with the lock held."""
		self._finalized[state.interview_id] = state
		turns = [
			{
				"transcription": text,
				"analysis": analysis.model_dump(),
			}
			for text, analysis in zip(state.transcriptions, state.turn_analyses)
		]
		return SessionSummary(
			interview_id=state.interview_id,
			aggregate=build_session_aggregate(state.turn_analyses),
			turns=turns,
		)

	def get_aggregate(self, interview_id: str) -> SessionAggregate | None:
		with self._lock:
			state = self._sessions.get(interview_id)
			if state is None:
				return None
			state.last_access = self._clock()
			return build_session_aggregate(state.turn_analyses)
