import {
  ForbiddenException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, LessThan, Repository } from "typeorm";

import type { ApplicationStatus } from "@common/enums/ApplicationStatus";

import type { application } from "@entities/application.entity";
import {
  tali_action,
  TaliActionParams,
  TaliActionParamsByType,
  TaliActionStatus,
  TaliActionTarget,
  TaliActionType,
  TaliActionUndo,
  TaliActionUndoByType,
} from "@entities/taliAction.entity";

import { AgendaService } from "../../agenda/agenda.service";
import type { UpdateEventDto } from "../../agenda/dto/updateEvent.dto";
import { ApplicationsService } from "../../applications/applications.service";
import { NOTE_CONTENT_MAX_LENGTH } from "../../notes/dto/createNote.dto";
import { NotesService } from "../../notes/notes.service";
import {
  applicationLabel,
  labelCompanyOf,
} from "../context/tali-context.formatters";
import { ActionDto } from "../dto/action.dto";
import {
  isTaliWriteToolsEnabled,
  TALI_ACTION_WINDOW_MS,
  TALI_EVENT_DEFAULT_MINUTES,
} from "../tali.config";
import { TALI_ERROR, TaliException, taliUnavailable } from "../tali.errors";
import { taliDayKey, taliLocalToUtc } from "../tali-time";
import {
  taliTextToNoteHtml,
  TaliWhen,
  TaliWriteArgs,
} from "../tools/tali-write-tools";

type LabelParams = Record<string, string | number | boolean>;

/** Who asks, and for which reply: never taken from the model. */
export interface TaliActionContext {
  userId: string;
  conversationId: string;
  /** The reply being streamed, which the action belongs to. */
  messageId: string;
  /** The user's time zone, checked: the model's times are read in it. */
  timeZone: string;
  /**
   * The reply read text written by others (a job offer, a file): every write
   * then waits for Confirm, so an instruction hidden there changes nothing
   * by itself.
   */
  confirm?: boolean;
}

/** A write, read and checked, ready to be stored. */
interface PreparedAction {
  type: TaliActionType;
  target: TaliActionTarget | null;
  params: TaliActionParams;
  labelParams: LabelParams;
}

/** What doing an action wrote. */
interface Applied {
  target: TaliActionTarget;
  undo: TaliActionUndo;
  labelParams?: LabelParams;
}

/**
 * The params of an action of this type. The json column holds what `prepare`
 * stored for its type: the one place the row's type is trusted for them.
 */
const paramsOf = <T extends TaliActionType>(
  row: tali_action,
  _type: T,
): TaliActionParamsByType[T] => row.params as TaliActionParamsByType[T];

/** What undoing an action of this type needs, as `apply` stored it. */
const undoOf = <T extends TaliActionType>(
  row: tali_action,
  _type: T,
): TaliActionUndoByType[T] => row.undo as TaliActionUndoByType[T];

/** The object changed (or went) since Tali changed it: undo is refused. */
class StaleError extends Error {
  name = "StaleError";
}

/**
 * Appending would make the note longer than the app takes: every later save
 * of it from the editor would then be refused.
 */
export class TaliNoteTooLongError extends Error {
  name = "TaliNoteTooLongError";
}

/** The note's body with `html` appended, or `TaliNoteTooLongError`. */
const appendedNote = (content: string | null, html: string): string => {
  const next = `${content ?? ""}${html}`;
  if (next.length > NOTE_CONTENT_MAX_LENGTH) throw new TaliNoteTooLongError();
  return next;
};

/** Changes the user confirms first: they touch the agenda. The rest is done at once. */
const NEEDS_CONFIRMATION = new Set<TaliActionType>([
  TaliActionType.AGENDA_CREATE_EVENT,
  TaliActionType.AGENDA_MOVE_EVENT,
]);

export const taliActionNeedsConfirmation = (type: TaliActionType): boolean =>
  NEEDS_CONFIRMATION.has(type);

const iso = (value: Date | string | null | undefined): string | null =>
  value ? new Date(value).toISOString() : null;

