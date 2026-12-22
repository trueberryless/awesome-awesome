import { compareCodePoints, uniqueSorted } from "./sort.ts";
import type { StateEntity } from "./state.ts";
import type { Lookup, Repository, SourceItem } from "./types.ts";
import { getGitHubUrl, parseGitHubKey, toKey } from "./url.ts";

const GH_PATH_RE = /^(gh:\d+)\/(.+)$/;
const GH_ROOT_RE = /^gh:\d+$/;
const KIND_ORDER = ["gh", "npm", "crates", "atstore", "url"];
const STATUS_ORDER = ["rejected", "listed", "missing", "candidate"];

/** Merges items that link to each other and matches them with the entities of the state. */
export function resolveGroups(
  items: DiscoveredItem[],
  state: StateEntity[],
  resolver: Resolver
): Group[] {
  const collapse = createCollapse(items, state, resolver);
  const sets = new DisjointSets();
  const owned = items
    .map((item) => ({ item, ...collapse(resolver.getItemKeys(item)) }))
    .filter(({ strong }) => strong.length > 0);

  for (const { strong } of owned) {
    for (const key of strong) sets.union(strong[0] ?? key, key);
  }
  mergeWeakLinks(sets, owned);

  const groups = new Map<string, Draft>();
  for (const { item, strong } of owned) {
    const root = sets.find(strong[0] ?? "");
    const group = groups.get(root) ?? createDraft();
    group.items.push(item);
    for (const key of strong) group.keys.add(key);
    groups.set(root, group);
  }

  return finalizeGroups(
    assignState([...groups.values()], state, resolver),
    resolver
  );
}

export function createResolver(
  repositories: Map<string, Lookup<Repository>>,
  state: StateEntity[]
): Resolver {
  const known = new Map<string, string>();
  const byId = new Map<number, Repository>();

  for (const lookup of repositories.values()) {
    if (lookup.kind === "ok") byId.set(lookup.value.id, lookup.value);
  }
  for (const entity of state) {
    const key = toKey(entity.url);
    if (key) known.set(key, entity.id);
  }
  for (const { aliases, id } of state) {
    for (const alias of aliases) known.set(alias, id);
  }

  function resolve(reference: string): ResolvedKey | undefined {
    const key = toKey(reference);
    if (!key) return undefined;

    const github = parseGitHubKey(key);
    if (!github) return { key, kind: "ok" };

    const lookup = repositories.get(
      getRepositoryName(github.owner, github.name)
    );
    if (lookup?.kind === "ok") {
      return {
        key: withPath(`gh:${lookup.value.id}`, github.path),
        kind: "ok",
      };
    }

    // Without an answer from the API, the state remembers which repository the URL belongs to.
    const root = known.get(toKey(getGitHubUrl({ ...github, path: "" })) ?? "");
    const stateId =
      known.get(key) ??
      (root && GH_ROOT_RE.test(root) ? withPath(root, github.path) : undefined);

    return {
      key: stateId ?? key,
      kind: lookup?.kind ?? "unknown",
      isUnidentified: stateId === undefined,
    };
  }

  function getItemKeys(item: DiscoveredItem): ItemKeys {
    const own = [item.id, item.url].flatMap((reference) => {
      const resolved = reference ? resolve(reference) : undefined;
      return resolved ? [resolved.key] : [];
    });
    const linked = (item.links ?? []).flatMap((link) => {
      const resolved = resolve(link);
      if (!resolved) return [];

      const isDead = resolved.kind === "gone" && resolved.isUnidentified;
      return isDead ? [] : [resolved.key];
    });

    const homepages = own.flatMap((key) => {
      const id = GH_ROOT_RE.test(key) ? getRepositoryId(key) : undefined;
      const homepage = id === undefined ? undefined : byId.get(id)?.homepage;
      return (homepage && toKey(homepage)) || [];
    });

    const isWeak = (key: string) =>
      key.startsWith("url:") && !parseGitHubKey(key);
    const strong = new Set([...own, ...linked.filter((key) => !isWeak(key))]);

    return {
      strong: [...strong].filter((key) => !hasPathIn(key, strong)),
      weak: [...linked, ...homepages].filter(
        (key) => isWeak(key) && !strong.has(key)
      ),
    };
  }

  return { byId, getItemKeys, resolve };
}

