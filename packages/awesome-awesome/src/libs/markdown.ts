import type { Heading, Link, List, Nodes, PhrasingContent, Root } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkStringify from "remark-stringify";
import { unified } from "unified";

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkStringify, {
    bullet: "-",
    listItemIndent: "one",
    resourceLink: true,
  })
  .freeze();

export function parseMarkdown(markdown: string): Root {
  return processor.parse(markdown);
}

/** Returns the text of a Markdown snippet without formatting, HTML and images. */
export function toMarkdownText(markdown: string): string {
  return getText(parseMarkdown(markdown));
}

export function getText(node: Nodes): string {
  if (node.type === "text" || node.type === "inlineCode") return node.value;
  if (node.type === "break") return " ";
  if (!("children" in node)) return "";

  const separator =
    node.type === "root" || node.type === "list" || node.type === "listItem"
      ? " "
      : "";
  return node.children.map(getText).join(separator);
}

export function stringifyList(items: ListEntry[]): string {
  return stringify([createList(items)]);
}

export function getHeadings(root: Root): Heading[] {
  return root.children.filter((node) => node.type === "heading");
}

export function getLinks(node: Nodes): Link[] {
  if (node.type === "link") return [node];
  if (!("children" in node)) return [];

  return node.children.flatMap(getLinks);
}

function createList(items: ListEntry[]): List {
  return {
    type: "list",
    ordered: false,
    spread: false,
    children: items.map(({ children = [], suffix, title, url }) => ({
      type: "listItem",
      spread: false,
      children: [
        { type: "paragraph", children: createItem({ suffix, title, url }) },
        ...(children.length > 0 ? [createList(children)] : []),
      ],
    })),
  };
}

function createItem({ suffix, title, url }: ListEntry): PhrasingContent[] {
  const link: Link = {
    type: "link",
    url,
    children: [{ type: "text", value: title }],
  };

  return suffix ? [link, { type: "text", value: suffix }] : [link];
}

function stringify(children: Root["children"]) {
  return processor.stringify({ type: "root", children }).trimEnd();
}

export interface ListEntry {
  children?: ListEntry[];
  suffix: string;
  title: string;
  url: string;
}
