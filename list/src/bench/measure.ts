import { SECTION_TITLES, toSectionId } from "../sections.ts";
import { BASELINES } from "./replay.ts";

const DEAD_REASONS = new Set(["archived", "gone"]);
const LINK_RE = /\]\((https?:\/\/[^)\s]+)\)/g;
const LINT_PREFIX = "- awesome-lint:";

/** Turns the files of a replay into numbers that only change when the results change. */
export function measureBenchmark({
  checkOutput,
  comparisons,
  isDeterministic,
  readme,
  snapshot,
  state,
}: BenchmarkInput): Benchmark {
  const problems = checkOutput
    .split("\n")
    .filter((line) => line.startsWith("- "));
  const lintErrors = problems.filter((line) =>
    line.startsWith(LINT_PREFIX)
  ).length;
  const listed = state.filter(
    ({ status }) => status === "listed" || status === "missing"
  );
  const baselines = Object.fromEntries(
    BASELINES.map((name, index) => [name, measureBaseline(comparisons[index])])
  );

  return {
    baselines,
    checkErrors: problems.length - lintErrors,
    coverage: baselines[BASELINES[0] ?? ""]?.coverage ?? 0,
    deterministic: isDeterministic,
    duplicateLinks: countDuplicateLinks(readme),
    entries: listed.length,
    lintErrors,
    sections: Object.fromEntries(
      [...SECTION_TITLES.map(toSectionId), "more"].map((id) => [
        id,
        listed.filter(({ section }) => section === id).length,
      ])
    ),
    snapshot,
  };
}

export function countDuplicateLinks(markdown: string): number {
  const links = [...markdown.matchAll(LINK_RE)].map(([, url = ""]) =>
    url
      .toLowerCase()
      .replace(/^https?:\/\/(?:www\.)?/, "")
      .replace(/#readme$/, "")
      .replace(/\/$/, "")
  );
  return links.length - new Set(links).size;
}

export function parseBenchmark(json: string): Benchmark {
  return JSON.parse(json) as Benchmark;
}

export function serializeBenchmark(benchmark: Benchmark): string {
  return `${JSON.stringify(sortKeys(benchmark), undefined, 2)}\n`;
}

function measureBaseline(comparison: Comparison | undefined): Baseline {
  if (!comparison) throw new Error("A baseline is missing in the comparison.");

  const { onlyTheirs, overlap } = comparison;
  const misses: Record<string, number> = {};
  for (const { reason } of onlyTheirs) {
    misses[reason] = (misses[reason] ?? 0) + 1;
  }
  const dead = onlyTheirs.filter(({ reason }) => DEAD_REASONS.has(reason));
  const live = overlap.length + onlyTheirs.length - dead.length;

  return {
    // Rounded down, so that 100% means that nothing is missing.
    coverage: live === 0 ? 0 : Math.floor((overlap.length / live) * 1000) / 10,
    entries: overlap.length + onlyTheirs.length,
    live,
    misses,
    shared: overlap.length,
  };
}

function sortKeys(value: unknown): unknown {
  if (typeof value !== "object" || value === null) return value;

  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, child]) => [key, sortKeys(child)])
  );
}

interface BenchmarkInput {
  checkOutput: string;
  comparisons: Comparison[];
  isDeterministic: boolean;
  readme: string;
  snapshot: Benchmark["snapshot"];
  state: { section: string | null; status: string }[];
}

export interface Benchmark {
  baselines: Record<string, Baseline>;
  /** Problems `awesome check` finds besides the lint errors. */
  checkErrors: number;
  /** Share of the live entries of sindresorhus/awesome in the list, in percent. */
  coverage: number;
  deterministic: boolean;
  duplicateLinks: number;
  entries: number;
  lintErrors: number;
  sections: Record<string, number>;
  snapshot: { date: string; isSynthetic: boolean };
}

export interface Baseline {
  coverage: number;
  entries: number;
  /** Entries that are neither gone nor archived. */
  live: number;
  misses: Record<string, number>;
  shared: number;
}

export interface Comparison {
  name: string;
  onlyTheirs: {
    detail?: string;
    id: string;
    reason: string;
    title: string;
    url: string;
  }[];
  overlap: { id: string }[];
}
