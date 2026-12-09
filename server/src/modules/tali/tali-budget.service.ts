import { HttpStatus, Inject, Injectable, Logger } from "@nestjs/common";
import type Redis from "ioredis";

import { REDIS_CLIENT } from "@common/redis/redis.constants";

import { loadTaliDailyTokenBudget, TALI_BUDGET_TTL_SEC } from "./tali.config";
import { TALI_ERROR, TaliException, taliUnavailable } from "./tali.errors";

/** Counter of the UTC day: `tali:tokens:<userId>:<YYYY-MM-DD>`. */
export const taliBudgetKey = (userId: string, now: Date = new Date()): string =>
  `tali:tokens:${userId}:${now.toISOString().slice(0, 10)}`;

/**
 * Daily token budget per user. Checked before the model is called, incremented
 * after: two streams in parallel can overshoot it slightly, which is accepted.
 */
@Injectable()
export class TaliBudgetService {
  private readonly logger = new Logger(TaliBudgetService.name);

  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  /** 429 when the day's budget is spent; 503 when Redis cannot answer. */
  async assertAvailable(userId: string): Promise<void> {
    let used: number;
    try {
      used = Number(await this.redis.get(taliBudgetKey(userId))) || 0;
    } catch (error) {
      this.logger.error(`Tali budget unavailable: ${(error as Error).message}`);
      throw taliUnavailable("The assistant is unavailable right now.");
    }

    if (used >= loadTaliDailyTokenBudget()) {
      throw new TaliException(
        HttpStatus.TOO_MANY_REQUESTS,
        TALI_ERROR.QUOTA_EXCEEDED,
        "Daily token budget exceeded.",
      );
    }
  }

  /** Never throws: a lost increment only makes the budget a little generous. */
  async add(userId: string, tokens: number): Promise<void> {
    if (!(tokens > 0)) return;
    const key = taliBudgetKey(userId);
    try {
      // One round trip, so the counter never stays without an expiry.
      await this.redis
        .multi()
        .incrby(key, Math.ceil(tokens))
        .expire(key, TALI_BUDGET_TTL_SEC)
        .exec();
    } catch (error) {
      this.logger.warn(
        `Could not count Tali tokens: ${(error as Error).message}`,
      );
    }
  }
}
