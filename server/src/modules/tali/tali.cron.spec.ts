import { Logger } from "@nestjs/common";
import { DataSource, FindOperator, UpdateQueryBuilder } from "typeorm";

import { tali_conversation } from "@entities/taliConversation.entity";
import { tali_message, TaliMessageStatus } from "@entities/taliMessage.entity";

import { TaliRetentionCron } from "./tali.cron";

const DAY_MS = 24 * 60 * 60 * 1000;
const rows = (count: number, offset = 0) =>
  Array.from({ length: count }, (_, i) => ({
    conversation_id: `c${offset + i}`,
  }));

describe("TaliRetentionCron", () => {
  const origEnabled = process.env.TALI_CRON_ENABLED;
  let cron: TaliRetentionCron;
  let conversationRepo: { find: jest.Mock; delete: jest.Mock };
  let messageRepo: { update: jest.Mock };

  beforeEach(() => {
    process.env.TALI_CRON_ENABLED = "true";
    conversationRepo = {
      find: jest.fn().mockResolvedValue([]),
      delete: jest.fn().mockResolvedValue({ affected: 0 }),
    };
    messageRepo = { update: jest.fn().mockResolvedValue({ affected: 0 }) };
    cron = new TaliRetentionCron(conversationRepo as any, messageRepo as any);
    jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    if (origEnabled === undefined) delete process.env.TALI_CRON_ENABLED;
    else process.env.TALI_CRON_ENABLED = origEnabled;
    jest.restoreAllMocks();
  });

  it("does nothing when the cron is disabled", async () => {
    process.env.TALI_CRON_ENABLED = "false";

    await cron.purge();

    expect(conversationRepo.find).not.toHaveBeenCalled();
    expect(messageRepo.update).not.toHaveBeenCalled();
  });

  it("deletes conversations idle for over 30 days", async () => {
    conversationRepo.find.mockResolvedValueOnce(rows(2));
    conversationRepo.delete.mockResolvedValueOnce({ affected: 2 });
    const before = Date.now();

    await cron.purge();

    const { where, take } = conversationRepo.find.mock.calls[0][0];
    const cutoff: Date = where.last_activity_at.value;
    expect(take).toBe(500);
    // The cutoff is taken after `before`, so the gap is 30 days at most.
    expect(before - cutoff.getTime()).toBeLessThanOrEqual(30 * DAY_MS);
    expect(before - cutoff.getTime()).toBeGreaterThan(30 * DAY_MS - 5000);

    const deleteWhere = conversationRepo.delete.mock.calls[0][0];
    expect(deleteWhere.conversation_id.value).toEqual(["c0", "c1"]);
    // Re-checked at delete time: a revived conversation is kept.
    expect(deleteWhere.last_activity_at.value).toEqual(cutoff);
    expect(Logger.prototype.log).toHaveBeenCalledWith(
      expect.stringContaining("deleted 2 conversations"),
    );
  });

  it("keeps going by batches of 500 until one comes back short", async () => {
    conversationRepo.find
      .mockResolvedValueOnce(rows(500))
      .mockResolvedValueOnce(rows(500, 500))
      .mockResolvedValueOnce(rows(3, 1000));
    conversationRepo.delete
      .mockResolvedValueOnce({ affected: 500 })
      .mockResolvedValueOnce({ affected: 500 })
      .mockResolvedValueOnce({ affected: undefined });

    await expect(cron.purgeExpiredConversations()).resolves.toBe(1000);

    expect(conversationRepo.find).toHaveBeenCalledTimes(3);
    expect(conversationRepo.delete).toHaveBeenCalledTimes(3);
  });

  it("stops when a full batch is followed by an empty one", async () => {
    conversationRepo.find
      .mockResolvedValueOnce(rows(500))
      .mockResolvedValueOnce([]);
    conversationRepo.delete.mockResolvedValueOnce({ affected: 500 });

    await expect(cron.purgeExpiredConversations()).resolves.toBe(500);
    expect(conversationRepo.delete).toHaveBeenCalledTimes(1);
  });

  it("fails replies left streaming for over 2 minutes", async () => {
    messageRepo.update.mockResolvedValueOnce({ affected: 4 });

    await cron.purge();

    const [where, patch] = messageRepo.update.mock.calls[0];
    expect(where.status).toBe(TaliMessageStatus.STREAMING);
    // The cutoff is left to the database: no date comes from Node's clock.
    const cutoff: FindOperator<Date> = where.created_at;
    expect(cutoff.type).toBe("raw");
    expect(cutoff.getSql?.('"created_at"')).toBe(
      '"created_at" < now() - make_interval(secs => :orphanSecs)',
    );
    expect(cutoff.objectLiteralParameters).toEqual({ orphanSecs: 120 });
    expect(patch).toEqual({ status: TaliMessageStatus.ERROR });
    expect(Logger.prototype.log).toHaveBeenCalledWith(
      expect.stringContaining("failed 4 orphaned replies"),
    );
  });

  describe("against the real entities", () => {
    let dataSource: DataSource;

    beforeAll(async () => {
      // Metadata only: nothing connects to a database.
      dataSource = new DataSource({
        type: "postgres",
        entities: [`${__dirname}/../../entities/*.entity.{ts,js}`],
      });
      await (
        dataSource as unknown as { buildMetadatas(): Promise<void> }
      ).buildMetadatas();
    });

    it("sends the orphan cutoff as SQL, with the duration as a parameter", async () => {
      let sent: [string, unknown[]] | undefined;
      jest
        .spyOn(UpdateQueryBuilder.prototype, "execute")
        .mockImplementation(function (this: UpdateQueryBuilder<tali_message>) {
          sent = this.getQueryAndParameters();
          return Promise.resolve({ affected: 3, raw: [], generatedMaps: [] });
        });
      const realCron = new TaliRetentionCron(
        dataSource.getRepository(tali_conversation),
        dataSource.getRepository(tali_message),
      );

      await expect(realCron.failOrphanedStreams()).resolves.toBe(3);

      expect(sent).toEqual([
        'UPDATE "tali_message" SET "status" = $1 WHERE ("status" = $2 AND "created_at" < now() - make_interval(secs => $3))',
        ["error", "streaming", 120],
      ]);
    });

    it("has a partial index on created_at for the streaming rows", () => {
      const index = dataSource
        .getMetadata(tali_message)
        .indices.find((candidate) => candidate.where);

      expect(index?.columns.map((column) => column.propertyName)).toEqual([
        "created_at",
      ]);
      expect(index?.where).toBe(`"status" = 'streaming'`);
    });
  });

  it("counts 0 when the driver omits the affected count", async () => {
    messageRepo.update.mockResolvedValueOnce({});

    await expect(cron.failOrphanedStreams()).resolves.toBe(0);
  });

  it("logs a failure instead of throwing", async () => {
    conversationRepo.find.mockRejectedValueOnce(new Error("db"));

    await expect(cron.purge()).resolves.toBeUndefined();
    expect(Logger.prototype.error).toHaveBeenCalled();
  });

  describe("at startup", () => {
    it("fails orphaned replies even when the cron is disabled", async () => {
      process.env.TALI_CRON_ENABLED = "false";

      await cron.onModuleInit();

      expect(messageRepo.update).toHaveBeenCalledTimes(1);
      expect(conversationRepo.find).not.toHaveBeenCalled();
    });

    it("never blocks the boot, e.g. when the tables do not exist yet", async () => {
      messageRepo.update.mockRejectedValueOnce(
        new Error('relation "tali_message" does not exist'),
      );

      await expect(cron.onModuleInit()).resolves.toBeUndefined();
      expect(Logger.prototype.warn).toHaveBeenCalled();
    });
  });
});
