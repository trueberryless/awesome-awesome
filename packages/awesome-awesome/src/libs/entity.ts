import type { Curated, Override } from "./curated.ts";
import {
  type DiscoveredItem,
  type Group,
  type Resolver,
  getRepositoryId,
  getRepositoryPath,
} from "./identity.ts";
import { compareCodePoints, uniqueSorted } from "./sort.ts";
import type { StateEntity } from "./state.ts";
import { cleanDescription, cleanInline } from "./text.ts";
import type {
  Flag,
  Lookup,
  Package,
  Repository,
  Signals,
  Status,
} from "./types.ts";
import { getGitHubUrl, normalizeUrl, parseGitHubUrl, toKey } from "./url.ts";

const PACKAGE_ID_RE = /^(crates|npm):(.+)$/;

const EMPTY_SIGNALS: Signals = {
  bin: false,
  isTemplate: false,
  keywords: [],
  languages: [],
  names: [],
  peerDependencies: [],
  topics: [],
};

/** Merges everything the sources and humans know about an entity. */
export function describeGroup(group: Group, override: Override): Profile {
  const { items, priors } = group;
  const imported = findImported(group);
  const stored = imported ?? (items.length === 0 ? priors[0] : undefined);
  if (!stored) return describeItems(group, override);

  const { description, title } = applyOverride(stored, override);
  return {
    description:
      description ||
      (imported
        ? describeItems(group, { ...override, title }).description
        : ""),
    flags: items.length === 0 ? stored.flags : getFlags(items),
    title,
    url: getStoredUrl(group, stored.url),
  };
}

function describeItems(group: Group, override: Override): Profile {
  const { id, items, priors, repository } = group;
  const [prior] = priors;
  const packages = new Set(items.map(getPackageName).filter(Boolean));
  // One of several packages can't speak for the whole repository, and neither can one that only links to it.
  const isRepositorySpeaking =
    items.some(isRepositoryItem) || (packages.size > 1 && repository);
  const speakers = isRepositorySpeaking
    ? items
        .filter((item) => !getPackageName(item))
        .map((item) =>
          isRepositoryItem(item)
            ? {
                ...item,
                description: item.description || repository?.description,
              }
            : item
        )
    : items;

  const title =
    cleanInline(override.title ?? "") ||
    (findText(speakers, ({ title }) => cleanInline(title ?? "")) ??
      repository?.name ??
      findText(items, ({ title }) => cleanInline(title ?? "")) ??
      prior?.title ??
      id.slice(id.indexOf(":") + 1));

  return {
    description:
      findText([override, ...speakers, repository ?? {}], ({ description }) =>
        cleanDescription(description ?? "", title)
      ) ?? "",
    flags: getFlags(items),
    title,
    url: getUrl(group),
  };
}

export function applyOverride<T extends Pick<Profile, "description" | "title">>(
  profile: T,
  override: Override
): Pick<Profile, "description" | "title"> {
  const title = cleanInline(override.title ?? "") || profile.title;
  if (!override.title && !override.description) {
    return { description: profile.description, title };
  }

  return {
    description: cleanDescription(
      override.description ?? profile.description,
      title
    ),
    title,
  };
}

export function mergeSignals(group: Group, packages: Package[]): Signals {
  const { items, repository } = group;
  const all = [
    ...items.map(({ signals }) => signals ?? {}),
    ...packages.map(({ bin, peerDependencies, publishedAt }) => ({
      bin,
      peerDependencies,
      // Registries also touch packages for changes that aren't a release.
      pushedAt: items.length > 0 ? undefined : publishedAt,
    })),
    ...(repository ? [getRepositorySignals(repository)] : []),
  ].map((signals): Signals => ({ ...EMPTY_SIGNALS, ...signals }));

  return {
    bin: all.some(({ bin }) => bin),
    downloads: getMaximum(
      getDecidingItems(group).map(({ signals }) => signals?.downloads)
    ),
    isTemplate: all.some(({ isTemplate }) => isTemplate),
    keywords: uniqueSorted(all.flatMap(({ keywords }) => keywords)),
    languages: uniqueSorted(all.flatMap(({ languages }) => languages)),
    names: uniqueSorted(all.flatMap(({ names }) => names)),
    peerDependencies: uniqueSorted(
      all.flatMap(({ peerDependencies }) => peerDependencies)
    ),
    pushedAt: all
      .flatMap(({ pushedAt }) => (pushedAt ? [toUtcDate(pushedAt)] : []))
      .sort(compareCodePoints)
      .at(-1),
    stars: getMaximum(all.map(({ stars }) => stars)),
    topics: uniqueSorted(all.flatMap(({ topics }) => topics)),
  };
}

/** Anyone can link to a repository, so only a source that returns it, or a human who listed it, decides. */
export function getDecidingItems(group: Group): DiscoveredItem[] {
  const own = group.items.filter(isRepositoryItem);
  const imported = findImported(group);
  const isKnown = imported && parseGitHubUrl(imported.url);
  return own.length > 0 || isKnown ? own : group.items;
}

export function findImported({ priors }: Group): StateEntity | undefined {
  return priors.find(({ imported }) => imported);
}

