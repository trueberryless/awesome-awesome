import { expect, test } from "vitest";

import {
  countDuplicateLinks,
  measureBenchmark,
  serializeBenchmark,
  type Comparison,
} from "../../src/bench/measure.ts";
import { renderPage, renderSummary } from "../../src/bench/render.ts";
import { shuffleSources } from "../../src/bench/shuffle.ts";

const COMPARISON: Comparison = {
  name: "list",
  onlyTheirs: [
    miss("archived"),
    miss("gone"),
    { ...miss("triage"), detail: "not a list" },
  ],
  overlap: [{ id: "gh:1" }, { id: "gh:2" }],
};

const BENCHMARK = measureBenchmark({
  checkOutput: "2 problems:\n- awesome-lint: line 1: Broken\n- Outdated\n",
  comparisons: [COMPARISON, COMPARISON, COMPARISON],
  isDeterministic: true,
  readme: "",
  snapshot: { date: "2026-06-01", isSynthetic: false },
  state: [
    { section: "platforms", status: "listed" },
    { section: "platforms", status: "missing" },
    { section: "more", status: "candidate" },
  ],
});

test("only counts live entries for the coverage", () => {
  expect(BENCHMARK).toMatchObject({
    checkErrors: 1,
    coverage: 66.6,
    entries: 2,
    lintErrors: 1,
    sections: { more: 0, platforms: 2 },
  });
  expect(BENCHMARK.baselines["sindresorhus/awesome"]).toEqual({
    coverage: 66.6,
    entries: 5,
    live: 3,
    misses: { archived: 1, gone: 1, triage: 1 },
    shared: 2,
  });
});

test("finds links that only differ in their spelling", () => {
  const links = [
    "https://github.com/o/a",
    "http://www.github.com/O/a/#readme",
    "https://github.com/o/b",
  ];

  expect(countDuplicateLinks(links.map((url) => `[a](${url})`).join(" "))).toBe(
    1
  );
});

test("sorts the keys", () => {
  const keys = Object.keys(JSON.parse(serializeBenchmark(BENCHMARK)));

  expect(keys).toEqual(keys.toSorted());
});

test("explains every miss", () => {
  const page = renderPage(BENCHMARK, [COMPARISON, COMPARISON, COMPARISON]);

  expect(page).toContain("- `triage` <https://triage.dev>, not a list");
  expect(page).not.toContain(":::caution");
});

test("shows the numbers before and after", () => {
  const before = { ...BENCHMARK, entries: 1 };

  expect(renderSummary(BENCHMARK, before)).toContain("| Entries | 1 | 2 |");
  expect(renderSummary(BENCHMARK, undefined)).toContain("| Entries |  | 2 |");
});

test("shuffles sources and items without losing any", async () => {
  const items = Array.from({ length: 9 }, (_, index) => ({
    url: `https://${index}.dev`,
  }));
  const source = { discover: async () => ({ items }), id: "a" };
  const { sources = [] } = shuffleSources({
    name: "List",
    repository: "https://github.com/me/list",
    rules: [],
    sections: [],
    sources: [source, { ...source, id: "b" }],
  });
  const result = await sources[0]?.discover({} as never);

  expect(sources.map(({ id }) => id).toSorted()).toEqual(["a", "b"]);
  expect(result?.items).not.toEqual(items);
  expect(new Set(result?.items)).toEqual(new Set(items));
});

function miss(reason: string) {
  return {
    id: `url:${reason}.dev`,
    reason,
    title: reason,
    url: `https://${reason}.dev`,
  };
}
