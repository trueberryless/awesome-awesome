import { toMarkdownText } from "./markdown.ts";

export const MAX_DESCRIPTION_LENGTH = 160;

const BLANK_RE = /\s+/g;
const COPULA_RE = /^(?:is|are)\s+(?:an?\s+)?/i;
const EMOJI_SHORTCODE_RE =
  /(?<![\p{L}\p{N}:]):(?:\+1|-1|[a-z0-9_]*[a-z][a-z0-9_+-]*):(?![\p{L}\p{N}:])/giu;
const HTML_COMMENT_RE = /<!--.*?-->/gs;
// oxlint-disable-next-line no-control-regex
const INVISIBLE_RE = /[\u0000-\u0008\u000e-\u001f\u007f\u200b\u2060\ufeff]/g;
const LEADING_SEPARATOR_RE = /^[\s\-–—:,.|!?]+/;
const LOWERCASE_WORD_RE = /^\p{Ll}[\p{Ll}\p{N}]*(?![\p{L}\p{N}_])/u;
// Mirrors the characters awesome-lint doesn't allow to repeat.
const REPEATED_PUNCTUATION_RE = /([！!~～,，·?？])\1+/g;
const TERMINAL_RE = /[.!?…]["”)]?$/;
// First words awesome-lint accepts, everything else has to be quoted.
const PLAIN_WORD_RE =
  /^(?:[A-Z][A-Za-z]*|[a-z]+[A-Z][A-Za-z]*|[A-Z_]+)(?![\p{L}\p{N}_])/u;
const CASED_WORD_RE =
  /^(?![^\s\-;./']*\d)[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}_][^\s"]*/u;
const TRAILING_SEPARATOR_RE = /[\s,;:\-–—(/&+]+$/;

const PAIRS = new Map([
  ["『", "』"],
  ["（", "）"],
  ["《", "》"],
  ["「", "」"],
  ["【", "】"],
  ['"', '"'],
]);
const CLOSERS = new Set(PAIRS.values());
const PAIRED_RE = /[『』（）《》「」【】"]/g;

/** Turns any upstream description into one plain sentence, or an empty string. */
export function cleanDescription(raw: string, title: string): string {
  let text = cleanInline(raw);
  text = capitalize(stripLeadingTitle(text, title));
  text = balancePairs(truncate(text));

  return ensureTerminalPunctuation(text);
}

export function cleanInline(raw: string): string {
  const source = raw
    .replace(HTML_COMMENT_RE, " ")
    .replace(EMOJI_SHORTCODE_RE, " ")
    .replace(BLANK_RE, " ")
    .trim();

  const text = toMarkdownText(source)
    .replace(INVISIBLE_RE, "")
    .replace(/[“”„]/g, '"')
    .replace(/[‘’‚]/g, "'")
    .replace(REPEATED_PUNCTUATION_RE, "$1")
    .replace(BLANK_RE, " ")
    .trim();

  return balancePairs(text);
}

function stripLeadingTitle(text: string, title: string) {
  const patterns = [title, title.replace(/^@[^/]+\//, "")]
    .filter((name) => /[^\s_-]/.test(name))
    .map(createNamePattern);
  let result = text;
  let pattern: RegExp | undefined;

  while ((pattern = patterns.find((pattern) => pattern.test(result)))) {
    result = result
      .replace(pattern, "")
      .replace(LEADING_SEPARATOR_RE, "")
      .replace(COPULA_RE, "");
  }

  return result;
}

/** Treats `my-plugin` and `My Plugin` as the same name. */
function createNamePattern(name: string) {
  const words = name
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((word) => RegExp.escape(word));
  return new RegExp(`^${words.join("[\\s_-]+")}(?=[\\s.,!?:–—-]|$)`, "i");
}

/** Leaves names with their own casing alone, such as `iOS` or `mdBook`. */
function capitalize(text: string) {
  const [first = ""] = text;
  const capitalized = LOWERCASE_WORD_RE.test(text)
    ? first.toUpperCase() + text.slice(first.length)
    : text;

  return PLAIN_WORD_RE.test(capitalized)
    ? capitalized
    : capitalized.replace(CASED_WORD_RE, '"$&"');
}

function truncate(text: string) {
  const characters = Array.from(text);
  const limit = TERMINAL_RE.test(text)
    ? MAX_DESCRIPTION_LENGTH
    : MAX_DESCRIPTION_LENGTH - 1;
  if (characters.length <= limit) return text;

  const head = characters.slice(0, MAX_DESCRIPTION_LENGTH).join("");
  const boundary = head.lastIndexOf(" ");
  const cut =
    boundary > 0
      ? head.slice(0, boundary)
      : characters.slice(0, MAX_DESCRIPTION_LENGTH - 1).join("");

  return `${cut.replace(TRAILING_SEPARATOR_RE, "").replace(/[.…]+$/, "")}…`;
}

function balancePairs(text: string) {
  const open: string[] = [];

  for (const [character] of text.matchAll(PAIRED_RE)) {
    if (open.at(-1) === character) {
      open.pop();
    } else if (PAIRS.has(character)) {
      open.push(PAIRS.get(character) ?? "");
    } else if (CLOSERS.has(character)) {
      return stripPairs(text);
    }
  }

  return open.length === 0 ? text : stripPairs(text);
}

function stripPairs(text: string) {
  return text.replace(PAIRED_RE, "").replace(BLANK_RE, " ").trim();
}

function ensureTerminalPunctuation(text: string) {
  const sentence = text
    .replace(TRAILING_SEPARATOR_RE, "")
    .replace(/。$/, ".")
    .replace(/！$/, "!")
    .replace(/？$/, "?");
  if (!sentence || TERMINAL_RE.test(sentence)) return sentence;

  return `${sentence}.`;
}
