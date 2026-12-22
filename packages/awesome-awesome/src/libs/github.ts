import { z } from "zod";

import { getRepositoryName } from "./identity.ts";
import { requestJson } from "./json.ts";
import { toDate } from "./lifecycle.ts";
import type {
  GitHubClient,
  HttpClient,
  Lookup,
  Repository,
  RepositoryPath,
  RepositoryReference,
  RepositorySearch,
  Status,
} from "./types.ts";

const API_URL = "https://api.github.com";
const BATCH_SIZE = 100;
const FIRST_DATE = "2008-01-01";
const MAX_RESULTS = 1_000;
const MS_PER_DAY = 86_400_000;
const NO_TOKEN = {
  kind: "unknown",
  reason: "`GITHUB_TOKEN` isn't set",
} as const;

const REPOSITORY_FIELDS = `
  databaseId
  description
  homepageUrl
  id
  isArchived
  isDisabled
  isPrivate
  isTemplate
  name
  owner { login }
  primaryLanguage { name }
  pushedAt
  repositoryTopics(first: 20) { nodes { topic { name } } }
  stargazerCount
`;

const searchSchema = z.object({
  incomplete_results: z.boolean(),
  items: z.array(
    z.object({
      html_url: z.string(),
      id: z.number(),
      name: z.string(),
      node_id: z.string(),
    })
  ),
  total_count: z.number(),
});

const repositorySchema = z.object({
  databaseId: z.number(),
  description: z.string().nullable(),
  homepageUrl: z.string().nullable(),
  id: z.string(),
  isArchived: z.boolean(),
  isDisabled: z.boolean(),
  isPrivate: z.boolean(),
  isTemplate: z.boolean(),
  name: z.string(),
  owner: z.object({ login: z.string() }),
  primaryLanguage: z.object({ name: z.string() }).nullable(),
  pushedAt: z.string().nullable(),
  repositoryTopics: z.object({
    nodes: z.array(z.object({ topic: z.object({ name: z.string() }) })),
  }),
  stargazerCount: z.number(),
});

const graphqlSchema = z.object({
  data: z.record(z.string(), z.unknown()).nullish(),
  errors: z
    .array(
      z.object({
        path: z.array(z.union([z.string(), z.number()])).optional(),
        type: z.string().optional(),
      })
    )
    .optional(),
});

