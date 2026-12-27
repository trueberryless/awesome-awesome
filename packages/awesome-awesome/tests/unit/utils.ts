import { type AwesomeUserConfig, parseConfig } from "../../src/libs/config.ts";
import { getReferenceKey } from "../../src/libs/github.ts";
import type {
  GitClient,
  GitHubClient,
  HttpClient,
  HttpResult,
  Lookup,
  Lookups,
  Package,
  Page,
  Repository,
  Source,
  SourceContext,
  SourceItem,
  Status,
} from "../../src/libs/types.ts";

export const NOW = new Date("2026-06-01T12:00:00.000Z");

export const TEMPLATE = [
  "# Awesome Things [![Awesome](https://awesome.re/badge.svg)](https://awesome.re)",
  "> A list of things.",
  "## Contents",
  "{{toc}}",
  "{{sections}}",
  "## Contributing",
  "See the [guidelines](CONTRIBUTING.md).",
  "",
].join("\n\n");

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

export function createConfig(config: Partial<AwesomeUserConfig> = {}) {
  return parseConfig({
    name: "Awesome Things",
    repository: "https://github.com/me/awesome-things",
    rules: [
      { section: "themes", topics: "theme" },
      { section: "tools/cli", bin: true },
      { section: "tools" },
    ],
    sections: [
      { id: "themes", title: "Themes" },
      {
        id: "tools",
        subsections: [{ id: "cli", title: "Command Line" }],
        title: "Tools",
      },
    ],
    ...config,
  });
}

export function createSource(
  items: SourceItem[],
  options: Partial<Source> & { degraded?: string } = {}
): Source {
  const { degraded, ...source } = options;

  return {
    id: "fake",
    discover: async () => ({ ...(degraded && { degraded }), items }),
    ...source,
  };
}

export function createRepository(
  id: number,
  fullName: string,
  repository: Partial<Repository> = {}
): Repository {
  const [owner = "", name = ""] = fullName.split("/");

  return {
    id,
    isTemplate: false,
    name,
    nodeId: `R_${id}`,
    owner,
    pushedAt: "2026-05-01T00:00:00Z",
    stars: 100,
    status: { kind: "ok" },
    topics: [],
    ...repository,
  };
}

export function createPackage(value: Partial<Package> = {}): Package {
  return {
    bin: false,
    peerDependencies: [],
    status: { kind: "ok" },
    ...value,
  };
}

/** Answers from memory. Repositories, packages and crates it doesn't know are gone, URLs are alive. */
export function createFakeLookups(world: World = {}): Lookups {
  const {
    crates = {},
    packages = {},
    pages = {},
    paths = {},
    repositories = [],
    urls = {},
  } = world;
  const gone = { kind: "gone", reason: "not found" } as const;
  const find = (values: Record<string, Package | Status>, name: string) => {
    const value = values[name];
    if (!value) return gone;
    return "bin" in value
      ? ({ kind: "ok", value } as const)
      : (value as Lookup<Package>);
  };

  return {
    crates: async (names) => toMap(names, (name) => find(crates, name)),
    packages: async (names) => toMap(names, (name) => find(packages, name)),
    pages: async (all) =>
      toMap(all, (url) => pages[url] ?? { kind: "ok", value: {} }),
    paths: async (all) =>
      new Map(
        all.map(({ nodeId, path }) => [
          `${nodeId}/${path}`,
          paths[path] ?? { kind: "ok" },
        ])
      ),
    isAnonymous: world.isAnonymous ?? false,
    repositories: async (references) => {
      if (world.isGitHubDown || world.isAnonymous) {
        return new Map(
          references.map((reference) => [
            getReferenceKey(reference),
            { kind: "unknown", reason: "HTTP 502" },
          ])
        );
      }

      return new Map(
        references.map((reference) => {
          const key = getReferenceKey(reference);
          const value = repositories.find(
            ({ formerName, id, name, nodeId, owner }) =>
              [
                String(id),
                nodeId,
                `${owner}/${name}`.toLowerCase(),
                formerName,
              ].includes(key)
          );
          return [key, value ? { kind: "ok", value } : gone];
        })
      );
    },
    urls: async (all) => toMap(all, (url) => urls[url] ?? { kind: "ok" }),
  };
}

export function createContext(
  context: Partial<SourceContext> = {}
): SourceContext {
  const unavailable = () => {
    throw new Error("unavailable");
  };
  const git: GitClient = { readFiles: unavailable };
  const github: GitHubClient = {
    findPaths: unavailable,
    findRepositories: unavailable,
    searchRepositories: unavailable,
  };

  return { git, github, http: { request: unavailable }, now: NOW, ...context };
}

/** Answers the requests in order, then fails. */
export function respondWith(bodies: unknown[]): HttpClient {
  const remaining = [...bodies];

  return {
    async request(): Promise<HttpResult> {
      const body = remaining.shift();
      return body === undefined
        ? { kind: "unknown", reason: "HTTP 500" }
        : { headers: {}, kind: "ok", status: 200, text: JSON.stringify(body) };
    },
  };
}

function toMap<T>(keys: string[], getValue: (key: string) => T) {
  return new Map(keys.map((key) => [key, getValue(key)]));
}

export interface World {
  crates?: Record<string, Package | Status>;
  /** No GitHub token. */
  isAnonymous?: boolean;
  isGitHubDown?: boolean;
  packages?: Record<string, Package | Status>;
  pages?: Record<string, Lookup<Page>>;
  paths?: Record<string, Status>;
  repositories?: (Repository & { formerName?: string })[];
  urls?: Record<string, Status>;
}
