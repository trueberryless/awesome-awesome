import { rsort } from "semver";
import { z } from "zod";

import { requestJson } from "../libs/json.ts";
import { compareCodePoints } from "../libs/sort.ts";
import type {
  HttpClient,
  Lookup,
  Package,
  Source,
  SourceItem,
} from "../libs/types.ts";
import { normalizeRepositoryUrl } from "../libs/url.ts";
import type { SourceOptions } from "./options.ts";

const PAGE_SIZE = 250;
const REGISTRY_URL = "https://registry.npmjs.org";

const searchSchema = z.object({
  objects: z.array(
    z.object({
      downloads: z.object({ monthly: z.number() }).optional(),
      package: z.object({
        date: z.string(),
        description: z.string().optional(),
        keywords: z.array(z.string()).optional(),
        links: z.object({
          homepage: z.string().nullish(),
          repository: z.string().nullish(),
        }),
        name: z.string(),
      }),
    })
  ),
  total: z.number(),
});

const packumentSchema = z.object({
  "dist-tags": z.record(z.string(), z.string()).optional(),
  modified: z.string().optional(),
  versions: z
    .record(
      z.string(),
      z.object({
        bin: z.unknown().optional(),
        deprecated: z.union([z.string(), z.boolean()]).optional(),
        peerDependencies: z.record(z.string(), z.string()).optional(),
      })
    )
    .optional(),
});

/** Finds npm packages, for example with `{ query: "keywords:starlight-plugin" }`. */
export function npmSearch({
  id,
  pageSize = PAGE_SIZE,
  query,
  ...options
}: NpmSearchOptions): Source {
  return {
    ...options,
    id: id ?? `npm:${query}`,
    async discover({ http }) {
      const items = new Map<string, SourceItem>();
      let from = 0;
      let total = 0;

      do {
        const url = new URL("/-/v1/search", REGISTRY_URL);
        url.search = new URLSearchParams({
          from: String(from),
          size: String(pageSize),
          text: query,
        }).toString();

        const page = await requestJson(http, url.href, searchSchema);
        if (page.kind !== "ok") {
          return { degraded: page.reason, items: [...items.values()] };
        }

        total = page.value.total;
        for (const object of page.value.objects) {
          items.set(object.package.name, toItem(object));
        }
        if (page.value.objects.length === 0 && from < total) {
          return {
            degraded: `stopped after ${from} of ${total} packages`,
            items: [...items.values()],
          };
        }
        from += page.value.objects.length;
      } while (from < total);

      return {
        items: [...items.values()].sort((a, b) =>
          compareCodePoints(a.id ?? "", b.id ?? "")
        ),
      };
    },
  };
}

export async function findPackage(
  http: HttpClient,
  name: string
): Promise<Lookup<Package>> {
  const lookup = await requestJson(
    http,
    `${REGISTRY_URL}/${name.replace("/", "%2f")}`,
    packumentSchema,
    { headers: { accept: "application/vnd.npm.install-v1+json" } }
  );
  if (lookup.kind === "gone") {
    return { kind: "gone", reason: "not on npm" };
  }
  if (lookup.kind === "unknown") return lookup;

  const { "dist-tags": tags = {}, modified, versions = {} } = lookup.value;
  const latest = tags["latest"] ?? rsort(Object.keys(versions))[0];
  const manifest = latest === undefined ? undefined : versions[latest];
  if (!manifest) return { kind: "gone", reason: "unpublished from npm" };

  return {
    kind: "ok",
    value: {
      bin: manifest.bin !== undefined,
      peerDependencies: Object.keys(manifest.peerDependencies ?? {}),
      publishedAt: modified,
      status: manifest.deprecated
        ? { kind: "gone", reason: "deprecated on npm" }
        : { kind: "ok" },
    },
  };
}

function toItem({
  downloads,
  package: { date, description, keywords = [], links, name },
}: z.output<typeof searchSchema>["objects"][number]): SourceItem {
  return {
    description,
    id: `npm:${name}`,
    links: [links.repository, links.homepage].flatMap(
      (link) => (link && normalizeRepositoryUrl(link)) || []
    ),
    signals: {
      downloads: downloads?.monthly,
      keywords,
      names: [name],
      pushedAt: date,
    },
    title: name,
  };
}

export interface NpmSearchOptions extends SourceOptions {
  /** @default 250 */
  pageSize?: number;
  /** Search text, see https://github.com/npm/registry/blob/main/docs/REGISTRY-API.md#get-v1search. */
  query: string;
}
