import { afterEach, describe, expect, it } from "bun:test";
import { GiftLedger, type Schedule } from "@rackbops/docket-core";
import type { HostMessage } from "../../../packages/api/contract.js";
import { hostButtons, MAX_BUTTONS, parseCustomId, replyButtonId, stopButtonId } from "./buttons.js";
import { DAILY, DigestStops } from "./digest-stops.js";
import { DeliveryHealth, PAUSE_AFTER } from "./delivery-health.js";
import { runDigests } from "./digest.js";
import { runGiftDigests } from "./gift-digest.js";
import { SqliteGiftStore } from "./gift-store.js";
import { createDmNotifier } from "./notifier.js";
import { Roster } from "./roster.js";
import { openDatabase } from "./schema.js";
import { NOT_YOURS_TO_STOP, withStop } from "./stop.js";
import { SqliteStore } from "./store.js";
import { api, cleanup, CURLY, LARRY, makeToken, people, press, signIn, slash, STRANGER, world } from "./web/harness.js";

/** Stop on every recurring DM (rackbops-bot-plugins#420): which DMs carry it, and what a press does. */

afterEach(cleanup);

const AT = "2026-10-01T12:00:00.000Z";
const DAILY_AT_9: Schedule = { kind: "calendar", every: 1, unit: "day", start: "2026-10-01", hour: 9 };
const REPEATING: [string, Schedule][] = [
  ["scout", DAILY_AT_9],
  ["news", DAILY_AT_9],
  ["reminder", DAILY_AT_9],
  ["price", { kind: "poll", every: 6, unit: "hour", start: AT }],
  ["wantlist", { kind: "poll", every: 1, unit: "hour", start: AT }],
  ["wantjudge", { kind: "poll", every: 1, unit: "hour", start: AT }],
  ["renewal", { kind: "period", every: 1, unit: "month", anchor: "2026-10-20", leadDays: 7 }],
  ["a type made later", DAILY_AT_9],
];

async function setup() {
  const w = await world();
  await people(w.plugin);
  const db = openDatabase(w.dbPath);
  const store = new SqliteStore(db);
  const larry = (await store.findUserByDiscordId(LARRY))!;
  const curly = (await store.findUserByDiscordId(CURLY))!;
  const make = (type: string, schedule: Schedule | null) =>
    store.createTask({ ownerId: larry.id, type, title: "the task", config: {}, schedule, lane: "notify", capabilities: ["notify"], at: AT });
  const dms: HostMessage[] = [];
  const notifier = createDmNotifier({
    store,
    clock: w.clock,
    log: { info() {}, warn() {}, error() {} },
    dm: async (_to, m) => {
      dms.push(m);
      return { guildId: null, channelId: "c", messageId: "m" };
    },
  });
  const labels = async (userId: string, taskId: string, text = "a run failed") => {
    await notifier.sendDm(userId, { text, ref: { taskId, occurrenceId: "o9" } });
    return (dms.at(-1)?.buttons ?? []).map((b) => b.label);
  };
  return { ...w, db, store, larry, curly, make, dms, notifier, labels, stops: new DigestStops(db) };
}

