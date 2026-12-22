import { describe, expect, test } from "vitest";

import { compareCodePoints, getSortKey } from "../../src/libs/sort.ts";

describe("compareCodePoints", () => {
  test("orders by code point instead of UTF-16 unit or locale", () => {
    const values = ["😀", "\uFF5E", "b", "B", "ab", "a", "ä"];

    expect(values.sort(compareCodePoints)).toEqual([
      "B",
      "a",
      "ab",
      "b",
      "ä",
      "\uFF5E",
      "😀",
    ]);
  });
});

describe("getSortKey", () => {
  test.each([
    ["@astrojs/starlight-blog", "blog"],
    ["Starlight-Blog", "blog"],
    ["starlight-", "starlight-"],
    ["Élan", "elan"],
    ["ﬁle", "file"],
  ])("creates the key of %s", (title, expected) => {
    expect(getSortKey(title, ["starlight-", "@scope/"])).toBe(expected);
  });
});
