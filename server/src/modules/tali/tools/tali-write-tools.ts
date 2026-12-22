import { isUUID } from "class-validator";

import { ApplicationStatus } from "@common/enums/ApplicationStatus";

import { TaliActionType } from "@entities/taliAction.entity";

import { CUSTOM_NAME_MAX_LENGTH } from "../../applications/dto/updateApplicationStatus.dto";
import {
  TALI_ACTION_TITLE_MAX_CHARS,
  TALI_EVENT_MAX_MINUTES,
  TALI_NOTE_TEXT_MAX_CHARS,
} from "../tali.config";
import { parseTaliLocalDateTime, TaliLocalDateTime } from "../tali-time";
import type { TaliToolDefinition } from "./tali-tools";

/**
 * The write tools (#237, slice 4). None writes on its own: each one becomes a
 * `tali_action`, done at once (a reversible change, with Undo) or pending
 * until the user confirms (the agenda). Offered only when
 * `TALI_WRITE_TOOLS_ENABLED` is on.
 */
export enum TaliWriteToolName {
  RENAME_APPLICATION = "rename_application",
  SET_APPLICATION_STATUS = "set_application_status",
  SET_INTERVIEW_DAY = "set_interview_day",
  CREATE_NOTE = "create_note",
  APPEND_TO_NOTE = "append_to_note",
  ADD_AGENDA_EVENT = "add_agenda_event",
  MOVE_AGENDA_EVENT = "move_agenda_event",
}

/** A wall-clock time in the user's zone, or a whole day. */
export type TaliWhen = TaliLocalDateTime & { hasTime: boolean };

/** Arguments of a write, once validated. */
export type TaliWriteArgs =
  | {
      type: TaliActionType.APPLICATION_RENAME;
      applicationId: string;
      /** Null clears the custom name: the offer's title shows again. */
      name: string | null;
    }
  | {
      type: TaliActionType.APPLICATION_SET_STATUS;
      applicationId: string;
      status: ApplicationStatus;
    }
  | {
      type: TaliActionType.APPLICATION_SET_INTERVIEW_DAY;
      applicationId: string;
      /** A whole day; null clears it. */
      day: TaliWhen | null;
    }
  | {
      type: TaliActionType.NOTE_CREATE;
      title: string;
      text: string;
      applicationId?: string;
    }
  | { type: TaliActionType.NOTE_APPEND; noteId: string; text: string }
  | {
      type: TaliActionType.AGENDA_CREATE_EVENT;
      title: string;
      start: TaliWhen;
      durationMinutes?: number;
      location?: string;
    }
  | {
      type: TaliActionType.AGENDA_MOVE_EVENT;
      eventId: string;
      start: TaliWhen;
      durationMinutes?: number;
    };

const nullable = (type: string, description: string) => ({
  type: [type, "null"],
  description,
});

const write = (
  name: TaliWriteToolName,
  description: string,
  properties: Record<string, unknown>,
): TaliToolDefinition => ({
  type: "function",
  function: { name, description, parameters: { type: "object", properties } },
});

const WHEN =
  'In the user\'s time zone: "YYYY-MM-DD HH:mm" (24 h), or "YYYY-MM-DD" for a whole day.';

/*
 * Like the read tools, the schemas only carry types, every optional field
 * nullable: Groq refuses the whole call when an argument breaks the schema.
 * `validateWriteArgs` decides, and answers `invalid_arguments` to the model.
 */
