export {
  artifactHubSearch,
  dockerHubSearch,
  flathubSearch,
  huggingFaceSearch,
  openVsxSearch,
  wordPressSearch,
} from "./adapters/catalogs.ts";
export { cratesSearch } from "./adapters/crates.ts";
export { forgejoSearch, gitlabSearch } from "./adapters/forges.ts";
export { gitFiles } from "./adapters/git.ts";
export { githubSearch } from "./adapters/github.ts";
export { openLibrarySearch, wikipediaCategory } from "./adapters/knowledge.ts";
export { npmSearch } from "./adapters/npm.ts";
export {
  aurSearch,
  hexSearch,
  nugetSearch,
  packagistSearch,
  pubSearch,
  rubyGemsSearch,
} from "./adapters/registries.ts";
export { topicSources } from "./adapters/topic.ts";
export { classify } from "./libs/classify.ts";
export { defineConfig, parseConfig } from "./libs/config.ts";
export { lintReadme } from "./libs/lint.ts";

export type { HuggingFaceSearchOptions } from "./adapters/catalogs.ts";
export type { CratesSearchOptions } from "./adapters/crates.ts";
export type { ForgeSearchOptions } from "./adapters/forges.ts";
export type { GitFilesSourceOptions } from "./adapters/git.ts";
export type { GitHubSearchOptions } from "./adapters/github.ts";
export type { NpmSearchOptions } from "./adapters/npm.ts";
export type {
  OpenLibrarySearchOptions,
  WikipediaCategoryOptions,
} from "./adapters/knowledge.ts";
export type { SourceOptions } from "./adapters/options.ts";
export type { SearchOptions } from "./adapters/pages.ts";
export type {
  KeywordSearchOptions,
  TagSearchOptions,
  TextSearchOptions,
  TopicSearchOptions,
} from "./adapters/registries.ts";
export type { Platform, TopicSourcesOptions } from "./adapters/topic.ts";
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
