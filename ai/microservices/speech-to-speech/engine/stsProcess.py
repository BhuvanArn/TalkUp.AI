##
## Talkup Project, 2026
## TalkUp.AI
## File description:
## Speech-to-Speech processing module.
##

from __future__ import annotations

import asyncio
import base64
import binascii
import concurrent.futures
import json
import traceback

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from websockets.exceptions import ConnectionClosed
from .enumMcs import EnumMcs
from .models import STSModels, load_models
from .notifications import Notifications
from .queueService import StsQueueService
from .settings import load_settings
from .simulation_brief import SimulationBrief, SimulationBriefStore
from .interview_flow import InterviewFlowStore
from .turn_cancel import TurnCancels
from .verbal_analyzer_client import analyze_transcription, finalize_session
from .ws_auth import WsSessionClaims, authenticate_websocket, interview_id_allowed

app = FastAPI(title="TalkUp STS Service")

NOTIFIER = Notifications()

settings = load_settings()
models: STSModels = load_models(settings)
queue_service = StsQueueService(models=models, maxsize=settings.queue_maxsize)

# Ignore accidental double-fire from VAD (very small WebM blobs).
MIN_AUDIO_BYTES = 2048

async def _ws_send_json(websocket: WebSocket, send_lock: asyncio.Lock, payload: dict) -> None:
	async with send_lock:
		await websocket.send_text(json.dumps(payload))


class _TurnSender:
	"""Messages a turn sends before its final one, from the pipeline's thread.

	`on_transcription` sends the candidate's text before the reply is ready;
	`on_reply_chunk` sends each sentence of the reply with its audio as an
	`sts_chunk`. The pipeline calls them from its worker thread, so each send
	is scheduled on the event loop, in call order. `flush` waits for them: the
	turn's final message (sts_result, silent result or warning) goes last.

	Each message carries the turn's `turn_id`, when the web gave one.
	"""

	def __init__(
		self,
		websocket: WebSocket,
		send_lock: asyncio.Lock,
		request_id: int | None,
		turn_id: str | None = None,
	) -> None:
		self._websocket = websocket
		self._send_lock = send_lock
		self._request_id = request_id
		self._turn_id = turn_id
		self._loop = asyncio.get_running_loop()
		self._sends: list[concurrent.futures.Future] = []

	def _send(self, payload: dict) -> None:
		if self._request_id is not None:
			payload["request_id"] = self._request_id
		if self._turn_id:
			payload["turn_id"] = self._turn_id
		self._sends.append(
			asyncio.run_coroutine_threadsafe(
				_ws_send_json(self._websocket, self._send_lock, payload),
				self._loop,
			),
		)

	def on_transcription(self, text: str, merged: bool = False) -> None:
		"""`merged`: the text begins with a cancelled turn's, already shown."""
		payload: dict = {"type": "transcription", "text": text}
		if merged:
			payload["merged"] = True
		self._send(payload)

	def on_reply_chunk(self, index: int, text: str, audio_chunks: list[bytes]) -> None:
		self._send(
			{
				"type": "sts_chunk",
				"index": index,
				"text": text,
				"audio_chunks": [
					base64.b64encode(chunk).decode("ascii") for chunk in audio_chunks
				],
			},
		)

	async def flush(self) -> None:
		"""Safeguard: each scheduled send already holds its place on the
		send_lock queue, but waiting for them makes them certainly go out
		before the final message. A failed send surfaces again on the next one.
		"""
		await asyncio.gather(
			*(asyncio.wrap_future(sent) for sent in self._sends),
			return_exceptions=True,
		)


async def _send_silent_result(
	websocket: WebSocket,
	send_lock: asyncio.Lock,
	request_id: int | None,
	phase: str | None = None,
	simulation_complete: bool = False,
	turn_id: str | None = None,
	cancelled: bool = False,
) -> None:
	"""Answer a request with nothing to say.

	The core waits for a reply to each request_id before sending the next one.
	`simulation_complete` makes the web close the call: set it for a
	session_start on an ended interview, never for late audio, or the web would
	end the call twice. `cancelled`: the candidate went on speaking, the next
	turn answers.
	"""
	if request_id is None:
		return
	payload: dict = {
		"type": "sts_result",
		"transcription": "",
		"response": "",
		"audio_chunks": [],
		"request_id": request_id,
	}
	if phase:
		payload["phase"] = phase
	if simulation_complete:
		payload["simulation_complete"] = True
	if turn_id:
		payload["turn_id"] = turn_id
	if cancelled:
		payload["cancelled"] = True
	await _ws_send_json(websocket, send_lock, payload)


