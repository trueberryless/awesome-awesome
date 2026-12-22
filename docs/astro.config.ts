import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

// Set by Netlify while building.
const site =
  process.env["CONTEXT"] === "production"
    ? process.env["URL"]
    : process.env["DEPLOY_PRIME_URL"];

export default defineConfig({
  ...(site && { site }),
  integrations: [
    starlight({
      title: "Awesome Awesome",
      credits: true,
      editLink: {
        baseUrl:
          "https://github.com/trueberryless/awesome-awesome/edit/main/docs/",
      },
      sidebar: [
        { label: "Start Here", items: [{ slug: "getting-started" }] },
        {
          label: "Reference",
          items: [
            { slug: "topics" },
            { slug: "contract" },
            { slug: "data-files" },
            { slug: "rules" },
            { slug: "lifecycle" },
            { slug: "adapters" },
          ],
        },
        { label: "Benchmark", items: [{ slug: "benchmark" }] },
        {
          label: "Recipes",
          items: [{ slug: "recipes/other-ci" }, { slug: "recipes/ai-review" }],
        },
      ],
      social: [
        {
          icon: "blueSky",
          label: "BlueSky",
          href: "https://bsky.app/profile/felixs.dev",
        },
        {
          icon: "github",
          label: "GitHub",
          href: "https://github.com/trueberryless/awesome-awesome",
        },
      ],
    }),
  ],
});