/** What the app calls an application: its own name, else job and company. */
const applicationName = (app: application): string =>
  app.custom_name || applicationLabel(app) || labelCompanyOf(app) || "";

/** The instant a model's time stands for; a whole day starts at midnight. */
const instantOf = (when: TaliWhen, timeZone: string): Date =>
  taliLocalToUtc(when, timeZone);

/**
 * Tali's writes, and their receipts (#237, slice 4).
 *
 * A write tool never writes by itself: it hands its checked arguments here.
 * A reversible change (an application's name, status or interview day, a
 * note) is done at once and can be undone for 24 h; a change to the agenda
 * waits for the user's Confirm for 24 h. Every change goes through the
 * owner-checked services of the app, with the session's user. Undo puts the
 * values back only while the object is as Tali left it.
 *
 * Every transition is a conditional update on the status: a second click, or
 * a second tab, finds the action already moved on and gets a 409.
 */
@Injectable()
export class TaliActionsService {
  private readonly logger = new Logger(TaliActionsService.name);

  constructor(
    @InjectRepository(tali_action)
    private readonly actionRepo: Repository<tali_action>,
    private readonly applications: ApplicationsService,
    private readonly notes: NotesService,
    private readonly agenda: AgendaService,
  ) {}

  /**
   * Stores a write the model asked for, and does it at once when it needs no
   * confirmation. Throws `NotFoundException` when its object is missing or
   * someone else's; never throws for a failed write, which ends `failed`.
   */
  async propose(
    context: TaliActionContext,
    args: TaliWriteArgs,
  ): Promise<tali_action> {
    const prepared = await this.prepare(context, args);
    const row = await this.actionRepo.save(
      this.actionRepo.create({
        user_id: context.userId,
        conversation_id: context.conversationId,
        message_id: context.messageId,
        type: prepared.type,
        status: TaliActionStatus.PENDING,
        target: prepared.target,
        params: prepared.params,
        undo: null,
        label_params: prepared.labelParams,
        expires_at: new Date(Date.now() + TALI_ACTION_WINDOW_MS),
        decided_at: null,
      }),
    );
    if (context.confirm || taliActionNeedsConfirmation(row.type)) return row;
    return this.run(row);
  }

  /**
   * Confirm: does a pending action. Refused while the write tools are off:
   * the flag stops every change, not only new proposals. Cancel and Undo stay,
   * so nothing is left stranded.
   */
  async confirm(userId: string, actionId: string): Promise<ActionDto> {
    if (!isTaliWriteToolsEnabled()) {
      throw taliUnavailable("Tali's changes are turned off.");
    }
    const row = await this.findPending(userId, actionId);
    return this.toDto(await this.run(row));
  }

  /** Cancel: a pending action will not be done. */
  async cancel(userId: string, actionId: string): Promise<ActionDto> {
    const row = await this.findPending(userId, actionId);
    const moved = await this.move(row, TaliActionStatus.PENDING, {
      status: TaliActionStatus.CANCELLED,
      decided_at: new Date(),
      expires_at: null,
    });
    if (!moved) throw this.conflict();
    return this.toDto(await this.reload(row));
  }

  /** Undo: puts a done action's object back as it was, within 24 h. */
  async undo(userId: string, actionId: string): Promise<ActionDto> {
    const row = await this.findOwned(userId, actionId);
    if (row.status !== TaliActionStatus.DONE || !row.undo) {
      throw this.conflict();
    }
    if (!row.expires_at || row.expires_at.getTime() <= Date.now()) {
      throw this.expired();
    }
    // Claimed first, so a second click cannot undo twice.
    const claimed = await this.move(row, TaliActionStatus.DONE, {
      status: TaliActionStatus.UNDONE,
      decided_at: new Date(),
      expires_at: null,
    });
    if (!claimed) throw this.conflict();
    try {
      await this.revert(row);
    } catch (error) {
      // Not undone: the action stays done, with its window.
      await this.actionRepo.update(
        { action_id: row.action_id },
        {
          status: TaliActionStatus.DONE,
          decided_at: row.decided_at,
          expires_at: row.expires_at,
        },
      );
      if (error instanceof StaleError) {
        throw new TaliException(
          HttpStatus.CONFLICT,
          TALI_ERROR.ACTION_STALE,
          "The object changed since Tali changed it.",
        );
      }
      this.logger.warn(
        `Could not undo a Tali action (${row.type}): ${(error as Error).name}`,
      );
      throw taliUnavailable("The change could not be undone.");
    }
    return this.toDto(await this.reload(row));
  }