async def _handle_simulation_context(
	websocket: WebSocket,
	send_lock: asyncio.Lock,
	payload: dict,
) -> None:
	interview_id = payload.get("interview_id") or payload.get("stream_id")
	context_data = payload.get("data")

	if not isinstance(interview_id, str) or not interview_id.strip():
		await _ws_send_json(
			websocket,
			send_lock,
			{"type": "error", "text": "simulation_context requires interview_id"},
		)
		return

	if not isinstance(context_data, dict):
		await _ws_send_json(
			websocket,
			send_lock,
			{
				"type": "error",
				"text": "simulation_context requires data object",
				"interview_id": interview_id,
			},
		)
		return

	brief = SimulationBrief.from_payload(context_data)
	SimulationBriefStore.register(interview_id.strip(), brief)

	ack: dict = {
		"type": "simulation_context_ack",
		"interview_id": interview_id.strip(),
		"status": "registered",
	}
	request_id = payload.get("request_id")
	if request_id is not None:
		ack["request_id"] = request_id

	await _ws_send_json(websocket, send_lock, ack)


async def _send_va_result_followup(
	websocket: WebSocket,
	send_lock: asyncio.Lock,
	interview_id: str,
	transcription: str,
	request_id: int | None,
) -> None:
	"""Run VA off the STS reply path; failures are logged and never propagated."""
	try:
		va_payload = await asyncio.to_thread(
			analyze_transcription,
			interview_id,
			transcription,
			request_id,
		)
		if va_payload is None:
			return

		va_message: dict = {
			"type": "va_result",
			"interview_id": interview_id,
			"data": va_payload,
		}
		if request_id is not None:
			va_message["request_id"] = request_id
		await _ws_send_json(websocket, send_lock, va_message)
	except (WebSocketDisconnect, ConnectionClosed):
		NOTIFIER.send_notification(
			EnumMcs.MicroservicesNames.STS,
			1,
			"Client disconnected before VA follow-up could be sent",
		)
	except Exception as err:
		NOTIFIER.send_notification(
			EnumMcs.MicroservicesNames.STS,
			1,
			f"VA follow-up failed for interview {interview_id}: {err}",
		)


