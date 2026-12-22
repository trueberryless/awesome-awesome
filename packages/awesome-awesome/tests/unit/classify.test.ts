import { describe, expect, test } from "vitest";

import { classify, type Facts } from "../../src/libs/classify.ts";
import type { Signals } from "../../src/libs/types.ts";
import { createConfig, createSource } from "./utils.ts";

const config = createConfig({
  rules: [
    { section: "a", source: "docs", sourceSection: ["Themes", "Skins"] },
    { section: "b", keywords: ["theme", "skin"], language: "css" },
    { section: "c", topics: "theme" },
    { section: "d", name: /^@scope\//g },
    { section: "e", peerDependencies: "astro", bin: false },
    { section: "f", isTemplate: true },
    { section: "g", bin: true },
  ],
  sections: ["a", "b", "c", "d", "e", "f", "g"].map((id) => ({
    id,
    title: id,
  })),
  sources: [createSource([], { id: "docs" }), createSource([], { id: "npm" })],
});

describe("classify", () => {
  test.each<[string, Partial<Signals> & Partial<Facts>, string | undefined]>([
    ["source section", { sources: [{ id: "docs", section: "Skins" }] }, "a"],
    [
      "section of another source",
      { sources: [{ id: "docs" }, { id: "npm", section: "Skins" }] },
      undefined,
    ],
    ["keyword and language", { keywords: ["Skin"], languages: ["CSS"] }, "b"],
    ["keyword without language", { keywords: ["skin"] }, undefined],
    ["topic", { topics: ["theme"] }, "c"],
    ["first match wins", { topics: ["theme"], bin: true }, "c"],
    ["title", { title: "@scope/a" }, "d"],
    ["package name", { names: ["other", "@scope/a"] }, "d"],
    ["peer dependency", { peerDependencies: ["astro"] }, "e"],
    ["excluded executable", { peerDependencies: ["astro"], bin: true }, "g"],
    ["template", { isTemplate: true }, "f"],
    ["nothing", {}, undefined],
  ])(
    "matches by %s",
    (_, { sources = [], title = "a", ...signals }, section) => {
      const facts: Facts = {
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
        sources,
        title,
      };

      // Twice, because a global regex must not remember its position.
      expect(classify(config, facts)?.section).toBe(section);
      expect(classify(config, facts)?.section).toBe(section);
    }
  );
});
