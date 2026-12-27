import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";

import { checkState } from "./check.ts";
import {
  COMPARE_JSON_FILE,
  COMPARE_MARKDOWN_FILE,
  compareLists,
  renderComparison,
} from "./compare.ts";
import { type AwesomeConfig, getSectionPaths, loadConfig } from "./config.ts";
import { CURATED_FILE, parseCurated } from "./curated.ts";
import { throwAwesomeError } from "./error.ts";
import { createGitClient } from "./git.ts";
import { createGitHubClient } from "./github.ts";
import { createHttpClient } from "./http.ts";
import { importList } from "./import.ts";
import { lintReadme } from "./lint.ts";
import { createLookups } from "./lookups.ts";
import {
  TEMPLATE_FILE,
  createTemplate,
  renderContributing,
  renderReadme,
} from "./render.ts";
import {
  REPORT_JSON_FILE,
  REPORT_MARKDOWN_FILE,
  renderReport,
  serializeReport,
} from "./report.ts";
import { CACHE_DIRECTORY, RUN_FILE, parseRun, serializeRun } from "./run.ts";
import { openSnapshot } from "./snapshot.ts";
import {
  STATE_FILE,
  type StateEntity,
  isRendered,
  parseState,
  serializeState,
} from "./state.ts";
import type { HttpClient, Lookups, SourceContext } from "./types.ts";
import { updateState } from "./update.ts";
import { parseGitHubUrl } from "./url.ts";
import { explainEntity } from "./why.ts";

export const CONTRIBUTING_FILE = "CONTRIBUTING.md";
export const README_FILE = "README.md";

const README_NAMES = ["README.md", "readme.md", "Readme.md"];

const NO_SECTIONS_ERROR = "Missing content headers";
const EXIT_OK = 0;
const EXIT_FAILED = 1;
const EXIT_UNSAFE = 2;

export async function runUpdate(environment: Environment): Promise<number> {
  const { log, now, root } = environment;
  const { list, save, ...clients } = await prepare(environment);

  const { report, run, state } = await updateState({
    ...list,
    ...clients,
    now,
    previousRun: parseRun(await readOptional(join(root, RUN_FILE))),
  });
  await save();

  const markdown = renderReport(report);
  await writeList(root, list, state);
  await writeText(join(root, REPORT_MARKDOWN_FILE), markdown);
  await writeText(join(root, REPORT_JSON_FILE), serializeReport(report));
  await writeText(join(root, RUN_FILE), serializeRun(run));
  log(markdown);

  return report.isSafe ? EXIT_OK : EXIT_UNSAFE;
}

export async function runImport(
  environment: Environment,
  readme: string
): Promise<number> {
  const { log, now, root } = environment;
  const { http, list, lookups, save } = await prepare(environment);

  const { imported, state } = await importList({
    ...list,
    lookups,
    markdown: await loadMarkdown(readme, root, http),
    now,
  });
  await save();
  await writeText(join(root, STATE_FILE), serializeState(state));

  const homeless = imported.filter(({ section }) => section === null);
  log(`Imported ${imported.length - homeless.length} entries.\n`);
  if (homeless.length > 0) {
    log(
      `These need a rule or an override before they are listed:\n${homeless.map(({ id, title }) => `- ${title} (${id})`).join("\n")}\n`
    );
  }

  return EXIT_OK;
}

export async function runRender({ root }: Environment): Promise<number> {
  const list = await loadList(root);
  await writeList(root, list, list.state);

  return EXIT_OK;
}

export async function runCheck(
  { log, root }: Environment,
  { isOffline = false }: { isOffline?: boolean } = {}
): Promise<number> {
  const { config, state, template } = await loadList(root);
  const json = (await readOptional(join(root, STATE_FILE))) ?? "[]\n";
  const problems = checkState(state, json, config);

  if (problems.length === 0) {
    const files = [
      [README_FILE, renderReadme(template, config, state)],
      [CONTRIBUTING_FILE, renderContributing(config)],
    ] as const;
    for (const [name, expected] of files) {
      if (
        (await readOptional(getOutputPath(root, config, name))) !== expected
      ) {
        problems.push(`\`${name}\` is outdated, run \`awesome render\`.`);
      }
    }
  }
  const readmePath = getOutputPath(root, config, README_FILE);
  if (existsSync(readmePath)) {
    const errors = await lintReadme(readmePath, {
      isOffline: isOffline || !parseGitHubUrl(config.repository),
    });
    // A list that only has candidates has no sections yet.
    const isExpected = (error: string) =>
      !state.some(isRendered) && error.endsWith(NO_SECTIONS_ERROR);
    problems.push(
      ...errors
        .filter((error) => !isExpected(error))
        .map((error) => `awesome-lint: ${error}`)
    );
  }

  if (problems.length === 0) {
    log("No problems found.\n");
    return EXIT_OK;
  }
  log(`${problems.map((problem) => `- ${problem}`).join("\n")}\n`);
  return EXIT_FAILED;
}

