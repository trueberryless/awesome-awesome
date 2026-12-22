import type { AwesomeConfig } from "./config.ts";
import { getSectionPaths } from "./config.ts";
import { isRendered, serializeState, type StateEntity } from "./state.ts";
import { toKey } from "./url.ts";

/** Finds violations a schema can't express. */
export function checkState(
  state: StateEntity[],
  json: string,
  config: AwesomeConfig
): string[] {
  const problems: string[] = [];
  const sections = getSectionPaths(config);
  const owners = new Map<string, string>();
  const urls = new Map<string | undefined, string>();

  if (serializeState(state) !== json) {
    problems.push("The state isn't sorted or formatted by `awesome update`.");
  }

  for (const entity of state) {
    const { aliases, id, section, since, status, url } = entity;

    for (const key of [id, ...aliases]) {
      const owner = owners.get(key);
      if (owner !== undefined) {
        problems.push(`\`${key}\` belongs to \`${owner}\` and \`${id}\`.`);
      }
      owners.set(key, id);
    }
    if (!since[status]) {
      problems.push(`\`${id}\` is ${status} without a date.`);
    }
    if (!isRendered(entity)) continue;

    if (section === null || !sections.includes(section)) {
      problems.push(`\`${id}\` is in the unknown section \`${section}\`.`);
    }
    const key = toKey(url);
    if (urls.has(key)) {
      problems.push(`\`${id}\` and \`${urls.get(key)}\` share ${url}.`);
    }
    urls.set(key, id);
  }

  return problems;
}
