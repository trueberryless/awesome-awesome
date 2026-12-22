import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import process from "node:process";
import { promisify } from "node:util";

import { compareCodePoints } from "./sort.ts";
import type { GitClient } from "./types.ts";

const TIMEOUT = 120_000;

const run = promisify(execFile);

/** Creates a client that only downloads the requested files of the latest commit. */
export function createGitClient(): GitClient {
  return {
    async readFiles({ paths, ref, repository }) {
      const directory = await mkdtemp(join(tmpdir(), "awesome-"));

      try {
        await git([
          "clone",
          "--depth=1",
          "--filter=blob:none",
          "--no-checkout",
          "--quiet",
          ...(ref === undefined ? [] : [`--branch=${ref}`]),
          "--",
          repository,
          directory,
        ]);
        await git(["sparse-checkout", "set", "--no-cone", ...paths], directory);
        await git(["checkout", "--quiet"], directory);

        return await readDirectory(directory);
      } finally {
        await rm(directory, { force: true, recursive: true });
      }
    },
  };
}

async function git(args: string[], cwd?: string) {
  try {
    await run("git", args, {
      ...(cwd !== undefined && { cwd }),
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
      timeout: TIMEOUT,
    });
  } catch {
    throw new Error(`git ${args[0]} failed`);
  }
}

async function readDirectory(directory: string) {
  const entries = await readdir(directory, {
    recursive: true,
    withFileTypes: true,
  });
  const paths = entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(directory, join(entry.parentPath, entry.name)))
    .filter((path) => !path.startsWith(`.git${sep}`))
    .map((path) => path.replaceAll(sep, "/"))
    .sort(compareCodePoints);

  const files = await Promise.all(
    paths.map(
      async (path) =>
        [path, await readFile(join(directory, path), "utf8")] as const
    )
  );
  return new Map(files);
}
