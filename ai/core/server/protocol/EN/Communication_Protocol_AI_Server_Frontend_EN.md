# 🧠 WebSocket Communication Protocol — AI Server ↔ Frontend
**Version 1.0 — October 2025**

## 1. Introduction
This document defines the communication protocol between the **AI Server** (implemented in C++ using Crow)
and the application's **Frontend**: Talkup.AI. The goal is to ensure reliable and extensible communication,
particularly for real-time audio/video data transmission and for delegating processing tasks
to Python microservices (e.g., Speech-to-Text, Vision, etc.).

---

## 2. General Message Structure
Communication between the Frontend and the AI Server occurs via **WebSocket**.
All messages are in **JSON** format and must include the following fields:

| Field | Type | Description |
|-------|------|-------------|
| `type` | string | Message type (e.g., `ping`, `stream_chunk`, `error`) |
| `timestamp` | uint_64 | UNIX timestamp of the message |
| `data` | object | Message-specific content |

---

## 3. Basic Level — Connection and Testing
The server must handle simple commands for connection and availability testing.

**Supported messages:**
- `ping` → used by the client to test the connection.
- `status` → returns information about the AI Server state.
- `error` → returned in case of protocol or message error.

---

## 4. Application Level — Audio/Video Transmission
The Frontend can send audio and video streams for processing. **Important:** the AI Server **does not only** return a plain text transcription. Depending on the requested processing, it may return:
- a processed/annotated media stream (`stream_output`), and/or
- a reference/name of the text transcript (`transcript_name` or `text_id`) instead of the raw text itself.

**Message types:**
- `stream_start`: indicates the start of a stream (type: `audio`, `video`, etc.)
- `stream_chunk`: sends a fragment (binary encoded as Base64 or WebSocket binary frame)
- `stream_end`: indicates the end of the stream.

**Possible AI Server responses:**
- `stream_output`: returns a processed media stream (the `data` field contains Base64-encoded binary or a resource id)
- `transcript_name` / `text_id`: the name or identifier of the produced transcript (e.g. `"transcript_20251015_001.txt"`)
- `analysis_result`: analytical outputs (metadata, labels, timecodes, etc.)

### Example: Frontend → AI Server
```json
{
  "key": "exemple_key",
  "type": "stream_chunk",
  "stream_id": "abc123",
  "format": "audio",
  "timestamp": 1739592334,
  "data": "<base64 encoded chunk>"
}
```

Type format can be `audio`, `video`, `image` or `text` depending on the stream content.

### Example: AI Server → Frontend (processed media stream)
```json
{
  "key": "exemple_key",
  "type": "stream_output",
  "stream_id": "abc123",
  "format": "audio/opus",
  "timestamp": 1739592350,
  "data": "<base64 encoded processed chunk or resource id>"
}
```

### Example: AI Server → Frontend (transcript name / id)
```json
{
  "key": "exemple_key",
  "type": "transcript_name",
  "stream_id": "abc123",
  "text_id": "transcript_20251015_001.txt",
  "timestamp": 1739592360
}
```

---

## 4.5 Simulation context — company and job offer

Before audio `stream_chunk` messages, send `simulation_context` so the STS LLM receives company/job context in its system prompt.

**Order:** WebSocket open → `simulation_context` → `simulation_context_ack` → `stream_chunk`.

See the French protocol document for the full JSON schema (`company`, `jobOffer`, `additionalInfo`, `language`, `interviewType`).

---

## 4.6 Candidate transcription before the reply — `transcription`

During a simulation, one audio `stream_chunk` gets these messages, always in this order:

1. `transcription`: the candidate's text, as soon as Whisper recognised it as speech. The recruiter is still preparing the reply: the Frontend shows the text and can signal that the recruiter is thinking.
2. `sts_chunk`, once per sentence of the reply (see 4.7).
3. `sts_result` (or `error`): the end of the recruiter's reply. Its `transcription` field repeats the same text: the Frontend does not add it a second time.

`transcription` is **not** sent when Whisper heard only noise (the reply is then "could you repeat?") nor once the interview has ended. An empty `sts_result` may follow a `transcription` when the interview ends during the reply. The STS microservice saves the turn on the backend once the reply ends; the AI Server saves nothing.

The STS microservice sends `{"type": "transcription", "request_id": 7, "text": "..."}` to the AI Server, which relays it as below, `data` holding that JSON serialised (as for `sts_result`):

