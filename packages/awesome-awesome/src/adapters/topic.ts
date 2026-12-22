import { mentionsTopic } from "../libs/topic.ts";
import type { Source } from "../libs/types.ts";
import {
  artifactHubSearch,
  dockerHubSearch,
  flathubSearch,
  huggingFaceSearch,
  openVsxSearch,
  wordPressSearch,
} from "./catalogs.ts";
import { cratesSearch } from "./crates.ts";
import { forgejoSearch, gitlabSearch } from "./forges.ts";
import { githubSearch } from "./github.ts";
import { npmSearch } from "./npm.ts";
import {
  aurSearch,
  hexSearch,
  nugetSearch,
  packagistSearch,
  pubSearch,
  rubyGemsSearch,
} from "./registries.ts";

const PLATFORM_SEARCHES = {
  github: (tag) =>
    githubSearch({ query: `topic:${toSlug(tag)} fork:false archived:false` }),
  gitlab: (tag) => gitlabSearch({ topic: tag }),
  codeberg: (tag) => forgejoSearch({ topic: toSlug(tag) }),
  npm: (tag) => npmSearch({ query: `keywords:${toSlug(tag)}` }),
  crates: (tag) => cratesSearch({ keyword: toSlug(tag) }),
  packagist: (tag) => packagistSearch({ tag }),
  nuget: (tag) => nugetSearch({ tag }),
  pub: (tag) => pubSearch({ topic: toSlug(tag) }),
  hex: (tag) => hexSearch({ query: tag }),
  rubygems: (tag) => rubyGemsSearch({ query: tag }),
  aur: (tag) => aurSearch({ keyword: tag }),
  flathub: (tag) => flathubSearch({ query: tag }),
  openvsx: (tag) => openVsxSearch({ query: tag }),
  wordpress: (tag) => wordPressSearch({ tag: toSlug(tag) }),
  docker: (tag) => dockerHubSearch({ query: tag }),
  artifacthub: (tag) => artifactHubSearch({ query: tag }),
  models: (tag) => huggingFaceSearch({ tag: tag.toLowerCase() }),
  datasets: (tag) =>
    huggingFaceSearch({ tag: tag.toLowerCase(), type: "datasets" }),
} satisfies Record<string, (tag: string) => Source>;

export const PLATFORMS = Object.keys(PLATFORM_SEARCHES) as Platform[];

/** Searches many platforms for the tags of a topic. */
export function topicSources({
  platforms = PLATFORMS,
  tags,
}: TopicSourcesOptions): Source[] {
  return platforms.flatMap((platform) =>
    tags.map((tag) => createSource(platform, tag, tags))
  );
}

export function getPlatformSourceId(platform: Platform, tag: string): string {
  return `${platform}:${tag}`;
}

function createSource(platform: Platform, tag: string, tags: string[]): Source {
  const source = PLATFORM_SEARCHES[platform](tag);
  // Repositories on GitHub get their texts later, but their search only knows exact topics.
  const isExact = platform === "github";

  return {
    ...source,
    id: getPlatformSourceId(platform, tag),
    async discover(context) {
      const { items, ...result } = await source.discover(context);
      return {
        ...result,
        items: isExact
          ? items
          : items.filter((item) => mentionsTopic({ tags }, item)),
      };
    },
  };
}

function toSlug(tag: string) {
  return tag.trim().toLowerCase().replace(/\s+/g, "-");
}

export type Platform = keyof typeof PLATFORM_SEARCHES;

export interface TopicSourcesOptions {
  /** Defaults to every platform. */
  platforms?: Platform[] | undefined;
  tags: string[];
}
