import { Test } from "@nestjs/testing";

import { applyMockAccessTokenGuard } from "@src/test/utils/mock-guards";

import { ApplicationSimulationsController } from "./application-simulations.controller";
import { ApplicationSimulationsService } from "./application-simulations.service";

describe("ApplicationSimulationsController", () => {
  it("lists the application's simulations for the signed-in user", async () => {
    const list = jest.fn().mockResolvedValue([]);
    const module = await applyMockAccessTokenGuard(
      Test.createTestingModule({
        controllers: [ApplicationSimulationsController],
        providers: [
          { provide: ApplicationSimulationsService, useValue: { list } },
        ],
      }),
    ).compile();

    await expect(
      module.get(ApplicationSimulationsController).list("a1", "u1"),
    ).resolves.toEqual([]);
    expect(list).toHaveBeenCalledWith("a1", "u1");
  });
});
