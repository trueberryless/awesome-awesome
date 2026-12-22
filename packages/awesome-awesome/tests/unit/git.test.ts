import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { gitFiles } from "../../src/adapters/git.ts";
import { createGitClient } from "../../src/libs/git.ts";
import type { SourceItem } from "../../src/libs/types.ts";
import { useGitCassette } from "./cassette.ts";
import { createContext } from "./utils.ts";

const LINK_CARD_RE = /<LinkCard\s+href="(https:[^"]+)"\s+title="([^"]+)"/g;
const PLUGINS_PATH = "docs/src/content/docs/resources/plugins.mdx";

describe("gitFiles", () => {
  test("parses files of a real repository", { timeout: 60_000 }, async () => {
    const source = gitFiles({
      parse: parseLinkCards,
      paths: [`/${PLUGINS_PATH}`],
      repository: "https://github.com/withastro/starlight",
    });

    const { items } = await source.discover(
      createContext({ git: useGitCassette("git-starlight", createGitClient()) })
    );

    expect(items.length).toBeGreaterThan(10);
    expect(items.every(({ url }) => url?.startsWith("https://"))).toBe(true);
  });

  test("is degraded when no file matches", async () => {
    const source = gitFiles({
      parse: () => [],
      paths: ["/missing.md"],
      repository: "https://example.com/repo.git",
    });
    const git = { readFiles: async () => new Map<string, string>() };

    expect(await source.discover(createContext({ git }))).toEqual({
      degraded: "no matching files",
      items: [],
    });
  });
});

describe("createGitClient", () => {
  let repository: string;

  beforeAll(() => {
    repository = mkdtempSync(join(tmpdir(), "awesome-test-"));
    mkdirSync(join(repository, "docs"));
    writeFileSync(join(repository, "docs/a.md"), "a");
    writeFileSync(join(repository, "docs/b.md"), "b");
    writeFileSync(join(repository, "README.md"), "readme");

    const git = (...args: string[]) =>
      execFileSync(
        "git",
        [
          "-c",
          "user.name=test",
          "-c",
          "user.email=test@example.com",
          "-c",
          "commit.gpgsign=false",
          ...args,
        ],
        { cwd: repository, stdio: "ignore" }
      );
    git("init", "--initial-branch=main");
    git("add", ".");
    git("commit", "--message=test");
  });

  afterAll(() => {
    rmSync(repository, { force: true, recursive: true });
  });

  test("only reads the matching files", async () => {
    const files = await createGitClient().readFiles({
      paths: ["/docs/"],
      ref: "main",
      repository: `file://${repository}`,
    });

    expect([...files]).toEqual([
      ["docs/a.md", "a"],
      ["docs/b.md", "b"],
    ]);
  });

  test("throws without details when a command fails", async () => {
    await expect(
      createGitClient().readFiles({
        paths: ["/"],
        repository: `file://${repository}-missing`,
      })
    ).rejects.toThrow("git clone failed");
  });
});

function parseLinkCards(files: Map<string, string>): SourceItem[] {
  return [...files.values()].flatMap((content) =>
    [...content.matchAll(LINK_CARD_RE)].map(([, url, title]) => ({
      title,
      url,
    }))
  );
}