export async function runWhy(
  { log, root }: Environment,
  reference: string
): Promise<number> {
  const { curated, state } = await loadList(root);
  const run = parseRun(await readOptional(join(root, RUN_FILE)));

  const explanation = explainEntity(reference, { curated, run, state });
  if (explanation === undefined) {
    log(
      `\`${reference}\` isn't known. No source returned it in the last update.\n`
    );
    return EXIT_FAILED;
  }

  log(explanation);
  return EXIT_OK;
}

export async function runCompare(
  environment: Environment,
  references: string[]
): Promise<number> {
  const { log, now, root } = environment;
  const { context, http, list, lookups, save } = await prepare(environment);

  const lists = await Promise.all(
    references.map(async (name) => ({
      markdown: await loadMarkdown(name, root, http),
      name,
    }))
  );
  const comparisons = await compareLists({
    ...list,
    context,
    lists,
    lookups,
    now,
  });
  await save();

  const markdown = renderComparison(comparisons);
  await writeText(join(root, COMPARE_MARKDOWN_FILE), markdown);
  await writeText(
    join(root, COMPARE_JSON_FILE),
    `${JSON.stringify(comparisons, undefined, 2)}\n`
  );
  log(markdown);

  return EXIT_OK;
}

async function prepare({ snapshot, ...environment }: Environment) {
  const list = await loadList(environment.root);
  if (!snapshot) {
    return { ...createClients(environment), list, save: async () => {} };
  }

  const { clients, save, wrapInspection } = await openSnapshot(
    snapshot.directory,
    snapshot.isRecording ? createClients(environment) : undefined
  );
  const { inspection } = list.config;
  return {
    ...clients,
    list: {
      ...list,
      config: {
        ...list.config,
        ...(inspection && { inspection: wrapInspection(inspection) }),
      },
    },
    save,
  };
}

function createClients({ clients, root, token }: Environment): Clients {
  if (clients) return clients;

  const http = createHttpClient({
    cacheDirectory: join(root, CACHE_DIRECTORY, "http"),
  });
  const github = createGitHubClient(http, token);

  return {
    context: { git: createGitClient(), github, http },
    http,
    lookups: createLookups(http, github, { isAnonymous: !token }),
  };
}

async function loadList(root: string) {
  const config = await loadConfig(root);
  const template =
    (await readOptional(join(root, TEMPLATE_FILE))) ?? createTemplate(config);

  return {
    config,
    curated: parseCurated(
      (await readOptional(join(root, CURATED_FILE))) ?? "",
      getSectionPaths(config)
    ),
    state: parseState((await readOptional(join(root, STATE_FILE))) ?? "[]"),
    template,
  };
}

async function writeList(
  root: string,
  { config, template }: { config: AwesomeConfig; template: string },
  state: StateEntity[]
) {
  // Rendering can fail, which must not leave a half-updated list behind.
  const readme = renderReadme(template, config, state);

  await writeText(join(root, STATE_FILE), serializeState(state));
  await writeText(getOutputPath(root, config, README_FILE), readme);
  await writeText(
    getOutputPath(root, config, CONTRIBUTING_FILE),
    renderContributing(config)
  );
}

/** The README belongs to the root of the repository, wherever the list is. */
function getOutputPath(
  root: string,
  { directory }: AwesomeConfig,
  name: string
) {
  return join(root, relative(directory, "."), name);
}

async function loadMarkdown(
  reference: string,
  root: string,
  http: HttpClient
): Promise<string> {
  if (!/^https?:\/\//.test(reference)) {
    const markdown = await readOptional(resolve(root, reference));
    return markdown ?? throwAwesomeError(`\`${reference}\` doesn't exist.`);
  }

  const github = parseGitHubUrl(reference);
  const directory = github?.path ? `${github.path}/` : "";
  const urls =
    github && !/\.mdx?$/i.test(github.path)
      ? README_NAMES.map(
          (name) =>
            `https://raw.githubusercontent.com/${github.owner}/${github.name}/HEAD/${directory}${name}`
        )
      : [reference];
  for (const url of urls) {
    const result = await http.request(url);
    if (result.kind === "ok") return result.text;
  }

  return throwAwesomeError(`${reference} has no readable README.`);
}

async function readOptional(path: string) {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

async function writeText(path: string, text: string) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text);
}

export interface Environment {
  /** Replaces the network in tests. */
  clients?: Clients;
  log: (text: string) => void;
  now: Date;
  root: string;
  /** Answers from recorded files instead of the network. */
  snapshot?: { directory: string; isRecording: boolean } | undefined;
  token?: string | undefined;
}

export interface Clients {
  context: Omit<SourceContext, "now">;
  http: HttpClient;
  lookups: Lookups;
}
