import { DataSource, type EntityTarget, type ObjectLiteral } from "typeorm";
import { RawSqlResultsToEntityTransformer } from "typeorm/query-builder/transformer/RawSqlResultsToEntityTransformer";

import { agenda_event } from "./agenda.entity";
import { ai_interview } from "./aiInterview.entity";
import { ai_simulation_turn } from "./aiSimulationTurn.entity";
import { ai_verbal_analysis } from "./aiVerbalAnalysis.entity";
import { note } from "./note.entity";

/**
 * Builds the real TypeORM metadata of the entities (no database connection)
 * and hydrates a raw row the way `repo.find()` does, so the tests catch an FK
 * that is declared only as a relation: such a property stays undefined on a
 * find without `relations`. The API then dropped it from the JSON (#240), and
 * a simulation leaving the queue lost its user (#242).
 *
 * The service specs mock the repositories and cannot see this, and there is
 * no in-memory database, so the first test leans on two TypeORM internals:
 * the protected buildMetadatas() and the RawSqlResultsToEntityTransformer
 * deep import. If a TypeORM bump breaks them, keep the test's intent: a plain
 * find must return the FK ids.
 */
describe("foreign keys read without their relation", () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = new DataSource({
      type: "postgres",
      entities: [`${__dirname}/*.entity.ts`],
    });
    // buildMetadatas() is what initialize() runs before connecting; calling it
    // alone gives the metadata without a live Postgres.
    await (
      dataSource as unknown as { buildMetadatas(): Promise<void> }
    ).buildMetadatas();
  });

  /** Each entity with its primary key, then its FKs and their onDelete. */
  const CASES: [
    string,
    EntityTarget<ObjectLiteral>,
    string,
    Record<string, string>,
  ][] = [
    [
      "note",
      note,
      "note_id",
      {
        user_id: "CASCADE",
        interview_id: "SET NULL",
        application_id: "SET NULL",
      },
    ],
    ["ai_interview", ai_interview, "interview_id", { user_id: "CASCADE" }],
    ["agenda_event", agenda_event, "event_id", { user_id: "CASCADE" }],
    [
      "ai_simulation_turn",
      ai_simulation_turn,
      "turn_id",
      { interview_id: "CASCADE" },
    ],
    [
      "ai_verbal_analysis",
      ai_verbal_analysis,
      "analysis_id",
      { interview_id: "CASCADE" },
    ],
  ];

  function hydrate(
    target: EntityTarget<ObjectLiteral>,
    row: Record<string, unknown>,
  ) {
    const qb = dataSource.getRepository(target).createQueryBuilder("row");
    const transformer = new RawSqlResultsToEntityTransformer(
      qb.expressionMap,
      dataSource.driver,
      [],
      [],
    );
    const raw = Object.fromEntries(
      Object.entries(row).map(([column, value]) => [`row_${column}`, value]),
    );
    return transformer.transform([raw], qb.expressionMap.mainAlias!)[0];
  }

  it.each(CASES)("%s: a plain find returns them", (_, target, key, fks) => {
    const ids = Object.fromEntries(
      Object.keys(fks).map((name) => [name, `${name}-1`]),
    );
    expect(hydrate(target, { [key]: "row-1", ...ids })).toMatchObject(ids);
  });

  it.each(CASES)(
    "%s: same type, nullability and foreign keys",
    (_, target, _key, fks) => {
      const metadata = dataSource.getMetadata(target);

      // Same shape the relation-only declaration produced, so synchronize
      // plans no schema change: nullable (a ManyToOne default) and one FK
      // each. The uuid type is not ours to pin: TypeORM forces a join column
      // to the type of the primary key it references, so that check guards the
      // referenced entities, not the @Column options.
      for (const name of Object.keys(fks)) {
        const column = metadata.columns.find((c) => c.databaseName === name)!;
        expect(column.type).toBe("uuid");
        expect(column.isNullable).toBe(true);
      }
      expect(
        Object.fromEntries(
          metadata.foreignKeys.map((fk) => [fk.columnNames[0], fk.onDelete]),
        ),
      ).toEqual(fks);
    },
  );

  it("ai_verbal_analysis: one analysis per interview", () => {
    const { indices } = dataSource.getMetadata(ai_verbal_analysis);
    expect(
      indices.map((index) => ({
        name: index.name,
        columns: index.columns.map((column) => column.databaseName),
        unique: index.isUnique,
      })),
    ).toEqual([
      {
        name: "UQ_ai_verbal_analysis_interview_id",
        columns: ["interview_id"],
        unique: true,
      },
    ]);
  });
});