async def _process_stream_and_reply(
	websocket: WebSocket,
	send_lock: asyncio.Lock,
	audio_bytes: bytes,
	request_id: int | None = None,
	interview_id: str | None = None,
	turn_id: str | None = None,
) -> None:
	"""Process one utterance and reply (responses stay in FIFO order per connection)."""
	try:
		if interview_id and InterviewFlowStore.is_ended(interview_id):
			await _send_silent_result(websocket, send_lock, request_id, turn_id=turn_id)
			return

		if len(audio_bytes) < MIN_AUDIO_BYTES and TurnCancels.has_text(interview_id):
			# The end of an answer cut by a pause: too short to hear, but the
			# start of the answer still needs its reply.
			audio_bytes = b""
		elif len(audio_bytes) < MIN_AUDIO_BYTES and TurnCancels.is_cancelled(
			interview_id, turn_id
		):
			# Taken back already: nothing to answer, nothing to warn about.
			await _send_silent_result(
				websocket, send_lock, request_id, turn_id=turn_id, cancelled=True
			)
			return
		elif len(audio_bytes) < MIN_AUDIO_BYTES:
			NOTIFIER.send_notification(
				EnumMcs.MicroservicesNames.STS,
				1,
				f"Skipping short audio payload ({len(audio_bytes)} bytes)",
			)
			if request_id is not None:
				await _ws_send_json(
					websocket,
					send_lock,
					{
						"type": "error",
						"text": "Audio trop court. Parlez un peu plus longtemps.",
						"request_id": request_id,
						**({"turn_id": turn_id} if turn_id else {}),
					},
				)
			return

		sender = _TurnSender(websocket, send_lock, request_id, turn_id)
		try:
			result = await queue_service.submit(
				audio_bytes,
				interview_id=interview_id,
				on_transcription=sender.on_transcription,
				on_reply_chunk=sender.on_reply_chunk,
				turn_id=turn_id,
			)
		finally:
			await sender.flush()
		if result.cancelled:
			# Its text opens the next turn, which is analyzed whole.
			await _send_silent_result(
				websocket, send_lock, request_id, turn_id=turn_id, cancelled=True
			)
			return
		if result.ignored:
			await _send_silent_result(websocket, send_lock, request_id, turn_id=turn_id)
			# An answer cut off by the end still counts in the verbal analysis.
			if interview_id and result.transcription:
				asyncio.create_task(
					_send_va_result_followup(
						websocket,
						send_lock,
						interview_id,
						result.transcription,
						request_id,
					),
				)
			return

		# Gate on the AI text, not the audio: a valid reply whose TTS yielded
		# no chunks must still reach the client (transcript/avatar) as an
		# sts_result rather than a generic error that swallows the text.
		if result.ai_response:
			if result.transcription:
				NOTIFIER.send_notification(
					EnumMcs.MicroservicesNames.STS, 0, f"User: {result.transcription}",
				)
			else:
				NOTIFIER.send_notification(
					EnumMcs.MicroservicesNames.STS,
					1,
					"Low-quality transcription rejected; asking user to repeat.",
				)
			NOTIFIER.send_notification(
				EnumMcs.MicroservicesNames.STS, 0, f"AI: {result.ai_response[:100]}...",
			)
			encoded_chunks = [
				base64.b64encode(chunk).decode("ascii") for chunk in result.audio_chunks
			]
			payload = {
				"type": "sts_result",
				"transcription": result.transcription,
				"response": result.ai_response,
				"audio_chunks": encoded_chunks,
			}
			if result.simulation_complete:
				payload["simulation_complete"] = True
			if result.phase:
				payload["phase"] = result.phase
			if request_id is not None:
				payload["request_id"] = request_id
			if turn_id:
				payload["turn_id"] = turn_id

			await _ws_send_json(websocket, send_lock, payload)

			if interview_id and result.transcription:
				asyncio.create_task(
					_send_va_result_followup(
						websocket,
						send_lock,
						interview_id,
						result.transcription,
						request_id,
					),
				)
			return

		payload = {
			"type": "error",
			"text": (
				"Je n'ai pas bien entendu votre réponse. "
				"Pouvez-vous répéter, s'il vous plaît ?"
			),
		}
		if result.simulation_complete:
			payload["simulation_complete"] = True
		if request_id is not None:
			payload["request_id"] = request_id
		if turn_id:
			payload["turn_id"] = turn_id
		await _ws_send_json(websocket, send_lock, payload)
		return

	except (WebSocketDisconnect, ConnectionClosed):
		NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 1, "Client disconnected while sending STS result")
	except Exception as tts_err:
		NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 2, f"STS response error: {tts_err}")
		NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 2, traceback.format_exc().strip())
		warning: dict = {
			"type": "warning",
			"text": "Erreur temporaire de synthese vocale. Reessayez.",
		}
		# The core waits for a message with this request_id: without it, the
		# turn (and the web's "preparing a reply") would last until its timeout.
		if request_id is not None:
			warning["request_id"] = request_id
		if turn_id:
			warning["turn_id"] = turn_id
		try:
			await _ws_send_json(websocket, send_lock, warning)
		except (WebSocketDisconnect, ConnectionClosed):
			NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 1, "Client disconnected while sending STS warning")


