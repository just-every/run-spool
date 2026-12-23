type Row = Record<string, SqlStorageValue>;

/** The D1 calls admission makes, answered by one Durable Object's own SQLite.
 * A dry run hands this to the live admission code in place of the company's database. */
class ScratchStatement {
 constructor(private sql: SqlStorage, private query: string, private values: SqlStorageValue[] = []) {}
 bind(...values: unknown[]) {
  return new ScratchStatement(this.sql, this.query, values.map(value => typeof value === 'boolean' ? Number(value) : value as SqlStorageValue));
 }
 execute() {
  const cursor = this.sql.exec<Row>(this.query, ...this.values), results = cursor.toArray();
  return { success: true, results, meta: { changes: cursor.rowsWritten } };
 }
 async all() { return this.execute(); }
 async run() { return this.execute(); }
 async first(column?: string) {
  const row = this.execute().results[0];
  return row ? column === undefined ? row : row[column] : null;
 }
}

export function scratchDatabase(storage: DurableObjectStorage): D1Database {
 return {
  prepare: (query: string) => new ScratchStatement(storage.sql, query),
  batch: async (statements: ScratchStatement[]) => storage.transactionSync(() => statements.map(statement => statement.execute())),
 } as unknown as D1Database;
}
