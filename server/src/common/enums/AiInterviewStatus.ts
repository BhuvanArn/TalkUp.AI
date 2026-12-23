export enum AiInterviewStatus {
  QUEUED = "queued",
  ASKED = "asked",
  IN_PROGRESS = "in_progress",
  COMPLETED = "completed",
  CANCELLED = "cancelled",
  EXPIRED = "expired",
}

/** The person is in the room, or about to be: the simulation holds a slot. */
export const STARTED_SIMULATION_STATUSES: AiInterviewStatus[] = [
  AiInterviewStatus.ASKED,
  AiInterviewStatus.IN_PROGRESS,
];

/** Statuses that block starting another simulation for the same user. */
export const ACTIVE_SIMULATION_STATUSES: AiInterviewStatus[] = [
  AiInterviewStatus.QUEUED,
  ...STARTED_SIMULATION_STATUSES,
];
