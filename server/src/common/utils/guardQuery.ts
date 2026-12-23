import { InternalServerErrorException, Logger } from "@nestjs/common";

/**
 * Runs the queries that carry the token of a private link. A failed query keeps
 * its parameters, the token among them, and Nest logs an unhandled error whole:
 * only its message goes to the log, after `label`.
 */
export const guardQuery =
  (logger: Logger, label: string, answer: string) =>
  async <T>(query: () => Promise<T>): Promise<T> => {
    try {
      return await query();
    } catch (error) {
      logger.error(`${label} query failed: ${(error as Error).message}`);
      throw new InternalServerErrorException(answer);
    }
  };
