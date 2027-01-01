import type { RecruiterPersonaId } from '@/config/recruiter-personas';

export type ApplicationStatus = 'sent' | 'interview' | 'accepted' | 'rejected';

export interface OfferDetails {
  job_title: string | null;
  company_name: string | null;
  company_description: string | null;
  sector: string | null;
  contract_type: string | null;
  location: string | null;
  required_skills: string[];
  preferred_skills: string[];
  required_experience: string | null;
  required_education: string | null;
  missions: string[];
  soft_skills: string[];
  languages_required: string[];
  salary_range: string | null;
  company_values: string[];
  team_description: string | null;
}

export interface CvExperience {
  company: string | null;
  title: string | null;
  description: string | null;
  duration: string | null;
}

export interface CvEducation {
  degree: string | null;
  school_name: string | null;
  duration: string | null;
}

export interface CvLanguage {
  language: string | null;
  level: string | null;
}

export interface CvDetails {
  desired_job: string | null;
  resume: string | null;
  experiences: CvExperience[];
  education: CvEducation[];
  technical_skills: string[];
  languages: CvLanguage[];
}

/** `pending` while the server generates the roadmap, `failed` when no score
 * is on its way (generation failed, or nothing to compare). */
export type MatchScoreStatus = 'pending' | 'ready' | 'failed';

/**
 * Mirror of the server GetApplicationDto: top-level fields are camelCase with
 * ISO date strings. The nested `offerDetails`/`cvDetails` payloads keep the
 * snake_case keys produced by the LLM extraction (see OfferDetails/CvDetails).
 */
export interface Application {
  applicationId: string;
  companyName: string | null;
  jobTitle: string | null;
  /**
   * Name the user gave the application (Figma Ap1), null when none: the offer's
   * job title and company then stand for it. See `applicationName`.
   */
  customName: string | null;
  status: ApplicationStatus;
  offerUrl: string | null;
  offerDetails: OfferDetails | null;
  cvDetails: CvDetails | null;
  appliedAt: string;
  /** Optional interview date/time (ISO string), null until scheduled. */
  interviewAt: string | null;
  updatedAt: string;
  /** Roadmap match score (0-100), null until the roadmap is generated. */
  matchScore: number | null;
  /** Whether the score is on its way: the server generates it in the
   * background after creation, and the list polls while one is pending. */
  matchScoreStatus: MatchScoreStatus;
  /** When the roadmap being generated was started, null when none is. Absent
   * from a server that does not send it yet. */
  roadmapStartedAt?: string | null;
}

/** What the compatibility analysis sends to create an application. */
export interface CreateApplicationInput {
  /** Public link of the job offer. Exactly one of `url` / `offerText` / `offerFile`. */
  url?: string;
  /** The job offer's text, pasted by the user. */
  offerText?: string;
  /** The job offer as a PDF, when its page cannot be read. */
  offerFile?: File;
  /** A new CV (PDF). Without it the server uses the CV saved on the profile. */
  cvFile?: File;
  /** Also save `cvFile` to the profile for later analyses. */
  saveCv?: boolean;
  /** Optional interview date (ISO string). */
  interviewAt?: string | null;
}

/** Form input a failed creation points at (the server's 400 `field`). */
export type CreateApplicationField = 'offer' | 'cv';

/** What the last simulation that touched a step showed about it. */
export interface RoadmapPractice {
  interview_id: string;
  /** ISO 8601. */
  date: string;
  verdict: 'solid' | 'to_improve';
  /** The candidate's words the verdict rests on. */
  quote: string;
  /** One sentence: what worked, or what to change. */
  feedback: string;
  /** The candidate has marked the step since. */
  answered: boolean;
}

export interface RoadmapTopic {
  title: string;
  priority: 'HIGH' | 'MED' | 'LOW';
  rationale: string;
  gap: boolean;
  /** How to work on the step; empty on roadmaps written before the field. */
  actions: string[];
  /** One question the recruiter could ask; empty on older roadmaps. */
  question: string;
  /** Marked ready by the candidate. */
  ready: boolean;
  /** Missing until a simulation touches the step. Never changes `ready`. */
  practice?: RoadmapPractice | null;
}

/** Marks one step ready, or not ready any more. */
export interface RoadmapTopicChange {
  title: string;
  ready: boolean;
}

/** What the CV already brings to the job, with its proof in the CV. */
export interface RoadmapStrength {
  title: string;
  evidence: string;
}

/**
 * A forward-looking interview talking point: a responsibility from the offer
 * plus your angle on it, grounded in your CV (it says so when the CV shows
 * nothing of it). Fuels the "Bring these to your interview"
 * section — distinct from the gap-driven `topics`.
 */
export interface RoadmapTalkingPoint {
  mission: string;
  angle: string;
  /** Marked "Got it" by the candidate (backlog R2). */
  understood: boolean;
  /** Hidden by the candidate; Tali leaves it out too. */
  hidden: boolean;
}

/** A change to one talking point's marks; a mark left out keeps its value. */
export interface TalkingPointChange {
  mission: string;
  understood?: boolean;
  hidden?: boolean;
}

/**
 * Mirror of the server GetRoadmapDto (F6 preparation path). Keys stay
 * snake_case exactly as the LLM extraction produces them, like
 * OfferDetails/CvDetails above.
 */
export interface Roadmap {
  match_score: number;
  summary: string;
  /** Empty on roadmaps written before the field existed. */
  strengths: RoadmapStrength[];
  topics: RoadmapTopic[];
  /** Empty when the offer lists no missions, or for pre-existing cached roadmaps. */
  talking_points: RoadmapTalkingPoint[];
}

/** Mirror of the server AiInterviewStatus. */
export type SimulationStatus =
  | 'queued'
  | 'asked'
  | 'in_progress'
  | 'completed'
  | 'cancelled'
  | 'expired';

/** Mirror of the server SimulationAnswerDto: one analyzed answer. */
export interface SimulationAnswer {
  transcription: string;
  overallScore: number;
  clarityScore: number;
  politenessScore: number;
  vocabularyScore: number;
  fillers: string[];
  tics: string[];
  /** Written by the verbal analyzer, in French. */
  advice: string[];
  /** Positive words (politeness, professional, job keywords); absent from a
   * server that does not report them. */
  strengths?: string[];
}

export interface SimulationAnalysis {
  overallScore: number;
  clarityScore: number;
  politenessScore: number;
  vocabularyScore: number;
  /** Written by the verbal analyzer, in French. */
  summaryAdvice: string[];
  answers: SimulationAnswer[];
}

/** Mirror of the server SimulationSummaryDto. */
export interface SimulationSummary {
  interviewId: string;
  createdAt: string;
  personaId: RecruiterPersonaId;
  status: SimulationStatus;
  durationSeconds: number | null;
  /** Null when no answer was analyzed. */
  analysis: SimulationAnalysis | null;
  /** Its answers are being matched to the steps of the path. */
  pathReviewPending?: boolean;
}
