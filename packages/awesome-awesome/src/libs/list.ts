import type { ListItem, Nodes, Paragraph } from "mdast";

import type { AwesomeConfig } from "./config.ts";
import { getLinks, getText, parseMarkdown } from "./markdown.ts";
import { toKey } from "./url.ts";

const NON_WORD_RE = /[^\p{L}\p{N}]+/gu;
const SEPARATOR_RE = /^[\s\-–—:]+/;
const SKIPPED_HEADING_RE =
  /^(?:contents|contributing|contributors|footnotes|licen[cs]e|table of contents)$/;

/** Reads the entries of an awesome list, which are the list items that start with a link. */
export function parseList(markdown: string): ParsedEntry[] {
  const entries: ParsedEntry[] = [];
  const headings: string[] = [];

  for (const node of parseMarkdown(markdown).children) {
    if (node.type === "heading") {
      headings.length = Math.min(headings.length, Math.max(0, node.depth - 2));
      if (node.depth > 1) headings[node.depth - 2] = getText(node).trim();
      continue;
    }
    if (
      headings.some((heading) =>
        SKIPPED_HEADING_RE.test(toWords(heading ?? ""))
      )
    )
      continue;

    for (const { item, parents } of getListItems(node)) {
      const entry = parseItem(item, headings.filter(Boolean), parents);
      if (entry) entries.push(entry);
    }
  }

  return entries;
}

/** Finds the configured section with the same titles as the headings of another list. */
export function matchSection(
  headings: string[],
  { sections }: Pick<AwesomeConfig, "sections">
): string | undefined {
  const [first = "", second = ""] = headings.map(toWords);
  const section = sections.find(({ title }) => toWords(title) === first);
  const subsection = section?.subsections.find(
    ({ title }) => toWords(title) === second
  );

  return subsection ? `${section?.id}/${subsection.id}` : section?.id;
}

function getListItems(node: Nodes, parents: string[] = []): NestedItem[] {
  if (!("children" in node)) return [];
  if (node.type !== "listItem") {
    return node.children.flatMap((child) => getListItems(child, parents));
  }

  const title = getItemTitle(node);
  const path = title ? [...parents, title] : parents;
  return [
    { item: node, parents },
    ...node.children.flatMap((child) => getListItems(child, path)),
  ];
}

/** Returns the link text of an item, or the text in front of its description. */
function getItemTitle({ children }: ListItem) {
  const paragraph = children.find(({ type }) => type === "paragraph");
  if (!paragraph) return "";

  const [link] = getLinks(paragraph);
  return (
    link ? getText(link) : getText(paragraph).split(/ [-–—] /, 1)[0]
  )?.trim();
}

function parseItem(
  item: ListItem,
  headings: string[],
  parents: string[]
): ParsedEntry | undefined {
  const paragraph = item.children.find(
    (node): node is Paragraph => node.type === "paragraph"
  );
  const link =
    paragraph && getLinks(paragraph).find((node) => getText(node).trim());
  if (!link || !toKey(link.url)) return undefined;

  const index = paragraph.children.findIndex((node) =>
    getLinks(node).includes(link)
  );
  const description = paragraph.children
    .slice(index + 1)
    .map(getText)
    .join("")
    .replace(SEPARATOR_RE, "");

  return {
    description,
    headings,
    parents,
    title: getText(link).trim(),
    url: link.url,
  };
}

function toWords(text: string) {
  return text.toLowerCase().replace(NON_WORD_RE, " ").trim();
}

export interface ParsedEntry {
  description: string;
  headings: string[];
  /** Titles of the list items around the entry, the outermost one first. */
  parents: string[];
  title: string;
  url: string;
}

interface NestedItem {
  item: ListItem;
  parents: string[];
}
