import { z } from "zod";

import type { Source, Status } from "../libs/types.ts";
import {
  type SearchOptions,
  createSearch,
  requestPage,
  toLinks,
} from "./pages.ts";

const PAGE_SIZE = 50;

const gitlabSchema = z.array(
  z.object({
    archived: z.boolean().nullish(),
    description: z.string().nullish(),
    last_activity_at: z.string().nullish(),
    name: z.string(),
    star_count: z.number(),
    topics: z.array(z.string()).default([]),
    web_url: z.string(),
  })
);

const forgejoSchema = z.object({
  data: z.array(
    z.object({
      archived: z.boolean(),
      description: z.string().nullish(),
      html_url: z.string(),
      name: z.string(),
      stars_count: z.number(),
      topics: z.array(z.string()).nullish(),
      updated_at: z.string(),
      website: z.string().nullish(),
    })
  ),
});

/** Finds projects with a topic on GitLab, or on your own instance with `host`. */
export function gitlabSearch({
  host = "gitlab.com",
  topic,
  ...options
}: ForgeSearchOptions): Source {
  return createSearch({
    defaultId: `${host}:${topic}`,
    options,
    getPage: (http, page) =>
      requestPage(
        http,
        `https://${host}/api/v4/projects?${new URLSearchParams({
          order_by: "star_count",
          page: String(page),
          per_page: String(PAGE_SIZE),
          topic,
        })}`,
        gitlabSchema,
        (results) => ({ hasNext: results.length === PAGE_SIZE, results })
      ),
    toItem: (project) => ({
      description: project.description ?? undefined,
      signals: {
        names: [project.name],
        pushedAt: project.last_activity_at ?? undefined,
        stars: project.star_count,
        topics: project.topics,
      },
      status: getStatus(project.archived),
      title: project.name,
      url: project.web_url,
    }),
  });
}

/** Finds repositories with a topic on a Forgejo or Gitea instance, for example Codeberg. */
export function forgejoSearch({
  host = "codeberg.org",
  topic,
  ...options
}: ForgeSearchOptions): Source {
  return createSearch({
    defaultId: `${host}:${topic}`,
    options,
    getPage: (http, page) =>
      requestPage(
        http,
        `https://${host}/api/v1/repos/search?${new URLSearchParams({
          limit: String(PAGE_SIZE),
          order: "desc",
          page: String(page),
          q: topic,
          sort: "stars",
          topic: "true",
        })}`,
        forgejoSchema,
        // Instances can lower the page size, so only an empty page is the end.
        ({ data }) => ({ hasNext: data.length > 0, results: data })
      ),
    toItem: (repository) => ({
      description: repository.description ?? undefined,
      links: toLinks(repository.website),
      signals: {
        names: [repository.name],
        pushedAt: repository.updated_at,
        stars: repository.stars_count,
        topics: repository.topics ?? [],
      },
      status: getStatus(repository.archived),
      title: repository.name,
      url: repository.html_url,
    }),
  });
}

function getStatus(isArchived: boolean | null | undefined): Status {
  return isArchived ? { kind: "gone", reason: "archived" } : { kind: "ok" };
}

export interface ForgeSearchOptions extends SearchOptions {
  /** Host of the instance. */
  host?: string;
  topic: string;
}
