import {
  getPlatformSourceId,
  PLATFORMS,
  topicSources,
  type Platform,
} from "../adapters/topic.ts";
import type { AwesomeUserConfig } from "./config.ts";
import type { Thresholds } from "./types.ts";

const MORE = { id: "more", title: "More" };

const PLATFORM_SECTIONS: {
  id: string;
  platforms: Platform[];
  title: string;
}[] = [
  { id: "applications", platforms: ["flathub"], title: "Applications" },
  {
    id: "editor-extensions",
    platforms: ["openvsx"],
    title: "Editor Extensions",
  },
  {
    id: "wordpress-plugins",
    platforms: ["wordpress"],
    title: "WordPress Plugins",
  },
  {
    id: "containers",
    platforms: ["artifacthub", "docker"],
    title: "Containers",
  },
  { id: "models", platforms: ["models"], title: "Models" },
  { id: "datasets", platforms: ["datasets"], title: "Datasets" },
];

const LANGUAGE_SECTIONS: {
  id: string;
  languages: string[];
  title: string;
}[] = [
  { id: "c-and-cpp", languages: ["C", "C++"], title: "C and C++" },
  { id: "dart", languages: ["Dart"], title: "Dart" },
  { id: "dotnet", languages: ["C#", "F#", "Visual Basic .NET"], title: ".NET" },
  { id: "elixir", languages: ["Elixir", "Erlang"], title: "Elixir and Erlang" },
  { id: "go", languages: ["Go"], title: "Go" },
  {
    id: "java-and-kotlin",
    languages: ["Java", "Kotlin", "Scala"],
    title: "Java and Kotlin",
  },
  {
    id: "javascript",
    languages: ["Astro", "JavaScript", "Svelte", "TypeScript", "Vue"],
    title: "JavaScript and TypeScript",
  },
  { id: "php", languages: ["PHP"], title: "PHP" },
  { id: "python", languages: ["Jupyter Notebook", "Python"], title: "Python" },
  { id: "ruby", languages: ["Ruby"], title: "Ruby" },
  { id: "rust", languages: ["Rust"], title: "Rust" },
  { id: "swift", languages: ["Swift"], title: "Swift" },
];

const THRESHOLDS: Thresholds = {
  downloads: { enter: 100, exit: 50 },
  pushedDays: { enter: 730, exit: 1095 },
  stars: { enter: 10, exit: 5 },
};

/** Fills in everything a list about a topic leaves out. */
export function applyTopicDefaults(config: AwesomeUserConfig): unknown {
  const { topic } = config;
  if (!topic) return config;

  const tags = [topic.tags].flat();
  const platforms = topic.platforms ?? PLATFORMS;
  return {
    ...config,
    ...(!config.sections && {
      rules: config.rules ?? createRules(platforms, tags, config),
      sections: [...PLATFORM_SECTIONS, ...LANGUAGE_SECTIONS, MORE].map(
        ({ id, title }) => ({ id, title })
      ),
    }),
    sources: config.sources ?? topicSources({ platforms, tags }),
    thresholds: config.thresholds ?? THRESHOLDS,
  };
}

function createRules(
  platforms: Platform[],
  tags: string[],
  { sources }: AwesomeUserConfig
) {
  const ids = sources?.map(({ id }) => id);
  const createRule = (section: string, own: Platform[]) => {
    const source = own
      .filter((platform) => platforms.includes(platform))
      .flatMap((platform) =>
        tags.map((tag) => getPlatformSourceId(platform, tag))
      )
      .filter((id) => !ids || ids.includes(id));
    return source.length > 0 ? [{ section, source }] : [];
  };

  return [
    ...PLATFORM_SECTIONS.flatMap(({ id, platforms: own }) =>
      createRule(id, own)
    ),
    ...LANGUAGE_SECTIONS.map(({ id, languages }) => ({
      language: languages,
      section: id,
    })),
    // npm doesn't know the language of a package.
    ...createRule("javascript", ["npm"]),
    { section: MORE.id },
  ];
}
