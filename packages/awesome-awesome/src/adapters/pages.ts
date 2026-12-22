import type { z } from "zod";

import { requestJson } from "../libs/json.ts";
import type {
  HttpClient,
  HttpRequestOptions,
  Lookup,
  Source,
  SourceItem,
  SourceResult,
} from "../libs/types.ts";
import { normalizeRepositoryUrl } from "../libs/url.ts";
import type { SourceOptions } from "./options.ts";

const DEFAULT_LIMIT = 500;
const NEXT_LINK_RE = /<([^>]+)>;\s*rel="next"/;

/** Creates a source for a search that returns its results in pages. */
export function createSearch<T>({
  defaultId,
  getPage,
  options: { id, limit = DEFAULT_LIMIT, ...options },
  toItem,
}: SearchDefinition<T>): Source {
  return {
    ...options,
    id: id ?? defaultId,
    async discover({ http }): Promise<SourceResult> {
      const items = new Map<string, SourceItem>();

      for (let page = 1; items.size < limit; page += 1) {
        const result = await getPage(http, page);
        if (result.kind !== "ok") {
          return { degraded: result.reason, items: [...items.values()] };
        }

        const { hasNext, results } = result.value;
        const found = await Promise.all(
          results.map((value) => toItem(value, http))
        );
        const known = items.size;
        for (const item of found) {
          if (!("reason" in item)) {
            items.set(item.url ?? item.id ?? "", item);
          } else if (item.kind === "unknown") {
            return { degraded: item.reason, items: [...items.values()] };
          }
        }
        // Some APIs repeat the last page instead of ending.
        if (!hasNext || (found.length > 0 && items.size === known)) break;
      }

      return { items: [...items.values()].slice(0, limit) };
    },
  };
}

/** Requests one page and maps the response. */
export async function requestPage<S, T>(
  http: HttpClient,
  url: string,
  schema: z.ZodType<S>,
  toPage: (body: S) => Page<T>,
  options?: HttpRequestOptions
): Promise<Lookup<Page<T>>> {
  const lookup = await requestJson(http, url, schema, options);
  return lookup.kind === "ok"
    ? { kind: "ok", value: toPage(lookup.value) }
    : lookup;
}

export function getNextLink(
  headers: Record<string, string>
): string | undefined {
  return NEXT_LINK_RE.exec(headers["link"] ?? "")?.[1];
}

/** Keeps the links that are usable, in the form repositories are compared by. */
export function toLinks(...links: (string | null | undefined)[]): string[] {
  return links.flatMap((link) => (link && normalizeRepositoryUrl(link)) || []);
}

export interface Page<T> {
  hasNext: boolean;
  results: T[];
}

export interface SearchOptions extends SourceOptions {
  /**
   * Maximum number of results, the most relevant ones first.
   *
   * @default 500
   */
  limit?: number;
}

interface SearchDefinition<T> {
  defaultId: string;
  getPage(http: HttpClient, page: number): Promise<Lookup<Page<T>>>;
  options: SearchOptions;
  toItem(
    result: T,
    http: HttpClient
  ): Promise<SourceItem | Exclude<Lookup<never>, { kind: "ok" }>> | SourceItem;
}
