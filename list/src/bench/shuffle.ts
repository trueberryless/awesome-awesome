import type { AwesomeUserConfig, Source } from "awesome-awesome";

/** Changes the order of the sources and of their items, which must not change the list. */
export function shuffleSources(config: AwesomeUserConfig): AwesomeUserConfig {
  return {
    ...config,
    sources: shuffle(config.sources ?? []).map((source): Source => ({
      ...source,
      async discover(context) {
        const result = await source.discover(context);
        return { ...result, items: shuffle(result.items) };
      },
    })),
  };
}

/** Always returns the same permutation, so that a failure can be repeated. */
function shuffle<T>(values: T[]): T[] {
  let random = values.length;

  return values
    .map((value) => {
      random = (random * 1_103_515_245 + 12_345) % 2_147_483_648;
      return { random, value };
    })
    .sort((a, b) => a.random - b.random)
    .map(({ value }) => value);
}
