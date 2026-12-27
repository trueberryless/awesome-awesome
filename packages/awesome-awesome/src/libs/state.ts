import { z } from "zod";

import { throwAwesomeError } from "./error.ts";
import { compareCodePoints, uniqueSorted } from "./sort.ts";

export const STATE_FILE = "data/state.json";
export const STATUSES = ["candidate", "listed", "missing", "rejected"] as const;

const date = z.iso.date().optional();

const entitySchema = z.strictObject({
  id: z.string().regex(/^(?:atstore|crates|gh|npm|url):./),
  aliases: z.array(z.string()),
  title: z.string().min(1),
  url: z.url({ protocol: /^https$/ }),
  description: z.string(),
  section: z.string().nullable(),
  flags: z.array(z.string()),
  status: z.enum(STATUSES),
  since: z.strictObject({
    candidate: date,
    listed: date,
    missing: date,
    rejected: date,
  }),
  /** Inspection flags that replace the current ones once a later run confirms them. */
  pending: z
    .strictObject({ flags: z.array(z.string()), since: z.iso.date() })
    .optional(),
  /** Whether a human wrote the entry in the list it was imported from. */
  imported: z.literal(true).optional(),
});

export function parseState(json: string): StateEntity[] {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throwAwesomeError(`\`${STATE_FILE}\` isn't valid JSON.`);
  }

  const result = z.array(entitySchema).safeParse(data);
  if (!result.success) {
    throwAwesomeError(
      `\`${STATE_FILE}\` is invalid:\n${z.prettifyError(result.error)}`
    );
  }

  return result.data;
}

export function serializeState(state: StateEntity[]): string {
  const entities = state
    .toSorted((a, b) => compareCodePoints(a.id, b.id))
    .map(({ imported, pending, since, ...entity }) => ({
      id: entity.id,
      aliases: uniqueSorted(entity.aliases),
      title: entity.title,
      url: entity.url,
      description: entity.description,
      section: entity.section,
      flags: uniqueSorted(entity.flags),
      status: entity.status,
      since: {
        candidate: since.candidate,
        listed: since.listed,
        missing: since.missing,
        rejected: since.rejected,
      },
      ...(pending && {
        pending: { flags: uniqueSorted(pending.flags), since: pending.since },
      }),
      ...(imported && { imported }),
    }));

  return `${JSON.stringify(entities, undefined, 2)}\n`;
}

/** Missing entities stay in the list until they are removed. */
export function isRendered({ status }: Pick<StateEntity, "status">): boolean {
  return status === "listed" || status === "missing";
}

export type StateEntity = z.output<typeof entitySchema>;
export type EntityStatus = StateEntity["status"];
export type PendingFlags = StateEntity["pending"];
export type Since = StateEntity["since"];
