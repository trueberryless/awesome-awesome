import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

export const LIST_DIRECTORY = fileURLToPath(new URL("../../", import.meta.url));
export const CASSETTES = join(LIST_DIRECTORY, "cassettes");
export const SNAPSHOT_FILE = join(CASSETTES, "snapshot.json");
export const BASELINES = [
  "sindresorhus/awesome",
  "emijrp/awesome-awesome",
  "bayandin/awesome-awesomeness",
];

const CLI = join(LIST_DIRECTORY, "node_modules/awesome-awesome/dist/cli.mjs");
const EXIT_UNSAFE = 2;
const MAX_OUTPUT = 100_000_000;
const MS_PER_DAY = 86_400_000;
const OUTPUT_FILES = ["README.md", "CONTRIBUTING.md", "list/data/state.json"];
// Projects need two runs at least 6 days apart to be listed.
const WARM_UP_DAYS = 7;

const run = promisify(execFile);

/** Builds the list from nothing in a temporary repository, as if it had been updated a week before the snapshot. */
export async function createReplay({
  date,
  isRecording = false,
  isShuffled = false,
}: ReplayOptions): Promise<Replay> {
  const root = await mkdtemp(join(tmpdir(), "awesome-bench-"));
  const directory = join(root, "list");
  await mkdir(join(directory, "data"), { recursive: true });
  for (const file of ["README.template.md", "data/curated.yaml"]) {
    await cp(join(LIST_DIRECTORY, file), join(directory, file));
  }
  await writeFile(
    join(directory, "awesome.config.ts"),
    [
      `import config from ${toImport("../../awesome.config.ts")};`,
      `import { shuffleSources } from ${toImport("./shuffle.ts")};`,
      `export default ${isShuffled ? "shuffleSources(config)" : "config"};`,
      "",
    ].join("\n")
  );

  const awesome = async (args: string[], now = date) => {
    const options = [
      `--cwd=${directory}`,
      `--now=${now}`,
      `--snapshot=${CASSETTES}`,
      ...(isRecording ? ["--record"] : []),
    ];
    return runCli([...args, ...options]);
  };
  const update = async (now?: string) => {
    const { code, output } = await awesome(["update"], now);
    if (code !== 0 && code !== EXIT_UNSAFE) throw new Error(output);
  };

  await update(addDays(date, -WARM_UP_DAYS));

  return {
    awesome,
    read: (file) => readFile(join(root, file), "utf8"),
    async readOutput() {
      const files = await Promise.all(
        OUTPUT_FILES.map((file) => readFile(join(root, file), "utf8"))
      );
      return files.join("\0");
    },
    remove: () => rm(root, { force: true, recursive: true }),
    update,
  };
}

async function runCli(args: string[]) {
  try {
    const { stdout } = await run(process.execPath, [CLI, ...args], {
      maxBuffer: MAX_OUTPUT,
    });
    return { code: 0, output: stdout };
  } catch (error) {
    if (!isExitError(error)) throw error;
    return { code: error.code, output: `${error.stdout}${error.stderr}` };
  }
}

function isExitError(
  error: unknown
): error is { code: number; stderr: string; stdout: string } {
  return (
    error instanceof Error && "code" in error && typeof error.code === "number"
  );
}

function toImport(path: string) {
  return JSON.stringify(new URL(path, import.meta.url).href);
}

function addDays(date: string, days: number) {
  return new Date(Date.parse(date) + days * MS_PER_DAY)
    .toISOString()
    .slice(0, 10);
}

interface ReplayOptions {
  /** Day of the snapshot, for example `2026-12-22`. */
  date: string;
  isRecording?: boolean;
  isShuffled?: boolean;
}

export interface Replay {
  awesome(args: string[]): Promise<{ code: number; output: string }>;
  read(file: string): Promise<string>;
  /** Everything an update writes into the repository. */
  readOutput(): Promise<string>;
  remove(): Promise<void>;
  update(): Promise<void>;
}
