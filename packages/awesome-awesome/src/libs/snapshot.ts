import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { Clients } from "./commands.ts";
import { throwAwesomeError } from "./error.ts";
import { getReferenceKey } from "./github.ts";
import { compareCodePoints } from "./sort.ts";
import type { Inspection, Lookup, Repository } from "./types.ts";

const FILES = [
  "crates",
  "files",
  "inspections",
  "packages",
  "pages",
  "paths",
  "repositories",
  "repository-names",
  "responses",
  "searches",
  "settings",
  "urls",
] as const;

const MISSING = { kind: "unknown", reason: "not in the snapshot" } as const;

/**
 * Answers every question from recorded files. While recording, missing answers come from the real clients and are added.
 * Inconclusive answers are never recorded.
 */
export async function openSnapshot(
  directory: string,
  clients: Clients | undefined
): Promise<Snapshot> {
  const records = await readRecords(directory);

  async function answer<T extends { kind: string }>(
    name: SnapshotFile,
    key: string,
    ask: (() => Promise<T>) | undefined
  ): Promise<T | typeof MISSING> {
    const record = records[name];
    if (Object.hasOwn(record, key)) return record[key] as T;
    if (!ask) return MISSING;

    const result = await ask();
    if (result.kind !== "unknown") record[key] = result;
    return result;
  }

  async function answerAll<T extends { kind: string }>(
    name: SnapshotFile,
    keys: string[],
    ask: ((keys: string[]) => Promise<Map<string, T>>) | undefined
  ): Promise<Map<string, T | typeof MISSING>> {
    const record = records[name];
    const missing = keys.filter((key) => !Object.hasOwn(record, key));
    const asked =
      ask && missing.length > 0 ? await ask(missing) : new Map<string, T>();
    for (const [key, result] of asked) {
      if (result.kind !== "unknown") record[key] = result;
    }

    return new Map(
      keys.map((key) => [
        key,
        (record[key] as T | undefined) ?? asked.get(key) ?? MISSING,
      ])
    );
  }

  const { settings } = records;
  if (clients) settings["isAnonymous"] = clients.lookups.isAnonymous ?? false;

  const lookups: Clients["lookups"] = {
    isAnonymous: settings["isAnonymous"] === true,
    crates: (names) => answerAll("crates", names, clients?.lookups.crates),
    packages: (names) =>
      answerAll("packages", names, clients?.lookups.packages),
    pages: (urls) => answerAll("pages", urls, clients?.lookups.pages),
    async paths(paths) {
      const byKey = new Map(
        paths.map((path) => [`${path.nodeId}/${path.path}`, path])
      );
      return answerAll(
        "paths",
        [...byKey.keys()],
        clients &&
          ((keys) =>
            clients.lookups.paths(keys.flatMap((key) => byKey.get(key) ?? [])))
      );
    },
    async repositories(references) {
      const byKey = new Map(
        references.map((reference) => [getReferenceKey(reference), reference])
      );
      const { repositories, "repository-names": names } = records;
      const find = (key: string) => {
        const id = names[key];
        return typeof id === "string" ? repositories[id] : id;
      };

      const missing = [...byKey].filter(([key]) => find(key) === undefined);
      const asked =
        clients && missing.length > 0
          ? await clients.lookups.repositories(
              missing.map(([, reference]) => reference)
            )
          : new Map<string, RepositoryAnswer>();
      for (const [key, result] of asked) {
        if (result.kind === "unknown") continue;
        if (result.kind === "ok") {
          const id = String(result.value.id);
          repositories[id] = result;
          names[id] = id;
          names[result.value.nodeId] = id;
          names[key] = id;
        } else {
          names[key] = result;
        }
      }

      return new Map(
        [...byKey.keys()].map((key) => [
          key,
          (find(key) as RepositoryAnswer | undefined) ??
            asked.get(key) ??
            MISSING,
        ])
      );
    },
    urls: (urls) => answerAll("urls", urls, clients?.lookups.urls),
  };

  const http: Clients["http"] = {
    request: (url, options = {}) =>
      answer(
        "responses",
        [options.method ?? "GET", url, options.body].filter(Boolean).join(" "),
        clients && (() => clients.http.request(url, options))
      ),
  };

  return {
    clients: {
      context: {
        git: {
          async readFiles(options) {
            const { paths, ref, repository } = options;
            const key = [repository, ref, ...paths].filter(Boolean).join(" ");
            const result = await answer(
              "files",
              key,
              clients &&
                (async () => ({
                  files: Object.fromEntries(
                    await clients.context.git.readFiles(options)
                  ),
                  kind: "ok" as const,
                }))
            );
            if (result.kind === "unknown") throw new Error(MISSING.reason);
            return new Map(Object.entries(result.files));
          },
        },
        github: {
          findPaths: lookups.paths,
          findRepositories: lookups.repositories,
          async searchRepositories(query, now) {
            let degraded: string | undefined = MISSING.reason;
            const result = await answer(
              "searches",
              query,
              clients &&
                (async () => {
                  const search =
                    await clients.context.github.searchRepositories(query, now);
                  degraded = search.degraded;
                  return degraded === undefined
                    ? { kind: "ok" as const, ...search }
                    : { kind: "unknown" as const, reason: degraded };
                })
            );
            return result.kind === "ok"
              ? { repositories: result.repositories }
              : { degraded: degraded ?? result.reason, repositories: [] };
          },
        },
        http,
      },
      http,
      lookups,
    },
    /** Records results instead of the pages behind them, which are too large to keep. */
    wrapInspection: (inspection) => ({
      flags: inspection.flags,
      inspect: (project) =>
        answer(
          "inspections",
          project.id,
          clients && (() => inspection.inspect(project, { http: clients.http }))
        ),
    }),
    async save() {
      if (!clients) return;

      await mkdir(directory, { recursive: true });
      await Promise.all(
        FILES.map((name) =>
          writeFile(getPath(directory, name), serialize(records[name]))
        )
      );
    },
  };
}

async function readRecords(directory: string): Promise<Records> {
  const entries = await Promise.all(
    FILES.map(async (name) => [name, await readRecord(directory, name)])
  );
  return Object.fromEntries(entries) as Records;
}

async function readRecord(directory: string, name: SnapshotFile) {
  let json: string;
  try {
    json = await readFile(getPath(directory, name), "utf8");
  } catch {
    return {};
  }

  try {
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return throwAwesomeError(`\`${name}.json\` of the snapshot is broken.`);
  }
}

function getPath(directory: string, name: SnapshotFile) {
  return join(directory, `${name}.json`);
}

function serialize(record: Record<string, unknown>) {
  const entries = Object.entries(record).sort(([a], [b]) =>
    compareCodePoints(a, b)
  );
  // One line per answer keeps large snapshots readable in a diff.
  const lines = entries.map(
    ([key, value]) => `  ${JSON.stringify(key)}: ${JSON.stringify(value)}`
  );
  return lines.length === 0 ? "{}\n" : `{\n${lines.join(",\n")}\n}\n`;
}

type SnapshotFile = (typeof FILES)[number];
type Records = Record<SnapshotFile, Record<string, unknown>>;
type RepositoryAnswer = Lookup<Repository>;

export interface Snapshot {
  clients: Clients;
  save(): Promise<void>;
  wrapInspection(inspection: Inspection): Inspection;
}
