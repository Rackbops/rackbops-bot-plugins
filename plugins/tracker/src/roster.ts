import type { Database } from "bun:sqlite";
import { BUSY_TIMEOUT_MS } from "./schema.js";
import { DIGEST_STOPS_TABLE } from "./digest-stops.js";
import { GIFT_TABLES } from "./gift-store.js";
import { SHOP_TABLES } from "./shop-checks.js";
import { deleteDeliveriesOf, deleteFindingsOf } from "./store.js";

/**
 * The tracker-only reads and the one delete docket's Store port has no method for
 * (rackbops-bot-plugins#80, slice 3; plan 5.8, 5.10): the admin view's list of people and of the
 * decline blocks in force, and forget-me's erasure of a person. docket's Store answers one person,
 * one task or one owner/recipient pair at a time and never deletes a person or a task, so these are
 * plain SQL over the tracker's own database, as admissions.ts and delivery-health.ts already are.
 * docket itself is not changed.
 */

/** One person as the admin view lists them. */
export interface PersonRow {
  id: string;
  discordId: string | null;
  displayName: string | null;
  timeZone: string;
  preferredHour: number;
  admin: boolean;
  createdAt: string;
  /** The admin's tracker id; null when the configuration admitted them; `FORGOTTEN` when that admin was forgotten. */
  admittedBy: string | null;
  registeredAt: string | null;
  /** When their delivery paused for failed DMs; null when it is not paused. */
  deliveryPausedAt: string | null;
  failures: number;
  /** Tasks they own, by status. */
  owned: { active: number; paused: number; done: number; archived: number };
  /** Tasks they accepted from someone else. */
  receiving: number;
}

/** A decline block in force (not lifted; permanent, or not yet expired). */
export interface BlockRow {
  id: string;
  ownerId: string;
  recipientId: string;
  expiresAt: string | null;
  createdAt: string;
}

/**
 * What an audit column of someone else's row says once the person it named is forgotten: an admin
 * did it, and who is gone. Not an id (it has no `u` prefix and matches no user), and not null, which
 * already means "the configuration" in `admissions.admitted_by`.
 */
export const FORGOTTEN = "forgotten";

/** What the erasure removed, table by table, and the other people's tasks it freed of a pause. */
export interface Erased {
  rows: Record<string, number>;
  /** Other owners' tasks that were paused only because this person's DMs failed. */
  freed: string[];
}

type Count = { n: number };

/** The delivery statuses the admin's Deliveries page lists: a DM that did not arrive, or not yet. */
export const UNDELIVERED = ["failed", "unconfirmed", "deferred"] as const;

/** How far back, and how many rows at most, the Deliveries page reads. */
export const UNDELIVERED_DAYS = 30;
export const UNDELIVERED_LIMIT = 200;

/** One recipient's copy of a run that did not arrive, as the admin's Deliveries page lists it. */
export interface UndeliveredRow {
  occurrenceId: string;
  /** Null when the run or its task is gone (a row from before an erasure, say). */
  taskId: string | null;
  title: string | null;
  ownerId: string | null;
  dueAt: string | null;
  userId: string;
  status: (typeof UNDELIVERED)[number];
  attempts: number;
  deferrals: number;
  error: string | null;
  /** When it was last settled; null only for a row that never was (not one this page lists in practice). */
  settledAt: string | null;
  createdAt: string;
}

/** The tables the erasure touches, in the order it deletes from them. Every table in the schema is here. */
export const ERASED_TABLES = [
  "events",
  "deliveries",
  "replies",
  "task_events",
  "series",
  "findings",
  "want_inbox",
  "research_sources",
  "executor_jobs",
  "task_recipients",
  "delivery_pauses",
  "occurrences",
  "tasks",
  ...GIFT_TABLES,
  DIGEST_STOPS_TABLE,
  ...SHOP_TABLES,
  "invite_blocks",
  "admissions",
  "delivery_health",
  "web_sessions",
  "web_login_tokens",
  "api_tokens",
  "api_idempotency",
  "usage",
  "notices",
  "ceiling_changes",
  "mail_addresses",
  "intake_conversations",
  "users",
] as const;

