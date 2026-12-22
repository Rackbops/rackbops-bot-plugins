import {
  type GiftLedger,
  formatInstant,
  formatTaskList,
  hasFired,
  hasJobOut,
  Lanes,
  parseWhen,
  registrationText,
  ReplyRefusedError,
  reschedule,
  taskList,
  visibleTask,
  type Clock,
  type Fetch,
  type Notifier,
  type Occurrence,
  type Schedule,
  type Store,
  type Task,
  type TaskListEntry,
  type TaskType,
  type User,
} from "@rackbops/docket-core";
import type { HostApi, PluginLog } from "../../../packages/api/contract.js";
import { decideAccess, type Membership, type Need } from "./access.js";
import type { Admissions } from "./admissions.js";
import type { Ceilings } from "./ceilings.js";
import type { DigestStops } from "./digest-stops.js";
import { type DeliveryHealth, PAUSE_AFTER, resumedNotice } from "./delivery-health.js";
import type { HistoryReads } from "./history.js";
import type { RunNowReads } from "./run-now.js";
import { MAX_LIVE_TASKS, MAX_WHEN } from "./limits.js";
import { TASK_BUSY, type TaskLocks } from "./locks.js";
import { admit, PeopleError, setPreferences } from "./people.js";
import { heldRuns, restoreHeldRun } from "./retime.js";
import type { Roster } from "./roster.js";
import type { WantInbox } from "./inbox.js";
import { awaitingPages, type ResearchSources, sentResearch, waitingForPages } from "./research-sources.js";
import type { UsrVerifier } from "./usr-identity.js";
import type { UsrLinks } from "./usr-links.js";
import { type AllowResult, type RegisterLink, type UsrClient, UsrError } from "./usr.js";
import type { ApiIdempotency } from "./web/api-idempotency.js";
import type { ApiTokens } from "./web/api-tokens.js";
import type { Sessions } from "./web/sessions.js";
import type { LoginLinks } from "./web/signin-link.js";
import type { MailAddresses } from "./mail.js";

/**
 * What each slash command does (plan 5.5, 5.8, E2), with no discord.js in sight: discord.ts reads
 * the options, looks up membership, and renders the `content` these return, always ephemerally.
 * Everything touches the world only through the injected Store, clock, host `dm` and, for `/allow`
 * and `/register`, the usr HTTP client (`TrackerDeps.usr`, usr.ts).
 */

export interface TrackerDeps {
  /** docket's port, and the bounded reads `/task history` makes past it (store.ts, history.ts). */
  store: Store & HistoryReads & RunNowReads;
  admissions: Admissions;
  health: DeliveryHealth;
  clock: Clock;
  types: Readonly<Record<string, TaskType<unknown>>>;
  /** Page reads for `/price`'s first look (fetch.ts); the poll tick makes its own, with its signal. */
  fetch: Fetch | null;
  dm: HostApi["dm"];
  log: PluginLog;
  /** Sends one DM through the tracker's Notifier (buttons, error mapping, the failure count). */
  notifier: Notifier;
  /** One task at a time: its runs (the ticks), its replies and its edits (locks.ts). */
  locks: TaskLocks;
  /** The web area's one-time sign-in links and its sessions (web/). */
  logins: LoginLinks;
  sessions: Sessions;
  /** The task API's personal bearer tokens (web/api-tokens.ts). */
  apiTokens: ApiTokens;
  /** The task API's `Idempotency-Key`s and the answers kept for their retries (web/api-idempotency.ts). */
  apiIdempotency: ApiIdempotency;
  /** The Discord ids `TRACKER_ADMIN_DISCORD_IDS` names: made admin at every start, so not revocable from the web. */
  configuredAdmins: ReadonlySet<string>;
  /** Whether a notify or poll tick is running, and a bounded wait for none to be (index.ts). */
  lanes: TickGate;
  /** Test seam: forget-me's wait for the ticks, in ms (admin.ts `TICK_WAIT_MS` when absent). */
  tickWaitMs?: number;
  /** The owners' gift ledgers (gift-store.ts through docket's `GiftLedger`): the task API's gift routes (web/api-gifts.ts). */
  gifts: GiftLedger;
  /** People, blocks and forget-me's erasure: the SQL docket's Store has no method for (roster.ts). */
  roster: Roster;
  /** People's own daily ceilings, raised by an admin (ceilings.ts; plan 5.7). */
  ceilings: Ceilings;
  /** The digests people stopped by the button on them (digest-stops.ts, #420). */
  digestStops: DigestStops;
  /** `TRACKER_BUDGET_UNLIMITED`: no daily ceiling holds a run (usage.ts); the admin's pages say so. */
  budgetUnlimited?: boolean;
  /** Whether the web area (and its task editor) is set up: `TRACKER_WEB_URL`. Answers mention it only then. */
  webEditor: boolean;
  /** Whether the execute lane runs (the city-hall Executor is configured): `/research` makes a task only then. */
  research?: boolean;
  /** Whether the want-list watcher may read BoardGameGeek: `TRACKER_BGG_TOKEN` is set (docket-types' `bggSource`). */
  bgg?: boolean;
  /** Whether the want-list watcher may search Shopify stores: `TRACKER_FIRECRAWL_KEY` is set (docket-types' `shopifySource`). */
  shopify?: boolean;
  /** Whether the want-list watcher may search eBay through eBay's own API: `TRACKER_EBAY_CLIENT_ID` and `TRACKER_EBAY_CLIENT_SECRET` are set (docket-types' `ebaySource`). */
  ebay?: boolean;
  /** The want-list inboxes: the listings sent in for a watch (inbox.ts); the task API's listings route writes them. */
  inbox?: WantInbox;
  /** The pages gathered for browser research requests (research-sources.ts); the task API's sources route writes them. */
  sources?: ResearchSources;
  /** People's alert addresses (mail.ts), while the alert-email route is on (`TRACKER_MAIL_*`). */
  mail?: MailAddresses | null;
  /** The link to our usr (usr.ts), when `TRACKER_USR_URL` is set: `/allow` links people, `/register` hands out usr's sign-up link. */
  usr?: UsrLink | null;
}

