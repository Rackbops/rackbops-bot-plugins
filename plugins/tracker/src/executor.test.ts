import { describe, expect, it } from "bun:test";
import { ExecutorRefusedError, ExecutorUnavailableError, JobPendingError, type JobResult, type JobSpec } from "@rackbops/docket-core";
import {
  createCityHallExecutor,
  DATABASE_ID_KEY,
  databaseId,
  EXECUTOR_JOBS_KEPT_MS,
  PAUSED_CAP_MS,
  JobRecords,
  KEY_PREFIX,
  parseCityHallConfig,
  readJob,
  readJobResult,
  RESPONDER,
} from "./executor.js";
import { META_TABLE, openDatabase } from "./schema.js";

const KEY = "source-key-that-must-never-be-logged";
const PROMPT = "a prompt that must never be logged";
const SPEC: JobSpec = { prompt: PROMPT, maxTurns: 15 };
const URL_ = "https://city-hall.example.com";
const NOW = new Date("2026-10-01T12:00:00.000Z");

interface Seen {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
  /** The request's redirect mode: "manual" keeps an edge's 302 from taking the Access headers to its login page. */
  redirect: RequestRedirect | undefined;
}

/** A fake city-hall: `answer` decides each response; every request is recorded. */
function fakeCityHall(answer: (req: Seen) => Response | Promise<Response>) {
  const seen: Seen[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const req: Seen = {
      method: init?.method ?? "GET",
      url: String(input),
      headers: Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>)),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      redirect: init?.redirect,
    };
    seen.push(req);
    // As the real fetch does: the request's signal (the adapter's timeout) aborts a slow answer.
    const signal = init?.signal;
    return Promise.race([
      Promise.resolve().then(() => answer(req)),
      new Promise<Response>((_, reject) => signal?.addEventListener("abort", () => reject(signal.reason), { once: true })),
    ]);
  }) as typeof fetch;
  return { seen, fetchImpl };
}

