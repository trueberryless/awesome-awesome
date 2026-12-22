import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";

import { PLATFORMS, type Platform } from "../adapters/topic.ts";
import { applyTopicDefaults } from "./defaults.ts";
import { throwAwesomeError } from "./error.ts";
import { FLAGS, type Inspection, type Source } from "./types.ts";

export const CONFIG_FILE = "awesome.config.ts";
export const CURATED_SOURCE = "curated";

const DIRECTORY_RE = /^(?!\/)(?!(?:.*\/)?\.\.(?:\/|$)).*(?<!\/)$/;
const SECTION_ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const EMOJI_RE = /^\p{Extended_Pictographic}[\p{M}\u200d\p{Emoji}]*$/u;

const oneOrMore = z
  .union([z.string(), z.array(z.string()).min(1)])
  .transform((value) => (Array.isArray(value) ? value : [value]));

const thresholdSchema = z.strictObject({
  enter: z.number().nonnegative(),
  exit: z.number().nonnegative(),
});
const minimumSchema = thresholdSchema.refine(
  ({ enter, exit }) => exit <= enter,
  "`exit` can't be stricter than `enter`."
);
const maximumSchema = thresholdSchema.refine(
  ({ enter, exit }) => exit >= enter,
  "`exit` can't be stricter than `enter`."
);
const thresholdsSchema = z.strictObject({
  downloads: minimumSchema.optional(),
  pushedDays: maximumSchema.optional(),
  stars: minimumSchema.optional(),
});

const subsectionSchema = z.strictObject({
  /** Used in rules, overrides and the state. */
  id: z.string().regex(SECTION_ID_RE),
  /** Markdown shown below the heading. */
  intro: z.string().optional(),
  title: z.string().min(1),
});
const sectionSchema = subsectionSchema.extend({
  subsections: z.array(subsectionSchema).default([]),
});

const ruleSchema = z.strictObject({
  /** Matches entities with or without an executable. */
  bin: z.boolean().optional(),
  isTemplate: z.boolean().optional(),
  keywords: oneOrMore.optional(),
  /** Primary language on GitHub, or `Rust` for crates. */
  language: oneOrMore.optional(),
  /** Tested against the title and every package and repository name. */
  name: z.instanceof(RegExp).optional(),
  peerDependencies: oneOrMore.optional(),
  /** Section id, or `section/subsection`. */
  section: z.string(),
  source: oneOrMore.optional(),
  sourceSection: oneOrMore.optional(),
  topics: oneOrMore.optional(),
});

const sourceSchema = z.custom<Source>(
  (value) =>
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "discover" in value &&
    typeof value.discover === "function",
  "Expected a source with an `id` and a `discover()` function."
);

const inspectionSchema = z.custom<Inspection>(
  (value) =>
    typeof value === "object" &&
    value !== null &&
    "flags" in value &&
    Array.isArray(value.flags) &&
    "inspect" in value &&
    typeof value.inspect === "function",
  "Expected `flags` and an `inspect()` function."
);

const words = z
  .union([z.string().min(1), z.array(z.string().min(1))])
  .transform((value) => (Array.isArray(value) ? value : [value]));

const topicSchema = z.strictObject({
  /** Words that confirm the meaning of an ambiguous tag. */
  context: words.default([]),
  /** Words that only appear in projects about something else. */
  exclude: words.default([]),
  /** Platforms to search, defaults to all of them. */
  platforms: z.array(z.enum(PLATFORMS as [Platform, ...Platform[]])).optional(),
  /** Tags to search for on every platform. */
  tags: oneOrMore,
});

