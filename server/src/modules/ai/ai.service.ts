import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";

import { InjectRepository } from "@nestjs/typeorm";
import { FindOptionsOrder, In, LessThan, Repository } from "typeorm";

import { ai_interview } from "@entities/aiInterview.entity";

import {
  ACTIVE_SIMULATION_STATUSES,
  AiInterviewStatus,
  STARTED_SIMULATION_STATUSES,
} from "@common/enums/AiInterviewStatus";

import { resolvePersona } from "../simulation/recruiter-personas";
import { CreateAiInterviewDto } from "./dto/createAiInterview.dto";
import { PutAiInterviewDto } from "./dto/putAiInterview.dto";
import { GetInterviewsQueryDto } from "./dto/getInterviewsQuery.dto";
import { CreateAiInterviewResponseDto } from "./dto/createAiInterviewResponse.dto";
import { InterviewSessionDto } from "./dto/interviewSession.dto";

import { SimulationCapacityService } from "../simulation/simulation-capacity.service";
import {
  SimulationContextService,
  SimulationPromptInput,
} from "../simulation/simulation-context.service";
import { SimulationPromotionService } from "../simulation/simulation-promotion.service";
import { SimulationVerbalAnalysisService } from "../simulation/simulation-verbal-analysis.service";
import { loadSimulationConfig } from "../simulation/simulation.config";
import { ApplicationsService } from "../applications/applications.service";
import { buildSimulationContextFromApplication } from "../simulation/simulation-application-context";
import { InterviewReadService } from "./interview-read.service";

/**
 * How long a started simulation may go without its Redis slot before it counts
 * as lost: enough for a start running at the same time to finish.
 */
const LOST_SIMULATION_GRACE_MS = 60_000;

@Injectable()
export class AiService {
  private readonly logger: Logger;

  constructor(
    @InjectRepository(ai_interview)
    private aiInterviewRepository: Repository<ai_interview>,
    private readonly capacity: SimulationCapacityService,
    private readonly context: SimulationContextService,
    private readonly promotion: SimulationPromotionService,
    private readonly verbalAnalysis: SimulationVerbalAnalysisService,
    private readonly applicationsService: ApplicationsService,
    private readonly interviewRead: InterviewReadService,
  ) {
    this.logger = new Logger(AiService.name);
  }

  async getCapacity() {
    return this.capacity.getSnapshot();
  }

