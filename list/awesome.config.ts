import { defineConfig } from "awesome-awesome";

import { inspection } from "./src/inspection.ts";
import { MORE, SECTION_TITLES, toSectionId, TOPICS } from "./src/sections.ts";
import { awesomeList } from "./src/sources/awesome-list.ts";
import { topicSearch } from "./src/sources/topic-search.ts";

const SINDRESORHUS = "sindresorhus/awesome";

export default defineConfig({
  directory: "list",
  inspection,
  markers: {
    "lint-clean": "✅",
    "lint-few": "🧹",
    "lint-many": "🧹🧹",
    sindresorhus: "📘",
  },
  name: "Awesome Awesome",
  repository: "https://github.com/trueberryless/awesome-awesome",
  rules: [
    ...SECTION_TITLES.map((title) => ({
      section: toSectionId(title),
      source: SINDRESORHUS,
      sourceSection: title,
    })),
    ...TOPICS.map(([title, topics]) => ({
      section: toSectionId(title),
      topics,
    })),
    { section: toSectionId(MORE) },
  ],
  sections: [...SECTION_TITLES, MORE].map((title) => ({
    id: toSectionId(title),
    title,
  })),
  sortPrefixes: ["awesome-", "awesome "],
  sources: [
    awesomeList({
      flags: ["sindresorhus"],
      path: "/readme.md",
      priority: 1,
      repository: SINDRESORHUS,
      thresholds: false,
      trusted: true,
    }),
    awesomeList({ path: "/README.md", repository: "emijrp/awesome-awesome" }),
    awesomeList({
      path: "/README.md",
      repository: "bayandin/awesome-awesomeness",
    }),
    topicSearch("awesome-list"),
    topicSearch("awesome"),
  ],
  // Keeps the list below about 1500 entries, of which sindresorhus/awesome provides about 700.
  thresholds: {
    pushedDays: { enter: 730, exit: 1095 },
    stars: { enter: 1000, exit: 700 },
  },
});