/** The usr link as the commands use it: the client, the app the tracker's roles live under, and the stored links. */
export interface UsrLink {
  client: UsrClient;
  /** usr's origin (`TRACKER_USR_URL`): where the web area sends a browser to sign in. */
  url: string;
  /** Checks usr's `nz_id` sign-in cookie for the web area (usr-identity.ts). */
  verifier: UsrVerifier;
  app: string;
  links: UsrLinks;
  /** The usr API keys (`key:<id>`) whose delegation tokens the task API takes (`TRACKER_API_DELEGATES`, web/api-delegation.ts); empty or absent = none. */
  delegates?: ReadonlySet<string>;
}

/** A command's answer that first calls out (usr, a DM) outside the queue, then finishes in it (discord.ts's `Step`). */
export type OutsideStep = { outside: () => Promise<unknown>; finish: (result: unknown) => Promise<string> };

/** A command's answer in more than one message (#166): `content` is the answer, and each of `more` an ephemeral follow-up after it, in order (discord.ts's `run`). */
export type Parts = { content: string; more: string[] };

/** The ticks as forget-me sees them: whether one runs now, and a wait of at most `ms` for none to (false when it timed out). */
export interface TickGate {
  busy(): boolean;
  idle(ms: number): Promise<boolean>;
  /** Runs `fn` with no execute tick starting until it ends (forget-me, admin.ts). */
  excludeExecute<T>(fn: () => Promise<T>): Promise<T>;
}

/** Discord's cap on a message; every answer is cut to it. */
export const MAX_ANSWER = 2000;

/** A two-turn action's second turn, when the person was forgotten (or removed) in between. */
export const NO_LONGER_LISTED = "You are no longer on this tracker's list.";

/** Never echoes the id a person typed: a typed id is theirs to see, not the bot's to repeat. */
export const NO_SUCH_TASK = "You have no task with that id. `/tasks` lists yours.";

export function clip(text: string, max = MAX_ANSWER): string {
  if (text.length <= max) return text;
  let end = max - 3;
  // Never splits a surrogate pair: a cut just after a high surrogate would leave it alone, so cut
  // before it. (A sequence of several code points, a flag or a ZWJ emoji, can still be cut between them.)
  const last = text.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end--;
  return `${text.slice(0, end)}...`;
}

/**
 * Text on one line: each run of whitespace (line and paragraph separators too), control characters,
 * format characters and the unassigned code points Unicode keeps invisible (U+2065, U+FFF0-U+FFF8,
 * and those of U+E0000-U+E0FFF) becomes one space; trimmed. It keeps a few format characters real
 * text needs: the joiners (U+200D holds an emoji together, U+200C a Persian or Indic word), the soft
 * hyphen, and the visible number and end-of-verse signs (Arabic U+0600-U+0605, U+06DD, U+0890,
 * U+0891, U+08E2; Syriac U+070F; Kaithi U+110BD, U+110CD). Any other, tags and new ones included, goes.
 */
export function oneLine(text: string): string {
  return text
    .replace(
      /(?:(?!\u200d|[\u00ad\u0600-\u0605\u06dd\u070f\u0890\u0891\u08e2\u200c\u{110bd}\u{110cd}])[\s\p{Cc}\p{Cf}\u2065\ufff0-\ufff8\u{e0000}\u{e0002}-\u{e001f}\u{e0080}-\u{e00ff}\u{e01f0}-\u{e0fff}])+/gu,
      " ",
    )
    .trim();
}

