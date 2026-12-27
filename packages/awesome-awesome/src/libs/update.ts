import { classify } from "./classify.ts";
import {
  type AwesomeConfig,
  CURATED_SOURCE,
  getSectionPaths,
} from "./config.ts";
import type { Curated, Override } from "./curated.ts";
import {
  applyOverride,
  findImported,
  getDecidingItems,
  mergeSignals,
} from "./entity.ts";
import {
  type Draft,
  type FactLookup,
  type Facts,
  gatherEntities,
} from "./facts.ts";
import type { DiscoveredItem, Group } from "./identity.ts";
import { inspectAll } from "./inspect.ts";
import { type Verdict, qualify, settleFlags, transition } from "./lifecycle.ts";
import { getTemplateLinks } from "./render.ts";
import { type Report, sortEntries } from "./report.ts";
import type { Run, RunEntity } from "./run.ts";
import { uniqueSorted } from "./sort.ts";
import { type StateEntity, isRendered } from "./state.ts";
import { findDoubt } from "./topic.ts";
import {
  type Flag,
  type InspectionResult,
  type Lookups,
  type Signals,
  type Source,
  type SourceContext,
  type Status,
  type Thresholds,
} from "./types.ts";
import { toKey } from "./url.ts";

const MAX_REMOVED_SHARE = 0.05;
const MIN_SOURCE_SHARE = 0.8;

