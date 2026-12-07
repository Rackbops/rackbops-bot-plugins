import { type Actor, createTask, type Schedule, type TaskPatch, type User } from "@rackbops/docket-core";
import {
  EXCLUDE_CHARS,
  isEbayHost,
  MAX_EXCLUDE,
  MAX_WANT_NOTES,
  money,
  nobleKnightProduct,
  nobleKnightSource,
  pageSource,
  parseBggThingId,
  parseExclude,
  type Source,
  SourceMiss,
  searchWords,
  type WantConfig,
  type WantPlace,
  wanted,
  wantPlaces,
} from "@rackbops/docket-types";
import { clip, liveTaskCap, NO_LONGER_LISTED, NO_SUCH_TASK, type Plan, rescheduleKeepingSnoozes, said, type TaskResult, type TrackerDeps } from "./actions.js";
import type { Step } from "./discord.js";
import { applyEdit, busyTask, nextRun, owned, refusingScheduleError, same, savedText } from "./edit.js";
import { FetchRefusedError, RAW_BODY, urlProblem } from "./fetch.js";
import { type InboxSite, inboxSite, newInboxKey } from "./inbox.js";
import { CURRENCY_LENGTH, MAX_CONFIRM_TEXT, MAX_EXCLUDE_TEXT, MAX_TITLE, MAX_URL } from "./limits.js";

/**
 * `/want`'s rules (category 2; rackbops-bot-plugins#83), for the command, the web editor and the task
 * API alike, over the wantlist type (docket-types' `wantlist`). Three answers to "where do I look":
 *
 * - `page`: a listing or search page the owner pastes. Checked like `/price`'s page, then read once
 *   outside the queue, so the owner hears at once whether it carries listings the watcher can read;
 *   the task is made only when it does.
 * - `bgg`: a BoardGameGeek game, read through BGG's API while `TRACKER_BGG_TOKEN` is set (`d.bgg`);
 *   without it (BGG declined the application), an inbox watch for BGG, as for eBay below.
 * - `ebay`, with the bot's eBay keys (`TRACKER_EBAY_CLIENT_*`, `d.ebay`; Rod, 2026-10-20, "Build it"):
 *   one search a look through eBay's own Browse API (docket-types' `ebaySource`, ebay.ts), the only
 *   way the tracker reads eBay -- it still never opens an eBay page. `target` is the words to search
 *   for, the name when none are given; a listing counts only when its title has every word. A look is
 *   one of the app's 5,000 Browse calls a day, so it looks every hour by default (`DEFAULT_EBAY_HOURS`).
 *   A watch made before the keys were set stays an inbox watch. One made with them keeps searching
 *   the API if the keys are later removed, and so fails each look (its owner is told once).
 * - `ebay` without the keys: an inbox watch (docket-types' `inbox` source, inbox.ts). The want-list watcher never
 *   opens eBay, and an inbox watch opens neither eBay nor BGG: Rod's rule, 2026-10-05; scoped to
 *   the watcher by roshne, 2026-10-11 (#165). The listings reach the watch when someone
 *   sends them in -- the owner's own browser, Claude in Chrome searching eBay for them, through
 *   the task API's `POST /tasks/<id>/listings`, or eBay's saved-search alert emails (mail.ts, 0.25.0) -- and the
 *   watch DMs the new ones as any watch does. The answer still hands over the eBay search, with
 *   the price cap in it, so the owner can save it on eBay too.
 *
 * - `shopify`: new copies in stock at Shopify stores, one Shopify catalog search per look through
 *   Firecrawl (docket-types' `shopifySource`) while `TRACKER_FIRECRAWL_KEY` is set (`d.shopify`).
 *   `target` is the words to search for, the name when none are given. Each look costs 5 Firecrawl
 *   credits, so it looks once a day by default (Rod, 2026-10-19: "add Shopify to watches, daily")
 *   and never more often than that (`MIN_SHOPIFY_HOURS`).
 *
 * An inbox watch's config is docket's `WantConfig` with `source: "inbox"` and a `target` that is
 * its inbox key, `ebay-` or `bgg-` and 24 random hex digits (`newInboxKey`): unguessable, and
 * never the words, so two watches for the same thing never share an inbox. The words to search for
 * live beside it in the config as `search` (the host's own field, which docket's types ignore),
 * the name when none are given, and a BGG game's id, when one was named, as `game`. The task API
 * shows both (`site`, `search`, `game`), so a browser helper reads `GET /tasks` to know what to
 * look for, at what top price. Neither is editable, as no watch's target is: to look for other
 * words, make a new watch. Reading an inbox costs nothing, so an inbox watch polls every hour by
 * default (`DEFAULT_INBOX_HOURS`). Without the web area there is no task API to send listings in
 * through, so an inbox watch is refused (`INBOX_OFF`) rather than made to wait forever. The guard
 * reads `TRACKER_WEB_URL` only: the host does not tell a plugin whether its HTTP is served, so with
 * the URL set and the bot's `HTTP_PORT` unset a watch is made that nothing can send listings to.
 *
 * A watch is judged (docket-types' `wantjudge`: the model looks at each new listing before it is DMed)
 * whenever the model runner is set up (`d.research`), unless the owner says `judge: false`; without
 * the runner it is a plain watch, and `judge: true` is refused. An eBay API watch may be judged since
 * tracker 0.42.0: city-hall erases its Job once it ends (`startWant`). Which it is stays fixed once made,
 * since a task's type is: to change it, make a new watch.
 *
 * `exclude` (docket#77, the Arkham pilot of rackbops-bot-plugins#368): words or phrases, one
 * comma-separated field, that rule a listing out when its title holds one (docket-types'
 * `isExcluded`), from any source. Kept in the config as docket's list; editable, and cleared by an
 * empty field or `-`. For a watch searched by its words (Shopify, eBay's API), a one-word entry that
 * is one of those words is refused: every listing such a watch keeps has that word, so it would
 * leave out every one.
 *
 * `confirm` and `unconfirmed` (docket#87, docket 0.20.0, the Arkham pilot of #368, Rod 2026-10-30:
 * "leave it out, then double check any that don't have it"): words or phrases in the same one-field
 * form. A listing whose title has no `confirm` word is read in full where its source can (eBay's
 * getItem), then told if that has one, ruled out if its title or full listing has an `unconfirmed`
 * word, and otherwise told marked to check. Plain watches only: a judged watch's listings are the
 * model's to check; a watch with them is plain unless `judge` is given.
 *
 * `notes` (docket 0.22.0, L3 of #368): a judged watch's notes for the model, in the owner's words
 * (`notesPlan`): what counts, what to skip. Editable, cleared by an empty field or `-`; refused on a
 * plain watch.
 * `unconfirmed` needs `confirm`. A `confirm` word the watch searches for (Shopify, eBay's API) is kept:
 * every listing found there has it and so is confirmed, which is what an empty field does too, so
 * nothing is lost (Rod, 2026-12-07: "it seems to be catching on this, which is not confirm"). Only
 * `exclude` refuses a searched word, since that would leave out every listing.
 */

