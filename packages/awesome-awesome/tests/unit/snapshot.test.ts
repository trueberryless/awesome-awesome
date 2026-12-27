import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import type { Clients } from "../../src/libs/commands.ts";
import { openSnapshot } from "../../src/libs/snapshot.ts";
import type { InspectedProject } from "../../src/libs/types.ts";
import {
  createContext,
  createFakeLookups,
  createPackage,
  createRepository,
  NOW,
} from "./utils.ts";

const PROJECT: InspectedProject = { id: "gh:1", url: "https://a.dev" };
const FOUND = {
  id: 1,
  name: "a",
  nodeId: "R_1",
  url: "https://github.com/o/a",
};
const REPOSITORY = "https://github.com/o/list";

let directory: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "snapshot-"));
});

afterEach(() => {
  rmSync(directory, { force: true, recursive: true });
});

describe("openSnapshot", () => {
  test("replays everything it recorded", async () => {
    const recording = await openSnapshot(directory, createClients());
    const recorded = await askEverything(recording);
    await recording.save();

    const replay = await openSnapshot(directory, undefined);

    expect(await askEverything(replay)).toEqual(recorded);
    expect(recorded.search).toEqual({
      repositories: [FOUND],
    });
  });

  test("remembers whether it was recorded without a token", async () => {
    const clients = createClients();
    const recording = await openSnapshot(directory, {
      ...clients,
      lookups: { ...clients.lookups, isAnonymous: true },
    });
    await recording.save();

    const replay = await openSnapshot(directory, undefined);

    expect(replay.clients.lookups.isAnonymous).toBe(true);
  });

  test("finds a recorded repository by name, id and node id", async () => {
    const recording = await openSnapshot(directory, createClients());
    await recording.clients.lookups.repositories([{ name: "a", owner: "o" }]);
    await recording.save();

    const { clients } = await openSnapshot(directory, undefined);
    const repositories = await clients.lookups.repositories([
      { id: 1 },
      { nodeId: "R_1" },
      { name: "A", owner: "O" },
    ]);

    expect([...repositories.values()].map(({ kind }) => kind)).toEqual([
      "ok",
      "ok",
      "ok",
    ]);
  });

  test("doesn't know what was never recorded", async () => {
    const { clients, wrapInspection } = await openSnapshot(
      directory,
      undefined
    );
    const unknown = { kind: "unknown", reason: "not in the snapshot" };

    expect(await clients.http.request("https://a.dev")).toEqual(unknown);
    expect(await clients.lookups.urls(["https://a.dev"])).toEqual(
      new Map([["https://a.dev", unknown]])
    );
    expect(
      await wrapInspection(createInspection()).inspect(PROJECT, clients)
    ).toEqual(unknown);
    expect(
      await clients.context.github.searchRepositories("topic:a", NOW)
    ).toEqual({ degraded: "not in the snapshot", repositories: [] });
    await expect(
      clients.context.git.readFiles({
        paths: ["/a.md"],
        repository: REPOSITORY,
      })
    ).rejects.toThrow("not in the snapshot");
  });

  test("doesn't record inconclusive answers", async () => {
    const unknown = { kind: "unknown", reason: "HTTP 502" } as const;
    const lookups = createFakeLookups({
      isGitHubDown: true,
      urls: { "https://a.dev": unknown },
    });
    const snapshot = await openSnapshot(directory, {
      ...createClients(),
      lookups,
    });

    expect(await snapshot.clients.lookups.urls(["https://a.dev"])).toEqual(
      new Map([["https://a.dev", unknown]])
    );
    await snapshot.clients.lookups.repositories([{ name: "a", owner: "o" }]);
    await snapshot.save();

    expect(readFileSync(join(directory, "urls.json"), "utf8")).toBe("{}\n");
    expect(readFileSync(join(directory, "repository-names.json"), "utf8")).toBe(
      "{}\n"
    );
  });

  test("reports a broken file", async () => {
    writeFileSync(join(directory, "urls.json"), "{");

    await expect(openSnapshot(directory, undefined)).rejects.toThrow(
      "`urls.json` of the snapshot is broken"
    );
  });
});

async function askEverything({
  clients: { context, http, lookups },
  wrapInspection,
}: Awaited<ReturnType<typeof openSnapshot>>) {
  return {
    crates: await lookups.crates(["a", "gone"]),
    files: await context.git.readFiles({
      paths: ["/a.md"],
      repository: REPOSITORY,
    }),
    inspection: await wrapInspection(createInspection()).inspect(PROJECT, {
      http,
    }),
    packages: await lookups.packages(["a"]),
    pages: await lookups.pages(["https://a.dev"]),
    paths: await lookups.paths([{ nodeId: "R_1", path: "docs" }]),
    repositories: await lookups.repositories([
      { name: "a", owner: "o" },
      { name: "gone", owner: "o" },
    ]),
    response: await http.request("https://a.dev/data"),
    search: await context.github.searchRepositories("topic:a", NOW),
    urls: await lookups.urls(["https://a.dev"]),
  };
}

function createInspection() {
  return {
    flags: ["good"],
    inspect: async () => ({ flags: ["good"], kind: "ok" as const }),
  };
}

function createClients(): Clients {
  const lookups = createFakeLookups({
    crates: { a: createPackage() },
    packages: { a: createPackage() },
    pages: { "https://a.dev": { kind: "ok", value: { title: "A" } } },
    repositories: [createRepository(1, "o/a")],
  });
  const http: Clients["http"] = {
    request: async () => ({ headers: {}, kind: "ok", status: 200, text: "{}" }),
  };

  return {
    context: createContext({
      git: { readFiles: async () => new Map([["a.md", "# A"]]) },
      github: {
        findPaths: lookups.paths,
        findRepositories: lookups.repositories,
        searchRepositories: async () => ({
          repositories: [FOUND],
        }),
      },
      http,
    }),
    http,
    lookups,
  };
}
