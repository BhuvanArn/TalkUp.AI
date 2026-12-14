/**
 * Data Transfer Object for creating a new AI interview.
 */
export interface CreateAiInterviewDto {
  /** The type of interview (e.g., 'technical', 'behavioral') */
  type: string;
  /** The language in which the interview will be conducted */
  language: string;
  /** Optional initial status of the interview */
  status?: string;
  /**
   * Application to train on. The server loads CV + job offer from the owned
   * application row and injects them into the AI prompt.
   */
  applicationId?: string;
  /** Legacy free-text context (ignored when applicationId is set). */
  jobContext?: string;
  /** Recruiter persona. Unknown ids fall back to Sophie Martin on the server. */
  personaId?: string;
}

export type SimulationSessionPhase = 'ready' | 'queued' | 'active';

/**
 * Response object returned when an AI interview is created.
 */
export interface AiInterviewResponse {
  /** Unique identifier for the created interview */
  interviewID: string;
  /** Whether the session can connect immediately or must wait in queue */
  status: SimulationSessionPhase;
  /** WebSocket endpoint URL when status is ready */
  entrypoint?: string | null;
  /** 0 when ready; 1-based position when queued */
  queuePosition: number;
  /** Rough wait estimate in seconds when queued */
  estimatedWaitSec?: number;
}

export interface InterviewSessionResponse {
  interviewID: string;
  dbStatus: string;
  sessionStatus: 'ready' | 'queued' | 'active' | 'ended';
  queuePosition: number;
  entrypoint?: string | null;
  estimatedWaitSec?: number;
}

export interface SimulationCapacityResponse {
  active: number;
  max: number;
  queueLength: number;
  accepting: boolean;
}

/**
 * Data Transfer Object for updating an existing AI interview.
 */
export interface UpdateAiInterviewDto {
  /** Updated status of the interview */
  status?:
    | 'asked'
    | 'queued'
    | 'in_progress'
    | 'completed'
    | 'cancelled'
    | 'expired';
  /** Score assigned to the interview (if applicable) */
  score?: number;
  /** Feedback text for the interview */
  feedback?: string;
  /** URL link to the recorded video of the interview */
  videoLink?: string;
}

export interface VerbalAnalysisResponse {
  analysis_id: string;
  interview_id: string;
  overall_score: number | null;
  aggregate: Record<string, unknown>;
  turns: Record<string, unknown>[];
  created_at: string;
  updated_at: string;
}

/**
 * The page Tali is open on. `services/tali/context.ts` turns it into the
 * « Tali lit » elements sent with a message.
 */
export type ChatSurface =
  | 'roadmap'
  | 'simulation'
  | 'agenda'
  | 'notes'
  | 'cv'
  | 'next-interview';

/**
 * The current page's context — identifiers only. Never sent as is: Tali's
 * request converts it with `toTaliContext` (`services/tali/context.ts`), and
 * the server reloads the data from the ids under the caller's ownership.
 */
export interface ChatContext {
  surface: ChatSurface;
  applicationId?: string;
  interviewId?: string;
  noteId?: string;
}

export interface InterviewTranscriptLine {
  transcript_id: string;
  content: string;
  who_stated: 'ai' | 'user';
}

/** The part of `GET /ai/interviews/:id` the transcript view reads. */
export interface InterviewWithTranscripts {
  interview_id: string;
  transcripts: InterviewTranscriptLine[];
}