/**
 * Whether a history row names person `id`, in the forms the code writes it: docket's consent rows
 * (the recipient's id alone, or with `24h` / `permanent` on a block; docket consent.js), the
 * tracker's `recipient_removed` (`<id>: ...`; press.ts, delivery-health.ts) and a pause for a
 * recipient (`delivery to {<id>} paused: ...`; delivery-health.ts). Nothing else counts, so an id-like
 * word in other text (`/u2/` in an address) is never taken for them.
 */
export function historyNames(kind: string, detail: string, id: string): boolean {
  switch (kind) {
  case "recipient_invited":
  case "recipient_accepted":
  case "recipient_declined":
  case "recipient_opted_out":
    return detail === id;
  case "blocked":
    return detail === `${id} 24h` || detail === `${id} permanent`;
  case "recipient_removed":
    return detail.startsWith(`${id}: `);
  case "paused":
    return detail.startsWith(`delivery to {${id}} paused:`);
  default:
    return false;
  }
}

/**
 * docket's `delivered` run event: `<recipient id> <message id>` (docket 0.3.0 delivery.js). docket
 * 0.4.0 writes none -- who got a run is in its deliveries -- but rows from before 0.9.0 keep them.
 */
export function eventNames(type: string, text: string, id: string): boolean {
  return type === "delivered" && text.startsWith(`${id} `);
}

/**
 * The phrases the notifier writes a recipient's id into (notifier.ts: `recipient <id> cannot be
 * messaged`, `no user <id>`, `user <id> has no valid Discord id`, `delivery to <id> is paused`).
 * Before 0.9.0 a failed run carried one as its error and its `error` event; such a row is another
 * owner's record of their run, so the id is redacted in place, never the row deleted. Since 0.9.0
 * the phrase lands only on the person's own delivery row, which the erasure deletes.
 */
function errorForms(id: string): RegExp {
  return new RegExp(`(recipient |user |delivery to )${id}(?![0-9A-Za-z_])`, "g");
}

/**
 * Any of `errorForms`' phrases, with the tracker id it names, or `redactError`'s `(forgotten)` in its
 * place: a forgotten person is still another recipient to the rest.
 */
const ANY_ERROR_FORM = new RegExp(`(recipient |user |delivery to )(u[1-9][0-9]*(?![0-9A-Za-z_])|\\(${FORGOTTEN}\\))`, "g");

/** Whether `text` names someone other than `id` in one of `errorForms`' phrases (#273). */
export function errorNamesOther(text: string, id: string): boolean {
  for (const [, , named] of text.matchAll(ANY_ERROR_FORM)) if (named !== id) return true;
  return false;
}

export function errorNames(text: string | null, id: string): boolean {
  return text !== null && errorForms(id).test(text);
}

/** `text` with the id redacted wherever the notifier wrote it. */
export function redactError(text: string, id: string): string {
  return text.replace(errorForms(id), `$1(${FORGOTTEN})`);
}

export class Roster {
  constructor(private readonly db: Database) {}

