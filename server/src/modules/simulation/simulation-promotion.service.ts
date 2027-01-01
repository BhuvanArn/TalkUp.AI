import {
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  OnApplicationShutdown,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { HttpService } from "@nestjs/axios";
import { Repository } from "typeorm";
import Redis from "ioredis";

import { REDIS_CLIENT } from "@common/redis/redis.constants";
import { ai_interview } from "@entities/aiInterview.entity";
import { AiInterviewStatus } from "@common/enums/AiInterviewStatus";

import { SimulationCapacityService } from "./simulation-capacity.service";
import {
  SimulationContextService,
  SimulationPromptInput,
} from "./simulation-context.service";
import { SimulationWsTokenService } from "./simulation-ws-token.service";
import { SimRedisKeys } from "./simulation.redis-keys";
import { loadSimulationConfig } from "./simulation.config";

function promptInputFromInterview(
  interview: ai_interview,
): SimulationPromptInput {
  return {
    type: interview.type,
    language: interview.language,
    jobContext: interview.job_context ?? undefined,
    personaId: interview.persona_id ?? undefined,
  };
}

export type ReadySessionPayload = {
  entrypoint: string;
};

@Injectable()
export class SimulationPromotionService implements OnApplicationShutdown {
  private readonly logger = new Logger(SimulationPromotionService.name);
  private readonly aiServerUrl = process.env.AI_SERVER_URL ?? "";
  private readonly backgroundFills = new Set<Promise<void>>();
  private stopping = false;

  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly httpService: HttpService,
    private readonly capacity: SimulationCapacityService,
    private readonly context: SimulationContextService,
    private readonly wsToken: SimulationWsTokenService,
    @InjectRepository(ai_interview)
    private readonly interviewRepo: Repository<ai_interview>,
  ) {}

  private readyKey(interviewId: string): string {
    return `${SimRedisKeys.context(interviewId)}:ready`;
  }

  async prepareReadySession(
    interview: ai_interview,
    dto: SimulationPromptInput,
  ): Promise<ReadySessionPayload> {
    const userId = interview.user_id;
    const systemPrompt = this.context.buildSystemPrompt(dto);
    const persona = this.context.resolveSessionPersona(dto);
    await this.context.storeContext(
      interview.interview_id,
      userId,
      systemPrompt,
      persona,
    );

    await this.callAiInitialization();

    const entrypoint = this.wsToken.buildEntrypoint(
      interview.interview_id,
      userId,
    );

    const { wsTokenTtlSec } = loadSimulationConfig();
    await this.redis.set(
      this.readyKey(interview.interview_id),
      JSON.stringify({ entrypoint }),
      "EX",
      wsTokenTtlSec,
    );

    // Only while it still waits: the user may have cancelled during the AI
    // initialization. Without this check the cancelled simulation came back as
    // ready and kept its slot, so the user could not start another one.
    const { affected } = await this.interviewRepo.update(
      {
        interview_id: interview.interview_id,
        status: AiInterviewStatus.QUEUED,
      },
      { status: AiInterviewStatus.ASKED },
    );
    if (!affected) {
      throw new ConflictException(
        "The simulation was cancelled while it was being prepared.",
      );
    }

    return { entrypoint };
  }

  async getReadyPayload(
    interviewId: string,
  ): Promise<ReadySessionPayload | null> {
    const raw = await this.redis.get(this.readyKey(interviewId));
    if (!raw) return null;
    return JSON.parse(raw) as ReadySessionPayload;
  }

  /**
   * Give every free slot to the queue. A slot freed and a person queued at the
   * same instant each run a promotion after their own write: the later one sees
   * both, so no slot stays free while somebody waits (#364).
   */
  async fillFreeSlots(): Promise<void> {
    while (await this.promoteNextFromQueue());
  }

  /**
   * For whoever frees a slot or enters the queue: preparing a session takes
   * several seconds when the AI server is slow, and nobody must wait for somebody
   * else's. After a failure, the periodic sweep fills the slots.
   */
  fillFreeSlotsInBackground(): void {
    const fill = this.fillFreeSlots()
      .catch((error: Error) =>
        this.logger.error(
          `Failed to give the free slots to the queue: ${error.message}`,
          error.stack,
        ),
      )
      .finally(() => this.backgroundFills.delete(fill));
    this.backgroundFills.add(fill);
  }

  /**
   * A promotion cut short leaves the person out of the queue without a session,
   * and their slot taken until the sweep expires it. So the preparations in
   * progress end, and whoever still waits keeps their place for the next server.
   * In this hook because the HTTP server is closed by then: the requests answered
   * during the shutdown start promotions too. TypeORM closes after it.
   */
  async onApplicationShutdown(): Promise<void> {
    this.stopping = true;
    await Promise.all(this.backgroundFills);
  }

  async promoteNextFromQueue(): Promise<string | null> {
    while (!this.stopping) {
      const nextId = await this.capacity.peekQueue();
      if (!nextId) return null;

      const interview = await this.interviewRepo.findOne({
        where: { interview_id: nextId, status: AiInterviewStatus.QUEUED },
      });

      if (!interview) {
        await this.capacity.removeFromQueue(nextId);
        continue;
      }

      const slot = await this.capacity.tryAcquireSlotFromQueue(
        nextId,
        interview.user_id,
      );

      if (!slot.acquired) {
        // Another promotion took this interview, or it was cancelled.
        if (slot.reason === "queue_moved") continue;
        return null;
      }

      const dto = promptInputFromInterview(interview);

      try {
        await this.prepareReadySession(interview, dto);
        this.logger.log(`Promoted queued interview ${nextId}`);
        return nextId;
      } catch (err) {
        this.logger.error(
          `Failed to promote interview ${nextId}: ${(err as Error).message}`,
        );
        await this.rollbackPreparedSession(nextId, interview.user_id);
        // A simulation cancelled in the meantime stays cancelled.
        await this.interviewRepo.update(
          { interview_id: nextId, status: AiInterviewStatus.QUEUED },
          { status: AiInterviewStatus.EXPIRED },
        );
        continue;
      }
    }
    return null;
  }

  async clearReady(interviewId: string): Promise<void> {
    await this.redis.del(this.readyKey(interviewId));
  }

  /**
   * Releases Redis capacity and partial session artifacts when prepareReadySession fails
   * after tryAcquireSlot succeeded.
   */
  async rollbackPreparedSession(
    interviewId: string,
    userId: string,
  ): Promise<void> {
    await this.capacity.releaseSlot(interviewId, userId);
    await this.context.deleteContext(interviewId);
    await this.clearReady(interviewId);
  }

  private async callAiInitialization(): Promise<void> {
    const commKey = process.env.AI_COMMUNICATION_KEY ?? "c7yPY8u644OE";

    try {
      const response = await this.httpService.axiosRef.post(
        `${this.aiServerUrl}/process/initialization`,
        {
          key: commKey,
          type: "initialization",
          format: "text",
          data: "",
        },
      );

      if (response.status !== 200) {
        throw new InternalServerErrorException("AI server error.");
      }
    } catch (error) {
      this.logger.error(
        `AI initialization failed: ${(error as Error).message}`,
      );
      throw new InternalServerErrorException(
        "Internal server error while contacting AI server.",
      );
    }
  }
}
