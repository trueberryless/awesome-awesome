import { classify } from "./classify.ts";
import type { AwesomeConfig } from "./config.ts";
import type { Curated } from "./curated.ts";
import { gatherEntities, type Draft, type FactLookup } from "./facts.ts";
import type { DiscoveredItem } from "./identity.ts";
import { inspectAll } from "./inspect.ts";
import { qualify } from "./lifecycle.ts";
import { parseList } from "./list.ts";
import { compareCodePoints } from "./sort.ts";
import { isRendered, type StateEntity } from "./state.ts";
import type { InspectionContext, InspectionResult, Lookups } from "./types.ts";
import { parseGitHubKey } from "./url.ts";

export const COMPARE_JSON_FILE = ".awesome/compare.json";
export const COMPARE_MARKDOWN_FILE = ".awesome/compare.md";

const COMPARE_SOURCE = "compare";
// Reasons that hold no matter what the project contains.
const DECIDED = new Set<Exclusion["reason"]>([
  "archived",
  "below threshold",
  "gone",
  "not a list entry",
  "rejected",
  "unknown",
]);

/** Compares the list with others and explains why their other entries aren't in it. */
export async function compareLists(
  options: CompareOptions
): Promise<Comparison[]> {
  const { config, context, curated, lists, lookups, now, state } = options;
  const listed = state.filter(isRendered);

  return Promise.all(
    lists.map(async ({ markdown, name }) => {
      const items = parseList(markdown).map(
        ({ description, headings, title, url }, priority): DiscoveredItem => ({
          description,
          priority,
          section: headings.at(-1),
          source: COMPARE_SOURCE,
          title,
          url,
        })
      );
      const { drafts, getFacts } = await gatherEntities({
        curated,
        items,
        lookups,
        state,
      });

      const theirs = drafts.filter(({ group }) => group.items.length > 0);
      const shared = theirs.filter(({ group }) =>
        group.priors.some(isRendered)
      );
      const sharedIds = new Set(
        shared.flatMap(({ group }) => group.priors.map(({ id }) => id))
      );

      const missing = theirs
        .filter((draft) => !shared.includes(draft))
        .map((draft) => ({
          draft,
          exclusion: getExclusion(draft, { config, getFacts, now }),
        }));
      const inspections = await inspectAll(
        missing
          .filter(({ exclusion }) => !DECIDED.has(exclusion.reason))
          .map(({ draft }) => draft),
        config.inspection,
        context
      );

      return {
        name,
        overlap: shared.map((draft) => toEntry(draft)),
        onlyTheirs: missing.map(({ draft, exclusion }) => ({
          ...toEntry(draft),
          ...applyInspection(exclusion, inspections.get(draft.group.id)),
        })),
        onlyOurs: listed
          .filter(({ id }) => !sharedIds.has(id))
          .map(({ id, title, url }) => ({ id, title, url }))
          .sort((a, b) => compareCodePoints(a.id, b.id)),
      };
    })
  );
}

export function renderComparison(comparisons: Comparison[]): string {
  const blocks = comparisons.flatMap(
    ({ name, onlyOurs, onlyTheirs, overlap }) => [
      `# ${name}`,
      `${overlap.length} shared, ${onlyTheirs.length} only in their list, ${onlyOurs.length} only in ours.`,
      ...renderEntries("Shared", overlap),
      ...renderEntries("Only in their list", onlyTheirs),
      ...renderEntries("Only in ours", onlyOurs),
    ]
  );

  return `${blocks.join("\n\n")}\n`;
}

function getExclusion(
  draft: Draft,
  { config, getFacts, now }: ExclusionOptions
): Exclusion {
  const { group, rejection } = draft;
  const [prior] = group.priors;

  if (rejection !== undefined) return { detail: rejection, reason: "rejected" };
  if (prior?.status === "rejected") return { reason: "rejected" };
  if (group.id.startsWith("url:github.com/") && !parseGitHubKey(group.id)) {
    return { detail: "not a repository", reason: "not a list entry" };
  }

  const { signals, status } = getFacts(draft);
  const verdict = qualify({
    isListed: false,
    now,
    signals,
    status,
    thresholds: [config.thresholds],
  });
  if (verdict.result === "unknown") {
    return { detail: verdict.reason, reason: "unknown" };
  }
  if (verdict.result === "out") {
    return verdict.reason === "archived"
      ? { reason: "archived" }
      : { detail: verdict.reason, reason: verdict.exclusion ?? "gone" };
  }

  if (prior) {
    return prior.section === null
      ? { reason: "triage" }
      : { detail: `since ${prior.since.candidate}`, reason: "candidate" };
  }

  const match = classify(config, {
    signals,
    sources: [],
    title: draft.profile.title,
  });
  return match
    ? { detail: "no source returns it", reason: "not discovered" }
    : { reason: "triage" };
}

function applyInspection(
  exclusion: Exclusion,
  inspection: InspectionResult | undefined
): Exclusion {
  if (inspection?.kind === "unknown") {
    return { detail: inspection.reason, reason: "unknown" };
  }

  return inspection?.exclusion === undefined
    ? exclusion
    : { detail: inspection.exclusion, reason: "triage" };
}

function renderEntries(
  title: string,
  entries: (ComparisonEntry & Partial<Exclusion>)[]
) {
  if (entries.length === 0) return [];

  const lines = entries.map(({ detail, id, reason, title, url }) => {
    const explanation = [reason, detail].filter(Boolean).join(", ");
    return `- \`${title.replaceAll("`", "'")}\` (\`${id}\`) <${url}>${explanation && `: ${explanation}`}`;
  });
  return [`## ${title}`, lines.join("\n")];
}

function toEntry({ group, profile }: Draft): ComparisonEntry {
  return { id: group.id, title: profile.title, url: profile.url };
}

export interface CompareOptions {
  config: AwesomeConfig;
  context: InspectionContext;
  curated: Curated;
  lists: { markdown: string; name: string }[];
  lookups: Lookups;
  now: Date;
  state: StateEntity[];
}

export interface Comparison {
  name: string;
  overlap: ComparisonEntry[];
  onlyTheirs: (ComparisonEntry & Exclusion)[];
  onlyOurs: ComparisonEntry[];
}

export interface ComparisonEntry {
  id: string;
  title: string;
  url: string;
}

export interface Exclusion {
  detail?: string | undefined;
  reason:
    | "archived"
    | "below threshold"
    | "candidate"
    | "gone"
    | "not a list entry"
    | "not discovered"
    | "rejected"
    | "triage"
    | "unknown";
}

interface ExclusionOptions {
  config: AwesomeConfig;
  getFacts: FactLookup;
  now: Date;
}
