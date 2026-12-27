export const FLAGS = [
  "cli",
  "crate",
  "npm",
  "official",
  "pinned",
  "template",
] as const;

export interface Source {
  /** Unique name, used in rules and reports. */
  id: string;
  /** Flags every item of this source gets, built-in or your own. */
  flags?: Flag[];
  /**
   * Replaces the global thresholds for items of this source. An entity found by several sources only has to meet one of
   * them. Use `false` to skip thresholds.
   */
  thresholds?: Thresholds | false;
  /**
   * List qualifying items immediately instead of waiting for a second run.
   *
   * @default false
   */
  trusted?: boolean;
  /** Returns every item of the source. Throwing marks the source as degraded. */
  discover(context: SourceContext): Promise<SourceResult>;
}

export interface SourceContext {
  git: GitClient;
  github: GitHubClient;
  http: HttpClient;
  now: Date;
}

export interface SourceResult {
  /** Why the result is incomplete. Entities of a degraded source keep their status. */
  degraded?: string;
  items: SourceItem[];
}

export interface SourceItem {
  description?: string | undefined;
  flags?: Flag[] | undefined;
  /** Canonical id, for example `npm:starlight-blog`. Either `id` or `url` is required. */
  id?: string | undefined;
  /** Repository, homepage and similar links used to merge the item with items of other sources. */
  links?: string[] | undefined;
  /** GitHub GraphQL node id, which saves a lookup by name. */
  nodeId?: string | undefined;
  /** Section the source itself puts the item in. */
  section?: string | undefined;
  signals?: Partial<Signals> | undefined;
  /** Liveness, for sources that know it. */
  status?: Status | undefined;
  title?: string | undefined;
  url?: string | undefined;
}

export interface Signals {
  bin: boolean;
  /** Monthly downloads on npm, 90-day downloads on crates.io. */
  downloads?: number | undefined;
  isTemplate: boolean;
  keywords: string[];
  languages: string[];
  names: string[];
  peerDependencies: string[];
  /** Last push or publish as an ISO date. */
  pushedAt?: string | undefined;
  stars?: number | undefined;
  topics: string[];
}

export interface Threshold {
  /** Limit an entity has to meet to be listed. */
  enter: number;
  /** Limit below which a listed entity is out. */
  exit: number;
}

export interface Thresholds {
  downloads?: Threshold | undefined;
  /** Days since the last push or publish. */
  pushedDays?: Threshold | undefined;
  stars?: Threshold | undefined;
}

/** Looks at the content of projects that qualify, for example to tell real lists from other repositories. */
export interface Inspection {
  /** Every flag `inspect()` can return. They only change after two runs at least 6 days apart agree. */
  flags: Flag[];
  inspect(
    project: InspectedProject,
    context: InspectionContext
  ): Promise<InspectionResult>;
}

export interface InspectedProject {
  id: string;
  repository?: Repository | undefined;
  url: string;
}

export interface InspectionContext {
  http: HttpClient;
}

export type InspectionResult =
  | {
      /**
       * Why the project doesn't belong in the list. New projects go to triage, listed ones become missing. Projects from
       * trusted sources stay.
       */
      exclusion?: string | undefined;
      flags: Flag[];
      kind: "ok";
    }
  | Unknown;

export interface HttpClient {
  request(url: string, options?: HttpRequestOptions): Promise<HttpResult>;
}

export interface HttpRequestOptions {
  body?: string;
  /** Rate limit bucket, defaults to the host. */
  bucket?: string;
  headers?: Record<string, string>;
  method?: "GET" | "HEAD" | "POST";
}

export interface GitClient {
  /** Reads the files matching the sparse checkout patterns, keyed by path. */
  readFiles(options: GitFilesOptions): Promise<Map<string, string>>;
}

export interface GitFilesOptions {
  paths: string[];
  ref?: string | undefined;
  repository: string;
}

export interface GitHubClient {
  findPaths(paths: RepositoryPath[]): Promise<Map<string, Status>>;
  findRepositories(
    references: RepositoryReference[]
  ): Promise<Map<string, Lookup<Repository>>>;
  searchRepositories(query: string, now: Date): Promise<RepositorySearch>;
}

export interface RepositoryPath {
  nodeId: string;
  path: string;
}

export interface RepositorySearch {
  degraded?: string;
  repositories: { id: number; name: string; nodeId: string; url: string }[];
}

export interface Repository {
  description?: string | undefined;
  homepage?: string | undefined;
  id: number;
  isTemplate: boolean;
  language?: string | undefined;
  name: string;
  nodeId: string;
  owner: string;
  pushedAt?: string | undefined;
  stars: number;
  status: Status;
  topics: string[];
}

export interface Package {
  bin: boolean;
  peerDependencies: string[];
  publishedAt?: string | undefined;
  status: Status;
}

/** How a page describes itself. */
export interface Page {
  description?: string | undefined;
  title?: string | undefined;
}

/** Every remote question the engine asks about entities it already knows. */
export interface Lookups {
  crates(names: string[]): Promise<Map<string, Lookup<Package>>>;
  packages(names: string[]): Promise<Map<string, Lookup<Package>>>;
  /** Whether nobody can ask GitHub, so that only the public page of a repository tells whether it exists. */
  isAnonymous?: boolean;
  pages(urls: string[]): Promise<Map<string, Lookup<Page>>>;
  paths: GitHubClient["findPaths"];
  repositories: GitHubClient["findRepositories"];
  urls(urls: string[]): Promise<Map<string, Status>>;
}

export type Flag = (typeof FLAGS)[number] | (string & {});

export type Gone = { kind: "gone"; reason: string };

export type Unknown = { kind: "unknown"; reason: string };

export type Status = { kind: "ok" } | Gone | Unknown;

export type Lookup<T> = { kind: "ok"; value: T } | Gone | Unknown;

export type HttpResult =
  | {
      headers: Record<string, string>;
      kind: "ok";
      status: number;
      text: string;
    }
  | Gone
  | Unknown;

export type RepositoryReference =
  | { id: number }
  | { nodeId: string }
  | { name: string; owner: string };