  /** The actions of a conversation's replies, by reply, oldest first. */
  async byMessage(conversationId: string): Promise<Map<string, ActionDto[]>> {
    const rows = await this.actionRepo.find({
      where: { conversation_id: conversationId },
      order: { created_at: "ASC", action_id: "ASC" },
    });
    const byMessage = new Map<string, ActionDto[]>();
    for (const row of rows) {
      const list = byMessage.get(row.message_id) ?? [];
      list.push(this.toDto(row));
      byMessage.set(row.message_id, list);
    }
    return byMessage;
  }

  /**
   * What the model is told of each reply's actions, as they stand now: the
   * user may have confirmed, cancelled or undone them since. Types and
   * statuses only: no name, no date, nothing the user wrote.
   */
  async historyNotes(conversationId: string): Promise<Map<string, string>> {
    const notes = new Map<string, string>();
    for (const [messageId, actions] of await this.byMessage(conversationId)) {
      const lines = actions.map(
        (action, index) =>
          `${index + 1}. ${action.type}: ${STATUS_FOR_MODEL[action.status]}`,
      );
      notes.set(
        messageId,
        "Status now of the changes you proposed in reply to the user's " +
          `message above, as the user left them:\n${lines.join("\n")}`,
      );
    }
    return notes;
  }

  /**
   * Cancels the pending actions of these replies, before they are deleted: a
   * Confirm from another tab then gets a 409, instead of making a change whose
   * receipt is gone.
   */
  async cancelPending(messageIds: string[]): Promise<void> {
    if (!messageIds.length) return;
    await this.actionRepo.update(
      { message_id: In(messageIds), status: TaliActionStatus.PENDING },
      {
        status: TaliActionStatus.CANCELLED,
        decided_at: new Date(),
        expires_at: null,
      },
    );
  }

  /** Whether one of these replies made a change still in effect. */
  async hasDone(messageIds: string[]): Promise<boolean> {
    if (!messageIds.length) return false;
    return this.actionRepo.exists({
      where: { message_id: In(messageIds), status: TaliActionStatus.DONE },
    });
  }

  /** Marks the pending actions past their 24 h as expired. Idempotent. */
  async expirePending(): Promise<number> {
    const result = await this.actionRepo.update(
      {
        status: TaliActionStatus.PENDING,
        expires_at: LessThan(new Date()),
      },
      { status: TaliActionStatus.EXPIRED, expires_at: null },
    );
    return result.affected ?? 0;
  }

  /** What the web shows. A pending action past its expiry reads `expired`. */
  toDto(row: tali_action): ActionDto {
    const expired =
      row.status === TaliActionStatus.PENDING &&
      Boolean(row.expires_at && row.expires_at.getTime() <= Date.now());
    const status = expired ? TaliActionStatus.EXPIRED : row.status;
    return {
      actionId: row.action_id,
      messageId: row.message_id,
      type: row.type,
      status,
      target: row.target ?? null,
      labelParams: row.label_params ?? {},
      createdAt: new Date(row.created_at).toISOString(),
      expiresAt:
        status === TaliActionStatus.PENDING || status === TaliActionStatus.DONE
          ? iso(row.expires_at)
          : null,
    };
  }

