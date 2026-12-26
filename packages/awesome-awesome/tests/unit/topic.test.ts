import { describe, expect, test } from "vitest";

import { PLATFORMS, topicSources } from "../../src/adapters/topic.ts";
import { parseConfig } from "../../src/libs/config.ts";
import { findDoubt } from "../../src/libs/topic.ts";
import type { HttpResult, Signals } from "../../src/libs/types.ts";
import { createContext } from "./utils.ts";

const TOPIC = {
  context: ["fediverse", "ActivityPub"],
  exclude: ["metal band"],
  tags: ["mastodon", "mastodon-api"],
};
const LIST = { name: "List", repository: "https://gitlab.com/me/list" };

describe("findDoubt", () => {
  test.each([
    ["Client for the Fediverse and Mastodon", {}, undefined],
    ["Client", { keywords: ["mastodon", "activitypub"] }, undefined],
    ["Client", { topics: ["mastodon", "mastodon-api"] }, undefined],
    ["Mastodon wallpapers", {}, "only mentions `mastodon`"],
    ["Mastodons of the fediverse", {}, "doesn't mention the topic"],
    ["Mastodon, a metal-band on the fediverse", {}, "mentions `metal band`"],
  ])("judges %j with %j", (description, signals, expected) => {
    expect(judge(description, signals) ?? "").toContain(expected ?? "");
    expect(judge(description, signals) === undefined).toBe(
      expected === undefined
    );
  });

  test("only removes listed projects for an excluded word", () => {
    expect(judge("Wallpapers", {}, true)).toBeUndefined();
    expect(judge("A metal band", {}, true)).toBe("mentions `metal band`");
  });

  test("keeps similar names apart", () => {
    const topic = { context: [], exclude: [], tags: ["C++"] };

    expect(judge("A C compiler", {}, false, topic)).toBeDefined();
    expect(judge("A C++ compiler", {}, false, topic)).toBeUndefined();
  });
});

describe("topicSources", () => {
  test("creates a source for every platform and tag", () => {
    const ids = topicSources({ tags: ["a", "b"] }).map(({ id }) => id);

    expect(ids).toHaveLength(PLATFORMS.length * 2);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("drops loose matches of a text search", async () => {
    const response: HttpResult = {
      headers: {},
      kind: "ok",
      status: 200,
      text: JSON.stringify({
        results: [
          { repo_name: "me/mastodon", star_count: 1 },
          { repo_name: "me/other", star_count: 1 },
        ],
      }),
    };
    const [source] = topicSources({
      platforms: ["docker"],
      tags: ["mastodon"],
    });
    const result = await source?.discover(
      createContext({ http: { request: async () => response } })
    );

    expect(result?.items.map(({ title }) => title)).toEqual(["me/mastodon"]);
  });
});

describe("a list with a topic", () => {
  test("needs no other options", () => {
    const { rules, sections, sources, thresholds, topic } = parseConfig({
      ...LIST,
      topic: { tags: "mastodon" },
    });

    expect(sources).toHaveLength(PLATFORMS.length);
    expect(sections.at(-1)?.id).toBe("more");
    expect(rules.at(-1)).toEqual({ section: "more" });
    expect(thresholds.stars).toEqual({ enter: 10, exit: 5 });
    expect(topic).toEqual({ context: [], exclude: [], tags: ["mastodon"] });
  });

  test("can use fewer platforms and its own options", () => {
    const { sources, thresholds } = parseConfig({
      ...LIST,
      thresholds: {},
      topic: { platforms: ["gitlab", "flathub"], tags: "mastodon" },
    });
    const own = parseConfig({
      ...LIST,
      sources: [],
      topic: { tags: "mastodon" },
    });

    expect(sources.map(({ id }) => id)).toEqual([
      "gitlab:mastodon",
      "flathub:mastodon",
    ]);
    expect(thresholds).toEqual({});
    expect(own.sources).toEqual([]);
  });

  test("explains an invalid topic", () => {
    expect(() =>
      parseConfig({ ...LIST, topic: { platforms: ["nope"], tags: "a" } })
    ).toThrow("topic.platforms");
    expect(() => parseConfig(LIST)).toThrow("Add `sections`, or a `topic`");
  });
});

function judge(
  description: string,
  signals: Partial<Signals>,
  isListed = false,
  topic = TOPIC
) {
  return findDoubt(topic, {
    description,
    isListed,
    signals: {
      bin: false,
      isTemplate: false,
      keywords: [],
      languages: [],
      names: [],
      peerDependencies: [],
      topics: [],
      ...signals,
    },
    title: "Project",
  });
}
