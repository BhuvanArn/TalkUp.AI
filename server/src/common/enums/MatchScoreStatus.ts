/**
 * Where an application's match score stands, so the client can tell a score
 * on its way from no score at all.
 */
export enum MatchScoreStatus {
  /** Being generated, or queued for the next list read. */
  PENDING = "pending",
  /** The roadmap exists: `matchScore` holds the score. */
  READY = "ready",
  /** No score on its way: generation failed, or there is nothing to compare.
   * Opening the roadmap retries it. */
  FAILED = "failed",
}