export const MAX_WANT_TASKS = 20;
export const DEFAULT_PAGE_HOURS = 12;
export const DEFAULT_BGG_HOURS = 24;
/** An inbox watch's default: reading the listings sent in is free, so it looks often. */
export const DEFAULT_INBOX_HOURS = 1;
/** A Shopify watch's default and its floor: each look is a paid Firecrawl search (5 credits). */
export const DEFAULT_SHOPIFY_HOURS = 24;
/** An eBay API watch's default: one Browse call a look, of the app's 5,000 a day. */
export const DEFAULT_EBAY_HOURS = 1;
export const MIN_SHOPIFY_HOURS = 24;
export const MAX_WANT_HOURS = 168;
export const MAX_WANT_PRICE = 10_000_000;
export const WANT_SOURCES = ["page", "bgg", "ebay", "shopify", "nobleknight"] as const;
export type WantSource = (typeof WANT_SOURCES)[number];

export const WANT_OFF = "The want-list watcher is not available on this bot.";
export const INBOX_OFF =
  "Watching eBay or BoardGameGeek needs this bot's web area: listings are sent in through its task API, and this bot has no web area set up. A listing page (`source: page`) works now.";
export const SHOPIFY_OFF = "Searching Shopify stores needs a Firecrawl key, and this bot has none set up. A listing page (`source: page`) works now.";
export const JUDGE_OFF = "Checking listings with the model needs the model runner, which this bot does not have set up. Leave `judge` out for a plain watch.";
export const EBAY_USD = "eBay's search here is eBay US, which prices in USD: leave `currency` out, or make it USD.";
export const NOBLE_KNIGHT_USD = "I read Noble Knight's prices in USD: leave `currency` out, or make it USD.";
export const WANT_TYPES: ReadonlySet<string> = new Set(["wantlist", "wantjudge"]);
export const NOBLE_KNIGHT_TARGET = "a Noble Knight product page's address, such as `https://www.nobleknight.com/P/2148112695` (its search pages are closed to bots)";
export const EBAY_PAGE = "A want-list watch never opens eBay's pages. Use `source: ebay` instead: it searches eBay through eBay's own API when this bot has eBay keys, and otherwise makes a watch that the eBay listings you send in reach; either way I DM you the new ones.";

/** A watch's config as the host keeps it: docket's, plus an inbox watch's words and BGG game (see above). */
export type WatchConfig = WantConfig & {
  /** An inbox watch's words to search for: the name when none were given. */
  search?: string;
  /** A BGG inbox watch's game id, when one was named. */
  game?: string;
};

export interface WantInput {
  name: string;
  /** One source, or several separated by commas: one watch that looks in each (docket 0.29.0 `also`). */
  source: string;
  /** Each place's own target, for a watch of several places: a page or Noble Knight address, a BGG game, or words to search for. */
  targets?: Partial<Record<WantSource, string>>;
  /** The page's address or the BGG game; for `ebay` (and `bgg` without its API), the words to search for (the name when empty), or for BGG a game. */
  target?: string;
  max?: number;
  currency?: string;
  hours?: number;
  /** Words or phrases that rule a listing out, separated by commas. */
  exclude?: string;
  /** Words or phrases that confirm a listing is the thing, separated by commas (plain watches). */
  confirm?: string;
  /** Words or phrases that rule out a listing `confirm` did not confirm, separated by commas. */
  unconfirmed?: string;
  /** Whether the model looks at each new listing first; left out, it does whenever it can. */
  judge?: boolean;
  /** A judged watch's notes for the model, in the owner's words: what counts, what to skip. */
  notes?: string;
}

