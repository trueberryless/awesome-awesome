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
    [["awesome", "security"], "security"],
    [["awesome", "python"], "programming-languages"],
    [["awesome"], "more"],
  ])("sorts %j into %s", (topics, expected) => {
    const match = classify(parsed, {
      signals: { ...SIGNALS, topics },
      sources: [{ id: "topic:awesome" }],
      title: "Awesome",
    });

    expect(match?.section).toBe(expected);
  });

  test("have no topic twice", () => {
    const topics = TOPICS.flatMap(([, topics]) => topics);

    expect(new Set(topics).size).toBe(topics.length);
  });
});
