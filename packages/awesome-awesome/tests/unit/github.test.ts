import process from "node:process";
import { describe, expect, test } from "vitest";

import { githubSearch } from "../../src/adapters/github.ts";
import { createGitHubClient } from "../../src/libs/github.ts";
import type { HttpClient, HttpResult } from "../../src/libs/types.ts";
import { useHttpCassette } from "./cassette.ts";
import { createContext, NOW } from "./utils.ts";

// The cassette is built from the documented response shapes until it is recorded with a token.
const token = process.env["GITHUB_TOKEN"];

describe("with a cassette", () => {
  test(
    "searches, resolves and checks repositories",
    { timeout: 60_000 },
    async () => {
      const http = useHttpCassette("github", { canRecord: Boolean(token) });
      const github = createGitHubClient(http, token ?? "token");

      const { degraded, items } = await githubSearch({
        query: "topic:starlight-plugin",
      }).discover(createContext({ github }));

      expect(degraded).toBeUndefined();
      expect(items.length).toBeGreaterThan(0);
      expect(items.map(({ id }) => id)).toEqual(
        items
          .map(({ id }) => Number(id?.slice(3)))
          .sort((a, b) => a - b)
          .map((id) => `gh:${id}`)
      );

      const nodeIds = items.flatMap(({ nodeId }) => nodeId ?? []);
      const byNodeId = await github.findRepositories(
        nodeIds.map((nodeId) => ({ nodeId }))
      );
      expect([...byNodeId.keys()]).toEqual(nodeIds);
      expect([...byNodeId.values()].every(({ kind }) => kind === "ok")).toBe(
        true
      );

      const id = Number(items[0]?.id?.slice(3));
      const others = await github.findRepositories([
        { id },
        { name: "starlight", owner: "withastro" },
        { name: "does-not-exist", owner: "trueberryless" },
      ]);
      expect(others.get(String(id))).toMatchObject({
        kind: "ok",
        value: { id },
      });
      expect(others.get("trueberryless/does-not-exist")).toEqual({
        kind: "gone",
        reason: "repository not found",
      });

      const starlight = others.get("withastro/starlight");
      if (starlight?.kind !== "ok") throw new Error("Expected a repository.");
      expect(starlight.value).toMatchObject({
        name: "starlight",
        owner: "withastro",
        status: { kind: "ok" },
      });

      const { nodeId } = starlight.value;
      const paths = await github.findPaths([
        { nodeId, path: "packages/starlight" },
        { nodeId, path: "does/not/exist" },
      ]);
      expect([...paths.values()]).toEqual([
        { kind: "ok" },
        { kind: "gone", reason: "path not found" },
      ]);
    }
  );
});

describe("searchRepositories", () => {
  test("splits searches with more than 1000 results by creation date", async () => {
    const http = createSearchApi((from, to) => {
      const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
      return Math.min(2_500, Math.ceil(days / 2));
    });

    const { degraded, repositories } = await createGitHubClient(
      http,
      "token"
    ).searchRepositories("topic:a", NOW);

    expect(degraded).toBeUndefined();
    expect(repositories.length).toBeGreaterThan(1_000);
    expect(new Set(repositories.map(({ id }) => id)).size).toBe(
      repositories.length
    );
  });

  test("is degraded when a single day has too many results", async () => {
    const { degraded } = await createGitHubClient(
      createSearchApi((from) => (from === "2008-01-01" ? 1_001 : 0)),
      "token"
    ).searchRepositories("topic:a", NOW);

    expect(degraded).toBe("more than 1000 repositories created on 2008-01-01");
  });

  test("is degraded for incomplete and failed results", async () => {
    const incomplete = createSearchApi(() => 150, { isIncomplete: true });
    const failing: HttpClient = {
      request: async (url, options) =>
        url.includes("page=2&")
          ? { kind: "unknown", reason: "HTTP 502" }
          : createSearchApi(() => 150).request(url, options),
    };

    const results = await Promise.all(
      [incomplete, failing].map((http) =>
        createGitHubClient(http, "token").searchRepositories("a", NOW)
      )
    );

    expect(results.map(({ degraded }) => degraded)).toEqual([
      "GitHub returned incomplete results",
      "HTTP 502",
    ]);
  });
});

