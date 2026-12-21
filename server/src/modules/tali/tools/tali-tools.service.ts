import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";

import { TaliActionStatus } from "@entities/taliAction.entity";
import type { TaliToolPart } from "@entities/taliMessage.entity";

import { ApplicationsService } from "../../applications/applications.service";
import {
  TaliActionContext,
  TaliActionsService,
  TaliNoteTooLongError,
} from "../actions/tali-actions.service";
import { describeTaliAction } from "../actions/tali-action-text";
import { TaliAttachmentsService } from "../attachments/tali-attachments.service";
import { ActionDto } from "../dto/action.dto";
import {
  TaliContextBlock,
  TaliContextService,
} from "../context/tali-context.service";
import { formatApplicationsListContext } from "../context/tali-context.formatters";
import { TaliContextKind } from "../dto/postMessage.dto";
import type { TaliLlmToolCall } from "../tali-llm.service";
import {
  formatTaliToolOutput,
  taliToolError,
  wrapTaliData,
} from "../tali-prompt";
import {
  TALI_ATTACHMENT_TOOL_MAX_CHARS,
  TALI_MAX_ACTIONS_PER_MESSAGE,
} from "../tali.config";
import { TALI_DEFAULT_TIME_ZONE } from "../tali-time";
import {
  isTaliToolName,
  parseToolArguments,
  TALI_AGENDA_DEFAULT_DAYS,
  TALI_TOOL_LABEL_KEYS,
  TaliToolArgs,
  TaliToolName,
  validateToolArgs,
} from "./tali-tools";
import {
  isTaliWriteToolName,
  TaliWriteToolName,
  validateWriteArgs,
} from "./tali-write-tools";

/** A note title shown in a label stays short. */
const LABEL_TITLE_MAX_CHARS = 80;

/**
 * What a reply may write: the reply the actions belong to, and how many it
 * made so far (`TALI_MAX_ACTIONS_PER_MESSAGE`). Absent: writes are refused.
 */
export interface TaliWriteRun {
  messageId: string;
  count: number;
  /**
   * Whether the reply read text written by others: an offer or a file, given
   * as context or read by a tool. Its writes then all wait for Confirm.
   */
  external?: boolean;
}

/**
 * The reads that bring text written by others: an offer, a file, a
 * simulation's debrief (the interviewer's lines come from the offer).
 */
const EXTERNAL_READS = new Set<TaliToolName>([
  TaliToolName.GET_APPLICATION,
  TaliToolName.READ_ATTACHMENT,
  TaliToolName.GET_SIMULATION_DEBRIEF,
]);

/** What a tool call gave. */
export interface TaliToolOutcome {
  /**
   * The tool and its label, as shown and stored. Null for a tool that does
   * not exist (the model's text is never shown or stored) and for arguments
   * the model got wrong: that is the model's mistake, not a failed read.
   */
  part: TaliToolPart | null;
  ok: boolean;
  /** What goes back to the model: a <data> block, or `{"error":…}`. */
  output: string;
  /** A write: the receipt, done, pending or failed. */
  action?: ActionDto;
}

/**
 * Runs Tali's read tools for the caller.
 *
 * The user is the session's, never the model's. The model's arguments are
 * validated (UUIDs, bounds) and every read goes through the owner-checked
 * readers of the context. A failure is handed back to the model as
 * `{"error":…}`: it never throws, so a tool cannot break the stream. Only a
 * read that ran is shown and stored, failed (`not_found`, `unavailable`) or
 * not: an unknown tool or invalid arguments go back to the model alone. The
 * label is built from the database, never from the arguments.
 */
@Injectable()
export class TaliToolsService {
  private readonly logger = new Logger(TaliToolsService.name);

  constructor(
    private readonly context: TaliContextService,
    private readonly applications: ApplicationsService,
    private readonly attachments: TaliAttachmentsService,
    private readonly actions: TaliActionsService,
  ) {}