async def _process_session_start_and_reply(
	websocket: WebSocket,
	send_lock: asyncio.Lock,
	interview_id: str,
	request_id: int | None = None,
) -> None:
	"""Generate and send the proactive opening greeting for a new session."""
	try:
		from .pipeline import generate_opening_greeting

		sender = _TurnSender(websocket, send_lock, request_id)
		try:
			result = await asyncio.to_thread(
				generate_opening_greeting,
				models,
				interview_id,
				sender.on_reply_chunk,
			)
		finally:
			await sender.flush()

		if not result.ai_response:
			await _send_silent_result(
				websocket,
				send_lock,
				request_id,
				result.phase,
				# Ignored: the interview is over, so the web has to close the call.
				simulation_complete=result.ignored,
			)
			return

		NOTIFIER.send_notification(
			EnumMcs.MicroservicesNames.STS,
			0,
			f"AI greeting: {result.ai_response[:100]}...",
		)
		encoded_chunks = [base64.b64encode(chunk).decode("ascii") for chunk in result.audio_chunks]
		payload: dict = {
			"type": "sts_result",
			"transcription": "",
			"response": result.ai_response,
			"audio_chunks": encoded_chunks,
		}
		if result.phase:
			payload["phase"] = result.phase
		if request_id is not None:
			payload["request_id"] = request_id

		await _ws_send_json(websocket, send_lock, payload)
	except (WebSocketDisconnect, ConnectionClosed):
		NOTIFIER.send_notification(
			EnumMcs.MicroservicesNames.STS,
			1,
			"Client disconnected while sending session_start greeting",
		)
	except Exception as err:
		NOTIFIER.send_notification(
			EnumMcs.MicroservicesNames.STS,
			2,
			f"session_start greeting error: {err}",
		)
		NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 2, traceback.format_exc().strip())
		warning: dict = {
			"type": "warning",
			"text": "Erreur temporaire lors de l'accueil. Vous pouvez commencer a parler.",
		}
		# The core waits for a message with this request_id, as for a turn.
		if request_id is not None:
			warning["request_id"] = request_id
		try:
			await _ws_send_json(websocket, send_lock, warning)
		except (WebSocketDisconnect, ConnectionClosed):
			pass


@app.get("/health")
async def health() -> dict[str, str]:
	return {"status": "ok"}

@app.on_event("startup")
async def startup_queue_worker() -> None:
	"""
	Starts the STS queue worker when the application starts.
	"""
	queue_service.start()
	NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 0, f"STS queue initialized with maxsize={settings.queue_maxsize}")