describe("findRepositories", () => {
  test("sends at most 100 node ids per query", async () => {
    const sizes: number[] = [];
    const http: HttpClient = {
      async request(_url, { body = "" } = {}) {
        const { ids } = JSON.parse(body).variables;
        sizes.push(ids.length);
        return toResult({ data: { nodes: ids.map(() => null) } });
      },
    };

    await createGitHubClient(http, "token").findRepositories(
      Array.from({ length: 250 }, (_, index) => ({ nodeId: `R_${index}` }))
    );

    expect(sizes.sort()).toEqual([100, 100, 50]);
  });

  test("only treats `NOT_FOUND` as gone", async () => {
    const http: HttpClient = {
      request: async () =>
        toResult({
          data: { nodes: [null, null, { id: "R_3" }] },
          errors: [
            { path: ["nodes", 0], type: "NOT_FOUND" },
            { path: ["nodes", 1], type: "FORBIDDEN" },
          ],
        }),
    };

    const found = await createGitHubClient(http, "token").findRepositories([
      { nodeId: "R_1" },
      { nodeId: "R_2" },
      { nodeId: "R_3" },
    ]);

    expect([...found.values()]).toEqual([
      { kind: "gone", reason: "repository not found" },
      { kind: "unknown", reason: "no answer from GitHub" },
      { kind: "unknown", reason: "unexpected response" },
    ]);
  });

  test.each([
    ["isArchived", "archived"],
    ["isDisabled", "disabled"],
    ["isPrivate", "private"],
  ])("treats a repository with `%s` as gone", async (field, reason) => {
    const repository = {
      databaseId: 1,
      description: null,
      homepageUrl: "",
      id: "R_1",
      isArchived: false,
      isDisabled: false,
      isPrivate: false,
      isTemplate: false,
      name: "a",
      owner: { login: "o" },
      primaryLanguage: null,
      pushedAt: null,
      repositoryTopics: { nodes: [] },
      stargazerCount: 0,
      [field]: true,
    };
    const http: HttpClient = {
      request: async () => toResult({ data: { nodes: [repository] } }),
    };

    const found = await createGitHubClient(http, "token").findRepositories([
      { nodeId: "R_1" },
    ]);

    expect(found.get("R_1")).toMatchObject({
      value: { status: { kind: "gone", reason } },
    });
  });

  test("reports a missing repository id as gone", async () => {
    const http: HttpClient = {
      request: async () => ({ kind: "gone", reason: "HTTP 404" }),
    };

    const found = await createGitHubClient(http, "token").findRepositories([
      { id: 1 },
    ]);

    expect(found.get("1")).toEqual({ kind: "gone", reason: "HTTP 404" });
  });

  test("answers `unknown` without a token", async () => {
    const github = createGitHubClient(createContext().http, undefined);

    const repositories = await github.findRepositories([{ id: 1 }]);
    const paths = await github.findPaths([{ nodeId: "R_1", path: "a" }]);
    const search = await github.searchRepositories("a", NOW);

    const reason = "`GITHUB_TOKEN` isn't set";
    expect(repositories.get("1")).toEqual({ kind: "unknown", reason });
    expect(paths.get("R_1/a")).toEqual({ kind: "unknown", reason });
    expect(search).toEqual({ degraded: reason, repositories: [] });
  });
});

/** Mimics the search API with a number of results per range of creation dates. */
function createSearchApi(
  count: (from: string, to: string) => number,
  { isIncomplete = false } = {}
): HttpClient {
  return {
    async request(url) {
      const { searchParams } = new URL(url);
      const [, from = "2008-01-01", to = "2026-06-01"] =
        /created:(\S+)\.\.(\S+)/.exec(searchParams.get("q") ?? "") ?? [];
      const page = Number(searchParams.get("page"));
      const total = count(from, to);
      const length = Math.max(0, Math.min(100, total - (page - 1) * 100));

      return toResult({
        incomplete_results: isIncomplete,
        items: Array.from({ length }, (_, index) => {
          const id =
            Date.parse(from) / 1_000 + (page - 1) * 100 + index + 1_000_000_000;
          return {
            html_url: `https://github.com/o/r${id}`,
            id,
            name: `r${id}`,
            node_id: `R_${id}`,
          };
        }),
        total_count: total,
      });
    },
  };
}

function toResult(body: unknown): HttpResult {
  return { headers: {}, kind: "ok", status: 200, text: JSON.stringify(body) };
}
