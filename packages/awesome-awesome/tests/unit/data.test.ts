import { describe, expect, test } from "vitest";

import { loadConfig } from "../../src/libs/config.ts";
import { parseCurated } from "../../src/libs/curated.ts";
import { parseRun } from "../../src/libs/run.ts";
import { parseState } from "../../src/libs/state.ts";
import { createConfig, createSource } from "./utils.ts";

describe("parseConfig", () => {
  test.each([
    [{ rules: [{ section: "nope" }] }, "unknown section `nope`"],
    [
      { rules: [{ section: "tools", source: "nope" }] },
      "unknown source `nope`",
    ],
    [
      { sources: [createSource([]), createSource([])] },
      "`fake` is already taken",
    ],
    [
      { sources: [createSource([], { id: "curated" })] },
      "`curated` is already taken",
    ],
    [
      {
        sources: [
          createSource([], { thresholds: { stars: { enter: 1, exit: 2 } } }),
        ],
      },
      "thresholds of the source `fake`",
    ],
    [{ thresholds: { stars: { enter: 1, exit: 2 } } }, "can't be stricter"],
    [
      { thresholds: { pushedDays: { enter: 2, exit: 1 } } },
      "can't be stricter",
    ],
    [{ markers: { nope: "⭐" } }, "`nope` belongs to no flag"],
    [{ directory: "../list" }, "Expected a relative path"],
    [{ markers: { cli: "cli" } }, "Expected an emoji"],
    [
      {
        rules: [],
        sections: [
          { id: "a", title: "A" },
          { id: "a", title: "B" },
        ],
      },
      "`a` is defined twice",
    ],
  ])("explains what is wrong with %j", (config, message) => {
    expect(() => createConfig(config)).toThrow(message);
  });

  test("explains a missing file", async () => {
    await expect(loadConfig("/nowhere")).rejects.toThrow(
      "`awesome.config.ts` is missing."
    );
  });
});

describe("parseCurated", () => {
  test("accepts an empty file and empty keys", () => {
    const empty = { includes: [], overrides: {}, pinned: [], rejects: [] };

    expect(parseCurated("", [])).toEqual(empty);
    expect(
      parseCurated("pinned:\nincludes:\noverrides:\nrejects:", [])
    ).toEqual(empty);
  });

  test.each([
    ["a: [", "isn't valid YAML"],
    ["rejects: [{ id: npm:a }]", "is invalid"],
    ["pinned: [nothing]", "Expected an id or a URL"],
    ["overrides: { npm:a: { section: x } }", "unknown section `x`"],
  ])("explains what is wrong with %j", (yaml, message) => {
    expect(() => parseCurated(yaml, ["tools"])).toThrow(message);
  });
});

test("parseState explains what is wrong", () => {
  expect(() => parseState("{")).toThrow("isn't valid JSON");
  expect(() => parseState('[{ "id": "a" }]')).toThrow("is invalid");
});

test("parseRun ignores a broken cache", () => {
  expect(parseRun(undefined)).toBeUndefined();
  expect(parseRun("{}")).toBeUndefined();
});
