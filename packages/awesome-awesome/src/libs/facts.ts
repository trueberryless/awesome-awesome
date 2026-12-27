import { CURATED_SOURCE } from "./config.ts";
import type { Curated, Override } from "./curated.ts";
import {
  type Curation,
  type Profile,
  createCuration,
  describeGroup,
  getDecidingItems,
  getPackageNames,
  mergePackageStatuses,
  mergeSignals,
  mergeStatuses,
  needsLiveCheck,
  toStatus,
} from "./entity.ts";
import {
  type DiscoveredItem,
  type Group,
  type Resolver,
  getRepositoryId,
  getRepositoryPath,
  resolveGroups,
} from "./identity.ts";
import { type RepositoryIndex, resolveRepositories } from "./repositories.ts";
import { uniqueSorted } from "./sort.ts";
import type { StateEntity } from "./state.ts";
import type { Lookup, Lookups, Package, Signals, Status } from "./types.ts";
import { parseGitHubUrl, toKey } from "./url.ts";

/** Turns items into entities and asks their hosts about them. */
export async function gatherEntities({
  curated,
  items,
  lookups,
  references = [],
  state,
}: GatherOptions): Promise<Gathered> {
  const { overrides, rejects } = curated;
  const index = await resolveRepositories({
    items,
    lookups,
    references: [
      ...Object.keys(overrides),
      ...rejects.map(({ id }) => id),
      ...references,
    ],
    state,
  });
  const curate = createCuration(curated, index.resolver);
  const drafts = await describeBareDrafts(
    resolveGroups(items, state, index.resolver).map((group) =>
      createDraft(group, curate, index.resolver)
    ),
    lookups
  );
  const getFacts = await lookUpFacts(
    drafts.filter(({ rejection }) => rejection === undefined),
    lookups,
    index
  );

  return { drafts, getFacts, resolver: index.resolver };
}

function createDraft(
  group: Group,
  curate: Curation,
  resolver: Resolver
): Draft {
  const urls = [
    ...group.items.flatMap(({ url }) => url ?? []),
    ...group.priors.map(({ url }) => url),
  ];
  const keys = uniqueSorted([
    group.id,
    ...group.aliases,
    ...urls.flatMap((url) => resolver.resolve(url)?.key ?? []),
  ]);
  const { isPinned, override, rejection } = curate(keys);
  const isEntryRejected = group.priors.some(
    ({ aliases, id, url }) =>
      curate([id, ...aliases, resolver.resolve(url)?.key ?? id]).rejection !==
      undefined
  );

  return {
    group,
    isEntryRejected,
    isPinned,
    keys,
    override,
    profile: describeGroup(group, override),
    rejection,
  };
}

/** Nothing but the page itself describes an entity that only `data/curated.yaml` mentions. */
async function describeBareDrafts(
  drafts: Draft[],
  lookups: Lookups
): Promise<Draft[]> {
  const isBare = ({ group, override, profile, rejection }: Draft) =>
    rejection === undefined &&
    group.repository === undefined &&
    group.items.length > 0 &&
    group.items.every(({ source }) => source === CURATED_SOURCE) &&
    !(override.title && override.description) &&
    (lookups.isAnonymous || !parseGitHubUrl(profile.url));
  const urls = drafts.filter(isBare).map(({ profile }) => profile.url);
  const pages = await lookups.pages(uniqueSorted(urls));

  return drafts.map((draft) => {
    if (!isBare(draft)) return draft;

    const { group, override, profile } = draft;
    const page = pages.get(profile.url);
    // Without an answer, the entry keeps what it says.
    const texts = page?.kind === "ok" ? page.value : group.priors[0];
    if (!texts) return draft;

    const { description, title } = texts;
    const items = group.items.map((item) => ({ ...item, description, title }));
    const described = { ...group, items };
    return {
      ...draft,
      group: described,
      profile: describeGroup(described, override),
    };
  });
}

