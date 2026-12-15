import { Injectable, Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";

import { AiTranscriptStated } from "@common/enums/AiTranscriptStated";

import { ai_simulation_turn } from "@entities/aiSimulationTurn.entity";

export type SimulationTurnLine = {
  role: AiTranscriptStated;
  content: string;
};

/** The durable record of what was said in a simulation, both voices. */
@Injectable()
export class SimulationTurnService {
  private readonly logger = new Logger(SimulationTurnService.name);

  constructor(
    @InjectRepository(ai_simulation_turn)
    private readonly turnRepo: Repository<ai_simulation_turn>,
  ) {}

  /**
   * Appends the lines after the ones already stored for the interview. Never
   * throws: a failed write must not interrupt the live interview.
   */
  async record(
    interviewId: string,
    lines: SimulationTurnLine[],
  ): Promise<void> {
    try {
      // Turns of one interview arrive one request at a time, and are never
      // deleted one by one: the count is the next position. The unique index
      // turns a race into a logged failure rather than a silent tie.
      const next = await this.turnRepo.count({
        where: { interview_id: interviewId },
      });
      await this.turnRepo.save(
        lines.map(({ role, content }, index) =>
          this.turnRepo.create({
            interview_id: interviewId,
            role,
            content,
            position: next + index,
          }),
        ),
      );
    } catch (error) {
      // The driver's message can quote the values: the error class only.
      this.logger.error(
        `Failed to store ${lines.length} simulation turn(s) for interview ${interviewId} (${(error as Error)?.name ?? "Error"}).`,
      );
    }
  }

  /**
   * The interview's lines in order; empty for one run before they were kept.
   * No ownership check: the caller must have checked that the user owns the
   * interview.
   */
  list(interviewId: string): Promise<ai_simulation_turn[]> {
    return this.turnRepo.find({
      where: { interview_id: interviewId },
      order: { position: "ASC", created_at: "ASC" },
    });
  }
}