export function getRepositoryName(owner: string, name: string): string {
  return `${owner}/${name}`.toLowerCase();
}

export function getRepositoryId(id: string): number | undefined {
  const match = /^gh:(\d+)(?:\/|$)/.exec(id);
  return match ? Number(match[1]) : undefined;
}

export function getRepositoryPath(id: string): string {
  return GH_PATH_RE.exec(id)?.[2] ?? "";
}

/**
 * A package in a monorepo is the same project as the repository when it is the only package any source found there. The
 * state keeps earlier decisions stable.
 */
function createCollapse(
  items: DiscoveredItem[],
  state: StateEntity[],
  resolver: Resolver
) {
  const stateIds = new Set(state.map(({ id }) => id));
  const aliases = new Map(
    state.flatMap(({ aliases, id }) => aliases.map((alias) => [alias, id]))
  );
  const strong = new Set(
    items.flatMap((item) => resolver.getItemKeys(item).strong)
  );
  const paths = Map.groupBy(
    [...strong].filter((key) => GH_PATH_RE.test(key)),
    (key) => getRoot(key)
  );

  function shouldCollapse(path: string, keys: string[]) {
    const root = getRoot(path);
    if (stateIds.has(root) && stateIds.has(path)) return false;
    if (keys.some((key) => aliases.get(key) === root)) return true;

    const isRootClaimed = strong.has(root) || stateIds.has(root);
    return isRootClaimed && paths.get(root)?.length === 1;
  }

  return ({ strong, weak }: ItemKeys): ItemKeys => ({
    strong: strong.flatMap((key) =>
      GH_PATH_RE.test(key) && shouldCollapse(key, strong)
        ? [getRoot(key), key]
        : [key]
    ),
    weak,
  });
}

/** A shared homepage only identifies an entity when a single one links to it. */
function mergeWeakLinks(sets: DisjointSets, owned: ItemKeys[]) {
  const linkedBy = new Map<string, Set<string>>();

  for (const { strong, weak } of owned) {
    for (const key of weak) {
      if (!sets.has(key)) continue;
      const roots = linkedBy.get(key) ?? new Set();
      linkedBy.set(key, roots.add(sets.find(strong[0] ?? "")));
    }
  }

  for (const [key, [root, ...others]] of linkedBy) {
    if (root && others.length === 0) sets.union(root, key);
  }
}

function assignState(
  groups: Draft[],
  state: StateEntity[],
  resolver: Resolver
) {
  const byKey = new Map<string, Draft>();
  for (const group of groups) {
    for (const key of group.keys) byKey.set(key, group);
  }

  const entities = state.toSorted((a, b) => compareCodePoints(a.id, b.id));
  const unmatched: StateEntity[] = [];

  for (const entity of entities) {
    const id = resolver.resolve(entity.id)?.key ?? entity.id;
    const group = byKey.get(entity.id) ?? byKey.get(id);
    if (group) {
      group.priors.push(entity);
    } else {
      unmatched.push(entity);
    }
  }

  for (const entity of unmatched) {
    const id = resolver.resolve(entity.id)?.key ?? entity.id;
    const urlKey = resolver.resolve(entity.url)?.key;
    const match = [id, ...uniqueSorted(entity.aliases), urlKey].find(
      (key) => key !== undefined && byKey.has(key)
    );
    const existing = match === undefined ? undefined : byKey.get(match);
    if (existing) {
      existing.priors.push(entity);
      continue;
    }

    const group = createDraft();
    group.keys.add(id);
    group.priors.push(entity);
    groups.push(group);
    byKey.set(id, group);
    byKey.set(entity.id, group);
  }

  return groups;
}