export const TALI_WRITE_TOOLS: TaliToolDefinition[] = [
  write(
    TaliWriteToolName.RENAME_APPLICATION,
    "Rename one of the user's applications, as it shows in TalkUp. Done at once, undoable; but once this reply read a job offer or a file, it waits for the user's Confirm.",
    {
      applicationId: nullable("string", "Id of the application. A UUID."),
      name: nullable(
        "string",
        `The new name, ${CUSTOM_NAME_MAX_LENGTH} characters at most. An empty string "" gives it back the job offer's title; null is refused.`,
      ),
    },
  ),
  write(
    TaliWriteToolName.SET_APPLICATION_STATUS,
    "Change the status of one of the user's applications. Done at once, undoable; but once this reply read a job offer or a file, it waits for the user's Confirm.",
    {
      applicationId: nullable("string", "Id of the application. A UUID."),
      status: nullable(
        "string",
        `One of: ${Object.values(ApplicationStatus).join(", ")}.`,
      ),
    },
  ),
  write(
    TaliWriteToolName.SET_INTERVIEW_DAY,
    "Set or clear the interview day of one of the user's applications: a day, without a time. Done at once, undoable; but once this reply read a job offer or a file, it waits for the user's Confirm.",
    {
      applicationId: nullable("string", "Id of the application. A UUID."),
      day: nullable(
        "string",
        'The day, "YYYY-MM-DD", in the user\'s time zone. An empty string "" clears it; null is refused.',
      ),
    },
  ),
  write(
    TaliWriteToolName.CREATE_NOTE,
    "Create a note in the user's notes, linked to an application or not. Done at once, undoable; but once this reply read a job offer or a file, it waits for the user's Confirm.",
    {
      title: nullable(
        "string",
        `Title, ${TALI_ACTION_TITLE_MAX_CHARS} characters at most.`,
      ),
      text: nullable(
        "string",
        `Content, plain text, ${TALI_NOTE_TEXT_MAX_CHARS} characters at most. Blank lines separate paragraphs; lines starting with "- " make a list.`,
      ),
      applicationId: nullable(
        "string",
        "Id of the application the note belongs to. A UUID. Omit for a general note.",
      ),
    },
  ),
  write(
    TaliWriteToolName.APPEND_TO_NOTE,
    "Add text at the end of one of the user's notes, without changing what it holds. Done at once, undoable; but once this reply read a job offer or a file, it waits for the user's Confirm.",
    {
      noteId: nullable("string", "Id of the note. A UUID."),
      text: nullable(
        "string",
        `Text to add, plain text, ${TALI_NOTE_TEXT_MAX_CHARS} characters at most. Blank lines separate paragraphs; lines starting with "- " make a list.`,
      ),
    },
  ),
  write(
    TaliWriteToolName.ADD_AGENDA_EVENT,
    "Propose an event for the user's agenda. Nothing is added until the user confirms it.",
    {
      title: nullable(
        "string",
        `Title, ${TALI_ACTION_TITLE_MAX_CHARS} characters at most.`,
      ),
      start: nullable("string", `When it starts. ${WHEN}`),
      durationMinutes: nullable(
        "integer",
        `Length in minutes, 5 to ${TALI_EVENT_MAX_MINUTES}. 60 by default; ignored for a whole day.`,
      ),
      location: nullable("string", "Where, if the user said so."),
    },
  ),
  write(
    TaliWriteToolName.MOVE_AGENDA_EVENT,
    "Propose to move one of the user's agenda events. Nothing changes until the user confirms it.",
    {
      eventId: nullable("string", "Id of the event. A UUID."),
      start: nullable("string", `When it starts now. ${WHEN}`),
      durationMinutes: nullable(
        "integer",
        `Its new length in minutes, 5 to ${TALI_EVENT_MAX_MINUTES}. Omit to keep its length.`,
      ),
    },
  ),
];

const WRITE_NAMES = Object.values(TaliWriteToolName) as string[];

export const isTaliWriteToolName = (name: string): name is TaliWriteToolName =>
  WRITE_NAMES.includes(name);

/** Characters as Postgres counts them in a varchar: code points. */
const codePoints = (value: string): number => [...value].length;

const blank = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (typeof value === "string" && value.trim() === "");

/**
 * An explicit empty string: the way to clear a name or a day. Null or a
 * missing argument is not one: the model leaves out what it does not mean to
 * give, and a call that forgot the value must not erase it.
 */
const cleared = (value: unknown): boolean =>
  typeof value === "string" && value.trim() === "";

const uuid = (value: unknown): string | null =>
  typeof value === "string" && isUUID(value.trim())
    ? value.trim().toLowerCase()
    : null;

/** A one-line text, trimmed, within `max` characters; null otherwise. */
const line = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  return text && codePoints(text) <= max ? text : null;
};

/** A text of several lines, trimmed, within `max` characters. */
const body = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const text = value.replace(/\r\n?/g, "\n").trim();
  return text && codePoints(text) <= TALI_NOTE_TEXT_MAX_CHARS ? text : null;
};

/** Undefined when absent; null when invalid. */
const duration = (value: unknown): number | undefined | null => {
  if (blank(value)) return undefined;
  const n =
    typeof value === "string" && /^\d{1,4}$/.test(value.trim())
      ? Number(value)
      : value;
  return typeof n === "number" &&
    Number.isInteger(n) &&
    n >= 5 &&
    n <= TALI_EVENT_MAX_MINUTES
    ? n
    : null;
};

const when = (value: unknown): TaliWhen | null =>
  typeof value === "string" ? parseTaliLocalDateTime(value) : null;

/**
 * Validates the arguments of a write against its tool. Null when one is
 * malformed or a required one is missing; the model is then told
 * `invalid_arguments`. Fields a tool does not take are ignored. Written by
 * hand, next to the schemas of `TALI_WRITE_TOOLS`: change them together.
 */