export type Entry = { ok: true; user: User; notice: string | null } | { ok: false; content: string };

/**
 * The gates, then the resume: a paused person who shows up is resumed, and told why they were
 * paused (plan 5.5: "the owner is told"; the bot could not DM them).
 */
export async function enter(d: TrackerDeps, discordId: string, membership: Membership, need: Need): Promise<Entry> {
  const person = await d.store.findUserByDiscordId(discordId);
  const registered = person ? d.admissions.isRegistered(person.id) : false;
  const refusal = decideAccess({ membership, person, registered, need });
  if (refusal !== null || !person) return { ok: false, content: refusal ?? "" };
  const resumed = await d.health.resume(person.id, d.clock.now());
  return { ok: true, user: person, notice: resumed ? resumedNotice(resumed) : null };
}

/**
 * A command's answer with `enter`'s notice: above the answer, unless the two would pass one message;
 * then the answer alone and the notice as a second message, so the notice never cuts the answer
 * short (a full `/tasks`, rackbops-bot-plugins#161).
 */
export function withNotice(notice: string | null, body: string): { content: string; followUp: string | null } {
  const together = notice ? `${notice}\n\n${body}` : body;
  return together.length <= MAX_ANSWER ? { content: together, followUp: null } : { content: clip(body), followUp: notice };
}

/**
 * `/allow @user` (plan 5.8): an admin admits a person, who can then `/register`. With the usr link
 * on and run in a server, it also allows them in usr (`tracker:member`) and keeps the usr user id
 * usr answers with. usr's allow only ever adds, so running it again is safe: it links someone not yet
 * linked, and relinks someone whose usr link was removed and made anew.
 */
export async function allowPerson(
  d: TrackerDeps,
  admin: User,
  target: { discordId: string; bot: boolean; membership: Membership; displayName?: string },
  guildId: string | null = null,
): Promise<string | OutsideStep> {
  if (target.bot) return "A bot cannot use the tracker.";
  if (target.membership === "not-member") return `<@${target.discordId}> is not a member of this tracker's server, or lacks the role it asks for.`;
  if (target.membership === "unknown") return "I could not check that they are a member of this tracker's server. Try again in a minute.";
  const before = await d.store.findUserByDiscordId(target.discordId);
  const now = d.clock.now();
  const user = await admit(d.store, target.discordId, now);
  d.admissions.record(user.id, admin.id, now.toISOString());
  const text = before ? `<@${target.discordId}> is already on the list.` : `Allowed <@${target.discordId}>: they can now use \`/register\`.`;
  const usr = d.usr;
  if (!usr) return text;
  if (guildId === null || admin.discordId === null) {
    return usr.links.subjectOf(user.id) !== null ? text : `${text}\n\nNot linked to usr: run \`/allow\` in the server to link them.`;
  }
  const invoker = admin.discordId;
  return {
    outside: () =>
      usr.client
        .allow({ discordId: target.discordId, guildId, invokerDiscordId: invoker, roles: [`${usr.app}:${MEMBER_ROLE}`], ...(target.displayName ? { displayName: target.displayName } : {}) })
        .catch((err: unknown) => err),
    finish: async (result) => `${text}\n\n${usrAllowed(d, usr, user.id, result)}`,
  };
}

/** The usr role `/allow` grants: the tracker's member role, sent prefixed with the tracker's app (`tracker:member`). */
export const MEMBER_ROLE = "member";