  /** Everyone in the tracker's store, oldest first, with what the admin view shows of each. */
  people(): PersonRow[] {
    const rows = this.db
      .query(
        `SELECT u.seq, u.discord_id, u.display_name, u.time_zone, u.preferred_hour, u.admin, u.created_at,
                a.admitted_by, a.registered_at, h.paused_at, h.failures
         FROM users u
         LEFT JOIN admissions a ON a.user_id = 'u' || u.seq
         LEFT JOIN delivery_health h ON h.user_id = 'u' || u.seq
         ORDER BY u.seq`,
      )
      .all() as Record<string, unknown>[];
    const owned = this.db.query("SELECT owner_id, status, COUNT(*) AS n FROM tasks GROUP BY owner_id, status").all() as {
      owner_id: string;
      status: string;
      n: number;
    }[];
    const receiving = this.db
      .query(
        `SELECT r.user_id, COUNT(*) AS n FROM task_recipients r JOIN tasks t ON r.task_id = 't' || t.seq
         WHERE r.state = 'accepted' AND t.status IN ('active', 'paused') GROUP BY r.user_id`,
      )
      .all() as { user_id: string; n: number }[];
    return rows.map((r) => {
      const id = `u${Number(r.seq)}`;
      const counts = { active: 0, paused: 0, done: 0, archived: 0 };
      for (const o of owned) if (o.owner_id === id && o.status in counts) counts[o.status as keyof typeof counts] = Number(o.n);
      const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
      return {
        id,
        discordId: str(r.discord_id),
        displayName: str(r.display_name),
        timeZone: String(r.time_zone),
        preferredHour: Number(r.preferred_hour),
        admin: Number(r.admin) === 1,
        createdAt: String(r.created_at),
        admittedBy: str(r.admitted_by),
        registeredAt: str(r.registered_at),
        deliveryPausedAt: str(r.paused_at),
        failures: Number(r.failures ?? 0),
        owned: counts,
        receiving: Number(receiving.find((x) => x.user_id === id)?.n ?? 0),
      };
    });
  }

  /**
   * After an erasure: copies the write-ahead log back into the database file and truncates it, so
   * the erased pages (overwritten, with `secure_delete` on; schema.ts) do not linger in the log.
   * Best effort: false when a reader held the log (`busy`), which then waits for SQLite's next
 * checkpoint; the caller logs it.
   */
  checkpoint(): boolean {
    // Without waiting on a reader (the busy timeout would hold the write queue for seconds).
    this.db.exec("PRAGMA busy_timeout = 0");
    try {
      const r = this.db.query("PRAGMA wal_checkpoint(TRUNCATE)").get() as { busy: number } | null;
      return !r || Number(r.busy) === 0;
    } finally {
      this.db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
    }
  }

  /** Whether a recipient of `taskId` (now, or by its history) other than `userId` goes by `name`. */
  private othersNamed(taskId: string, userId: string, name: string): boolean {
    const ids = new Set<string>();
    for (const r of this.db.query("SELECT user_id FROM task_recipients WHERE task_id = ?").all(taskId) as { user_id: string }[]) ids.add(r.user_id);
    for (const r of this.db.query("SELECT detail FROM task_events WHERE task_id = ? AND kind LIKE 'recipient_%'").all(taskId) as { detail: string }[]) {
      const id = /^(u[1-9][0-9]*)(:|$)/.exec(r.detail)?.[1];
      if (id) ids.add(id);
    }
    ids.delete(userId);
    const named = this.db.query("SELECT 1 FROM users WHERE seq = ? AND display_name = ?");
    return [...ids].some((id) => named.get(Number(id.slice(1)), name) !== null);
  }

  /** How many admins there are. */
  admins(): number {
    return (this.db.query("SELECT COUNT(*) AS n FROM users WHERE admin = 1").get() as Count).n;
  }

