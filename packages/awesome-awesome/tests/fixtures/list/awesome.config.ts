import { cratesSearch, defineConfig, npmSearch } from "../../../src/index.ts";

export default defineConfig({
  name: "Awesome Fixtures",
  repository: "https://github.com/me/awesome-fixtures",
  sources: [
    {
      id: "docs",
      flags: ["official"],
      thresholds: false,
      trusted: true,
      discover: async () => ({
        items: [
          {
            description: "Official *guide* for everything",
            section: "Guides",
            title: "The Guide",
            url: "https://guide.example.com/index.html",
          },
          {
            links: ["https://github.com/octocat/fixture-blog"],
            section: "Plugins",
            title: "Fixture Blog",
            url: "https://blog.example.com/?utm_source=docs",
          },
        ],
      }),
    },
    npmSearch({ query: "keywords:fixture" }),
    cratesSearch({ keyword: "fixture" }),
  ],
  sections: [
    { id: "guides", intro: "Start here.", title: "Guides" },
    {
      id: "plugins",
      subsections: [{ id: "cli", title: "Command Line" }],
      title: "Plugins & Tools",
    },
    { id: "videos", title: "Videos" },
  ],
  rules: [
    { section: "guides", source: "docs", sourceSection: "Guides" },
    { section: "plugins/cli", bin: true },
    { section: "plugins", keywords: "fixture", name: /^(?!untitled)/ },
  ],
  thresholds: {
    pushedDays: { enter: 365, exit: 540 },
    stars: { enter: 30, exit: 20 },
  },
  sortPrefixes: ["@scope/", "fixture-"],
  markers: { official: "🏛️", pinned: "⭐" },
});
