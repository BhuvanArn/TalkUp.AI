import {
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";

import { createShareToken, isShareToken } from "@common/utils/shareToken";

import { note } from "@entities/note.entity";
import { note_share } from "@entities/noteShare.entity";

import { NoteShareService } from "./note-share.service";

const TOKEN = createShareToken();

describe("NoteShareService", () => {
  /** The table, one row per note: the insert ignores a second one. */
  let rows: Map<string, string>;
  let shares: {
    findOne: jest.Mock;
    delete: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let notes: { existsBy: jest.Mock };
  let service: NoteShareService;

  beforeEach(async () => {
    rows = new Map();
    let values: { note_id: string; token: string };
    let ignoresDuplicates = false;
    const builder = {
      insert: () => builder,
      values: (row: typeof values) => {
        values = row;
        return builder;
      },
      orIgnore: () => {
        ignoresDuplicates = true;
        return builder;
      },
      execute: jest.fn(async () => {
        if (!rows.has(values.note_id)) rows.set(values.note_id, values.token);
        else if (!ignoresDuplicates) throw new Error("duplicate key");
      }),
    };
    shares = {
      findOne: jest.fn(async ({ where }) =>
        rows.has(where.note_id) ? { token: rows.get(where.note_id) } : null,
      ),
      delete: jest.fn(async ({ note_id }) => rows.delete(note_id)),
      createQueryBuilder: jest.fn(() => builder),
    };
    notes = {
      existsBy: jest.fn(
        async ({ note_id, user_id }) => note_id === "n1" && user_id === "owner",
      ),
    };
    const module = await Test.createTestingModule({
      providers: [
        NoteShareService,
        { provide: getRepositoryToken(note_share), useValue: shares },
        { provide: getRepositoryToken(note), useValue: notes },
      ],
    }).compile();
    service = module.get(NoteShareService);
  });

  it("has no link until one is created", async () => {
    expect(await service.get("owner", "n1")).toBeNull();

    const share = await service.create("owner", "n1");

    expect(isShareToken(share.token)).toBe(true);
    expect(await service.get("owner", "n1")).toEqual(share);
  });

  it("gives the same link to a second request", async () => {
    const [first, second] = await Promise.all([
      service.create("owner", "n1"),
      service.create("owner", "n1"),
    ]);

    expect(second).toEqual(first);
  });

  it("gives another link after the first one was stopped", async () => {
    const first = await service.create("owner", "n1");
    await service.remove("owner", "n1");
    expect(await service.get("owner", "n1")).toBeNull();

    expect(await service.create("owner", "n1")).not.toEqual(first);
  });

  it.each(["get", "create", "remove"] as const)(
    "refuses to %s the link of somebody else's note",
    async (action) => {
      rows.set("n1", TOKEN);

      await expect(service[action]("intruder", "n1")).rejects.toThrow(
        NotFoundException,
      );
      expect(rows.get("n1")).toBe(TOKEN);
    },
  );

  describe("read", () => {
    it("gives the title, the content and the date, nothing about the author", async () => {
      const updated_at = new Date("2026-12-23T10:00:00Z");
      shares.findOne.mockResolvedValueOnce({
        token: TOKEN,
        note: {
          note_id: "n1",
          user_id: "owner",
          application_id: "a1",
          title: "Questions",
          content: null,
          updated_at,
        },
      });

      expect(await service.read(TOKEN)).toEqual({
        title: "Questions",
        content: "",
        updated_at,
      });
      // The note comes with the link only when asked for.
      expect(shares.findOne).toHaveBeenCalledWith({
        where: { token: TOKEN },
        relations: { note: true },
      });
    });

    it("answers 404 for a link that does not exist", async () => {
      shares.findOne.mockResolvedValueOnce(null);

      await expect(service.read(TOKEN)).rejects.toThrow(NotFoundException);
    });

    it("does not ask the database for an address that is no token", async () => {
      await expect(service.read("../notes")).rejects.toThrow(NotFoundException);
      expect(shares.findOne).not.toHaveBeenCalled();
    });

    it("keeps the token of a failed query out of the answer and the log", async () => {
      const logged = jest.spyOn(Logger.prototype, "error").mockReturnValue();
      shares.findOne.mockRejectedValueOnce(
        Object.assign(new Error("connection lost"), { parameters: [TOKEN] }),
      );

      await expect(service.read(TOKEN)).rejects.toThrow(
        InternalServerErrorException,
      );
      expect(JSON.stringify(logged.mock.calls)).not.toContain(TOKEN);
      logged.mockRestore();
    });
  });
});
