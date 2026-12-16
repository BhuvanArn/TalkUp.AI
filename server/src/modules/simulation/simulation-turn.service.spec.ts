import { Logger } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";

import { AiTranscriptStated } from "@common/enums/AiTranscriptStated";

import { ai_simulation_turn } from "@entities/aiSimulationTurn.entity";

import { SimulationTurnService } from "./simulation-turn.service";

describe("SimulationTurnService", () => {
  let service: SimulationTurnService;
  let repo: {
    count: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    find: jest.Mock;
  };

  beforeEach(async () => {
    repo = {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn((value) => value),
      save: jest.fn(),
      find: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SimulationTurnService,
        { provide: getRepositoryToken(ai_simulation_turn), useValue: repo },
      ],
    }).compile();
    service = module.get(SimulationTurnService);
  });

  afterEach(() => jest.restoreAllMocks());

  it("stores both voices in order, after the lines already there", async () => {
    repo.count.mockResolvedValueOnce(3);

    await service.record("int-1", [
      { role: AiTranscriptStated.User, content: "Bonjour" },
      { role: AiTranscriptStated.AI, content: "Parlez-moi de vous." },
    ]);

    expect(repo.count).toHaveBeenCalledWith({
      where: { interview_id: "int-1" },
    });
    expect(repo.save).toHaveBeenCalledWith([
      {
        interview_id: "int-1",
        role: "user",
        content: "Bonjour",
        position: 3,
      },
      {
        interview_id: "int-1",
        role: "ai",
        content: "Parlez-moi de vous.",
        position: 4,
      },
    ]);
  });

  it("logs ids without the content and does not throw when the write fails", async () => {
    const error = jest.spyOn(Logger.prototype, "error").mockImplementation();
    repo.save.mockRejectedValueOnce(new Error("bad value: « secret »"));

    await expect(
      service.record("int-1", [
        { role: AiTranscriptStated.AI, content: "secret" },
      ]),
    ).resolves.toBeUndefined();

    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0].join(" ")).toContain("int-1");
    expect(error.mock.calls[0].join(" ")).not.toContain("secret");
  });

  it("does not throw when the failure is not an Error", async () => {
    const error = jest.spyOn(Logger.prototype, "error").mockImplementation();
    repo.count.mockRejectedValueOnce(undefined);

    await service.record("int-1", [
      { role: AiTranscriptStated.AI, content: "a" },
    ]);

    expect(repo.save).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
  });

  it("lists an interview's lines by position", async () => {
    repo.find.mockResolvedValueOnce([]);

    await expect(service.list("int-1")).resolves.toEqual([]);
    expect(repo.find).toHaveBeenCalledWith({
      where: { interview_id: "int-1" },
      order: { position: "ASC", created_at: "ASC" },
    });
  });

  it("gives an entity an id once", () => {
    const turn = new ai_simulation_turn();
    turn.generateUUIDv7();
    const id = turn.turn_id;
    turn.generateUUIDv7();

    expect(id).toEqual(expect.any(String));
    expect(turn.turn_id).toBe(id);
  });
});
