import { expect, test } from "vitest";

import { githubSearch } from "../../src/adapters/github.ts";
import { parseCurated } from "../../src/libs/curated.ts";
import { createGitHubClient } from "../../src/libs/github.ts";
import { createLookups } from "../../src/libs/lookups.ts";
import type { HttpClient } from "../../src/libs/types.ts";
import { updateState } from "../../src/libs/update.ts";
import { useHttpCassette } from "./cassette.ts";
import { createConfig, createContext, NOW, TEMPLATE } from "./utils.ts";

test("asks the registries and the servers", async () => {
  const http: HttpClient = {
    request: async (url) => ({ kind: "gone", reason: url }),
  };
  const lookups = createLookups(http, createGitHubClient(http, undefined));

  expect(await lookups.packages(["a"])).toEqual(
    new Map([["a", { kind: "gone", reason: "not on npm" }]])
  );
  expect(await lookups.crates(["a"])).toEqual(
    new Map([["a", { kind: "gone", reason: "not on crates.io" }]])
  );
  expect((await lookups.urls(["https://a.dev"])).get("https://a.dev")).toEqual({
    kind: "gone",
    reason: "https://a.dev",
  });
});

test("updates a list from a repository search", async () => {
  const http = useHttpCassette("github", { canRecord: false });
  const github = createGitHubClient(http, "token");
  const source = githubSearch({ query: "topic:starlight-plugin" });

  const { report, state } = await updateState({
    config: createConfig({ sources: [{ ...source, trusted: true }] }),
    context: createContext({ github }),
    curated: parseCurated("", []),
    lookups: createLookups(http, github),
    now: NOW,
    state: [],
    template: TEMPLATE,
  });

  expect(state.length).toBeGreaterThan(0);
  expect(report.added).toHaveLength(state.length);
  expect(state.every(({ id }) => id.startsWith("gh:"))).toBe(true);
});
