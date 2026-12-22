import { describe, expect, test } from "vitest";

import {
  normalizeRepositoryUrl,
  normalizeUrl,
  parseGitHubUrl,
  toKey,
} from "../../src/libs/url.ts";

describe("normalizeUrl", () => {
  test.each([
    ["http://www.Example.com/", "example.com"],
    ["https://example.com/Docs/", "example.com/Docs"],
    ["https://example.com/docs/index.html", "example.com/docs"],
    ["https://example.com/docs#readme", "example.com/docs"],
    ["https://example.com/docs#usage", "example.com/docs#usage"],
    ["https://example.com/?utm_source=a&ref=b&page=2", "example.com?page=2"],
    ["https://example.com/?b=2&a=1", "example.com?a=1&b=2"],
  ])("normalizes %s", (input, expected) => {
    expect(normalizeUrl(input)).toBe(expected);
  });

  test("rejects anything but HTTP URLs", () => {
    for (const input of ["#docs", "/docs", "mailto:a@example.com", "docs"]) {
      expect(normalizeUrl(input)).toBeUndefined();
    }
  });
});

describe("normalizeRepositoryUrl", () => {
  test.each([
    ["git+https://github.com/o/r.git", "https://github.com/o/r"],
    ["git://github.com/o/r.git", "https://github.com/o/r"],
    ["git+ssh://git@github.com/o/r.git", "https://github.com/o/r"],
    ["git@github.com:o/r.git", "https://github.com/o/r"],
    ["github:o/r", "https://github.com/o/r"],
    ["o/r", "https://github.com/o/r"],
    [
      "https://github.com/o/r/tree/main/packages/a#readme",
      "https://github.com/o/r/tree/main/packages/a#readme",
    ],
  ])("normalizes %s", (input, expected) => {
    expect(normalizeRepositoryUrl(input)).toBe(expected);
  });

  test("ignores text that isn't a repository", () => {
    expect(normalizeRepositoryUrl("none")).toBeUndefined();
    expect(normalizeRepositoryUrl("https://")).toBeUndefined();
  });
});

describe("parseGitHubUrl", () => {
  test.each([
    ["https://github.com/o/r", ""],
    ["https://github.com/o/r.git", ""],
    ["https://github.com/o/r/tree/main", ""],
    ["https://github.com/o/r/blob/main/README.md", ""],
    ["https://github.com/o/r/tree/main/packages/a", "packages/a"],
    ["https://github.com/o/r/blob/main/packages/a/readme.md", "packages/a"],
    ["https://github.com/o/r?tab=readme-ov-file#usage", ""],
  ])("reads the path of %s", (input, path) => {
    expect(parseGitHubUrl(input)).toEqual({ name: "r", owner: "o", path });
  });

  test("ignores pages that aren't repositories", () => {
    for (const path of ["o", "topics/atproto", "orgs/o/people", "o/r/issues/1"])
      expect(parseGitHubUrl(`https://github.com/${path}`)).toBeUndefined();
  });
});

describe("toKey", () => {
  test.each([
    ["https://github.com/Owner/Repo", "url:github.com/owner/repo"],
    [
      "https://github.com/o/r/tree/main/packages/A",
      "url:github.com/o/r/tree/HEAD/packages/A",
    ],
    ["url:https://www.github.com/O/R/", "url:github.com/o/r"],
    ["url:github.com/O/R", "url:github.com/o/r"],
    ["https://github.com/o/r/discussions", "url:github.com/o/r/discussions"],
    ["https://www.npmjs.com/package/@scope/a", "npm:@scope/a"],
    ["https://npmx.dev/package/a/v/1.0.0", "npm:a"],
    ["https://crates.io/crates/a", "crates:a"],
    ["https://lib.rs/crates/a", "crates:a"],
    ["npm:@scope/a", "npm:@scope/a"],
    ["gh:1/packages/a", "gh:1/packages/a"],
  ])("turns %s into %s", (input, expected) => {
    expect(toKey(input)).toBe(expected);
  });

  test("ignores references without a target", () => {
    expect(toKey("#contents")).toBeUndefined();
    expect(toKey("npm:")).toBeUndefined();
  });
});
