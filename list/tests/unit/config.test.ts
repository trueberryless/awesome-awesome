import { classify, parseConfig } from "awesome-awesome";
import { describe, expect, test } from "vitest";

import config from "../../awesome.config.ts";
import { TOPICS } from "../../src/sections.ts";

const SIGNALS = {
  bin: false,
  isTemplate: false,
  keywords: [],
  languages: [],
  names: [],
  peerDependencies: [],
  topics: [],
};
const parsed = parseConfig(config);

describe("sections", () => {
  test.each([
    ["sindresorhus/awesome", "Books", ["security"], "books"],
    ["topic:awesome", undefined, ["awesome", "security"], "security"],
    ["topic:awesome", undefined, ["awesome", "python"], "programming-languages"],
    ["topic:awesome", undefined, ["awesome"], "more"],
  ])("sorts %s %s %j", (id, section, topics, expected) => {
    const match = classify(parsed, {
      signals: { ...SIGNALS, topics },
      sources: [{ id, section }],
      title: "Awesome",
    });

    expect(match?.section).toBe(expected);
  });

  test("have no topic twice", () => {
    const topics = TOPICS.flatMap(([, topics]) => topics);

    expect(new Set(topics).size).toBe(topics.length);
  });
});
