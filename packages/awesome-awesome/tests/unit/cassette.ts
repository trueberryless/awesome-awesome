import { existsSync, readFileSync, writeFileSync } from "node:fs";
import process from "node:process";

import { createHttpClient } from "../../src/libs/http.ts";
import type { GitClient, HttpClient } from "../../src/libs/types.ts";

const EMAIL_RE = /[\w.+-]+@(?:[\w-]+\.)+[a-z]{2,}/gi;

export const IS_RECORDING = process.env["RECORD"] === "1";

/** Replays recorded responses. With `RECORD=1`, sends the requests and rewrites the cassette. */
export function useHttpCassette(
  name: string,
  { canRecord = true }: { canRecord?: boolean } = {}
): HttpClient {
  if (IS_RECORDING && canRecord) return createRecorder(name);

  const { interactions } = readCassette<HttpCassette>(name);
  const responses = new Map(
    interactions.map(({ request, response }) => [
      getRequestKey(request),
      response,
    ])
  );

  return createHttpClient({
    fetch: async (input, init) => {
      const request = toRequest(input, init);
      const response = responses.get(getRequestKey(request));
      // An HTTP status no assertion expects, because the client swallows errors.
      if (!response) return new Response(null, { status: 418 });

      const { body, headers, status } = response;
      return new Response(
        typeof body === "string" ? body : JSON.stringify(body),
        { headers, status }
      );
    },
    limits: {},
  });
}

/** Replays the files of a sparse checkout. */
export function useGitCassette(name: string, client: GitClient): GitClient {
  return {
    async readFiles(options) {
      if (IS_RECORDING) {
        const files = await client.readFiles(options);
        writeCassette(name, { files: Object.fromEntries(files) });
      }

      const { files } = readCassette<GitCassette>(name);
      return new Map(Object.entries(files));
    },
  };
}

function createRecorder(name: string): HttpClient {
  const interactions = new Map<string, Interaction>();

  return createHttpClient({
    fetch: async (input, init) => {
      const response = await fetch(input, init);
      const text = await response.text();
      const request = toRequest(input, init);
      const contentType = response.headers.get("content-type");

      interactions.set(getRequestKey(request), {
        request,
        response: {
          status: response.status,
          headers: contentType ? { "content-type": contentType } : {},
          body: parseBody(text.replace(EMAIL_RE, "redacted@example.com")),
        },
      });
      writeCassette(name, {
        interactions: [...interactions]
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([, interaction]) => interaction),
      });

      return new Response(text, response);
    },
  });
}

function toRequest(
  input: Parameters<typeof fetch>[0],
  init: RequestInit = {}
): CassetteRequest {
  return {
    method: init.method ?? "GET",
    url: String(input),
    ...(typeof init.body === "string" && { body: init.body }),
  };
}

function getRequestKey({ body = "", method, url }: CassetteRequest) {
  return `${url} ${method} ${body}`;
}

function parseBody(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function getPath(name: string) {
  return new URL(`../cassettes/${name}.json`, import.meta.url);
}

export function readCassette<T>(name: string): T {
  const path = getPath(name);
  if (!existsSync(path)) {
    throw new Error(`Run the tests with \`RECORD=1\` to create \`${name}\`.`);
  }

  return JSON.parse(readFileSync(path, "utf8")) as T;
}

function writeCassette(name: string, cassette: object) {
  writeFileSync(getPath(name), `${JSON.stringify(cassette, undefined, 2)}\n`);
}

export interface HttpCassette {
  interactions: Interaction[];
}

interface GitCassette {
  files: Record<string, string>;
}

interface Interaction {
  request: CassetteRequest;
  response: { body: unknown; headers: Record<string, string>; status: number };
}

interface CassetteRequest {
  body?: string;
  method: string;
  url: string;
}
