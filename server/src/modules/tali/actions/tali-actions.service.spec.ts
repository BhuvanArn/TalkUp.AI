import { Logger, NotFoundException } from "@nestjs/common";

import { ApplicationStatus } from "@common/enums/ApplicationStatus";

import {
  tali_action,
  TaliActionStatus,
  TaliActionType,
} from "@entities/taliAction.entity";

import { TALI_ERROR } from "../tali.errors";
import { TaliWriteArgs } from "../tools/tali-write-tools";
import { NOTE_CONTENT_MAX_LENGTH } from "../../notes/dto/createNote.dto";
import {
  TaliActionsService,
  taliActionNeedsConfirmation,
  TaliNoteTooLongError,
} from "./tali-actions.service";

const USER = "019ac5a6-ada7-7a96-9a38-000000000001";
const OTHER = "019ac5a6-ada7-7a96-9a38-000000000002";
const CONVERSATION = "019ac5a6-ada7-7a96-9a38-0000000000c1";
const MESSAGE = "019ac5a6-ada7-7a96-9a38-0000000000d1";
const APP = "019ac5a6-ada7-7a96-9a38-0000000000a1";
const NOTE = "019ac5a6-ada7-7a96-9a38-0000000000b1";
const EVENT = "019ac5a6-ada7-7a96-9a38-0000000000e1";
const HOUR = 60 * 60 * 1000;

const context = {
  userId: USER,
  conversationId: CONVERSATION,
  messageId: MESSAGE,
  timeZone: "Europe/Paris",
};

/** A repository of `tali_action` rows, in memory, with conditional updates. */
class FakeActionRepo {
  rows = new Map<string, tali_action>();
  private next = 0;

  create = (value: Partial<tali_action>) => ({ ...value }) as tali_action;

  save = jest.fn(async (value: tali_action) => {
    const row = {
      ...value,
      action_id: value.action_id ?? `action-${++this.next}`,
      created_at: value.created_at ?? new Date(),
    } as tali_action;
    this.rows.set(row.action_id, row);
    return { ...row };
  });

  private matches(row: tali_action, where: Record<string, unknown>): boolean {
    return Object.entries(where).every(([key, wanted]) => {
      const value = (row as unknown as Record<string, unknown>)[key];
      if (wanted && typeof wanted === "object" && "_type" in wanted) {
        const operator = wanted as { _type: string; _value: unknown };
        if (operator._type === "lessThan") {
          return value instanceof Date && value < (operator._value as Date);
        }
        if (operator._type === "in") {
          return (operator._value as unknown[]).includes(value);
        }
      }
      return value === wanted;
    });
  }

  update = jest.fn(
    async (where: Record<string, unknown>, set: Partial<tali_action>) => {
      let affected = 0;
      for (const row of this.rows.values()) {
        if (this.matches(row, where)) {
          Object.assign(row, set);
          affected++;
        }
      }
      return { affected };
    },
  );

  findOne = jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
    const row = [...this.rows.values()].find((r) => this.matches(r, where));
    return row ? { ...row } : null;
  });

  findOneOrFail = jest.fn(
    async (options: { where: Record<string, unknown> }) => {
      const row = await this.findOne(options);
      if (!row) throw new Error("missing");
      return row;
    },
  );

  find = jest.fn(async ({ where }: { where: Record<string, unknown> }) =>
    [...this.rows.values()]
      .filter((row) => this.matches(row, where))
      .map((row) => ({ ...row })),
  );

  exists = jest.fn(async ({ where }: { where: Record<string, unknown> }) =>
    [...this.rows.values()].some((row) => this.matches(row, where)),
  );
}

