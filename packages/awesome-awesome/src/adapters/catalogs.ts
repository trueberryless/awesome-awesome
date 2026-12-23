import { z } from "zod";

import { requestJson } from "../libs/json.ts";
import type { Source, Status } from "../libs/types.ts";
import {
  type SearchOptions,
  createSearch,
  getNextLink,
  requestPage,
  toLinks,
} from "./pages.ts";
import type { TagSearchOptions, TextSearchOptions } from "./registries.ts";

const PAGE_SIZE = 50;
// Docker Hub refuses further pages without an account.
const DOCKER_MAX_PAGES = 4;
const OK: Status = { kind: "ok" };

const text = z.string().nullish();

const openVsxSearchSchema = z.object({
  extensions: z.array(z.object({ name: z.string(), namespace: z.string() })),
  totalSize: z.number(),
});

const openVsxExtensionSchema = z.object({
  deprecated: z.boolean().optional(),
  description: text,
  displayName: text,
  homepage: text,
  name: z.string(),
  namespace: z.string(),
  repository: text,
  tags: z.array(z.string()).default([]),
  timestamp: z.string().optional(),
});

const dockerSchema = z.object({
  next: text,
  results: z.array(
    z.object({
      repo_name: z.string(),
      short_description: text,
      star_count: z.number(),
    })
  ),
});

const artifactHubSchema = z.object({
  packages: z
    .array(
      z.object({
        deprecated: z.boolean().nullish(),
        description: text,
        name: z.string(),
        normalized_name: z.string(),
        repository: z.object({
          kind: z.number(),
          name: z.string(),
        }),
        stars: z.number().default(0),
        ts: z.number(),
      })
    )
    .nullable(),
});

const flathubSchema = z.object({
  hits: z.array(
    z.object({
      app_id: z.string(),
      keywords: z.array(z.string()).nullish(),
      name: z.string(),
      project_url: text,
      summary: text,
      updated_at: z.number(),
    })
  ),
  totalPages: z.number(),
});

const wordPressSchema = z.object({
  info: z.object({ pages: z.number() }),
  plugins: z.array(
    z.object({
      homepage: text,
      last_updated: z.string(),
      name: z.string(),
      short_description: text,
      slug: z.string(),
      // Empty objects are arrays in PHP.
      tags: z.union([z.record(z.string(), z.string()), z.array(z.never())]),
    })
  ),
});

const huggingFaceSchema = z.array(
  z.object({
    id: z.string(),
    lastModified: z.string().optional(),
    likes: z.number(),
    tags: z.array(z.string()).default([]),
  })
);

/** Finds editor extensions on Open VSX. */
export function openVsxSearch({
  query,
  ...options
}: TextSearchOptions): Source {
  return createSearch({
    defaultId: `openvsx:${query}`,
    options,
    getPage: (http, page) =>
      requestPage(
        http,
        `https://open-vsx.org/api/-/search?${new URLSearchParams({
          offset: String((page - 1) * PAGE_SIZE),
          query,
          size: String(PAGE_SIZE),
        })}`,
        openVsxSearchSchema,
        ({ extensions, totalSize }) => ({
          hasNext: page * PAGE_SIZE < totalSize,
          results: extensions,
        })
      ),
    async toItem({ name, namespace }, http) {
      const lookup = await requestJson(
        http,
        `https://open-vsx.org/api/${namespace}/${name}`,
        openVsxExtensionSchema
      );
      if (lookup.kind !== "ok") return lookup;

      const extension = lookup.value;
      return {
        description: extension.description ?? undefined,
        links: toLinks(extension.repository, extension.homepage),
        signals: {
          keywords: extension.tags,
          names: [`${namespace}.${name}`],
          pushedAt: extension.timestamp,
        },
        status: extension.deprecated
          ? { kind: "gone", reason: "deprecated" }
          : OK,
        title: extension.displayName ?? name,
        url: `https://open-vsx.org/extension/${namespace}/${name}`,
      };
    },
  });
}

/** Finds container images on Docker Hub. */
export function dockerHubSearch({
  query,
  ...options
}: TextSearchOptions): Source {
  return createSearch({
    defaultId: `docker:${query}`,
    options,
    getPage: (http, page) =>
      requestPage(
        http,
        `https://hub.docker.com/v2/search/repositories/?${new URLSearchParams({
          page: String(page),
          page_size: String(PAGE_SIZE),
          query,
        })}`,
        dockerSchema,
        ({ next, results }) => ({
          hasNext: Boolean(next) && page < DOCKER_MAX_PAGES,
          results,
        })
      ),
    toItem: ({ repo_name, short_description, star_count }) => ({
      description: short_description ?? undefined,
      signals: { names: [repo_name], stars: star_count },
      status: OK,
      title: repo_name,
      url: repo_name.includes("/")
        ? `https://hub.docker.com/r/${repo_name}`
        : `https://hub.docker.com/_/${repo_name}`,
    }),
  });
}