/** Runs the whole lifecycle once, without touching the file system. */
export async function updateState(options: UpdateOptions): Promise<Update> {
  const { config, context, curated, lookups, previousRun, state, template } =
    options;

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
  const judgements = drafts.map((draft) =>
    judge(draft, { ...options, degraded, getFacts, previousSources })
  );
  const inspections = await inspectAll(
    judgements
      .filter(
        ({ draft, isFrozen, verdict }) =>
          draft.rejection === undefined && !isFrozen && verdict.result === "in"
      )
      .map(({ draft }) => draft),
    config.inspection,
    context
  );
  const decisions = judgements.map((judgement) =>
    decide(judgement, inspections.get(judgement.draft.group.id), {
      ...options,
      coveredKeys,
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

function judge(draft: Draft, options: JudgeOptions): Judgement {
  const { config, getFacts, now } = options;
  const { group, rejection } = draft;
  const [prior] = group.priors;
  const sources = uniqueSorted(group.items.map(({ source }) => source));
  const { isFrozen, knownSources } = getFreshness(draft, sources, options);

  const { signals, status }: Facts =
    rejection !== undefined
      ? { signals: mergeSignals(group, []), status: { kind: "ok" } }
      : getFacts(draft);
  const qualifyWith = (items: DiscoveredItem[]) =>
    qualify({
      isListed: prior !== undefined && isRendered(prior),
      now,
      signals: {
        ...signals,
        downloads: mergeSignals({ ...group, items }, []).downloads,
      },
      status,
      thresholds: isPicked(draft, sources)
        ? [{}]
        : getThresholds(
            config,
            items.map(({ source }) => source)
          ),
    });
  // Linked packages can help an entry to qualify, but never keep it out.
  const own = qualifyWith(getDecidingItems(group));
  const verdict = own.result === "in" ? own : qualifyWith(group.items);

  return { draft, isFrozen, knownSources, signals, sources, status, verdict };
}

function decide(
  {
    draft,
    isFrozen,
    knownSources,
    signals,
    sources,
    status,
    verdict,
  }: Judgement,
  inspection: InspectionResult | undefined,
  { config, coveredKeys, now }: DecideOptions
): Decision {
  const { group, isPinned, keys, override, rejection } = draft;
  const [prior] = group.priors;
  const wasRendered = prior !== undefined && isRendered(prior);
  const isTrusted =
    isPicked(draft, sources) ||
    config.sources.some(({ id, trusted }) => trusted && sources.includes(id));
  const deciding = getDecidingItems(group);
  const doubt =
    config.topic &&
    findDoubt(config.topic, {
      description: [
        draft.profile.description,
        group.repository?.description,
        ...deciding.map(({ description }) => description),
      ].join("\n"),
      isListed: wasRendered,
      signals: mergeSignals({ ...group, items: deciding }, []),
      title: draft.profile.title,
    });
  const exclusion = isTrusted
    ? undefined
    : (doubt ?? (inspection?.kind === "ok" ? inspection.exclusion : undefined));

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
  const outcome = getOutcome(
    verdict,
    inspection,
    wasRendered ? exclusion : undefined
  );
  const next = transition({
    isEligible:
      section !== null &&
      !isCovered &&
      (wasRendered || exclusion === undefined),
    isFrozen,
    isRejected: rejection !== undefined,
    isTrusted,
    now,
    prior,
    verdict: outcome,
  });

  // Entities nobody sees keep their content, so the state only changes with their status.
  const isUnseen = next !== undefined && !isRendered(next);
  const isStored = !isCurrent || (isUnseen && prior?.status === next.status);
  const stored = isStored ? (findImported(group) ?? prior) : undefined;
  const { flags, ...content } = stored
    ? { ...stored, ...applyOverride(stored, override) }
    : draft.profile;
  const { flags: inspected, pending } = getInspectedFlags(
    // Projects in triage have no flags anyone sees.
    isUnseen && exclusion !== undefined ? undefined : inspection,
    prior,
    config,
    now
  );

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
      flags: getFlags({ config, flags, inspected, isPinned, signals }),
      since: next.since,
      status: next.status,
      ...(pending && { pending }),
      ...(findImported(group) && { imported: true }),
    },
    exclusion,
    isCovered,
    knownSources,
    section,
    signals,
    verdict: outcome,
  };
}

/** An entity is frozen when a source that knows it is degraded, or when nobody recorded yet which sources know it. */
function getFreshness(
  { group: { priors }, keys }: Draft,
  sources: string[],
  { degraded, previousSources }: JudgeOptions
) {
  const previous = keys.flatMap((key) => previousSources.get(key) ?? []);
  // Without a source, the last ones that returned the entity are remembered.
  const knownSources = uniqueSorted(
    sources.length === 0
      ? previous
      : [...sources, ...previous.filter((source) => degraded.has(source))]
  );
  const isOriginUnknown =
    priors.length > 0 &&
    sources.length === 0 &&
    !keys.some((key) => previousSources.has(key));

  return {
    isFrozen:
      knownSources.some((source) => degraded.has(source)) ||
      (isOriginUnknown && degraded.size > 0),
    knownSources,
  };
}

/** Whether a human put the entity in the list. */
function isPicked({ group, isPinned }: Draft, sources: string[]) {
  return (
    isPinned ||
    sources.includes(CURATED_SOURCE) ||
    findImported(group) !== undefined
  );
}

function getThresholds(
  { sources, thresholds }: AwesomeConfig,
  sourceIds: string[]
): Thresholds[] {
  const sets = sources
    .filter(({ id }) => sourceIds.includes(id))
    .map((source) =>
      source.thresholds === false ? {} : (source.thresholds ?? thresholds)
    );
  return sets.length > 0 ? sets : [thresholds];
}

/** An imported entry keeps its section, like every entity without a match. */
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

  const paths = getSectionPaths(config);
  const stored =
    [findImported(group)?.section, prior?.section].find(
      (path) => path && paths.includes(path)
    ) ?? null;
  const canReclassify =
    isCurrent && group.items.length > 0 && !findImported(group);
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

function getOutcome(
  verdict: Verdict,
  inspection: InspectionResult | undefined,
  exclusion: string | undefined
): Verdict {
  if (inspection?.kind === "unknown") {
    return { reason: inspection.reason, result: "unknown" };
  }

  return exclusion === undefined
    ? verdict
    : { reason: exclusion, result: "out" };
}

function getInspectedFlags(
  inspection: InspectionResult | undefined,
  prior: StateEntity | undefined,
  config: AwesomeConfig,
  now: Date
) {
  const flags = config.inspection?.flags ?? [];
  const current = (prior?.flags ?? []).filter((flag) => flags.includes(flag));
  if (inspection?.kind !== "ok") {
    return { flags: current, pending: prior?.pending };
  }

  return settleFlags({
    current,
    now,
    observed: inspection.flags.filter((flag) => flags.includes(flag)),
    pending: prior?.pending,
  });
}

function getFlags({
  config,
  flags,
  inspected,
  isPinned,
  signals,
}: FlagOptions) {
  const all = new Set<Flag>(flags);
  for (const flag of config.inspection?.flags ?? []) all.delete(flag);
  for (const flag of inspected) all.add(flag);
  all.delete("pinned");
  if (signals.bin) all.add("cli");
  if (signals.isTemplate) all.add("template");
  if (isPinned) all.add("pinned");

  return uniqueSorted(all);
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

  let unexpectedRemovals = 0;

  for (const decision of decisions) {
    const { draft, entity, exclusion, isCovered, section, verdict } = decision;
    const [prior] = draft.group.priors;
    const wasRendered = prior !== undefined && isRendered(prior);
    const isNowRendered = entity !== undefined && isRendered(entity);
    const { title, url } = entity ?? prior ?? draft.profile;
    const entry = { id: draft.group.id, title, url };

    if (wasRendered && verdict.result === "unknown") report.unverified += 1;
    const isInTriage = section === null || isCovered || exclusion !== undefined;
    if (entity?.status === "candidate" && isInTriage) {
      report.triage.push({
        ...entry,
        reason: isCovered
          ? "already linked in the README template"
          : (exclusion ?? "no rule matches"),
      });
    }

    if (isNowRendered && !wasRendered) {
      report.added.push({ ...entry, section: entity.section ?? "" });
    } else if (wasRendered && !isNowRendered) {
      report.removed.push({ ...entry, reason: getRemovalReason(decision) });
      if (!draft.isEntryRejected) unexpectedRemovals += 1;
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
    isSafe: unexpectedRemovals <= listedCount * MAX_REMOVED_SHARE,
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
}

interface JudgeOptions extends UpdateOptions {
  degraded: Set<string>;
  getFacts: FactLookup;
  previousSources: Map<string, string[]>;
}

interface Judgement {
  draft: Draft;
  isFrozen: boolean;
  knownSources: string[];
  signals: Signals;
  sources: string[];
  status: Status;
  verdict: Verdict;
}

interface FlagOptions {
  config: AwesomeConfig;
  flags: Flag[];
  inspected: Flag[];
  isPinned: boolean;
  signals: Signals;
}

interface Decision {
  classification: string;
  draft: Draft;
  entity: StateEntity | undefined;
  /** Why the topic or the inspection keeps the project out. */
  exclusion: string | undefined;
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