describe("TaliActionsService", () => {
  let repo: FakeActionRepo;
  let service: TaliActionsService;
  let app: Record<string, unknown>;
  let note: Record<string, unknown>;
  let event: Record<string, unknown>;
  let applications: {
    findOwnedRaw: jest.Mock;
    updateApplication: jest.Mock;
  };
  let notes: {
    findOne: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    remove: jest.Mock;
  };
  let agenda: {
    findOne: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    remove: jest.Mock;
  };
  let clock = 0;
  const tick = () => new Date(Date.UTC(2026, 11, 19, 10, 0, 0, ++clock));

  beforeEach(() => {
    process.env.TALI_WRITE_TOOLS_ENABLED = "true";
    repo = new FakeActionRepo();
    app = {
      application_id: APP,
      user_id: USER,
      company_name: "Qonto",
      job_title: "Backend Engineer",
      custom_name: null,
      status: ApplicationStatus.SENT,
      interview_at: null,
    };
    note = {
      note_id: NOTE,
      title: "Préparation",
      content: "<p>Relire l'offre</p>",
      updated_at: tick(),
    };
    event = {
      event_id: EVENT,
      title: "Entretien Qonto",
      start_at: new Date("2027-01-12T13:00:00.000Z"),
      end_at: new Date("2027-01-12T14:00:00.000Z"),
      all_day: false,
      updated_at: tick(),
    };

    const owned = async (userId: string, id: string) => {
      if (userId !== USER || id !== APP) {
        throw new NotFoundException("Application not found.");
      }
      return { ...app };
    };
    applications = {
      findOwnedRaw: jest.fn(owned),
      updateApplication: jest.fn(
        async (
          userId: string,
          id: string,
          changes: {
            status?: string;
            interviewAt?: string | null;
            customName?: string | null;
          },
        ) => {
          await owned(userId, id);
          if (changes.status !== undefined) app.status = changes.status;
          if (changes.interviewAt !== undefined) {
            app.interview_at = changes.interviewAt
              ? new Date(changes.interviewAt)
              : null;
          }
          if (changes.customName !== undefined) {
            app.custom_name = changes.customName?.trim() || null;
          }
          return { ...app };
        },
      ),
    };

    let notesById: Map<string, Record<string, unknown>>;
    notesById = new Map([[NOTE, note]]);
    const ownedNote = async (userId: string, id: string) => {
      const found = notesById.get(id);
      if (userId !== USER || !found) throw new NotFoundException("Note");
      return { ...found };
    };
    notes = {
      findOne: jest.fn(ownedNote),
      create: jest.fn(async (_userId: string, dto: Record<string, unknown>) => {
        const created = {
          note_id: "note-new",
          title: dto.title,
          content: dto.content,
          application_id: dto.applicationId ?? null,
          updated_at: tick(),
        };
        notesById.set("note-new", created);
        return { ...created };
      }),
      update: jest.fn(
        async (userId: string, id: string, dto: Record<string, unknown>) => {
          await ownedNote(userId, id);
          Object.assign(notesById.get(id)!, dto, { updated_at: tick() });
          return { ...notesById.get(id)! };
        },
      ),
      remove: jest.fn(async (_userId: string, id: string) => {
        notesById.delete(id);
        return true;
      }),
    };

    const eventsById = new Map([[EVENT, event]]);
    const ownedEvent = async (userId: string, id: string) => {
      const found = eventsById.get(id);
      if (userId !== USER || !found) throw new NotFoundException("Event");
      return { ...found };
    };
    agenda = {
      findOne: jest.fn(ownedEvent),
      create: jest.fn(async (_userId: string, dto: Record<string, unknown>) => {
        const created = { event_id: "event-new", ...dto, updated_at: tick() };
        eventsById.set("event-new", created);
        return { ...created };
      }),
      update: jest.fn(
        async (userId: string, id: string, dto: Record<string, unknown>) => {
          await ownedEvent(userId, id);
          Object.assign(eventsById.get(id)!, dto, { updated_at: tick() });
          return { ...eventsById.get(id)! };
        },
      ),
      remove: jest.fn(async (_userId: string, id: string) => {
        eventsById.delete(id);
        return true;
      }),
    };

    service = new TaliActionsService(
      repo as any,
      applications as any,
      notes as any,
      agenda as any,
    );
    jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env.TALI_WRITE_TOOLS_ENABLED;
  });

  const propose = (args: TaliWriteArgs) => service.propose(context, args);

  it("asks for a confirmation on the agenda only", () => {
    expect(
      taliActionNeedsConfirmation(TaliActionType.AGENDA_CREATE_EVENT),
    ).toBe(true);
    expect(taliActionNeedsConfirmation(TaliActionType.AGENDA_MOVE_EVENT)).toBe(
      true,
    );
    expect(taliActionNeedsConfirmation(TaliActionType.APPLICATION_RENAME)).toBe(
      false,
    );
    expect(taliActionNeedsConfirmation(TaliActionType.NOTE_CREATE)).toBe(false);
  });

  describe("an application renamed", () => {
    it("is renamed at once, with its receipt and what undoing needs", async () => {
      const row = await propose({
        type: TaliActionType.APPLICATION_RENAME,
        applicationId: APP,
        name: "Qonto · Backend Go",
      });

      expect(row).toMatchObject({
        user_id: USER,
        conversation_id: CONVERSATION,
        message_id: MESSAGE,
        status: TaliActionStatus.DONE,
        target: { kind: "application", id: APP },
        params: { name: "Qonto · Backend Go" },
        undo: { before: null, after: "Qonto · Backend Go" },
        label_params: {
          from: "Backend Engineer — Qonto",
          to: "Qonto · Backend Go",
        },
      });
      expect(applications.updateApplication).toHaveBeenCalledWith(USER, APP, {
        customName: "Qonto · Backend Go",
      });
      // Undoable for 24 hours from now.
      expect(row.expires_at!.getTime() - Date.now()).toBeGreaterThan(23 * HOUR);
      expect(app.custom_name).toBe("Qonto · Backend Go");
    });

    it("gives back the offer's title when the name is cleared", async () => {
      app.custom_name = "Old";
      const row = await propose({
        type: TaliActionType.APPLICATION_RENAME,
        applicationId: APP,
        name: null,
      });

      expect(row.label_params).toEqual({
        from: "Old",
        to: "Backend Engineer — Qonto",
      });
      expect(app.custom_name).toBeNull();
    });

    it("is put back by Undo", async () => {
      app.custom_name = "Old";
      const row = await propose({
        type: TaliActionType.APPLICATION_RENAME,
        applicationId: APP,
        name: "New",
      });

      const undone = await service.undo(USER, row.action_id);

      expect(undone.status).toBe(TaliActionStatus.UNDONE);
      expect(undone.expiresAt).toBeNull();
      expect(app.custom_name).toBe("Old");
    });

    it("is not put back once the user renamed it again", async () => {
      const row = await propose({
        type: TaliActionType.APPLICATION_RENAME,
        applicationId: APP,
        name: "New",
      });
      app.custom_name = "Mine";

      await expect(service.undo(USER, row.action_id)).rejects.toMatchObject({
        status: 409,
        response: { code: TALI_ERROR.ACTION_STALE },
      });
      expect(app.custom_name).toBe("Mine");
      // Still done, still undoable once the name is back.
      expect(repo.rows.get(row.action_id)).toMatchObject({
        status: TaliActionStatus.DONE,
      });
      expect(repo.rows.get(row.action_id)!.expires_at).not.toBeNull();
    });

    it("throws not found, storing nothing, for someone else's application", async () => {
      await expect(
        service.propose(
          { ...context, userId: OTHER },
          {
            type: TaliActionType.APPLICATION_RENAME,
            applicationId: APP,
            name: "New",
          },
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.rows.size).toBe(0);
    });
  });

  it("changes a status, and puts it back", async () => {
    const row = await propose({
      type: TaliActionType.APPLICATION_SET_STATUS,
      applicationId: APP,
      status: ApplicationStatus.INTERVIEW,
    });

    expect(row.label_params).toEqual({
      name: "Backend Engineer — Qonto",
      from: ApplicationStatus.SENT,
      to: ApplicationStatus.INTERVIEW,
    });
    expect(app.status).toBe(ApplicationStatus.INTERVIEW);

    await service.undo(USER, row.action_id);
    expect(app.status).toBe(ApplicationStatus.SENT);
  });

  it("sets an interview day at noon in the user's zone, and puts the old one back", async () => {
    app.interview_at = new Date("2027-01-05T11:00:00.000Z");
    const row = await propose({
      type: TaliActionType.APPLICATION_SET_INTERVIEW_DAY,
      applicationId: APP,
      day: {
        year: 2027,
        month: 1,
        day: 12,
        hour: 0,
        minute: 0,
        hasTime: false,
      },
    });

    expect(row.params).toEqual({ interviewAt: "2027-01-12T11:00:00.000Z" });
    expect(row.label_params).toEqual({
      name: "Backend Engineer — Qonto",
      day: "2027-01-12",
      fromDay: "2027-01-05",
    });

    await service.undo(USER, row.action_id);
    expect((app.interview_at as Date).toISOString()).toBe(
      "2027-01-05T11:00:00.000Z",
    );
  });

  it("clears an interview day", async () => {
    const row = await propose({
      type: TaliActionType.APPLICATION_SET_INTERVIEW_DAY,
      applicationId: APP,
      day: null,
    });

    expect(row.params).toEqual({ interviewAt: null });
    expect(row.label_params).toEqual({
      name: "Backend Engineer — Qonto",
      day: "",
    });
  });

  describe("a note created", () => {
    it("is created at once, as escaped HTML, on its application", async () => {
      const row = await propose({
        type: TaliActionType.NOTE_CREATE,
        title: "Questions",
        text: "<b>Pourquoi</b> ?",
        applicationId: APP,
      });

      expect(notes.create).toHaveBeenCalledWith(USER, {
        title: "Questions",
        content: "<p>&lt;b&gt;Pourquoi&lt;/b&gt; ?</p>",
        applicationId: APP,
      });
      expect(row).toMatchObject({
        status: TaliActionStatus.DONE,
        target: { kind: "note", id: "note-new" },
        label_params: { title: "Questions", name: "Backend Engineer — Qonto" },
      });
    });

    it("stays done when what undoing needs cannot be stored, and Undo is refused", async () => {
      const update = repo.update.getMockImplementation()!;
      repo.update
        // The claim, then the undo data.
        .mockImplementationOnce(update)
        .mockRejectedValueOnce(new Error("db down"));

      const row = await propose({
        type: TaliActionType.NOTE_CREATE,
        title: "Questions",
        text: "Texte",
      });

      expect(row).toMatchObject({ status: TaliActionStatus.DONE, undo: null });
      expect(notes.create).toHaveBeenCalledTimes(1);
      await expect(service.undo(USER, row.action_id)).rejects.toMatchObject({
        response: { code: TALI_ERROR.ACTION_CONFLICT },
      });
      expect(notes.remove).not.toHaveBeenCalled();
    });

    it("stays done when the note cannot be read back, and Undo finds it stale", async () => {
      notes.findOne.mockRejectedValueOnce(new Error("db down"));

      const row = await propose({
        type: TaliActionType.NOTE_CREATE,
        title: "Questions",
        text: "Texte",
      });

      expect(row).toMatchObject({
        status: TaliActionStatus.DONE,
        undo: { updatedAt: null },
      });
      await expect(service.undo(USER, row.action_id)).rejects.toMatchObject({
        response: { code: TALI_ERROR.ACTION_STALE },
      });
      expect(notes.remove).not.toHaveBeenCalled();
    });

    it("is deleted by Undo while untouched", async () => {
      const row = await propose({
        type: TaliActionType.NOTE_CREATE,
        title: "Questions",
        text: "Texte",
      });
      expect(notes.create).toHaveBeenCalledWith(USER, {
        title: "Questions",
        content: "<p>Texte</p>",
      });

      await service.undo(USER, row.action_id);

      expect(notes.remove).toHaveBeenCalledWith(USER, "note-new");
    });

    it("is kept once the user edited it", async () => {
      const row = await propose({
        type: TaliActionType.NOTE_CREATE,
        title: "Questions",
        text: "Texte",
      });
      await notes.update(USER, "note-new", { content: "<p>Mine</p>" });

      await expect(service.undo(USER, row.action_id)).rejects.toMatchObject({
        response: { code: TALI_ERROR.ACTION_STALE },
      });
      expect(notes.remove).not.toHaveBeenCalled();
    });

    it("cannot be undone once deleted", async () => {
      const row = await propose({
        type: TaliActionType.NOTE_CREATE,
        title: "Questions",
        text: "Texte",
      });
      await notes.remove(USER, "note-new");

      await expect(service.undo(USER, row.action_id)).rejects.toMatchObject({
        response: { code: TALI_ERROR.ACTION_STALE },
      });
    });
  });

  it("appends to a note, and Undo gives back its old content", async () => {
    const row = await propose({
      type: TaliActionType.NOTE_APPEND,
      noteId: NOTE,
      text: "Pourquoi Go ?",
    });

    expect(row).toMatchObject({
      status: TaliActionStatus.DONE,
      target: { kind: "note", id: NOTE },
      label_params: { title: "Préparation" },
    });
    expect(notes.update).toHaveBeenCalledWith(USER, NOTE, {
      content: "<p>Relire l'offre</p><p>Pourquoi Go ?</p>",
    });

    await service.undo(USER, row.action_id);

    expect(notes.update).toHaveBeenLastCalledWith(USER, NOTE, {
      content: "<p>Relire l'offre</p>",
    });
  });

  it("refuses to append past the size a note may have, storing nothing", async () => {
    note.content = `<p>${"a".repeat(NOTE_CONTENT_MAX_LENGTH - 10)}</p>`;

    await expect(
      propose({ type: TaliActionType.NOTE_APPEND, noteId: NOTE, text: "More" }),
    ).rejects.toBeInstanceOf(TaliNoteTooLongError);
    expect(repo.rows.size).toBe(0);
    expect(notes.update).not.toHaveBeenCalled();
  });

  it("fails an append that the note outgrew between the read and the write", async () => {
    const findOne = notes.findOne.getMockImplementation()!;
    // Checked when proposed, then the note grew before it was written.
    notes.findOne
      .mockImplementationOnce(findOne)
      .mockImplementationOnce(async (...args: [string, string]) => ({
        ...(await findOne(...args)),
        content: "a".repeat(NOTE_CONTENT_MAX_LENGTH),
      }));

    const row = await propose({
      type: TaliActionType.NOTE_APPEND,
      noteId: NOTE,
      text: "More",
    });

    expect(row.status).toBe(TaliActionStatus.FAILED);
    expect(notes.update).not.toHaveBeenCalled();
  });

  describe("an agenda event proposed", () => {
    const proposal: TaliWriteArgs = {
      type: TaliActionType.AGENDA_CREATE_EVENT,
      title: "Entretien Qonto",
      start: {
        year: 2027,
        month: 1,
        day: 12,
        hour: 14,
        minute: 0,
        hasTime: true,
      },
      durationMinutes: 45,
      location: "Paris",
    };

    it("waits for the user's Confirm, without touching the agenda", async () => {
      const row = await propose(proposal);

      expect(row).toMatchObject({
        status: TaliActionStatus.PENDING,
        target: null,
        params: {
          title: "Entretien Qonto",
          startAt: "2027-01-12T13:00:00.000Z",
          endAt: "2027-01-12T13:45:00.000Z",
          allDay: false,
          location: "Paris",
          timeZone: "Europe/Paris",
        },
        label_params: {
          title: "Entretien Qonto",
          start: "2027-01-12T13:00:00.000Z",
          end: "2027-01-12T13:45:00.000Z",
          allDay: false,
        },
      });
      expect(agenda.create).not.toHaveBeenCalled();
    });

    it("is added on Confirm, then removed by Undo", async () => {
      const row = await propose(proposal);

      const done = await service.confirm(USER, row.action_id);

      expect(done).toMatchObject({
        status: TaliActionStatus.DONE,
        target: { kind: "agenda_event", id: "event-new" },
      });
      expect(agenda.create).toHaveBeenCalledWith(USER, {
        title: "Entretien Qonto",
        start_at: "2027-01-12T13:00:00.000Z",
        end_at: "2027-01-12T13:45:00.000Z",
        all_day: false,
        location: "Paris",
        timezone: "Europe/Paris",
      });

      await service.undo(USER, row.action_id);
      expect(agenda.remove).toHaveBeenCalledWith(USER, "event-new");
    });

    it("takes a whole day with no end, and an hour by default", async () => {
      const day = await propose({
        type: TaliActionType.AGENDA_CREATE_EVENT,
        title: "Salon",
        start: {
          year: 2027,
          month: 1,
          day: 12,
          hour: 0,
          minute: 0,
          hasTime: false,
        },
      });
      expect(day.params).toMatchObject({ allDay: true, endAt: null });

      const hour = await propose({
        type: TaliActionType.AGENDA_CREATE_EVENT,
        title: "Call",
        start: {
          year: 2027,
          month: 1,
          day: 12,
          hour: 9,
          minute: 0,
          hasTime: true,
        },
      });
      expect(hour.params).toMatchObject({
        startAt: "2027-01-12T08:00:00.000Z",
        endAt: "2027-01-12T09:00:00.000Z",
      });
    });

    it("is not added on Cancel, and cannot be confirmed after", async () => {
      const row = await propose(proposal);

      const cancelled = await service.cancel(USER, row.action_id);

      expect(cancelled.status).toBe(TaliActionStatus.CANCELLED);
      await expect(service.confirm(USER, row.action_id)).rejects.toMatchObject({
        status: 409,
        response: { code: TALI_ERROR.ACTION_CONFLICT },
      });
      expect(agenda.create).not.toHaveBeenCalled();
    });

    it("is confirmed once only", async () => {
      const row = await propose(proposal);
      await service.confirm(USER, row.action_id);

      await expect(service.confirm(USER, row.action_id)).rejects.toMatchObject({
        response: { code: TALI_ERROR.ACTION_CONFLICT },
      });
      expect(agenda.create).toHaveBeenCalledTimes(1);
    });

    it("expires after 24 hours", async () => {
      const row = await propose(proposal);
      repo.rows.get(row.action_id)!.expires_at = new Date(Date.now() - 1);

      expect(service.toDto(repo.rows.get(row.action_id)!).status).toBe(
        TaliActionStatus.EXPIRED,
      );
      await expect(service.confirm(USER, row.action_id)).rejects.toMatchObject({
        status: 410,
        response: { code: TALI_ERROR.ACTION_EXPIRED },
      });
      expect(repo.rows.get(row.action_id)!.status).toBe(
        TaliActionStatus.EXPIRED,
      );
      await expect(service.cancel(USER, row.action_id)).rejects.toMatchObject({
        response: { code: TALI_ERROR.ACTION_CONFLICT },
      });
    });

    it("ends failed when the agenda refuses it", async () => {
      agenda.create.mockRejectedValueOnce(new Error("db down"));
      const row = await propose(proposal);

      const failed = await service.confirm(USER, row.action_id);

      expect(failed).toMatchObject({
        status: TaliActionStatus.FAILED,
        expiresAt: null,
      });
      expect(Logger.prototype.warn).toHaveBeenCalledWith(
        "Tali action agenda.create_event failed: Error",
      );
    });
  });

  describe("an agenda event moved", () => {
    it("keeps its length, waits for Confirm, and Undo moves it back", async () => {
      const row = await propose({
        type: TaliActionType.AGENDA_MOVE_EVENT,
        eventId: EVENT,
        start: {
          year: 2027,
          month: 1,
          day: 13,
          hour: 9,
          minute: 30,
          hasTime: true,
        },
      });

      expect(row).toMatchObject({
        status: TaliActionStatus.PENDING,
        target: { kind: "agenda_event", id: EVENT },
        params: {
          startAt: "2027-01-13T08:30:00.000Z",
          endAt: "2027-01-13T09:30:00.000Z",
          allDay: false,
        },
        label_params: {
          title: "Entretien Qonto",
          fromStart: "2027-01-12T13:00:00.000Z",
        },
      });

      await service.confirm(USER, row.action_id);
      expect(agenda.update).toHaveBeenCalledWith(USER, EVENT, {
        start_at: "2027-01-13T08:30:00.000Z",
        end_at: "2027-01-13T09:30:00.000Z",
        all_day: false,
      });

      await service.undo(USER, row.action_id);
      expect(agenda.update).toHaveBeenLastCalledWith(USER, EVENT, {
        start_at: "2027-01-12T13:00:00.000Z",
        end_at: "2027-01-12T14:00:00.000Z",
        all_day: false,
      });
    });

    it("fails on Confirm, writing nothing, once the user changed the event", async () => {
      const row = await propose({
        type: TaliActionType.AGENDA_MOVE_EVENT,
        eventId: EVENT,
        start: {
          year: 2027,
          month: 1,
          day: 13,
          hour: 9,
          minute: 30,
          hasTime: true,
        },
      });
      // Moved by the user before Confirm.
      event.updated_at = tick();

      await expect(service.confirm(USER, row.action_id)).resolves.toMatchObject(
        { status: TaliActionStatus.FAILED },
      );
      expect(agenda.update).not.toHaveBeenCalled();
    });

    it("writes no end for an event that had none, or a whole day", async () => {
      event.end_at = null;
      const timed = await propose({
        type: TaliActionType.AGENDA_MOVE_EVENT,
        eventId: EVENT,
        start: {
          year: 2027,
          month: 1,
          day: 13,
          hour: 9,
          minute: 0,
          hasTime: true,
        },
      });
      expect(timed.params).toMatchObject({ endAt: null });

      const sized = await propose({
        type: TaliActionType.AGENDA_MOVE_EVENT,
        eventId: EVENT,
        start: {
          year: 2027,
          month: 1,
          day: 13,
          hour: 9,
          minute: 0,
          hasTime: true,
        },
        durationMinutes: 30,
      });
      expect(sized.params).toMatchObject({ endAt: "2027-01-13T08:30:00.000Z" });
    });

    it("is not moved back once the user moved it again", async () => {
      const row = await propose({
        type: TaliActionType.AGENDA_MOVE_EVENT,
        eventId: EVENT,
        start: {
          year: 2027,
          month: 1,
          day: 13,
          hour: 9,
          minute: 30,
          hasTime: true,
        },
      });
      await service.confirm(USER, row.action_id);
      await agenda.update(USER, EVENT, { title: "Mine" });

      await expect(service.undo(USER, row.action_id)).rejects.toMatchObject({
        response: { code: TALI_ERROR.ACTION_STALE },
      });
    });
  });

  describe("undo", () => {
    const rename = () =>
      propose({
        type: TaliActionType.APPLICATION_RENAME,
        applicationId: APP,
        name: "New",
      });

    it("is refused after 24 hours", async () => {
      const row = await rename();
      repo.rows.get(row.action_id)!.expires_at = new Date(Date.now() - 1);

      await expect(service.undo(USER, row.action_id)).rejects.toMatchObject({
        status: 410,
        response: { code: TALI_ERROR.ACTION_EXPIRED },
      });
    });

    it("is refused twice, and for an action not done", async () => {
      const row = await rename();
      await service.undo(USER, row.action_id);

      await expect(service.undo(USER, row.action_id)).rejects.toMatchObject({
        response: { code: TALI_ERROR.ACTION_CONFLICT },
      });
    });

    it("answers tali.unavailable for another failure, leaving the action done", async () => {
      const row = await rename();
      applications.updateApplication.mockRejectedValueOnce(new Error("down"));

      await expect(service.undo(USER, row.action_id)).rejects.toMatchObject({
        status: 503,
        response: { code: TALI_ERROR.UNAVAILABLE },
      });
      expect(repo.rows.get(row.action_id)!.status).toBe(TaliActionStatus.DONE);
    });

    it("does not take a failed read for a change by the user", async () => {
      const row = await rename();
      applications.findOwnedRaw.mockRejectedValueOnce(new Error("db down"));

      await expect(service.undo(USER, row.action_id)).rejects.toMatchObject({
        response: { code: TALI_ERROR.UNAVAILABLE },
      });
      expect(repo.rows.get(row.action_id)!.status).toBe(TaliActionStatus.DONE);
    });

    it("is refused when another request claimed it first", async () => {
      const row = await rename();
      // The status moves between the read and the conditional update.
      repo.update.mockResolvedValueOnce({ affected: 0 });

      await expect(service.undo(USER, row.action_id)).rejects.toMatchObject({
        response: { code: TALI_ERROR.ACTION_CONFLICT },
      });
    });
  });

  it("answers 404 for someone else's action", async () => {
    const row = await propose({
      type: TaliActionType.APPLICATION_RENAME,
      applicationId: APP,
      name: "New",
    });

    for (const call of [
      () => service.confirm(OTHER, row.action_id),
      () => service.cancel(OTHER, row.action_id),
      () => service.undo(OTHER, row.action_id),
    ]) {
      await expect(call()).rejects.toMatchObject({
        status: 404,
        response: { code: TALI_ERROR.ACTION_NOT_FOUND },
      });
    }
  });

  it("refuses a Cancel another request claimed first", async () => {
    const row = await propose({
      type: TaliActionType.AGENDA_CREATE_EVENT,
      title: "Call",
      start: {
        year: 2027,
        month: 1,
        day: 12,
        hour: 9,
        minute: 0,
        hasTime: true,
      },
    });
    repo.update.mockResolvedValueOnce({ affected: 0 });

    await expect(service.cancel(USER, row.action_id)).rejects.toMatchObject({
      response: { code: TALI_ERROR.ACTION_CONFLICT },
    });
  });

  it("lists a conversation's receipts by reply, and tells the model where they stand", async () => {
    const renamed = await propose({
      type: TaliActionType.APPLICATION_RENAME,
      applicationId: APP,
      name: "New",
    });
    await propose({
      type: TaliActionType.AGENDA_CREATE_EVENT,
      title: "Call",
      start: {
        year: 2027,
        month: 1,
        day: 12,
        hour: 9,
        minute: 0,
        hasTime: true,
      },
    });
    await service.undo(USER, renamed.action_id);

    const byMessage = await service.byMessage(CONVERSATION);
    expect(byMessage.get(MESSAGE)!.map((a) => [a.type, a.status])).toEqual([
      [TaliActionType.APPLICATION_RENAME, TaliActionStatus.UNDONE],
      [TaliActionType.AGENDA_CREATE_EVENT, TaliActionStatus.PENDING],
    ]);

    const notes = await service.historyNotes(CONVERSATION);
    expect(notes.get(MESSAGE)).toBe(
      "Status now of the changes you proposed in reply to the user's message above, as the user left them:\n" +
        "1. application.rename: done, then undone by the user\n" +
        "2. agenda.create_event: still waiting for the user's confirmation",
    );
  });

  it("tells whether replies made a change still in effect", async () => {
    await expect(service.hasDone([])).resolves.toBe(false);
    await expect(service.hasDone([MESSAGE])).resolves.toBe(false);

    await propose({
      type: TaliActionType.APPLICATION_RENAME,
      applicationId: APP,
      name: "New",
    });

    await expect(service.hasDone([MESSAGE])).resolves.toBe(true);
  });

  it("keeps a reversible change for Confirm when the reply read an offer or a file", async () => {
    const row = await service.propose(
      { ...context, confirm: true },
      {
        type: TaliActionType.APPLICATION_RENAME,
        applicationId: APP,
        name: "New",
      },
    );

    expect(row.status).toBe(TaliActionStatus.PENDING);
    expect(applications.updateApplication).not.toHaveBeenCalled();

    await expect(service.confirm(USER, row.action_id)).resolves.toMatchObject({
      status: TaliActionStatus.DONE,
    });
    expect(app.custom_name).toBe("New");
  });

  it("refuses Confirm while the write tools are off, and still lets Cancel", async () => {
    const row = await propose({
      type: TaliActionType.AGENDA_CREATE_EVENT,
      title: "Call",
      start: {
        year: 2027,
        month: 1,
        day: 12,
        hour: 9,
        minute: 0,
        hasTime: true,
      },
    });
    delete process.env.TALI_WRITE_TOOLS_ENABLED;

    await expect(service.confirm(USER, row.action_id)).rejects.toMatchObject({
      status: 503,
      response: { code: TALI_ERROR.UNAVAILABLE },
    });
    expect(agenda.create).not.toHaveBeenCalled();
    await expect(service.cancel(USER, row.action_id)).resolves.toMatchObject({
      status: TaliActionStatus.CANCELLED,
    });
  });

  it("cancels the pending actions of replies about to be deleted, so a late Confirm is refused", async () => {
    await service.cancelPending([]);
    const row = await propose({
      type: TaliActionType.AGENDA_CREATE_EVENT,
      title: "Call",
      start: {
        year: 2027,
        month: 1,
        day: 12,
        hour: 9,
        minute: 0,
        hasTime: true,
      },
    });

    await service.cancelPending([MESSAGE]);

    expect(repo.rows.get(row.action_id)).toMatchObject({
      status: TaliActionStatus.CANCELLED,
      expires_at: null,
    });
    await expect(service.confirm(USER, row.action_id)).rejects.toMatchObject({
      response: { code: TALI_ERROR.ACTION_CONFLICT },
    });
    expect(agenda.create).not.toHaveBeenCalled();
  });

  it("expires the pending actions past their 24 hours", async () => {
    const row = await propose({
      type: TaliActionType.AGENDA_CREATE_EVENT,
      title: "Call",
      start: {
        year: 2027,
        month: 1,
        day: 12,
        hour: 9,
        minute: 0,
        hasTime: true,
      },
    });
    await expect(service.expirePending()).resolves.toBe(0);

    repo.rows.get(row.action_id)!.expires_at = new Date(Date.now() - 1);

    await expect(service.expirePending()).resolves.toBe(1);
    expect(repo.rows.get(row.action_id)).toMatchObject({
      status: TaliActionStatus.EXPIRED,
      expires_at: null,
    });
  });
});