/** Creates a client that answers `unknown` to everything without a token. */
export function createGitHubClient(
  http: HttpClient,
  token: string | undefined
): GitHubClient {
  const headers = {
    accept: "application/vnd.github+json",
    authorization: `Bearer ${token}`,
    "x-github-api-version": "2022-11-28",
  };

  /** Asks one aliased question per key, so that a failing one doesn't affect the others. */
  async function query<T>(
    questions: Question[],
    schema: z.ZodType<T>
  ): Promise<Map<string, Lookup<T>>> {
    const batches = chunk(questions, BATCH_SIZE).map(async (batch) => {
      const fields = batch.map(({ field }, index) => `q${index}: ${field}`);
      const response = await requestJson(
        http,
        `${API_URL}/graphql`,
        graphqlSchema,
        {
          body: JSON.stringify({ query: `query {\n${fields.join("\n")}\n}` }),
          headers,
          method: "POST",
        }
      );

      return batch.map(
        ({ key }, index) =>
          [key, readAnswer(response, `q${index}`, schema)] as const
      );
    });

    return new Map((await Promise.all(batches)).flat());
  }

  async function findById(id: number): Promise<Lookup<Repository>> {
    const node = await requestJson(
      http,
      `${API_URL}/repositories/${id}`,
      z.object({ node_id: z.string() }),
      { headers }
    );
    if (node.kind !== "ok") return node;

    const nodeId = node.value.node_id;
    const found = await findByNodeId([nodeId]);
    return found.get(nodeId) ?? { kind: "unknown", reason: "no answer" };
  }

  async function findByNodeId(nodeIds: string[]) {
    const batches = chunk(nodeIds, BATCH_SIZE).map(async (ids) => {
      const response = await requestJson(
        http,
        `${API_URL}/graphql`,
        graphqlSchema,
        {
          body: JSON.stringify({
            query: `query ($ids: [ID!]!) {\nnodes(ids: $ids) { ... on Repository {${REPOSITORY_FIELDS}} }\n}`,
            variables: { ids },
          }),
          headers,
          method: "POST",
        }
      );

      return ids.map(
        (id, index) =>
          [
            id,
            toRepository(
              readAnswer(response, "nodes", repositorySchema, index)
            ),
          ] as const
      );
    });

    return new Map((await Promise.all(batches)).flat());
  }

  async function searchPage(query: string, page: number) {
    const url = new URL("/search/repositories", API_URL);
    url.search = new URLSearchParams({
      order: "desc",
      page: String(page),
      per_page: String(BATCH_SIZE),
      q: query,
      sort: "stars",
    }).toString();

    return requestJson(http, url.href, searchSchema, {
      bucket: "api.github.com/search",
      headers,
    });
  }

  async function searchRange(
    query: string,
    range: DateRange | undefined,
    now: Date
  ): Promise<RepositorySearch> {
    const text = range ? `${query} created:${range.from}..${range.to}` : query;
    const first = await searchPage(text, 1);
    if (first.kind !== "ok") {
      return { degraded: first.reason, repositories: [] };
    }

    const { total_count: total } = first.value;
    if (total > MAX_RESULTS) {
      const halves = splitRange(range ?? { from: FIRST_DATE, to: toDate(now) });
      if (!halves) {
        return {
          degraded: `more than ${MAX_RESULTS} repositories created on ${range?.from}`,
          repositories: first.value.items.map(toSearchResult),
        };
      }

      const [older, newer] = [
        await searchRange(query, halves[0], now),
        await searchRange(query, halves[1], now),
      ];
      const degraded = older.degraded ?? newer.degraded;
      return {
        ...(degraded !== undefined && { degraded }),
        repositories: [...older.repositories, ...newer.repositories],
      };
    }

    const repositories = first.value.items.map(toSearchResult);
    let isIncomplete = first.value.incomplete_results;

    for (let page = 2; page <= Math.ceil(total / BATCH_SIZE); page += 1) {
      const result = await searchPage(text, page);
      if (result.kind !== "ok")
        return { degraded: result.reason, repositories };

      isIncomplete ||= result.value.incomplete_results;
      repositories.push(...result.value.items.map(toSearchResult));
    }

    return {
      ...(isIncomplete && { degraded: "GitHub returned incomplete results" }),
      repositories,
    };
  }

  return {
    async findPaths(paths) {
      if (!token) {
        return new Map(paths.map((path) => [getPathKey(path), NO_TOKEN]));
      }

      const answers = await query(
        paths.map((path) => ({
          field: `node(id: ${JSON.stringify(path.nodeId)}) { ... on Repository { object(expression: ${JSON.stringify(`HEAD:${path.path}`)}) { __typename } } }`,
          key: getPathKey(path),
        })),
        z.object({ object: z.unknown() })
      );

      return new Map(
        [...answers].map(([key, answer]): [string, Status] => {
          if (answer.kind !== "ok") return [key, answer];
          return answer.value.object
            ? [key, { kind: "ok" }]
            : [key, { kind: "gone", reason: "path not found" }];
        })
      );
    },

    async findRepositories(references) {
      if (!token) {
        return new Map(
          references.map((reference) => [getReferenceKey(reference), NO_TOKEN])
        );
      }

      const named = references.filter((reference) => "name" in reference);
      const ids = references.flatMap((reference) =>
        "id" in reference ? [reference.id] : []
      );
      const nodeIds = references.flatMap((reference) =>
        "nodeId" in reference ? [reference.nodeId] : []
      );

      const [byName, byNodeId, byId] = await Promise.all([
        query(
          named.map(({ name, owner }) => ({
            field: `repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) {${REPOSITORY_FIELDS}}`,
            key: getReferenceKey({ name, owner }),
          })),
          repositorySchema
        ),
        findByNodeId(nodeIds),
        Promise.all(
          ids.map(async (id) => [String(id), await findById(id)] as const)
        ),
      ]);

      return new Map([
        ...[...byName].map(
          ([key, answer]) => [key, toRepository(answer)] as const
        ),
        ...byNodeId,
        ...byId,
      ]);
    },

    async searchRepositories(text, now) {
      if (!token) return { degraded: NO_TOKEN.reason, repositories: [] };

      const { repositories, ...result } = await searchRange(
        text,
        undefined,
        now
      );
      const unique = new Map(
        repositories.map((repository) => [repository.id, repository])
      );
      return {
        ...result,
        repositories: [...unique.values()].sort((a, b) => a.id - b.id),
      };
    },
  };
}