  async createInterview(
    dto: CreateAiInterviewDto,
    userId: string,
  ): Promise<CreateAiInterviewResponseDto> {
    try {
      const redisActiveId =
        await this.capacity.getUserActiveInterviewId(userId);
      if (redisActiveId) {
        throw new ConflictException(
          "A simulation is already active or queued for this user.",
        );
      }

      await this.expireLostSimulations(userId);

      const alreadyExists = await this.aiInterviewRepository.findOne({
        where: {
          user_id: userId,
          status: In(ACTIVE_SIMULATION_STATUSES),
        },
      });

      if (alreadyExists) {
        this.logger.warn(`Active simulation already exists for user ${userId}`);
        throw new ConflictException(
          "A simulation is already active or queued for this user.",
        );
      }

      const resolved = await this.resolveInterviewContext(dto, userId);

      const newInterview = this.aiInterviewRepository.create({
        user_id: userId,
        type: dto.type,
        language: dto.language,
        job_context: resolved.jobContext,
        application_id: dto.applicationId,
        persona_id: resolved.sessionDto.personaId ?? null,
        status: AiInterviewStatus.QUEUED,
      });

      await this.aiInterviewRepository.save(newInterview);

      const acquired = await this.capacity.tryAcquireSlot(
        newInterview.interview_id,
        userId,
      );

      if (acquired.acquired) {
        try {
          const { entrypoint } = await this.promotion.prepareReadySession(
            newInterview,
            resolved.sessionDto,
          );

          return {
            interviewID: newInterview.interview_id,
            status: "ready",
            entrypoint,
            queuePosition: 0,
          };
        } catch (prepError) {
          await this.promotion.rollbackPreparedSession(
            newInterview.interview_id,
            userId,
          );
          await this.aiInterviewRepository.update(
            {
              interview_id: newInterview.interview_id,
              status: AiInterviewStatus.QUEUED,
            },
            { status: AiInterviewStatus.EXPIRED },
          );
          await this.promotion.promoteNextFromQueue();

          this.logger.error(
            `Failed to prepare simulation session for interview ${newInterview.interview_id}: ${(prepError as Error).message}`,
            (prepError as Error).stack,
          );
          throw new InternalServerErrorException(
            "Internal server error while preparing simulation session.",
          );
        }
      }

      const enqueued = await this.capacity.enqueue(newInterview.interview_id);
      if (!enqueued.ok) {
        await this.aiInterviewRepository.delete({
          interview_id: newInterview.interview_id,
        });
        throw new ServiceUnavailableException(
          "Simulation queue is full. Please try again later.",
        );
      }

      const entrypoint = await this.promoteIfSlotFreed(
        newInterview.interview_id,
      );
      if (entrypoint) {
        return {
          interviewID: newInterview.interview_id,
          status: "ready",
          entrypoint,
          queuePosition: 0,
        };
      }

      const queuePosition = await this.capacity.getQueuePosition(
        newInterview.interview_id,
      );
      const { estimatedTurnSec } = loadSimulationConfig();

      return {
        interviewID: newInterview.interview_id,
        status: "queued",
        entrypoint: null,
        queuePosition,
        estimatedWaitSec: queuePosition * estimatedTurnSec,
      };
    } catch (error) {
      if (
        error instanceof ConflictException ||
        error instanceof ServiceUnavailableException ||
        error instanceof InternalServerErrorException ||
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }

      this.logger.error(
        `Failed to create AI interview for user ${userId}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new InternalServerErrorException(
        "Internal server error while creating AI interview.",
      );
    }
  }

  /**
   * A slot can be freed between the attempt to take it and the entry in the
   * queue. Returns the entrypoint when that slot goes to this interview. A
   * failure is only logged: the interview is in the queue, and the next slot
   * freed or the periodic sweep promotes it.
   */
  private async promoteIfSlotFreed(
    interviewId: string,
  ): Promise<string | null> {
    try {
      const promoted = await this.promotion.fillFreeSlots();
      if (!promoted.includes(interviewId)) return null;
      const ready = await this.promotion.getReadyPayload(interviewId);
      return ready?.entrypoint ?? null;
    } catch (error) {
      this.logger.error(
        `Failed to promote after queueing interview ${interviewId}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      return null;
    }
  }

  /**
   * A running simulation keeps a key in Redis for its user. Without that key, a
   * simulation still marked as started has no slot and nobody in it, and the
   * periodic sweep, which reads the slots, never sees it: it would block its
   * user for good (#365).
   */
  private async expireLostSimulations(userId: string): Promise<void> {
    const { affected } = await this.aiInterviewRepository.update(
      {
        user_id: userId,
        status: In(STARTED_SIMULATION_STATUSES),
        updated_at: LessThan(new Date(Date.now() - LOST_SIMULATION_GRACE_MS)),
      },
      { status: AiInterviewStatus.EXPIRED, ended_at: new Date() },
    );
    if (affected) {
      this.logger.warn(
        `Expired ${affected} simulation(s) without a slot for user ${userId}`,
      );
    }
  }

  async getInterviewSession(
    interviewId: string,
    userId: string,
  ): Promise<InterviewSessionDto> {
    const interview = await this.getInterviewById(interviewId, userId);
    const { estimatedTurnSec } = loadSimulationConfig();

    if (
      interview.status === AiInterviewStatus.COMPLETED ||
      interview.status === AiInterviewStatus.CANCELLED ||
      interview.status === AiInterviewStatus.EXPIRED
    ) {
      return {
        interviewID: interviewId,
        dbStatus: interview.status,
        sessionStatus: "ended",
        queuePosition: 0,
        entrypoint: null,
      };
    }

    if (interview.status === AiInterviewStatus.IN_PROGRESS) {
      const ready = await this.promotion.getReadyPayload(interviewId);
      return {
        interviewID: interviewId,
        dbStatus: interview.status,
        sessionStatus: "active",
        queuePosition: 0,
        entrypoint: ready?.entrypoint ?? null,
      };
    }

    if (interview.status === AiInterviewStatus.QUEUED) {
      const queuePosition = await this.capacity.getQueuePosition(interviewId);
      return {
        interviewID: interviewId,
        dbStatus: interview.status,
        sessionStatus: "queued",
        queuePosition,
        entrypoint: null,
        estimatedWaitSec: queuePosition * estimatedTurnSec,
      };
    }

    const ready = await this.promotion.getReadyPayload(interviewId);
    return {
      interviewID: interviewId,
      dbStatus: interview.status,
      sessionStatus: "ready",
      queuePosition: 0,
      entrypoint: ready?.entrypoint ?? null,
    };
  }

  async heartbeatSimulation(
    interviewId: string,
    userId: string,
  ): Promise<{ ok: true }> {
    const interview = await this.getInterviewById(interviewId, userId);

    if (
      interview.status !== AiInterviewStatus.ASKED &&
      interview.status !== AiInterviewStatus.IN_PROGRESS
    ) {
      throw new ConflictException(
        "Heartbeat is only allowed for active simulation sessions.",
      );
    }

    await this.capacity.touchHeartbeat(interviewId, userId);
    return { ok: true };
  }

  async cancelInterview(interviewId: string, userId: string): Promise<true> {
    const interview = await this.getInterviewById(interviewId, userId);

    if (
      interview.status === AiInterviewStatus.COMPLETED ||
      interview.status === AiInterviewStatus.CANCELLED ||
      interview.status === AiInterviewStatus.EXPIRED
    ) {
      return true;
    }

    const wasQueued = interview.status === AiInterviewStatus.QUEUED;

    // DB first: a promotion that takes the slot after the release below then
    // sees the cancelled status and gives the slot back itself. Only while it
    // runs: it may have been completed since the read above.
    await this.aiInterviewRepository.update(
      { interview_id: interviewId, status: In(ACTIVE_SIMULATION_STATUSES) },
      { status: AiInterviewStatus.CANCELLED, ended_at: new Date() },
    );

    if (wasQueued) await this.capacity.removeFromQueue(interviewId);
    // A queued simulation can hold a slot too: its status only changes once the
    // promotion has prepared it.
    const freedSlot = await this.capacity.releaseSlot(interviewId, userId);

    await this.context.deleteContext(interviewId);
    await this.promotion.clearReady(interviewId);

    if (freedSlot) await this.promotion.promoteNextFromQueue();

    return true;
  }

  async editAiInterview(
    interviewId: string,
    dto: PutAiInterviewDto,
    userId: string,
  ) {
    const interview = await this.getInterviewById(interviewId, userId);

    // The columns this route has always written; `update` skips undefined ones.
    const { type, language, status, score, feedback } = dto;
    const completes =
      status === AiInterviewStatus.COMPLETED &&
      interview.status !== AiInterviewStatus.COMPLETED;
    const reopens = ACTIVE_SIMULATION_STATUSES.includes(status);

    let affected: number | undefined;
    try {
      // One conditional statement, not a read then a save: "in_progress" sent as
      // the person leaves can land after "completed", and must not undo it.
      ({ affected } = await this.aiInterviewRepository.update(
        {
          interview_id: interviewId,
          ...(reopens && { status: In(ACTIVE_SIMULATION_STATUSES) }),
        },
        {
          type,
          language,
          status,
          score,
          feedback,
          ended_at: completes ? new Date() : undefined,
        },
      ));
    } catch (error) {
      this.logger.error(
        `Failed to edit AI interview for user ${userId} and id ${interviewId}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new InternalServerErrorException(
        "Internal server error while editing AI interview.",
      );
    }

    if (reopens && !affected) {
      throw new ConflictException("The simulation is already over.");
    }

    if (
      dto.status === AiInterviewStatus.COMPLETED ||
      dto.status === AiInterviewStatus.CANCELLED
    ) {
      await this.finalizeSimulation(interviewId, userId);
    } else if (dto.status === AiInterviewStatus.IN_PROGRESS) {
      await this.capacity.touchHeartbeat(interviewId, userId);
    }

    return true;
  }

  private async finalizeSimulation(
    interviewId: string,
    userId: string,
  ): Promise<void> {
    await this.capacity.releaseSlot(interviewId, userId);
    await this.context.deleteContext(interviewId);
    await this.promotion.clearReady(interviewId);
    await this.promotion.promoteNextFromQueue();
  }

  async getUserInterviews(query: GetInterviewsQueryDto, userId: string) {
    const order: FindOptionsOrder<any> = {};
    order[query.sort ?? "created_at"] = query.order ?? "DESC";

    if (!query.page && !query.limit) {
      try {
        const items = await this.aiInterviewRepository.find({
          where: { user_id: userId },
          order,
        });

        return {
          data: items,
          meta: { total: items.length },
        };
      } catch (error) {
        this.logger.error(
          `Failed to retrieve AI interviews for user ${userId}: ${(error as Error).message}`,
          (error as Error).stack,
        );
        throw new InternalServerErrorException(
          "Internal server error while retrieving AI interviews.",
        );
      }
    }

    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    try {
      const [items, total] = await this.aiInterviewRepository.findAndCount({
        where: { user_id: userId },
        order,
        take: limit,
        skip,
      });

      return {
        data: items,
        meta: { total, page, limit },
      };
    } catch (error) {
      this.logger.error(
        `Failed to retrieve AI interviews for user ${userId}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new InternalServerErrorException(
        "Internal server error while retrieving AI interviews.",
      );
    }
  }

  async getVerbalAnalysis(interviewId: string, userId: string) {
    await this.getInterviewById(interviewId, userId);
    const record = await this.verbalAnalysis.getForInterview(
      interviewId,
      userId,
    );
    if (!record) {
      throw new NotFoundException(
        "Verbal analysis not found for this interview.",
      );
    }
    return record;
  }

  /** Kept on the service for the simulation routes; the read lives in InterviewReadService. */
  async getInterviewById(
    interviewId: string,
    userId: string,
    getTranscripts: boolean = false,
  ) {
    return this.interviewRead.getInterviewById(
      interviewId,
      userId,
      getTranscripts,
    );
  }

  /**
   * Resolves simulation context server-side from the owned application.
   */
  private async resolveInterviewContext(
    dto: CreateAiInterviewDto,
    userId: string,
  ): Promise<{
    jobContext: string | null;
    sessionDto: SimulationPromptInput;
  }> {
    const application = await this.applicationsService.ensureCvSnapshot(
      userId,
      dto.applicationId,
    );
    const jobContext = buildSimulationContextFromApplication(application);

    if (!jobContext) {
      this.logger.warn(
        `Application ${dto.applicationId} has no CV/offer context for user ${userId}`,
      );
    }

    return {
      jobContext: jobContext || null,
      sessionDto: {
        type: dto.type,
        language: dto.language,
        // Normalized so a queued interview and the live prompt share one id.
        personaId: resolvePersona(dto.personaId).id,
        jobContext: jobContext || undefined,
      },
    };
  }
}