/** What `/allow` says of its usr half, after keeping the usr user id usr answered with. */
function usrAllowed(d: TrackerDeps, usr: UsrLink, userId: string, result: unknown): string {
  const app = usr.app;
  if (result instanceof UsrError) {
    const why = result.reason;
    // usr's own 403 texts (usr src/server/lib/discord.ts `allow`), turned into what the admin does next.
    if (result.status === 403 && why.includes("invoker is not linked")) {
      return `Not linked to usr: you are not linked to usr yourself yet. Run \`/register\` here and finish signing up on usr, have a usr admin give you \`${app}:register\` and \`${app}:${MEMBER_ROLE}\` there, then run \`/allow\` on yourself and on them.`;
    }
    if (result.status === 403 && (why.includes(`lacks ${app}:register`) || why.includes("cannot grant roles"))) {
      return `Not linked to usr: you need both \`${app}:register\` and \`${app}:${MEMBER_ROLE}\` in usr; a usr admin gives them. Then run \`/allow\` again. They are on the tracker's list.`;
    }
    if (result.status === 403 && why.includes("outside the")) {
      return `Not linked to usr: usr's Discord service for the tracker's key is set to another app than \`${app}\` (TRACKER_USR_APP). Fix one to match; nothing was granted.`;
    }
    return `Not linked to usr: ${result.message}. They are on the tracker's list; run \`/allow\` again once it is fixed.`;
  }
  if (result instanceof Error) {
    d.log.error("usr allow failed", result);
    return "Not linked to usr: something went wrong. They are on the tracker's list; run `/allow` again to retry.";
  }
  const answer = result as AllowResult;
  const member = `${app}:${MEMBER_ROLE}`;
  if (!answer.roles.includes(member)) {
    // A backstop: usr refuses a role outside its service's app, so this means usr answered oddly.
    return `Not linked to usr: usr did not give them \`${member}\`. Check that the tracker's usr key's Discord service is set to app \`${app}\` (TRACKER_USR_APP).`;
  }
  let outcome: ReturnType<UsrLink["links"]["link"]>;
  try {
    outcome = usr.links.link(userId, answer.userId);
  } catch (err) {
    // link() checks for another holder inside its BEGIN IMMEDIATE transaction, so the unique index
    // never fires here: an error is the database itself failing.
    d.log.error("usr link failed", err);
    return "Not linked to usr: something went wrong keeping their usr link. They are on the tracker's list; run `/allow` again to retry.";
  }
  if (outcome === "gone") return "Not linked to usr: they left the tracker while usr was being asked.";
  if (outcome === "taken") return "Not linked to usr: usr's account for them is already linked to someone else here.";
  if (outcome === "unchanged") return "Linked to usr.";
  // usr moves a person's Discord link to another account it already had, for example when they
  // finish signing up while signed in to a usr account they already had (usr
  // docs/discord-registration.md): the id kept here was stale until this /allow learned the new one.
  // usr does not say whether that account finished signing up, so the /register pointer stays, conditionally.
  if (outcome === "relinked" && !answer.created)
    return "Linked to usr again, to another account usr already had for them (usr moves them there, for example, when they finish signing up with a usr account they already had); if they have not signed up there yet, they can with `/register`.";
  // usr made a new account only for someone it had never seen. An existing one may still be an
  // unfinished sign-up (usr does not say which), so the /register pointer stays, conditionally.
  if (!answer.created)
    return "Linked to usr, to the usr account it already had for them; if they have not signed up there yet, they can with `/register`.";
  return "Linked to usr: they can finish their usr sign-up with `/register`.";
}

/**
 * The reply to `/register`: when things arrive, and the disclosure (plan 1.1, 5.5, 5.8) -- docket's
 * `registrationText`, with the tracker's pause-after-three as its note.
 */
export function registeredText(user: User, first: boolean): string {
  return registrationText(user, {
    first,
    notes: [`Keep DMs from this server open: after ${PAUSE_AFTER} DMs in a row that cannot be delivered, your reminders pause until you next use a command.`],
  });
}

/**
 * `/register [hour] [zone]` (plan 5.8): the admitted person's first contact; running it again edits.
 * With the usr link on, run in a server, the answer also carries the person's one-time usr sign-up
 * link, until usr says they have signed up: for a linked person, and for a configured admin not yet
 * linked (usr's "open" link; the first admin cannot be `/allow`ed by anyone, usr
 * docs/discord-registration.md "First admin").
 */
export async function registerPerson(
  d: TrackerDeps,
  user: User,
  input: { displayName: string; hour?: number; zone?: string },
  guildId: string | null = null,
): Promise<string | OutsideStep> {
  const { text, saved } = await registerSettings(d, user, input);
  const usr = d.usr;
  if (!usr || !saved || user.discordId === null || usr.links.isSignedUp(user.id)) return text;
  const subject = usr.links.subjectOf(user.id);
  const linked = subject !== null;
  const firstAdmin = !linked && d.configuredAdmins.has(user.discordId);
  if (!linked && !firstAdmin) return text;
  if (guildId === null) return `${text}\n\nRun \`/register\` in the server to get your usr sign-up link.`;
  const discordId = user.discordId;
  const policy = firstAdmin ? "open" : "allow";
  return {
    outside: () => usr.client.registerLink({ discordId, guildId, policy }).catch((err: unknown) => err),
    finish: async (result) => {
      if (result === null) {
        usr.links.markSignedUp(user.id);
        return firstAdmin ? `${text}\n\nYou are signed up on usr. Once a usr admin gives you \`${usr.app}:register\` and \`${usr.app}:${MEMBER_ROLE}\` there, run \`/allow\` on yourself to link your tracker account.` : text;
      }
      if (result instanceof UsrError && result.status === 403 && subject !== null && result.reason.includes("not allowed yet")) {
        // usr no longer knows their Discord link (a usr admin removed it): forget ours, so /allow relinks.
        // An /allow while usr was being asked may have linked them anew; that link stays, and so does the answer.
        if (!usr.links.unlink(user.id, subject)) return text;
        return `${text}\n\nusr no longer has you on its list: ask an admin to run \`/allow\` for you again.`;
      }
      if (result instanceof Error) {
        // The detail names settings (TRACKER_USR_KEY and the like): for an admin, not for everyone.
        d.log.warn(`usr register-link failed: ${result instanceof UsrError ? result.message : String(result)}`);
        const detail = user.admin && result instanceof UsrError ? ` (${result.message})` : "";
        return `${text}\n\nI could not get your usr sign-up link${detail}. Try \`/register\` again later.`;
      }
      const link = result as RegisterLink;
      const after = firstAdmin ? ` Then have a usr admin give you \`${usr.app}:register\` and \`${usr.app}:${MEMBER_ROLE}\` there, and run \`/allow\` on yourself to link your tracker account.` : "";
      return `${text}\n\nFinish signing up on usr, where you will sign in to the web area: ${link.url}\nThe link works once and expires soon; \`/register\` gives a new one.${after}`;
    },
  };
}

