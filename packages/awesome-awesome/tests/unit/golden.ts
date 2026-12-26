import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { Environment } from "../../src/libs/commands.ts";
import type { HttpClient } from "../../src/libs/types.ts";
import {
  NOW,
  createContext,
  createFakeLookups,
  createPackage,
  createRepository,
} from "./utils.ts";

export const CONFIG_URL = new URL(
  "../fixtures/list/awesome.config.ts",
  import.meta.url
).href;
const PACKAGES = [
  ["fixture-blog", "octocat/fixture-blog", "fixture-blog is a blog plugin"],
  ["@octo/fixture-zoom", "octo-org/zoom", ":mag: zoom <b>images</b>"],
  [
    "fixture-cli",
    "octo-org/fixture-cli",
    "Command line “tool” [docs](https://example.com)",
  ],
  ["fixture-spam", "octo-org/spam", "Buy now"],
  ["untitled", "octo-org/untitled", "No rule matches"],
  ["fixture-small", "octo-org/small", "Too few stars"],
  ["éclair", "octo-org/eclair", "snake_case and *stars* in one description"],
] as const;

/** Creates a list repository in a temporary directory, backed by a fixed world. */
export function createList({ now = NOW } = {}): TestList {
  const root = mkdtempSync(join(tmpdir(), "awesome-list-"));
  cpSync(new URL("../fixtures/list", import.meta.url), root, {
    recursive: true,
  });
  // The config imports the source relative to its original location.
  writeFileSync(
    join(root, "awesome.config.ts"),
    `export { default } from ${JSON.stringify(CONFIG_URL)};\n`
  );

  const output: string[] = [];
  const http = createHttp();
  const lookups = createFakeLookups({
    crates: { "fixture-rs": createPackage() },
    packages: Object.fromEntries(
      PACKAGES.map(([name]) => [
        name,
        createPackage({ bin: name === "fixture-cli" }),
      ])
    ),
    repositories: [
      ...PACKAGES.map(([, repository], index) =>
        createRepository(index + 1, repository, {
          stars: repository.endsWith("small") ? 5 : 100,
        })
      ),
      createRepository(100, "octo-org/fixture-rs"),
    ],
  });

  return {
    environment: {
      clients: { context: createContext({ http }), http, lookups },
      log: (text) => output.push(text),
      now,
      root,
    },
    output,
    remove: () => rmSync(root, { force: true, recursive: true }),
    root,
  };
}

function createHttp(): HttpClient {
  const search = {
    objects: PACKAGES.map(([name, repository, description]) => ({
      downloads: { monthly: 10 },
      package: {
        date: "2026-05-01T00:00:00.000Z",
        description,
        keywords: ["fixture"],
        links: { repository: `git+https://github.com/${repository}.git` },
        name,
      },
    })),
    total: PACKAGES.length,
  };
  const crates = {
    crates: [
      {
        name: "fixture-rs",
        repository: "https://github.com/octo-org/fixture-rs",
        updated_at: "2026-05-01T00:00:00Z",
      },
    ],
    meta: { next_page: null, total: 1 },
  };

  return {
    async request(url) {
      const body = url.includes("crates.io")
        ? crates
        : url.includes("registry.npmjs.org")
          ? search
          : undefined;
      return body
        ? { headers: {}, kind: "ok", status: 200, text: JSON.stringify(body) }
        : { kind: "gone", reason: "HTTP 404" };
    },
  };
}

interface TestList {
  environment: Environment;
  output: string[];
  remove: () => void;
  root: string;
}
