import type { AwesomeConfig, Rule } from "./config.ts";
import type { Signals } from "./types.ts";

/** Returns the first matching rule. An entity without one ends up in triage. */
export function classify(
  { rules }: Pick<AwesomeConfig, "rules">,
  facts: Facts
): RuleMatch | undefined {
  const index = rules.findIndex((rule) => matchesRule(rule, facts));
  const rule = rules[index];

  return rule && { index, section: rule.section };
}

function matchesRule(rule: Rule, { signals, sources, title }: Facts) {
  const { source, sourceSection } = rule;

  // Both have to match the same item, sections of other sources mean something else.
  if (source || sourceSection) {
    const matchesSource = sources.some(
      ({ id, section }) =>
        (!source || source.includes(id)) &&
        (!sourceSection ||
          (section !== undefined && sourceSection.includes(section)))
    );
    if (!matchesSource) return false;
  }

  return (
    intersects(rule.keywords, signals.keywords) &&
    intersects(rule.language, signals.languages) &&
    intersects(rule.peerDependencies, signals.peerDependencies) &&
    intersects(rule.topics, signals.topics) &&
    (rule.bin === undefined || rule.bin === signals.bin) &&
    (rule.isTemplate === undefined || rule.isTemplate === signals.isTemplate) &&
    matchesName(rule.name, [title, ...signals.names])
  );
}

function intersects(expected: string[] | undefined, actual: string[]) {
  if (!expected) return true;

  const values = new Set(actual.map((value) => value.toLowerCase()));
  return expected.some((value) => values.has(value.toLowerCase()));
}

function matchesName(pattern: RegExp | undefined, names: string[]) {
  if (!pattern) return true;

  // `g` and `y` make `test()` stateful.
  const stateless = new RegExp(
    pattern.source,
    pattern.flags.replace(/[gy]/g, "")
  );
  return names.some((name) => stateless.test(name));
}

export interface Facts {
  signals: Signals;
  sources: { id: string; section?: string | undefined }[];
  title: string;
}

export interface RuleMatch {
  index: number;
  section: string;
}
