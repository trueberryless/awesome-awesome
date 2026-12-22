import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  lintReadme,
  type HttpClient,
  type HttpResult,
  type Inspection,
  type InspectionResult,
  type Repository,
} from "awesome-awesome";
import type { Nodes } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

const MANY_ERRORS = 10;
const MIN_ITEMS = 20;
const MIN_SECTIONS = 3;
const README_NAMES = ["README.md", "readme.md", "Readme.md"];
const REPOSITORY_ID_RE = /^gh:\d+$/;

const parser = unified().use(remarkParse).use(remarkGfm).freeze();

/** Decides whether a project is an awesome list, and how well it follows awesome-lint. */
export const inspection: Inspection = {
  flags: ["lint-clean", "lint-few", "lint-many"],
  async inspect({ id, repository }, { http }): Promise<InspectionResult> {
    if (!repository || !REPOSITORY_ID_RE.test(id)) {
      return { exclusion: "not a repository", flags: [], kind: "ok" };
    }

    const readme = await findReadme(http, repository);
    if (readme.kind === "unknown") return readme;
    if (readme.kind === "gone") {
      return { exclusion: "no Markdown README", flags: [], kind: "ok" };
    }

    const { items, sections } = measureList(readme.text);
    const errors = await countLintErrors(readme.text);
    return {
      ...((items < MIN_ITEMS || sections < MIN_SECTIONS) && {
        exclusion: `not a list, ${items} links in ${sections} sections`,
      }),
      flags: [getLintFlag(errors)],
      kind: "ok",
    };
  },
};

/** Counts list items with a link to another page, and the headings above them. */
export function measureList(markdown: string): {
  items: number;
  sections: number;
} {
  const sections = new Set<number>();
  let items = 0;
  let heading = 0;

  for (const node of parser.parse(markdown).children) {
    if (node.type === "heading") heading += 1;

    const count = countLinkedItems(node);
    items += count;
    if (count > 0 && heading > 0) sections.add(heading);
  }

  return { items, sections: sections.size };
}

export function getLintFlag(errors: number): string {
  if (errors === 0) return "lint-clean";
  return errors < MANY_ERRORS ? "lint-few" : "lint-many";
}

async function findReadme(
  http: HttpClient,
  { name, owner }: Repository
): Promise<HttpResult> {
  let result: HttpResult = { kind: "gone", reason: "no README" };

  for (const file of README_NAMES) {
    result = await http.request(
      `https://raw.githubusercontent.com/${owner}/${name}/HEAD/${file}`
    );
    if (result.kind !== "gone") return result;
  }

  return result;
}

async function countLintErrors(markdown: string) {
  const directory = await mkdtemp(join(tmpdir(), "awesome-list-"));

  try {
    const path = join(directory, "readme.md");
    await writeFile(path, markdown);
    // Only the README is known, so the other file must not count as an error.
    await writeFile(join(directory, "contributing.md"), "Unknown\n");
    return (await lintReadme(path, { isOffline: true })).length;
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
}

function countLinkedItems(node: Nodes): number {
  if (!("children" in node)) return 0;

  const nested = node.children.reduce(
    (sum, child) => sum + countLinkedItems(child),
    0
  );
  const isLinked =
    node.type === "listItem" &&
    node.children.some((child) => child.type !== "list" && hasLink(child));
  return nested + (isLinked ? 1 : 0);
}

function hasLink(node: Nodes): boolean {
  if (node.type === "link") return !node.url.startsWith("#");
  return "children" in node && node.children.some(hasLink);
}
