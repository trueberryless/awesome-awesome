import { expect, test } from "vitest";

import { compareLists } from "../../src/libs/compare.ts";
import { parseCurated } from "../../src/libs/curated.ts";
import type { StateEntity } from "../../src/libs/state.ts";
import {
  createConfig,
  createFakeLookups,
  createRepository,
  NOW,
  type World,
} from "./utils.ts";

const REPOSITORY_URL = "https://github.com/o/a";

test.each<[string, World, Partial<StateEntity> | undefined, string]>([
  [
    "an archived repository",
    {
      repositories: [
        createRepository(1, "o/a", {
          status: { kind: "gone", reason: "archived" },
        }),
      ],
    },
    undefined,
    "archived",
  ],
  ["an unreachable host", { isGitHubDown: true }, undefined, "unknown"],
  [
    "an unknown project",
    { repositories: [createRepository(1, "o/a")] },
    undefined,
    "not discovered",
  ],
  [
    "a waiting candidate",
    { repositories: [createRepository(1, "o/a")] },
    {
      section: "tools",
      since: { candidate: "2026-05-30" },
      status: "candidate",
    },
    "candidate",
  ],
  [
    "a rejected entity",
    { repositories: [createRepository(1, "o/a")] },
    { since: { rejected: "2026-05-30" }, status: "rejected" },
    "rejected",
  ],
])("explains %s", async (_, world, prior, reason) => {
  const state = prior
    ? [
        {
          aliases: [],
          description: "",
          flags: [],
          id: "gh:1",
          section: null,
          since: {},
          status: "candidate" as const,
          title: "a",
          url: REPOSITORY_URL,
          ...prior,
        },
      ]
    : [];

  const [comparison] = await compareLists({
    config: createConfig(),
    curated: parseCurated("", []),
    lists: [{ markdown: `## Tools\n\n- [A](${REPOSITORY_URL})`, name: "a" }],
    lookups: createFakeLookups(world),
    now: NOW,
    state,
  });

  expect(comparison?.onlyTheirs).toMatchObject([{ reason }]);
});
