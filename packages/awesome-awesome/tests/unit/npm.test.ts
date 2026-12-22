import { describe, expect, test } from "vitest";

import { findPackage, npmSearch } from "../../src/adapters/npm.ts";
import type { HttpClient } from "../../src/libs/types.ts";
import {
  readCassette,
  useHttpCassette,
  type HttpCassette,
} from "./cassette.ts";
import { createContext, respondWith } from "./utils.ts";

describe("npmSearch", () => {
  test("reads every page of the results", async () => {
    const http = useHttpCassette("npm-search");
    const source = npmSearch({
      pageSize: 10,
      query: "keywords:starlight-theme",
    });

    const { degraded, items } = await source.discover(createContext({ http }));

    const { interactions } = readCassette<HttpCassette>("npm-search");
    const { total } = interactions[0]?.response.body as { total: number };
    expect(interactions.length).toBe(Math.ceil(total / 10));
    expect(degraded).toBeUndefined();
    expect(items).toHaveLength(total);
    expect(items.every(({ id }) => id?.startsWith("npm:"))).toBe(true);
    expect(
      items.every(({ signals }) =>
        signals?.keywords?.includes("starlight-theme")
      )
    ).toBe(true);
    expect(
      items.some(({ links }) =>
        links?.some((link) => link.startsWith("https://github.com/"))
      )
    ).toBe(true);
  });

  test("is degraded when a page is missing", async () => {
    const page = {
      objects: [
        {
          package: { date: "2026-01-01T00:00:00.000Z", links: {}, name: "a" },
        },
      ],
      total: 2,
    };
    const empty = { objects: [], total: 2 };
    const source = npmSearch({ query: "a" });

    const stopped = await source.discover(
      createContext({ http: respondWith([page, empty]) })
    );
    const failed = await source.discover(
      createContext({ http: respondWith([page]) })
    );

    expect(stopped.degraded).toBe("stopped after 1 of 2 packages");
    expect(stopped.items).toHaveLength(1);
    expect(failed.degraded).toBe("HTTP 500");
  });
});

describe("findPackage", () => {
  test("reads the latest version of real packages", async () => {
    const http = useHttpCassette("npm-packages");

    const alive = await findPackage(http, "starlight-theme-rose-pine");
    const deprecated = await findPackage(http, "left-pad");
    const missing = await findPackage(http, "@trueberryless/does-not-exist");

    expect(alive).toMatchObject({
      kind: "ok",
      value: { bin: false, status: { kind: "ok" } },
    });
    expect(alive.kind === "ok" && alive.value.peerDependencies).toContain(
      "@astrojs/starlight"
    );
    expect(deprecated).toMatchObject({
      value: { status: { kind: "gone", reason: "deprecated on npm" } },
    });
    expect(missing).toEqual({ kind: "gone", reason: "not on npm" });
  });

  test("falls back to the highest version without a `latest` tag", async () => {
    const http: HttpClient = respondWith([
      { versions: { "1.9.0": {}, "1.10.0": { bin: "cli.js" } } },
    ]);

    expect(await findPackage(http, "a")).toMatchObject({
      value: { bin: true },
    });
  });

  test("treats a package without versions as unpublished", async () => {
    expect(await findPackage(respondWith([{}]), "a")).toEqual({
      kind: "gone",
      reason: "unpublished from npm",
    });
  });
});