describe("which DMs carry Stop", () => {
  it("the owner's copy of any repeating task's DM, and of no one-off's or ended task's", async () => {
    const s = await setup();
    for (const [type, schedule] of REPEATING) {
      const task = await s.make(type, schedule);
      expect([type, await s.labels(s.larry.id, task.id)]).toEqual([type, ["Reply", "Stop"]]);
      expect([type, await s.labels(s.curly.id, task.id)]).toEqual([type, ["Reply"]]);
    }
    expect(await s.labels(s.larry.id, (await s.make("reminder", { kind: "once", at: AT })).id)).toEqual(["Reply"]);
    expect(await s.labels(s.larry.id, (await s.make("research", null)).id)).toEqual(["Reply"]);
    const over = await s.make("price", DAILY_AT_9);
    await s.store.updateTask(over.id, { status: "done", at: AT });
    expect(await s.labels(s.larry.id, over.id)).toEqual(["Reply"]);
    s.db.close();
  });

  it("goes before the gift idea buttons, so a scout with more finds than fit keeps Reply and Stop within 25", async () => {
    const s = await setup();
    const scout = await s.make("scout", DAILY_AT_9);
    const lines: string[] = [];
    for (let n = 1; n <= 30; n++) {
      const url = `https://shop.example.com/${n}`;
      await s.store.addFinding({ taskId: scout.id, ownerId: s.larry.id, occurrenceId: "o9", type: "scout", text: `find ${n}`, tags: ["scout"], source: url, at: AT });
      lines.push(`${n}. find ${n}`, `   <${url}>`);
    }
    const labels = await s.labels(s.larry.id, scout.id, lines.join("\n"));
    expect(labels).toHaveLength(MAX_BUTTONS);
    expect(labels.slice(0, 3)).toEqual(["Reply", "Stop", "1. Save as gift idea"]);
    s.db.close();
  });

  it("makes room among 25 without dropping Reply, and its ids parse back", () => {
    const decisions = Array.from({ length: 30 }, (_, i) => `choice-${i}`);
    const full = hostButtons({ text: "x", actions: ["decision"], decisions, ref: { taskId: "t1", occurrenceId: "o1" } });
    const target = { kind: "task", taskId: "t1" } as const;
    const buttons = withStop(full, target);
    expect(buttons).toHaveLength(MAX_BUTTONS);
    expect(buttons.slice(-2).map((b) => b.customId)).toEqual([replyButtonId("o1"), "tracker:p.t.t1"]);
    expect(parseCustomId(stopButtonId(target))).toEqual({ kind: "stop", target });
    const digest = { kind: "digest", userId: "u2", which: "go3" } as const;
    expect(parseCustomId(stopButtonId(digest))).toEqual({ kind: "stop", target: digest });
  });

  it("a failed read of the task sends the DM without Stop", async () => {
    const s = await setup();
    const sent: HostMessage[] = [];
    const warnings: string[] = [];
    const broken = new Proxy(s.store, { get: (t, k) => (k === "getTask" ? async () => Promise.reject(new Error("disk")) : (Reflect.get(t, k) as { bind?: (x: unknown) => unknown })?.bind?.(t) ?? Reflect.get(t, k)) });
    const notifier = createDmNotifier({ store: broken, clock: s.clock, log: { info() {}, warn: (m) => void warnings.push(m), error() {} }, dm: async (_to, m) => (sent.push(m), { guildId: null, channelId: "c", messageId: "m" }) });
    await notifier.sendDm(s.larry.id, { text: "x", actions: ["done"], ref: { taskId: "t1", occurrenceId: "o1" } });
    expect(sent[0]?.buttons?.map((b) => b.label)).toEqual(["Done", "Reply"]);
    expect(warnings[0]).toContain("without its Stop button");
    s.db.close();
  });
});