@app.on_event("shutdown")
async def shutdown_queue_worker() -> None:
	"""
	Stops the STS queue worker when the application shuts down.
	"""
	await queue_service.stop()

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
	"""
	Handles WebSocket connections for the STS service. Receives audio data, processes it through the pipeline,
	and sends back transcriptions, AI responses, and synthesized audio chunks.
	"""
	claims: WsSessionClaims | None = None
	should_continue, claims = await authenticate_websocket(websocket)
	if not should_continue:
		return

	await websocket.accept()
	NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 0, "Client connected to the STS service")
	send_lock = asyncio.Lock()
	audio_queue: asyncio.Queue[
		tuple[int | None, str | None, bytes, str | None] | None
	] = asyncio.Queue()

	async def audio_worker() -> None:
		while True:
			item = await audio_queue.get()
			try:
				if item is None:
					return
				request_id, interview_id, audio_bytes, turn_id = item
				await _process_stream_and_reply(
					websocket,
					send_lock,
					audio_bytes,
					request_id,
					interview_id,
					turn_id,
				)
			finally:
				audio_queue.task_done()

	worker_task = asyncio.create_task(audio_worker())

	try:
		while True:
			try:
				message = await websocket.receive()
			except (WebSocketDisconnect, ConnectionClosed, RuntimeError):
				NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 1, "Client disconnected")
				return
			audio_bytes = b""
			request_id: int | None = None
			interview_id: str | None = None
			turn_id: str | None = None

			if message.get("type") == "websocket.receive" and message.get("text") is not None:
				try:
					payload = json.loads(message["text"])
				except Exception:
					await _ws_send_json(websocket, send_lock, {"type": "error", "text": "Invalid JSON payload"})
					continue

				if payload.get("type") == "session_end":
					end_interview_id = payload.get("interview_id") or payload.get("stream_id")
					if isinstance(end_interview_id, str) and end_interview_id.strip():
						if not interview_id_allowed(claims, end_interview_id):
							await _ws_send_json(
								websocket,
								send_lock,
								{"type": "error", "text": "interview_id does not match session token"},
							)
							continue
						InterviewFlowStore.end(end_interview_id.strip())
						SimulationBriefStore.clear(end_interview_id.strip())
						TurnCancels.clear(end_interview_id.strip())
						asyncio.create_task(
							asyncio.to_thread(finalize_session, end_interview_id.strip()),
						)
					await _ws_send_json(
						websocket,
						send_lock,
						{"type": "session_end_ack", "interview_id": end_interview_id},
					)
					continue

				if payload.get("type") == "session_start":
					start_interview_id = payload.get("interview_id") or payload.get("stream_id")
					start_request_id = payload.get("request_id")
					if isinstance(start_interview_id, str):
						start_interview_id = start_interview_id.strip() or None
					else:
						start_interview_id = None

					if not interview_id_allowed(claims, start_interview_id):
						await _ws_send_json(
							websocket,
							send_lock,
							{"type": "error", "text": "interview_id does not match session token"},
						)
						continue

					if start_request_id is not None and not isinstance(start_request_id, int):
						try:
							start_request_id = int(start_request_id)
						except (TypeError, ValueError):
							start_request_id = None

					if start_interview_id:
						await _process_session_start_and_reply(
							websocket,
							send_lock,
							start_interview_id,
							start_request_id,
						)
					continue

				if payload.get("type") == "turn_cancel":
					# The candidate went on speaking after a pause. Handled here,
					# not in the audio queue, so it reaches the turn in progress.
					# No reply: the turn's own sts_result says if it was cancelled.
					cancel_interview_id = payload.get("interview_id") or payload.get("stream_id")
					cancel_turn_id = payload.get("turn_id")
					if (
						isinstance(cancel_interview_id, str)
						and cancel_interview_id.strip()
						and isinstance(cancel_turn_id, str)
						and cancel_turn_id.strip()
					):
						if not interview_id_allowed(claims, cancel_interview_id):
							await _ws_send_json(
								websocket,
								send_lock,
								{"type": "error", "text": "interview_id does not match session token"},
							)
							continue
						TurnCancels.cancel(cancel_interview_id.strip(), cancel_turn_id.strip())
					continue

				if payload.get("type") == "ping":
					await _ws_send_json(
						websocket,
						send_lock,
						{
							"type": "pong",
							"key": payload.get("key", ""),
							"data": payload.get("data", {}),
						},
					)
					continue

				if payload.get("type") == "simulation_context":
					await _handle_simulation_context(websocket, send_lock, payload)
					continue

				if payload.get("type") == "stream_chunk":
					request_id = payload.get("request_id")
					interview_id = payload.get("interview_id")
					raw_turn_id = payload.get("turn_id")
					if isinstance(raw_turn_id, str):
						turn_id = raw_turn_id.strip() or None
					if isinstance(interview_id, str):
						interview_id = interview_id.strip() or None
					else:
						interview_id = None

					if not interview_id_allowed(claims, interview_id):
						await _ws_send_json(
							websocket,
							send_lock,
							{"type": "error", "text": "interview_id does not match session token"},
						)
						continue

					if request_id is not None and not isinstance(request_id, int):
						try:
							request_id = int(request_id)
						except (TypeError, ValueError):
							request_id = None

					chunk_data = payload.get("data", {})
					if isinstance(chunk_data, dict):
						audio_b64 = chunk_data.get("chunk", "")
					else:
						audio_b64 = chunk_data

					if not isinstance(audio_b64, str):
						err = {"type": "error", "text": "Missing audio payload"}
						if request_id is not None:
							err["request_id"] = request_id
						await _ws_send_json(websocket, send_lock, err)
						continue

					try:
						audio_bytes = base64.b64decode(audio_b64, validate=True)
					except (binascii.Error, ValueError):
						err = {"type": "error", "text": "Invalid base64 audio payload"}
						if request_id is not None:
							err["request_id"] = request_id
						await _ws_send_json(websocket, send_lock, err)
						continue
				else:
					await _ws_send_json(websocket, send_lock, {"type": "error", "text": "Unsupported message type"})
					continue
			elif message.get("type") == "websocket.receive" and message.get("bytes") is not None:
				audio_bytes = message["bytes"]
			else:
				continue

			if not audio_bytes:
				continue

			await audio_queue.put((request_id, interview_id, audio_bytes, turn_id))

	except WebSocketDisconnect:
		NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 1, "Client disconnected")
	except Exception as err:
		NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 2, f"WebSocket error: {err}")
		NOTIFIER.send_notification(EnumMcs.MicroservicesNames.STS, 2, traceback.format_exc().strip())
		try:
			await websocket.close()
		except RuntimeError:
			pass
	finally:
		await audio_queue.put(None)
		await worker_task
