import { classify } from "./classify.ts";
import {
  CURATED_SOURCE,
  getSectionPaths,
  type AwesomeConfig,
} from "./config.ts";
import type { Curated, Override } from "./curated.ts";
import { applyOverride, mergeSignals } from "./entity.ts";
import {
  gatherEntities,
  type Draft,
  type FactLookup,
  type Facts,
} from "./facts.ts";
import type { DiscoveredItem, Group } from "./identity.ts";
import { qualify, transition, type Verdict } from "./lifecycle.ts";
import { getTemplateLinks } from "./render.ts";
import { sortEntries, type Report } from "./report.ts";
import type { Run, RunEntity } from "./run.ts";
import { uniqueSorted } from "./sort.ts";
import { isRendered, type StateEntity } from "./state.ts";
import {
  FLAGS,
  type Flag,
  type Lookups,
  type Signals,
  type Source,
  type SourceContext,
  type Thresholds,
} from "./types.ts";
import { toKey } from "./url.ts";

const MAX_REMOVED_SHARE = 0.05;
const MIN_SOURCE_SHARE = 0.8;

/** Runs the whole lifecycle once, without touching the file system. */
export async function updateState(options: UpdateOptions): Promise<Update> {
  const { config, curated, lookups, previousRun, state, template } = options;

  const discoveries = await discoverSources(config.sources, options);
  const items = [
    ...getCuratedItems(curated),
    ...discoveries.flatMap(({ items }) => items),
  ];
  const templateLinks = getTemplateLinks(template, config);

  const { drafts, getFacts, resolver } = await gatherEntities({
    curated,
    items,
    lookups,
    references: templateLinks,
    state,
  });

  const degraded = new Set(
    discoveries.flatMap(({ reason, source }) =>
      reason === undefined ? [] : [source.id]
    )
  );
  const coveredKeys = new Set(
    templateLinks.flatMap((url) => resolver.resolve(url)?.key ?? [])
  );
  const previousSources = getPreviousSources(previousRun);
  const decisions = drafts.map((draft) =>
    decide(draft, {
      ...options,
      coveredKeys,
      degraded,
      getFacts,
      previousSources,
    })
  );

  return {
    report: createReport(decisions, discoveries, state),
    run: createRun(decisions, discoveries, previousRun),
    state: decisions.flatMap(({ entity }) => entity ?? []),
  };
}

