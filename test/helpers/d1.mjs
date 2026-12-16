// A D1-shaped object backed by node:sqlite, so the store's real SQL runs in the tests.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

export function memoryD1() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(join(repo, "src/supporters/schema.sql"), "utf8"));

  const runner = (statement, values) => ({
    bind: (...more) => runner(statement, more),
    async all() {
      return { results: statement.all(...values) };
    },
    async first() {
      return statement.get(...values) ?? null;
    },
    async run() {
      const info = statement.run(...values);
      return { success: true, meta: { changes: info.changes, last_row_id: Number(info.lastInsertRowid) } };
    }
  });

  return { prepare: (sql) => runner(db.prepare(sql), []) };
}