async function registerSettings(d: TrackerDeps, user: User, input: { displayName: string; hour?: number; zone?: string }): Promise<{ text: string; saved: boolean }> {
  let updated: User;
  try {
    updated = await setPreferences(d.store, user.id, {
      ...(input.hour !== undefined ? { preferredHour: input.hour } : {}),
      ...(input.zone !== undefined ? { timeZone: input.zone } : {}),
    });
  } catch (err) {
    if (err instanceof PeopleError) return { text: err.message, saved: false };
    throw err;
  }
  updated = await d.store.updateUser(user.id, { displayName: clip(input.displayName, 100) });
  const first = !d.admissions.isRegistered(user.id);
  d.admissions.markRegistered(user.id, d.clock.now().toISOString());
  const zoneChanged = updated.timeZone !== user.timeZone;
  if (zoneChanged || updated.preferredHour !== user.preferredHour) await rescheduleOwned(d, updated, zoneChanged, user);
  return { text: registeredText(updated, first), saved: true };
}

/**
 * The web area's settings form (plan 5.10): the preferred hour and the zone together, validated as
 * `/register` validates them, with the same rescheduling. Returns null when saved, else the reason.
 */
export async function saveSettings(d: TrackerDeps, user: User, input: { hour: number; zone: string }): Promise<string | null> {
  let updated: User;
  try {
    updated = await setPreferences(d.store, user.id, { preferredHour: input.hour, timeZone: input.zone });
  } catch (err) {
    if (err instanceof PeopleError) return err.message;
    throw err;
  }
  const zoneChanged = updated.timeZone !== user.timeZone;
  if (zoneChanged || updated.preferredHour !== user.preferredHour) await rescheduleOwned(d, updated, zoneChanged, user);
  return null;
}

/** `/settings hour` (plan 1.1, 5.13): the hour a reminder without a time of day arrives. */
export async function setHour(d: TrackerDeps, user: User, hour: number): Promise<string> {
  if (hour === user.preferredHour) return `Your preferred hour is already ${String(hour).padStart(2, "0")}:00, ${user.timeZone} time.`;
  let updated: User;
  try {
    updated = await setPreferences(d.store, user.id, { preferredHour: hour });
  } catch (err) {
    if (err instanceof PeopleError) return err.message;
    throw err;
  }
  const moved = await rescheduleOwned(d, updated, false, user);
  const note = moved > 0 ? ` ${moved} recurring reminder(s) moved to it.` : "";
  return `Your preferred hour is now ${String(hour).padStart(2, "0")}:00, ${updated.timeZone} time.${note}`;
}

/**
 * A preferred-hour or zone edit cancels and replaces what is queued (plan 5.3): every active or
 * paused recurring task of the owner whose time depends on it -- all calendar and period tasks when the
 * zone moved, only those naming no hour when just the hour did. Returns how many moved.
 */
