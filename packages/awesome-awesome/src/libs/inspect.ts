import type { Draft } from "./facts.ts";
import type {
  Inspection,
  InspectionContext,
  InspectionResult,
} from "./types.ts";

/** Runs the inspection of the config, keyed by entity id. An error counts as no answer. */
export async function inspectAll(
  drafts: Draft[],
  inspection: Inspection | undefined,
  context: InspectionContext
): Promise<Map<string, InspectionResult>> {
  if (!inspection) return new Map();

  return new Map(
    await Promise.all(
      drafts.map(
        async ({ group, profile }) =>
          [
            group.id,
            await inspect(inspection, context, {
              id: group.id,
              repository: group.repository,
              url: profile.url,
            }),
          ] as const
      )
    )
  );
}

async function inspect(
  inspection: Inspection,
  { http }: InspectionContext,
  project: Parameters<Inspection["inspect"]>[0]
): Promise<InspectionResult> {
  try {
    return await inspection.inspect(project, { http });
  } catch {
    return { kind: "unknown", reason: "inspection failed" };
  }
}
