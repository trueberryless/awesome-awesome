import { createHash } from "node:crypto";
import { resolve4 } from "node:dns/promises";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout as wait } from "node:timers/promises";

import type { HttpClient, HttpRequestOptions, HttpResult } from "./types.ts";

const USER_AGENT = "awesome-awesome";
const CACHED_HEADERS = ["content-type", "link"];
const MAX_DELAY = 60_000;
const TLS_ERROR_RE =
  /^(?:CERT_|DEPTH_ZERO|EPROTO|ERR_SSL|ERR_TLS|SELF_SIGNED|UNABLE_TO)/;

const DEFAULT_LIMIT: RateLimit = { concurrency: 2, interval: 0 };
const LIMITS: Record<string, RateLimit> = {
  "artifacthub.io": { concurrency: 2, interval: 250 },
  "aur.archlinux.org": { concurrency: 1, interval: 500 },
  "api.github.com": { concurrency: 2, interval: 100 },
  // 30 searches per minute.
  "api.github.com/search": { concurrency: 1, interval: 2_100 },
  // https://crates.io/data-access#api
  "crates.io": { concurrency: 1, interval: 1_000 },
  "github.com": { concurrency: 2, interval: 250 },
  "hub.docker.com": { concurrency: 1, interval: 1_000 },
  "hex.pm": { concurrency: 1, interval: 700 },
  "pub.dev": { concurrency: 4, interval: 50 },
  "raw.githubusercontent.com": { concurrency: 8, interval: 0 },
  "registry.npmjs.org": { concurrency: 8, interval: 0 },
};

/** Creates a client that never throws: every request ends as `ok`, `gone` or `unknown`. */
export function createHttpClient(options: HttpClientOptions = {}): HttpClient {
  const {
    attempts = 4,
    baseDelay = 1_000,
    cacheDirectory,
    fetch = globalThis.fetch,
    isMissingDomain = resolvesToNxdomain,
    limits = LIMITS,
    random = Math.random,
    sleep = async (ms) => {
      await wait(ms);
    },
    timeout = 20_000,
  } = options;
  const queues = new Map<string, Queue>();

  async function request(
    url: string,
    init: HttpRequestOptions = {}
  ): Promise<HttpResult> {
    const { host } = new URL(url);
    const bucket = init.bucket ?? host;
    const queue =
      queues.get(bucket) ??
      createQueue(limits[bucket] ?? limits[host] ?? DEFAULT_LIMIT, sleep);
    queues.set(bucket, queue);

    for (let attempt = 1; ; attempt += 1) {
      const outcome = await queue(() => send(url, init));
      if (outcome.retryAfter === undefined) return outcome.result;

      const backoff = baseDelay * 2 ** (attempt - 1) * (0.5 + random() / 2);
      const delay = Math.max(outcome.retryAfter, backoff);
      if (attempt >= attempts || delay > MAX_DELAY) return outcome.result;
      await sleep(delay);
    }
  }

  async function send(url: string, init: HttpRequestOptions): Promise<Outcome> {
    const { body, headers = {}, method = "GET" } = init;
    const cachePath =
      cacheDirectory && method === "GET"
        ? join(
            cacheDirectory,
            `${hash(`${url}\n${headers["accept"] ?? ""}`)}.json`
          )
        : undefined;
    const cached = cachePath ? await readCache(cachePath) : undefined;

    try {
      const response = await fetch(url, {
        ...(body === undefined ? {} : { body }),
        headers: {
          "user-agent": USER_AGENT,
          ...headers,
          ...(cached && { "if-none-match": cached.etag }),
        },
        method,
        signal: AbortSignal.timeout(timeout),
      });

      if (response.status === 304 && cached) {
        return { result: { ...cached.response, kind: "ok", status: 200 } };
      }

      const text = await response.text();
      const outcome = classifyResponse(response, text);
      const etag = response.headers.get("etag");
      if (cachePath && etag && outcome.result.kind === "ok") {
        await writeCache(cachePath, etag, outcome.result);
      }

      return outcome;
    } catch (error) {
      return classifyError(error, new URL(url).hostname, isMissingDomain);
    }
  }

  return { request };
}