async function rescheduleOwned(d: TrackerDeps, owner: User, zoneChanged: boolean, before: User): Promise<number> {
  let moved = 0;
  // Paused ones too: a paused task keeps its queued run, which would otherwise fire at the old zone's
  // time on resume. docket's reschedule drops it and makes no next run for a paused task, so the run
  // it held is put back, re-timed to the new zone or hour for the same occurrence (retime.ts).
  const live = [...(await d.store.listTasks({ ownerId: owner.id, status: "active" })), ...(await d.store.listTasks({ ownerId: owner.id, status: "paused" }))];
  for (const task of live) {
    const s = task.schedule;
    if (!s || (s.kind !== "calendar" && s.kind !== "period")) continue;
    if (!zoneChanged && s.hour !== undefined) continue;
    // `run`, not `turn`: a zone change must reach every such task. Only execute-lane tasks are ever
    // reserved by the execute tick; a scout (calendar) is one, and `run` waits out that tick's hold.
    await d.locks.run(task.id, async () => {
      // Re-read under the lock: a run may have finished it since the list above.
      const current = await d.store.getTask(task.id);
      if (!current || (current.status !== "active" && current.status !== "paused")) return;
      const held = current.status === "paused" ? await heldRuns(d.store, current) : [];
      const { task: updated } = await rescheduleKeepingSnoozes(d, current, owner, s, owner.id);
      if (held.length > 0) await restoreHeldRun(d.store, updated, held, before, owner, d.clock.now());
    });
    moved++;
  }
  return moved;
}

/**
 * docket's `reschedule` -- cancel the queued scheduled runs, record the change, materialize the next
 * run. Since docket 0.4.0 it keeps a snooze's run (an instant the person asked for, not one the
 * schedule computed) and any run that has fired, which the tracker used to put back itself; since
 * 0.5.0 it keeps a run whose Job is out at the runner too, answers `jobOut` (the owner is told,
 * `JOB_OUT_NOTE`), and refuses a `once` schedule, old or new, while that Job is out
 * (`ScheduleError`: the edit would run the task twice; `onceJobOutRefusal` asks first). The one
 * path for a schedule change: a zone or hour move, and an edit on the web. The caller holds the
 * task's lock (locks.ts), as docket asks: a run firing mid-edit would materialize from the old
 * schedule beside the new one.
 */
export async function rescheduleKeepingSnoozes(
  d: TrackerDeps,
  task: Task,
  owner: User,
  schedule: Schedule,
  actorId: string,
): Promise<{ task: Task; jobOut: boolean }> {
  const { task: updated, jobOut } = await reschedule(d.store, task, owner, schedule, actorId, d.clock.now(), d.types[task.type]);
  return { task: updated, jobOut };
}

/** What an edit adds when a run of the task was already with the runner (docket's `jobOut`). */
export const JOB_OUT_NOTE = "A run of this task is already with the model runner: it still counts, and the new schedule follows it.";

/** The refusal for a schedule edit docket would refuse with `ScheduleError` (a `once` task whose run is out). */
export const ONCE_JOB_OUT = "That task's run is with the model runner now; change when it runs once that run is back.";

/**
 * docket's 0.5.0 rule, asked before anything is written: a `once` schedule (old or new) cannot change
 * while a queued run of the task has a Job out. Null when the edit may go ahead.
 */
export async function onceJobOutRefusal(d: Pick<TrackerDeps, "store">, task: Task, schedule: Schedule | null): Promise<string | null> {
  if (task.schedule?.kind !== "once" && schedule?.kind !== "once") return null;
  for (const o of await d.store.listOccurrences({ taskId: task.id, status: "queued" })) {
    if (await hasJobOut(d.store, o)) return ONCE_JOB_OUT;
  }
  return null;
}

export type Plan<T> = ({ ok: true } & T) | { ok: false; error: string };

/** What a create or an edit did: the task and the words for it, or why not. */
export type TaskResult = { ok: true; task: Task; text: string } | { ok: false; error: string };

/** Why `owner` may not make another task, or null: at most `MAX_LIVE_TASKS` active and paused, all types together. */
export async function liveTaskCap(d: Pick<TrackerDeps, "store" | "webEditor">, owner: User): Promise<string | null> {
  const active = await d.store.listTasks({ ownerId: owner.id, status: "active" });
  const paused = await d.store.listTasks({ ownerId: owner.id, status: "paused" });
  if (active.length + paused.length < MAX_LIVE_TASKS) return null;
  const where = d.webEditor ? " or delete one on the web" : "";
  return `You already have ${MAX_LIVE_TASKS} active or paused tasks, the most one person may. Finish one${where} first.`;
}

/** A result as a command's answer. */
export function said(r: TaskResult | { ok: true; text: string }): string {
  return r.ok ? r.text : r.error;
}

/** A paused task of the person's, and who could not be DMed (empty when paused for another reason). */
export interface PausedTask {
  task: Task;
  held: string[];
}

