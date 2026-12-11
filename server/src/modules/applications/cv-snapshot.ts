import type { CvExtraction } from "@common/utils/groqExtraction";
import type { user_cv } from "@entities/userCV.entity";

/**
 * The fields of a profile CV that make a CV snapshot: what an application
 * stores in `cv_details`, and what Tali reads of the profile CV.
 */
export const toCvSnapshot = (cv: user_cv): CvExtraction => ({
  desired_job: cv.desired_job,
  resume: cv.resume,
  experiences: cv.experiences,
  education: cv.education,
  technical_skills: cv.technical_skills,
  languages: cv.languages,
});
