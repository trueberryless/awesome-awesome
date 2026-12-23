#!/usr/bin/env node
import process from "node:process";
import { parseArgs } from "node:util";

import {
  type Environment,
  runCheck,
  runCompare,
  runImport,
  runRender,
  runUpdate,
  runWhy,
} from "./libs/commands.ts";
import { AwesomeError } from "./libs/error.ts";

const HELP = `Usage: awesome <command>

Commands:
  update                    Discover entries and write the list and its report
  import <README>           Add the entries of an existing list to the state
  render                    Write README.md and CONTRIBUTING.md
  check [--offline]         Validate the data, the rendered files and the lint rules
  why <id|url>              Explain the section and status of an entry
  compare <url|path>...     Compare the list with other awesome lists

Options:
  --cwd <path>              Root of the list repository
  --now <date>              Date to use instead of today
  --snapshot <path>         Answer from recorded files instead of the network
  --record                  Add missing answers to the snapshot
  --help                    Show this message

Exit codes: 0 success, 1 failure, 2 unsafe update
`;

async function main(): Promise<number> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      cwd: { default: ".", type: "string" },
      help: { default: false, short: "h", type: "boolean" },
      now: { type: "string" },
      record: { default: false, type: "boolean" },
      snapshot: { type: "string" },
      offline: { default: false, type: "boolean" },
    },
  });
  const [command, ...args] = positionals;
  if (values.help || !command) {
    process.stdout.write(HELP);
    return values.help ? 0 : 1;
  }

  const now = values.now === undefined ? new Date() : new Date(values.now);
  if (Number.isNaN(now.getTime())) {
    throw new AwesomeError(`\`${values.now}\` isn't a date.`);
  }

  if (values.record && values.snapshot === undefined) {
    throw new AwesomeError("`--record` needs `--snapshot`.");
  }

  const environment: Environment = {
    log: (text) => process.stdout.write(text),
    now,
    root: values.cwd,
    snapshot:
      values.snapshot === undefined
        ? undefined
        : { directory: values.snapshot, isRecording: values.record },
    token: process.env["GITHUB_TOKEN"],
  };
  const [first] = args;

  if (command === "update") return runUpdate(environment);
  if (command === "render") return runRender(environment);
  if (command === "check") {
    return runCheck(environment, { isOffline: values.offline });
  }
  if (command === "import" && first) return runImport(environment, first);
  if (command === "why" && first) return runWhy(environment, first);
  if (command === "compare" && first) return runCompare(environment, args);

  process.stderr.write(HELP);
  return 1;
}

try {
  process.exitCode = await main();
} catch (error) {
  const isExpected =
    error instanceof AwesomeError ||
    (error instanceof TypeError && "code" in error);
  process.stderr.write(
    `[awesome-awesome] ${isExpected ? error.message : error instanceof Error ? error.stack : error}\n`
  );
  process.exitCode = 1;
}