/** Finds the npm packages or crates whose registry entry decides about the group. */
export function getPackageNames(
  group: Group,
  kind: "crates" | "npm"
): string[] {
  const ids = [group.id, ...group.items.flatMap(({ id }) => id ?? [])];

  return uniqueSorted(
    ids.flatMap((id) => {
      const [, idKind, name] = PACKAGE_ID_RE.exec(id) ?? [];
      return idKind === kind && name ? [name] : [];
    })
  );
}

/** Gone beats unknown, unknown beats ok. */
export function mergeStatuses(statuses: Status[]): Status {
  return (
    statuses.find(({ kind }) => kind === "gone") ??
    statuses.find(({ kind }) => kind === "unknown") ?? { kind: "ok" }
  );
}

/** Several packages of one entity are only gone together. */
export function mergePackageStatuses(statuses: Status[]): Status {
  const alive = statuses.filter(({ kind }) => kind !== "gone");
  return mergeStatuses(alive.length > 0 ? alive : statuses);
}

export function toStatus<T>(lookup: Lookup<T> | undefined): Status {
  if (!lookup) return { kind: "unknown", reason: "not checked" };
  return lookup.kind === "ok" ? { kind: "ok" } : lookup;
}

/** Whether a URL needs a live check, unlike repositories and registries that answer through their APIs. */
export function needsLiveCheck(url: string): boolean {
  return toKey(url)?.startsWith("url:") === true && !parseGitHubUrl(url);
}

export function createCuration(
  { includes, overrides, pinned, rejects }: Curated,
  resolver: Resolver
): Curation {
  const toResolved = (reference: string) =>
    resolver.resolve(reference)?.key ?? reference;
  const pinnedKeys = new Set(pinned.map(toResolved));
  const includedKeys = new Map(
    includes.map(({ url, ...fields }) => [toResolved(url), fields])
  );
  const overrideKeys = new Map(
    Object.entries(overrides).map(([id, fields]) => [toResolved(id), fields])
  );
  const rejectKeys = new Map(
    rejects.map(({ id, reason }) => [toResolved(id), reason])
  );

  return (keys) => {
    const find = <T>(map: Map<string, T>) =>
      keys.map((key) => map.get(key)).find((value) => value !== undefined);

    return {
      isPinned: keys.some((key) => pinnedKeys.has(key)),
      override: { ...find(includedKeys), ...find(overrideKeys) },
      rejection: find(rejectKeys),
    };
  };
}

function getUrl({ id, items, repository }: Group) {
  for (const { url } of items) {
    const key = url && toKey(url);
    if (!key) continue;
    if (parseGitHubUrl(url)) {
      return repository ? getRepositoryUrl(repository, id) : toHttps(url);
    }
    if (key.startsWith("url:")) return toHttps(url);
  }

  if (repository) return getRepositoryUrl(repository, id);
  return getRegistryUrl(id) ?? toHttps(items[0]?.url ?? id);
}

/** Follows renames, but keeps a website the entity is listed with. */
function getStoredUrl({ id, repository }: Group, url: string) {
  return repository && parseGitHubUrl(url)
    ? getRepositoryUrl(repository, id)
    : url;
}

function getRepositoryUrl({ name, owner }: Repository, id: string) {
  const path = getRepositoryId(id) === undefined ? "" : getRepositoryPath(id);
  return getGitHubUrl({ name, owner, path });
}

function getRegistryUrl(id: string) {
  const [, kind, name] = PACKAGE_ID_RE.exec(id) ?? [];
  if (!kind) return undefined;

  return kind === "npm"
    ? `https://npmx.dev/package/${name}`
    : `https://crates.io/crates/${name}`;
}

function toHttps(url: string) {
  return `https://${normalizeUrl(url) ?? url}`;
}

/** A package stays a package, even when its source uses the repository as its URL. */
function isRepositoryItem(item: DiscoveredItem) {
  const { id = "", url = "" } = item;
  return (
    !getPackageName(item) &&
    (getRepositoryId(id) !== undefined || parseGitHubUrl(url) !== undefined)
  );
}

function getPackageName({ id }: DiscoveredItem) {
  return id && PACKAGE_ID_RE.test(id) ? id : undefined;
}

function getFlags(items: DiscoveredItem[]): Flag[] {
  const kinds = new Set(items.map(({ id }) => id?.split(":", 1)[0]));

  return [
    ...items.flatMap(({ flags = [] }) => flags),
    ...(kinds.has("npm") ? (["npm"] as const) : []),
    ...(kinds.has("crates") ? (["crate"] as const) : []),
  ];
}

function getRepositorySignals({
  isTemplate,
  language,
  name,
  pushedAt,
  stars,
  topics,
}: Repository): Partial<Signals> {
  return {
    isTemplate,
    languages: language ? [language] : [],
    names: [name],
    pushedAt,
    stars,
    topics,
  };
}

function findText<T>(values: T[], getText: (value: T) => string) {
  return values.map(getText).find(Boolean);
}

function getMaximum(values: (number | undefined)[]) {
  const numbers = values.filter((value) => value !== undefined);
  return numbers.length > 0 ? Math.max(...numbers) : undefined;
}

function toUtcDate(date: string) {
  return new Date(date).toISOString().slice(0, 10);
}

export interface Profile {
  description: string;
  flags: Flag[];
  title: string;
  url: string;
}

/** Looks up the human decisions about an entity by any of its keys. */
export type Curation = (keys: string[]) => {
  isPinned: boolean;
  override: Override;
  rejection: string | undefined;
};
