import { Inject, Injectable, Logger } from "@nestjs/common";
import Redis from "ioredis";

import { REDIS_CLIENT } from "@common/redis/redis.constants";

import { loadSimulationConfig } from "./simulation.config";
import { SimRedisKeys } from "./simulation.redis-keys";

export type CapacitySnapshot = {
  active: number;
  max: number;
  queueLength: number;
  accepting: boolean;
};

export type AcquireSlotResult =
  | { acquired: true }
  | { acquired: false; reason: "capacity" | "queue_moved" };

// The queue is read in the same script as the slot, so that nothing can happen
// in between (#364). From the queue, the interview leaves it only when it takes
// a slot. Directly, it takes one only when nobody waits: whoever arrives as a
// slot is freed does not overtake the queue.
const ACQUIRE_SLOT_LUA = `
local fromQueue = ARGV[6] == '1'
local head = redis.call('LINDEX', KEYS[5], 0)
if fromQueue and head ~= ARGV[4] then
  return -1
end
if head and not fromQueue then
  return 0
end
local max = tonumber(ARGV[1])
local count = tonumber(redis.call('GET', KEYS[1]) or '0')
if count >= max then
  return 0
end
if fromQueue then
  redis.call('LPOP', KEYS[5])
end
redis.call('INCR', KEYS[1])
redis.call('HSET', KEYS[2], 'userId', ARGV[2], 'startedAt', ARGV[3], 'lastHeartbeat', ARGV[3])
redis.call('SADD', KEYS[3], ARGV[4])
redis.call('SET', KEYS[4], ARGV[4], 'EX', tonumber(ARGV[5]))
return 1
`;

// Idempotent: the counter only drops when the id actually leaves the active
// set, so a second release (cron + late cancel/finalize) cannot free a slot
// that another simulation holds. Same for the user key: it goes only while it
// points to this interview, since a user who cancels as their turn comes can
// start again before the promotion they left rolls back.
const RELEASE_SLOT_LUA = `
local removed = redis.call('SREM', KEYS[3], ARGV[1])
if removed == 1 then
  local count = tonumber(redis.call('GET', KEYS[1]) or '0')
  if count > 0 then
    redis.call('DECR', KEYS[1])
  end
end
redis.call('DEL', KEYS[2])
if redis.call('GET', KEYS[4]) == ARGV[1] then
  redis.call('DEL', KEYS[4])
end
redis.call('DEL', KEYS[5])
return removed
`;

@Injectable()
export class SimulationCapacityService {
  private readonly logger = new Logger(SimulationCapacityService.name);

  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async getSnapshot(): Promise<CapacitySnapshot> {
    const { maxConcurrent } = loadSimulationConfig();
    const [activeRaw, queueLength] = await Promise.all([
      this.redis.get(SimRedisKeys.activeCount),
      this.redis.llen(SimRedisKeys.queue),
    ]);
    const active = parseInt(activeRaw ?? "0", 10);

    return {
      active,
      max: maxConcurrent,
      queueLength,
      accepting: active < maxConcurrent || queueLength > 0,
    };
  }

  /**
   * Take a slot for an interview that is not in the queue. Refused when no slot
   * is free, and also when somebody waits.
   */
  async tryAcquireSlot(
    interviewId: string,
    userId: string,
  ): Promise<AcquireSlotResult> {
    return this.acquire(interviewId, userId, false);
  }

  /**
   * Move the head of the queue to a slot. Without a free slot the queue stays as
   * it is; "queue_moved" means that `interviewId` is not its head any more.
   */
  async tryAcquireSlotFromQueue(
    interviewId: string,
    userId: string,
  ): Promise<AcquireSlotResult> {
    return this.acquire(interviewId, userId, true);
  }

