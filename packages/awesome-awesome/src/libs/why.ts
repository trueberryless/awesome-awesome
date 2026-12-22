import type { Curated } from "./curated.ts";
import type { Run } from "./run.ts";
import type { StateEntity } from "./state.ts";
import { toKey } from "./url.ts";

/** Explains an entity from the state and the last update, without asking any host. */
export function explainEntity(
  reference: string,
  { curated, run, state }: WhyOptions
): string | undefined {
  const key = toKey(reference) ?? reference;
  const matches = (entity: Pick<StateEntity, "aliases" | "id" | "url">) =>
    entity.id === key ||
    entity.aliases.includes(key) ||
    toKey(entity.url) === key;

  const entity = state.find(matches);
  const seen = run?.entities.find(
    entity ? ({ id }) => id === entity.id : matches
  );
  const known = entity ?? seen;
  if (!known) return undefined;

  const keys = new Set([known.id, ...known.aliases, toKey(known.url), key]);
  const isMeant = (id: string) => keys.has(toKey(id));
  const rejection = curated.rejects.find(({ id }) => isMeant(id));

  const lines: [string, string | undefined][] = [
    ["id", known.id],
    ["aliases", known.aliases.join(", ")],
    ["url", known.url],
    ["status", entity ? formatStatus(entity) : "not in the state"],
    ["rejected", rejection?.reason],
    ["pinned", curated.pinned.some(isMeant) ? "yes" : undefined],
    ["section", formatSection(entity ?? seen, seen?.classification)],
    [
      "qualifies",
      seen
        ? [
            { in: "yes", out: "no", unknown: "unknown" }[seen.result],
            seen.reason,
          ]
            .filter(Boolean)
            .join(", ")
        : "unknown, run `awesome update` first",
    ],
    ["sources", seen?.sources.join(", ")],
    ...Object.entries(seen?.signals ?? {}).map(
      ([name, value]): [string, string] => [name, String(value)]
    ),
  ];

  return [
    known.title,
    ...lines.flatMap(([name, value]) => (value ? [`  ${name}: ${value}`] : [])),
    "",
  ].join("\n");
}

function formatStatus({ since, status }: StateEntity) {
  return `${status} since ${since[status]}`;
}

function formatSection(
  entity: { section: string | null } | undefined,
  classification: string | undefined
) {
  const section = entity?.section ?? "none";
  return classification ? `${section}, ${classification}` : section;
}

interface WhyOptions {
  curated: Curated;
  run: Run | undefined;
  state: StateEntity[];
}
