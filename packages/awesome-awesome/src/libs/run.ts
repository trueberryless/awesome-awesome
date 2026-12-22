import { z } from "zod";

import { compareCodePoints } from "./sort.ts";

export const CACHE_DIRECTORY = ".cache/awesome";
export const RUN_FILE = `${CACHE_DIRECTORY}/run.json`;

const signalsSchema = z.object({
  bin: z.boolean(),
  downloads: z.number().optional(),
  isTemplate: z.boolean(),
  keywords: z.array(z.string()),
  languages: z.array(z.string()),
  names: z.array(z.string()),
  peerDependencies: z.array(z.string()),
  pushedAt: z.string().optional(),
  stars: z.number().optional(),
  topics: z.array(z.string()),
});

const runSchema = z.object({
  entities: z.array(
    z.object({
      aliases: z.array(z.string()),
      classification: z.string(),
      id: z.string(),
      reason: z.string().optional(),
      result: z.enum(["in", "out", "unknown"]),
      section: z.string().nullable(),
      signals: signalsSchema,
      sources: z.array(z.string()),
      title: z.string(),
      url: z.string(),
    })
  ),
  /** Number of items each source returned. */
  sources: z.record(z.string(), z.number()),
});

/** The run cache is disposable, so an unreadable one counts as missing. */
export function parseRun(json: string | undefined): Run | undefined {
  try {
    return runSchema.parse(JSON.parse(json ?? ""));
  } catch {
    return undefined;
  }
}

export function serializeRun({ entities, sources }: Run): string {
  const run = {
    entities: entities.toSorted((a, b) => compareCodePoints(a.id, b.id)),
    sources: Object.fromEntries(
      Object.entries(sources).sort(([a], [b]) => compareCodePoints(a, b))
    ),
  };

  return `${JSON.stringify(run, undefined, 2)}\n`;
}

/** What the last update knew, used to detect shrinking sources and to explain decisions. */
export type Run = z.output<typeof runSchema>;
export type RunEntity = Run["entities"][number];