const configSchema = z
  .strictObject({
    /** Folder of the list inside its repository. The README is always written to the root of the repository. */
    directory: z
      .string()
      .regex(DIRECTORY_RE, "Expected a relative path without `..`.")
      .default(""),
    /** Checks the content of projects that qualify. */
    inspection: inspectionSchema.optional(),
    /** Emoji appended to entries with a flag. */
    markers: z
      .record(z.string(), z.string().regex(EMOJI_RE, "Expected an emoji."))
      .default({}),
    /** Name of the list. */
    name: z.string().min(1),
    /** Repository of the list, on any platform. */
    repository: z.url(),
    /** The first matching rule decides the section. */
    rules: z.array(ruleSchema).default([]),
    /** Optional when the list has a `topic`. */
    sections: z.array(sectionSchema).min(1).optional(),
    /** Prefixes ignored when sorting. `@scope/` stands for any npm scope. */
    sortPrefixes: z.array(z.string().min(1)).default([]),
    /** Earlier sources win when several provide a title, URL or description. */
    sources: z.array(sourceSchema).default([]),
    thresholds: thresholdsSchema.default({}),
    /** Searches many platforms and provides defaults for the other options. */
    topic: topicSchema.optional(),
  })
  .transform(({ sections, ...config }, context) => {
    if (sections) return { ...config, sections };

    context.addIssue("Add `sections`, or a `topic` to get default ones.");
    return z.NEVER;
  })
  .superRefine((config, context) => {
    const sections = getSectionPaths(config);
    const flags: string[] = [
      ...FLAGS,
      ...(config.inspection?.flags ?? []),
      ...config.sources.flatMap((source) => source.flags ?? []),
    ];
    const sourceIds = [CURATED_SOURCE, ...config.sources.map(({ id }) => id)];

    for (const path of findDuplicates(sections)) {
      context.addIssue(`The section \`${path}\` is defined twice.`);
    }
    for (const id of findDuplicates(sourceIds)) {
      context.addIssue(`The source id \`${id}\` is already taken.`);
    }
    for (const flag of Object.keys(config.markers)) {
      if (!flags.includes(flag)) {
        context.addIssue(`The marker for \`${flag}\` belongs to no flag.`);
      }
    }
    for (const [index, rule] of config.rules.entries()) {
      if (!sections.includes(rule.section)) {
        context.addIssue(
          `Rule ${index + 1} uses the unknown section \`${rule.section}\`.`
        );
      }
      for (const id of rule.source ?? []) {
        if (!sourceIds.includes(id)) {
          context.addIssue(
            `Rule ${index + 1} uses the unknown source \`${id}\`.`
          );
        }
      }
    }
    for (const source of config.sources) {
      if (!source.thresholds) continue;
      const result = thresholdsSchema.safeParse(source.thresholds);
      if (!result.success) {
        context.addIssue(
          `The thresholds of the source \`${source.id}\` are invalid.`
        );
      }
    }
  });

export function defineConfig(config: AwesomeUserConfig): AwesomeUserConfig {
  return config;
}

export function parseConfig(config: unknown): AwesomeConfig {
  const result = configSchema.safeParse(withDefaults(config));
  if (!result.success) {
    throwAwesomeError(
      `\`${CONFIG_FILE}\` is invalid:\n${z.prettifyError(result.error)}`
    );
  }

  return result.data;
}

/** An invalid topic is left for the schema to report. */
function withDefaults(config: unknown) {
  const hasTopic =
    typeof config === "object" &&
    config !== null &&
    "topic" in config &&
    topicSchema.safeParse(config.topic).success;
  return hasTopic ? applyTopicDefaults(config as AwesomeUserConfig) : config;
}

export async function loadConfig(root: string): Promise<AwesomeConfig> {
  const path = join(root, CONFIG_FILE);
  if (!existsSync(path)) {
    throwAwesomeError(
      `\`${CONFIG_FILE}\` is missing.`,
      "Run the command in the root of a list repository."
    );
  }

  const module: { default?: unknown } = await import(pathToFileURL(path).href);
  return parseConfig(module.default);
}

/** Every valid value of `section`, in the order they are rendered. */
export function getSectionPaths({
  sections,
}: Pick<AwesomeConfig, "sections">): string[] {
  return sections.flatMap(({ id, subsections }) => [
    id,
    ...subsections.map((subsection) => `${id}/${subsection.id}`),
  ]);
}

function findDuplicates(values: string[]) {
  return new Set(
    values.filter((value, index) => values.indexOf(value) !== index)
  );
}

export type AwesomeUserConfig = z.input<typeof configSchema>;
export type AwesomeConfig = z.output<typeof configSchema>;
export type Rule = AwesomeConfig["rules"][number];
export type Section = AwesomeConfig["sections"][number];
