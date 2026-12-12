import { DataSource } from "typeorm";
import { RawSqlResultsToEntityTransformer } from "typeorm/query-builder/transformer/RawSqlResultsToEntityTransformer";

import { note } from "./note.entity";

/**
 * Builds the real TypeORM metadata for `note` (no database connection) and
 * hydrates a raw row the way `repo.find()` does, so the test catches an FK
 * that is declared only as a relation: such a property stays undefined on a
 * find without `relations`, and the API then drops it from the JSON (#240).
 *
 * The notes service spec mocks the repository and cannot see this, and there
 * is no in-memory database, so the first test leans on two TypeORM internals:
 * the protected buildMetadatas() and the RawSqlResultsToEntityTransformer
 * deep import. If a TypeORM bump breaks them, keep the test's intent: a plain
 * find must return the three FK ids.
 */
describe("note entity", () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = new DataSource({
      type: "postgres",
      entities: [__dirname + "/*.entity.ts"],
    });
    // buildMetadatas() is what initialize() runs before connecting; calling it
    // alone gives the metadata without a live Postgres.
    await (
      dataSource as unknown as { buildMetadatas(): Promise<void> }
    ).buildMetadatas();
  });

  function hydrate(raw: Record<string, unknown>): note {
    const qb = dataSource.getRepository(note).createQueryBuilder("note");
    const transformer = new RawSqlResultsToEntityTransformer(
      qb.expressionMap,
      dataSource.driver,
      [],
      [],
    );
    return transformer.transform([raw], qb.expressionMap.mainAlias!)[0];
  }

  it("hydrates user_id, interview_id and application_id on a plain find", () => {
    const found = hydrate({
      note_note_id: "note-1",
      note_user_id: "user-1",
      note_interview_id: "int-1",
      note_application_id: "app-1",
      note_title: "Sim note",
      note_content: null,
      note_color: "blue",
      note_is_favorite: false,
      note_created_at: "2026-01-01T00:00:00.000Z",
      note_updated_at: "2026-01-01T00:00:00.000Z",
    });

    expect(found.user_id).toBe("user-1");
    expect(found.interview_id).toBe("int-1");
    expect(found.application_id).toBe("app-1");
  });

  it("keeps the FK columns' type, nullability and foreign keys", () => {
    const metadata = dataSource.getMetadata(note);
    const column = (name: string) =>
      metadata.columns.find((c) => c.databaseName === name)!;

    // Same shape the relation-only declaration produced, so synchronize plans
    // no schema change: nullable (a ManyToOne default) and one FK each. The
    // uuid type is not ours to pin: TypeORM forces a join column to the type
    // of the primary key it references, so that check guards the referenced
    // entities, not the @Column options.
    for (const name of ["user_id", "interview_id", "application_id"]) {
      expect(column(name).type).toBe("uuid");
      expect(column(name).isNullable).toBe(true);
    }
    const fks = Object.fromEntries(
      metadata.foreignKeys.map((fk) => [fk.columnNames[0], fk.onDelete]),
    );
    expect(fks).toEqual({
      user_id: "CASCADE",
      interview_id: "SET NULL",
      application_id: "SET NULL",
    });
  });
});
