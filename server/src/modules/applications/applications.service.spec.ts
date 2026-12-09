import {
  BadRequestException,
  InternalServerErrorException,
  NotFoundException,
} from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";
import { Repository, getMetadataArgsStorage } from "typeorm";

jest.mock("groq-sdk", () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({
    chat: {
      completions: { create: (...args: unknown[]) => mockGroqCreate(...args) },
    },
  })),
}));

const mockReadPdfText = jest.fn();
// The PDF reader is mocked; its own spec runs pdf.js on real files.
jest.mock("../../common/utils/pdfText", () => ({
  readPdfText: (...args: unknown[]) => mockReadPdfText(...args),
}));
const mockOcrPdf = jest.fn();
// So is OCR, which its own spec runs with Tesseract.
jest.mock("../../common/utils/pdfOcr", () => ({
  ocrPdf: (...args: unknown[]) => mockOcrPdf(...args),
}));

jest.mock("../../common/utils/JobOfferExtraction", () => ({
  scrapeLinkedin: jest.fn(),
  scrapeAxios: jest.fn(),
}));

import {
  scrapeLinkedin,
  scrapeAxios,
} from "../../common/utils/JobOfferExtraction";
import { ApplicationStatus } from "@common/enums/ApplicationStatus";
import { application } from "@entities/application.entity";
import { user_cv } from "@entities/userCV.entity";
import { ApplicationsService } from "./applications.service";

const mockGroqCreate = jest.fn();
const mockScrapeLinkedin = scrapeLinkedin as jest.Mock;
const mockScrapeAxios = scrapeAxios as jest.Mock;

const validOfferResponse = JSON.stringify({
  job_title: "DevOps Engineer",
  company_name: "Datadog",
  sector: "Tech",
});

const validRoadmapResponse = JSON.stringify({
  match_score: 62,
  summary:
    "Solid backend profile; close the Kubernetes gap before interviewing.",
  topics: [
    {
      title: "Kubernetes fundamentals",
      priority: "HIGH",
      rationale: "Required by the offer, absent from the CV.",
      gap: true,
    },
  ],
  talking_points: [
    {
      mission: "Own the deployment pipeline",
      angle: "You've run GitHub Actions before, so you'd start there.",
    },
  ],
});

