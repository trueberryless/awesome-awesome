import {
  gitFiles,
  parseList,
  type Source,
  type SourceItem,
  type SourceOptions,
} from "awesome-awesome";

/** Reads the entries of another awesome list. */
export function awesomeList({
  path,
  repository,
  ...options
}: AwesomeListOptions): Source {
  return gitFiles({
    ...options,
    id: repository,
    parse: (files) =>
      [...files.values()].flatMap((markdown) =>
        parseEntries(markdown, { isTrusted: options.trusted === true })
      ),
    paths: [path],
    repository: `https://github.com/${repository}`,
  });
}

/** Titles and descriptions only come from trusted lists, others use the ones of the repository. */
export function parseEntries(
  markdown: string,
  { isTrusted }: { isTrusted: boolean }
): SourceItem[] {
  return parseList(markdown).map(
    ({ description, headings, parents, title, url }) => ({
      ...(isTrusted && {
        description,
        section: headings[0],
        title: [...parents, title].join(": "),
      }),
      url,
    })
  );
}

interface AwesomeListOptions extends SourceOptions {
  path: string;
  /** Owner and name on GitHub. */
  repository: string;
}