/** What `/tasks` and the web area's "my tasks" show: the active list (docket's), then the paused ones. */
export async function loadTaskList(d: Pick<TrackerDeps, "store" | "health">, user: User): Promise<{ entries: TaskListEntry[]; paused: PausedTask[] }> {
  const entries = await taskList(d.store, { userId: user.id, admin: user.admin });
  const paused: PausedTask[] = [];
  for (const task of await d.store.listTasks({ ownerId: user.id, status: "paused" })) {
    const held = [];
    for (const id of d.health.pausesFor(task.id).filter((u) => u !== user.id)) held.push((await d.store.getUser(id))?.displayName ?? id);
    paused.push({ task, held });
  }
  return { entries, paused };
}

/** `/tasks`: the person's own active tasks and the ones they receive, plus their paused ones, in one message. */
export async function listTasks(d: TrackerDeps, user: User): Promise<string> {
  const { entries, paused } = await loadTaskList(d, user);
  const now = d.clock.now();
  // One entry at a time, not docket's whole list split on "\n": a title may hold a newline (a web form's).
  const active: string[] = [];
  for (const entry of entries) active.push(`${formatTaskList([entry], user, now)}${await pagesNote(d, entry.task)}`);
  const pausedLines: string[] = [];
  for (const { task, held } of paused) {
    const note = await pagesNote(d, task);
    pausedLines.push(
      held.length === 0
        ? `Paused: \`${task.id}\` ${task.title}${note}`
        : `Paused: \`${task.id}\` ${task.title}${note} -- I could not DM ${heldNames(held)}; \`/task resume ${task.id}\` goes on without them.`,
    );
  }
  return fitTaskList(active, pausedLines, d.webEditor);
}

/**
 * What `/tasks` adds to a browser research request's line (0.28.0): that its pages come from the
 * owner's browser, how many are in, and while it waits for them, that it does; and to a request
 * waiting for pages for a fuller pass (0.29.0), how many are in and that it waits.
 */
export async function pagesNote(d: Pick<TrackerDeps, "store" | "sources">, task: Task): Promise<string> {
  const n = d.sources?.count(task.id) ?? 0;
  const pages = `${n} ${n === 1 ? "page" : "pages"} in`;
  if (!sentResearch(task)) return (await awaitingPages(d.store, task)) ? ` (${pages}; waiting for pages for a fuller pass)` : "";
  return (await waitingForPages(d.store, task)) ? ` (sources: browser, ${pages}; waiting for pages)` : ` (sources: browser, ${pages})`;
}

/** The most people one paused line of `/tasks` names: a task's recipients are not capped, and each name is up to 100 characters. */
const MAX_HELD_NAMES = 3;

/** Who a paused task could not DM, for `/tasks`: the first few by name, then how many more. */
function heldNames(held: readonly string[]): string {
  if (held.length <= MAX_HELD_NAMES) return held.join(", ");
  return `${held.slice(0, MAX_HELD_NAMES).join(", ")} and ${held.length - MAX_HELD_NAMES} more`;
}

/** docket's `formatTaskList` for an empty list: `/tasks` with no active task says so, whatever is paused. */
const NO_ACTIVE_TASKS = "You have no active tasks.";

/**
 * `/tasks`' answer in one message of at most `max` characters (rackbops-bot-plugins#161), cut only
 * between whole lines. `active` holds one line per active task (a line may hold a newline: a title
 * can), none meaning {@link NO_ACTIVE_TASKS}; `paused` one per paused task. Always shown in the
 * documented order, the active lines and then the paused ones; when that is too long, the room goes
 * in this order of preference:
 *
 * 1. The paused lines, in preference to the active ones that do not fit: a paused task sends nothing
 *    until it is resumed, and the id this list shows is what `/task resume` needs. As many as fit,
 *    then `...and N more paused.`
 * 2. The active lines in the room left, then `...and N more active.`
 * 3. With the web area set up, when anything was left out, one closing line pointing to `/web`, which
 *    lists them all. Without it there is none: nothing else lists them, and the counts say what is missing.
 *
 * Every note's own length is counted. `max` must leave room for the three notes (under 100
 * characters); `MAX_ANSWER` does.
 */
export function fitTaskList(active: readonly string[], paused: readonly string[], webEditor: boolean, max = MAX_ANSWER): string {
  const render = (a: number, p: number): string => {
    const lines = active.length === 0 ? [NO_ACTIVE_TASKS] : active.slice(0, a);
    if (a < active.length) lines.push(`...and ${active.length - a} more active.`);
    lines.push(...paused.slice(0, p));
    if (p < paused.length) lines.push(`...and ${paused.length - p} more paused.`);
    if (webEditor && (a < active.length || p < paused.length)) lines.push("The web area lists them all: `/web`.");
    return lines.join("\n");
  };
  const fits = (a: number, p: number) => render(a, p).length <= max;
  // The paused lines that fit beside the fewest active characters: none of the active lines (their
  // note instead), or all of them (no note), whichever is shorter. A whole list that fits is kept whole.
  const p = mostThatFit(paused.length, (k) => fits(0, k) || fits(active.length, k));
  const a = mostThatFit(active.length, (k) => fits(k, p));
  return render(a, p);
}