  private async acquire(
    interviewId: string,
    userId: string,
    fromQueue: boolean,
  ): Promise<AcquireSlotResult> {
    const { maxConcurrent, slotTtlSec } = loadSimulationConfig();
    const now = Math.floor(Date.now() / 1000).toString();

    const acquired = (await this.redis.eval(
      ACQUIRE_SLOT_LUA,
      5,
      SimRedisKeys.activeCount,
      SimRedisKeys.active(interviewId),
      SimRedisKeys.activeSet,
      SimRedisKeys.userActive(userId),
      SimRedisKeys.queue,
      maxConcurrent.toString(),
      userId,
      now,
      interviewId,
      slotTtlSec.toString(),
      fromQueue ? "1" : "0",
    )) as number;

    if (acquired === 1) {
      return { acquired: true };
    }

    return {
      acquired: false,
      reason: acquired === -1 ? "queue_moved" : "capacity",
    };
  }

  async enqueue(interviewId: string): Promise<{ ok: true } | { ok: false }> {
    const { queueMaxSize, queueEntryTtlSec } = loadSimulationConfig();
    const queueLength = await this.redis.llen(SimRedisKeys.queue);

    if (queueLength >= queueMaxSize) {
      return { ok: false };
    }

    await this.redis.rpush(SimRedisKeys.queue, interviewId);
    await this.redis.set(
      SimRedisKeys.queuedAt(interviewId),
      Date.now().toString(),
      "EX",
      queueEntryTtlSec,
    );

    return { ok: true };
  }

  async getQueuePosition(interviewId: string): Promise<number> {
    const pos = await this.redis.lpos(SimRedisKeys.queue, interviewId);
    if (pos === null) return 0;
    return pos + 1;
  }

  async removeFromQueue(interviewId: string): Promise<void> {
    await this.redis.lrem(SimRedisKeys.queue, 0, interviewId);
    await this.redis.del(SimRedisKeys.queuedAt(interviewId));
  }

  /** Returns `true` when this call freed the slot, `false` if it was already free. */
  async releaseSlot(interviewId: string, userId: string): Promise<boolean> {
    const removed = (await this.redis.eval(
      RELEASE_SLOT_LUA,
      5,
      SimRedisKeys.activeCount,
      SimRedisKeys.active(interviewId),
      SimRedisKeys.activeSet,
      SimRedisKeys.userActive(userId),
      SimRedisKeys.queuedAt(interviewId),
      interviewId,
      userId,
    )) as number;
    return removed === 1;
  }

  async touchHeartbeat(interviewId: string, userId: string): Promise<void> {
    const { slotTtlSec } = loadSimulationConfig();
    const now = Math.floor(Date.now() / 1000).toString();
    const key = SimRedisKeys.active(interviewId);

    const exists = await this.redis.exists(key);
    if (!exists) return;

    await this.redis.hset(key, "lastHeartbeat", now);
    await this.redis.expire(key, slotTtlSec);
    await this.redis.expire(SimRedisKeys.userActive(userId), slotTtlSec);
  }

  /** The interview whose turn comes next. It stays in the queue. */
  async peekQueue(): Promise<string | null> {
    return this.redis.lindex(SimRedisKeys.queue, 0);
  }

  async getUserActiveInterviewId(userId: string): Promise<string | null> {
    return this.redis.get(SimRedisKeys.userActive(userId));
  }

  async listActiveInterviewIds(): Promise<string[]> {
    return this.redis.smembers(SimRedisKeys.activeSet);
  }

  async getActiveMeta(
    interviewId: string,
  ): Promise<{ userId: string; lastHeartbeat: number } | null> {
    const data = await this.redis.hgetall(SimRedisKeys.active(interviewId));
    if (!data.userId) return null;

    return {
      userId: data.userId,
      lastHeartbeat: parseInt(data.lastHeartbeat ?? data.startedAt ?? "0", 10),
    };
  }

  /** Reconcile counter after Redis flush or crash (dev/ops). */
  async reconcileActiveCount(): Promise<void> {
    const ids = await this.listActiveInterviewIds();
    await this.redis.set(SimRedisKeys.activeCount, ids.length.toString());
    this.logger.warn(`Reconciled active_count to ${ids.length}`);
  }
}