  /**
   * `timeZone`: the user's, already checked; dates are written in it.
   * `conversationId`: the conversation answered, whose files alone
   * `read_attachment` reads.
   */
  async execute(
    userId: string,
    call: TaliLlmToolCall,
    timeZone: string = TALI_DEFAULT_TIME_ZONE,
    conversationId?: string,
    writes?: TaliWriteRun,
  ): Promise<TaliToolOutcome> {
    const name = call.function.name;
    if (writes && conversationId && isTaliWriteToolName(name)) {
      return this.write(
        name,
        call,
        {
          userId,
          conversationId,
          messageId: writes.messageId,
          timeZone,
          confirm: Boolean(writes.external),
        },
        writes,
      );
    }
    const outcome = await this.read(userId, call, timeZone, conversationId);
    if (writes && outcome.ok && EXTERNAL_READS.has(name as TaliToolName)) {
      writes.external = true;
    }
    return outcome;
  }

  /** A read tool. */
  private async read(
    userId: string,
    call: TaliLlmToolCall,
    timeZone: string,
    conversationId?: string,
  ): Promise<TaliToolOutcome> {
    const name = call.function.name;
    if (!isTaliToolName(name)) {
      return { part: null, ok: false, output: taliToolError("unknown_tool") };
    }

    const raw = parseToolArguments(call.function.arguments);
    const args = raw ? validateToolArgs(name, raw) : null;
    if (!args) {
      return {
        part: null,
        ok: false,
        output: taliToolError("invalid_arguments"),
      };
    }

    const part: TaliToolPart = {
      tool: name,
      labelKey: TALI_TOOL_LABEL_KEYS[name],
    };

    if (name === TaliToolName.READ_ATTACHMENT) {
      return this.readAttachment(userId, conversationId, args, part);
    }

    try {
      const block = await this.run(userId, name, args, timeZone);
      const labelParams = this.labelParams(name, block);
      const read: TaliToolPart = { ...part };
      if (Object.keys(labelParams).length) read.labelParams = labelParams;
      // What was read, as a context element the web can show or add again.
      // A list of applications is not one.
      if (name !== TaliToolName.LIST_APPLICATIONS) {
        read.target = block.id
          ? { kind: block.kind, id: block.id }
          : { kind: block.kind };
      }
      return {
        part: read,
        ok: true,
        output: formatTaliToolOutput(name, block),
      };
    } catch (error) {
      const notFound = error instanceof NotFoundException;
      // The tool and the error type only: never an id, never data.
      this.logger.warn(`Tali tool ${name} failed: ${(error as Error).name}`);
      return {
        part,
        ok: false,
        output: taliToolError(notFound ? "not_found" : "unavailable"),
      };
    }
  }

  /**
   * A write: validated like a read, then handed to `TaliActionsService`,
   * which does it or keeps it for the user's Confirm. Nothing is shown or
   * stored as a `tool` message: the action is its own receipt. The model is
   * told whether it is done or waits, so it never says a pending change is
   * made.
   */
  private async write(
    name: TaliWriteToolName,
    call: TaliLlmToolCall,
    context: TaliActionContext,
    writes: TaliWriteRun,
  ): Promise<TaliToolOutcome> {
    const raw = parseToolArguments(call.function.arguments);
    const args = raw ? validateWriteArgs(name, raw) : null;
    if (!args) {
      return {
        part: null,
        ok: false,
        output: taliToolError("invalid_arguments"),
      };
    }
    if (writes.count >= TALI_MAX_ACTIONS_PER_MESSAGE) {
      return {
        part: null,
        ok: false,
        output: taliToolError("too_many_actions"),
      };
    }
    writes.count++;

    try {
      const row = await this.actions.propose(context, args);
      const action = this.actions.toDto(row);
      const ok = action.status !== TaliActionStatus.FAILED;
      return {
        part: null,
        ok,
        action,
        output: ok
          ? wrapTaliData({
              source: `tool:${name}`,
              text: describeTaliAction(action),
            })
          : taliToolError("unavailable"),
      };
    } catch (error) {
      // Its object is missing or someone else's, or the note would grow too
      // long: nothing stored, and the count given back.
      writes.count--;
      const notFound =
        error instanceof NotFoundException ||
        error instanceof ForbiddenException;
      this.logger.warn(`Tali tool ${name} failed: ${(error as Error).name}`);
      return {
        part: null,
        ok: false,
        output: taliToolError(
          notFound
            ? "not_found"
            : error instanceof TaliNoteTooLongError
              ? "note_too_long"
              : "unavailable",
        ),
      };
    }
  }

