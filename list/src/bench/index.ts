import { appendFile, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { parseArgs } from "node:util";

import {
  type Benchmark,
  type Comparison,
  measureBenchmark,
  parseBenchmark,
  serializeBenchmark,
} from "./measure.ts";
import { renderPage, renderSummary } from "./render.ts";
import {
  BASELINES,
  LIST_DIRECTORY,
  SNAPSHOT_FILE,
  createReplay,
} from "./replay.ts";

const BENCHMARK_FILE = join(LIST_DIRECTORY, "benchmark.json");
const MAX_COVERAGE_LOSS = 1;
const PAGE_FILE = join(LIST_DIRECTORY, "../docs/src/content/docs/benchmark.md");

const { values } = parseArgs({ options: { before: { type: "string" } } });
const before =
  values.before === undefined ? undefined : await readBenchmark(values.before);
const { benchmark, comparisons } = await runBenchmark();

await writeFile(BENCHMARK_FILE, serializeBenchmark(benchmark));
await writeFile(PAGE_FILE, renderPage(benchmark, comparisons));

const summary = renderSummary(benchmark, before);
const summaryFile = process.env["GITHUB_STEP_SUMMARY"];
process.stdout.write(summary);
if (summaryFile) await appendFile(summaryFile, summary);

const problems = findProblems(benchmark, before);
for (const problem of problems) process.stderr.write(`${problem}\n`);
process.exitCode = problems.length > 0 ? 1 : 0;

async function runBenchmark() {
  const snapshot: Benchmark["snapshot"] = JSON.parse(
    await readFile(SNAPSHOT_FILE, "utf8")
  );
  const [replay, shuffled] = await Promise.all([
    createReplay(snapshot),
    createReplay({ ...snapshot, isShuffled: true }),
  ]);

  try {
    await Promise.all([replay.update(), shuffled.update()]);
    const first = await replay.readOutput();
    await replay.update();
    const outputs = [await replay.readOutput(), await shuffled.readOutput()];

    const [check, compare] = await Promise.all([
      replay.awesome(["check", "--offline"]),
      replay.awesome([
        "compare",
        ...BASELINES.map((name) => `https://github.com/${name}`),
      ]),
    ]);
    if (compare.code !== 0) throw new Error(compare.output);

    const comparisons: Comparison[] = JSON.parse(
      await replay.read("list/.awesome/compare.json")
    );
    return {
      benchmark: measureBenchmark({
        checkOutput: check.output,
        comparisons,
        isDeterministic: outputs.every((output) => output === first),
        readme: await replay.read("README.md"),
        snapshot,
        state: JSON.parse(await replay.read("list/data/state.json")),
      }),
      comparisons,
    };
  } finally {
    await Promise.all([replay.remove(), shuffled.remove()]);
  }
}

/** The first benchmark of a branch has nothing to compare with. */
async function readBenchmark(path: string) {
  const json = await readFile(path, "utf8");
  return json.trim() ? parseBenchmark(json) : undefined;
}

function findProblems(after: Benchmark, before: Benchmark | undefined) {
  const { checkErrors, coverage, deterministic, duplicateLinks, lintErrors } =
    after;

  return [
    ...(lintErrors > 0 ? [`awesome-lint found ${lintErrors} errors.`] : []),
    ...(checkErrors > 0
      ? [`\`awesome check\` found ${checkErrors} errors.`]
      : []),
    ...(duplicateLinks > 0 ? [`${duplicateLinks} links appear twice.`] : []),
    ...(deterministic ? [] : ["The runs produced different files."]),
    // Another snapshot changes the coverage on its own.
    ...(before?.snapshot.date === after.snapshot.date &&
    before.snapshot.isSynthetic === after.snapshot.isSynthetic &&
    coverage < before.coverage - MAX_COVERAGE_LOSS
      ? [`Coverage dropped from ${before.coverage}% to ${coverage}%.`]
      : []),
  ];
}
