import {
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, IsNull, Not, Repository } from "typeorm";

import { AiInterviewStatus } from "@common/enums/AiInterviewStatus";
import { AiTranscriptStated } from "@common/enums/AiTranscriptStated";

import { ai_interview } from "@entities/aiInterview.entity";
import { ai_transcript } from "@entities/aiTranscript.entity";
import { ai_verbal_analysis } from "@entities/aiVerbalAnalysis.entity";

import { ApplicationsService } from "../applications/applications.service";
import { SimulationTurnService } from "../simulation/simulation-turn.service";
import { SimulationVerbalAnalysisService } from "../simulation/simulation-verbal-analysis.service";
import { SimulationSummaryDto } from "./dto/simulationSummary.dto";
import { toSimulationSummary } from "./simulation-summary.mapper";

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
    @InjectRepository(ai_verbal_analysis)
    private readonly analysisRepository: Repository<ai_verbal_analysis>,
    private readonly applicationsService: ApplicationsService,
    private readonly simulationTurns: SimulationTurnService,
  ) {}

  /**
   * The user's simulations, newest first, with their verbal analysis: all of
   * them, or one application's (404 when it is missing or someone else's).
   * Only simulations that took place: completed ones, and those cut short
   * after at least one analyzed answer. A request left in the queue or
   * cancelled before the first answer is not one.
   */
  async listSimulations(
    userId: string,
    { applicationId }: { applicationId?: string } = {},
  ): Promise<SimulationSummaryDto[]> {
    if (applicationId !== undefined) {
      await this.applicationsService.findOwnedRaw(userId, applicationId);
    }

    const interviews = await this.aiInterviewRepository.find({
      where: {
        user_id: userId,
        ...(applicationId !== undefined && { application_id: applicationId }),
      },
      order: { created_at: "DESC" },
    });
    if (interviews.length === 0) return [];

    const analyses = await this.analysisRepository.find({
      where: {
        interview_id: In(interviews.map((item) => item.interview_id)),
      },
      // `interview_id` is a relation: without this it is not loaded.
      loadRelationIds: true,
    });
    const byInterview = new Map(
      analyses.map((record) => [record.interview_id, record]),
    );

    return interviews
      .map((interview) =>
        toSimulationSummary(interview, byInterview.get(interview.interview_id)),
      )
      .filter(
        (simulation) =>
          simulation.status === AiInterviewStatus.COMPLETED ||
          simulation.analysis !== null,
      );
  }

  /**
   * 404 when the interview is missing or belongs to someone else. Its
   * transcripts are both voices in order when they were stored, else the
   * candidate's lines alone.
   */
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
        ? await this.readTranscript(interviewId)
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

  private async readTranscript(interviewId: string) {
    const [turns, candidateLines] = await Promise.all([
      this.simulationTurns.list(interviewId),
      this.aiTranscriptRepository.find({
        where: { interview_id: interviewId },
        order: { inserted_at: "ASC" },
      }),
    ]);
    const storedAnswers = turns.filter(
      (turn) => turn.role === AiTranscriptStated.User,
    ).length;
    // The stored exchanges are shown only when they hold at least every
    // candidate line the core kept. Otherwise (a simulation begun before they
    // were stored, a lost /history write, one cut after the greeting) the
    // candidate's own lines are worth more than the recruiter's.
    if (turns.length > 0 && storedAnswers >= candidateLines.length) {
      return turns.map((turn) => ({
        transcript_id: turn.turn_id,
        content: turn.content,
        who_stated: turn.role,
        inserted_at: turn.created_at,
      }));
    }
    return candidateLines;
  }

  /**
   * An interview the user owns, with its candidate lines in order
   * (`ai_transcript` only; whether Tali's debrief reads both voices is a
   * separate issue), or null. Unlike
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