```json
{
  "key": "exemple_key",
  "type": "transcription",
  "stream_id": "019bf2a0-....",
  "format": "text",
  "timestamp": 1739592340,
  "data": "{\"type\":\"transcription\",\"request_id\":7,\"text\":\"I have been working as a developer for three years.\"}"
}
```

---

## 4.7 The recruiter's reply sentence by sentence — `sts_chunk`

The recruiter starts speaking at her first sentence: the STS microservice streams the LLM's text, cuts it into sentences and synthesises them one by one while the next one is being written. Each sentence leaves as an `sts_chunk` as soon as its audio is ready:

```json
{"type": "sts_chunk", "request_id": 7, "index": 0, "text": "Thank you for this introduction.", "audio_chunks": ["<base64 WAV>", "..."]}
```

- `index` counts the sentences of the reply from 0. The `sts_chunk` of a turn arrive in order, before its `sts_result`.
- `audio_chunks` are self-contained WAV files, like those of `sts_result`. The Frontend plays the sentences one after the other and shows `text` as it is spoken.
- The `sts_result` that follows ends the turn. Its `response` is the whole reply (the sentences joined by a space), and its `audio_chunks` is empty when the reply came as `sts_chunk`. It keeps `phase` and `simulation_complete`: the Frontend ends the call once the last sentence has been heard.
- The greeting (`session_start`) is sent the same way, without `transcription`.
- When the LLM fails, or the recruiter-role check stops the reply, between two sentences, the turn ends with a normal `sts_result` whose `response` is what was said. When the speech synthesis fails, it ends with an `error` after the `sts_chunk` already sent: what was said stays said, but the backend does not save it. An interview ended during the reply gets an empty `sts_result`.

The AI Server relays an `sts_chunk` like a `transcription`, with `format: "audio"`. The STS microservice saves the turn on the backend once the reply ends; the AI Server saves nothing.

## 4.8 A candidate who goes on after a pause — `turn_id` and `turn_cancel`

The candidate's turn ends after a silence (1.1 s). A longer pause, to breathe or think, sends the start of the answer alone. If the candidate speaks again before the reply is heard, the Frontend takes that turn back and the STS answers both parts as one turn.

- Each audio `stream_chunk` carries a `turn_id` (a random id the Frontend gives each answer). The AI Server passes it to the STS, which repeats it in every message of that turn: `transcription`, `sts_chunk`, `sts_result`, and the `error` that ends it.
- While no `sts_chunk` of a turn has arrived, the candidate speaking again (200 ms of voice) makes the Frontend send:

```json
{
  "key": "exemple_key",
  "type": "turn_cancel",
  "stream_id": "abc123",
  "interview_id": "abc123",
  "turn_id": "6f1c…",
  "format": "text",
  "timestamp": 1739592334,
  "data": "{}"
}
```

- `turn_cancel` gets no reply. The AI Server sends it to the STS within about 250 ms, even during the reply in progress. Ids over 128 characters are ignored. The STS accepts it only while no sentence of that reply has left: a reply is heard whole or not at all.
- A cancelled turn ends with an empty `sts_result` carrying `"cancelled": true` and its `turn_id`. Its `transcription` may have been sent before; nothing is saved on the backend and the turn is not analysed.
- The next turn begins with the cancelled text: its `transcription` carries the whole answer and `"merged": true`, and the Frontend replaces the candidate's last text with it. When that next turn is only noise or too short to hear, the STS answers the kept text alone.
- When a reply starts anyway (the cancel came too late) while a later answer has already been sent, the Frontend cancels that later answer too: the recruiter never answers twice, and its text opens the candidate's next answer.

---

## 5. Advanced Level — AI Server ↔ Microservices
The protocol is designed to evolve into a modular architecture where the AI Server delegates tasks to Python microservices.

**Internal messages:**
- `task_request`: sends a task to a microservice
- `task_result`: returns the result to the AI Server

Each message is associated with a `session_id` and a `service_type`.

---

## 6. Security and Versioning
- Use **WSS (secure WebSocket)**
- Authentication via **token** or **API key**
- The `protocol_version` field ensures compatibility between versions

---

## 7. Conclusion
This protocol provides a solid foundation for real-time communication between a Frontend and an AI Server,
while being extensible toward a microservice-based architecture. It is designed to be **simple**, **robust**, and **scalable**.
