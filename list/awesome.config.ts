import { defineConfig } from "awesome-awesome";

import { inspection } from "./src/inspection.ts";
import { MORE, SECTION_TITLES, toSectionId, TOPICS } from "./src/sections.ts";
import { topicSearch } from "./src/sources/topic-search.ts";

export default defineConfig({
  directory: "list",
  inspection,
  name: "Awesome Awesome",
  repository: "https://github.com/trueberryless/awesome-awesome",
  rules: [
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
  sources: [topicSearch("awesome-list"), topicSearch("awesome")],
  // Chosen to keep the list below about 1500 entries.
  thresholds: {
    pushedDays: { enter: 730, exit: 1095 },
    stars: { enter: 1000, exit: 700 },
  },
});