describe("pressing Stop on a task", () => {
  it("pauses it on record and says how to resume; a second press changes nothing; resume brings it back", async () => {
    const s = await setup();
    const task = await s.make("reminder", DAILY_AT_9);
    const id = `tracker:p.t.${task.id}`;
    expect(await press(s.plugin, id, LARRY)).toEqual([`Stopped \`${task.id}\` the task. Nothing more is sent until you resume it: \`/task resume ${task.id}\``]);
    expect((await s.store.getTask(task.id))?.status).toBe("paused");
    const events = await s.store.listTaskEvents(task.id);
    expect(events.at(-1)).toMatchObject({ kind: "paused", actorId: s.larry.id, detail: "paused by the owner" });
    expect(await press(s.plugin, id, LARRY)).toEqual([`\`${task.id}\` is stopped already. \`/task resume ${task.id}\` starts it again.`]);
    expect(await s.store.listTaskEvents(task.id)).toHaveLength(events.length);
    expect(await slash(s.plugin, "task", LARRY, { sub: "resume", strings: { task: task.id } })).toBe(`Resumed \`${task.id}\`.`);
    expect((await s.store.getTask(task.id))?.status).toBe("active");
    expect((await s.store.listOccurrences({ taskId: task.id, status: "queued" })).length).toBeGreaterThan(0);
    s.db.close();
  });

  it("is the owner's alone, and says so plainly on a finished or deleted task", async () => {
    const s = await setup();
    const task = await s.make("scout", DAILY_AT_9);
    const id = `tracker:p.t.${task.id}`;
    for (const who of [CURLY, STRANGER]) expect(await press(s.plugin, id, who)).toEqual([NOT_YOURS_TO_STOP]);
    expect(await press(s.plugin, "tracker:p.t.t99", LARRY)).toEqual([NOT_YOURS_TO_STOP]);
    expect((await s.store.getTask(task.id))?.status).toBe("active");
    for (const [status, said] of [["done", "That task has finished; it sends nothing more."], ["archived", "That task was deleted; it sends nothing more."]] as const) {
      await s.store.updateTask(task.id, { status, at: AT });
      expect(await press(s.plugin, id, LARRY)).toEqual([said]);
      expect((await s.store.getTask(task.id))?.status).toBe(status);
    }
    s.db.close();
  });

  it("on a task held for a recipient's failed DMs, stays stopped when that recipient is back, and resumes with them", async () => {
    const s = await setup();
    const task = await s.make("scout", DAILY_AT_9);
    await s.store.setRecipient(task.id, s.curly.id, "accepted", AT);
    const health = new DeliveryHealth(s.db, s.store);
    for (let n = 0; n < PAUSE_AFTER; n++) await health.recordFailure(s.curly.id, "closed", AT);
    expect(health.pausesFor(task.id)).toEqual([s.curly.id]);
    expect((await press(s.plugin, `tracker:p.t.${task.id}`, LARRY))[0]).toStartWith(`Stopped \`${task.id}\``);
    await slash(s.plugin, "tasks", CURLY); // Curly is back: a held task would go on here
    expect(health.isPaused(s.curly.id)).toBe(false);
    expect((await s.store.getTask(task.id))?.status).toBe("paused");
    expect(await slash(s.plugin, "task", LARRY, { sub: "resume", strings: { task: task.id } })).toBe(`Resumed \`${task.id}\`.`);
    expect((await s.store.listRecipients(task.id)).map((r) => r.userId)).toEqual([s.curly.id]);
    s.db.close();
  });
});

