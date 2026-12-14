import { Test } from "@nestjs/testing";

import { applyMockAccessTokenGuard } from "@src/test/utils/mock-guards";

import { ApplicationSimulationsController } from "./application-simulations.controller";
import { InterviewReadService } from "./interview-read.service";

describe("ApplicationSimulationsController", () => {
  it("lists the application's simulations for the signed-in user", async () => {
    const listSimulations = jest.fn().mockResolvedValue([]);
    const module = await applyMockAccessTokenGuard(
      Test.createTestingModule({
        controllers: [ApplicationSimulationsController],
        providers: [
          { provide: InterviewReadService, useValue: { listSimulations } },
        ],
      }),
    ).compile();

    await expect(
      module.get(ApplicationSimulationsController).list("a1", "u1"),
    ).resolves.toEqual([]);
    expect(listSimulations).toHaveBeenCalledWith("u1", {
      applicationId: "a1",
    });
  });
});
