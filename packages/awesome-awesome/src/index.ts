export { cratesSearch } from "./adapters/crates.ts";
export { gitFiles } from "./adapters/git.ts";
export { githubSearch } from "./adapters/github.ts";
export { npmSearch } from "./adapters/npm.ts";
export { classify } from "./libs/classify.ts";
export { defineConfig, parseConfig } from "./libs/config.ts";
export { lintReadme } from "./libs/lint.ts";
export { parseList } from "./libs/list.ts";

export type { ParsedEntry } from "./libs/list.ts";
export type { CratesSearchOptions } from "./adapters/crates.ts";
export type { GitFilesSourceOptions } from "./adapters/git.ts";
export type { GitHubSearchOptions } from "./adapters/github.ts";
export type { NpmSearchOptions } from "./adapters/npm.ts";
export type { SourceOptions } from "./adapters/options.ts";
export type { Facts, RuleMatch } from "./libs/classify.ts";
export type { AwesomeConfig, AwesomeUserConfig } from "./libs/config.ts";
export type {
  Flag,
  GitClient,
  GitHubClient,
  HttpClient,
  HttpResult,
  InspectedProject,
  Inspection,
  InspectionContext,
  InspectionResult,
  Repository,
  Signals,
  Source,
  SourceContext,
  SourceItem,
  SourceResult,
  Status,
  Thresholds,
} from "./libs/types.ts";