function classifyResponse(response: Response, text: string): Outcome {
  const { headers, ok, status } = response;
  if (ok) {
    const kept = CACHED_HEADERS.flatMap((name) => {
      const value = headers.get(name);
      return value === null ? [] : [[name, value]];
    });
    return {
      result: { headers: Object.fromEntries(kept), kind: "ok", status, text },
    };
  }
  if (status === 404 || status === 410) {
    return { result: { kind: "gone", reason: `HTTP ${status}` } };
  }

  const result = { kind: "unknown", reason: `HTTP ${status}` } as const;
  const isRateLimited =
    status === 429 ||
    (status === 403 &&
      (headers.has("retry-after") ||
        headers.get("x-ratelimit-remaining") === "0"));
  if (status < 500 && !isRateLimited) return { result };

  return { result, retryAfter: getRetryAfter(headers) };
}

async function classifyError(
  error: unknown,
  hostname: string,
  isMissingDomain: (hostname: string) => Promise<boolean>
): Promise<Outcome> {
  const code = getErrorCode(error);

  // The system resolver reports the same code when the machine itself is offline.
  if (code === "ENOTFOUND" && (await isMissingDomain(hostname))) {
    return { result: { kind: "gone", reason: "domain not found" } };
  }
  if (TLS_ERROR_RE.test(code)) {
    return { result: { kind: "unknown", reason: "TLS error" } };
  }

  const reason = code === "TimeoutError" ? "timeout" : "unreachable";
  return { result: { kind: "unknown", reason }, retryAfter: 0 };
}

function getErrorCode(error: unknown): string {
  let current = error;
  while (current instanceof Error) {
    if ("code" in current && typeof current.code === "string") {
      return current.code;
    }
    if (current.name === "TimeoutError") return current.name;
    current = current.cause;
  }

  return "";
}

async function resolvesToNxdomain(hostname: string) {
  try {
    await resolve4(hostname);
    return false;
  } catch (error) {
    return getErrorCode(error) === "ENOTFOUND";
  }
}

function getRetryAfter(headers: Headers) {
  const seconds = Number(headers.get("retry-after") ?? Number.NaN);
  if (Number.isFinite(seconds)) return seconds * 1_000;

  if (headers.get("x-ratelimit-remaining") !== "0") return 0;
  const reset = Number(headers.get("x-ratelimit-reset"));
  const date = Date.parse(headers.get("date") ?? "");
  // Compares two server times, so the local clock doesn't matter.
  return reset && date ? Math.max(0, reset * 1_000 - date) : MAX_DELAY;
}

function createQueue(
  { concurrency, interval }: RateLimit,
  sleep: (ms: number) => Promise<void>
): Queue {
  const waiting: (() => void)[] = [];
  let active = 0;
  let nextStart = 0;

  return async (task) => {
    if (active >= concurrency) {
      await new Promise<void>((resolve) => waiting.push(resolve));
    } else {
      active += 1;
    }

    try {
      if (interval > 0) {
        const now = performance.now();
        const start = Math.max(now, nextStart);
        nextStart = start + interval;
        if (start > now) await sleep(start - now);
      }
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) {
        next();
      } else {
        active -= 1;
      }
    }
  };
}

async function readCache(path: string): Promise<CacheEntry | undefined> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as CacheEntry;
  } catch {
    return undefined;
  }
}

async function writeCache(
  path: string,
  etag: string,
  { headers, text }: CacheEntry["response"]
) {
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, JSON.stringify({ etag, response: { headers, text } }));
}

function hash(text: string) {
  return createHash("sha256").update(text).digest("hex");
}

export interface HttpClientOptions {
  attempts?: number;
  /** Delay before the first retry in milliseconds, doubled for every further one. */
  baseDelay?: number;
  /** Where responses with an ETag are stored. */
  cacheDirectory?: string;
  fetch?: typeof globalThis.fetch;
  isMissingDomain?: (hostname: string) => Promise<boolean>;
  limits?: Record<string, RateLimit>;
  random?: () => number;
  sleep?: (ms: number) => Promise<void>;
  timeout?: number;
}

export interface RateLimit {
  concurrency: number;
  /** Minimum time between the start of two requests in milliseconds. */
  interval: number;
}

interface CacheEntry {
  etag: string;
  response: { headers: Record<string, string>; text: string };
}

interface Outcome {
  result: HttpResult;
  /** Set for results worth retrying, in milliseconds. */
  retryAfter?: number;
}

type Queue = <T>(task: () => Promise<T>) => Promise<T>;
