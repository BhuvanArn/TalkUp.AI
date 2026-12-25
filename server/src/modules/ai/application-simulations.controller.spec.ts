import { Test } from "@nestjs/testing";

import { applyMockAccessTokenGuard } from "@src/test/utils/mock-guards";

import { ApplicationSimulationsController } from "./application-simulations.controller";
import { InterviewReadService } from "./interview-read.service";
import { PracticeReviewService } from "./practice-review.service";

describe("ApplicationSimulationsController", () => {
  it("lists the application's simulations, telling which one is being matched to the path", async () => {
    const listSimulations = jest
      .fn()
      .mockResolvedValue([{ interviewId: "i2" }, { interviewId: "i1" }]);
    const catchUp = jest.fn();
    const isRunning = jest.fn((id: string) => id === "i2");
    const module = await applyMockAccessTokenGuard(
      Test.createTestingModule({
        controllers: [ApplicationSimulationsController],
        providers: [
          { provide: InterviewReadService, useValue: { listSimulations } },
          {
            provide: PracticeReviewService,
            useValue: { catchUp, isRunning },
          },
        ],
      }),
    ).compile();

    await expect(
      module.get(ApplicationSimulationsController).list("a1", "u1", "fr"),
    ).resolves.toEqual([
      { interviewId: "i2", pathReviewPending: true },
      { interviewId: "i1", pathReviewPending: false },
    ]);
    expect(catchUp).toHaveBeenCalledWith("u1", "a1", "fr");
    expect(listSimulations).toHaveBeenCalledWith("u1", {
      applicationId: "a1",
    });
  });
});
