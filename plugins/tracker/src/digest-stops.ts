import type { Database } from "bun:sqlite";

/**
 * The digests a person stopped (rackbops-bot-plugins#420): the daily digest (digest.ts), or one
 * occasion's gift digest (gift-digest.ts), each by the Stop button on its DM. A stop is a row; no
 * row means the digest goes out as before. `/settings digest on:True` removes a person's rows, and
 * asking for an occasion's digest again through the task API removes that occasion's.
 *
 * The table is not a numbered migration, like the gift and shop tables (gift-store.ts): made `IF NOT
 * EXISTS` on every open, so `PRAGMA user_version` stays at 13 and an older tracker still starts after
 * a rollback (it never reads this table, so it sends the digests again). Forget-me erases a person's
 * rows (roster.ts).
 */

export const DIGEST_STOPS_TABLE = "digest_stops";

/** What the daily digest's row is keyed by; a gift digest's is its occasion's id. */
export const DAILY = "daily";

export function ensureDigestStops(db: Database): void {
  db.exec(`
  CREATE TABLE IF NOT EXISTS ${DIGEST_STOPS_TABLE} (
    user_id TEXT NOT NULL,
    which TEXT NOT NULL,
    at TEXT NOT NULL,
    PRIMARY KEY (user_id, which)
  );
  `);
}

export class DigestStops {
  constructor(private readonly db: Database) {}

  has(userId: string, which: string): boolean {
    return this.db.query(`SELECT 1 FROM ${DIGEST_STOPS_TABLE} WHERE user_id = ? AND which = ?`).get(userId, which) !== null;
  }

  /** Whether this call stopped it; false when it was stopped already. */
  stop(userId: string, which: string, at: string): boolean {
    return this.db.query(`INSERT INTO ${DIGEST_STOPS_TABLE} (user_id, which, at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING`).run(userId, which, at).changes > 0;
  }

  /** Lifts one stop. */
  lift(userId: string, which: string): boolean {
    return this.db.query(`DELETE FROM ${DIGEST_STOPS_TABLE} WHERE user_id = ? AND which = ?`).run(userId, which).changes > 0;
  }

  /** Lifts every stop of the person's; returns how many there were. */
  liftAll(userId: string): number {
    return this.db.query(`DELETE FROM ${DIGEST_STOPS_TABLE} WHERE user_id = ?`).run(userId).changes;
  }
}
