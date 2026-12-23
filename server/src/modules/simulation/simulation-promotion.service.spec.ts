import {
  ConflictException,
  InternalServerErrorException,
  Logger,
} from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";
import { HttpService } from "@nestjs/axios";

import { REDIS_CLIENT } from "@common/redis/redis.constants";
import { ai_interview } from "@entities/aiInterview.entity";
import { AiInterviewStatus } from "@common/enums/AiInterviewStatus";

import { SimulationPromotionService } from "./simulation-promotion.service";
import { SimulationCapacityService } from "./simulation-capacity.service";
import { SimulationContextService } from "./simulation-context.service";
import { SimulationWsTokenService } from "./simulation-ws-token.service";

describe("SimulationPromotionService", () => {
  let service: SimulationPromotionService;

  const mockInterview = {
    interview_id: "queued-1",
    user_id: "user-1",
    type: "technical",
    language: "French",
    job_context: "CV summary and job offer details",
    persona_id: "louis-moreau",
    status: AiInterviewStatus.QUEUED,
  } as ai_interview;

  let mockCapacity: {
    peekQueue: jest.Mock;
    tryAcquireSlotFromQueue: jest.Mock;
    removeFromQueue: jest.Mock;
    releaseSlot: jest.Mock;
  };
  let mockContext: {
    deleteContext: jest.Mock;
    buildSystemPrompt: jest.Mock;
    resolveSessionPersona: jest.Mock;
    storeContext: jest.Mock;
  };
  let mockWsToken: { buildEntrypoint: jest.Mock };
  let mockHttp: { axiosRef: { post: jest.Mock } };
  let mockRedis: { set: jest.Mock; get: jest.Mock; del: jest.Mock };
  let mockRepo: { findOne: jest.Mock; update: jest.Mock };

  const ORIGINAL_ENV = { ...process.env };

  beforeEach(async () => {
    process.env.AI_SERVER_URL = "http://ai.local:9000";

    mockCapacity = {
      peekQueue: jest.fn().mockResolvedValue("queued-1"),
      tryAcquireSlotFromQueue: jest.fn().mockResolvedValue({ acquired: true }),
      removeFromQueue: jest.fn(),
      releaseSlot: jest.fn(),
    };
    mockContext = {
      deleteContext: jest.fn(),
      buildSystemPrompt: jest.fn().mockReturnValue("SYSTEM"),
      resolveSessionPersona: jest.fn().mockReturnValue({
        personaId: "sophie-martin",
        voiceId: "estelle",
      }),
      storeContext: jest.fn(),
    };
    mockWsToken = {
      buildEntrypoint: jest.fn().mockReturnValue("wss://ai/ws?token=abc"),
    };
    mockHttp = {
      axiosRef: { post: jest.fn().mockResolvedValue({ status: 200 }) },
    };
    mockRedis = {
      set: jest.fn(),
      get: jest.fn(),
      del: jest.fn(),
    };
    mockRepo = {
      findOne: jest.fn().mockResolvedValue(mockInterview),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SimulationPromotionService,
        { provide: REDIS_CLIENT, useValue: mockRedis },
        { provide: HttpService, useValue: mockHttp },
        { provide: SimulationCapacityService, useValue: mockCapacity },
        { provide: SimulationContextService, useValue: mockContext },
        { provide: SimulationWsTokenService, useValue: mockWsToken },
        { provide: getRepositoryToken(ai_interview), useValue: mockRepo },
      ],
    }).compile();

    service = module.get(SimulationPromotionService);
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    jest.restoreAllMocks();
  });

  describe("prepareReadySession", () => {
    it("builds prompt, stores context, calls AI init, writes ready key and updates status", async () => {
      const result = await service.prepareReadySession(mockInterview, {
        type: "technical",
        language: "French",
      } as any);

      expect(mockContext.buildSystemPrompt).toHaveBeenCalled();
      expect(mockContext.storeContext).toHaveBeenCalledWith(
        "queued-1",
        "user-1",
        "SYSTEM",
        {
          personaId: "sophie-martin",
          voiceId: "estelle",
        },
      );
      expect(mockHttp.axiosRef.post).toHaveBeenCalledWith(
        "http://ai.local:9000/process/initialization",
        expect.objectContaining({ type: "initialization" }),
      );
      expect(mockWsToken.buildEntrypoint).toHaveBeenCalledWith(
        "queued-1",
        "user-1",
      );
      expect(mockRedis.set).toHaveBeenCalledWith(
        "talkup:sim:ctx:queued-1:ready",
        JSON.stringify({ entrypoint: "wss://ai/ws?token=abc" }),
        "EX",
        expect.any(Number),
      );
      expect(mockRepo.update).toHaveBeenCalledWith(
        { interview_id: "queued-1", status: AiInterviewStatus.QUEUED },
        { status: AiInterviewStatus.ASKED },
      );
      expect(result).toEqual({ entrypoint: "wss://ai/ws?token=abc" });
    });

    it("rejects when the simulation was cancelled during the AI init", async () => {
      mockRepo.update.mockResolvedValueOnce({ affected: 0 });

      await expect(
        service.prepareReadySession(mockInterview, {} as any),
      ).rejects.toThrow(ConflictException);
    });

    it("throws InternalServerErrorException when AI init returns non-200", async () => {
      mockHttp.axiosRef.post.mockResolvedValueOnce({ status: 500 });

      await expect(
        service.prepareReadySession(mockInterview, {} as any),
      ).rejects.toThrow(InternalServerErrorException);
    });

    it("throws InternalServerErrorException when AI init request rejects", async () => {
      mockHttp.axiosRef.post.mockRejectedValueOnce(new Error("ECONNREFUSED"));

      await expect(
        service.prepareReadySession(mockInterview, {} as any),
      ).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe("getReadyPayload", () => {
    it("returns null when no ready key is stored", async () => {
      mockRedis.get.mockResolvedValueOnce(null);
      expect(await service.getReadyPayload("queued-1")).toBeNull();
    });

    it("parses and returns the ready payload", async () => {
      mockRedis.get.mockResolvedValueOnce(
        JSON.stringify({ entrypoint: "wss://x/ws" }),
      );
      expect(await service.getReadyPayload("queued-1")).toEqual({
        entrypoint: "wss://x/ws",
      });
    });
  });

  describe("clearReady", () => {
    it("deletes the ready key", async () => {
      await service.clearReady("queued-1");
      expect(mockRedis.del).toHaveBeenCalledWith(
        "talkup:sim:ctx:queued-1:ready",
      );
    });
  });

  describe("rollbackPreparedSession", () => {
    it("releases slot, deletes context and clears ready key", async () => {
      await service.rollbackPreparedSession("queued-1", "user-1");

      expect(mockCapacity.releaseSlot).toHaveBeenCalledWith(
        "queued-1",
        "user-1",
      );
      expect(mockContext.deleteContext).toHaveBeenCalledWith("queued-1");
      expect(mockRedis.del).toHaveBeenCalledWith(
        "talkup:sim:ctx:queued-1:ready",
      );
    });
  });

  describe("promoteNextFromQueue", () => {
    it("returns null when the queue is empty", async () => {
      mockCapacity.peekQueue.mockResolvedValueOnce(null);

      expect(await service.promoteNextFromQueue()).toBeNull();
    });

    it("takes an id that is no longer QUEUED out of the queue, then goes on", async () => {
      mockCapacity.peekQueue
        .mockResolvedValueOnce("stale-1")
        .mockResolvedValueOnce(null);
      mockRepo.findOne.mockResolvedValueOnce(null);

      expect(await service.promoteNextFromQueue()).toBeNull();
      expect(mockCapacity.removeFromQueue).toHaveBeenCalledWith("stale-1");
      expect(mockCapacity.tryAcquireSlotFromQueue).not.toHaveBeenCalled();
    });

    it("leaves the queue as it is when no slot is free", async () => {
      mockCapacity.tryAcquireSlotFromQueue.mockResolvedValueOnce({
        acquired: false,
        reason: "capacity",
      });

      expect(await service.promoteNextFromQueue()).toBeNull();
      expect(mockCapacity.peekQueue).toHaveBeenCalledTimes(1);
      expect(mockCapacity.removeFromQueue).not.toHaveBeenCalled();
    });

    it("looks at the queue again when another promotion took its head", async () => {
      mockCapacity.peekQueue
        .mockResolvedValueOnce("queued-0")
        .mockResolvedValueOnce("queued-1");
      mockCapacity.tryAcquireSlotFromQueue.mockResolvedValueOnce({
        acquired: false,
        reason: "queue_moved",
      });

      expect(await service.promoteNextFromQueue()).toBe("queued-1");
    });

    it("keeps the interview in the queue when the database does not answer", async () => {
      mockRepo.findOne.mockRejectedValueOnce(new Error("db down"));

      await expect(service.promoteNextFromQueue()).rejects.toThrow("db down");
      expect(mockCapacity.removeFromQueue).not.toHaveBeenCalled();
      expect(mockCapacity.tryAcquireSlotFromQueue).not.toHaveBeenCalled();
    });

    it("promotes the interview and passes persisted jobContext", async () => {
      const spy = jest
        .spyOn(service, "prepareReadySession")
        .mockResolvedValue({ entrypoint: "wss://ai/ws" });

      const promotedId = await service.promoteNextFromQueue();

      expect(promotedId).toBe("queued-1");
      expect(spy).toHaveBeenCalledWith(
        mockInterview,
        expect.objectContaining({
          type: "technical",
          language: "French",
          jobContext: "CV summary and job offer details",
          personaId: "louis-moreau",
        }),
      );
    });

    it("carries the user to the slot, the context and the WebSocket token", async () => {
      await service.promoteNextFromQueue();

      expect(mockCapacity.tryAcquireSlotFromQueue).toHaveBeenCalledWith(
        "queued-1",
        "user-1",
      );
      expect(mockContext.storeContext).toHaveBeenCalledWith(
        "queued-1",
        "user-1",
        "SYSTEM",
        expect.anything(),
      );
      expect(mockWsToken.buildEntrypoint).toHaveBeenCalledWith(
        "queued-1",
        "user-1",
      );
    });

    it("rolls back, marks EXPIRED and continues when prepare fails", async () => {
      mockCapacity.peekQueue
        .mockResolvedValueOnce("queued-1")
        .mockResolvedValueOnce(null);
      mockRepo.findOne.mockResolvedValueOnce(mockInterview);
      jest
        .spyOn(service, "prepareReadySession")
        .mockRejectedValueOnce(new Error("AI down"));
      const rollbackSpy = jest
        .spyOn(service, "rollbackPreparedSession")
        .mockResolvedValue();

      const result = await service.promoteNextFromQueue();

      expect(result).toBeNull();
      expect(rollbackSpy).toHaveBeenCalledWith("queued-1", "user-1");
      expect(mockRepo.update).toHaveBeenCalledWith(
        { interview_id: "queued-1", status: AiInterviewStatus.QUEUED },
        { status: AiInterviewStatus.EXPIRED },
      );
    });

    it("frees the slot of a simulation cancelled meanwhile and promotes the next one", async () => {
      mockCapacity.peekQueue
        .mockResolvedValueOnce("queued-1")
        .mockResolvedValueOnce("queued-2");
      mockRepo.findOne
        .mockResolvedValueOnce(mockInterview)
        .mockResolvedValueOnce({
          ...mockInterview,
          interview_id: "queued-2",
          user_id: "user-2",
        });
      mockRepo.update.mockResolvedValueOnce({ affected: 0 });

      expect(await service.promoteNextFromQueue()).toBe("queued-2");

      expect(mockCapacity.releaseSlot).toHaveBeenCalledTimes(1);
      expect(mockCapacity.releaseSlot).toHaveBeenCalledWith(
        "queued-1",
        "user-1",
      );
    });
  });

  describe("fillFreeSlots", () => {
    it("promotes until nobody can be", async () => {
      const promoteNext = jest
        .spyOn(service, "promoteNextFromQueue")
        .mockResolvedValueOnce("queued-1")
        .mockResolvedValueOnce("queued-2")
        .mockResolvedValueOnce(null);

      await service.fillFreeSlots();

      expect(promoteNext).toHaveBeenCalledTimes(3);
    });
  });

  describe("fillFreeSlotsInBackground", () => {
    it("logs a failure instead of leaving a rejected promise", async () => {
      const logged = jest
        .spyOn(Logger.prototype, "error")
        .mockImplementation(() => undefined);
      mockCapacity.peekQueue.mockRejectedValueOnce(new Error("redis down"));

      service.fillFreeSlotsInBackground();
      await new Promise(setImmediate);

      expect(logged).toHaveBeenCalledWith(
        expect.stringContaining("redis down"),
        expect.any(String),
      );
    });

    it("does not make the caller wait, but makes the shutdown wait", async () => {
      let endPromotion!: (promoted: null) => void;
      jest
        .spyOn(service, "promoteNextFromQueue")
        .mockReturnValueOnce(
          new Promise((resolve) => (endPromotion = resolve)),
        );
      const stopped = jest.fn();

      service.fillFreeSlotsInBackground();
      const stopping = service.onApplicationShutdown().then(stopped);
      await new Promise(setImmediate);
      expect(stopped).not.toHaveBeenCalled();

      endPromotion(null);
      await stopping;
      expect(stopped).toHaveBeenCalled();
    });

    it("ends the preparation in progress at the shutdown and leaves the others in the queue", async () => {
      let failInit!: (error: Error) => void;
      mockHttp.axiosRef.post.mockReturnValueOnce(
        new Promise((_, reject) => (failInit = reject)),
      );

      service.fillFreeSlotsInBackground();
      await new Promise(setImmediate);
      const stopping = service.onApplicationShutdown();
      service.fillFreeSlotsInBackground();
      failInit(new Error("AI down"));
      await stopping;

      expect(mockCapacity.releaseSlot).toHaveBeenCalledTimes(1);
      expect(mockCapacity.peekQueue).toHaveBeenCalledTimes(1);
    });
  });
});
