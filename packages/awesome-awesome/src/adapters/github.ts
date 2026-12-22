import type { Source } from "../libs/types.ts";
import type { SourceOptions } from "./options.ts";

/** Finds GitHub repositories, for example with `{ query: "topic:atproto" }`. Needs `GITHUB_TOKEN`. */
export function githubSearch({
  id,
  query,
  ...options
}: GitHubSearchOptions): Source {
  return {
    ...options,
    id: id ?? `github:${query}`,
    async discover({ github, now }) {
      const { degraded, repositories } = await github.searchRepositories(
        query,
        now
      );

      return {
        ...(degraded !== undefined && { degraded }),
        items: repositories.map((repository) => ({
          id: `gh:${repository.id}`,
          nodeId: repository.nodeId,
          title: repository.name,
          url: repository.url,
        })),
      };
    },
  };
}

export interface GitHubSearchOptions extends SourceOptions {
  /** Search query, see https://docs.github.com/en/search-github/searching-on-github/searching-for-repositories. */
  query: string;
}