async function discoverSources(
  sources: Source[],
  { context, now, previousRun }: UpdateOptions
): Promise<Discovery[]> {
  return Promise.all(
    sources.map(async (source, priority) => {
      const previousCount = previousRun?.sources[source.id];

      try {
        const { degraded, items } = await source.discover({ ...context, now });
        const count = new Set(items.map(({ id, url }) => id ?? url)).size;
        const hasShrunk =
          previousCount !== undefined &&
          count < previousCount * MIN_SOURCE_SHARE;

        return {
          // An incomplete result must not lower the bar for the next run.
          count: degraded === undefined ? count : (previousCount ?? count),
          items: items.map((item) => ({
            ...item,
            flags: [...(item.flags ?? []), ...(source.flags ?? [])],
            priority,
            source: source.id,
          })),
          reason:
            degraded ??
            (hasShrunk
              ? `returned ${count} items instead of ${previousCount}`
              : undefined),
          source,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return {
          count: previousCount,
          items: [],
          reason: message.split("\n", 1)[0] || "failed",
          source,
        };
      }
    })
  );
}

function getCuratedItems({ includes, pinned }: Curated): DiscoveredItem[] {
  const references = [...pinned, ...includes.map(({ url }) => url)];

  return references.map((reference) => ({
    ...(reference.includes("://") ? { url: reference } : { id: reference }),
    ...(toKey(reference)?.startsWith("url:")
      ? {}
      : { id: toKey(reference), url: undefined }),
    priority: -1,
    source: CURATED_SOURCE,
  }));
}

function decide(draft: Draft, options: DecideOptions): Decision {
  const { config, coveredKeys, getFacts, now } = options;
  const { group, isPinned, keys, override, rejection } = draft;
  const [prior] = group.priors;
  const isRejected = rejection !== undefined;
  const sources = uniqueSorted(group.items.map(({ source }) => source));
  const { isFrozen, knownSources } = getFreshness(draft, sources, options);

  const { signals, status }: Facts = isRejected
    ? { signals: mergeSignals(group, []), status: { kind: "ok" } }
    : getFacts(draft);
  const verdict = qualify({
    isListed: prior !== undefined && isRendered(prior),
    now,
    signals,
    status,
    thresholds: getThresholds(config, sources, isPinned),
  });

  const isCurrent = !isFrozen && status.kind === "ok";
  const { classification, section } = getSection({
    config,
    group,
    isCurrent,
    override,
    prior,
    signals,
    title: draft.profile.title,
  });

  const isCovered = keys.some((key) => coveredKeys.has(key));
  const next = transition({
    isEligible: section !== null && !isCovered,
    isFrozen,
    isRejected,
    isTrusted:
      isPinned ||
      sources.includes(CURATED_SOURCE) ||
      config.sources.some(({ id, trusted }) => trusted && sources.includes(id)),
    now,
    prior,
    verdict,
  });

  // Entities nobody sees keep their content, so the state only changes with their status.
  const isUnseen = next !== undefined && !isRendered(next);
  const isStored =
    prior && (!isCurrent || (isUnseen && prior.status === next.status));
  const { flags, ...content } = isStored
    ? { ...prior, ...applyOverride(prior, override) }
    : draft.profile;

  return {
    classification,
    draft,
    entity: next && {
      id: group.id,
      aliases: group.aliases,
      title: content.title,
      url: content.url,
      description: content.description,
      section,
      flags: getFlags(flags, signals, isPinned),
      ...next,
    },
    isCovered,
    knownSources,
    section,
    signals,
    verdict,
  };
}

/** An entity is frozen when a source that knows it, or could know it, is degraded. */
function getFreshness(
  { group: { priors }, keys }: Draft,
  sources: string[],
  { degraded, previousSources }: DecideOptions
) {
  const previous = keys.flatMap((key) => previousSources.get(key) ?? []);
  const knownSources = uniqueSorted([
    ...sources,
    ...previous.filter((source) => degraded.has(source)),
  ]);
  const couldBeKnown =
    priors.length > 0 && sources.length === 0 && previous.length === 0;

  return {
    isFrozen:
      knownSources.some((source) => degraded.has(source)) ||
      (couldBeKnown && degraded.size > 0),
    knownSources,
  };
}

function getThresholds(
  { sources, thresholds }: AwesomeConfig,
  sourceIds: string[],
  isPinned: boolean
): Thresholds[] {
  if (isPinned || sourceIds.includes(CURATED_SOURCE)) return [{}];

  const sets = sources
    .filter(({ id }) => sourceIds.includes(id))
    .map((source) =>
      source.thresholds === false ? {} : (source.thresholds ?? thresholds)
    );
  return sets.length > 0 ? sets : [thresholds];
}

/** Without a match, an entity keeps the section it already has, for example from an imported list. */
function getSection({
  config,
  group,
  isCurrent,
  override,
  prior,
  signals,
  title,
}: SectionOptions): SectionDecision {
  if (override.section !== undefined) {
    return {
      classification: "set in `data/curated.yaml`",
      section: override.section,
    };
  }

  const stored =
    prior?.section && getSectionPaths(config).includes(prior.section)
      ? prior.section
      : null;
  const canReclassify = isCurrent && group.items.length > 0;
  if (canReclassify || stored === null) {
    const match = classify(config, {
      signals,
      sources: group.items.map(({ section, source }) => ({
        id: source,
        section,
      })),
      title,
    });
    if (match) {
      return {
        classification: `rule ${match.index + 1}`,
        section: match.section,
      };
    }
  }

  return {
    classification: stored === null ? "no rule matches" : "kept from the state",
    section: stored,
  };
}

function getFlags(flags: Flag[], signals: Signals, isPinned: boolean) {
  const all = new Set<Flag>(flags);
  all.delete("pinned");
  if (signals.bin) all.add("cli");
  if (signals.isTemplate) all.add("template");
  if (isPinned) all.add("pinned");

  return FLAGS.filter((flag) => all.has(flag));
}

function createReport(
  decisions: Decision[],
  discoveries: Discovery[],
  state: StateEntity[]
): Report {
  const report: Report = {
    isSafe: true,
    added: [],
    removed: [],
    moved: [],
    updated: [],
    triage: [],
    degraded: discoveries.flatMap(({ reason, source }) =>
      reason === undefined ? [] : [{ reason, source: source.id }]
    ),
    unverified: 0,
  };

  for (const decision of decisions) {
    const { draft, entity, isCovered, section, verdict } = decision;
    const [prior] = draft.group.priors;
    const wasRendered = prior !== undefined && isRendered(prior);
    const isNowRendered = entity !== undefined && isRendered(entity);
    const { title, url } = entity ?? prior ?? draft.profile;
    const entry = { id: draft.group.id, title, url };

    if (wasRendered && verdict.result === "unknown") report.unverified += 1;
    if (entity?.status === "candidate" && (section === null || isCovered)) {
      report.triage.push({
        ...entry,
        reason: isCovered
          ? "already linked in the README template"
          : "no rule matches",
      });
    }

    if (isNowRendered && !wasRendered) {
      report.added.push({ ...entry, section: entity.section ?? "" });
    } else if (wasRendered && !isNowRendered) {
      report.removed.push({ ...entry, reason: getRemovalReason(decision) });
    } else if (wasRendered && isNowRendered) {
      if (prior.section !== entity.section) {
        report.moved.push({
          ...entry,
          from: prior.section ?? "",
          to: entity.section ?? "",
        });
      }
      const changes = getChanges(decision, prior, entity);
      if (changes.length > 0) report.updated.push({ ...entry, changes });
    }
  }

  const listedCount = state.filter(isRendered).length;
  return {
    ...report,
    isSafe: report.removed.length <= listedCount * MAX_REMOVED_SHARE,
    added: sortEntries(report.added),
    removed: sortEntries(report.removed),
    moved: sortEntries(report.moved),
    updated: sortEntries(report.updated),
    triage: sortEntries(report.triage),
  };
}

function getRemovalReason({ draft, entity, isCovered, verdict }: Decision) {
  if (draft.rejection !== undefined) return `rejected, ${draft.rejection}`;
  if (entity) {
    return isCovered
      ? "already linked in the README template"
      : "no rule matches";
  }

  return verdict.reason ?? "no longer qualifies";
}

function getChanges(
  { draft, verdict }: Decision,
  prior: StateEntity,
  entity: StateEntity
) {
  const merged = draft.group.priors.slice(1).filter(isRendered);

  return [
    ...(prior.id === entity.id ? [] : [`id was \`${prior.id}\``]),
    ...merged.map(({ id }) => `merged with \`${id}\``),
    ...(["title", "url", "description"] as const)
      .filter((field) => prior[field] !== entity[field])
      .map((field) => (field === "url" ? "new URL" : `new ${field}`)),
    ...(prior.status === entity.status
      ? []
      : [
          entity.status === "missing"
            ? `missing, ${verdict.reason}`
            : "qualifies again",
        ]),
  ];
}

function createRun(
  decisions: Decision[],
  discoveries: Discovery[],
  previousRun: Run | undefined
): Run {
  return {
    entities: decisions.map(
      ({
        classification,
        draft,
        entity,
        knownSources,
        section,
        signals,
        verdict,
      }): RunEntity => ({
        aliases: draft.group.aliases,
        classification,
        id: draft.group.id,
        reason: verdict.reason,
        result: verdict.result,
        section,
        signals,
        sources: knownSources,
        title: (entity ?? draft.profile).title,
        url: (entity ?? draft.profile).url,
      })
    ),
    sources: {
      ...previousRun?.sources,
      ...Object.fromEntries(
        discoveries.flatMap(({ count, source }) =>
          count === undefined ? [] : [[source.id, count]]
        )
      ),
    },
  };
}

function getPreviousSources(run: Run | undefined) {
  return new Map(
    run?.entities.flatMap(({ aliases, id, sources }) =>
      [id, ...aliases].map((key) => [key, sources] as const)
    )
  );
}

export interface UpdateOptions {
  config: AwesomeConfig;
  context: Omit<SourceContext, "now">;
  curated: Curated;
  lookups: Lookups;
  now: Date;
  previousRun?: Run | undefined;
  state: StateEntity[];
  template: string;
}

export interface Update {
  report: Report;
  run: Run;
  state: StateEntity[];
}

interface Discovery {
  count: number | undefined;
  items: DiscoveredItem[];
  /** Why the source is degraded. */
  reason: string | undefined;
  source: Source;
}

interface DecideOptions extends UpdateOptions {
  coveredKeys: Set<string>;
  degraded: Set<string>;
  getFacts: FactLookup;
  previousSources: Map<string, string[]>;
}

interface Decision {
  classification: string;
  draft: Draft;
  entity: StateEntity | undefined;
  isCovered: boolean;
  knownSources: string[];
  section: string | null;
  signals: Signals;
  verdict: Verdict;
}

interface SectionDecision {
  classification: string;
  section: string | null;
}

interface SectionOptions {
  config: AwesomeConfig;
  group: Group;
  isCurrent: boolean;
  override: Override;
  prior: StateEntity | undefined;
  signals: Signals;
  title: string;
}