describe("ApplicationsService", () => {
  let service: ApplicationsService;
  let applicationRepo: jest.Mocked<Partial<Repository<application>>>;
  let cvRepo: jest.Mocked<Partial<Repository<user_cv>>>;

  beforeEach(async () => {
    mockGroqCreate.mockReset();
    mockScrapeLinkedin.mockReset();
    mockScrapeAxios.mockReset();
    mockReadPdfText.mockReset();
    // By default OCR finds nothing more than the text layer.
    mockOcrPdf.mockReset().mockResolvedValue("");

    applicationRepo = {
      create: jest.fn(
        (v) => v as application,
      ) as unknown as Repository<application>["create"],
      save: jest.fn(
        async (v) => v as application,
      ) as unknown as Repository<application>["save"],
      find: jest.fn(),
      findOne: jest.fn(),
      remove: jest.fn(),
      update: jest.fn(),
    };
    cvRepo = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn(
        (v) => v as user_cv,
      ) as unknown as Repository<user_cv>["create"],
      save: jest.fn(
        async (v) => v as user_cv,
      ) as unknown as Repository<user_cv>["save"],
      update: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ApplicationsService,
        { provide: getRepositoryToken(application), useValue: applicationRepo },
        { provide: getRepositoryToken(user_cv), useValue: cvRepo },
      ],
    }).compile();

    service = module.get(ApplicationsService);
  });

  describe("create", () => {
    it("rejects a malformed URL", async () => {
      await expect(
        service.create("u1", { url: "not-a-url" }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("rejects an unsafe URL target", async () => {
      await expect(
        service.create("u1", { url: "http://127.0.0.1/admin" }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("rejects when the page yields no content", async () => {
      mockScrapeAxios.mockResolvedValue("");
      await expect(
        service.create("u1", { url: "https://example.com/job" }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("creates an application with extracted offer and no CV snapshot", async () => {
      mockScrapeAxios.mockResolvedValue("some job offer text");
      mockGroqCreate.mockResolvedValue({
        choices: [{ message: { content: validOfferResponse } }],
      });

      const row = await service.create("u1", {
        url: "https://example.com/job",
      });

      expect(row.user_id).toBe("u1");
      expect(row.company_name).toBe("Datadog");
      expect(row.job_title).toBe("DevOps Engineer");
      expect(row.status).toBe(ApplicationStatus.SENT);
      expect(row.offer_url).toBe("https://example.com/job");
      expect(row.offer_details?.sector).toBe("Tech");
      expect(row.cv_details).toBeNull();
      expect(applicationRepo.save).toHaveBeenCalled();
    });

    it("snapshots the profile CV into cv_details when one exists", async () => {
      cvRepo.findOne = jest.fn().mockResolvedValue({
        desired_job: "SRE",
        resume: "profile",
        experiences: [],
        education: [],
        technical_skills: ["docker"],
        languages: [],
      });
      mockScrapeAxios.mockResolvedValue("text");
      mockGroqCreate.mockResolvedValue({
        choices: [{ message: { content: validOfferResponse } }],
      });

      const row = await service.create("u1", {
        url: "https://example.com/job",
      });

      expect(row.cv_details).toEqual({
        desired_job: "SRE",
        resume: "profile",
        experiences: [],
        education: [],
        technical_skills: ["docker"],
        languages: [],
      });
    });

    it("reuses a duplicate URL without re-scraping but refreshes CV and interview date", async () => {
      const existing = {
        application_id: "a1",
        user_id: "u1",
        offer_url: "https://example.com/job",
        interview_at: null,
        cv_details: { desired_job: "old role" },
      } as unknown as application;
      applicationRepo.findOne = jest.fn().mockResolvedValue(existing);
      cvRepo.findOne = jest.fn().mockResolvedValue({
        desired_job: "new role",
        resume: "r",
        experiences: [],
        education: [],
        technical_skills: [],
        languages: [],
      });

      const row = await service.create("u1", {
        url: "https://example.com/job",
        interviewAt: "2026-07-15T00:00:00.000Z",
      });

      // No scrape / LLM cost on a dedup hit.
      expect(mockScrapeAxios).not.toHaveBeenCalled();
      expect(mockScrapeLinkedin).not.toHaveBeenCalled();
      // But the stale snapshot and interview date are refreshed and saved.
      expect(row.cv_details).toEqual(
        expect.objectContaining({ desired_job: "new role" }),
      );
      expect(row.interview_at).toEqual(new Date("2026-07-15T00:00:00.000Z"));
      // Only the refreshed columns are written, not the whole (stale) row.
      expect(applicationRepo.update).toHaveBeenCalledWith(
        { application_id: existing.application_id },
        expect.objectContaining({
          cv_details: expect.objectContaining({ desired_job: "new role" }),
          interview_at: new Date("2026-07-15T00:00:00.000Z"),
        }),
      );
      expect(applicationRepo.save).not.toHaveBeenCalled();
    });

    it("dedups on the canonical url, ignoring tracking params, and stores the canonical form", async () => {
      // No existing row: the create path runs and must persist the canonical url.
      applicationRepo.findOne = jest.fn().mockResolvedValue(null);
      mockScrapeLinkedin.mockResolvedValue("linkedin job text");
      mockGroqCreate.mockResolvedValue({
        choices: [{ message: { content: validOfferResponse } }],
      });

      const row = await service.create("u1", {
        url: "https://www.linkedin.com/jobs/view/123?trackingId=abc&refId=xyz",
      });

      // Dedup lookup uses the stripped url...
      expect(applicationRepo.findOne).toHaveBeenCalledWith({
        where: {
          user_id: "u1",
          offer_url: "https://www.linkedin.com/jobs/view/123",
        },
      });
      // ...and the stored row keeps the canonical url so future analyses dedup.
      expect(row.offer_url).toBe("https://www.linkedin.com/jobs/view/123");
    });

    it("keeps two different postings on the same board distinct", async () => {
      // Regression: job boards that carry the posting id in the query string
      // (Indeed `jk`, LinkedIn `currentJobId`, ...) used to canonicalize to one
      // key, so the SECOND application silently returned the first one.
      applicationRepo.findOne = jest.fn().mockResolvedValue(null);
      mockScrapeAxios.mockResolvedValue("some job offer text");
      mockGroqCreate.mockResolvedValue({
        choices: [{ message: { content: validOfferResponse } }],
      });

      const first = await service.create("u1", {
        url: "https://fr.indeed.com/viewjob?jk=aaa&from=serp",
      });
      const second = await service.create("u1", {
        url: "https://fr.indeed.com/viewjob?jk=bbb&from=serp",
      });

      expect(first.offer_url).toBe("https://fr.indeed.com/viewjob?jk=aaa");
      expect(second.offer_url).toBe("https://fr.indeed.com/viewjob?jk=bbb");
      expect(first.offer_url).not.toBe(second.offer_url);
    });

    it("reuses the stored row when only per-visit params differ", async () => {
      // The dedup *hit* side of the same regression: second visit to ONE Indeed
      // posting, carrying a fresh `tk` token and campaign params. Must return
      // the existing row instead of paying for another scrape + LLM call.
      const existing = {
        application_id: "a1",
        user_id: "u1",
        offer_url: "https://fr.indeed.com/viewjob?jk=aaa",
        interview_at: null,
      } as unknown as application;
      applicationRepo.findOne = jest.fn(
        async ({ where }: { where: { offer_url: string } }) =>
          where.offer_url === existing.offer_url ? existing : null,
      ) as unknown as Repository<application>["findOne"];

      const row = await service.create("u1", {
        url: "https://fr.indeed.com/viewjob?jk=aaa&tk=1izzzz&utm_source=google&from=serp",
      });

      expect(row).toBe(existing);
      expect(mockScrapeAxios).not.toHaveBeenCalled();
      expect(mockScrapeLinkedin).not.toHaveBeenCalled();
      expect(mockGroqCreate).not.toHaveBeenCalled();
    });

    it("leaves the interview date untouched on dedup when none is provided", async () => {
      const existing = {
        application_id: "a1",
        user_id: "u1",
        offer_url: "https://example.com/job",
        interview_at: new Date("2026-01-01T00:00:00.000Z"),
      } as unknown as application;
      applicationRepo.findOne = jest.fn().mockResolvedValue(existing);

      const row = await service.create("u1", {
        url: "https://example.com/job",
      });

      expect(row.interview_at).toEqual(new Date("2026-01-01T00:00:00.000Z"));
    });

    it("rejects a request with neither an offer link nor an offer PDF", async () => {
      await expect(service.create("u1", {})).rejects.toMatchObject({
        response: expect.objectContaining({ field: "offer" }),
      });
    });

    it("rejects a request with both an offer link and an offer PDF", async () => {
      await expect(
        service.create("u1", {
          url: "https://example.com/job",
          offerPdf: { buffer: Buffer.from("x") },
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ field: "offer" }),
      });
    });

    it("tags an unreadable offer page with the offer field", async () => {
      mockScrapeAxios.mockResolvedValue("");
      await expect(
        service.create("u1", { url: "https://example.com/job" }),
      ).rejects.toMatchObject({
        message: expect.stringContaining("Could not extract content"),
        response: expect.objectContaining({ field: "offer" }),
      });
    });

    it("creates an application from an offer PDF, without a url", async () => {
      mockReadPdfText.mockResolvedValue(
        "Backend engineer at Qonto. ".repeat(10),
      );
      mockGroqCreate.mockResolvedValue({
        choices: [{ message: { content: validOfferResponse } }],
      });

      const row = await service.create("u1", {
        offerPdf: { buffer: Buffer.from("%PDF") },
      });

      expect(row.offer_url).toBeNull();
      expect(row.company_name).toBe("Datadog");
      // No url means no dedup lookup.
      expect(applicationRepo.findOne).not.toHaveBeenCalled();
    });

    it("reads a scanned offer PDF by OCR", async () => {
      mockReadPdfText.mockResolvedValue("");
      mockOcrPdf.mockResolvedValue("Backend engineer at Qonto. ".repeat(10));
      mockGroqCreate.mockResolvedValue({
        choices: [{ message: { content: validOfferResponse } }],
      });

      const row = await service.create("u1", {
        offerPdf: { buffer: Buffer.from("%PDF") },
      });

      expect(row.company_name).toBe("Datadog");
      expect(mockOcrPdf).toHaveBeenCalledTimes(1);
    });

    it("rejects an offer PDF without enough text, tagged with the offer field", async () => {
      mockReadPdfText.mockResolvedValue("short");
      await expect(
        service.create("u1", { offerPdf: { buffer: Buffer.from("%PDF") } }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ field: "offer" }),
      });
      expect(mockGroqCreate).not.toHaveBeenCalled();
    });

    it("rejects an offer file that is not a PDF, tagged with the offer field", async () => {
      mockReadPdfText.mockRejectedValue(new Error("Invalid PDF structure"));
      await expect(
        service.create("u1", { offerPdf: { buffer: Buffer.from("nope") } }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ field: "offer" }),
      });
    });

    describe("with a new CV", () => {
      const cvJson = JSON.stringify({
        desired_job: "Backend developer",
        resume: "Go and Postgres",
        experiences: [],
        education: [],
        technical_skills: ["go"],
        languages: [],
      });

      beforeEach(() => {
        mockScrapeAxios.mockResolvedValue("some job offer text");
        mockReadPdfText.mockResolvedValue(
          "Camille, backend developer. ".repeat(10),
        );
        // First LLM call reads the offer, the second reads the CV.
        mockGroqCreate
          .mockResolvedValueOnce({
            choices: [{ message: { content: validOfferResponse } }],
          })
          .mockResolvedValueOnce({
            choices: [{ message: { content: cvJson } }],
          });
      });

      it("snapshots the new CV without touching the profile by default", async () => {
        const row = await service.create("u1", {
          url: "https://example.com/job",
          cvPdf: { buffer: Buffer.from("%PDF") },
        });

        expect(row.cv_details).toEqual(
          expect.objectContaining({ desired_job: "Backend developer" }),
        );
        expect(cvRepo.save).not.toHaveBeenCalled();
      });

      it("saves the new CV to the profile when asked", async () => {
        await service.create("u1", {
          url: "https://example.com/job",
          cvPdf: { buffer: Buffer.from("%PDF") },
          saveCv: true,
        });

        expect(cvRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            user_id: "u1",
            desired_job: "Backend developer",
          }),
        );
        expect(cvRepo.save).toHaveBeenCalled();
      });

      it("updates the existing profile CV in place when asked", async () => {
        const saved = {
          cv_id: "c1",
          user_id: "u1",
          desired_job: "old",
        } as user_cv;
        cvRepo.findOne = jest.fn().mockResolvedValue(saved);

        await service.create("u1", {
          url: "https://example.com/job",
          cvPdf: { buffer: Buffer.from("%PDF") },
          saveCv: true,
        });

        expect(cvRepo.update).toHaveBeenCalledWith(
          { user_id: "u1" },
          expect.objectContaining({ desired_job: "Backend developer" }),
        );
        expect(cvRepo.save).not.toHaveBeenCalled();
      });

      it("still returns the application when the profile CV cannot be saved", async () => {
        cvRepo.save = jest.fn().mockRejectedValue(new Error("db down"));

        const row = await service.create("u1", {
          url: "https://example.com/job",
          cvPdf: { buffer: Buffer.from("%PDF") },
          saveCv: true,
        });

        expect(row.cv_details).toEqual(
          expect.objectContaining({ desired_job: "Backend developer" }),
        );
        expect(applicationRepo.save).toHaveBeenCalled();
      });

      it("leaves the profile untouched when the application cannot be saved", async () => {
        applicationRepo.save = jest
          .fn()
          .mockRejectedValue(new Error("db down"));

        await expect(
          service.create("u1", {
            url: "https://example.com/job",
            cvPdf: { buffer: Buffer.from("%PDF") },
            saveCv: true,
          }),
        ).rejects.toThrow("db down");
        expect(cvRepo.save).not.toHaveBeenCalled();
        expect(cvRepo.update).not.toHaveBeenCalled();
      });

      it("writes nothing when the offer fails", async () => {
        mockScrapeAxios.mockResolvedValue("");
        await expect(
          service.create("u1", {
            url: "https://example.com/job",
            cvPdf: { buffer: Buffer.from("%PDF") },
            saveCv: true,
          }),
        ).rejects.toBeInstanceOf(BadRequestException);

        expect(cvRepo.save).not.toHaveBeenCalled();
        expect(applicationRepo.save).not.toHaveBeenCalled();
      });

      it("tags an unreadable CV with the cv field and writes nothing", async () => {
        mockGroqCreate.mockReset();
        mockGroqCreate.mockResolvedValue({
          choices: [{ message: { content: validOfferResponse } }],
        });
        mockReadPdfText.mockResolvedValue("cv");

        await expect(
          service.create("u1", {
            url: "https://example.com/job",
            cvPdf: { buffer: Buffer.from("%PDF") },
            saveCv: true,
          }),
        ).rejects.toMatchObject({
          response: expect.objectContaining({ field: "cv" }),
        });
        expect(cvRepo.save).not.toHaveBeenCalled();
        expect(applicationRepo.save).not.toHaveBeenCalled();
      });

      it("uses the new CV on a dedup hit too", async () => {
        const existing = {
          application_id: "a1",
          user_id: "u1",
          offer_url: "https://example.com/job",
          interview_at: null,
        } as unknown as application;
        applicationRepo.findOne = jest.fn().mockResolvedValue(existing);
        mockGroqCreate.mockReset();
        mockGroqCreate.mockResolvedValue({
          choices: [{ message: { content: cvJson } }],
        });

        const row = await service.create("u1", {
          url: "https://example.com/job",
          cvPdf: { buffer: Buffer.from("%PDF") },
        });

        expect(row.cv_details).toEqual(
          expect.objectContaining({ desired_job: "Backend developer" }),
        );
      });

      it("drops the cached roadmap when a dedup hit gets another CV", async () => {
        const existing = {
          application_id: "a1",
          user_id: "u1",
          offer_url: "https://example.com/job",
          interview_at: null,
          cv_details: { desired_job: "Designer" },
          roadmap: { topics: [] },
        } as unknown as application;
        applicationRepo.findOne = jest.fn().mockResolvedValue(existing);
        mockGroqCreate.mockReset();
        mockGroqCreate.mockResolvedValue({
          choices: [{ message: { content: cvJson } }],
        });

        const row = await service.create("u1", {
          url: "https://example.com/job",
          cvPdf: { buffer: Buffer.from("%PDF") },
        });

        expect(row.roadmap).toBeNull();
      });
    });

    it("keeps the cached roadmap when a dedup hit has the same CV", async () => {
      const roadmap = { topics: [] };
      const profileCv = {
        desired_job: "Backend developer",
        resume: "Go and Postgres",
        experiences: [{ title: "Dev", company: "Acme" }],
        education: [],
        technical_skills: ["go"],
        languages: ["en"],
      };
      // Same content, keys in another order: still the same CV.
      const stored = {
        languages: ["en"],
        technical_skills: ["go"],
        education: [],
        experiences: [{ company: "Acme", title: "Dev" }],
        resume: "Go and Postgres",
        desired_job: "Backend developer",
      };
      cvRepo.findOne = jest
        .fn()
        .mockResolvedValue({ user_id: "u1", ...profileCv });
      const existing = {
        application_id: "a1",
        user_id: "u1",
        offer_url: "https://example.com/job",
        interview_at: null,
        cv_details: stored,
        roadmap,
      } as unknown as application;
      applicationRepo.findOne = jest.fn().mockResolvedValue(existing);

      const row = await service.create("u1", {
        url: "https://example.com/job",
      });

      expect(row.roadmap).toBe(roadmap);
    });

    it("lets a non-400 error through untagged", async () => {
      mockScrapeAxios.mockRejectedValue(new Error("network down"));
      await expect(
        service.create("u1", { url: "https://example.com/job" }),
      ).rejects.toThrow("network down");
    });

    it("prefers the LinkedIn scraper for linkedin job URLs", async () => {
      mockScrapeLinkedin.mockResolvedValue("linkedin text");
      mockGroqCreate.mockResolvedValue({
        choices: [{ message: { content: validOfferResponse } }],
      });

      await service.create("u1", {
        url: "https://www.linkedin.com/jobs/view/123",
      });

      expect(mockScrapeLinkedin).toHaveBeenCalled();
      expect(mockScrapeAxios).not.toHaveBeenCalled();
    });
  });

  describe("listForUser", () => {
    it("lists the user's applications sorted by updated_at desc", async () => {
      const rows = [{ application_id: "a1" }] as application[];
      applicationRepo.find = jest.fn().mockResolvedValue(rows);

      await expect(service.listForUser("u1")).resolves.toBe(rows);
      expect(applicationRepo.find).toHaveBeenCalledWith({
        where: { user_id: "u1" },
        order: { updated_at: "DESC" },
      });
    });
  });

  describe("updateApplication", () => {
    it("updates the status of an owned application", async () => {
      const row = {
        application_id: "a1",
        user_id: "u1",
        status: ApplicationStatus.SENT,
      } as application;
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);

      const updated = await service.updateApplication("u1", "a1", {
        status: ApplicationStatus.INTERVIEW,
      });

      expect(applicationRepo.findOne).toHaveBeenCalledWith({
        where: { application_id: "a1", user_id: "u1" },
      });
      expect(updated.status).toBe(ApplicationStatus.INTERVIEW);
      expect(applicationRepo.save).toHaveBeenCalledWith(row);
    });

    it("sets the interview date and can clear it", async () => {
      const row = {
        application_id: "a1",
        user_id: "u1",
        status: ApplicationStatus.SENT,
        interview_at: null,
      } as application;
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);

      const set = await service.updateApplication("u1", "a1", {
        interviewAt: "2026-07-15T14:00:00.000Z",
      });
      expect(set.interview_at).toEqual(new Date("2026-07-15T14:00:00.000Z"));

      const cleared = await service.updateApplication("u1", "a1", {
        interviewAt: null,
      });
      expect(cleared.interview_at).toBeNull();
    });

    it("throws NotFound for an application owned by someone else", async () => {
      applicationRepo.findOne = jest.fn().mockResolvedValue(null);
      await expect(
        service.updateApplication("u1", "a1", {
          status: ApplicationStatus.ACCEPTED,
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe("remove", () => {
    it("removes an owned application", async () => {
      const row = { application_id: "a1", user_id: "u1" } as application;
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);

      await service.remove("u1", "a1");
      expect(applicationRepo.remove).toHaveBeenCalledWith(row);
    });

    it("throws NotFound for an unknown application", async () => {
      applicationRepo.findOne = jest.fn().mockResolvedValue(null);
      await expect(service.remove("u1", "nope")).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe("ensureCvSnapshot", () => {
    it("returns the application unchanged when cv_details is already populated", async () => {
      const row = {
        application_id: "a1",
        user_id: "u1",
        cv_details: { resume: "Existing CV" },
      } as application;
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);

      const result = await service.ensureCvSnapshot("u1", "a1");

      expect(result).toBe(row);
      expect(applicationRepo.save).not.toHaveBeenCalled();
      expect(cvRepo.findOne).not.toHaveBeenCalled();
    });

    it("backfills when cv_details holds only placeholder entries", async () => {
      const row = {
        application_id: "a1",
        user_id: "u1",
        cv_details: {
          desired_job: "   ",
          resume: "",
          experiences: [{}],
          technical_skills: [""],
        },
      } as unknown as application;
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);
      cvRepo.findOne = jest.fn().mockResolvedValue({
        user_id: "u1",
        resume: "Profil réel",
        technical_skills: ["React"],
      });

      const result = await service.ensureCvSnapshot("u1", "a1");

      expect(result.cv_details).toEqual(
        expect.objectContaining({ resume: "Profil réel" }),
      );
      expect(applicationRepo.save).toHaveBeenCalled();
    });

    it("backfills cv_details from the profile CV when the snapshot is missing", async () => {
      const row = {
        application_id: "a1",
        user_id: "u1",
        cv_details: null,
      } as application;
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);
      cvRepo.findOne = jest.fn().mockResolvedValue({
        user_id: "u1",
        resume: "Profil actuel",
        technical_skills: ["React"],
      });

      const result = await service.ensureCvSnapshot("u1", "a1");

      expect(result.cv_details).toEqual({
        desired_job: undefined,
        resume: "Profil actuel",
        experiences: undefined,
        education: undefined,
        technical_skills: ["React"],
        languages: undefined,
      });
      expect(applicationRepo.save).toHaveBeenCalled();
    });

    it("returns the row without saving when there is no profile CV", async () => {
      const row = {
        application_id: "a1",
        user_id: "u1",
        cv_details: null,
      } as application;
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);
      cvRepo.findOne = jest.fn().mockResolvedValue(null);

      const result = await service.ensureCvSnapshot("u1", "a1");

      expect(result).toBe(row);
      expect(applicationRepo.save).not.toHaveBeenCalled();
    });

    it("returns the row without saving when the profile CV is empty", async () => {
      const row = {
        application_id: "a1",
        user_id: "u1",
        cv_details: null,
      } as application;
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);
      cvRepo.findOne = jest.fn().mockResolvedValue({
        user_id: "u1",
        desired_job: null,
        resume: null,
        experiences: [],
        education: [],
        technical_skills: [],
        languages: [],
      });

      const result = await service.ensureCvSnapshot("u1", "a1");

      expect(result).toBe(row);
      expect(applicationRepo.save).not.toHaveBeenCalled();
    });
  });

  describe("findOwnedForRead", () => {
    it("returns the application as stored when it has a CV snapshot", async () => {
      const row = {
        application_id: "a1",
        user_id: "u1",
        cv_details: { resume: "Existing CV" },
      } as application;
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);

      const result = await service.findOwnedForRead("u1", "a1");

      expect(applicationRepo.findOne).toHaveBeenCalledWith({
        where: { application_id: "a1", user_id: "u1" },
      });
      expect(result).toBe(row);
      expect(cvRepo.findOne).not.toHaveBeenCalled();
      expect(applicationRepo.save).not.toHaveBeenCalled();
    });

    it("falls back to the profile CV without saving it", async () => {
      applicationRepo.findOne = jest.fn().mockResolvedValue({
        application_id: "a1",
        user_id: "u1",
        cv_details: null,
      } as application);
      cvRepo.findOne = jest.fn().mockResolvedValue({
        user_id: "u1",
        resume: "Profil réel",
        technical_skills: ["React"],
      });

      const result = await service.findOwnedForRead("u1", "a1");

      expect(result.cv_details).toEqual(
        expect.objectContaining({ resume: "Profil réel" }),
      );
      expect(applicationRepo.save).not.toHaveBeenCalled();
      expect(applicationRepo.update).not.toHaveBeenCalled();
    });

    it("leaves the CV empty when the profile has none worth reading", async () => {
      applicationRepo.findOne = jest.fn().mockResolvedValue({
        application_id: "a1",
        user_id: "u1",
        cv_details: null,
      } as application);
      cvRepo.findOne = jest.fn().mockResolvedValue({ user_id: "u1" });

      const result = await service.findOwnedForRead("u1", "a1");

      expect(result.cv_details).toBeNull();
      expect(applicationRepo.save).not.toHaveBeenCalled();
    });

    it("answers 404 for an application that is missing or someone else's", async () => {
      applicationRepo.findOne = jest.fn().mockResolvedValue(null);

      await expect(service.findOwnedForRead("u1", "a1")).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe("getRoadmap", () => {
    const ownedRow = () =>
      ({
        application_id: "a1",
        user_id: "u1",
        offer_details: { job_title: "SRE", required_skills: ["kubernetes"] },
        cv_details: { desired_job: "Backend dev", technical_skills: ["node"] },
        roadmap: null,
      }) as unknown as application;

    it("returns the cached roadmap without calling Groq", async () => {
      const row = ownedRow();
      row.roadmap = {
        match_score: 80,
        summary: "cached",
        topics: [],
        talking_points: [],
      };
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);

      const result = await service.getRoadmap("u1", "a1");

      expect(result).toEqual({
        match_score: 80,
        summary: "cached",
        topics: [],
        talking_points: [],
      });
      expect(mockGroqCreate).not.toHaveBeenCalled();
      expect(applicationRepo.save).not.toHaveBeenCalled();
    });

    it("returns an empty roadmap without Groq when offer and cv are both null", async () => {
      const row = ownedRow();
      row.offer_details = null;
      row.cv_details = null;
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);

      const result = await service.getRoadmap("u1", "a1");

      expect(result).toEqual({
        match_score: 0,
        summary: "",
        topics: [],
        talking_points: [],
      });
      expect(mockGroqCreate).not.toHaveBeenCalled();
      expect(applicationRepo.save).not.toHaveBeenCalled();
    });

    it("generates, persists and returns the roadmap on first call", async () => {
      const row = ownedRow();
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);
      mockGroqCreate.mockResolvedValue({
        choices: [{ message: { content: validRoadmapResponse } }],
      });

      const result = await service.getRoadmap("u1", "a1");

      expect(result.match_score).toBe(62);
      expect(result.topics).toHaveLength(1);
      expect(result.topics[0].priority).toBe("HIGH");
      expect(row.roadmap).toEqual(result);
      expect(applicationRepo.save).toHaveBeenCalledWith(row);
    });

    it("coalesces concurrent cache-miss generations into one Groq call", async () => {
      const row = ownedRow();
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);
      let resolveGroq: (v: unknown) => void = () => {};
      mockGroqCreate.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveGroq = resolve;
          }),
      );

      // Fire three concurrent gets for the same row before the LLM resolves.
      const p1 = service.getRoadmap("u1", "a1");
      const p2 = service.getRoadmap("u1", "a1");
      const p3 = service.getRoadmap("u1", "a1");
      // Let all three get past `findOwnedRaw` and register/await the in-flight
      // promise before we resolve the single Groq call.
      await new Promise((resolve) => setImmediate(resolve));
      resolveGroq({
        choices: [{ message: { content: validRoadmapResponse } }],
      });
      const [r1, r2, r3] = await Promise.all([p1, p2, p3]);

      // One shared generation: a single Groq call and a single save.
      expect(mockGroqCreate).toHaveBeenCalledTimes(1);
      expect(applicationRepo.save).toHaveBeenCalledTimes(1);
      expect(r1).toEqual(r2);
      expect(r2).toEqual(r3);
    });

    it("clears the in-flight lock so a later generation runs fresh", async () => {
      const row = ownedRow();
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);
      mockGroqCreate.mockResolvedValue({
        choices: [{ message: { content: validRoadmapResponse } }],
      });

      await service.regenerateRoadmap("u1", "a1");
      await service.regenerateRoadmap("u1", "a1");

      // Two sequential regenerations = two calls (lock cleared between them).
      expect(mockGroqCreate).toHaveBeenCalledTimes(2);
    });

    it("defaults a non-number match_score (e.g. an array) to 0", async () => {
      const row = ownedRow();
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);
      mockGroqCreate.mockResolvedValue({
        choices: [
          {
            message: {
              content: JSON.stringify({
                match_score: [50],
                summary: "s",
                topics: [],
              }),
            },
          },
        ],
      });

      const result = await service.getRoadmap("u1", "a1");

      // Number([50]) === 50 would pass Number.isFinite; the typeof guard rejects
      // it and falls back to 0 instead of trusting a coerced array.
      expect(result.match_score).toBe(0);
    });

    it("keeps well-formed talking points from the LLM", async () => {
      const row = ownedRow();
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);
      mockGroqCreate.mockResolvedValue({
        choices: [{ message: { content: validRoadmapResponse } }],
      });

      const result = await service.getRoadmap("u1", "a1");

      expect(result.talking_points).toEqual([
        {
          mission: "Own the deployment pipeline",
          angle: "You've run GitHub Actions before, so you'd start there.",
        },
      ]);
    });

    it("drops talking points the LLM left blank", async () => {
      const row = ownedRow();
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);
      mockGroqCreate.mockResolvedValue({
        choices: [
          {
            message: {
              content: JSON.stringify({
                match_score: 50,
                summary: "s",
                topics: [],
                talking_points: [
                  { mission: "Real mission", angle: "You'd do X." },
                  { mission: "", angle: "orphan angle" },
                  { mission: "orphan mission", angle: "" },
                  "not-an-object",
                ],
              }),
            },
          },
        ],
      });

      const result = await service.getRoadmap("u1", "a1");

      expect(result.talking_points).toEqual([
        { mission: "Real mission", angle: "You'd do X." },
      ]);
    });

    it("defaults talking_points to [] when the LLM omits the field", async () => {
      const row = ownedRow();
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);
      mockGroqCreate.mockResolvedValue({
        choices: [
          {
            message: {
              content: JSON.stringify({
                match_score: 50,
                summary: "s",
                topics: [],
              }),
            },
          },
        ],
      });

      const result = await service.getRoadmap("u1", "a1");

      expect(result.talking_points).toEqual([]);
    });

    it("sends both the offer and the cv to the LLM prompt", async () => {
      const row = ownedRow();
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);
      mockGroqCreate.mockResolvedValue({
        choices: [{ message: { content: validRoadmapResponse } }],
      });

      await service.getRoadmap("u1", "a1");

      const callArg = mockGroqCreate.mock.calls[0][0] as {
        messages: { content: string }[];
      };
      const prompt = callArg.messages[0].content;
      expect(prompt).toContain('"required_skills":["kubernetes"]');
      expect(prompt).toContain('"technical_skills":["node"]');
    });

    it("instructs the LLM to address the reader in the second person", async () => {
      const row = ownedRow();
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);
      mockGroqCreate.mockResolvedValue({
        choices: [{ message: { content: validRoadmapResponse } }],
      });

      await service.getRoadmap("u1", "a1");

      const callArg = mockGroqCreate.mock.calls[0][0] as {
        messages: { content: string }[];
      };
      const prompt = callArg.messages[0].content;
      // User-facing copy must be "you"/"your", never "the candidate".
      expect(prompt).toContain("SECOND PERSON");
      expect(prompt).toContain('Never write "the candidate"');
    });

    it("instructs the LLM to build CV-grounded talking points from the offer missions", async () => {
      const row = ownedRow();
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);
      mockGroqCreate.mockResolvedValue({
        choices: [{ message: { content: validRoadmapResponse } }],
      });

      await service.getRoadmap("u1", "a1");

      const callArg = mockGroqCreate.mock.calls[0][0] as {
        messages: { content: string }[];
      };
      const prompt = callArg.messages[0].content;
      expect(prompt).toContain('"talking_points"');
      expect(prompt).toContain('the offer\'s "missions"');
      expect(prompt).toContain(
        "draw on a concrete skill or experience from YOUR CV",
      );
      expect(prompt).toContain('return "talking_points": []');
    });

    it("clamps an out-of-range match_score into 0-100", async () => {
      const row = ownedRow();
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);
      mockGroqCreate.mockResolvedValue({
        choices: [
          {
            message: {
              content: JSON.stringify({
                match_score: 250,
                summary: "s",
                topics: [],
              }),
            },
          },
        ],
      });

      const result = await service.getRoadmap("u1", "a1");

      expect(result.match_score).toBe(100);
    });

    it("normalizes a malformed payload (bad score, missing summary and topics)", async () => {
      const row = ownedRow();
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);
      mockGroqCreate.mockResolvedValue({
        choices: [
          { message: { content: JSON.stringify({ match_score: "high" }) } },
        ],
      });

      const result = await service.getRoadmap("u1", "a1");

      expect(result).toEqual({
        match_score: 0,
        summary: "",
        topics: [],
        talking_points: [],
      });
    });

    it("sanitizes a malformed topic instead of persisting it as-is", async () => {
      const row = ownedRow();
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);
      mockGroqCreate.mockResolvedValue({
        choices: [
          {
            message: {
              content: JSON.stringify({
                match_score: 50,
                summary: "s",
                topics: [
                  {
                    title: 123,
                    priority: "URGENT",
                    rationale: null,
                    gap: "yes",
                  },
                ],
              }),
            },
          },
        ],
      });

      const result = await service.getRoadmap("u1", "a1");

      expect(result.topics).toEqual([
        { title: "123", priority: "LOW", rationale: "", gap: true },
      ]);
      expect(row.roadmap).toEqual(result);
      expect(applicationRepo.save).toHaveBeenCalledWith(row);
    });

    it("throws NotFound for an application owned by someone else", async () => {
      applicationRepo.findOne = jest.fn().mockResolvedValue(null);

      await expect(service.getRoadmap("u1", "a1")).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(mockGroqCreate).not.toHaveBeenCalled();
    });

    it("propagates a Groq failure without persisting a half-written roadmap", async () => {
      const row = ownedRow();
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);
      mockGroqCreate.mockResolvedValue({
        choices: [{ message: { content: "not json {{" } }],
      });

      await expect(service.getRoadmap("u1", "a1")).rejects.toBeInstanceOf(
        InternalServerErrorException,
      );
      expect(applicationRepo.save).not.toHaveBeenCalled();
      expect(row.roadmap).toBeNull();
    });
  });

  describe("regenerateRoadmap", () => {
    it("always calls Groq and overwrites the cached roadmap", async () => {
      const row = {
        application_id: "a1",
        user_id: "u1",
        offer_details: { job_title: "SRE" },
        cv_details: null,
        roadmap: { match_score: 10, summary: "stale", topics: [] },
      } as unknown as application;
      applicationRepo.findOne = jest.fn().mockResolvedValue(row);
      mockGroqCreate.mockResolvedValue({
        choices: [{ message: { content: validRoadmapResponse } }],
      });

      const result = await service.regenerateRoadmap("u1", "a1");

      expect(mockGroqCreate).toHaveBeenCalledTimes(1);
      expect(result.summary).toBe(
        "Solid backend profile; close the Kubernetes gap before interviewing.",
      );
      expect(row.roadmap).toEqual(result);
      expect(applicationRepo.save).toHaveBeenCalledWith(row);
    });

    it("throws NotFound for an unknown application", async () => {
      applicationRepo.findOne = jest.fn().mockResolvedValue(null);

      await expect(
        service.regenerateRoadmap("u1", "nope"),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(mockGroqCreate).not.toHaveBeenCalled();
    });
  });
});

describe("application entity roadmap column", () => {
  it("registers a nullable json roadmap column on the application entity", () => {
    const column = getMetadataArgsStorage().columns.find(
      (col) => col.target === application && col.propertyName === "roadmap",
    );
    expect(column).toBeDefined();
    expect(column?.options.type).toBe("json");
    expect(column?.options.nullable).toBe(true);
  });
});