function job(status: string, extra: Record<string, unknown> = {}) {
  return { id: "j-1", key: "k", capability: "claude-cli:subscription", spec: SPEC, responder: null, status, runner: null, attempts: 0, result: null, error: null, createdAt: "x", updatedAt: "x", ...extra };
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const DB_ID = "0123456789abcdef0123456789abcdef";

function setup(
  answer: (req: Seen) => Response | Promise<Response>,
  access = false,
  records = new JobRecords(openDatabase(":memory:")),
  forgetSeconds?: (occurrenceId: string) => number | undefined,
) {
  const { seen, fetchImpl } = fakeCityHall(answer);
  // noticeOnce's contract: one send per key, ever.
  const notices: { key: string; text: string }[] = [];
  const notice = async (key: string, text: string) => {
    if (!notices.some((n) => n.key === key)) notices.push({ key, text });
  };
  const logs: string[] = [];
  const log = { info: (m: string) => logs.push(`info ${m}`), warn: (m: string) => logs.push(`warn ${m}`), error: (m: string) => logs.push(`error ${m}`) };
  let now = NOW;
  const executor = createCityHallExecutor({
    config: { url: URL_, key: KEY, capability: "claude-cli:subscription", access: access ? { clientId: "cf-id", clientSecret: "cf-secret" } : null },
    records,
    databaseId: DB_ID,
    log,
    now: () => now,
    notice,
    fetchImpl,
    timeoutMs: 50,
    ...(forgetSeconds ? { forgetSeconds } : {}),
  });
  return { seen, records, logs, notices, executor, later: (ms: number) => (now = new Date(now.getTime() + ms)) };
}

async function thrown(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (err) {
    return err;
  }
  throw new Error("expected a throw");
}

describe("the city-hall Executor's settings", () => {
  it("is off and quiet with nothing set; off naming what is missing when partly set; never guesses a capability", () => {
    expect(parseCityHallConfig({})).toEqual({ config: null, missing: [] });
    expect(parseCityHallConfig({ TRACKER_CITY_HALL_URL: URL_, TRACKER_CITY_HALL_KEY: KEY })).toEqual({ config: null, missing: ["TRACKER_CITY_HALL_CAPABILITY"] });
    expect(parseCityHallConfig({ TRACKER_CITY_HALL_CAPABILITY: "claude-cli:subscription" })).toEqual({ config: null, missing: ["TRACKER_CITY_HALL_URL", "TRACKER_CITY_HALL_KEY"] });
  });

  it("is on with URL, key and capability, the Access pair optional but both or neither", () => {
    const base = { TRACKER_CITY_HALL_URL: `${URL_}/`, TRACKER_CITY_HALL_KEY: KEY, TRACKER_CITY_HALL_CAPABILITY: "claude-cli:subscription" };
    expect(parseCityHallConfig(base)).toEqual({ config: { url: URL_, key: KEY, capability: "claude-cli:subscription", access: null } });
    expect(parseCityHallConfig({ ...base, TRACKER_CITY_HALL_ACCESS_CLIENT_ID: "id", TRACKER_CITY_HALL_ACCESS_CLIENT_SECRET: "s" }).config?.access).toEqual({ clientId: "id", clientSecret: "s" });
    expect(() => parseCityHallConfig({ ...base, TRACKER_CITY_HALL_ACCESS_CLIENT_ID: "id" })).toThrow(/set together or not at all/);
  });

  it("refuses a URL that is not an https origin and a capability that is not a tag, never echoing the key", () => {
    const base = { TRACKER_CITY_HALL_KEY: KEY, TRACKER_CITY_HALL_CAPABILITY: "claude-cli:subscription" };
    for (const url of ["http://city-hall.example.com", "https://city-hall.example.com/api", "https://user:pw@city-hall.example.com", "city-hall"]) {
      expect(() => parseCityHallConfig({ ...base, TRACKER_CITY_HALL_URL: url })).toThrow(/TRACKER_CITY_HALL_URL/);
    }
    for (const tag of ["Claude", "claude cli", "claude-cli:", "a/b"]) {
      expect(() => parseCityHallConfig({ ...base, TRACKER_CITY_HALL_URL: URL_, TRACKER_CITY_HALL_CAPABILITY: tag })).toThrow(/not a capability tag/);
    }
    let message = "";
    try {
      parseCityHallConfig({ TRACKER_CITY_HALL_URL: URL_, TRACKER_CITY_HALL_KEY: "has space", TRACKER_CITY_HALL_CAPABILITY: "x" });
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toContain("TRACKER_CITY_HALL_KEY");
    expect(message).not.toContain("has space");
  });

  it("refuses a key or Access value that is not visible ASCII, naming the variable and never the value (#214)", () => {
    const base = {
      TRACKER_CITY_HALL_URL: URL_,
      TRACKER_CITY_HALL_KEY: KEY,
      TRACKER_CITY_HALL_CAPABILITY: "claude-cli:subscription",
      TRACKER_CITY_HALL_ACCESS_CLIENT_ID: "id.access",
      TRACKER_CITY_HALL_ACCESS_CLIENT_SECRET: "s3cret",
    };
    expect(parseCityHallConfig(base).config?.access).toEqual({ clientId: "id.access", clientSecret: "s3cret" });
    const bad = ["k\u00e9y-latin1", "k\u2603y-snowman", "k\u0001y-control", "k\u007fy-delete"];
    for (const name of ["TRACKER_CITY_HALL_KEY", "TRACKER_CITY_HALL_ACCESS_CLIENT_ID", "TRACKER_CITY_HALL_ACCESS_CLIENT_SECRET"]) {
      for (const value of bad) {
        let message = "";
        try {
          parseCityHallConfig({ ...base, [name]: value });
        } catch (err) {
          message = (err as Error).message;
        }
        expect(message).toBe(`${name} has a character in it that is not visible ASCII (letters, digits and punctuation only)`);
        expect(message).not.toContain(value.slice(3));
      }
      let spaced = "";
      try {
        parseCityHallConfig({ ...base, [name]: "has space-inside" });
      } catch (err) {
        spaced = (err as Error).message;
      }
      expect(spaced).toBe(`${name} has whitespace in it`);
    }
  });

  it("refuses a URL with credentials in it without echoing it", () => {
    const base = { TRACKER_CITY_HALL_KEY: KEY, TRACKER_CITY_HALL_CAPABILITY: "claude-cli:subscription" };
    for (const url of ["https://user:hunter2@city-hall.example.com", "https://hunter2@city-hall.example.com/"]) {
      let message = "";
      try {
        parseCityHallConfig({ ...base, TRACKER_CITY_HALL_URL: url });
      } catch (err) {
        message = (err as Error).message;
      }
      expect(message).toContain("must not contain credentials");
      expect(message).not.toContain("hunter2");
    }
    let other = "";
    try {
      parseCityHallConfig({ ...base, TRACKER_CITY_HALL_URL: "http://plain.example.com/path" });
    } catch (err) {
      other = (err as Error).message;
    }
    expect(other).not.toContain("plain.example.com");
  });
});

describe("the city-hall Executor (docket's Executor port, city-hall#18's source pair)", () => {
  it("a first ask submits under the Job key with the capability, spec and responder, keeps the job id, then answers pending", async () => {
    const w = setup(() => json(201, { job: job("queued") }), true);
    const err = await thrown(w.executor.run(SPEC, "o7", "o7"));
    expect(err).toBeInstanceOf(JobPendingError);
    expect(w.seen).toHaveLength(1);
    const [req] = w.seen;
    expect(req?.method).toBe("POST");
    expect(req?.url).toBe(`${URL_}/api/execute/jobs`);
    expect(req?.body).toEqual({ key: `${KEY_PREFIX}${DB_ID}:o7`, capability: "claude-cli:subscription", spec: SPEC, responder: RESPONDER });
    expect(req?.headers.Authorization).toBe(`Bearer ${KEY}`);
    expect(req?.headers["CF-Access-Client-Id"]).toBe("cf-id");
    expect(req?.headers["CF-Access-Client-Secret"]).toBe("cf-secret");
    expect(w.records.get("o7")).toBe("j-1");
  });

  it("a later ask (no spec) reads the job back by its stored id and answers by its status", async () => {
    let status = "running";
    let extra: Record<string, unknown> = {};
    const w = setup((req) => (req.method === "POST" ? json(201, { job: job("queued", { id: "j/9" }) }) : json(200, { job: job(status, { id: "j/9", ...extra }), runs: [] })));
    expect(await thrown(w.executor.run(SPEC, "o7", "o7:1"))).toBeInstanceOf(JobPendingError);
    expect(await thrown(w.executor.run(null, "o7", "o7:1"))).toBeInstanceOf(JobPendingError);
    expect(w.seen[1]?.method).toBe("GET");
    expect(w.seen[1]?.url).toBe(`${URL_}/api/execute/jobs/j%2F9`);
    expect(w.seen[1]?.headers["CF-Access-Client-Id"]).toBeUndefined();

    status = "done";
    extra = { result: { kind: "success", result: "text", structuredOutput: { summary: "s" }, totalCostUsd: 0.4, durationMs: 1200, unknown: "dropped" } };
    expect(await w.executor.run(null, "o7", "o7:1")).toEqual({ kind: "success", result: "text", structuredOutput: { summary: "s" }, totalCostUsd: 0.4, durationMs: 1200 });

    status = "failed";
    extra = { result: { kind: "turn_cap", detail: "hit the cap", durationMs: 5 } };
    expect(await w.executor.run(null, "o7", "o7:1")).toEqual({ kind: "turn_cap", detail: "hit the cap", durationMs: 5 });
    extra = { result: null, error: "lease expired 3 times" };
    expect(await w.executor.run(null, "o7", "o7:1")).toEqual({ kind: "error", detail: "city-hall: lease expired 3 times", durationMs: 0 });

    status = "done";
    extra = { result: { kind: "success" } };
    expect(await w.executor.run(null, "o7", "o7:1")).toEqual({ kind: "error", detail: "city-hall returned a result the tracker could not read", durationMs: 0 });
  });

  it("a job city-hall failed at its requeue cap answers its stored usage_limit result, so docket's usage-limit pause applies", async () => {
    // city-hall's outcome() stores each claim's result, a requeued one's too, and past
    // CITY_HALL_MAX_REQUEUES (default 10) fails the job with the last one kept and this error.
    const stored: JobResult[] = [
      { kind: "usage_limit", detail: "usage limit reached", resetsAt: "2026-10-01T15:00:00.000Z", durationMs: 800 },
      { kind: "auth_failed", detail: "the runner's token was refused", durationMs: 300 },
    ];
    for (const result of stored) {
      let body: unknown = { job: job("queued", { attempts: 10, lastOutcome: result.kind, result }), runs: [] };
      const w = setup(() => json(200, body));
      w.records.put("o7", "o7", "j-1", NOW.toISOString());
      // Requeued: the stored result is not answered.
      expect(await thrown(w.executor.run(null, "o7", "o7"))).toBeInstanceOf(ExecutorUnavailableError);
      body = { job: job("failed", { attempts: 11, lastOutcome: result.kind, result, error: "requeued 10 times after auth_failed or usage_limit" }), runs: [] };
      expect(await w.executor.run(null, "o7", "o7")).toEqual(result);
    }
  });

  it("a key city-hall already knows (200) answers that job's result at once", async () => {
    const w = setup(() => json(200, { job: job("done", { result: { kind: "success", result: "r", durationMs: 1 } }) }));
    expect(await w.executor.run(SPEC, "o7", "o7")).toEqual({ kind: "success", result: "r", durationMs: 1 });
    expect(w.records.get("o7")).toBe("j-1");
  });

  it("a later ask with no stored id throws a plain error, which docket holds like pending and gives up after six hours", async () => {
    const w = setup(() => json(500, {}));
    const err = await thrown(w.executor.run(null, "o7", "o7"));
    expect(err).not.toBeInstanceOf(ExecutorUnavailableError);
    expect(err).not.toBeInstanceOf(JobPendingError);
    expect((err as Error).message).toContain("no city-hall job is on record");
    expect(w.seen).toHaveLength(0);
  });

  it("unreachable, timed out, 5xx, 429, a redirect or an answer that is not a job: unavailable, so the run is asked again", async () => {
    const answers: (() => Response | Promise<Response>)[] = [
      () => {
        throw new TypeError("fetch failed");
      },
      () => new Promise<Response>(() => {}), // never answers: the timeout
      () => json(502, {}),
      () => json(429, {}),
      () => new Response(null, { status: 302, headers: { location: "https://login.example.com" } }),
      () => new Response("<html>not city-hall</html>", { status: 200 }),
    ];
    for (const answer of answers) {
      const w = setup(answer);
      const err = await thrown(w.executor.run(SPEC, "o7", "o7"));
      expect(err).toBeInstanceOf(ExecutorUnavailableError);
      expect(w.records.get("o7")).toBeNull();
    }
  });

  it("a refused credential is unavailable, not the Job's fault, logged once an hour, never with the source key", async () => {
    const w = setup(() => json(401, { error: "unauthorized" }));
    expect(await thrown(w.executor.run(SPEC, "o7", "o7"))).toBeInstanceOf(ExecutorUnavailableError);
    expect(await thrown(w.executor.run(SPEC, "o7", "o7"))).toBeInstanceOf(ExecutorUnavailableError);
    expect(w.logs.filter((l) => l.startsWith("error"))).toHaveLength(1);
    expect(w.logs[0]).toContain("refused the tracker's credential (HTTP 401)");
    w.later(61 * 60 * 1000);
    expect(await thrown(w.executor.run(SPEC, "o7", "o7"))).toBeInstanceOf(ExecutorUnavailableError);
    expect(w.logs.filter((l) => l.startsWith("error"))).toHaveLength(2);
    const w403 = setup(() => json(403, {}));
    expect(await thrown(w403.executor.run(null, "o7", "o7").catch(() => w403.executor.run(SPEC, "o7", "o7")))).toBeInstanceOf(ExecutorUnavailableError);
    for (const line of [...w.logs, ...w403.logs]) {
      expect(line).not.toContain(KEY);
      expect(line).not.toContain(PROMPT);
    }
  });

  it("a refused submit or an unknown job id is a plain error (an uncharged error result on a first ask)", async () => {
    const w = setup((req) => (req.method === "POST" ? json(400, { error: "spec.prompt must be a non-empty string" }) : json(404, { error: "not found" })));
    const refused = await thrown(w.executor.run(SPEC, "o7", "o7"));
    expect(refused).not.toBeInstanceOf(ExecutorUnavailableError);
    expect((refused as Error).message).toBe("city-hall answered HTTP 400 to POST /api/execute/jobs");
    w.records.put("o8", "o8", "gone", NOW.toISOString());
    const unknown = await thrown(w.executor.run(null, "o8", "o8"));
    expect(unknown).not.toBeInstanceOf(ExecutorUnavailableError);
    expect((unknown as Error).message).toContain("HTTP 404 to GET /api/execute/jobs/:id");
  });

  it("a fetch that fails before city-hall answers is logged once an hour, by the error's name only", async () => {
    // As Bun's fetch refuses a header value: before any I/O, echoing the value, which is the key.
    const w = setup(() => {
      throw new TypeError(`Header 'Authorization' has invalid value: 'Bearer ${KEY}'`);
    });
    const errors = () => w.logs.filter((l) => l.startsWith("error"));
    expect(await thrown(w.executor.run(SPEC, "o7", "o7"))).toBeInstanceOf(ExecutorUnavailableError);
    expect(await thrown(w.executor.run(SPEC, "o7", "o7"))).toBeInstanceOf(ExecutorUnavailableError);
    expect(errors()).toHaveLength(1);
    expect(errors()[0]).toContain("could not be reached (TypeError)");
    w.later(61 * 60 * 1000);
    expect(await thrown(w.executor.run(SPEC, "o7", "o7"))).toBeInstanceOf(ExecutorUnavailableError);
    expect(errors()).toHaveLength(2);
    for (const line of w.logs) expect(line).not.toContain(KEY);
    // A city-hall that never answers: the request's AbortSignal.timeout ends it with a TimeoutError.
    const slow = setup(() => new Promise<Response>(() => {}));
    expect(await thrown(slow.executor.run(SPEC, "o7", "o7"))).toBeInstanceOf(ExecutorUnavailableError);
    expect(slow.logs).toHaveLength(1);
    expect(slow.logs[0]).toContain("error city-hall timed out (TimeoutError)");
  });

  it("an unreachable city-hall and a refused credential each keep their own hour: neither hides the other", async () => {
    let down = true;
    const w = setup(() => {
      if (down) throw new TypeError("fetch failed");
      return json(401, { error: "unauthorized" });
    });
    expect(await thrown(w.executor.run(SPEC, "o7", "o7"))).toBeInstanceOf(ExecutorUnavailableError);
    down = false;
    expect(await thrown(w.executor.run(SPEC, "o7", "o7"))).toBeInstanceOf(ExecutorUnavailableError);
    const errors = w.logs.filter((l) => l.startsWith("error"));
    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain("could not be reached (TypeError)");
    expect(errors[1]).toContain("refused the tracker's credential (HTTP 401)");
  });

  it("logs a submission by its Job key and city-hall's id only: never the prompt, the source key or the result", async () => {
    const w = setup(() => json(201, { job: job("done", { result: { kind: "success", result: "SECRET RESULT", durationMs: 1 } }) }));
    await w.executor.run(SPEC, "o7", "o7");
    expect(w.logs).toEqual(["info execute: o7 submitted to city-hall as j-1 (done)"]);
  });
});

describe("readJobResult", () => {
  it("keeps docket's fields, caps a failure's detail, refuses an unknown kind", () => {
    expect(readJobResult({ kind: "schema_miss", detail: `line\nbreak${"x".repeat(600)}` })?.kind).toBe("schema_miss");
    expect((readJobResult({ kind: "error", detail: "x".repeat(600) }) as { detail: string }).detail).toHaveLength(500);
    expect(readJobResult({ kind: "exploded" })).toBeNull();
    expect(readJobResult({ kind: "usage_limit", detail: "d", resetsAt: "2026-10-01T15:00:00Z", durationMs: 3 })).toEqual({ kind: "usage_limit", detail: "d", resetsAt: "2026-10-01T15:00:00Z", durationMs: 3 });
    expect(readJobResult(null)).toBeNull();
  });

  it("keeps a success's turns, session and usage, and a failure's API status, session and cost (#215)", () => {
    const usage = { input_tokens: 10, output_tokens: 20 };
    const modelUsage = { "claude-small": { webSearchRequests: 1 } };
    expect(readJobResult({ kind: "success", result: "r", durationMs: 1, numTurns: 4, sessionId: "s-1", usage, modelUsage })).toEqual({
      kind: "success",
      result: "r",
      durationMs: 1,
      numTurns: 4,
      sessionId: "s-1",
      usage,
      modelUsage,
    });
    expect(readJobResult({ kind: "auth_failed", detail: "d", durationMs: 2, apiErrorStatus: 401, sessionId: "s-2", totalCostUsd: 0.01 })).toEqual({
      kind: "auth_failed",
      detail: "d",
      durationMs: 2,
      apiErrorStatus: 401,
      sessionId: "s-2",
      totalCostUsd: 0.01,
    });
  });
});

describe("the city-hall Executor's untested branches (#215)", () => {
  it("never follows a redirect, on the submit and the read alike, and sends the Access headers on both", async () => {
    const w = setup((req) => (req.method === "POST" ? json(201, { job: job("queued") }) : json(200, { job: job("running"), runs: [] })), true);
    expect(await thrown(w.executor.run(SPEC, "o7", "o7"))).toBeInstanceOf(JobPendingError);
    expect(await thrown(w.executor.run(null, "o7", "o7"))).toBeInstanceOf(JobPendingError);
    expect(w.seen.map((s) => [s.method, s.redirect])).toEqual([
      ["POST", "manual"],
      ["GET", "manual"],
    ]);
    expect(w.seen[1]?.headers["CF-Access-Client-Id"]).toBe("cf-id");
    expect(w.seen[1]?.headers["CF-Access-Client-Secret"]).toBe("cf-secret");
  });

  it("an HTTP 408 is unavailable, so the run is asked again", async () => {
    const w = setup(() => json(408, {}));
    expect(await thrown(w.executor.run(SPEC, "o7", "o7"))).toBeInstanceOf(ExecutorUnavailableError);
  });

  it("a redirect and an answer that is not a job are each logged once an hour", async () => {
    for (const answer of [() => new Response(null, { status: 302, headers: { location: "https://login.example.com" } }), () => new Response("<html></html>", { status: 200 })]) {
      const w = setup(answer);
      const errors = () => w.logs.filter((l) => l.startsWith("error"));
      expect(await thrown(w.executor.run(SPEC, "o7", "o7"))).toBeInstanceOf(ExecutorUnavailableError);
      expect(await thrown(w.executor.run(SPEC, "o7", "o7"))).toBeInstanceOf(ExecutorUnavailableError);
      expect(errors()).toHaveLength(1);
      w.later(61 * 60 * 1000);
      expect(await thrown(w.executor.run(SPEC, "o7", "o7"))).toBeInstanceOf(ExecutorUnavailableError);
      expect(errors()).toHaveLength(2);
    }
  });

  it("a store that cannot record a first pause answers unavailable, never ends the Job", async () => {
    const w = setup(() => json(200, { job: job("queued", { attempts: 1, lastOutcome: "usage_limit" }), runs: [] }));
    w.records.put("o7", "o7", "j-1", NOW.toISOString());
    w.records.markPaused = () => {
      throw new Error("SQLITE_BUSY");
    };
    const err = await thrown(w.executor.run(null, "o7", "o7"));
    expect(err).toBeInstanceOf(ExecutorUnavailableError);
    expect((err as Error).message).toContain("could not record that o7 is paused");
  });

  it("takes a capability tag of up to 100 characters", () => {
    const base = { TRACKER_CITY_HALL_URL: URL_, TRACKER_CITY_HALL_KEY: KEY };
    const tag = (n: number) => `claude-cli:${"a".repeat(n - "claude-cli:".length)}`;
    expect(parseCityHallConfig({ ...base, TRACKER_CITY_HALL_CAPABILITY: tag(100) }).config?.capability).toBe(tag(100));
    expect(() => parseCityHallConfig({ ...base, TRACKER_CITY_HALL_CAPABILITY: tag(101) })).toThrow(/not a capability tag/);
  });
});

describe("the tracker's keys at city-hall (review of #110: no collision across databases)", () => {
  it("a database's id is random, made once, and kept in tracker_meta", () => {
    const a = openDatabase(":memory:");
    const b = openDatabase(":memory:");
    const idA = databaseId(a);
    expect(idA).toMatch(/^[0-9a-f]{32}$/);
    expect(databaseId(a)).toBe(idA);
    expect((a.query(`SELECT value FROM ${META_TABLE} WHERE key = ?`).get(DATABASE_ID_KEY) as { value: string }).value).toBe(idA);
    expect(databaseId(b)).not.toBe(idA);
  });

  it("two databases submit the same docket Job key under different city-hall keys", async () => {
    const keys: unknown[] = [];
    for (const db of [openDatabase(":memory:"), openDatabase(":memory:")]) {
      const { seen, fetchImpl } = fakeCityHall(() => json(201, { job: job("queued") }));
      const ex = createCityHallExecutor({
        config: { url: URL_, key: KEY, capability: "claude-cli:subscription", access: null },
        records: new JobRecords(db),
        databaseId: databaseId(db),
        log: { info: () => {}, warn: () => {}, error: () => {} },
        now: () => NOW,
        fetchImpl,
      });
      await thrown(ex.run(SPEC, "o1", "o1"));
      keys.push((seen[0]?.body as { key: string }).key);
    }
    expect(keys[0]).not.toBe(keys[1]);
    for (const k of keys) expect(String(k)).toMatch(/^rackbops-tracker:[0-9a-f]{32}:o1$/);
  });

  it("a 200 whose job holds another prompt is refused with a plain error and logged, and not recorded", async () => {
    const w = setup(() => json(200, { job: job("done", { spec: { prompt: "someone else's prompt" }, result: { kind: "success", result: "theirs", durationMs: 1 } }) }));
    const err = await thrown(w.executor.run(SPEC, "o7", "o7"));
    expect(err).not.toBeInstanceOf(ExecutorUnavailableError);
    expect(err).not.toBeInstanceOf(JobPendingError);
    expect((err as Error).message).toContain("not this Job");
    expect(w.records.get("o7")).toBeNull();
    expect(w.logs.some((l) => l.startsWith("error") && l.includes("whose prompt is not this one"))).toBe(true);
    for (const line of w.logs) expect(line).not.toContain("someone else's prompt");
    // A 201 is a new job: nothing to compare.
    const fresh = setup(() => json(201, { job: job("queued", { spec: { prompt: "echoed differently" } }) }));
    expect(await thrown(fresh.executor.run(SPEC, "o7", "o7"))).toBeInstanceOf(JobPendingError);
  });
});

describe("a failed record after a successful submit (review of #110)", () => {
  it("is unavailable, so docket asks again under the same key and city-hall hands back the same job", async () => {
    const db = openDatabase(":memory:");
    const records = new JobRecords(db);
    let failPut = true;
    const realPut = records.put.bind(records);
    records.put = (...args: Parameters<JobRecords["put"]>) => {
      if (failPut) throw new Error("database is locked");
      realPut(...args);
    };
    let posts = 0;
    const w = setup(() => json(posts++ === 0 ? 201 : 200, { job: job("queued") }), false, records);
    expect(await thrown(w.executor.run(SPEC, "o7", "o7"))).toBeInstanceOf(ExecutorUnavailableError);
    expect(w.records.get("o7")).toBeNull();
    failPut = false;
    expect(await thrown(w.executor.run(SPEC, "o7", "o7"))).toBeInstanceOf(JobPendingError);
    expect((w.seen[0]?.body as { key: string }).key).toBe((w.seen[1]?.body as { key: string }).key);
    expect(w.records.get("o7")).toBe("j-1");
  });
});

describe("a job city-hall requeued after its runner stopped (review of #110, city-hall#18)", () => {
  const requeued = (outcome: string, how: "field" | "runs") =>
    how === "field"
      ? { job: job("queued", { attempts: 1, lastOutcome: outcome }), runs: [{ attempt: 1, runner: "r", claimedAt: "x", endedAt: "y", outcome }] }
      : { job: job("queued", { attempts: 2 }), runs: [{ attempt: 1, runner: "r", claimedAt: "x", endedAt: "y", outcome: "lease_expired" }, { attempt: 2, runner: "r", claimedAt: "x", endedAt: "y", outcome }] };

  for (const how of ["field", "runs"] as const) {
    it(`is unavailable, not pending, for usage_limit, auth_failed and lease_expired (read from ${how === "field" ? "job.lastOutcome" : "the last of runs"})`, async () => {
      for (const outcome of ["usage_limit", "auth_failed", "lease_expired"]) {
        const w = setup(() => json(200, requeued(outcome, how)));
        w.records.put("o7", "o7", "j-1", NOW.toISOString());
        const err = await thrown(w.executor.run(null, "o7", "o7"));
        expect(err).toBeInstanceOf(ExecutorUnavailableError);
        expect((err as Error).message).toContain(outcome);
        expect(w.logs.filter((l) => l.startsWith("warn") && l.includes("runner is paused") && l.includes(outcome))).toHaveLength(1);
        expect(w.notices).toHaveLength(1);
        expect(w.notices[0]?.text).toContain(outcome);
      }
    });
  }

  it("logs once an hour per Job and tells the admins once per Job and outcome", async () => {
    const w = setup(() => json(200, requeued("usage_limit", "field")));
    w.records.put("o7", "o7", "j-1", NOW.toISOString());
    w.records.put("o9", "o9", "j-1", NOW.toISOString());
    await thrown(w.executor.run(null, "o7", "o7"));
    await thrown(w.executor.run(null, "o7", "o7"));
    expect(w.logs.filter((l) => l.includes("runner is paused"))).toHaveLength(1);
    w.later(61 * 60 * 1000);
    await thrown(w.executor.run(null, "o7", "o7"));
    expect(w.logs.filter((l) => l.includes("runner is paused"))).toHaveLength(2);
    expect(w.notices).toHaveLength(1);
    await thrown(w.executor.run(null, "o9", "o9"));
    expect(w.logs.filter((l) => l.includes("runner is paused"))).toHaveLength(3);
    expect(w.notices).toHaveLength(2);
  });

  it("a queued job never claimed, or one whose last claim ended otherwise, is still pending; lastOutcome wins over runs", async () => {
    const answers = [
      { job: job("queued", { attempts: 0, lastOutcome: null }), runs: [] },
      { job: job("queued", { attempts: 0 }), runs: [] },
      // The field says null (no claim ended): it wins over a runs list that says otherwise.
      { job: job("queued", { attempts: 1, lastOutcome: null }), runs: [{ attempt: 1, runner: "r", claimedAt: "x", endedAt: null, outcome: "usage_limit" }] },
      { job: job("running", { attempts: 1, lastOutcome: "usage_limit" }), runs: [] },
      { job: job("queued", { attempts: 1, lastOutcome: "error" }), runs: [] },
    ];
    for (const body of answers) {
      const w = setup(() => json(200, body));
      w.records.put("o7", "o7", "j-1", NOW.toISOString());
      expect(await thrown(w.executor.run(null, "o7", "o7"))).toBeInstanceOf(JobPendingError);
      expect(w.notices).toHaveLength(0);
    }
    expect(readJob(requeued("auth_failed", "runs"))?.lastOutcome).toBe("auth_failed");
  });
});

describe("the admins are told once per Job when city-hall refuses the credential (review of #110)", () => {
  it("a 401, a 403 or a redirect sends one notice per Job", async () => {
    for (const answer of [() => json(401, {}), () => json(403, {}), () => new Response(null, { status: 302, headers: { location: "https://login.example.com" } })]) {
      const w = setup(answer);
      await thrown(w.executor.run(SPEC, "o7", "o7"));
      await thrown(w.executor.run(SPEC, "o7", "o7"));
      expect(w.notices).toHaveLength(1);
      await thrown(w.executor.run(SPEC, "o8", "o8"));
      expect(w.notices).toHaveLength(2);
      for (const n of w.notices) expect(n.text).not.toContain(KEY);
    }
  });
});

describe("JobRecords.prune (review of #110)", () => {
  it("drops a Job's record once its run is gone, or finished over a month ago; keeps a run still out", () => {
    const db = openDatabase(":memory:");
    const records = new JobRecords(db);
    const at = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
    const run = (status: string) =>
      Number(
        db
          .query("INSERT INTO occurrences (task_id, lane, due_at, status, late, dedupe_key, created_at) VALUES ('t1', 'execute', ?, ?, 0, ?, ?)")
          .run(at(0), status, crypto.randomUUID(), at(0)).lastInsertRowid,
      );
    const old = EXECUTOR_JOBS_KEPT_MS + 60_000;
    const oldDone = run("done");
    const newDone = run("done");
    const oldQueued = run("queued");
    records.put("a", `o${oldDone}`, "j-a", at(old));
    records.put("b", `o${newDone}`, "j-b", at(60_000));
    records.put("c", `o${oldQueued}`, "j-c", at(old));
    records.put("d", "o999", "j-d", at(60_000)); // its run is gone
    expect(records.prune(NOW)).toBe(2);
    expect(records.get("a")).toBeNull();
    expect(records.get("b")).toBe("j-b");
    expect(records.get("c")).toBe("j-c");
    expect(records.get("d")).toBeNull();
  });

  it("prune looks each record's run up by its key", () => {
    const db = openDatabase(":memory:");
    const records = new JobRecords(db);
    // The prune query as JobRecords sends it, for SQLite's plan of it.
    const sent: string[] = [];
    const query = db.query.bind(db);
    db.query = ((sql: string) => {
      sent.push(sql);
      return query(sql);
    }) as typeof db.query;
    records.prune(NOW);
    const prune = sent.find((sql) => sql.startsWith("DELETE FROM executor_jobs"));
    expect(prune).toBeDefined();
    const plan = (query(`EXPLAIN QUERY PLAN ${prune}`).all(NOW.toISOString()) as { detail: string }[]).map((r) => r.detail);
    expect(plan.some((d) => /^SEARCH o USING INTEGER PRIMARY KEY/.test(d))).toBe(true);
    expect(plan.filter((d) => /^SCAN o\b/.test(d))).toEqual([]);
  });

  it("an occurrence id that is not o + digits is pruned", () => {
    const db = openDatabase(":memory:");
    const records = new JobRecords(db);
    const at = new Date(NOW.getTime() - 60_000).toISOString();
    // A run still out, seq 1: only `o1` is its id, so `x1` is not, though the digits after the first letter match.
    const seq = Number(
      db
        .query("INSERT INTO occurrences (task_id, lane, due_at, status, late, dedupe_key, created_at) VALUES ('t1', 'execute', ?, 'queued', 0, ?, ?)")
        .run(at, crypto.randomUUID(), at).lastInsertRowid,
    );
    expect(seq).toBe(1);
    records.put("kept", "o1", "j-kept", at);
    records.put("x", "x1", "j-x", at);
    records.put("bare", "o", "j-bare", at);
    expect(records.prune(NOW)).toBe(2);
    expect(records.get("kept")).toBe("j-kept");
    expect(records.get("x")).toBeNull();
    expect(records.get("bare")).toBeNull();
  });
});

describe("a Job once paused stays held until it finishes, for at most 48 h (review of #110, round 2)", () => {
  const paused = { job: job("queued", { attempts: 1, lastOutcome: "usage_limit" }), runs: [] };

  it("a paused Job that is running again is still unavailable, not pending; its result is collected when done", async () => {
    let body: unknown = paused;
    const w = setup(() => json(200, body));
    w.records.put("o7", "o7", "j-1", NOW.toISOString());
    expect(await thrown(w.executor.run(null, "o7", "o7"))).toBeInstanceOf(ExecutorUnavailableError);
    expect(w.records.pausedAt("o7")).toBe(NOW.toISOString());
    w.later(7 * 60 * 60 * 1000);
    body = { job: job("running", { attempts: 2, lastOutcome: "usage_limit" }), runs: [] };
    expect(await thrown(w.executor.run(null, "o7", "o7"))).toBeInstanceOf(ExecutorUnavailableError);
    // Queued again with no requeue outcome (claimed, lease lost and not yet ended): still held.
    body = { job: job("queued", { attempts: 2, lastOutcome: null }), runs: [] };
    expect(await thrown(w.executor.run(null, "o7", "o7"))).toBeInstanceOf(ExecutorUnavailableError);
    // The first sight is kept.
    expect(w.records.pausedAt("o7")).toBe(NOW.toISOString());
    body = { job: job("done", { result: { kind: "success", result: "r", durationMs: 1 } }), runs: [] };
    expect(await w.executor.run(null, "o7", "o7")).toEqual({ kind: "success", result: "r", durationMs: 1 });
  });

  it("a store that cannot read the pause record answers unavailable, never ends the Job", async () => {
    const w = setup(() => json(200, { job: job("running", { attempts: 1, lastOutcome: null }), runs: [] }));
    w.records.put("o7", "o7", "j-1", NOW.toISOString());
    w.records.pausedAt = () => {
      throw new Error("SQLITE_BUSY");
    };
    expect(await thrown(w.executor.run(null, "o7", "o7"))).toBeInstanceOf(ExecutorUnavailableError);
  });

  it("a Job never seen paused is pending as before", async () => {
    const w = setup(() => json(200, { job: job("running", { attempts: 1, lastOutcome: null }), runs: [] }));
    w.records.put("o7", "o7", "j-1", NOW.toISOString());
    expect(await thrown(w.executor.run(null, "o7", "o7"))).toBeInstanceOf(JobPendingError);
    expect(w.records.pausedAt("o7")).toBeNull();
  });

  it("a Job the runner retries hourly is failed at city-hall's cap inside the hold, and its usage_limit result reaches docket (#287)", async () => {
    let body: unknown = paused;
    const w = setup(() => json(200, body));
    w.records.put("o7", "o7", "j-1", NOW.toISOString());
    expect(await thrown(w.executor.run(null, "o7", "o7"))).toBeInstanceOf(ExecutorUnavailableError);
    // docket-runner claims again an hour after each usage_limit; city-hall requeues ten times.
    for (let attempt = 2; attempt <= 11; attempt++) {
      w.later(60 * 60 * 1000);
      body = { job: job("queued", { attempts: attempt, lastOutcome: "usage_limit" }), runs: [] };
      expect(await thrown(w.executor.run(null, "o7", "o7"))).toBeInstanceOf(ExecutorUnavailableError);
    }
    const limit = { kind: "usage_limit" as const, detail: "limit reached", durationMs: 1 };
    body = { job: job("failed", { attempts: 11, result: limit, error: "requeued 10 times after auth_failed or usage_limit" }), runs: [] };
    expect(await w.executor.run(null, "o7", "o7")).toEqual(limit);
    expect(w.notices.filter((n) => n.key.startsWith("city-hall:paused-cap:"))).toHaveLength(0);
  });

  it("a Job requeued ten times across more than 48 h is given up past the hold, yet still answers its result once failed (#287)", async () => {
    let body: unknown = paused;
    const w = setup(() => json(200, body));
    w.records.put("o7", "o7", "j-1", NOW.toISOString());
    expect(await thrown(w.executor.run(null, "o7", "o7"))).toBeInstanceOf(ExecutorUnavailableError);
    // Ten requeues six hours apart (a reset the runner could parse that did not free the limit): 60 h.
    for (let attempt = 2; attempt <= 11; attempt++) {
      w.later(6 * 60 * 60 * 1000);
      body = { job: job("queued", { attempts: attempt, lastOutcome: "usage_limit" }), runs: [] };
      const err = await thrown(w.executor.run(null, "o7", "o7"));
      expect(err).toBeInstanceOf((attempt - 1) * 6 > 48 ? JobPendingError : ExecutorUnavailableError);
    }
    const limit = { kind: "usage_limit" as const, detail: "limit reached", durationMs: 1 };
    body = { job: job("failed", { attempts: 11, result: limit, error: "requeued 10 times after auth_failed or usage_limit" }), runs: [] };
    expect(await w.executor.run(null, "o7", "o7")).toEqual(limit);
  });

  it("past 48 h from the first sight it answers pending, so docket's give-up applies, and the admins are told once", async () => {
    let body: unknown = paused;
    const w = setup(() => json(200, body));
    w.records.put("o7", "o7", "j-1", NOW.toISOString());
    await thrown(w.executor.run(null, "o7", "o7"));
    w.later(PAUSED_CAP_MS - 60_000);
    expect(await thrown(w.executor.run(null, "o7", "o7"))).toBeInstanceOf(ExecutorUnavailableError);
    w.later(2 * 60_000);
    expect(await thrown(w.executor.run(null, "o7", "o7"))).toBeInstanceOf(JobPendingError);
    body = { job: job("running", { attempts: 3, lastOutcome: "usage_limit" }), runs: [] };
    expect(await thrown(w.executor.run(null, "o7", "o7"))).toBeInstanceOf(JobPendingError);
    expect(w.notices.filter((n) => n.key.startsWith("city-hall:paused-cap:"))).toHaveLength(1);
    expect(w.notices.find((n) => n.key.startsWith("city-hall:paused-cap:"))?.text).toContain("for over 48 h;");
  });
});

describe("a Job city-hall must forget (a judged eBay watch's, Rackbops/city-hall#6)", () => {
  const forgetO7 = (id: string) => (id === "o7" ? 21_600 : undefined);

  it("sends forgetAfterSeconds for the occurrence that asks, and nothing for one that does not", async () => {
    const w = setup(() => json(201, { job: job("queued", { forgottenAt: null }) }), false, undefined, forgetO7);
    expect(await thrown(w.executor.run(SPEC, "o7", "o7"))).toBeInstanceOf(JobPendingError);
    expect(await thrown(w.executor.run(SPEC, "o8", "o8"))).toBeInstanceOf(JobPendingError);
    expect((w.seen[0]?.body as Record<string, unknown>).forgetAfterSeconds).toBe(21_600);
    expect(w.seen[1]?.body).not.toHaveProperty("forgetAfterSeconds");
  });

  it("fails the run when city-hall does not forget (no forgottenAt), tells the admins, and sends no such Job again", async () => {
    const forgetAll = (id: string) => (id === "o9" ? undefined : 21_600);
    const w = setup(() => json(201, { job: job("queued") }), false, undefined, forgetAll);
    // A refusal (an uncharged failure whose DM says why, docket#110), never unavailable: a held
    // run would block the lane.
    const first = await thrown(w.executor.run(SPEC, "o7", "o7"));
    expect(first).toBeInstanceOf(ExecutorRefusedError);
    expect((first as ExecutorRefusedError).refusal).toBe("no_forget");
    expect(first).not.toBeInstanceOf(ExecutorUnavailableError);
    expect(first).not.toBeInstanceOf(JobPendingError);
    // The next Job that must be forgotten (the retry, or the next batch) never reaches city-hall,
    // and is refused the same way.
    const second = await thrown(w.executor.run(SPEC, "o8", "o8"));
    expect(second).toBeInstanceOf(ExecutorRefusedError);
    expect((second as ExecutorRefusedError).refusal).toBe("no_forget");
    expect(w.seen).toHaveLength(1);
    // A Job that need not be forgotten still goes.
    expect(await thrown(w.executor.run(SPEC, "o9", "o9"))).toBeInstanceOf(JobPendingError);
    expect(w.seen).toHaveLength(2);
    expect(w.notices.map((n) => n.key)).toEqual(["city-hall:no-forget:j-1"]);
    expect(w.logs.some((l) => l.startsWith("error ") && l.includes("does not forget"))).toBe(true);
    expect(w.logs.join("\n")).not.toContain(PROMPT);
  });

  it("a Job that does not ask goes on with an older city-hall as before", async () => {
    const w = setup(() => json(201, { job: job("queued") }), false, undefined, forgetO7);
    expect(await thrown(w.executor.run(SPEC, "o8", "o8"))).toBeInstanceOf(JobPendingError);
    expect(w.notices).toEqual([]);
  });

  it("reads forgottenAt as city-hall's say that it forgets, null included", () => {
    expect(readJob({ job: job("done", { forgottenAt: null }) })).toMatchObject({ forgets: true, forgotten: false });
    expect(readJob({ job: job("done") })).toMatchObject({ forgets: false, forgotten: false });
    expect(readJob({ job: job("done", { forgottenAt: "2026-11-08T00:15:00.000Z" }) })?.forgotten).toBe(true);
  });

  it("names a job city-hall forgot: a result read too late, and a resubmit under its key", async () => {
    const records = new JobRecords(openDatabase(":memory:"));
    const gone = job("done", { forgottenAt: "2026-11-08T00:15:00.000Z", spec: { prompt: "" } });
    const late = setup(() => json(200, { job: gone }), false, records);
    records.put("o7", "o7", "j-1", NOW.toISOString());
    expect(await late.executor.run(null, "o7", "o7")).toMatchObject({ kind: "error", detail: "city-hall forgot the job before the tracker read its result" });
    const again = setup(() => json(200, { job: gone }), false, undefined, forgetO7);
    expect(String(await thrown(again.executor.run(SPEC, "o7", "o7")))).toContain("city-hall already forgot the job for o7");
    expect(again.logs.some((l) => l.includes("whose prompt is not this one"))).toBe(false);
  });
});