  /**
   * The deliveries that did not arrive (`UNDELIVERED`), settled (or, never settled, made) within
   * `days` before `now`, newest first, at most `limit` of them; and how many match in all. One read
   * over the `deliveries` table docket's Store keeps, with each row's run and task beside it: the
   * port's `listDeliveries` takes one status at a time, oldest first, with neither a window nor a
   * bound, so this is plain SQL like the rest of this file. The `limit` rows are picked first, and
   * only they are joined, each by its run's and task's rowid (the ids are `o<seq>` and `t<seq>`;
   * the string comparison beside it keeps the match exact), so an outage's thousands of rows never
   * scan the runs and tasks once each.
   */
  undelivered(now: Date, days = UNDELIVERED_DAYS, limit = UNDELIVERED_LIMIT): { rows: UndeliveredRow[]; total: number } {
    const since = new Date(now.getTime() - days * 86_400_000).toISOString();
    const statuses = UNDELIVERED.map(() => "?").join(", ");
    const where = `d.status IN (${statuses}) AND COALESCE(d.settled_at, d.created_at) >= ?`;
    const total = (this.db.query(`SELECT COUNT(*) AS n FROM deliveries d WHERE ${where}`).get(...UNDELIVERED, since) as Count).n;
    const rows = this.db
      .query(
        `SELECT d.occurrence_id, d.user_id, d.status, d.attempts, d.deferrals, d.error, d.settled_at, d.created_at,
                o.due_at, t.seq AS task_seq, t.title, t.owner_id
         FROM (SELECT * FROM deliveries d WHERE ${where} ORDER BY COALESCE(d.settled_at, d.created_at) DESC, d.seq DESC LIMIT ?) d
         LEFT JOIN occurrences o ON o.seq = CAST(substr(d.occurrence_id, 2) AS INTEGER) AND d.occurrence_id = 'o' || o.seq
         LEFT JOIN tasks t ON t.seq = CAST(substr(o.task_id, 2) AS INTEGER) AND o.task_id = 't' || t.seq
         ORDER BY COALESCE(d.settled_at, d.created_at) DESC, d.seq DESC`,
      )
      .all(...UNDELIVERED, since, limit) as Record<string, unknown>[];
    const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
    return {
      total: Number(total),
      rows: rows.map((r) => ({
        occurrenceId: String(r.occurrence_id),
        taskId: r.task_seq === null || r.task_seq === undefined ? null : `t${Number(r.task_seq)}`,
        title: str(r.title),
        ownerId: str(r.owner_id),
        dueAt: str(r.due_at),
        userId: String(r.user_id),
        status: String(r.status) as UndeliveredRow["status"],
        attempts: Number(r.attempts),
        deferrals: Number(r.deferrals),
        error: str(r.error),
        settledAt: str(r.settled_at),
        createdAt: String(r.created_at),
      })),
    };
  }

