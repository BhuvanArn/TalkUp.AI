import type { application } from "@entities/application.entity";
import type { user_cv } from "@entities/userCV.entity";

import {
  applicationLabel,
  companyOf,
  formatApplicationContext,
  formatApplicationsListContext,
  formatOfferContext,
  formatProfileCvContext,
  jobTitleOf,
  labelCompanyOf,
  TALI_APPLICATION_CONTEXT_CHARS,
} from "./tali-context.formatters";

const app = (patch: Partial<application> = {}) =>
  ({
    application_id: "a1",
    company_name: "Qonto",
    job_title: "Product Manager",
    offer_url: null,
    offer_details: { missions: ["Ship the roadmap"], required_skills: ["SQL"] },
    cv_details: { resume: "Five years in product" },
    roadmap: null,
    ...patch,
  }) as unknown as application;

describe("Tali context formatters", () => {
  describe("formatApplicationsListContext", () => {
    it("lists each application with its id, job, status and dates", () => {
      const text = formatApplicationsListContext(
        [
          app({
            status: "interview" as any,
            interview_at: new Date("2026-12-20T09:00:00.000Z"),
            applied_at: new Date("2026-12-01T09:00:00.000Z"),
          }),
          app({
            application_id: "a2",
            company_name: null as any,
            job_title: null as any,
            offer_details: null,
            status: "sent" as any,
            interview_at: null,
            applied_at: "not a date" as any,
          }),
        ],
        "Europe/Paris",
        undefined,
        new Date("2026-12-14T09:00:00.000Z"),
      );

      expect(text).toContain("Applications (2");
      expect(text).toContain(
        "- id: a1 | Product Manager — Qonto | status: interview | interview: Sun 20 Dec 2026, 10:00 (Europe/Paris, GMT+1) (upcoming) | applied: Tue 1 Dec 2026, 10:00 (Europe/Paris, GMT+1)",
      );
      expect(text).toContain("- id: a2 | untitled | status: sent");
      expect(text).not.toContain("not a date");
    });

    it("says an interview is past once its time has gone by", () => {
      const at = new Date("2026-12-03T09:00:00.000Z");
      const list = (now: Date) =>
        formatApplicationsListContext(
          [app({ interview_at: at, applied_at: undefined })],
          "Europe/Paris",
          undefined,
          now,
        );

      expect(list(new Date("2026-12-14T09:00:00.000Z"))).toContain(
        "interview: Thu 3 Dec 2026, 10:00 (Europe/Paris, GMT+1) (past)",
      );
      expect(list(new Date("2026-12-03T08:59:00.000Z"))).toContain(
        "(Europe/Paris, GMT+1) (upcoming)",
      );
    });

    it("says so when nothing matches", () => {
      expect(formatApplicationsListContext([], "Europe/Paris")).toBe(
        "No application matches.",
      );
    });

    it("says first that a list is filtered, and how many it leaves out", () => {
      const text = formatApplicationsListContext(
        [app({ status: "sent" as any })],
        "Europe/Paris",
        { status: "sent", others: 3 },
      );

      expect(text.split("\n")[0]).toBe(
        'Filtered on the status "sent": 3 other applications are not listed. To find an application by company, list them without a status.',
      );
      expect(text).toContain("Applications (1");
      expect(
        formatApplicationsListContext([app()], "Europe/Paris", {
          status: "sent",
          others: 1,
        }),
      ).toContain("1 other application is not listed.");
    });

    it("says a filter found nothing, and that the others exist", () => {
      expect(
        formatApplicationsListContext([], "Europe/Paris", {
          status: "accepted",
          others: 2,
        }),
      ).toBe(
        'No application has the status "accepted".\nFiltered on the status "accepted": 2 other applications are not listed. To find an application by company, list them without a status.',
      );
    });

    it("stops at 30 applications and says how many are left", () => {
      const many = Array.from({ length: 33 }, (_, i) =>
        app({ application_id: `a${i}` }),
      );

      const text = formatApplicationsListContext(many, "Europe/Paris");

      expect(text.match(/^- id:/gm)).toHaveLength(30);
      expect(text).toContain("…and 3 more.");
    });
  });

  describe("applicationLabel", () => {
    it("joins the job and the company", () => {
      expect(applicationLabel(app())).toBe("Product Manager — Qonto");
    });

    it("falls back to the offer, then to what is known", () => {
      expect(
        applicationLabel({
          job_title: null,
          company_name: null,
          offer_details: { job_title: "PM", company_name: "Alan" },
        }),
      ).toBe("PM — Alan");
      expect(applicationLabel({ company_name: "Alan" })).toBe("Alan");
      expect(applicationLabel({})).toBe("");
    });

    it("counts an empty name as missing, as the other readers do", () => {
      expect(
        applicationLabel({
          job_title: "",
          company_name: "",
          offer_details: { job_title: "PM", company_name: "Alan" },
        }),
      ).toBe("PM — Alan");
    });
  });

  describe("companyOf, jobTitleOf, labelCompanyOf", () => {
    it("read the stored name, then the offer's, an empty one as missing", () => {
      const offer = { company_name: "Alan SA", job_title: "PM" };
      expect(companyOf({ company_name: "Alan", offer_details: offer })).toBe(
        "Alan",
      );
      expect(companyOf({ company_name: "", offer_details: offer })).toBe(
        "Alan SA",
      );
      expect(companyOf({ company_name: null, offer_details: null })).toBe(
        undefined,
      );
      expect(jobTitleOf({ job_title: "", offer_details: offer })).toBe("PM");
      expect(jobTitleOf({ job_title: "" })).toBeUndefined();
    });

    it("label an application by its company, else by its job", () => {
      expect(labelCompanyOf({ company_name: "Alan", job_title: "PM" })).toBe(
        "Alan",
      );
      expect(labelCompanyOf({ company_name: "", job_title: "PM" })).toBe("PM");
      expect(labelCompanyOf({})).toBeUndefined();
    });
  });

  describe("formatApplicationContext", () => {
    it("holds the job, the offer and the CV", () => {
      const out = formatApplicationContext(app());

      expect(out).toContain("Product Manager");
      expect(out).toContain("Qonto");
      expect(out).toContain("Ship the roadmap");
      expect(out).toContain("Five years in product");
      expect(out).not.toContain("Preparation roadmap");
    });

    it("adds the roadmap when the application already has one", () => {
      const out = formatApplicationContext(
        app({
          roadmap: {
            match_score: 72,
            summary: "Solid fit",
            topics: [
              { title: "SQL", priority: "HIGH", rationale: "gap", gap: true },
            ],
            talking_points: [],
          } as unknown as application["roadmap"],
        }),
      );

      expect(out).toContain("## Preparation roadmap");
      expect(out).toContain("72/100");
      expect(out).toContain("[gap]");
    });

    it("puts the roadmap first, so a long offer and CV are cut and not it", () => {
      const out = formatApplicationContext(
        app({
          offer_details: {
            missions: ["m".repeat(5000)],
          } as unknown as application["offer_details"],
          cv_details: {
            resume: "r".repeat(5000),
          } as unknown as application["cv_details"],
          roadmap: {
            match_score: 72,
            summary: "Solid fit",
            topics: [
              { title: "SQL", priority: "HIGH", rationale: "gap", gap: true },
            ],
            talking_points: [
              { mission: "Launch", angle: "Last talking point" },
            ],
          } as unknown as application["roadmap"],
        }),
      );

      expect(out).toContain("…(truncated)");
      expect(out.startsWith("## Preparation roadmap")).toBe(true);
      // The whole roadmap is there, down to its last line.
      expect(out).toContain("Match score: 72/100.");
      expect(out).toContain("- HIGH [gap] — SQL: gap");
      expect(out).toContain("- Launch: Last talking point");
      expect(out.indexOf("Last talking point")).toBeLessThan(
        out.indexOf("## Poste visé"),
      );
      // The cut falls in the long text that follows.
      expect(out).toContain("mmmm");
    });

    it("says so when the application holds nothing yet", () => {
      expect(
        formatApplicationContext(
          app({
            company_name: null as unknown as string,
            job_title: null as unknown as string,
            offer_details: null,
            cv_details: null,
          }),
        ),
      ).toMatch(/no job offer, CV or roadmap/);
    });

    it("is capped at 8 000 characters", () => {
      const out = formatApplicationContext(
        app({
          roadmap: {
            match_score: 1,
            summary: "s".repeat(9000),
            topics: [],
            talking_points: [],
          } as unknown as application["roadmap"],
        }),
      );

      expect(out.length).toBeLessThanOrEqual(
        TALI_APPLICATION_CONTEXT_CHARS + 20,
      );
      expect(out).toContain("…(truncated)");
    });
  });

  describe("formatOfferContext", () => {
    it("holds the offer without the CV", () => {
      const out = formatOfferContext(app());

      expect(out).toContain("Ship the roadmap");
      expect(out).toContain("Qonto");
      expect(out).not.toContain("Five years in product");
    });

    it("says so when the application has no offer details", () => {
      expect(formatOfferContext(app({ offer_details: null }))).toMatch(
        /no job offer details/,
      );
    });
  });

  describe("formatProfileCvContext", () => {
    it("holds the profile CV", () => {
      const out = formatProfileCvContext({
        desired_job: "Product Manager",
        resume: "Five years in product",
        technical_skills: ["SQL", "Figma"],
      } as user_cv);

      expect(out).toContain("Product Manager");
      expect(out).toContain("Five years in product");
      expect(out).toContain("SQL; Figma");
    });

    it("returns null for a CV with nothing in it", () => {
      expect(
        formatProfileCvContext({
          resume: "  ",
          experiences: [],
        } as unknown as user_cv),
      ).toBeNull();
    });
  });
});
