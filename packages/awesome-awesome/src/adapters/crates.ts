import { z } from "zod";

import { requestJson } from "../libs/json.ts";
import { compareCodePoints } from "../libs/sort.ts";
import type {
  HttpClient,
  Lookup,
  Package,
  Source,
  SourceItem,
  Status,
} from "../libs/types.ts";
import { normalizeRepositoryUrl } from "../libs/url.ts";
import type { SourceOptions } from "./options.ts";

const API_URL = "https://crates.io/api/v1/crates";
const PAGE_SIZE = 100;

const crateSchema = z.object({
  description: z.string().nullish(),
  homepage: z.string().nullish(),
  name: z.string(),
  recent_downloads: z.number().nullish(),
  repository: z.string().nullish(),
  updated_at: z.string(),
  yanked: z.boolean().optional(),
});

const searchSchema = z.object({
  crates: z.array(crateSchema),
  meta: z.object({ next_page: z.string().nullable(), total: z.number() }),
});

/** Finds crates with a keyword on crates.io. */
export function cratesSearch({
  id,
  keyword,
  ...options
}: CratesSearchOptions): Source {
  return {
    ...options,
    id: id ?? `crates:${keyword}`,
    async discover({ http }) {
      const items = new Map<string, SourceItem>();
      const query = new URLSearchParams({
        keyword,
        per_page: String(PAGE_SIZE),
        sort: "alpha",
      });
      let next: string | null = `?${query}`;

      while (next !== null) {
        const page: Lookup<z.output<typeof searchSchema>> = await requestJson(
          http,
          `${API_URL}${next}`,
          searchSchema
        );
        if (page.kind !== "ok") {
          return { degraded: page.reason, items: [...items.values()] };
        }

        for (const crate of page.value.crates) {
          items.set(crate.name, toItem(crate, keyword));
        }
        next = page.value.meta.next_page;
      }

      return {
        items: [...items.values()].sort((a, b) =>
          compareCodePoints(a.id ?? "", b.id ?? "")
        ),
      };
    },
  };
}

export async function findCrate(
  http: HttpClient,
  name: string
): Promise<Lookup<Package>> {
  const lookup = await requestJson(
    http,
    `${API_URL}/${name}`,
    z.object({ crate: crateSchema })
  );
  if (lookup.kind === "gone") {
    return { kind: "gone", reason: "not on crates.io" };
  }
  if (lookup.kind === "unknown") return lookup;

  const { crate } = lookup.value;
  return {
    kind: "ok",
    value: {
      bin: false,
      peerDependencies: [],
      publishedAt: crate.updated_at,
      status: getStatus(crate),
    },
  };
}

function toItem(
  crate: z.output<typeof crateSchema>,
  keyword: string
): SourceItem {
  const { description, homepage, name, recent_downloads, repository } = crate;

  return {
    description: description ?? undefined,
    id: `crates:${name}`,
    links: [repository, homepage].flatMap(
      (link) => (link && normalizeRepositoryUrl(link)) || []
    ),
    signals: {
      downloads: recent_downloads ?? undefined,
      keywords: [keyword],
      languages: ["Rust"],
      names: [name],
      pushedAt: crate.updated_at,
    },
    status: getStatus(crate),
    title: name,
  };
}

function getStatus({ yanked }: z.output<typeof crateSchema>): Status {
  return yanked
    ? { kind: "gone", reason: "yanked from crates.io" }
    : { kind: "ok" };
}

export interface CratesSearchOptions extends SourceOptions {
  keyword: string;
}
