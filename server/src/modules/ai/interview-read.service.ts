import {
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { IsNull, Not, Repository } from "typeorm";

import { AiInterviewStatus } from "@common/enums/AiInterviewStatus";

import { ai_interview } from "@entities/aiInterview.entity";
import { ai_transcript } from "@entities/aiTranscript.entity";
import { ai_verbal_analysis } from "@entities/aiVerbalAnalysis.entity";

import { SimulationVerbalAnalysisService } from "../simulation/simulation-verbal-analysis.service";

/**
 * Owner-guarded, read-only access to simulation interviews. Shared by the
 * simulation routes (`AiService`) and by Tali, which must read without any
 * side effect: nothing here writes.
 */
@Injectable()
export class InterviewReadService {
  private readonly logger = new Logger(InterviewReadService.name);

  constructor(
    @InjectRepository(ai_interview)
    private readonly aiInterviewRepository: Repository<ai_interview>,
    @InjectRepository(ai_transcript)
    private readonly aiTranscriptRepository: Repository<ai_transcript>,
    private readonly verbalAnalysis: SimulationVerbalAnalysisService,
  ) {}

  /** 404 when the interview is missing or belongs to someone else. */
  async getInterviewById(
    interviewId: string,
    userId: string,
    getTranscripts: boolean = false,
  ) {
    try {
      const interview = await this.aiInterviewRepository.findOne({
        where: { user_id: userId, interview_id: interviewId },
      });

      if (!interview) {
        this.logger.warn(
          `AI interview with id ${interviewId} not found for user ${userId}.`,
        );
        throw new NotFoundException("AI interview not found.");
      }

      const transcripts = getTranscripts
        ? await this.aiTranscriptRepository.find({
            where: { interview_id: interviewId },
            order: { inserted_at: "ASC" },
          })
        : [];
      return { ...interview, transcripts };
    } catch (error) {
      if (error instanceof NotFoundException) throw error;

      this.logger.error(
        `Failed to check existing interview for user ${userId} and id ${interviewId}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new InternalServerErrorException(
        "Internal server error while getting the interview.",
      );
    }
  }

  /**
   * An interview the user owns, with its transcripts in order, or null. Unlike
   * `getInterviewById` it neither throws nor logs when it finds nothing: for a
   * caller that tries an id which may not be an interview's.
   */
  async findInterviewWithTranscripts(interviewId: string, userId: string) {
    const interview = await this.aiInterviewRepository.findOne({
      where: { user_id: userId, interview_id: interviewId },
    });
    if (!interview) return null;

    const transcripts = await this.aiTranscriptRepository.find({
      where: { interview_id: interviewId },
      order: { inserted_at: "ASC" },
    });
    return { ...interview, transcripts };
  }

  /** Most recent interview the user ran for an application, or null. */
  async latestInterviewIdForApplication(
    userId: string,
    applicationId: string,
  ): Promise<string | null> {
    const interview = await this.aiInterviewRepository.findOne({
      where: { user_id: userId, application_id: applicationId },
      order: { created_at: "DESC" },
    });
    return interview?.interview_id ?? null;
  }

  /**
   * The latest completed interview of each of the user's applications, keyed
   * by application id: ids and dates only, no content. An unfinished
   * simulation has no debrief to read.
   */
  async latestCompletedInterviewsByApplication(
    userId: string,
  ): Promise<
    Map<string, { interview_id: string; created_at: Date; updated_at: Date }>
  > {
    const rows = await this.aiInterviewRepository.find({
      where: {
        user_id: userId,
        application_id: Not(IsNull()),
        status: AiInterviewStatus.COMPLETED,
      },
      select: {
        interview_id: true,
        application_id: true,
        created_at: true,
        updated_at: true,
      },
      order: { created_at: "DESC" },
    });
    const latest = new Map<
      string,
      { interview_id: string; created_at: Date; updated_at: Date }
    >();
    for (const row of rows) {
      const applicationId = row.application_id as string;
      if (!latest.has(applicationId)) {
        latest.set(applicationId, {
          interview_id: row.interview_id,
          created_at: row.created_at,
          updated_at: row.updated_at,
        });
      }
    }
    return latest;
  }

  /** Verbal analysis of an interview the user owns, or null when there is none. */
  findVerbalAnalysis(
    interviewId: string,
    userId: string,
  ): Promise<ai_verbal_analysis | null> {
    return this.verbalAnalysis.getForInterview(interviewId, userId);
  }
}