export const validateWriteArgs = (
  name: TaliWriteToolName,
  raw: Record<string, unknown>,
): TaliWriteArgs | null => {
  switch (name) {
    case TaliWriteToolName.RENAME_APPLICATION: {
      const applicationId = uuid(raw.applicationId);
      if (!applicationId) return null;
      if (cleared(raw.name)) {
        return {
          type: TaliActionType.APPLICATION_RENAME,
          applicationId,
          name: null,
        };
      }
      const value = line(raw.name, CUSTOM_NAME_MAX_LENGTH);
      return value
        ? {
            type: TaliActionType.APPLICATION_RENAME,
            applicationId,
            name: value,
          }
        : null;
    }
    case TaliWriteToolName.SET_APPLICATION_STATUS: {
      const applicationId = uuid(raw.applicationId);
      const status = (Object.values(ApplicationStatus) as unknown[]).includes(
        raw.status,
      )
        ? (raw.status as ApplicationStatus)
        : null;
      return applicationId && status
        ? { type: TaliActionType.APPLICATION_SET_STATUS, applicationId, status }
        : null;
    }
    case TaliWriteToolName.SET_INTERVIEW_DAY: {
      const applicationId = uuid(raw.applicationId);
      if (!applicationId) return null;
      if (cleared(raw.day)) {
        return {
          type: TaliActionType.APPLICATION_SET_INTERVIEW_DAY,
          applicationId,
          day: null,
        };
      }
      const day = when(raw.day);
      // A day, never a time: the interview date has none.
      return day && !day.hasTime
        ? {
            type: TaliActionType.APPLICATION_SET_INTERVIEW_DAY,
            applicationId,
            day,
          }
        : null;
    }
    case TaliWriteToolName.CREATE_NOTE: {
      const title = line(raw.title, TALI_ACTION_TITLE_MAX_CHARS);
      const text = body(raw.text);
      if (!title || !text) return null;
      if (blank(raw.applicationId)) {
        return { type: TaliActionType.NOTE_CREATE, title, text };
      }
      const applicationId = uuid(raw.applicationId);
      return applicationId
        ? { type: TaliActionType.NOTE_CREATE, title, text, applicationId }
        : null;
    }
    case TaliWriteToolName.APPEND_TO_NOTE: {
      const noteId = uuid(raw.noteId);
      const text = body(raw.text);
      return noteId && text
        ? { type: TaliActionType.NOTE_APPEND, noteId, text }
        : null;
    }
    case TaliWriteToolName.ADD_AGENDA_EVENT: {
      const title = line(raw.title, TALI_ACTION_TITLE_MAX_CHARS);
      const start = when(raw.start);
      const minutes = duration(raw.durationMinutes);
      if (!title || !start || minutes === null) return null;
      const args: TaliWriteArgs = {
        type: TaliActionType.AGENDA_CREATE_EVENT,
        title,
        start,
      };
      if (minutes !== undefined) args.durationMinutes = minutes;
      if (!blank(raw.location)) {
        const location = line(raw.location, TALI_ACTION_TITLE_MAX_CHARS);
        if (!location) return null;
        args.location = location;
      }
      return args;
    }
    case TaliWriteToolName.MOVE_AGENDA_EVENT: {
      const eventId = uuid(raw.eventId);
      const start = when(raw.start);
      const minutes = duration(raw.durationMinutes);
      if (!eventId || !start || minutes === null) return null;
      const args: TaliWriteArgs = {
        type: TaliActionType.AGENDA_MOVE_EVENT,
        eventId,
        start,
      };
      if (minutes !== undefined) args.durationMinutes = minutes;
      return args;
    }
    default:
      return null;
  }
};

const escapeHtml = (text: string): string =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/**
 * Plain text as the HTML a note stores (TipTap): every character escaped,
 * so the model cannot write markup; a blank line starts a paragraph, lines
 * starting with "- " or "* " make a list, other line breaks stay.
 */
export const taliTextToNoteHtml = (text: string): string =>
  text
    .split(/\n\s*\n/)
    .map((block) => block.split("\n").map((row) => row.trim()))
    .filter((rows) => rows.some(Boolean))
    .map((rows) => {
      const items = rows.filter(Boolean);
      if (items.every((row) => /^[-*]\s+/.test(row))) {
        const lis = items
          .map(
            (row) =>
              `<li><p>${escapeHtml(row.replace(/^[-*]\s+/, ""))}</p></li>`,
          )
          .join("");
        return `<ul>${lis}</ul>`;
      }
      return `<p>${items.map(escapeHtml).join("<br>")}</p>`;
    })
    .join("");