describe("Stop on a digest", () => {
  it("the daily digest carries it; a press stops that person's until /settings digest, and nobody else's", async () => {
    const s = await setup();
    for (const user of [s.larry, s.curly]) {
      const task = await s.store.createTask({ ownerId: user.id, type: "reminder", title: "bins", config: { text: "bins" }, schedule: DAILY_AT_9, lane: "notify", capabilities: ["notify"], at: AT });
      await s.store.createOccurrence({ taskId: task.id, lane: "notify", dueAt: "2026-10-01T22:00:00.000Z", dedupeKey: `${task.id}:k`, at: AT });
    }
    const run = (iso: string) => runDigests({ store: s.store, notifier: s.notifier, log: { info() {}, warn() {}, error() {} }, stops: s.stops }, new Date(iso));
    expect(await run("2026-10-01T13:00:00.000Z")).toMatchObject({ claimed: 3, sent: 2 }); // the admin has nothing due
    const id = s.dms[0]?.buttons?.[0]?.customId as string;
    expect(s.dms[0]?.buttons).toEqual([{ customId: `tracker:p.d.${s.larry.id}.${DAILY}`, label: "Stop", style: "secondary" }]);
    expect(await press(s.plugin, id, CURLY)).toEqual([NOT_YOURS_TO_STOP]);
    expect((await press(s.plugin, id, LARRY))[0]).toStartWith("Stopped your daily digest. Your reminders and renewals still arrive.");
    expect((await press(s.plugin, id, LARRY))[0]).toStartWith("Your daily digest is stopped already.");
    expect((await run("2026-10-02T13:00:00.000Z")).claimed).toBe(2); // not Larry's
    expect(await slash(s.plugin, "settings", LARRY, { sub: "digest", booleans: { on: true } })).toBe("Your digests are on again.");
    expect(await slash(s.plugin, "settings", LARRY, { sub: "digest", booleans: { on: true } })).toBe("Your digests are already on.");
    expect((await run("2026-10-03T13:00:00.000Z")).claimed).toBe(3);
    expect(await slash(s.plugin, "settings", LARRY, { sub: "digest", booleans: { on: false } })).toContain("is now off");
    expect([s.stops.has(s.larry.id, DAILY), s.stops.has(s.larry.id, "go1")]).toEqual([true, false]);
    new Roster(s.db).erase(s.larry.id);
    expect(s.stops.has(s.larry.id, DAILY)).toBe(false);
    s.db.close();
  });

  it("a gift digest's stops that occasion's, until /settings digest or the task API asks for it again", async () => {
    const s = await setup();
    const gifts = new GiftLedger(new SqliteGiftStore(s.db));
    const meta = { ownerId: s.larry.id, actor: s.larry.id, source: "api" as const, at: AT };
    const ann = await gifts.create("recipient", meta, { displayName: "Ann", kind: "person", memberIds: [], labels: [], interests: [], avoid: [], notes: null });
    const occasion = await gifts.create("occasion", meta, { kind: "christmas", title: "Christmas 2026", date: "2026-12-25", timeZone: null, year: 2026, currency: "USD", budgetMinor: null, groupIds: [], includeIds: [], excludeIds: [], deadline: "2026-10-04", digest: true });
    await gifts.create("occasionRecipient", meta, { occasionId: occasion.id, recipientId: ann.id, target: null, budgetMinor: null, decision: "planning", skipReason: null });
    const run = (iso: string) => runGiftDigests({ db: s.db, store: s.store, gifts, notifier: s.notifier, log: { info() {}, warn() {}, error() {} }, isRegistered: () => true, stops: s.stops }, new Date(iso));
    expect(await run("2026-10-02T14:00:00.000Z")).toEqual({ sent: 1, failed: 0 });
    const id = s.dms[0]?.buttons?.[0]?.customId as string;
    expect(id).toBe(`tracker:p.d.${s.larry.id}.${occasion.id}`);
    expect((await press(s.plugin, id, LARRY))[0]).toStartWith("Stopped your gift digest.");
    expect(s.stops.has(s.larry.id, DAILY)).toBe(false); // the daily digest goes on
    expect(await run("2026-10-03T14:00:00.000Z")).toEqual({ sent: 0, failed: 0 });
    const token = await makeToken(s, await signIn(s.plugin, LARRY));
    // An edit that says nothing of the digest leaves it stopped; one asking for it lifts the stop.
    const first = await api(s.plugin, "PATCH", `/gifts/occasions/${occasion.id}`, { token, body: { expectedRevision: occasion.revision, title: "Christmas" } });
    expect(first.status).toBe(200);
    expect(s.stops.has(s.larry.id, occasion.id)).toBe(true);
    const revision = (await gifts.get("occasion", s.larry.id, occasion.id))?.revision;
    expect((await api(s.plugin, "PATCH", `/gifts/occasions/${occasion.id}`, { token, body: { expectedRevision: revision, digest: true } })).status).toBe(200);
    expect(s.stops.has(s.larry.id, occasion.id)).toBe(false);
    expect(await run("2026-10-04T14:00:00.000Z")).toEqual({ sent: 1, failed: 0 });
    // A batch row that asks for it lifts the stop too.
    await press(s.plugin, id, LARRY);
    expect(s.stops.has(s.larry.id, occasion.id)).toBe(true);
    const now = (await gifts.get("occasion", s.larry.id, occasion.id))?.revision;
    const batch = await api(s.plugin, "POST", "/gifts/batch", { token, body: { writes: [{ op: "update", collection: "occasions", id: occasion.id, expectedRevision: now, fields: { digest: true } }] } });
    expect(((await batch.json()) as { results: { status: number }[] }).results.map((r) => r.status)).toEqual([200]);
    expect(s.stops.has(s.larry.id, occasion.id)).toBe(false);
    s.db.close();
  });
});
