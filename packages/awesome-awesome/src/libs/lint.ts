import { relative } from "node:path";
import process from "node:process";
import awesomeLint from "awesome-lint/index.js";
import config from "awesome-lint/config.js";

// Asks the GitHub API about the repository of the list.
const ONLINE_RULE = "remark-lint:awesome-github";

/** Returns the errors awesome-lint finds. Its warnings, such as spelling, are ignored. */
export async function lintReadme(
  path: string,
  { isOffline }: { isOffline: boolean }
): Promise<string[]> {
  const files = await awesomeLint({
    config: isOffline
      ? config.filter((plugin) => getRuleName(plugin) !== ONLINE_RULE)
      : config,
    filename: relative(process.cwd(), path).replace(/[!()*+?[\]{}]/g, "\\$&"),
  });

  return files.flatMap(({ messages }) =>
    messages
      .filter(({ fatal }) => fatal)
      .map(
        ({ line, reason }) =>
          `${line === undefined ? "" : `line ${line}: `}${reason}`
      )
  );
}

function getRuleName(plugin: unknown) {
  const rule: unknown = Array.isArray(plugin) ? plugin[0] : plugin;
  return typeof rule === "function" ? rule.name : undefined;
}
