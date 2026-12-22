const DIACRITICS_RE = /[\u0300-\u036f]/g;
const SCOPE_PREFIX = "@scope/";
const SCOPE_RE = /^@[^/]+\//;

export function compareCodePoints(a: string, b: string): number {
  const left = Array.from(a);
  const right = Array.from(b);

  for (const [index, character] of left.entries()) {
    const other = right[index];
    if (other === undefined) return 1;
    if (character !== other) return toCodePoint(character) - toCodePoint(other);
  }

  return left.length - right.length;
}

export function uniqueSorted(values: Iterable<string>): string[] {
  return [...new Set(values)].sort(compareCodePoints);
}

/** `@scope/` strips any npm scope, every other prefix is matched literally. */
export function getSortKey(title: string, prefixes: string[]): string {
  let key = normalizeSortText(title);
  let previous: string;

  do {
    previous = key;

    for (const prefix of prefixes) {
      const stripped =
        prefix === SCOPE_PREFIX
          ? key.replace(SCOPE_RE, "")
          : stripPrefix(key, normalizeSortText(prefix));
      if (stripped) key = stripped;
    }
  } while (key !== previous);

  return key;
}

function normalizeSortText(text: string) {
  return text.normalize("NFKD").replace(DIACRITICS_RE, "").toLowerCase();
}

function stripPrefix(text: string, prefix: string) {
  return text.startsWith(prefix) ? text.slice(prefix.length) : text;
}

function toCodePoint(character: string) {
  return character.codePointAt(0) ?? 0;
}