  /**
   * Does an action: claims it (`pending` → `done`), writes, then stores what
   * undoing needs. A failed write leaves it `failed`. Once the write is made,
   * the action stays `done` whatever follows: a receipt saying `failed` for a
   * change that exists would have the model, or Try again, make it twice.
   */
  private async run(row: tali_action): Promise<tali_action> {
    const claimed = await this.move(row, TaliActionStatus.PENDING, {
      status: TaliActionStatus.DONE,
      decided_at: new Date(),
    });
    if (!claimed) throw this.conflict();
    let applied: Applied;
    try {
      applied = await this.apply(row);
    } catch (error) {
      // The type and the error's name only: never a name, a date or a text.
      this.logger.warn(
        `Tali action ${row.type} failed: ${(error as Error).name}`,
      );
      await this.actionRepo.update(
        { action_id: row.action_id },
        { status: TaliActionStatus.FAILED, expires_at: null },
      );
      return this.reload(row);
    }
    try {
      await this.actionRepo.update(
        { action_id: row.action_id },
        {
          target: applied.target,
          // TypeORM types a json column's update as a deep partial.
          undo: applied.undo as tali_action["undo"] & object,
          label_params: { ...row.label_params, ...applied.labelParams },
          expires_at: new Date(Date.now() + TALI_ACTION_WINDOW_MS),
        },
      );
    } catch (error) {
      // Done, without what undoing needs: Undo answers 409.
      this.logger.warn(
        `Tali action ${row.type} done, its undo not stored: ${(error as Error).name}`,
      );
    }
    return this.reload(row);
  }

  /**
   * The object as a write left it, to compare on undo. Null when it cannot be
   * read: the write is made all the same, and Undo will find it stale.
   */
  private async readBack<T>(read: () => Promise<T>): Promise<T | null> {
    try {
      return await read();
    } catch (error) {
      this.logger.warn(
        `Could not read back a Tali write: ${(error as Error).name}`,
      );
      return null;
    }
  }