function finalizeGroups(drafts: Draft[], resolver: Resolver): Group[] {
  const claimed = new Set(drafts.flatMap(({ keys }) => [...keys]));

  const groups = drafts.map(({ items, keys, priors }) => {
    const id = pickId(keys, priors);
    const inherited = priors
      .flatMap((prior) => [prior.id, ...prior.aliases])
      .filter((key) => !claimed.has(key));

    return {
      aliases: uniqueSorted([...keys, ...inherited]).filter(
        (key) => key !== id
      ),
      id,
      items: items.toSorted(compareItems),
      priors: priors.toSorted(comparePriors),
      repository: resolver.byId.get(getRepositoryId(id) ?? Number.NaN),
      unidentified: [...keys]
        .filter((key) => parseGitHubKey(key))
        .map((key) => resolver.resolve(key)?.kind ?? "unknown"),
    };
  });

  return dropSharedAliases(groups).toSorted((a, b) =>
    compareCodePoints(a.id, b.id)
  );
}

/** Two groups can inherit the same alias from one state entity's history. */
function dropSharedAliases(groups: Group[]) {
  const seen = new Set(groups.map(({ id }) => id));

  return groups
    .toSorted((a, b) => compareCodePoints(a.id, b.id))
    .map((group) => ({
      ...group,
      aliases: group.aliases.filter((alias) => {
        if (seen.has(alias)) return false;
        seen.add(alias);
        return true;
      }),
    }));
}

function pickId(keys: Set<string>, priors: StateEntity[]) {
  const priorIds = new Set(priors.map(({ id }) => id));
  const getOrder = (key: string) => [
    KIND_ORDER.indexOf(key.split(":", 1)[0] ?? ""),
    keys.has(key) ? 0 : 1,
    priorIds.has(key) ? 0 : 1,
    GH_PATH_RE.test(key) ? 1 : 0,
  ];

  const [id = ""] = [...new Set([...keys, ...priorIds])].sort((a, b) => {
    const right = getOrder(b);
    const difference = getOrder(a)
      .map((order, index) => order - (right[index] ?? 0))
      .find((order) => order !== 0);
    return difference ?? compareCodePoints(a, b);
  });

  return id;
}

function compareItems(a: DiscoveredItem, b: DiscoveredItem) {
  const toText = (item: DiscoveredItem) =>
    [item.id, item.url, item.section, item.title, item.description].join("\n");

  return a.priority - b.priority || compareCodePoints(toText(a), toText(b));
}

function comparePriors(a: StateEntity, b: StateEntity) {
  return (
    STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) ||
    compareCodePoints(a.id, b.id)
  );
}

function createDraft(): Draft {
  return { items: [], keys: new Set(), priors: [] };
}

function getRoot(key: string) {
  return GH_PATH_RE.exec(key)?.[1] ?? key;
}

function hasPathIn(key: string, keys: Set<string>) {
  if (!GH_ROOT_RE.test(key)) return false;
  return [...keys].some((other) => other !== key && getRoot(other) === key);
}

function withPath(root: string, path: string) {
  return path ? `${root}/${path}` : root;
}

class DisjointSets {
  readonly #parents = new Map<string, string>();

  find(key: string): string {
    const parent = this.#parents.get(key) ?? key;
    if (parent === key) return key;

    const root = this.find(parent);
    this.#parents.set(key, root);
    return root;
  }

  has(key: string) {
    return this.#parents.has(key);
  }

  union(a: string, b: string) {
    for (const key of [a, b]) {
      if (!this.#parents.has(key)) this.#parents.set(key, key);
    }
    this.#parents.set(this.find(b), this.find(a));
  }
}

export interface DiscoveredItem extends SourceItem {
  /** Index of the source in the config, the lowest one wins conflicts. */
  priority: number;
  source: string;
}

export interface Group {
  aliases: string[];
  id: string;
  items: DiscoveredItem[];
  /** State entities the group continues, the most relevant one first. */
  priors: StateEntity[];
  repository?: Repository | undefined;
  /** What GitHub said about repository URLs nobody knows the id of. */
  unidentified: ResolvedKey["kind"][];
}

export interface Resolver {
  byId: Map<number, Repository>;
  getItemKeys(item: DiscoveredItem): ItemKeys;
  resolve(reference: string): ResolvedKey | undefined;
}

export interface ResolvedKey {
  /** Whether neither the API nor the state knows the repository. */
  isUnidentified?: boolean;
  key: string;
  kind: "gone" | "ok" | "unknown";
}

interface Draft {
  items: DiscoveredItem[];
  keys: Set<string>;
  priors: StateEntity[];
}

interface ItemKeys {
  strong: string[];
  weak: string[];
}