/** Every field optional: one left out keeps the task's own; an empty `max`, `currency`, `exclude`, `confirm` or `unconfirmed`, or `-`, clears it. */
export interface WantEdit {
  name?: string;
  max?: number | null;
  currency?: string;
  hours?: number;
  exclude?: string;
  confirm?: string;
  unconfirmed?: string;
  /** A judged watch's notes; an empty field or `-` clears them. */
  notes?: string;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

interface Limits {
  name: string;
  hours: number;
  maxPrice?: number;
  currency?: string;
}

function limitsPlan(input: { name: string; max?: number | undefined; currency?: string | undefined; hours?: number | undefined }, defaultHours: number, minHours = 1): Plan<{ limits: Limits }> {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (name.length === 0) return { ok: false, error: "Name what you want, for example `Wingspan Oceania expansion`." };
  if (name.length > MAX_TITLE) return { ok: false, error: `That name is longer than ${MAX_TITLE} characters.` };
  const hours = input.hours ?? defaultHours;
  if (!Number.isInteger(hours) || hours < minHours || hours > MAX_WANT_HOURS) {
    const why = minHours > 1 ? " (each Shopify look is a paid Firecrawl search)" : "";
    return { ok: false, error: `\`hours\` is a whole number from ${minHours} to ${MAX_WANT_HOURS}${why}.` };
  }
  if (input.max !== undefined && (!Number.isFinite(input.max) || input.max <= 0 || input.max > MAX_WANT_PRICE)) {
    return { ok: false, error: "`max` is a price above 0." };
  }
  const currency = (input.currency ?? "").trim().toUpperCase();
  if (currency && !new RegExp(`^[A-Z]{${CURRENCY_LENGTH}}$`).test(currency)) return { ok: false, error: "`currency` is a three-letter code, such as USD or EUR." };
  return {
    ok: true,
    limits: { name, hours, ...(input.max !== undefined ? { maxPrice: input.max } : {}), ...(currency ? { currency } : {}) },
  };
}

/**
 * A watch's exclude words from its one field: at most `MAX_EXCLUDE` distinct entries of
 * `EXCLUDE_CHARS`, at least one with a word in it, and for a watch searched by `words`, no one-word
 * entry that is one of them (it would exclude every listing).
 */
export function excludePlan(text: string | undefined, words: string | null): Plan<{ exclude: string[] }> {
  const planned = wordsPlan("exclude", text, MAX_EXCLUDE_TEXT, words, "investigator", "so every listing it finds has it and none would be left");
  return planned.ok ? { ok: true, exclude: planned.words } : planned;
}

/**
 * One words field (`exclude`, `confirm`, `unconfirmed`) by `excludePlan`'s rules; `every` says why a
 * searched word is refused, or is null where one is allowed.
 */
function wordsPlan(field: string, text: string | undefined, max: number, words: string | null, example: string, every: string | null, kept = false): Plan<{ words: string[] }> {
  const raw = (text ?? "").trim();
  if (raw === "" || raw === "-") return { ok: true, words: [] };
  // `kept` measures the words as they are kept and read back (joined by ", "), so a field that is
  // accepted always fits again when an edit sends it back unchanged.
  const length = kept ? parseExclude(raw).join(", ").length : raw.length;
  if (raw.length > MAX_EXCLUDE_TEXT || length > max) return { ok: false, error: `\`${field}\` is longer than ${max} characters.` };
  const entries = raw.split(/[,\n]/).map((e) => e.trim()).filter((e) => e !== "");
  const long = entries.find((e) => e.length > EXCLUDE_CHARS);
  if (long !== undefined) return { ok: false, error: `Each word or phrase in \`${field}\` is at most ${EXCLUDE_CHARS} characters.` };
  // Counted as `parseExclude` keeps them: repeats and entries with no words are not entries.
  const distinct = new Set(entries.map((e) => searchWords(e).join(" ")).filter((k) => k !== ""));
  if (distinct.size > MAX_EXCLUDE) return { ok: false, error: `\`${field}\` takes at most ${MAX_EXCLUDE} words or phrases, separated by commas.` };
  if (distinct.size === 0) return { ok: false, error: `\`${field}\` needs words or phrases, separated by commas, such as \`${example}\`.` };
  const parsed = parseExclude(raw);
  if (words !== null && every !== null) {
    const searched = new Set(searchWords(words));
    const hit = parsed.find((e) => {
      const w = searchWords(e);
      return w.length === 1 && searched.has(w[0] as string);
    });
    if (hit !== undefined) return { ok: false, error: `\`${field}\` has "${hit}", a word this watch searches for, ${every}.` };
  }
  return { ok: true, words: parsed };
}

export const CONFIRM_JUDGED = "`confirm` and `unconfirmed` are for a plain watch: the model checks a judged watch's listings itself. Leave them out, or make the watch with `judge: false`.";
export const NOTES_PLAIN = "`notes` are for the model, so only a judged watch takes them. Leave them out, or make the watch with `judge: true`.";
export const NOTES_LONG = `\`notes\` is longer than ${MAX_WANT_NOTES} characters.`;

/**
 * A judged watch's notes (docket 0.22.0 `WantConfig.notes`, L3 of #368: "an investigator bundle with
 * no campaign is not a match"): trimmed, "" for none (an empty field or `-`); refused on a plain
 * watch, which has no model to read them, and past `MAX_WANT_NOTES`.
 */
export function notesPlan(notes: string | undefined, judged: boolean): Plan<{ notes: string }> {
  const n = notes === undefined || notes.trim() === "-" ? "" : notes.trim();
  if (n === "") return { ok: true, notes: "" };
  if (!judged) return { ok: false, error: NOTES_PLAIN };
  if (n.length > MAX_WANT_NOTES) return { ok: false, error: NOTES_LONG };
  return { ok: true, notes: n };
}

export const UNCONFIRMED_ALONE = "`unconfirmed` rules out listings that `confirm` did not confirm, so it needs `confirm` words too.";

/**
 * A watch's `confirm` and `unconfirmed` words, by `wordsPlan`; `judged` refuses either. Neither
 * refuses a word the watch searches for: such a `confirm` word confirms every listing found there,
 * as an empty field would.
 */
export function confirmPlan(confirm: string | undefined, unconfirmed: string | undefined, judged: boolean): Plan<{ confirm: string[]; unconfirmed: string[] }> {
  const c = wordsPlan("confirm", confirm, MAX_CONFIRM_TEXT, null, "campaign", null, true);
  if (!c.ok) return c;
  const u = wordsPlan("unconfirmed", unconfirmed, MAX_CONFIRM_TEXT, null, "investigator", null, true);
  if (!u.ok) return u;
  if (judged && (c.words.length > 0 || u.words.length > 0)) return { ok: false, error: CONFIRM_JUDGED };
  if (u.words.length > 0 && c.words.length === 0) return { ok: false, error: UNCONFIRMED_ALONE };
  return { ok: true, confirm: c.words, unconfirmed: u.words };
}

/** A stored words field as one comma-separated field again (a stored string is kept as it is). */
export function wordsText(value: unknown): string {
  return Array.isArray(value) ? value.filter((e) => typeof e === "string").join(", ") : typeof value === "string" ? value : "";
}

/** The eBay search the owner saves on eBay: the words, used and new, with the price cap as eBay's own. */
export function ebaySearchUrl(words: string, max?: number): string {
  const q = new URLSearchParams({ _nkw: words });
  if (max !== undefined) q.set("_udhi", String(max));
  return `https://www.ebay.com/sch/i.html?${q.toString()}`;
}

/** The default hours between looks for a watch of `source` (`inbox` for both eBay and BGG without its API). */
export function defaultWantHours(source: string): number {
  if (source === "shopify") return DEFAULT_SHOPIFY_HOURS;
  if (source === "ebay") return DEFAULT_EBAY_HOURS;
  return source === "inbox" ? DEFAULT_INBOX_HOURS : source === "bgg" ? DEFAULT_BGG_HOURS : DEFAULT_PAGE_HOURS;
}

/** The fewest hours between looks for a watch of `source`: a Shopify look is paid for. */
export function minWantHours(source: string): number {
  return source === "shopify" ? MIN_SHOPIFY_HOURS : 1;
}

/** The site an inbox watch is for, from its key; null for a page or BGG watch. */
export function watchSite(c: WantConfig): InboxSite | null {
  return c.source === "inbox" ? inboxSite(c.target) : null;
}

/** Where a watch looks, in a sentence's words. */
export function watchWhere(c: WantConfig): string {
  const site = watchSite(c);
  if (site === "ebay") return "what you send in from eBay";
  if (site === "bgg") return "what you send in from BoardGameGeek";
  if (c.source === "inbox") return "what is sent in";
  if (c.source === "shopify") return `Shopify stores' search for "${c.target}"`;
  if (c.source === "ebay") return `eBay's search for "${c.target}"`;
  if (c.source === "nobleknight") return "Noble Knight's page for it";
  return c.source === "bgg" ? "BoardGameGeek's marketplace" : "that page";
}

/**
 * Each place a watch looks in, as a one-place watch with the watch's limits and words (docket's
 * `wantPlaces`): one for a watch made before several places, more for one made with them.
 */
export function watchPlaces(c: WatchConfig): WatchConfig[] {
  const { also: _also, search: _search, game: _game, ...limits } = c;
  return wantPlaces(c).map((p) => ({
    ...limits,
    source: p.source,
    target: p.target,
    ...(p.search !== undefined ? { search: p.search } : {}),
    ...(p.game !== undefined ? { game: p.game } : {}),
  }));
}

/** Where a watch looks, every place, in a sentence's words. */
export function watchWhereAll(c: WatchConfig): string {
  const each = watchPlaces(c).map(watchWhere);
  return each.length <= 1 ? (each[0] ?? watchWhere(c)) : `${each.slice(0, -1).join(", ")} and ${each.at(-1)}`;
}

/**
 * How listings reach an inbox watch, for its confirmation: never by the tracker opening the site.
 * `alerts` is the owner's alert address (mail.ts) while the alert-email route is on, else null.
 */
function inboxNote(c: WatchConfig, taskId: string, alerts: string | null): string[] {
  const site = watchSite(c);
  const words = c.search ?? "";
  const send = `send them in through the task API (\`POST /tasks/${taskId}/listings\`, with a token from the web area's API tokens page)`;
  if (site === "ebay") {
    const cap = c.maxPrice !== undefined ? ` at or under ${money(c.maxPrice, c.currency ?? "")}` : "";
    return [
      alerts
        ? `This watch never opens eBay itself. Listings reach it from eBay's saved-search alert emails, and when you search eBay in your own browser with Claude in Chrome and ${send}.`
        : `This watch never opens eBay itself. Listings reach it when you search eBay in your own browser with Claude in Chrome and ${send}.`,
      `The eBay search for "${words}"${cap}: <${ebaySearchUrl(words, c.maxPrice)}>`,
      ...(alerts
        ? [
            `For the alert emails: save that search on eBay with email alerts on, and have your mail forward eBay's alerts to ${alerts} (yours alone; keep it private). I match an alert to this watch by its words, so keep the saved search's words the same as this watch's.`,
          ]
        : []),
    ];
  }
  if (site === "bgg") {
    const what = c.game !== undefined ? `BGG game ${c.game}` : `"${words}"`;
    return [
      `This bot has no BoardGameGeek API access (BGG did not approve its application), and this watch never opens BGG's pages itself. Listings reach it when you look at BGG's marketplace in your own browser with Claude in Chrome and ${send}.`,
      `What to look for: ${what}.`,
    ];
  }
  return [];
}

async function liveWants(d: TrackerDeps, user: User): Promise<number> {
  let n = 0;
  for (const type of WANT_TYPES) {
    for (const status of ["active", "paused"] as const) n += (await d.store.listTasks({ ownerId: user.id, status, type })).length;
  }
  return n;
}

/** Whether a new watch is judged, or why it cannot be. */
function judgePlan(d: TrackerDeps, asked: boolean | undefined): Plan<{ judge: boolean }> {
  const can = d.research === true && d.types.wantjudge !== undefined;
  if (asked === true && !can) return { ok: false, error: JUDGE_OFF };
  return { ok: true, judge: asked ?? can };
}

function atCap(d: Pick<TrackerDeps, "webEditor">): string {
  const where = d.webEditor ? ", or delete one on the web," : "";
  return `You already watch for ${MAX_WANT_TASKS} things, the most one person may. Stop one with \`/task done\`${where} first.`;
}

/** A `/want` that passed its checks: the task to make. */
export interface PendingWant {
  title: string;
  hours: number;
  config: WatchConfig;
  judge: boolean;
}

/**
 * The order a watch's places are kept in (Rod, 2026-11-15: several places in one watch): a place
 * read on every look first, then eBay (whose API watch keeps no data) and Shopify (a paid search,
 * the one place that may be read less often than the watch looks), so neither is a several-place
 * watch's first place.
 */
const PLACE_ORDER: readonly WantSource[] = ["page", "nobleknight", "bgg", "ebay", "shopify"];

export const SOURCE_WORDS = "`source` is page, bgg, ebay, shopify or nobleknight, or several of them separated by commas.";

/** The sources `raw` names: one, or several separated by commas, each once, in `PLACE_ORDER`; none is a page. */
export function sourcesPlan(raw: string): Plan<{ sources: WantSource[] }> {
  const named = raw.split(",").map((s) => s.trim().toLowerCase()).filter((s) => s !== "");
  if (named.length === 0) return { ok: true, sources: ["page"] };
  if (named.some((s) => !(WANT_SOURCES as readonly string[]).includes(s))) return { ok: false, error: SOURCE_WORDS };
  return { ok: true, sources: PLACE_ORDER.filter((s) => named.includes(s)) };
}

/** Whether `source` is an inbox watch on this bot: eBay without the eBay keys, BGG without its API. */
function inboxSiteOf(d: TrackerDeps, source: WantSource): InboxSite | null {
  return source === "ebay" && !d.ebay ? "ebay" : source === "bgg" && !d.bgg ? "bgg" : null;
}

/** One place a watch looks in, as kept: docket's `WantPlace` with an inbox place's words and game. */
type WatchPlace = Pick<WatchConfig, "source" | "target" | "search" | "game">;

/** One place's checks: its target read as its source reads it; `words` is what a searched place searches for. */
function placePlan(d: TrackerDeps, source: WantSource, rawTarget: string | undefined, name: string): Plan<{ place: WatchPlace; words: string | null }> {
  if (source === "shopify" && !d.shopify) return { ok: false, error: SHOPIFY_OFF };
  // eBay without the eBay keys, and BGG while the bot has no BGG API access, are inbox watches.
  const site = inboxSiteOf(d, source);
  // Searched by its words: Shopify's catalog, and eBay through its API.
  const searched = source === "shopify" || (source === "ebay" && d.ebay === true);
  const target = (rawTarget ?? "").trim();
  if (searched) {
    // The words to search for, the name when none are given.
    const words = (target || name).replace(/\s+/g, " ");
    if (words.length > MAX_TITLE) return { ok: false, error: `The words to search for are longer than ${MAX_TITLE} characters.` };
    if (!/[\p{L}\p{N}]/u.test(words)) return { ok: false, error: `Give the words to search ${source === "ebay" ? "eBay" : "Shopify"} for, such as \`Wingspan Oceania expansion\`.` };
    return { ok: true, place: { source: source === "ebay" ? "ebay" : "shopify", target: words }, words };
  }
  if (site) {
    if (!d.webEditor || !d.inbox) return { ok: false, error: INBOX_OFF };
    // For BGG, a game named by its address or id is kept as the game; any other text is the words.
    const game = site === "bgg" && target ? parseBggThingId(target) : null;
    const search = (game === null && target ? target : name).replace(/\s+/g, " ");
    if (search.length > MAX_TITLE) return { ok: false, error: `The words to search for are longer than ${MAX_TITLE} characters.` };
    return { ok: true, place: { source: "inbox", target: newInboxKey(site), search, ...(game !== null ? { game: String(game) } : {}) }, words: null };
  }
  if (target.length === 0) {
    const what = source === "page" ? "the listing page's address" : source === "nobleknight" ? NOBLE_KNIGHT_TARGET : "the BGG game: its address or its id";
    return { ok: false, error: `\`target\` is ${what}.` };
  }
  if (target.length > MAX_URL) return { ok: false, error: `That address is longer than ${MAX_URL} characters.` };
  if (source === "page") {
    if (!d.fetch) return { ok: false, error: WANT_OFF };
    const problem = urlProblem(target);
    if (problem) return { ok: false, error: problem };
    if (isEbayHost(new URL(target).hostname)) return { ok: false, error: EBAY_PAGE };
    return { ok: true, place: { source: "page", target }, words: null };
  }
  if (source === "nobleknight") {
    if (!d.fetch) return { ok: false, error: WANT_OFF };
    const product = nobleKnightProduct(target);
    if (product === null) return { ok: false, error: `That is not a Noble Knight product page. \`target\` is ${NOBLE_KNIGHT_TARGET}.` };
    return { ok: true, place: { source: "nobleknight", target: product.url }, words: null };
  }
  const id = parseBggThingId(target);
  if (id === null) return { ok: false, error: "That is not a BGG game. Paste its address, such as `https://boardgamegeek.com/boardgame/266192/wingspan`, or its id." };
  return { ok: true, place: { source: "bgg", target: String(id) }, words: null };
}

const PLACE_NAME: Record<WantSource, string> = { page: "the listing page", bgg: "BoardGameGeek", ebay: "eBay", shopify: "Shopify", nobleknight: "Noble Knight" };

/**
 * A several-place watch's extra places, with Shopify's paid search kept to its floor: a watch that
 * looks more often reads Shopify at most every `MIN_SHOPIFY_HOURS` (docket's `everyHours`).
 */
function extraPlaces(places: readonly WatchPlace[], hours: number): WantPlace[] {
  return places.map((p) => ({ ...(p as WantPlace), ...(p.source === "shopify" && hours < MIN_SHOPIFY_HOURS ? { everyHours: MIN_SHOPIFY_HOURS } : {}) }));
}

/** `/want`'s checks, in the queue: the sources, their targets, the limits and the caps. */
export async function startWant(d: TrackerDeps, user: User, input: WantInput): Promise<Plan<{ start: PendingWant }>> {
  if (!d.types.wantlist) return { ok: false, error: WANT_OFF };
  const named = sourcesPlan(input.source);
  if (!named.ok) return named;
  const { sources } = named;
  const several = sources.length > 1;
  for (const source of sources) if (source === "shopify" && !d.shopify) return { ok: false, error: SHOPIFY_OFF };
  // A several-place watch looks as often as its most often read place does, and may look every hour.
  const kinds = sources.map((s) => (inboxSiteOf(d, s) ? "inbox" : s));
  const planned = limitsPlan(input, Math.min(...kinds.map(defaultWantHours)), several ? 1 : minWantHours(sources[0] as WantSource));
  if (!planned.ok) return planned;
  const { limits } = planned;
  if (sources.includes("ebay") && d.ebay === true && limits.currency && limits.currency !== "USD") return { ok: false, error: EBAY_USD };
  if (sources.includes("nobleknight") && limits.currency && limits.currency !== "USD") return { ok: false, error: NOBLE_KNIGHT_USD };
  // An eBay API watch keeps no eBay data (ebay-forget.ts). A judged one hands its listings to
  // city-hall's queue in its Job, which city-hall erases once it ends and never past six hours
  // (\`ebayJobForgetSeconds\`, Rackbops/city-hall#6; Rod, 2026-11-08), so it may be judged like any watch.
  // Confirm words make a plain watch unless the owner asked for the model, which \`confirmPlan\` refuses.
  // A several-place watch may be judged too (docket 0.31.0): the model checks what every place found.
  const confirming = [input.confirm, input.unconfirmed].some((v) => v !== undefined && v.trim() !== "" && v.trim() !== "-");
  const judged = confirming && input.judge !== true ? ({ ok: true, judge: false } as const) : judgePlan(d, input.judge);
  if (!judged.ok) return judged;
  const places: WatchPlace[] = [];
  const searched: string[] = [];
  for (const source of sources) {
    // One place takes `target` as it always has; several take each place's own, a search's words defaulting to the name.
    const target = several ? input.targets?.[source] : (input.targets?.[source] ?? input.target);
    const planned = placePlan(d, source, target, limits.name);
    if (!planned.ok) {
      // Name the field the caller used: its place's own box, unless it gave one place's `target`.
      const boxed = several || input.targets?.[source] !== undefined || (input.target === undefined && input.targets !== undefined);
      const error = boxed ? planned.error.replaceAll("`target`", `\`target_${source}\``) : planned.error;
      return { ok: false, error: several ? `${PLACE_NAME[source]}: ${error}` : error };
    }
    places.push(planned.place);
    if (planned.words !== null) searched.push(planned.words);
  }
  const words = searched.length > 0 ? searched.join(" ") : null;
  if ((await liveWants(d, user)) >= MAX_WANT_TASKS) return { ok: false, error: atCap(d) };
  const capped = await liveTaskCap(d, user);
  if (capped) return { ok: false, error: capped };
  const excluded = excludePlan(input.exclude, words);
  if (!excluded.ok) return excluded;
  const confirmed = confirmPlan(input.confirm, input.unconfirmed, judged.judge);
  if (!confirmed.ok) return confirmed;
  const noted = notesPlan(input.notes, judged.judge);
  if (!noted.ok) return noted;
  const [first, ...rest] = places as [WatchPlace, ...WatchPlace[]];
  const config: WatchConfig = {
    ...first,
    ...(rest.length > 0 ? { also: extraPlaces(rest, limits.hours) } : {}),
    ...(limits.maxPrice !== undefined ? { maxPrice: limits.maxPrice } : {}),
    ...(limits.currency ? { currency: limits.currency } : {}),
    ...(excluded.exclude.length > 0 ? { exclude: excluded.exclude } : {}),
    ...(confirmed.confirm.length > 0 ? { confirm: confirmed.confirm } : {}),
    ...(confirmed.unconfirmed.length > 0 ? { unconfirmed: confirmed.unconfirmed } : {}),
    ...(noted.notes ? { notes: noted.notes } : {}),
  };
  return { ok: true, start: { title: limits.name, hours: limits.hours, config, judge: judged.judge } };
}

export type WantPreview = { ok: true; text: string } | { ok: false; error: string };

/** A page's first read, outside the queue: how many listings it carries now, or why it cannot be watched. A BGG game is not read here. */
export async function previewWant(d: TrackerDeps, start: PendingWant): Promise<WantPreview> {
  if (start.config.source === "nobleknight") return previewNobleKnight(d, start);
  if (start.config.source !== "page") return { ok: true, text: "" };
  try {
    const listings = await pageSource.search(start.config.target, d.fetch ?? undefined);
    const within = listings.filter((l) => wanted(l, start.config)).length;
    const c = start.config;
    const limited = c.maxPrice !== undefined || c.currency || (c.exclude?.length ?? 0) > 0 ? `, ${within} within your limits` : "";
    return { ok: true, text: `The page lists ${plural(listings.length, "thing")} now${limited}.` };
  } catch (err) {
    const cause = err instanceof Error ? err.cause : undefined;
    if (cause instanceof FetchRefusedError) return { ok: false, error: `I cannot read that page: ${cause.message}.` };
    if (err instanceof SourceMiss && err.message.startsWith("no listings")) {
      return {
        ok: false,
        error: "I found no listings on that page that I can read: I read only the structured product data a shop puts in its pages (JSON-LD), and this one has none. A different shop's search page may work.",
      };
    }
    return { ok: false, error: "I could not read that page just now; try again later." };
  }
}

/**
 * docket-types' `nobleKnightSource` as this bot runs it: each read asks the Fetch port for the page
 * as sent (`RAW_BODY`), since the port's usual rebuild for price extraction takes the copy rows'
 * markup apart and every look would read as a changed layout (2026-11-14: the first two watches
 * were refused that way). Docket 0.28.0's parser reads any body in linear time (it was O(n^2) on
 * a hostile one), the body stays capped, and the port refuses a redirect to another site.
 */
export const nobleKnightWatchSource: Source = {
  id: "nobleknight",
  search: (target, fetch, limits) =>
    nobleKnightSource.search(target, fetch ? { get: (url, headers) => fetch.get(url, { ...headers, [RAW_BODY]: "1" }) } : undefined, limits),
};

/** A Noble Knight product page's first read: how many copies it has in stock now, or why it cannot be watched. */
async function previewNobleKnight(d: TrackerDeps, start: PendingWant): Promise<WantPreview> {
  try {
    const copies = await nobleKnightWatchSource.search(start.config.target, d.fetch ?? undefined);
    const within = copies.filter((l) => wanted(l, start.config)).length;
    const c = start.config;
    const limited = c.maxPrice !== undefined || c.currency || (c.exclude?.length ?? 0) > 0 ? `, ${within} within your limits` : "";
    return { ok: true, text: `Noble Knight has ${copies.length} ${copies.length === 1 ? "copy" : "copies"} in stock now${limited}.` };
  } catch (err) {
    const cause = err instanceof Error ? err.cause : undefined;
    if (cause instanceof FetchRefusedError) return { ok: false, error: `I cannot read that page: ${cause.message}.` };
    if (err instanceof SourceMiss && err.message.includes("not the product's page")) {
      return { ok: false, error: "That address did not give me a Noble Knight product page I can read. Paste the page of one product, such as `https://www.nobleknight.com/P/2148112695`." };
    }
    if (err instanceof SourceMiss && err.message.includes("not US dollars")) {
      return { ok: false, error: "Noble Knight showed me its prices in another currency, not US dollars, so I could not check them against your limits; try again later." };
    }
    return { ok: false, error: "I could not read Noble Knight's page just now; try again later." };
  }
}

/** The task, back in the queue, once the page's first read found listings (an inbox or BGG watch has no first read). */
export async function finishWant(d: TrackerDeps, asked: User, start: PendingWant, seen: WantPreview): Promise<TaskResult> {
  const user = await d.store.getUser(asked.id);
  if (!user || !d.admissions.isRegistered(user.id)) return { ok: false, error: NO_LONGER_LISTED };
  if (!seen.ok) return seen;
  const type = start.judge ? d.types.wantjudge : d.types.wantlist;
  if (!type) return { ok: false, error: start.judge ? JUDGE_OFF : WANT_OFF };
  if ((await liveWants(d, user)) >= MAX_WANT_TASKS) return { ok: false, error: atCap(d) };
  const capped = await liveTaskCap(d, user);
  if (capped) return { ok: false, error: capped };
  const now = d.clock.now();
  const schedule: Schedule = { kind: "poll", every: start.hours, unit: "hour", start: now.toISOString() };
  const actor: Actor = { userId: user.id, admin: user.admin };
  const { task } = await createTask(d.store, actor, user, { type, title: start.title, config: start.config, schedule }, now);
  const c = start.config;
  const limits = [
    ...(c.maxPrice !== undefined ? [`at or under ${money(c.maxPrice, c.currency ?? "")}`] : []),
    ...(c.currency && c.maxPrice === undefined ? [`in ${c.currency}`] : []),
  ];
  const where = watchWhereAll(c);
  const places = watchPlaces(c);
  const has = (source: string) => places.some((p) => p.source === source);
  const inbox = places.every((p) => p.source === "inbox");
  // The judge opens no page for an inbox, Shopify or eBay place (docket-types' wantjudge), so a
  // watch of several opens pages only where one of its places is a page, Noble Knight or BGG.
  const closedPlace = (s: string) => s === "inbox" || s === "shopify" || s === "ebay";
  const closed = places.every((p) => closedPlace(p.source));
  const shows = closed ? "what the listing says about the seller" : places.some((p) => closedPlace(p.source)) ? "what its page (where it may open one) or the listing shows about the seller" : "what its page shows about the seller";
  const first = inbox ? "the first look is within a minute, and finds nothing until listings are sent in" : "the first look, within a minute, DMs what is there now";
  return {
    ok: true,
    task,
    text: clip(
      [
        `Watching \`${task.id}\`: ${start.title}.${seen.text ? ` ${seen.text}` : ""}`,
        start.judge
          ? `I look at ${where} every ${plural(start.hours, "hour")}, and the model looks at each listing${limits.length ? ` ${limits.join(" ")}` : ""} I have not shown you before -- whether it is the thing, and ${shows} -- then I DM you the ones worth a look, with its notes; the first look starts within a minute. Those looks are model runs, charged like research; \`judge: false\` makes a watch without them. Press Done on a DM once you have it, or \`/task done ${task.id}\`.`
          : `I look at ${where} every ${plural(start.hours, "hour")} and DM you each listing${limits.length ? ` ${limits.join(" ")}` : ""} I have not shown you before; ${first}. Press Done on a DM once you have it, or \`/task done ${task.id}\`.`,
        ...(places.length > 1
          ? [
              `Each look reads every place that is due (Shopify at most every 24 hours)${start.judge ? ", the model checks everything they found together," : ""} and sends one DM with ${start.judge ? "the ones worth a look" : "what they found"}; a listing is never told twice, though the same copy on two sites is two listings. One Done stops them all.`,
            ]
          : []),
        ...places.flatMap((p) => inboxNote(p, task.id, d.mail && watchSite(p) === "ebay" ? d.mail.addressFor(user.id, now) : null)),
        ...(has("shopify")
          ? [`Shopify's search finds new copies at Shopify stores only (not eBay or used copies), and I keep a product only when its title has every word you are watching for. Each look is a Firecrawl search (5 credits)${places.length > 1 && start.hours < MIN_SHOPIFY_HOURS ? `, so I search Shopify at most every ${MIN_SHOPIFY_HOURS} hours` : ""}.`]
          : []),
        ...(has("nobleknight")
          ? ["I read that one Noble Knight product page, and each copy it has in stock is a listing: its grade, note and price. Noble Knight is a trusted seller, so no shop check runs. A copy I have shown you is not shown again, even at a lower price."]
          : []),
        ...(has("ebay")
          ? [`I search eBay US through eBay's own API, newest listings first, new and used, an auction at its current bid (or its Buy It Now price), and count a listing only when its title has every word you are watching for. I never open an eBay page${start.judge ? "; the model checks each new listing from what eBay's API says, and city-hall erases that check's Job soon after it ends, within 6 hours" : ", and the model does not check these listings"}. eBay's terms let me keep its listings only briefly, so they are in the DM alone, and my own copy of it is cleared after 6 hours.`]
          : []),
        // Last, so a long list is what the reply's length cap cuts, never how listings reach the watch.
        ...(c.exclude && c.exclude.length > 0 ? [`I leave out any listing whose title has ${c.exclude.map((e) => `"${e}"`).join(", ")}.`] : []),
        ...confirmNote(c),
      ].join("\n"),
    ),
  };
}

/** The confirmation's line on `confirm` and `unconfirmed`, last with the exclude words. */
function confirmNote(c: WatchConfig): string[] {
  if (!c.confirm || c.confirm.length === 0) return [];
  const list = (w: string[]) => w.map((e) => `"${e}"`).join(", ");
  const read = watchPlaces(c).some((p) => p.source === "ebay") ? "I read it in full through eBay's API (its item specifics and description), and " : "";
  const out = c.unconfirmed && c.unconfirmed.length > 0 ? `leave it out if it has ${list(c.unconfirmed)}, and otherwise` : "otherwise";
  return [
    `A listing whose title has none of ${list(c.confirm)}: ${read}DM it if that says one, ${out} DM it marked \`check: not confirmed as "${c.confirm[0]}"\`.`,
  ];
}

/** `/want`: checked in the queue, a page read once outside it, the task made back in it. */
export async function wantCommand(d: TrackerDeps, user: User, input: WantInput): Promise<Step> {
  const started = await startWant(d, user, input);
  if (!started.ok) return started.error;
  const { start } = started;
  if (start.config.source !== "page" && start.config.source !== "nobleknight") return said(await finishWant(d, user, start, { ok: true, text: "" }));
  return {
    outside: () => previewWant(d, start),
    finish: async (result) => said(await finishWant(d, user, start, result as WantPreview)),
  };
}

/** A watch's name, top price, currency and hours; where it looks stays the same. */
export function editWant(d: TrackerDeps, user: User, taskId: string, input: WantEdit): Promise<TaskResult> {
  return d.locks.turn(taskId.trim(), () => refusingScheduleError(() => editWantLocked(d, user, taskId, input)), busyTask);
}

async function editWantLocked(d: TrackerDeps, user: User, taskId: string, input: WantEdit): Promise<TaskResult> {
  const plain = await owned(d, user, taskId, "wantlist");
  const task = typeof plain === "string" && plain === NO_SUCH_TASK ? await owned(d, user, taskId, "wantjudge") : plain;
  if (typeof task === "string") return { ok: false, error: task };
  const config = task.config as WatchConfig;
  const schedule = task.schedule;
  const cleared = (v: string | undefined) => v !== undefined && (v.trim() === "" || v.trim() === "-");
  const currency = input.currency === undefined ? config.currency : cleared(input.currency) ? undefined : input.currency;
  const max = input.max === undefined ? config.maxPrice : input.max === null ? undefined : input.max;
  const places = watchPlaces(config);
  const several = places.length > 1;
  const planned = limitsPlan(
    { name: input.name ?? task.title, max, currency, hours: input.hours ?? (schedule?.kind === "poll" ? schedule.every : undefined) },
    defaultWantHours(config.source),
    several ? 1 : minWantHours(config.source),
  );
  if (!planned.ok) return planned;
  const { limits } = planned;
  const has = (source: string) => places.some((p) => p.source === source);
  if (has("ebay") && limits.currency && limits.currency !== "USD") return { ok: false, error: EBAY_USD };
  if (has("nobleknight") && limits.currency && limits.currency !== "USD") return { ok: false, error: NOBLE_KNIGHT_USD };
  const searched = places.filter((p) => p.source === "shopify" || p.source === "ebay").map((p) => p.target);
  const searchedBy = searched.length > 0 ? searched.join(" ") : null;
  const excluded = input.exclude === undefined ? ({ ok: true, exclude: config.exclude ?? [] } as const) : excludePlan(input.exclude, searchedBy);
  if (!excluded.ok) return excluded;
  const confirmed = confirmPlan(
    input.confirm !== undefined ? input.confirm : wordsText(config.confirm),
    input.unconfirmed !== undefined ? input.unconfirmed : wordsText(config.unconfirmed),
    task.type === "wantjudge",
  );
  if (!confirmed.ok) return confirmed;
  const noted = notesPlan(input.notes !== undefined ? input.notes : (config.notes ?? ""), task.type === "wantjudge");
  if (!noted.ok) return noted;
  // Where it looks stays: the source, the target (an inbox watch's key) and an inbox watch's words
  // and game, and any other places, Shopify's kept to its floor at the hours it now has.
  const nextConfig: WatchConfig = {
    source: config.source,
    target: config.target,
    ...(config.search !== undefined ? { search: config.search } : {}),
    ...(config.game !== undefined ? { game: config.game } : {}),
    ...(several ? { also: extraPlaces(wantPlaces(config).slice(1).map(({ everyHours: _e, ...p }) => p), limits.hours) } : {}),
    ...(limits.maxPrice !== undefined ? { maxPrice: limits.maxPrice } : {}),
    ...(limits.currency ? { currency: limits.currency } : {}),
    ...(excluded.exclude.length > 0 ? { exclude: excluded.exclude } : {}),
    ...(confirmed.confirm.length > 0 ? { confirm: confirmed.confirm } : {}),
    ...(confirmed.unconfirmed.length > 0 ? { unconfirmed: confirmed.unconfirmed } : {}),
    ...(noted.notes ? { notes: noted.notes } : {}),
  };
  const patch: Omit<TaskPatch, "at"> = {};
  if (limits.name !== task.title) patch.title = limits.name;
  if (!same(nextConfig, config)) patch.config = nextConfig;
  let updated = await applyEdit(d, task, user, patch);
  let jobOut = false;
  if (schedule?.kind === "poll" && (schedule.every !== limits.hours || schedule.unit !== "hour")) {
    ({ task: updated, jobOut } = await rescheduleKeepingSnoozes(d, updated, user, { ...schedule, every: limits.hours, unit: "hour" }, user.id));
  }
  return { ok: true, task: updated, text: savedText(updated, user, await nextRun(d, updated), d.clock.now(), "(want list)", jobOut) };
}
