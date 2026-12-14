import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, Repository } from "typeorm";

import { AiInterviewStatus } from "@common/enums/AiInterviewStatus";
import { ai_interview } from "@entities/aiInterview.entity";
import { ai_verbal_analysis } from "@entities/aiVerbalAnalysis.entity";

import { ApplicationsService } from "../applications/applications.service";
import { toApplicationSimulation } from "./application-simulations.mapper";
import { ApplicationSimulationDto } from "./dto/applicationSimulations.dto";

/** Read-only: the simulations a user ran for one of their applications. */
@Injectable()
export class ApplicationSimulationsService {
  constructor(
    @InjectRepository(ai_interview)
    private readonly interviewRepository: Repository<ai_interview>,
    @InjectRepository(ai_verbal_analysis)
    private readonly analysisRepository: Repository<ai_verbal_analysis>,
    private readonly applicationsService: ApplicationsService,
  ) {}

  /**
   * Newest first. 404 when the application is missing or someone else's.
   * Only simulations that took place: completed ones, and those cut short
   * after at least one analyzed answer. A request left in the queue or
   * cancelled before the first answer is not one.
   */
  async list(
    applicationId: string,
    userId: string,
  ): Promise<ApplicationSimulationDto[]> {
    await this.applicationsService.findOwnedRaw(userId, applicationId);

    const interviews = await this.interviewRepository.find({
      where: { user_id: userId, application_id: applicationId },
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
        toApplicationSimulation(
          interview,
          byInterview.get(interview.interview_id),
        ),
      )
      .filter(
        (simulation) =>
          simulation.status === AiInterviewStatus.COMPLETED ||
          simulation.analysis !== null,
      );
  }
}
