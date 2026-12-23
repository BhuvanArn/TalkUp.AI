import type { CvEducation, CvExperience, CvLanguage } from './types';

/** "Backend engineer · Qonto"; empty when the CV gave neither. */
export function experienceLabel(experience: CvExperience): string {
  return [experience.title, experience.company].filter(Boolean).join(' · ');
}

/** "Master in computer science · Epitech". */
export function educationLabel(education: CvEducation): string {
  return [education.degree, education.school_name].filter(Boolean).join(' · ');
}

/** "English (C1)". */
export function languageLabel({ language, level }: CvLanguage): string {
  if (language && level) return `${language} (${level})`;
  return language ?? level ?? '';
}
