/**
 * How long the AI takes to create an application, in seconds. Measured with
 * Mistral Large 4 (issue 384): 21 s to read the offer and the CV, then 31 to 47 s
 * to write the preparation path. To adjust when the model changes.
 */
export const READING_SECONDS = 20;
export const PATH_WRITING_SECONDS = 40;

/** How far past the estimate the wait is still said to end soon. */
export const SOON_SECONDS = 15;

/**
 * The server gives up writing a path after three minutes (90 s, tried twice):
 * an application older than that is not being written since its creation.
 */
export const PATH_WRITING_MAX_SECONDS = 180;
