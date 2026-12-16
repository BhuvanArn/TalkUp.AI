import { ObjectLiteral, QueryFailedError, Repository } from "typeorm";
import { QueryDeepPartialEntity } from "typeorm/query-builder/QueryPartialEntity";

/**
 * Find-or-update a single row keyed by user_id: updates when one exists,
 * otherwise creates and saves. Used for the one-per-user CV row.
 * Returns true when an existing row was updated, false when one was created.
 *
 * The user_id column carries a unique constraint, so two concurrent writes
 * can both miss the findOne and race the insert. The loser hits a unique
 * violation (Postgres 23505); we swallow it and fall back to an update so the
 * row stays one-per-user instead of failing or silently duplicating.
 */
export async function upsertByUser<E extends ObjectLiteral>(
  repo: Repository<E>,
  userId: string,
  data: QueryDeepPartialEntity<E>,
): Promise<boolean> {
  const existing = await repo.findOne({
    where: { user_id: userId } as never,
  });

  if (existing) {
    await repo.update({ user_id: userId } as never, data);
    return true;
  }

  try {
    const row = repo.create({ user_id: userId, ...data } as never);
    await repo.save(row);
    return false;
  } catch (error) {
    if (
      error instanceof QueryFailedError &&
      (error.driverError as { code?: string })?.code === "23505"
    ) {
      await repo.update({ user_id: userId } as never, data);
      return true;
    }
    throw error;
  }
}
