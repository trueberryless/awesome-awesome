import { describe, expect, test } from "vitest";

import { cratesSearch, findCrate } from "../../src/adapters/crates.ts";
import {
  readCassette,
  useHttpCassette,
  type HttpCassette,
} from "./cassette.ts";
import { createContext, respondWith } from "./utils.ts";

describe("cratesSearch", () => {
  test("reads every page of the results", { timeout: 30_000 }, async () => {
    const http = useHttpCassette("crates-search");

    const { degraded, items } = await cratesSearch({
      keyword: "atproto",
    }).discover(createContext({ http }));

    const { interactions } = readCassette<HttpCassette>("crates-search");
    const { meta } = interactions[0]!.response.body as {
      meta: { total: number };
    };
    expect(interactions.length).toBeGreaterThan(1);
    expect(degraded).toBeUndefined();
    expect(items).toHaveLength(meta.total);
    expect(items[0]?.signals?.languages).toEqual(["Rust"]);
  });

  test("is degraded when a page fails", async () => {
    const page = { crates: [], meta: { next_page: "?page=2", total: 1 } };

    const { degraded } = await cratesSearch({ keyword: "a" }).discover(
      createContext({ http: respondWith([page]) })
    );

    expect(degraded).toBe("HTTP 500");
  });
});

describe("findCrate", () => {
  test("reads real crates", { timeout: 30_000 }, async () => {
    const http = useHttpCassette("crates-crate");

    expect(await findCrate(http, "adenosine")).toMatchObject({
      kind: "ok",
      value: { status: { kind: "ok" } },
    });
    expect(await findCrate(http, "awesome-awesome-missing")).toEqual({
      kind: "gone",
      reason: "not on crates.io",
    });
  });

  test("treats a yanked crate as gone", async () => {
    const crate = { name: "a", updated_at: "2026-01-01", yanked: true };

    expect(await findCrate(respondWith([{ crate }]), "a")).toMatchObject({
      value: { status: { kind: "gone", reason: "yanked from crates.io" } },
    });
    expect((await findCrate(respondWith([]), "a")).kind).toBe("unknown");
  });
});