  /**
   * A file of this conversation, 12 000 characters from `offset`. A file of
   * another conversation is `not_found`, like someone else's. Its label is the
   * file's name, as stored.
   */
  private async readAttachment(
    userId: string,
    conversationId: string | undefined,
    args: TaliToolArgs,
    part: TaliToolPart,
  ): Promise<TaliToolOutcome> {
    try {
      const file =
        conversationId && args.attachmentId
          ? await this.attachments.findInConversation(
              userId,
              conversationId,
              args.attachmentId,
            )
          : null;
      if (!file) {
        return { part, ok: false, output: taliToolError("not_found") };
      }
      const text = file.extracted_text;
      const from = Math.min(args.offset ?? 0, text.length);
      const to = Math.min(text.length, from + TALI_ATTACHMENT_TOOL_MAX_CHARS);
      const more =
        to < text.length
          ? ` Call read_attachment again with offset ${to} to read on.`
          : "";
      const range =
        from === 0 && to === text.length
          ? "The whole file."
          : `Characters ${from} to ${to} of ${text.length}.${more}`;
      return {
        part: {
          ...part,
          labelParams: { name: file.file_name.slice(0, LABEL_TITLE_MAX_CHARS) },
          target: { kind: "attachment", id: file.attachment_id },
        },
        ok: true,
        output: wrapTaliData({
          source: `tool:${TaliToolName.READ_ATTACHMENT}`,
          id: file.attachment_id,
          label: file.file_name,
          text: `${range}\n\n${text.slice(from, to)}`,
        }),
      };
    } catch (error) {
      this.logger.warn(
        `Tali tool ${TaliToolName.READ_ATTACHMENT} failed: ${(error as Error).name}`,
      );
      return { part, ok: false, output: taliToolError("unavailable") };
    }
  }

  private async run(
    userId: string,
    name: TaliToolName,
    args: TaliToolArgs,
    timeZone: string,
  ): Promise<TaliContextBlock> {
    switch (name) {
      case TaliToolName.LIST_APPLICATIONS: {
        const all = await this.applications.listForUser(userId);
        const apps = args.status
          ? all.filter((app) => app.status === args.status)
          : all;
        return {
          kind: TaliContextKind.APPLICATION,
          label: "",
          text: formatApplicationsListContext(
            apps,
            timeZone,
            args.status
              ? { status: args.status, others: all.length - apps.length }
              : undefined,
          ),
        };
      }
      case TaliToolName.GET_APPLICATION:
        // The interview day is written in the user's time zone.
        return this.context.read(
          userId,
          { kind: TaliContextKind.APPLICATION, id: args.applicationId },
          { timeZone },
        );
      case TaliToolName.GET_PROFILE_CV:
        return this.context.read(userId, { kind: TaliContextKind.CV });
      case TaliToolName.LIST_NOTES:
        return this.context.read(
          userId,
          args.applicationId
            ? { kind: TaliContextKind.NOTES, id: args.applicationId }
            : { kind: TaliContextKind.NOTES },
        );
      case TaliToolName.GET_NOTE:
        return this.context.read(userId, {
          kind: TaliContextKind.NOTE,
          id: args.noteId,
        });
      case TaliToolName.LIST_AGENDA:
        return this.context.read(
          userId,
          { kind: TaliContextKind.AGENDA },
          { agendaDays: args.days ?? TALI_AGENDA_DEFAULT_DAYS, timeZone },
        );
      case TaliToolName.GET_SIMULATION_DEBRIEF:
        // The reader takes an application id (its latest simulation) or an
        // interview id; validation let exactly one through.
        return this.context.read(userId, {
          kind: TaliContextKind.SIMULATION,
          id: args.applicationId ?? args.interviewId,
        });
      default:
        throw new NotFoundException("Unknown tool.");
    }
  }

  /** `{company}` or `{title}`, from the database; empty when unknown. */
  private labelParams(
    name: TaliToolName,
    block: TaliContextBlock,
  ): Record<string, string> {
    const meta = block.meta ?? {};
    switch (name) {
      case TaliToolName.GET_APPLICATION:
      case TaliToolName.LIST_NOTES:
      case TaliToolName.GET_SIMULATION_DEBRIEF:
        return meta.company ? { company: meta.company } : {};
      case TaliToolName.GET_NOTE:
        return meta.title
          ? { title: meta.title.slice(0, LABEL_TITLE_MAX_CHARS) }
          : {};
      default:
        return {};
    }
  }
}
