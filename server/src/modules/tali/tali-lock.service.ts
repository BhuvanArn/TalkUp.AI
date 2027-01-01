import { Inject, Injectable, Logger } from "@nestjs/common";
import type Redis from "ioredis";

import { REDIS_CLIENT } from "@common/redis/redis.constants";

import { TALI_LOCK_TTL_SEC } from "./tali.config";
import { taliUnavailable } from "./tali.errors";

export const taliLockKey = (conversationId: string): string =>
  `tali:lock:${conversationId}`;

/** Deletes the lock only when it still holds the caller's value. */
const RELEASE_LUA = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
`;

/**
 * One reply at a time per conversation, across instances. The lock expires by
 * itself, so a dead server never blocks a conversation for long.
 */
@Injectable()
export class TaliLockService {
  private readonly logger = new Logger(TaliLockService.name);

  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  /**
   * False when a stream already holds the conversation. Throws 503 when Redis
   * cannot answer: without the lock, the model must not be called.
   */
  async acquire(conversationId: string, owner: string): Promise<boolean> {
    try {
      const result = await this.redis.set(
        taliLockKey(conversationId),
        owner,
        "EX",
        TALI_LOCK_TTL_SEC,
        "NX",
      );
      return result === "OK";
    } catch (error) {
      this.logger.error(`Tali lock unavailable: ${(error as Error).message}`);
      throw taliUnavailable("The assistant is unavailable right now.");
    }
  }

  /** Never throws: the lock expires by itself if this fails. */
  async release(conversationId: string, owner: string): Promise<void> {
    try {
      await this.redis.eval(RELEASE_LUA, 1, taliLockKey(conversationId), owner);
    } catch (error) {
      this.logger.warn(
        `Could not release a Tali lock: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Whether a reply is streaming in the conversation. Answers false when Redis
   * cannot tell: deleting one's data must not depend on Redis being up.
   */
  async isLocked(conversationId: string): Promise<boolean> {
    try {
      return (await this.redis.exists(taliLockKey(conversationId))) === 1;
    } catch (error) {
      this.logger.warn(
        `Could not read a Tali lock: ${(error as Error).message}`,
      );
      return false;
    }
  }
}
