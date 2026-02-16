import type { Database } from "./db/client";
import * as schema from "./db/schema";
import { pruneUnusedPatterns } from "./learning/patterns";
import { deleteRecordings } from "./recording";

export function deletePracticeData(db: Database, dataDir: string): void {
  db.transaction((tx) => {
    tx.delete(schema.sessions).run();
    tx.delete(schema.memories).run();
    pruneUnusedPatterns(tx);
  });
  deleteRecordings(dataDir);
}
