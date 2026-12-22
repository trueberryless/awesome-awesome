import { parse } from "yaml";
import { z } from "zod";

import { throwAwesomeError } from "./error.ts";
import { toKey } from "./url.ts";

export const CURATED_FILE = "data/curated.yaml";

const reference = z
  .string()
  .refine((value) => toKey(value) !== undefined, "Expected an id or a URL.");
const overrideFields = {
  description: z.string().min(1).optional(),
  section: z.string().optional(),
  title: z.string().min(1).optional(),
};

const curatedSchema = z.strictObject({
  includes: z
    .array(z.strictObject({ ...overrideFields, url: z.url() }))
    .nullish()
    .transform((value) => value ?? []),
  overrides: z
    .record(reference, z.strictObject(overrideFields))
    .nullish()
    .transform((value) => value ?? {}),
  pinned: z
    .array(reference)
    .nullish()
    .transform((value) => value ?? []),
  rejects: z
    .array(z.strictObject({ id: reference, reason: z.string().min(1) }))
    .nullish()
    .transform((value) => value ?? []),
});

export function parseCurated(yaml: string, sections: string[]): Curated {
  let data: unknown;
  try {
    data = parse(yaml) ?? {};
  } catch (error) {
    throwAwesomeError(
      `\`${CURATED_FILE}\` isn't valid YAML: ${error instanceof Error ? error.message : error}`
    );
  }

  const result = curatedSchema.safeParse(data);
  if (!result.success) {
    throwAwesomeError(
      `\`${CURATED_FILE}\` is invalid:\n${z.prettifyError(result.error)}`
    );
  }

  const { includes, overrides } = result.data;
  for (const { section } of [...includes, ...Object.values(overrides)]) {
    if (section !== undefined && !sections.includes(section)) {
      throwAwesomeError(
        `\`${CURATED_FILE}\` uses the unknown section \`${section}\`.`
      );
    }
  }

  return result.data;
}

export type Curated = z.output<typeof curatedSchema>;
export type Override = Curated["overrides"][string];