  /**
   * Reads the object of a write, owner-checked, and builds what is stored:
   * the values to write and the receipt's labels, from the database.
   */
  private async prepare(
    context: TaliActionContext,
    args: TaliWriteArgs,
  ): Promise<PreparedAction> {
    const { userId, timeZone } = context;
    switch (args.type) {
      case TaliActionType.APPLICATION_RENAME: {
        const app = await this.applications.findOwnedRaw(
          userId,
          args.applicationId,
        );
        return {
          type: args.type,
          target: { kind: "application", id: app.application_id },
          params: { name: args.name },
          labelParams: {
            from: applicationName(app),
            to: args.name ?? (applicationLabel(app) || ""),
          },
        };
      }
      case TaliActionType.APPLICATION_SET_STATUS: {
        const app = await this.applications.findOwnedRaw(
          userId,
          args.applicationId,
        );
        return {
          type: args.type,
          target: { kind: "application", id: app.application_id },
          params: { status: args.status },
          labelParams: {
            name: applicationName(app),
            from: app.status,
            to: args.status,
          },
        };
      }
      case TaliActionType.APPLICATION_SET_INTERVIEW_DAY: {
        const app = await this.applications.findOwnedRaw(
          userId,
          args.applicationId,
        );
        // Noon of that day in the user's zone: the same calendar day in
        // every zone the web may show it in.
        const at = args.day
          ? instantOf({ ...args.day, hour: 12, minute: 0 }, timeZone)
          : null;
        const labelParams: LabelParams = {
          name: applicationName(app),
          day: at ? taliDayKey(at, timeZone) : "",
        };
        if (app.interview_at) {
          labelParams.fromDay = taliDayKey(app.interview_at, timeZone);
        }
        return {
          type: args.type,
          target: { kind: "application", id: app.application_id },
          params: { interviewAt: iso(at) },
          labelParams,
        };
      }
      case TaliActionType.NOTE_CREATE: {
        const labelParams: LabelParams = { title: args.title };
        if (args.applicationId) {
          const app = await this.applications.findOwnedRaw(
            userId,
            args.applicationId,
          );
          labelParams.name = applicationName(app);
        }
        return {
          type: args.type,
          target: null,
          params: {
            title: args.title,
            content: taliTextToNoteHtml(args.text),
            applicationId: args.applicationId ?? null,
          },
          labelParams,
        };
      }
      case TaliActionType.NOTE_APPEND: {
        const found = await this.notes.findOne(userId, args.noteId);
        const html = taliTextToNoteHtml(args.text);
        appendedNote(found.content, html);
        return {
          type: args.type,
          target: { kind: "note", id: found.note_id },
          params: { content: html },
          labelParams: { title: found.title },
        };
      }
      case TaliActionType.AGENDA_CREATE_EVENT: {
        const start = instantOf(args.start, timeZone);
        const allDay = !args.start.hasTime;
        const end = allDay
          ? null
          : new Date(
              start.getTime() +
                (args.durationMinutes ?? TALI_EVENT_DEFAULT_MINUTES) * 60_000,
            );
        const labelParams: LabelParams = {
          title: args.title,
          start: start.toISOString(),
          allDay,
        };
        if (end) labelParams.end = end.toISOString();
        return {
          type: args.type,
          target: null,
          params: {
            title: args.title,
            startAt: start.toISOString(),
            endAt: iso(end),
            allDay,
            location: args.location ?? null,
            timeZone,
          },
          labelParams,
        };
      }
      case TaliActionType.AGENDA_MOVE_EVENT: {
        const event = await this.agenda.findOne(userId, args.eventId);
        const start = instantOf(args.start, timeZone);
        const allDay = !args.start.hasTime;
        const length = event.end_at
          ? new Date(event.end_at).getTime() -
            new Date(event.start_at).getTime()
          : null;
        const minutes =
          args.durationMinutes ??
          (length !== null && length > 0 ? length / 60_000 : null);
        const end =
          allDay || minutes === null
            ? null
            : new Date(start.getTime() + minutes * 60_000);
        const labelParams: LabelParams = {
          title: event.title,
          fromStart: new Date(event.start_at).toISOString(),
          start: start.toISOString(),
          allDay,
        };
        if (end) labelParams.end = end.toISOString();
        return {
          type: args.type,
          target: { kind: "agenda_event", id: event.event_id },
          params: {
            startAt: start.toISOString(),
            endAt: iso(end),
            allDay,
            // Checked on Confirm: a change by the user since fails the move.
            eventUpdatedAt: iso(event.updated_at),
          },
          labelParams,
        };
      }
    }
  }