/**
 * The most of `n` lines that fit: all of them, or else the most before the first that does not.
 * Below `n` each line kept adds at least its newline while its note can shrink by only a digit, so
 * the length never shrinks there; at `n` the note goes, so all `n` can fit when `n - 1` do not.
 */
function mostThatFit(n: number, fits: (k: number) => boolean): number {
  if (fits(n)) return n;
  let k = 0;
  while (k + 1 < n && fits(k + 1)) k++;
  return k;
}

/**
 * A Lanes for replies only: answering never sends, so its Notifier is the tracker's but unused. The
 * caller holds the task's lock (`answerOnce`, press.ts), since docket's "once per run" holds only
 * while a task's replies and runs go one at a time.
 */
export function replyLanes(d: TrackerDeps): Lanes {
  return new Lanes({ store: d.store, clock: d.clock, types: d.types, notifier: d.notifier });
}

/** The task, when `user` owns it; null for an unknown id and for anyone else's alike. */
export async function ownTask(d: Pick<TrackerDeps, "store">, user: User, taskId: string): Promise<Task | null> {
  const task = await visibleTask(d.store, { userId: user.id, admin: false }, taskId.trim());
  return task && task.ownerId === user.id ? task : null;
}

/**
 * Whether a run is one an owner's `/task done`, `snooze` or `decide` may be about: it ended (`done`,
 * `failed`), or it has fired (docket 0.4.0: its record stored) and is still `running` or was put
 * back to finish (`queued`). A `running` or `queued` run with no record has sent nothing, so there
 * is nothing about it to answer. A fired run is `done` while it still owes a send to anyone, so a run
 * that still owes delivery counts; one still finishing counts too, and docket refuses it with "still
 * finishing" (`STILL_FINISHING`) rather than this picking an older run behind it.
 */
export function answerable(o: Occurrence): boolean {
  if (o.status === "done" || o.status === "failed") return true;
  return (o.status === "running" || o.status === "queued") && hasFired(o);
}

/** The task's latest answerable run: the one docket's `Lanes.reply` asks a host to pick. */
export async function latestRun(d: Pick<TrackerDeps, "store">, taskId: string): Promise<Occurrence | null> {
  return (await d.store.listOccurrences({ taskId })).filter(answerable).at(-1) ?? null;
}

/**
 * `/task done` and `/task snooze` (plan 5.5, item 34): the owner answers the task's latest fired
 * run -- the one docket's `Lanes.reply` asks a host to pick -- with docket deciding whether it may.
 * Picked and answered under the task's lock, so a run of the task never lands in between.
 */
export async function answerLatest(
  d: TrackerDeps,
  user: User,
  input: { taskId: string; kind: "done" | "snooze"; until?: string },
): Promise<string> {
  if (input.until !== undefined && input.until.trim().length > MAX_WHEN) return `\`until\` is longer than ${MAX_WHEN} characters.`;
  const task = await ownTask(d, user, input.taskId);
  if (!task) return NO_SUCH_TASK;
  return d.locks.turn(task.id, () => answerLatestLocked(d, user, task, input), () => TASK_BUSY);
}

async function answerLatestLocked(d: TrackerDeps, user: User, task: Task, input: { kind: "done" | "snooze"; until?: string }): Promise<string> {
  const latest = await latestRun(d, task.id);
  if (!latest) return "That task has not reminded you yet, so there is nothing to answer.";
  let payload: unknown = null;
  if (input.kind === "snooze" && input.until !== undefined && input.until.trim() !== "") {
    const parsed = parseWhen(input.until, d.clock.now(), { zone: user.timeZone, defaultHour: user.preferredHour });
    if (!parsed.ok) return parsed.error;
    payload = { until: parsed.at.toISOString() };
  }
  try {
    const outcome = await replyLanes(d).reply({ taskId: task.id, occurrenceId: latest.id, userId: user.id, kind: input.kind, payload });
    return answeredText(input.kind, outcome?.snoozeUntil ?? null, user, d.clock.now());
  } catch (err) {
    if (err instanceof ReplyRefusedError) return err.message;
    throw err;
  }
}

/** What an answered run says, on a button's message or a command's reply. */
export function answeredText(kind: string, snoozeUntil: Date | null, user: User, now: Date): string {
  if (kind === "snooze" && snoozeUntil) return `Snoozed until ${formatInstant(snoozeUntil, user.timeZone, now)}.`;
  if (kind === "done") return "Marked done.";
  return "Recorded.";
}
