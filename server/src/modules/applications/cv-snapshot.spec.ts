import type { user_cv } from "@entities/userCV.entity";

import { toCvSnapshot } from "./cv-snapshot";

describe("toCvSnapshot", () => {
  it("keeps the CV fields and nothing else of the profile row", () => {
    const cv = {
      cv_id: "cv-1",
      user_id: "u1",
      desired_job: "Product Manager",
      resume: "Five years in product",
      experiences: [{ title: "PM", company: "Alan" }],
      education: [{ degree: "MSc" }],
      technical_skills: ["SQL"],
      languages: [{ name: "English" }],
      updated_at: new Date(),
    } as unknown as user_cv;

    expect(toCvSnapshot(cv)).toEqual({
      desired_job: "Product Manager",
      resume: "Five years in product",
      experiences: [{ title: "PM", company: "Alan" }],
      education: [{ degree: "MSc" }],
      technical_skills: ["SQL"],
      languages: [{ name: "English" }],
    });
  });
});
