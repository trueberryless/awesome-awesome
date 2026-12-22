import { z } from "zod";

import { requestJson } from "../libs/json.ts";
import type { Source, Status } from "../libs/types.ts";
import {
  createSearch,
  requestPage,
  toLinks,
  type SearchOptions,
} from "./pages.ts";

const NUGET_PAGE_SIZE = 100;
const PACKAGIST_PAGE_SIZE = 100;
const OK: Status = { kind: "ok" };

const text = z.string().nullish();

const packagistSchema = z.object({
  next: z.string().optional(),
  results: z.array(
    z.object({
      abandoned: z.union([z.boolean(), z.string()]).optional(),
      description: text,
      name: z.string(),
      repository: text,
      url: z.string(),
    })
  ),
});

const nugetSchema = z.object({
  data: z.array(
    z.object({
      description: text,
      id: z.string(),
      projectUrl: text,
      tags: z.array(z.string()).default([]),
    })
  ),
  totalHits: z.number(),
});

const pubSearchSchema = z.object({
  next: z.string().optional(),
  packages: z.array(z.object({ package: z.string() })),
});

const pubPackageSchema = z.object({
  isDiscontinued: z.boolean().optional(),
  latest: z.object({
    published: z.string().optional(),
    pubspec: z.object({
      description: text,
      homepage: text,
      repository: text,
      topics: z.array(z.string()).nullish(),
    }),
  }),
});

const hexSchema = z.array(
  z.object({
    html_url: z.string(),
    meta: z.object({
      description: text,
      links: z.record(z.string(), z.string()).default({}),
    }),
    name: z.string(),
    updated_at: z.string(),
  })
);

const rubyGemsSchema = z.array(
  z.object({
    homepage_uri: text,
    info: text,
    name: z.string(),
    project_uri: z.string(),
    source_code_uri: text,
  })
);

const aurSchema = z.object({
  results: z.array(
    z.object({
      Description: text,
      LastModified: z.number(),
      Name: z.string(),
      URL: text,
    })
  ),
});

/** Finds PHP packages with a tag on Packagist. */
export function packagistSearch({ tag, ...options }: TagSearchOptions): Source {
  return createSearch({
    defaultId: `packagist:${tag}`,
    options,
    getPage: (http, page) =>
      requestPage(
        http,
        `https://packagist.org/search.json?${new URLSearchParams({
          page: String(page),
          per_page: String(PACKAGIST_PAGE_SIZE),
          tags: tag,
        })}`,
        packagistSchema,
        ({ next, results }) => ({ hasNext: next !== undefined, results })
      ),
    toItem: ({ abandoned, description, name, repository, url }) => ({
      description: description ?? undefined,
      links: toLinks(repository),
      signals: { keywords: [tag], languages: ["PHP"], names: [name] },
      status: abandoned ? { kind: "gone", reason: "abandoned" } : OK,
      title: name,
      url,
    }),
  });
}

/** Finds .NET packages with a tag on NuGet. */
export function nugetSearch({ tag, ...options }: TagSearchOptions): Source {
  return createSearch({
    defaultId: `nuget:${tag}`,
    options,
    getPage: (http, page) =>
      requestPage(
        http,
        `https://azuresearch-usnc.nuget.org/query?${new URLSearchParams({
          q: `tags:"${tag}"`,
          skip: String((page - 1) * NUGET_PAGE_SIZE),
          take: String(NUGET_PAGE_SIZE),
        })}`,
        nugetSchema,
        ({ data, totalHits }) => ({
          hasNext: page * NUGET_PAGE_SIZE < totalHits,
          results: data,
        })
      ),
    toItem: ({ description, id, projectUrl, tags }) => ({
      description: description ?? undefined,
      links: toLinks(projectUrl),
      signals: { keywords: tags, languages: ["C#"], names: [id] },
      status: OK,
      title: id,
      url: `https://www.nuget.org/packages/${id}`,
    }),
  });
}