async function lookUpFacts(
  drafts: Draft[],
  lookups: Lookups,
  index: RepositoryIndex
): Promise<FactLookup> {
  const paths = drafts.flatMap(({ group: { id, repository } }) => {
    const path = getRepositoryPath(id);
    return path && repository ? [{ nodeId: repository.nodeId, path }] : [];
  });
  const getNames = (kind: "crates" | "npm") =>
    uniqueSorted(
      drafts.flatMap(({ group }) =>
        getPackageNames(group, kind).filter(
          (name) => !getItemStatus(group, `${kind}:${name}`)
        )
      )
    );
  const { isAnonymous = false } = lookups;
  const isChecked = ({ group, profile }: Draft) =>
    needsLiveCheck(profile.url)
      ? !group.items.some((item) => answersFor(item, profile.url))
      : isAnonymous && parseGitHubUrl(profile.url) !== undefined;
  const urls = drafts.filter(isChecked).map(({ profile }) => profile.url);

  const [crates, npm, pathStatuses, urlStatuses] = await Promise.all([
    lookups.crates(getNames("crates")),
    lookups.packages(getNames("npm")),
    lookups.paths(paths),
    lookups.urls(uniqueSorted(urls)),
  ]);

  return (draft) => {
    const { group, profile } = draft;
    const registries = [
      { kind: "crates", results: crates },
      { kind: "npm", results: npm },
    ] as const;
    const found = registries.flatMap(({ kind, results }) =>
      getPackageNames(group, kind).map((name) => ({
        id: `${kind}:${name}`,
        lookup: results.get(name),
      }))
    );
    const deciding = getDecidingItems(group);
    const packages = found.filter(
      (entry) =>
        entry.id === group.id || deciding.some(({ id }) => id === entry.id)
    );

    return {
      signals: mergeSignals(
        group,
        found.flatMap(({ lookup }) =>
          lookup?.kind === "ok" ? [lookup.value] : []
        )
      ),
      status: mergeStatuses([
        ...(isAnonymous
          ? []
          : getRepositoryStatuses(group, index, pathStatuses)),
        mergePackageStatuses(
          packages.map(
            ({ id, lookup }) =>
              getItemStatus(group, id) ?? getPackageStatus(lookup)
          )
        ),
        ...deciding.flatMap(({ id, status }) =>
          status && !packages.some((entry) => entry.id === id) ? [status] : []
        ),
        ...(isChecked(draft)
          ? [
              urlStatuses.get(profile.url) ?? {
                kind: "unknown" as const,
                reason: "not checked",
              },
            ]
          : []),
      ]),
    };
  };
}

/** A source that knows the status of a page saves a request to it. */
function answersFor({ status, url }: DiscoveredItem, page: string) {
  return (
    status !== undefined && url !== undefined && toKey(url) === toKey(page)
  );
}

function getRepositoryStatuses(
  { id, repository, unidentified }: Group,
  index: RepositoryIndex,
  paths: Map<string, Status>
): Status[] {
  const repositoryId = getRepositoryId(id);
  const path = getRepositoryPath(id);
  const statuses = unidentified.map((kind): Status =>
    kind === "gone"
      ? { kind, reason: "repository not found" }
      : { kind: "unknown", reason: "repository not resolved" }
  );

  if (repositoryId !== undefined) {
    statuses.push(index.getStatus(repositoryId));
  }
  if (path && repository) {
    statuses.push(
      paths.get(`${repository.nodeId}/${path}`) ?? {
        kind: "unknown",
        reason: "path not checked",
      }
    );
  }

  return statuses;
}

function getItemStatus({ items }: Group, id: string) {
  return items.find((item) => item.id === id && item.status)?.status;
}

function getPackageStatus(lookup: Lookup<Package> | undefined) {
  return lookup?.kind === "ok" ? lookup.value.status : toStatus(lookup);
}

export interface Draft {
  group: Group;
  /** Whether a reject means the stored entry, and not only something that links to it. */
  isEntryRejected: boolean;
  isPinned: boolean;
  /** Every key humans can use to refer to the entity. */
  keys: string[];
  override: Override;
  profile: Profile;
  rejection: string | undefined;
}

export interface Facts {
  signals: Signals;
  status: Status;
}

export type FactLookup = (draft: Draft) => Facts;

interface GatherOptions {
  curated: Curated;
  items: DiscoveredItem[];
  lookups: Lookups;
  /** Links and ids to resolve in addition to the items. */
  references?: string[];
  state: StateEntity[];
}

interface Gathered {
  drafts: Draft[];
  getFacts: FactLookup;
  resolver: Resolver;
}