/** Key of a reference in the result of `findRepositories()`. */
export function getReferenceKey(reference: RepositoryReference): string {
  if ("nodeId" in reference) return reference.nodeId;
  if ("id" in reference) return String(reference.id);
  return getRepositoryName(reference.owner, reference.name);
}

function getPathKey({ nodeId, path }: RepositoryPath) {
  return `${nodeId}/${path}`;
}

function readAnswer<T>(
  response: Lookup<z.output<typeof graphqlSchema>>,
  field: string,
  schema: z.ZodType<T>,
  index?: number
): Lookup<T> {
  if (response.kind !== "ok") {
    return { kind: "unknown", reason: response.reason };
  }

  const { data, errors = [] } = response.value;
  const value = data?.[field];
  const answer =
    index !== undefined && Array.isArray(value) ? value[index] : value;
  if (answer) {
    const result = schema.safeParse(answer);
    return result.success
      ? { kind: "ok", value: result.data }
      : { kind: "unknown", reason: "unexpected response" };
  }

  const isMissing = errors.some(
    ({ path, type }) =>
      type === "NOT_FOUND" &&
      path?.[0] === field &&
      (index === undefined || path[1] === index)
  );
  return isMissing
    ? { kind: "gone", reason: "repository not found" }
    : { kind: "unknown", reason: "no answer from GitHub" };
}

function toRepository(
  lookup: Lookup<z.output<typeof repositorySchema>>
): Lookup<Repository> {
  if (lookup.kind !== "ok") return lookup;

  const { value } = lookup;
  return {
    kind: "ok",
    value: {
      description: value.description ?? undefined,
      homepage: value.homepageUrl || undefined,
      id: value.databaseId,
      isTemplate: value.isTemplate,
      language: value.primaryLanguage?.name,
      name: value.name,
      nodeId: value.id,
      owner: value.owner.login,
      pushedAt: value.pushedAt ?? undefined,
      stars: value.stargazerCount,
      status: getStatus(value),
      topics: value.repositoryTopics.nodes.map(({ topic }) => topic.name),
    },
  };
}

function getStatus({
  isArchived,
  isDisabled,
  isPrivate,
}: z.output<typeof repositorySchema>): Status {
  if (isArchived) return { kind: "gone", reason: "archived" };
  if (isDisabled) return { kind: "gone", reason: "disabled" };
  if (isPrivate) return { kind: "gone", reason: "private" };
  return { kind: "ok" };
}

function toSearchResult({
  html_url: url,
  id,
  name,
  node_id: nodeId,
}: z.output<typeof searchSchema>["items"][number]) {
  return { id, name, nodeId, url };
}

function splitRange({
  from,
  to,
}: DateRange): [DateRange, DateRange] | undefined {
  const start = Date.parse(from) / MS_PER_DAY;
  const end = Date.parse(to) / MS_PER_DAY;
  if (start >= end) return undefined;

  const middle = Math.floor((start + end) / 2);
  return [
    { from, to: toDate(new Date(middle * MS_PER_DAY)) },
    { from: toDate(new Date((middle + 1) * MS_PER_DAY)), to },
  ];
}

function chunk<T>(values: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(values.length / size) }, (_, index) =>
    values.slice(index * size, (index + 1) * size)
  );
}

interface DateRange {
  from: string;
  to: string;
}

interface Question {
  field: string;
  key: string;
}
