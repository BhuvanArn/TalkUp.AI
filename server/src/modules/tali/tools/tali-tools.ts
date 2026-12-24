import { isUUID } from "class-validator";

import { ApplicationStatus } from "@common/enums/ApplicationStatus";

import { TALI_ATTACHMENT_MAX_CHARS } from "../tali.config";
import type { TaliWriteToolName } from "./tali-write-tools";

/** The read tools Tali can call (§7.3). None of them writes anything. */
export enum TaliToolName {
  LIST_APPLICATIONS = "list_applications",
  GET_APPLICATION = "get_application",
  GET_PROFILE_CV = "get_profile_cv",
  LIST_NOTES = "list_notes",
  GET_NOTE = "get_note",
  LIST_AGENDA = "list_agenda",
  GET_SIMULATION_DEBRIEF = "get_simulation_debrief",
  READ_ATTACHMENT = "read_attachment",
}

/** A tool as the model's API expects it: a function with a JSON Schema. */
export interface TaliToolDefinition {
  type: "function";
  function: {
    /** A read tool, or a write tool (`tali-write-tools.ts`). */
    name: TaliToolName | TaliWriteToolName;
    description: string;
    parameters: Record<string, unknown>;
  };
}

/** Arguments of a call, once validated. Ids are UUIDs, bounds are checked. */
export interface TaliToolArgs {
  status?: ApplicationStatus;
  applicationId?: string;
  noteId?: string;
  interviewId?: string;
  days?: number;
  attachmentId?: string;
  /** Characters of a file to skip, to read on from there. */
  offset?: number;
}

export const TALI_AGENDA_DEFAULT_DAYS = 30;
export const TALI_AGENDA_MAX_DAYS = 60;

/** The i18n key of the label shown while a tool runs; the web translates it. */
export const TALI_TOOL_LABEL_KEYS: Record<TaliToolName, string> = {
  [TaliToolName.LIST_APPLICATIONS]: "tali.tool.listApplications",
  [TaliToolName.GET_APPLICATION]: "tali.tool.readApplication",
  [TaliToolName.GET_PROFILE_CV]: "tali.tool.readCv",
  [TaliToolName.LIST_NOTES]: "tali.tool.listNotes",
  [TaliToolName.GET_NOTE]: "tali.tool.readNote",
  [TaliToolName.LIST_AGENDA]: "tali.tool.readAgenda",
  [TaliToolName.GET_SIMULATION_DEBRIEF]: "tali.tool.readSimulation",
  [TaliToolName.READ_ATTACHMENT]: "tali.tool.readAttachment",
};

/*
 * Groq checks the arguments the model writes against these schemas and
 * refuses the whole call (`tool_use_failed`) when they do not match: the
 * model's `{"status": null}` for "no filter" was refused by a plain
 * `type: "string"`. So the schemas only describe types, every optional one
 * nullable; formats, enums and bounds are left to `validateToolArgs`, which
 * answers `invalid_arguments` to the model so it can correct itself. Extra
 * fields are ignored: no read uses them.
 */
const uuidProperty = (description: string) => ({
  type: ["string", "null"],
  description: `${description} A UUID.`,
});

const tool = (
  name: TaliToolName,
  description: string,
  properties: Record<string, unknown> = {},
): TaliToolDefinition => ({
  type: "function",
  function: {
    name,
    description,
    parameters: { type: "object", properties },
  },
});

/**
 * What the model is offered. Every tool reads the caller's own data only.
 * Its parameters are checked by `validateToolArgs`: change them together.
 */
export const TALI_TOOLS: TaliToolDefinition[] = [
  tool(
    TaliToolName.LIST_APPLICATIONS,
    "List the user's job applications: id, job, company, status, interview date. Use the ids it returns to read one application, its notes or its simulation. To find an application by company, call it without a status: a filtered list leaves the others out.",
    {
      status: {
        type: ["string", "null"],
        description: `Only the applications with this status, one of: ${Object.values(ApplicationStatus).join(", ")}. Omit it to list them all.`,
      },
    },
  ),
  tool(
    TaliToolName.GET_APPLICATION,
    "Read one job application: the job, the offer, the CV used for it and its preparation roadmap when it exists.",
    { applicationId: uuidProperty("Id of the application.") },
  ),
  tool(TaliToolName.GET_PROFILE_CV, "Read the CV saved in the user's profile."),
  tool(
    TaliToolName.LIST_NOTES,
    "List the user's notes (titles and short previews), all of them or those of one application.",
    {
      applicationId: uuidProperty(
        "Only the notes of this application. Omit for every note.",
      ),
    },
  ),
  tool(TaliToolName.GET_NOTE, "Read one note in full.", {
    noteId: uuidProperty("Id of the note."),
  }),
  tool(
    TaliToolName.LIST_AGENDA,
    "List the user's agenda events from now on, soonest first, and the interview days set on their applications.",
    {
      days: {
        type: ["integer", "null"],
        description: `How many days ahead to look, from 1 to ${TALI_AGENDA_MAX_DAYS}. ${TALI_AGENDA_DEFAULT_DAYS} by default.`,
      },
    },
  ),
  tool(
    TaliToolName.GET_SIMULATION_DEBRIEF,
    "Read the debrief of an interview simulation: score, feedback and the last turns. Give either an application id (its latest simulation) or an interview id, not both.",
    {
      applicationId: uuidProperty(
        "Id of the application whose latest simulation to read.",
      ),
      interviewId: uuidProperty("Id of the simulation interview."),
    },
  ),
  tool(
    TaliToolName.READ_ATTACHMENT,
    `Read a file the user joined to this conversation (a block with source="attachment"): its text, or the description of an image, 12 000 characters at a time.`,
    {
      attachmentId: uuidProperty("Id of the file, from its block."),
      offset: {
        type: ["integer", "null"],
        description:
          "Characters to skip, to read on where an earlier read stopped. 0 by default.",
      },
    },
  ),
];