  /** Every decline block in force at `now`, newest first. */
  activeBlocks(now: Date): BlockRow[] {
    const rows = this.db
      .query(
        `SELECT seq, owner_id, recipient_id, expires_at, created_at FROM invite_blocks
         WHERE lifted_at IS NULL AND (expires_at IS NULL OR expires_at > ?) ORDER BY seq DESC`,
      )
      .all(now.toISOString()) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: `b${Number(r.seq)}`,
      ownerId: String(r.owner_id),
      recipientId: String(r.recipient_id),
      expiresAt: r.expires_at === null ? null : String(r.expires_at),
      createdAt: String(r.created_at),
    }));
  }

  /**
   * Erases the person `userId` from the tracker's store, in one transaction (plan 5.8, "Forget
   * me"): their tasks, whatever their status, and everything under them -- runs, run events,
   * replies (anyone's), history, series, findings, the listings sent in for a want-list watch, the Executor's Job records, recipients, deliveries (anyone's copy), charges and
   * pauses; on everyone else's tasks, their recipient rows, their replies, the history rows they
   * made or that name them, the run events and delivery rows of DMs to them (docket's
   * `deleteDeliveries`, by the very statement `SqliteStore.deleteDeliveries` runs: the port's
   * `await` cannot sit inside this synchronous transaction), and their pauses; every decline block
   * they are either side of; their admission, delivery health, web sessions, sign-in links, API
   * tokens, charges, budget and digest notices, ceiling changes and intake conversations; and their person row. Where another person's row keeps an audit column that named them (who
   * admitted someone, who lifted a block, who changed someone's ceiling), it is set to `FORGOTTEN`; where another person's run
   * error (or its error event) carries their id in a phrase the notifier writes, the id is redacted.
   * Text is matched only in the forms the code writes ids into (`historyNames`, `eventNames`,
   * `errorNames`), never as any id-like word. Nothing is archived. Returns the
   * rows removed per table and the other owners' tasks now held by no pause.
   *
   * Synchronous: a `bun:sqlite` transaction cannot span an `await`, so nothing else on the event
   * loop can see the person half gone. Throws (and changes nothing) when there is no such person.
   */
  erase(userId: string): Erased {
    const seq = /^u([1-9][0-9]*)$/.exec(userId)?.[1];
    if (seq === undefined) throw new Error(`no user ${userId}`);
    return this.db.transaction((): Erased => {
      const person = this.db.query("SELECT display_name FROM users WHERE seq = ?").get(Number(seq)) as { display_name: string | null } | null;
      if (!person) throw new Error(`no user ${userId}`);
      const rows: Record<string, number> = {};
      const del = (table: string, where: string, ...params: (string | number)[]) => {
        rows[table] = (rows[table] ?? 0) + this.db.query(`DELETE FROM ${table} WHERE ${where}`).run(...params).changes;
      };
      const THEIR_TASKS = "SELECT 't' || seq FROM tasks WHERE owner_id = ?";
      const THEIR_RUNS = `SELECT 'o' || seq FROM occurrences WHERE task_id IN (${THEIR_TASKS})`;

      // Other owners' tasks paused for this person, before their pause rows go.
      const pausedFor = (
        this.db.query(`SELECT task_id FROM delivery_pauses WHERE user_id = ? AND task_id NOT IN (${THEIR_TASKS})`).all(userId, userId) as {
          task_id: string;
        }[]
      ).map((r) => r.task_id);

      // Other owners' tasks they were a recipient of (now or once): only there can a legacy pause
      // row name them by name (below).
      const taskIds = (sql: string) => (this.db.query(sql).all(userId) as { t: string }[]).map((r) => r.t);
      const recipientOf = new Set([
        ...pausedFor,
        ...taskIds("SELECT task_id AS t FROM task_recipients WHERE user_id = ?"),
        ...(this.db.query("SELECT task_id AS t, kind, detail FROM task_events WHERE instr(detail, ?) > 0").all(userId) as {
          t: string;
          kind: string;
          detail: string;
        }[])
          .filter((r) => historyNames(r.kind, r.detail, userId))
          .map((r) => r.t),
      ]);

      // Everything under their own tasks, then the rows that are theirs on anyone's.
      del("events", `occurrence_id IN (${THEIR_RUNS})`, userId);
      del("deliveries", `occurrence_id IN (${THEIR_RUNS})`, userId);
      rows.deliveries = (rows.deliveries ?? 0) + deleteDeliveriesOf(this.db, userId);
      del("usage", `task_id IN (${THEIR_TASKS}) OR user_id = ?`, userId, userId);
      del("replies", `task_id IN (${THEIR_TASKS}) OR user_id = ?`, userId, userId);
      del("task_events", `task_id IN (${THEIR_TASKS}) OR actor_id = ?`, userId, userId);
      del("series", `task_id IN (${THEIR_TASKS})`, userId);
      // docket 0.5.0: the findings of their tasks, by the very statement `SqliteStore.deleteFindings`
      // runs, and the city-hall Executor's record of their runs' Jobs (before the runs go).
      rows.findings = (rows.findings ?? 0) + deleteFindingsOf(this.db, userId);
      // The listings sent in for their want-list watches (inbox.ts, schema migration 8).
      del("want_inbox", `task_id IN (${THEIR_TASKS})`, userId);
      // The pages their browser sent in for their research requests (research-sources.ts, schema migration 11).
      del("research_sources", `task_id IN (${THEIR_TASKS})`, userId);
      del("executor_jobs", `occurrence_id IN (${THEIR_RUNS})`, userId);
      del("task_recipients", `task_id IN (${THEIR_TASKS}) OR user_id = ?`, userId, userId);
      del("delivery_pauses", `task_id IN (${THEIR_TASKS}) OR user_id = ?`, userId, userId);
      del("occurrences", `task_id IN (${THEIR_TASKS})`, userId);
      del("tasks", "owner_id = ?", userId);
      // Their gift ledger (gift-store.ts): every record, event and idempotency key they own. Another
      // owner's gift records name gift recipients, never a tracker person, so nothing else goes.
      for (const table of GIFT_TABLES) del(table, "owner_id = ?", userId);
      // The digests they stopped (digest-stops.ts).
      del(DIGEST_STOPS_TABLE, "user_id = ?", userId);
      // The shop checks they asked for and their watches waiting on one (shop-checks.ts); a shop's
      // verdict names no person and stays.
      for (const table of SHOP_TABLES) del(table, "owner_id = ?", userId);

      // What is left names them only in text, in the forms the code writes (historyNames,
      // eventNames, errorNames): those history rows and delivery events are theirs and go; a run's
      // error is its owner's record, so only the id in it goes.
      const containing = (table: string, columns: string, column: string) =>
        this.db.query(`SELECT seq, ${columns} FROM ${table} WHERE instr(${column}, ?) > 0`).all(userId) as Record<string, string | number>[];
      for (const r of containing("task_events", "kind, detail", "detail")) {
        if (historyNames(String(r.kind), String(r.detail), userId)) del("task_events", "seq = ?", Number(r.seq));
      }
      for (const r of containing("events", "type, text", "text")) {
        if (eventNames(String(r.type), String(r.text), userId)) del("events", "seq = ?", Number(r.seq));
        else if (errorNames(String(r.text), userId)) this.db.query("UPDATE events SET text = ? WHERE seq = ?").run(redactError(String(r.text), userId), r.seq);
      }
      for (const r of containing("occurrences", "error", "error")) {
        if (errorNames(String(r.error), userId)) this.db.query("UPDATE occurrences SET error = ? WHERE seq = ?").run(redactError(String(r.error), userId), r.seq);
      }
      // Pause rows from before 0.6.0 name the recipient by the display name of the time. One is
      // theirs when it is on a task they were a recipient of, names their name now, and no other
      // recipient of that task goes by the same name. A row written under an older name of theirs
      // is not found (the gap is documented).
      if (person.display_name !== null) {
        const legacy = `delivery to ${person.display_name} paused:`;
        const rowsNaming = this.db.query("SELECT seq, task_id, detail FROM task_events WHERE kind = 'paused' AND actor_id IS NULL").all() as {
          seq: number;
          task_id: string;
          detail: string;
        }[];
        for (const r of rowsNaming) {
          if (!recipientOf.has(r.task_id) || !r.detail.startsWith(legacy)) continue;
          if (this.othersNamed(r.task_id, userId, person.display_name)) continue;
          del("task_events", "seq = ?", r.seq);
        }
      }

      del("invite_blocks", "owner_id = ? OR recipient_id = ?", userId, userId);
      this.db.query("UPDATE invite_blocks SET lifted_by = ? WHERE lifted_by = ?").run(FORGOTTEN, userId);
      del("admissions", "user_id = ?", userId);
      this.db.query("UPDATE admissions SET admitted_by = ? WHERE admitted_by = ?").run(FORGOTTEN, userId);
      del("delivery_health", "user_id = ?", userId);
      del("web_sessions", "user_id = ?", userId);
      del("web_login_tokens", "user_id = ?", userId);
      del("api_tokens", "user_id = ?", userId);
      // Their API writes' idempotency keys and replayable answers (web/api-idempotency.ts, schema migration 13).
      del("api_idempotency", "user_id = ?", userId);
      // docket's once-only budget notices name a person in their key (`budget:person:<id>:<day>`).
      del("notices", "key LIKE 'budget:person:' || ? || ':%'", userId);
      // Their daily digests' once-only claims (`digest:<id>:<day>`, digest.ts).
      del("notices", "key LIKE 'digest:' || ? || ':%'", userId);
      // Their ceiling changes go; a change they made to someone else's keeps its row, not their id.
      del("ceiling_changes", "user_id = ?", userId);
      this.db.query("UPDATE ceiling_changes SET set_by = ? WHERE set_by = ?").run(FORGOTTEN, userId);
      // Their alert address (mail.ts, schema migration 10): mail sent to it after this finds no one.
      del("mail_addresses", "user_id = ?", userId);
      // Their DM conversations with the intake (intake-store.ts, schema migration 12), transcripts and all.
      del("intake_conversations", "user_id = ?", userId);
      del("users", "seq = ?", Number(seq));

      const held = this.db.query("SELECT 1 FROM delivery_pauses WHERE task_id = ? LIMIT 1");
      const freed = [...new Set(pausedFor)].filter((t) => held.get(t) === null);
      return { rows, freed };
    })();
  }
}
