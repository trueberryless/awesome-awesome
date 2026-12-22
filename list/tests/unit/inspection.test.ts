import type { HttpClient, Repository } from "awesome-awesome";
import { describe, expect, test } from "vitest";

import {
  getLintFlag,
  inspection,
  measureList,
} from "../../src/inspection.ts";

const REPOSITORY: Repository = {
  id: 1,
  isTemplate: false,
  name: "awesome-a",
  nodeId: "R_1",
  owner: "o",
  pushedAt: "2026-01-01T00:00:00Z",
  stars: 1000,
  status: { kind: "ok" },
  topics: [],
};

describe("measureList", () => {
  test("counts linked items and the sections that have some", () => {
    const markdown = [
      "# Awesome",
      "- [Contents](#one)",
      "## One",
      "- [A](https://a.dev)",
      "  - [B](https://b.dev)",
      "- No link",
      "## Empty",
      "Text with a [link](https://c.dev).",
      "## Two",
      "- Group",
      "  - [D](https://d.dev)",
    ].join("\n");

    expect(measureList(markdown)).toEqual({ items: 3, sections: 2 });
  });
});

test.each([
  [0, "lint-clean"],
  [1, "lint-few"],
  [9, "lint-few"],
  [10, "lint-many"],
])("puts %i errors into a bucket", (errors, flag) => {
  expect(getLintFlag(errors)).toBe(flag);
});

describe("inspection", () => {
  test.each([
    [20, 3, undefined],
    [19, 3, "not a list, 19 links in 3 sections"],
    [20, 2, "not a list, 20 links in 2 sections"],
  ])("judges %i items in %i sections", async (items, sections, exclusion) => {
    const result = await inspect({
      "README.md": createReadme(items, sections),
    });

    expect(result).toEqual({
      ...(exclusion && { exclusion }),
      flags: ["lint-few"],
      kind: "ok",
    });
  });

  test("tries other spellings of the README", async () => {
    const result = await inspect({ "readme.md": createReadme(20, 3) });

    expect(result).not.toHaveProperty("exclusion");
  });

  test("excludes projects without a README or repository", async () => {
    expect(await inspect({})).toMatchObject({
      exclusion: "no Markdown README",
    });
    expect(
      await inspection.inspect(
        { id: "url:a.dev", url: "https://a.dev" },
        { http: createHttp({}) }
      )
    ).toMatchObject({ exclusion: "not a repository" });
  });

  test("passes on that a host didn't answer", async () => {
    const unknown = { kind: "unknown", reason: "HTTP 502" } as const;

    expect(
      await inspection.inspect(
        { id: "gh:1", repository: REPOSITORY, url: "https://a.dev" },
        { http: { request: async () => unknown } }
      )
    ).toEqual(unknown);
  });
});

function inspect(files: Record<string, string>) {
  return inspection.inspect(
    { id: "gh:1", repository: REPOSITORY, url: "https://a.dev" },
    { http: createHttp(files) }
  );
}

function createHttp(files: Record<string, string>): HttpClient {
  return {
    async request(url) {
      const text = files[url.split("/").at(-1) ?? ""];
      return text === undefined
        ? { kind: "gone", reason: "HTTP 404" }
        : { headers: {}, kind: "ok", status: 200, text };
    },
  };
}

function createReadme(items: number, sections: number) {
  const links = Array.from(
    { length: items },
    (_, index) => `- [Link ${index}](https://site${index}.dev)`
  );
  return Array.from({ length: sections }, (_, section) =>
    [
      `## Section ${section}`,
      ...links.filter((_, index) => index % sections === section),
    ].join("\n")
  ).join("\n\n");
}
