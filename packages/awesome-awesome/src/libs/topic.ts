import type { Signals, SourceItem } from "./types.ts";

// Keeps names such as `C++` and `C#` apart from `C`.
const SEPARATOR_RE = /[^\p{L}\p{N}+#]+/gu;

/** Explains why a project may be about something else, or returns `undefined`. */
export function findDoubt(
  { context, exclude, tags }: Topic,
  { description, isListed, signals, title }: Evidence
): string | undefined {
  const words = [...signals.keywords, ...signals.topics];
  const text = toText([title, description, ...signals.names, ...words]);

  const excluded = exclude.find((phrase) => includesPhrase(text, phrase));
  if (excluded !== undefined) return `mentions \`${excluded}\``;
  // Sources stop returning a listed project for many reasons, so missing words prove nothing.
  if (isListed) return undefined;

  const matches = tags.filter((tag) => includesPhrase(text, tag));
  const [match] = matches;
  if (match === undefined) return "doesn't mention the topic";

  const isConfirmed =
    context.length === 0 ||
    matches.length > 1 ||
    context.some((phrase) => includesPhrase(text, phrase));
  return isConfirmed
    ? undefined
    : `only mentions \`${match}\`, which can mean something else`;
}

/** Whether the item itself contains one of the tags, for searches that also return loose matches. */
export function mentionsTopic(
  { tags }: Pick<Topic, "tags">,
  { description = "", signals, title = "" }: SourceItem
): boolean {
  const text = toText([
    title,
    description,
    ...(signals?.names ?? []),
    ...(signals?.keywords ?? []),
    ...(signals?.topics ?? []),
  ]);
  return tags.some((tag) => includesPhrase(text, tag));
}

function includesPhrase(text: string, phrase: string) {
  return text.includes(toText([phrase]));
}

/** Joins texts into words with single spaces around them, so that only whole words match. */
function toText(parts: string[]) {
  return ` ${parts
    .map((part) => part.toLowerCase().replace(SEPARATOR_RE, " ").trim())
    .join(" | ")} `;
}

export interface Topic {
  /** Words that confirm the meaning of a tag. */
  context: string[];
  /** Words that only appear in projects about something else. */
  exclude: string[];
  /** Tags to search for. */
  tags: string[];
}

interface Evidence {
  description: string;
  isListed: boolean;
  signals: Signals;
  title: string;
}