const TOOL_NAMES = Object.values(TaliToolName) as string[];

export const isTaliToolName = (name: string): name is TaliToolName =>
  TOOL_NAMES.includes(name);

const INVALID = Symbol("invalid");
type Checked<T> = T | undefined | typeof INVALID;

/**
 * An optional field: absent, null and a blank string all mean "not given".
 * With no format in the schema, the model sometimes writes "" for "none";
 * refusing it would only cost a tool round.
 */
const optional = <T>(
  value: unknown,
  check: (value: unknown) => T | typeof INVALID,
): Checked<T> =>
  value === undefined ||
  value === null ||
  (typeof value === "string" && value.trim() === "")
    ? undefined
    : check(value);

const uuid = (value: unknown): Checked<string> =>
  optional(value, (v) =>
    typeof v === "string" && isUUID(v) ? v.toLowerCase() : INVALID,
  );

const status = (value: unknown): Checked<ApplicationStatus> =>
  optional(value, (v) =>
    (Object.values(ApplicationStatus) as unknown[]).includes(v)
      ? (v as ApplicationStatus)
      : INVALID,
  );

const days = (value: unknown): Checked<number> =>
  optional(value, (v) => {
    const n =
      typeof v === "string" && /^\d{1,3}$/.test(v.trim()) ? Number(v) : v;
    return typeof n === "number" &&
      Number.isInteger(n) &&
      n >= 1 &&
      n <= TALI_AGENDA_MAX_DAYS
      ? n
      : INVALID;
  });

const offset = (value: unknown): Checked<number> =>
  optional(value, (v) => {
    const n =
      typeof v === "string" && /^\d{1,6}$/.test(v.trim()) ? Number(v) : v;
    return typeof n === "number" &&
      Number.isInteger(n) &&
      n >= 0 &&
      n <= TALI_ATTACHMENT_MAX_CHARS
      ? n
      : INVALID;
  });

/**
 * The arguments the model wrote, as an object. Null when they are not JSON or
 * not an object. No arguments at all is an empty object.
 */
export const parseToolArguments = (
  raw: string | null | undefined,
): Record<string, unknown> | null => {
  if (!raw || !raw.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
};

/**
 * Validates the arguments of a call against its tool. Null when one is
 * malformed or a required one is missing. Fields a tool does not take are
 * ignored: they cannot change what it reads.
 *
 * Written by hand on purpose, next to the JSON Schemas of `TALI_TOOLS`: the
 * schemas tell the model what to send, this decides what is read. A change to
 * a tool's parameters changes both, together.
 */
export const validateToolArgs = (
  name: TaliToolName,
  raw: Record<string, unknown>,
): TaliToolArgs | null => {
  const fields = {
    status: status(raw.status),
    applicationId: uuid(raw.applicationId),
    noteId: uuid(raw.noteId),
    interviewId: uuid(raw.interviewId),
    days: days(raw.days),
    attachmentId: uuid(raw.attachmentId),
    offset: offset(raw.offset),
  };
  const valid = <K extends keyof typeof fields>(...keys: K[]) =>
    keys.every((key) => fields[key] !== INVALID);
  const pick = <K extends keyof TaliToolArgs>(
    ...keys: K[]
  ): Pick<TaliToolArgs, K> => {
    const args: Pick<TaliToolArgs, K> = {} as Pick<TaliToolArgs, K>;
    for (const key of keys) {
      const value = fields[key];
      if (value !== undefined) (args as Record<string, unknown>)[key] = value;
    }
    return args;
  };

  switch (name) {
    case TaliToolName.LIST_APPLICATIONS:
      return valid("status") ? pick("status") : null;
    case TaliToolName.GET_APPLICATION:
      return valid("applicationId") && fields.applicationId
        ? pick("applicationId")
        : null;
    case TaliToolName.GET_PROFILE_CV:
      return {};
    case TaliToolName.LIST_NOTES:
      return valid("applicationId") ? pick("applicationId") : null;
    case TaliToolName.GET_NOTE:
      return valid("noteId") && fields.noteId ? pick("noteId") : null;
    case TaliToolName.LIST_AGENDA:
      return valid("days") ? pick("days") : null;
    case TaliToolName.GET_SIMULATION_DEBRIEF: {
      if (!valid("applicationId", "interviewId")) return null;
      // Exactly one of the two.
      if (Boolean(fields.applicationId) === Boolean(fields.interviewId)) {
        return null;
      }
      return pick("applicationId", "interviewId");
    }
    case TaliToolName.READ_ATTACHMENT:
      return valid("attachmentId", "offset") && fields.attachmentId
        ? pick("attachmentId", "offset")
        : null;
    default:
      return null;
  }
};