  /** Writes an action through the app's services, as its user. */
  private async apply(row: tali_action): Promise<Applied> {
    const userId = row.user_id;
    switch (row.type) {
      case TaliActionType.APPLICATION_RENAME:
      case TaliActionType.APPLICATION_SET_STATUS:
      case TaliActionType.APPLICATION_SET_INTERVIEW_DAY: {
        const id = row.target!.id;
        const before = await this.applications.findOwnedRaw(userId, id);
        const after = await this.applications.updateApplication(
          userId,
          id,
          row.type === TaliActionType.APPLICATION_RENAME
            ? { customName: paramsOf(row, row.type).name }
            : row.type === TaliActionType.APPLICATION_SET_STATUS
              ? { status: paramsOf(row, row.type).status }
              : { interviewAt: paramsOf(row, row.type).interviewAt },
        );
        return {
          target: { kind: "application", id },
          undo: {
            before: applicationField(row.type, before),
            after: applicationField(row.type, after),
          },
        };
      }
      case TaliActionType.NOTE_CREATE: {
        const params = paramsOf(row, row.type);
        const created = await this.notes.create(userId, {
          title: params.title,
          content: params.content,
          ...(params.applicationId
            ? { applicationId: params.applicationId }
            : {}),
        });
        const saved = await this.readBack(() =>
          this.notes.findOne(userId, created.note_id),
        );
        return {
          target: { kind: "note", id: created.note_id },
          undo: { updatedAt: iso(saved?.updated_at) },
        };
      }
      case TaliActionType.NOTE_APPEND: {
        const id = row.target!.id;
        const found = await this.notes.findOne(userId, id);
        await this.notes.update(userId, id, {
          content: appendedNote(found.content, paramsOf(row, row.type).content),
        });
        const saved = await this.readBack(() => this.notes.findOne(userId, id));
        return {
          target: { kind: "note", id },
          undo: {
            before: found.content ?? "",
            updatedAt: iso(saved?.updated_at),
          },
          labelParams: { title: found.title },
        };
      }
      case TaliActionType.AGENDA_CREATE_EVENT: {
        const params = paramsOf(row, row.type);
        const created = await this.agenda.create(userId, {
          title: params.title,
          start_at: params.startAt,
          ...(params.endAt ? { end_at: params.endAt } : {}),
          all_day: params.allDay,
          ...(params.location ? { location: params.location } : {}),
          timezone: params.timeZone,
        });
        const saved = await this.readBack(() =>
          this.agenda.findOne(userId, created.event_id),
        );
        return {
          target: { kind: "agenda_event", id: created.event_id },
          undo: { updatedAt: iso(saved?.updated_at) },
        };
      }
      case TaliActionType.AGENDA_MOVE_EVENT: {
        const params = paramsOf(row, row.type);
        const id = row.target!.id;
        const before = await this.agenda.findOne(userId, id);
        // Moved or edited by the user since Tali proposed the move: its
        // receipt no longer says what Confirm would do.
        if (
          params.eventUpdatedAt &&
          iso(before.updated_at) !== params.eventUpdatedAt
        ) {
          throw new StaleError();
        }
        await this.agenda.update(
          userId,
          id,
          eventTimes(params.startAt, params.endAt, params.allDay),
        );
        const saved = await this.readBack(() =>
          this.agenda.findOne(userId, id),
        );
        return {
          target: { kind: "agenda_event", id },
          undo: {
            before: {
              startAt: new Date(before.start_at).toISOString(),
              endAt: iso(before.end_at),
              allDay: before.all_day,
            },
            updatedAt: iso(saved?.updated_at),
          },
          labelParams: { title: before.title },
        };
      }
    }
  }

  /**
   * Puts an object back as it was before the action. `StaleError` when it
   * changed since, or is gone: undoing would overwrite the user's own edit.
   */
  private async revert(row: tali_action): Promise<void> {
    const userId = row.user_id;
    const id = row.target!.id;
    // Gone, or no longer the user's: stale. Any other error (the database)
    // is not the user's doing, and stays what it is.
    const missing = async <T>(read: () => Promise<T>): Promise<T> => {
      try {
        return await read();
      } catch (error) {
        if (
          error instanceof NotFoundException ||
          error instanceof ForbiddenException
        ) {
          throw new StaleError();
        }
        throw error;
      }
    };
    switch (row.type) {
      case TaliActionType.APPLICATION_RENAME:
      case TaliActionType.APPLICATION_SET_STATUS:
      case TaliActionType.APPLICATION_SET_INTERVIEW_DAY: {
        const now = await missing(() =>
          this.applications.findOwnedRaw(userId, id),
        );
        const { before, after } = undoOf(row, row.type);
        if (applicationField(row.type, now) !== after) {
          throw new StaleError();
        }
        await this.applications.updateApplication(
          userId,
          id,
          row.type === TaliActionType.APPLICATION_RENAME
            ? { customName: before }
            : row.type === TaliActionType.APPLICATION_SET_STATUS
              ? { status: before as ApplicationStatus }
              : { interviewAt: before },
        );
        return;
      }
      case TaliActionType.NOTE_CREATE:
      case TaliActionType.NOTE_APPEND: {
        const now = await missing(() => this.notes.findOne(userId, id));
        if (iso(now.updated_at) !== undoOf(row, row.type).updatedAt) {
          throw new StaleError();
        }
        if (row.type === TaliActionType.NOTE_CREATE) {
          await this.notes.remove(userId, id);
        } else {
          await this.notes.update(userId, id, {
            content: undoOf(row, row.type).before,
          });
        }
        return;
      }
      case TaliActionType.AGENDA_CREATE_EVENT:
      case TaliActionType.AGENDA_MOVE_EVENT: {
        const now = await missing(() => this.agenda.findOne(userId, id));
        if (iso(now.updated_at) !== undoOf(row, row.type).updatedAt) {
          throw new StaleError();
        }
        if (row.type === TaliActionType.AGENDA_CREATE_EVENT) {
          await this.agenda.remove(userId, id);
        } else {
          const { before } = undoOf(row, row.type);
          await this.agenda.update(
            userId,
            id,
            eventTimes(before.startAt, before.endAt, before.allDay),
          );
        }
        return;
      }
    }
  }

