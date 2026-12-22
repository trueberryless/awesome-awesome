import {
  createResolver,
  getRepositoryId,
  getRepositoryName,
  type DiscoveredItem,
  type Resolver,
} from "./identity.ts";
import { uniqueSorted } from "./sort.ts";
import type { StateEntity } from "./state.ts";
import type { Lookup, Lookups, Repository, Status } from "./types.ts";
import { parseGitHubKey, toKey } from "./url.ts";

/** Asks GitHub once about every repository that items, the state or humans mention. */
export async function resolveRepositories({
  items,
  lookups,
  references,
  state,
}: ResolveOptions): Promise<RepositoryIndex> {
  const active = state.filter(({ status }) => status !== "rejected");
  const byName = new Map<string, Lookup<Repository>>();
  const byId = new Map<number, Lookup<Repository>>();

  function remember(lookup: Lookup<Repository>) {
    if (lookup.kind !== "ok") return;

    const { id, name, owner } = lookup.value;
    byId.set(id, lookup);
    byName.set(getRepositoryName(owner, name), lookup);
  }

  const nodeIds = uniqueSorted(items.flatMap(({ nodeId }) => nodeId ?? []));
  const nodes = await lookups.repositories(
    nodeIds.map((nodeId) => ({ nodeId }))
  );
  for (const { id, nodeId } of items) {
    const lookup = nodeId ? nodes.get(nodeId) : undefined;
    const repositoryId = getRepositoryId(id ?? "");
    if (!lookup || repositoryId === undefined) continue;
    byId.set(repositoryId, lookup);
    remember(lookup);
  }

  const urls = [
    ...items.flatMap(({ id, links = [], url }) => [id, url, ...links]),
    ...active.flatMap(({ id, url }) => [id, url]),
    ...references,
  ];
  const names = uniqueSorted(
    urls.flatMap((url) => {
      const github = parseGitHubKey(toKey(url ?? "") ?? "");
      return github ? [getRepositoryName(github.owner, github.name)] : [];
    })
  ).filter((name) => !byName.has(name));
  const named = await lookups.repositories(
    names.map((fullName) => {
      const [owner = "", name = ""] = fullName.split("/");
      return { name, owner };
    })
  );
  for (const [name, lookup] of named) {
    byName.set(name, lookup);
    remember(lookup);
  }

  // Names can be reused or gone after a transfer, ids can't.
  const isAnswered = ({ url }: StateEntity) => {
    const github = parseGitHubKey(toKey(url) ?? "");
    const name = github && getRepositoryName(github.owner, github.name);
    return !name || byName.get(name)?.kind !== "unknown";
  };
  const ids = new Set(
    [
      ...items.map(({ id }) => id ?? ""),
      ...active.filter(isAnswered).map(({ id }) => id),
      ...references,
    ].flatMap((id) => getRepositoryId(id) ?? [])
  );
  const numbered = await lookups.repositories(
    [...ids]
      .filter((id) => !byId.has(id))
      .sort((a, b) => a - b)
      .map((id) => ({ id }))
  );
  for (const [id, lookup] of numbered) {
    byId.set(Number(id), lookup);
    remember(lookup);
  }

  return {
    getStatus(id) {
      const lookup = byId.get(id);
      if (!lookup) return { kind: "unknown", reason: "repository not checked" };
      return lookup.kind === "ok" ? lookup.value.status : lookup;
    },
    resolver: createResolver(byName, state),
  };
}

export interface RepositoryIndex {
  getStatus(id: number): Status;
  resolver: Resolver;
}

interface ResolveOptions {
  items: DiscoveredItem[];
  lookups: Lookups;
  /** Links and ids that can refer to a repository without being an entity. */
  references: string[];
  state: StateEntity[];
}