/** Finds Helm charts, operators and other cloud native packages on Artifact Hub. */
export function artifactHubSearch({
  query,
  ...options
}: TextSearchOptions): Source {
  return createSearch({
    defaultId: `artifacthub:${query}`,
    options,
    getPage: (http, page) =>
      requestPage(
        http,
        `https://artifacthub.io/api/v1/packages/search?${new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String((page - 1) * PAGE_SIZE),
          ts_query_web: query,
        })}`,
        artifactHubSchema,
        ({ packages }) => ({
          hasNext: packages?.length === PAGE_SIZE,
          results: packages ?? [],
        })
      ),
    async toItem(entry, http) {
      const { deprecated, description, name, repository, stars, ts } = entry;
      const kind = ARTIFACT_HUB_KINDS[repository.kind];
      if (!kind) return { kind: "gone", reason: "unknown kind" };

      const path = `${kind}/${repository.name}/${entry.normalized_name}`;
      const lookup = await requestJson(
        http,
        `https://artifacthub.io/api/v1/packages/${path}`,
        z.object({ keywords: z.array(z.string()).nullish() })
      );
      if (lookup.kind !== "ok") return lookup;

      return {
        description: description ?? undefined,
        signals: {
          keywords: lookup.value.keywords ?? [],
          names: [name],
          pushedAt: new Date(ts * 1_000).toISOString(),
          stars,
        },
        status: deprecated ? { kind: "gone", reason: "deprecated" } : OK,
        title: name,
        url: `https://artifacthub.io/packages/${path}`,
      };
    },
  });
}

/** Finds Linux applications on Flathub. */
export function flathubSearch({
  query,
  ...options
}: TextSearchOptions): Source {
  return createSearch({
    defaultId: `flathub:${query}`,
    options,
    getPage: (http, page) =>
      requestPage(
        http,
        "https://flathub.org/api/v2/search",
        flathubSchema,
        ({ hits, totalPages }) => ({
          hasNext: page < totalPages,
          results: hits,
        }),
        {
          body: JSON.stringify({ filters: [], page, query }),
          headers: { "content-type": "application/json" },
          method: "POST",
        }
      ),
    toItem: ({ app_id, keywords, name, project_url, summary, updated_at }) => ({
      description: summary ?? undefined,
      links: toLinks(project_url),
      signals: {
        keywords: keywords ?? [],
        names: [app_id],
        pushedAt: new Date(updated_at * 1_000).toISOString(),
      },
      status: OK,
      title: name,
      url: `https://flathub.org/apps/${app_id}`,
    }),
  });
}

/** Finds WordPress plugins with a tag. */
export function wordPressSearch({ tag, ...options }: TagSearchOptions): Source {
  return createSearch({
    defaultId: `wordpress:${tag}`,
    options,
    getPage: (http, page) =>
      requestPage(
        http,
        `https://api.wordpress.org/plugins/info/1.2/?${new URLSearchParams({
          action: "query_plugins",
          "request[page]": String(page),
          "request[per_page]": String(PAGE_SIZE),
          "request[tag]": tag,
        })}`,
        wordPressSchema,
        ({ info, plugins }) => ({
          hasNext: page < info.pages,
          results: plugins,
        })
      ),
    toItem: (plugin) => ({
      description: plugin.short_description ?? undefined,
      links: toLinks(plugin.homepage),
      signals: {
        keywords: Object.values(plugin.tags),
        languages: ["PHP"],
        names: [plugin.slug],
        pushedAt: plugin.last_updated.slice(0, 10),
      },
      status: OK,
      title: plugin.name,
      url: `https://wordpress.org/plugins/${plugin.slug}/`,
    }),
  });
}

/** Finds models, datasets or spaces with a tag on Hugging Face. Likes count as stars. */
export function huggingFaceSearch({
  tag,
  type = "models",
  ...options
}: HuggingFaceSearchOptions): Source {
  let next: string | undefined;

  return createSearch({
    defaultId: `huggingface:${type}:${tag}`,
    options,
    async getPage(http, page) {
      const first = `https://huggingface.co/api/${type}?${new URLSearchParams({
        direction: "-1",
        filter: tag,
        full: "true",
        limit: String(PAGE_SIZE),
        sort: "likes",
      })}`;
      const url = page === 1 ? first : (next ?? first);
      const response = await http.request(url);
      if (response.kind !== "ok") return response;

      next = getNextLink(response.headers);
      return requestPage(
        { request: async () => response },
        url,
        huggingFaceSchema,
        (results) => ({ hasNext: next !== undefined, results })
      );
    },
    toItem: ({ id, lastModified, likes, tags }) => ({
      signals: {
        keywords: tags,
        names: [id],
        pushedAt: lastModified,
        stars: likes,
      },
      status: OK,
      title: id,
      url: `https://huggingface.co/${type === "models" ? "" : `${type}/`}${id}`,
    }),
  });
}

/** https://artifacthub.io/docs/topics/repositories/ */
const ARTIFACT_HUB_KINDS: Record<number, string> = {
  0: "helm",
  1: "falco",
  2: "opa",
  3: "olm",
  4: "tbaction",
  5: "krew",
  6: "helm-plugin",
  7: "tekton-task",
  8: "keda-scaler",
  9: "coredns",
  10: "keptn",
  11: "tekton-pipeline",
  12: "container",
  13: "kubewarden",
  14: "gatekeeper",
  15: "kyverno",
  16: "knative-client-plugin",
  17: "backstage",
  18: "argo-template",
  19: "kubearmor",
  20: "kcl",
  21: "headlamp",
  22: "inspektor-gadget",
  23: "tekton-stepaction",
  24: "meshery",
  25: "opencost",
  26: "radius",
  27: "bootc",
  28: "kagent",
};

export interface HuggingFaceSearchOptions extends SearchOptions {
  tag: string;
  /** @default "models" */
  type?: "datasets" | "models" | "spaces";
}
