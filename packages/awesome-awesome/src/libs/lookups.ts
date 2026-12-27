import { findCrate } from "../adapters/crates.ts";
import { findPackage } from "../adapters/npm.ts";
import { checkUrl } from "./liveness.ts";
import { findPage } from "./page.ts";
import type { GitHubClient, HttpClient, Lookups } from "./types.ts";

export function createLookups(
  http: HttpClient,
  github: GitHubClient,
  { isAnonymous = false }: { isAnonymous?: boolean } = {}
): Lookups {
  return {
    isAnonymous,
    crates: (names) => mapAsync(names, (name) => findCrate(http, name)),
    packages: (names) => mapAsync(names, (name) => findPackage(http, name)),
    pages: (urls) => mapAsync(urls, (url) => findPage(http, url)),
    paths: github.findPaths,
    repositories: github.findRepositories,
    urls: (urls) => mapAsync(urls, (url) => checkUrl(http, url)),
  };
}

async function mapAsync<T>(
  keys: string[],
  load: (key: string) => Promise<T>
): Promise<Map<string, T>> {
  return new Map(
    await Promise.all(keys.map(async (key) => [key, await load(key)] as const))
  );
}
