import type { Source, SourceItem } from "../libs/types.ts";
import type { SourceOptions } from "./options.ts";

/** Reads items from files in a git repository, such as a documentation page that lists plugins. */
export function gitFiles({
  id,
  parse,
  paths,
  ref,
  repository,
  ...options
}: GitFilesSourceOptions): Source {
  return {
    ...options,
    id: id ?? `git:${repository}`,
    async discover({ git }) {
      const files = await git.readFiles({ paths, ref, repository });
      if (files.size === 0) return { degraded: "no matching files", items: [] };

      return { items: parse(files) };
    },
  };
}

export interface GitFilesSourceOptions extends SourceOptions {
  /** Turns the files, keyed by path, into items. */
  parse: (files: Map<string, string>) => SourceItem[];
  /** Sparse checkout patterns in the `.gitignore` syntax, for example `/docs/plugins.mdx`. */
  paths: string[];
  /** Branch or tag, defaults to the default branch. */
  ref?: string;
  /** Clone URL. */
  repository: string;
}