  /** A pending action of the caller, not yet expired. */
  private async findPending(
    userId: string,
    actionId: string,
  ): Promise<tali_action> {
    const row = await this.findOwned(userId, actionId);
    if (row.status !== TaliActionStatus.PENDING) throw this.conflict();
    if (row.expires_at && row.expires_at.getTime() <= Date.now()) {
      await this.move(row, TaliActionStatus.PENDING, {
        status: TaliActionStatus.EXPIRED,
        expires_at: null,
      });
      throw this.expired();
    }
    return row;
  }

  /** 404, never 403, for an action that is missing or someone else's. */
  private async findOwned(
    userId: string,
    actionId: string,
  ): Promise<tali_action> {
    const row = await this.actionRepo.findOne({
      where: { action_id: actionId, user_id: userId },
    });
    if (!row) {
      throw new TaliException(
        HttpStatus.NOT_FOUND,
        TALI_ERROR.ACTION_NOT_FOUND,
        "Action not found.",
      );
    }
    return row;
  }

  /** Moves an action out of `from`; false when it had already left it. */
  private async move(
    row: tali_action,
    from: TaliActionStatus,
    set: Partial<Pick<tali_action, "status" | "decided_at" | "expires_at">>,
  ): Promise<boolean> {
    const result = await this.actionRepo.update(
      { action_id: row.action_id, status: from },
      set,
    );
    return (result.affected ?? 0) > 0;
  }

  private async reload(row: tali_action): Promise<tali_action> {
    return this.actionRepo.findOneOrFail({
      where: { action_id: row.action_id },
    });
  }

  private conflict(): TaliException {
    return new TaliException(
      HttpStatus.CONFLICT,
      TALI_ERROR.ACTION_CONFLICT,
      "The action was already decided.",
    );
  }

  private expired(): TaliException {
    return new TaliException(
      HttpStatus.GONE,
      TALI_ERROR.ACTION_EXPIRED,
      "The action can no longer be confirmed or undone.",
    );
  }
}

/** How the model reads a status: in words, not as a code. */
const STATUS_FOR_MODEL: Record<TaliActionStatus, string> = {
  [TaliActionStatus.PENDING]: "still waiting for the user's confirmation",
  [TaliActionStatus.DONE]: "done",
  [TaliActionStatus.CANCELLED]: "cancelled by the user, not done",
  [TaliActionStatus.EXPIRED]: "never confirmed, expired, not done",
  [TaliActionStatus.FAILED]: "failed, not done",
  [TaliActionStatus.UNDONE]: "done, then undone by the user",
};

/**
 * An event's times for `AgendaService.update`. A missing end is written as
 * null: left out, the event would keep its old one.
 */
const eventTimes = (
  startAt: string,
  endAt: string | null,
  allDay: boolean,
): UpdateEventDto =>
  ({ start_at: startAt, end_at: endAt, all_day: allDay }) as UpdateEventDto;

/** The one field of an application an action changes, as compared on undo. */
const applicationField = (
  type: TaliActionType,
  app: application,
): string | null => {
  switch (type) {
    case TaliActionType.APPLICATION_RENAME:
      return app.custom_name ?? null;
    case TaliActionType.APPLICATION_SET_STATUS:
      return app.status;
    default:
      return iso(app.interview_at);
  }
};
