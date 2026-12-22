import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  createHttpClient,
  type HttpClientOptions,
} from "../../src/libs/http.ts";
import { checkUrl } from "../../src/libs/liveness.ts";

const URL = "https://example.com/a";

describe("createHttpClient", () => {
  test.each([
    [200, "ok"],
    [404, "gone"],
    [410, "gone"],
    [400, "unknown"],
    [401, "unknown"],
    [403, "unknown"],
    [429, "unknown"],
    [500, "unknown"],
    [503, "unknown"],
  ])("classifies status %i as %s", async (status, kind) => {
    const { client } = createClient([new Response("", { status })]);

    expect((await client.request(URL)).kind).toBe(kind);
  });

  test.each([
    ["ENOTFOUND", "gone", "domain not found"],
    ["CERT_HAS_EXPIRED", "unknown", "TLS error"],
    ["ECONNREFUSED", "unknown", "unreachable"],
    ["EAI_AGAIN", "unknown", "unreachable"],
  ])("classifies the error %s as %s", async (code, kind, reason) => {
    const { client } = createClient([createError(code)]);

    expect(await client.request(URL)).toEqual({ kind, reason });
  });

  test("doesn't trust a missing domain while offline", async () => {
    const { client } = createClient([createError("ENOTFOUND")], {
      isMissingDomain: async () => false,
    });

    expect((await client.request(URL)).kind).toBe("unknown");
  });

  test("classifies a timeout as unknown", async () => {
    const { client } = createClient([new DOMException("", "TimeoutError")]);

    expect(await client.request(URL)).toEqual({
      kind: "unknown",
      reason: "timeout",
    });
  });

  test("retries transient failures with growing delays", async () => {
    const { client, delays, fetch } = createClient([
      new Response("", { status: 500 }),
      createError("ECONNRESET"),
      new Response("done"),
    ]);

    expect(await client.request(URL)).toMatchObject({
      kind: "ok",
      text: "done",
    });
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(delays).toEqual([750, 1_500]);
  });

  test("doesn't retry conclusive answers", async () => {
    for (const status of [403, 404]) {
      const { client, fetch } = createClient([new Response("", { status })]);
      await client.request(URL);

      expect(fetch).toHaveBeenCalledTimes(1);
    }
  });

  test("waits as long as the server asks for", async () => {
    const limited = (headers: Record<string, string>, status = 403) =>
      new Response("", { headers, status });
    const { client, delays } = createClient([
      limited({ "retry-after": "5" }, 429),
      limited({
        date: "Mon, 01 Jun 2026 12:00:00 GMT",
        "x-ratelimit-remaining": "0",
        "x-ratelimit-reset": String(Date.parse("2026-06-01T12:00:30Z") / 1_000),
      }),
      new Response("done"),
    ]);

    expect((await client.request(URL)).kind).toBe("ok");
    expect(delays).toEqual([5_000, 30_000]);
  });

  test("gives up when the server asks for a long wait", async () => {
    const { client, fetch } = createClient([
      new Response("", { headers: { "retry-after": "3600" }, status: 429 }),
    ]);

    expect((await client.request(URL)).kind).toBe("unknown");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test("limits concurrent requests per host", async () => {
    let active = 0;
    let highest = 0;
    const client = createHttpClient({
      fetch: async () => {
        active += 1;
        highest = Math.max(highest, active);
        await new Promise((resolve) => setImmediate(resolve));
        active -= 1;
        return new Response("");
      },
      limits: { "example.com": { concurrency: 3, interval: 0 } },
    });

    await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        client.request(`https://example.com/${index}`)
      )
    );

    expect(highest).toBe(3);
  });

  test("spaces requests of a rate limited host", async () => {
    const { client, delays } = createClient(
      [new Response(""), new Response("")],
      { limits: { "example.com": { concurrency: 1, interval: 10_000 } } }
    );

    await Promise.all([client.request(URL), client.request(URL)]);

    expect(delays).toHaveLength(1);
    expect(delays[0]).toBeGreaterThan(9_000);
  });
});

describe("with a cache", () => {
  let cacheDirectory: string;

  beforeEach(() => {
    cacheDirectory = mkdtempSync(join(tmpdir(), "awesome-cache-"));
  });

  afterEach(() => {
    rmSync(cacheDirectory, { force: true, recursive: true });
  });

  test("revalidates responses with their ETag", async () => {
    const { client, fetch } = createClient(
      [
        new Response("body", {
          headers: { "content-type": "text/plain", etag: '"1"' },
        }),
        new Response(null, { status: 304 }),
      ],
      { cacheDirectory }
    );

    const first = await client.request(URL);
    const second = await client.request(URL);

    expect(second).toEqual(first);
    expect(fetch.mock.lastCall?.[1]?.headers).toMatchObject({
      "if-none-match": '"1"',
    });
  });
});

describe("checkUrl", () => {
  test("falls back to `GET` when `HEAD` isn't supported", async () => {
    const { client, fetch } = createClient([
      new Response("", { status: 405 }),
      new Response("page"),
    ]);

    expect(await checkUrl(client, URL)).toEqual({ kind: "ok" });
    expect(fetch.mock.calls.map(([, init]) => init?.method)).toEqual([
      "HEAD",
      "GET",
    ]);
  });

  test("only trusts `GET` about missing pages", async () => {
    const { client } = createClient([
      new Response("", { status: 404 }),
      new Response("", { status: 404 }),
    ]);

    expect(await checkUrl(client, URL)).toEqual({
      kind: "gone",
      reason: "HTTP 404",
    });
  });

  test("doesn't ask a missing domain twice", async () => {
    const { client, fetch } = createClient([createError("ENOTFOUND")]);

    expect((await checkUrl(client, URL)).kind).toBe("gone");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

/** Answers in order and repeats the last answer. */
function createClient(
  answers: (Error | Response)[],
  options: HttpClientOptions = {}
) {
  const delays: number[] = [];
  let index = 0;
  const fetch = vi.fn<typeof globalThis.fetch>(async () => {
    const answer = answers[Math.min(index, answers.length - 1)];
    index += 1;
    if (!(answer instanceof Response)) throw answer;
    return answer.clone();
  });
  const client = createHttpClient({
    fetch,
    isMissingDomain: async () => true,
    limits: {},
    random: () => 0.5,
    sleep: async (ms) => {
      delays.push(ms);
    },
    ...options,
  });

  return { client, delays, fetch };
}

function createError(code: string) {
  return new TypeError("fetch failed", {
    cause: Object.assign(new Error(code), { code }),
  });
}