/** Finds Dart and Flutter packages with a topic on pub.dev. */
export function pubSearch({ topic, ...options }: TopicSearchOptions): Source {
  return createSearch({
    defaultId: `pub:${topic}`,
    options,
    getPage: (http, page) =>
      requestPage(
        http,
        `https://pub.dev/api/search?${new URLSearchParams({
          page: String(page),
          q: `topic:${topic}`,
        })}`,
        pubSearchSchema,
        ({ next, packages }) => ({
          hasNext: next !== undefined,
          results: packages,
        })
      ),
    async toItem({ package: name }, http) {
      const lookup = await requestJson(
        http,
        `https://pub.dev/api/packages/${name}`,
        pubPackageSchema
      );
      if (lookup.kind !== "ok") return lookup;

      const { isDiscontinued, latest } = lookup.value;
      const { description, homepage, repository, topics } = latest.pubspec;
      return {
        description: description ?? undefined,
        links: toLinks(repository, homepage),
        signals: {
          keywords: topics ?? [],
          languages: ["Dart"],
          names: [name],
          pushedAt: latest.published,
        },
        status: isDiscontinued ? { kind: "gone", reason: "discontinued" } : OK,
        title: name,
        url: `https://pub.dev/packages/${name}`,
      };
    },
  });
}

/** Finds Elixir and Erlang packages that mention a text on Hex. */
export function hexSearch({ query, ...options }: TextSearchOptions): Source {
  return createSearch({
    defaultId: `hex:${query}`,
    options,
    getPage: (http, page) =>
      requestPage(
        http,
        `https://hex.pm/api/packages?${new URLSearchParams({
          page: String(page),
          search: query,
          sort: "recent_downloads",
        })}`,
        hexSchema,
        (results) => ({ hasNext: results.length > 0, results })
      ),
    toItem: ({ html_url, meta, name, updated_at }) => ({
      description: meta.description ?? undefined,
      links: toLinks(...getRepositoryLinks(meta.links)),
      signals: { languages: ["Elixir"], names: [name], pushedAt: updated_at },
      status: OK,
      title: name,
      url: html_url,
    }),
  });
}

/** Finds Ruby packages that mention a text on RubyGems. */
export function rubyGemsSearch({
  query,
  ...options
}: TextSearchOptions): Source {
  return createSearch({
    defaultId: `rubygems:${query}`,
    options,
    getPage: (http, page) =>
      requestPage(
        http,
        `https://rubygems.org/api/v1/search.json?${new URLSearchParams({
          page: String(page),
          query,
        })}`,
        rubyGemsSchema,
        (results) => ({ hasNext: results.length > 0, results })
      ),
    toItem: ({ homepage_uri, info, name, project_uri, source_code_uri }) => ({
      description: info ?? undefined,
      links: toLinks(source_code_uri, homepage_uri),
      signals: { languages: ["Ruby"], names: [name] },
      status: OK,
      title: name,
      url: project_uri,
    }),
  });
}

/** Finds packages with a keyword in the Arch User Repository. */
export function aurSearch({
  keyword,
  ...options
}: KeywordSearchOptions): Source {
  return createSearch({
    defaultId: `aur:${keyword}`,
    options,
    getPage: (http) =>
      requestPage(
        http,
        `https://aur.archlinux.org/rpc/v5/search/${encodeURIComponent(keyword)}?by=keywords`,
        aurSchema,
        ({ results }) => ({ hasNext: false, results })
      ),
    toItem: ({ Description, LastModified, Name, URL }) => ({
      description: Description ?? undefined,
      links: toLinks(URL),
      signals: {
        keywords: [keyword],
        names: [Name],
        pushedAt: new Date(LastModified * 1_000).toISOString(),
      },
      status: OK,
      title: Name,
      url: `https://aur.archlinux.org/packages/${Name}`,
    }),
  });
}

/** Links have free-form names, and the ones to a specification or a sponsor don't identify the project. */
function getRepositoryLinks(links: Record<string, string>) {
  return Object.entries(links)
    .filter(([name]) =>
      /^(?:git.*|repo.*|source.*|codeberg|forgejo)$/i.test(name)
    )
    .map(([, url]) => url);
}

export interface KeywordSearchOptions extends SearchOptions {
  keyword: string;
}

export interface TagSearchOptions extends SearchOptions {
  tag: string;
}

export interface TextSearchOptions extends SearchOptions {
  /** Text to search for in names and descriptions. */
  query: string;
}

export interface TopicSearchOptions extends SearchOptions {
  topic: string;
}
