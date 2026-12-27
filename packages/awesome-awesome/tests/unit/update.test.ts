import { describe, expect, test } from "vitest";

import type { AwesomeUserConfig } from "../../src/libs/config.ts";
import { parseCurated } from "../../src/libs/curated.ts";
import { renderReadme } from "../../src/libs/render.ts";
import type { Run } from "../../src/libs/run.ts";
import { serializeState, type StateEntity } from "../../src/libs/state.ts";
import type {
  InspectionResult,
  Source,
  SourceItem,
} from "../../src/libs/types.ts";
import { updateState } from "../../src/libs/update.ts";
import {
  addDays,
  createConfig,
  createContext,
  createFakeLookups,
  createPackage,
  createRepository,
  createSource,
  NOW,
  TEMPLATE,
  type World,
} from "./utils.ts";

const ALPHA_URL = "https://github.com/o/alpha";

describe("identity", () => {
  test("merges sources that link to the same repository", async () => {
    const { state } = await run({
      sources: [
        source("docs", [
          { title: "Alpha", url: "https://alpha.dev", links: [ALPHA_URL] },
        ]),
        source("npm", [
          {
            id: "npm:alpha",
            links: ["https://github.com/O/Alpha#readme"],
            title: "alpha",
          },
        ]),
        source("crates", [
          { id: "crates:alpha", links: [ALPHA_URL], status: { kind: "ok" } },
        ]),
      ],
      world: {
        packages: { alpha: createPackage() },
        repositories: [createRepository(1, "o/alpha")],
      },
    });

    expect(state).toHaveLength(1);
    expect(state[0]).toMatchObject({
      aliases: ["crates:alpha", "npm:alpha", "url:alpha.dev"],
      flags: ["crate", "npm"],
      id: "gh:1",
      title: "Alpha",
      url: "https://alpha.dev",
    });
  });

  test("keeps packages of a monorepo apart", async () => {
    const { state } = await run({
      sources: [
        source("npm", [
          {
            id: "npm:a",
            links: [
              "https://github.com/o/mono",
              "https://github.com/o/mono/tree/main/packages/a",
            ],
          },
          {
            id: "npm:b",
            links: ["https://github.com/o/mono/tree/main/packages/b"],
          },
        ]),
      ],
      world: {
        packages: { a: createPackage(), b: createPackage() },
        repositories: [createRepository(1, "o/mono")],
      },
    });

    expect(state.map(({ id, url }) => [id, url])).toEqual([
      ["gh:1/packages/a", "https://github.com/o/mono/tree/HEAD/packages/a"],
      ["gh:1/packages/b", "https://github.com/o/mono/tree/HEAD/packages/b"],
    ]);
  });

  test("merges the only package of a repository with the repository", async () => {
    const npm = source("npm", [
      { id: "npm:a", links: ["https://github.com/o/a/tree/main/packages/a"] },
    ]);
    const world = {
      packages: { a: createPackage(), b: createPackage() },
      repositories: [createRepository(1, "o/a")],
    };
    const first = await run({
      sources: [npm, source("docs", [{ url: "https://github.com/o/a" }])],
      world,
    });

    expect(first.state).toMatchObject([
      { aliases: ["gh:1/packages/a", "npm:a"], id: "gh:1" },
    ]);

    const second = await run({
      sources: [
        npm,
        source("more", [
          {
            id: "npm:b",
            links: ["https://github.com/o/a/tree/main/packages/b"],
          },
        ]),
      ],
      state: first.state,
      world,
    });

    expect(second.state.map(({ id }) => id)).toEqual([
      "gh:1",
      "gh:1/packages/b",
    ]);
  });

  test("only follows a homepage that belongs to one entity", async () => {
    const world = {
      packages: { a: createPackage(), b: createPackage() },
      repositories: [createRepository(1, "o/a"), createRepository(2, "o/b")],
    };
    const docs = source("docs", [{ title: "Site", url: "https://site.dev/" }]);
    const a = {
      id: "npm:a",
      links: ["https://github.com/o/a", "https://site.dev"],
    };
    const b = {
      id: "npm:b",
      links: ["https://github.com/o/b", "https://site.dev"],
    };

    const single = await run({ sources: [docs, source("npm", [a])], world });
    const shared = await run({ sources: [docs, source("npm", [a, b])], world });

    expect(single.state.map(({ id }) => id)).toEqual(["gh:1"]);
    expect(shared.state.map(({ id }) => id)).toEqual([
      "gh:1",
      "gh:2",
      "url:site.dev",
    ]);
  });

  test("upgrades a URL to the repository id and keeps its history", async () => {
    const { report, state } = await run({
      state: [entity({ id: "url:github.com/o/alpha", url: ALPHA_URL })],
      world: { repositories: [createRepository(1, "o/alpha")] },
    });

    expect(state).toMatchObject([
      {
        aliases: ["url:github.com/o/alpha"],
        id: "gh:1",
        since: { listed: "2026-01-01" },
        status: "listed",
      },
    ]);
    expect(report.updated[0]?.changes).toEqual([
      "id was `url:github.com/o/alpha`",
    ]);
    expect(report.removed).toEqual([]);
  });

  test("follows renames and transfers", async () => {
    const { state } = await run({
      sources: [source("docs", [{ title: "Alpha", url: ALPHA_URL }])],
      state: [entity({ id: "gh:1", url: ALPHA_URL })],
      world: {
        repositories: [
          { ...createRepository(1, "new/beta"), formerName: "o/alpha" },
        ],
      },
    });

    expect(state).toMatchObject([
      { id: "gh:1", url: "https://github.com/new/beta" },
    ]);
  });

  test("looks a repository up by id when its name was reused", async () => {
    const { state } = await run({
      state: [entity({ id: "gh:1", url: ALPHA_URL })],
      world: {
        repositories: [
          createRepository(2, "o/alpha"),
          createRepository(1, "new/alpha"),
        ],
      },
    });

    expect(state).toMatchObject([
      { id: "gh:1", status: "listed", url: "https://github.com/new/alpha" },
    ]);
  });

  test("merges two listed entities that turn out to be the same", async () => {
    const { report, state } = await run({
      sources: [source("npm", [{ id: "npm:alpha", links: [ALPHA_URL] }])],
      state: [
        entity({ id: "gh:1", url: ALPHA_URL }),
        entity({ id: "npm:alpha", url: "https://npmx.dev/package/alpha" }),
      ],
      world: {
        packages: { alpha: createPackage() },
        repositories: [createRepository(1, "o/alpha")],
      },
    });

    expect(state.map(({ id }) => id)).toEqual(["gh:1"]);
    expect(report.updated[0]?.changes).toContain("merged with `npm:alpha`");
    expect(report.isSafe).toBe(true);
  });

  test("uses the repository for several packages without a directory", async () => {
    const { state } = await run({
      sources: [
        source("npm", [
          {
            description: "Part a",
            id: "npm:a",
            links: ["https://github.com/o/mono"],
            title: "a",
          },
          {
            description: "Part b",
            id: "npm:b",
            links: ["https://github.com/o/mono"],
            title: "b",
          },
        ]),
      ],
      world: {
        packages: { a: createPackage(), b: createPackage() },
        repositories: [
          createRepository(1, "o/mono", { description: "All parts" }),
        ],
      },
    });

    expect(state).toMatchObject([{ description: "All parts.", title: "mono" }]);
  });
});

describe("a package that links to a repository of someone else", () => {
  const alpha = { title: "alpha", url: ALPHA_URL };
  const stranger = {
    description: "Buy my metal band merch.",
    id: "npm:stranger",
    links: [ALPHA_URL],
    signals: { downloads: 1, keywords: ["metal band"], names: ["stranger"] },
    title: "stranger",
  };
  const repositories = [
    createRepository(1, "o/alpha", {
      description: "The original.",
      topics: ["mastodon"],
    }),
  ];

  test("doesn't change the entry", async () => {
    const { state } = await run({
      sources: [source("npm", [stranger]), source("docs", [alpha])],
      world: { packages: { stranger: createPackage() }, repositories },
    });

    expect(state).toMatchObject([
      { description: "The original.", title: "alpha", url: ALPHA_URL },
    ]);
  });

  test.each<
    [string, Partial<AwesomeUserConfig>, NonNullable<World["packages"]>]
  >([
    [
      "is deprecated",
      {},
      {
        stranger: createPackage({
          status: { kind: "gone", reason: "deprecated on npm" },
        }),
      },
    ],
    [
      "has few downloads",
      { thresholds: { downloads: { enter: 100, exit: 50 } } },
      { stranger: createPackage() },
    ],
    [
      "mentions an excluded word",
      { topic: { exclude: ["metal band"], tags: ["mastodon"] } },
      { stranger: createPackage() },
    ],
  ])("doesn't remove the entry when it %s", async (_, config, packages) => {
    const { state } = await run({
      config,
      sources: [
        source("npm", [stranger], { trusted: false }),
        {
          ...source("docs", [alpha]),
          trusted: false,
        },
      ],
      state: [entity({ id: "gh:1", title: "alpha", url: ALPHA_URL })],
      world: { packages, repositories },
    });

    expect(state).toMatchObject([{ id: "gh:1", status: "listed" }]);
  });

  test("keeps its own title when its source uses the repository as the URL", async () => {
    const { state } = await run({
      sources: [
        source("npm", [
          {
            description: "Search for it.",
            id: "npm:@o/alpha-search",
            title: "@o/alpha-search",
            url: `${ALPHA_URL}/tree/HEAD/packages/search`,
          },
        ]),
      ],
      world: {
        packages: { "@o/alpha-search": createPackage() },
        repositories,
      },
    });

    expect(state).toMatchObject([
      {
        description: "Search for it.",
        id: "gh:1/packages/search",
        title: "@o/alpha-search",
      },
    ]);
  });

  test.each([
    ["few", 1, 0],
    ["many", 500, 1],
  ])(
    "only helps an unpopular repository with %s downloads when they are enough",
    async (_, downloads, count) => {
      const { state } = await run({
        sources: [
          source("npm", [{ ...stranger, signals: { downloads } }], {
            thresholds: { downloads: { enter: 100, exit: 50 } },
          }),
          source("docs", [alpha], {
            thresholds: { stars: { enter: 1000, exit: 500 } },
          }),
        ],
        world: { packages: { stranger: createPackage() }, repositories },
      });

      expect(state).toHaveLength(count);
    }
  );

  test("still decides when nothing else returns the repository", async () => {
    const { state } = await run({
      sources: [source("npm", [stranger])],
      state: [entity({ id: "gh:1", title: "alpha", url: ALPHA_URL })],
      world: {
        packages: {
          stranger: createPackage({
            status: { kind: "gone", reason: "deprecated on npm" },
          }),
        },
        repositories,
      },
    });

    expect(state[0]?.status).toBe("missing");
  });
});

describe("lifecycle", () => {
  const alpha = { title: "Alpha", url: ALPHA_URL };
  const world = { repositories: [createRepository(1, "o/alpha")] };

  test("lists a new entity in the second run and is stable afterwards", async () => {
    const sources = [source("docs", [alpha], { trusted: false })];
    const first = await run({ sources, world });
    const second = await run({ days: 6, sources, state: first.state, world });
    const third = await run({ days: 7, sources, state: second.state, world });

    expect(first.report.added).toEqual([]);
    expect(first.state[0]?.status).toBe("candidate");
    expect(second.report.added).toMatchObject([
      { id: "gh:1", section: "tools" },
    ]);
    expect(serializeState(third.state)).toBe(serializeState(second.state));
  });

  test("removes archived repositories after the grace period", async () => {
    const archived = {
      repositories: [
        createRepository(1, "o/alpha", {
          status: { kind: "gone", reason: "archived" },
        }),
      ],
    };
    const sources = [source("docs", [alpha])];
    const first = await run({
      sources,
      state: [entity({ id: "gh:1", url: ALPHA_URL })],
      world: archived,
    });
    const second = await run({
      days: 21,
      sources,
      state: first.state,
      world: archived,
    });

    expect(first.state[0]?.status).toBe("missing");
    expect(first.report.updated[0]?.changes).toEqual(["missing, archived"]);
    expect(second.state).toEqual([]);
    expect(second.report.removed).toMatchObject([{ reason: "archived" }]);
    expect(second.report.isSafe).toBe(false);
  });

  test("never removes anything while GitHub is down", async () => {
    const state = [
      entity({
        id: "gh:1",
        url: ALPHA_URL,
        status: "missing",
        since: { listed: "2026-01-01", missing: "2026-02-01" },
      }),
      entity({ id: "gh:2", url: "https://github.com/o/beta" }),
    ];
    const { report, state: next } = await run({
      sources: [source("docs", [alpha])],
      state,
      world: { isGitHubDown: true },
    });

    expect(next).toEqual(state);
    expect(report.unverified).toBe(2);
  });

  test("checks entities no source returns anymore", async () => {
    const { state } = await run({
      state: [
        entity({ id: "npm:old", url: "https://npmx.dev/package/old" }),
        entity({ id: "url:dead.dev", url: "https://dead.dev" }),
        entity({ id: "url:site.dev", url: "https://site.dev" }),
      ],
      world: {
        packages: {
          old: createPackage({
            status: { kind: "gone", reason: "deprecated on npm" },
          }),
        },
        urls: { "https://dead.dev": { kind: "gone", reason: "HTTP 404" } },
      },
    });

    expect(state.map(({ id, status }) => [id, status])).toEqual([
      ["npm:old", "missing"],
      ["url:dead.dev", "missing"],
      ["url:site.dev", "listed"],
    ]);
  });

  test("notices a deleted directory of a monorepo", async () => {
    const { state } = await run({
      state: [
        entity({
          id: "gh:1/packages/a",
          url: `${ALPHA_URL}/tree/HEAD/packages/a`,
        }),
      ],
      world: {
        ...world,
        paths: { "packages/a": { kind: "gone", reason: "path not found" } },
      },
    });

    expect(state[0]?.status).toBe("missing");
  });

  test("applies the downloads of a source that knows the website of a repository", async () => {
    const { state } = await run({
      sources: [
        source(
          "store",
          [
            {
              id: "atstore:alpha",
              signals: { downloads: 1 },
              url: "https://alpha.dev",
            },
          ],
          { thresholds: { downloads: { enter: 2, exit: 1 } } }
        ),
        source("github", [alpha], {
          thresholds: { stars: { enter: 1000, exit: 500 } },
        }),
      ],
      world: {
        repositories: [
          createRepository(1, "o/alpha", { homepage: "https://alpha.dev" }),
        ],
      },
    });

    expect(state).toEqual([]);
  });

  test("applies the thresholds of the source or the list", async () => {
    const small = {
      repositories: [createRepository(1, "o/alpha", { stars: 5 })],
    };
    const thresholds = { stars: { enter: 30, exit: 20 } };

    const strict = await run({
      config: { thresholds },
      sources: [source("docs", [alpha])],
      world: small,
    });
    const lenient = await run({
      config: { thresholds },
      sources: [source("docs", [alpha], { thresholds: false })],
      world: small,
    });

    expect(strict.state).toEqual([]);
    expect(strict.run.entities).toMatchObject([
      { reason: "fewer than 30 stars", result: "out" },
    ]);
    expect(lenient.state).toHaveLength(1);
  });
});

describe("degraded sources", () => {
  const items = Array.from({ length: 10 }, (_, index) => ({
    title: `Site ${index}`,
    url: `https://site${index}.dev`,
  }));

  test.each<[string, Source, string]>([
    [
      "reports itself",
      createSource([], { degraded: "HTTP 500", id: "docs" }),
      "HTTP 500",
    ],
    [
      "throws",
      {
        discover: () => Promise.reject(new Error("git clone failed")),
        id: "docs",
      },
      "git clone failed",
    ],
    [
      "shrinks",
      source("docs", items.slice(0, 7)),
      "returned 7 items instead of 10",
    ],
  ])("makes no transitions when a source %s", async (_, broken, reason) => {
    const first = await run({ sources: [source("docs", items)] });
    const urls = Object.fromEntries(
      items.map(({ url }) => [
        url,
        { kind: "gone", reason: "HTTP 404" } as const,
      ])
    );

    const second = await run({
      days: 30,
      previousRun: first.run,
      sources: [broken],
      state: first.state,
      world: { urls },
    });

    expect(second.state).toEqual(first.state);
    expect(second.report.degraded).toEqual([{ reason, source: "docs" }]);
  });

  test("only freeze the entities they know", async () => {
    const first = await run({
      sources: [source("a", items.slice(0, 1)), source("b", items.slice(1, 2))],
    });
    const urls = {
      "https://site0.dev": { kind: "gone", reason: "HTTP 404" },
      "https://site1.dev": { kind: "gone", reason: "HTTP 404" },
    } as const;

    const { state } = await run({
      previousRun: first.run,
      sources: [
        createSource([], { degraded: "HTTP 500", id: "a" }),
        source("b", items.slice(1, 2)),
      ],
      state: first.state,
      world: { urls },
    });

    expect(state.map(({ status }) => status)).toEqual(["listed", "missing"]);
  });

  test("freeze entities of unknown origin", async () => {
    const state = [entity({ id: "url:dead.dev", url: "https://dead.dev" })];
    const { state: next } = await run({
      sources: [createSource([], { degraded: "HTTP 500" })],
      state,
      world: {
        urls: { "https://dead.dev": { kind: "gone", reason: "HTTP 404" } },
      },
    });

    expect(next).toEqual(state);
  });

  test("don't keep a gone entity that another source used to return", async () => {
    const degraded = createSource([], { degraded: "HTTP 429", id: "flaky" });
    let { run: cache, state } = await run({
      sources: [source("docs", items), degraded],
    });
    const statuses: (string | undefined)[] = [];

    for (const days of [7, 14, 21, 28]) {
      ({ run: cache, state } = await run({
        days,
        previousRun: cache,
        sources: [source("docs", items.slice(1)), degraded],
        state,
        world: {
          urls: { "https://site0.dev": { kind: "gone", reason: "HTTP 404" } },
        },
      }));
      statuses.push(state.find(({ title }) => title === "Site 0")?.status);
    }

    expect(statuses).toEqual(["missing", "missing", "missing", undefined]);
  });

  test("freeze an entity that dropped out of the source that returned it", async () => {
    const first = await run({ sources: [source("docs", items)] });
    const world: World = {
      urls: { "https://site0.dev": { kind: "gone", reason: "HTTP 404" } },
    };
    const second = await run({
      days: 7,
      previousRun: first.run,
      sources: [source("docs", items.slice(1))],
      state: first.state,
      world,
    });
    const third = await run({
      days: 60,
      previousRun: second.run,
      sources: [createSource([], { degraded: "HTTP 500", id: "docs" })],
      state: second.state,
      world,
    });

    expect(third.state).toEqual(second.state);
  });

  test("freeze entities of unknown origin for a single run", async () => {
    const world: World = {
      urls: { "https://dead.dev": { kind: "gone", reason: "HTTP 404" } },
    };
    const sources = [createSource([], { degraded: "HTTP 500" })];
    const first = await run({
      sources,
      state: [entity({ id: "url:dead.dev", url: "https://dead.dev" })],
      world,
    });
    const second = await run({
      days: 7,
      previousRun: first.run,
      sources,
      state: first.state,
      world,
    });

    expect(first.state[0]?.status).toBe("listed");
    expect(second.state[0]?.status).toBe("missing");
  });

  test("accept a lower count after one degraded run", async () => {
    const first = await run({ sources: [source("docs", items)] });
    const half = [source("docs", items.slice(0, 5))];
    const second = await run({
      previousRun: first.run,
      sources: half,
      state: first.state,
    });
    const third = await run({
      previousRun: second.run,
      sources: half,
      state: second.state,
    });

    expect(second.report.degraded).toHaveLength(1);
    expect(third.report.degraded).toEqual([]);
  });
});

describe("curated data", () => {
  const items = [
    { title: "Alpha", url: "https://alpha.dev" },
    { title: "Beta", url: "https://beta.dev" },
  ];

  test("overrides beat rules and sources", async () => {
    const { report, state } = await run({
      curated: `
overrides:
  url:alpha.dev:
    section: themes
    title: First
    description: the first one`,
      sources: [source("docs", items)],
      state: [
        entity({
          id: "url:alpha.dev",
          title: "Alpha",
          url: "https://alpha.dev",
        }),
      ],
    });

    expect(state[0]).toMatchObject({
      description: "The first one.",
      section: "themes",
      title: "First",
    });
    expect(report.moved).toMatchObject([{ from: "tools", to: "themes" }]);
  });

  test("overrides apply while a source is degraded", async () => {
    const { state } = await run({
      curated: "overrides: { 'url:alpha.dev': { title: First } }",
      sources: [createSource([], { degraded: "HTTP 500" })],
      state: [entity({ id: "url:alpha.dev", url: "https://alpha.dev" })],
    });

    expect(state).toMatchObject([{ status: "listed", title: "First" }]);
  });

  test("rejects are permanent and keep the entity in the state", async () => {
    const { report, state } = await run({
      curated: `rejects: [{ id: https://beta.dev/, reason: spam }]`,
      sources: [source("docs", items)],
      state: [entity({ id: "url:beta.dev", url: "https://beta.dev" })],
    });

    expect(state.map(({ status }) => status)).toEqual(["listed", "rejected"]);
    expect(report.removed).toMatchObject([{ reason: "rejected, spam" }]);
    expect(report.isSafe).toBe(true);
  });

  test("a rejected package that starts linking to an entry is unsafe", async () => {
    const { report } = await run({
      curated: "rejects: [{ id: 'npm:spam', reason: spam }]",
      sources: [source("npm", [{ id: "npm:spam", links: [ALPHA_URL] }])],
      state: [entity({ id: "gh:1", url: ALPHA_URL })],
      world: { repositories: [createRepository(1, "o/alpha")] },
    });

    expect(report.isSafe).toBe(false);
  });

  test("includes and pinned entries skip thresholds and the waiting time", async () => {
    const { state } = await run({
      config: { thresholds: { stars: { enter: 30, exit: 20 } } },
      curated: `
includes: [{ url: ${ALPHA_URL}, section: themes }]
pinned: ["npm:beta"]`,
      world: {
        packages: { beta: createPackage({ bin: true }) },
        repositories: [createRepository(1, "o/alpha", { stars: 1 })],
      },
    });

    expect(state).toMatchObject([
      { id: "gh:1", section: "themes", status: "listed" },
      {
        flags: ["cli", "npm", "pinned"],
        id: "npm:beta",
        section: "tools/cli",
        title: "beta",
      },
    ]);
  });
});

describe("includes without a title and description", () => {
  const curated = "includes: [{ url: https://example.com/guide }]";
  const url = "https://example.com/guide";
  const page = {
    kind: "ok",
    value: { description: "Explains everything", title: "The Guide" },
  } as const;
  const unknown = { kind: "unknown", reason: "timeout" } as const;

  test("use those of the page", async () => {
    const { state } = await run({ curated, world: { pages: { [url]: page } } });

    expect(state).toMatchObject([
      { description: "Explains everything.", title: "The Guide" },
    ]);
  });

  test("keep what a human wrote", async () => {
    const { state } = await run({
      curated: `includes: [{ url: ${url}, title: My Guide }]`,
      world: { pages: { [url]: page } },
    });

    expect(state).toMatchObject([
      { description: "Explains everything.", title: "My Guide" },
    ]);
  });

  test("describe packages, which keep their name", async () => {
    const { state } = await run({
      curated: "pinned: ['npm:@me/tool']",
      world: {
        packages: { "@me/tool": createPackage() },
        pages: {
          "https://npmx.dev/package/@me/tool": {
            kind: "ok",
            value: { description: "Does things" },
          },
        },
      },
    });

    expect(state).toMatchObject([
      { description: "Does things.", title: "@me/tool" },
    ]);
  });

  test("don't change when the page can't be read", async () => {
    const first = await run({ curated, world: { pages: { [url]: page } } });
    const second = await run({
      curated,
      state: first.state,
      world: { pages: { [url]: unknown } },
    });

    expect(second.state).toEqual(first.state);
  });
});

describe("imported entries", () => {
  const imported = {
    ...entity({ id: "gh:1", url: ALPHA_URL }),
    description: "Written by hand.",
    imported: true as const,
    section: "tools/cli",
    title: "The Alpha",
  };
  const repository = createRepository(1, "o/alpha", {
    description: "From GitHub",
    stars: 1,
  });
  const config = { thresholds: { stars: { enter: 50, exit: 20 } } };

  test("keep their text and section below the thresholds", async () => {
    const { report, state } = await run({
      config,
      sources: [source("github", [{ title: "alpha", url: ALPHA_URL }])],
      state: [imported],
      world: { repositories: [repository] },
    });

    expect(report).toMatchObject({ moved: [], removed: [], updated: [] });
    expect(state).toEqual([imported]);
  });

  test("follow overrides", async () => {
    const { state } = await run({
      curated: "overrides: { 'gh:1': { title: Beta, section: themes } }",
      sources: [source("github", [{ url: ALPHA_URL }])],
      state: [imported],
      world: { repositories: [repository] },
    });

    expect(state).toMatchObject([
      { description: "Written by hand.", section: "themes", title: "Beta" },
    ]);
  });

  test("get a description when they had none", async () => {
    const { state } = await run({
      state: [{ ...imported, description: "" }],
      world: { repositories: [repository] },
    });

    expect(state).toMatchObject([
      { description: "From GitHub.", title: "The Alpha" },
    ]);
  });

  test("still leave when they are gone", async () => {
    const world = {
      repositories: [
        {
          ...repository,
          status: { kind: "gone", reason: "archived" } as const,
        },
      ],
    };
    const first = await run({ state: [imported], world });
    const second = await run({
      days: 21,
      previousRun: first.run,
      state: first.state,
      world,
    });

    expect(first.state).toMatchObject([{ status: "missing" }]);
    expect(second.state).toEqual([]);
  });

  test.each([
    ["healthy", undefined],
    ["degraded", "HTTP 500"],
  ])(
    "keep their text and section when a %s source merges them",
    async (_, degraded) => {
      const { state } = await run({
        sources: [
          createSource([{ id: "npm:alpha", links: [ALPHA_URL] }], {
            ...(degraded && { degraded }),
          }),
        ],
        state: [
          entity({ id: "gh:1", title: "alpha", url: ALPHA_URL }),
          {
            ...imported,
            id: "npm:alpha",
            url: "https://npmx.dev/package/alpha",
          },
        ],
        world: {
          packages: { alpha: createPackage() },
          repositories: [repository],
        },
      });

      expect(state).toMatchObject([
        {
          description: "Written by hand.",
          id: "gh:1",
          section: "tools/cli",
          title: "The Alpha",
        },
      ]);
    }
  );

  test("aren't decided by a package that links to them", async () => {
    const { state } = await run({
      sources: [
        source("npm", [
          { description: "Spam", id: "npm:spam", links: [ALPHA_URL] },
        ]),
      ],
      state: [imported],
      world: { repositories: [repository] },
    });

    expect(state).toMatchObject([
      { description: "Written by hand.", status: "listed" },
    ]);
  });
});

describe("triage", () => {
  const rules = [{ section: "themes", topics: "theme" }];
  const items = [{ title: "Alpha", url: "https://alpha.dev" }];

  test("holds unmatched entities back until a rule matches", async () => {
    const sources = [source("docs", items)];
    const first = await run({ config: { rules }, sources });
    const second = await run({ days: 1, sources, state: first.state });

    expect(first.state).toMatchObject([{ section: null, status: "candidate" }]);
    expect(first.report.triage).toMatchObject([{ reason: "no rule matches" }]);
    expect(second.report.added).toHaveLength(1);
  });

  test("keeps the section of a listed entity without a match", async () => {
    const { run: cache, state } = await run({
      config: { rules },
      sources: [source("docs", items)],
      state: [
        entity({
          id: "url:alpha.dev",
          section: "themes",
          title: "Alpha",
          url: "https://alpha.dev",
        }),
      ],
    });

    expect(state[0]?.section).toBe("themes");
    expect(cache.entities[0]?.classification).toBe("kept from the state");
  });

  test("holds links back that the template already has", async () => {
    const { report, state } = await run({
      sources: [source("docs", items)],
      state: [entity({ id: "url:alpha.dev", url: "https://alpha.dev" })],
      template: `${TEMPLATE}\n[Alpha](https://alpha.dev/)`,
    });

    expect(state[0]?.status).toBe("candidate");
    expect(report.removed).toMatchObject([
      { reason: "already linked in the README template" },
    ]);
  });
});

describe("without a GitHub token", () => {
  const sources = [source("docs", [{ title: "Alpha", url: ALPHA_URL }])];

  test("the page of a repository decides", async () => {
    const alive = await run({ sources, world: { isAnonymous: true } });
    const gone = await run({
      sources,
      state: alive.state,
      world: {
        isAnonymous: true,
        urls: { [ALPHA_URL]: { kind: "gone", reason: "HTTP 404" } },
      },
    });

    expect(alive.state).toMatchObject([
      { id: "url:github.com/o/alpha", status: "listed" },
    ]);
    expect(gone.state[0]?.status).toBe("missing");
  });

  test("a repository with a known id keeps it", async () => {
    const state = [entity({ id: "gh:1", title: "Alpha", url: ALPHA_URL })];
    const result = await run({
      sources,
      state,
      world: { isAnonymous: true },
    });

    expect(result.state).toMatchObject([{ id: "gh:1", status: "listed" }]);
  });
});

describe("topic", () => {
  test("holds ambiguous projects back and names the reason", async () => {
    const { report, state } = await run({
      config: { topic: { context: "fediverse", tags: "mastodon" } },
      sources: [
        source(
          "docs",
          [
            { title: "Mastodon client", url: "https://a.dev" },
            { title: "Mastodon fediverse client", url: "https://b.dev" },
          ],
          { trusted: false }
        ),
      ],
    });

    expect(state).toHaveLength(2);
    expect(report.triage).toMatchObject([
      { id: "url:a.dev", reason: expect.stringContaining("something else") },
    ]);
  });
});

test("a page isn't requested when its source knows the status", async () => {
  const url = "https://a.dev";
  const { state } = await run({
    sources: [source("docs", [{ status: { kind: "ok" }, title: "A", url }])],
    world: { urls: { [url]: { kind: "unknown", reason: "HTTP 403" } } },
  });

  expect(state[0]?.status).toBe("listed");
});

describe("inspection", () => {
  const alpha = { title: "Alpha", url: "https://alpha.dev" };
  const listed = entity({
    id: "url:alpha.dev",
    title: "Alpha",
    url: "https://alpha.dev",
  });

  test("holds new projects back and removes listed ones after the grace period", async () => {
    const config = inspectWith({ exclusion: "no list", flags: ["good"] });
    const sources = [source("docs", [alpha], { trusted: false })];
    const fresh = await run({ config, sources });
    const late = await run({ config, days: 6, sources, state: fresh.state });
    const missing = await run({ config, sources, state: [listed] });
    const removed = await run({
      config,
      days: 21,
      sources,
      state: missing.state,
    });

    expect(fresh.report.triage).toMatchObject([{ reason: "no list" }]);
    expect(late.state).toMatchObject([{ flags: [], status: "candidate" }]);
    expect(missing.state[0]?.status).toBe("missing");
    expect(removed.report.removed).toMatchObject([{ reason: "no list" }]);
  });

  test("never excludes projects of trusted sources", async () => {
    const { state } = await run({
      config: inspectWith({ exclusion: "no list", flags: [] }),
      sources: [source("docs", [alpha])],
    });

    expect(state[0]?.status).toBe("listed");
  });

  test("changes flags once a run six days later agrees", async () => {
    const sources = [source("docs", [alpha])];
    const good = inspectWith({ flags: ["good"] });
    const first = await run({ config: good, sources, state: [listed] });
    const early = await run({
      config: good,
      days: 5,
      sources,
      state: first.state,
    });
    const second = await run({
      config: good,
      days: 6,
      sources,
      state: first.state,
    });
    const flipped = await run({
      config: inspectWith({ flags: [] }),
      days: 6,
      sources,
      state: first.state,
    });

    expect(first.state).toMatchObject([
      { flags: [], pending: { flags: ["good"], since: "2026-06-01" } },
    ]);
    expect(early.state).toEqual(first.state);
    expect(second.state[0]?.flags).toEqual(["good"]);
    expect(second.state[0]?.pending).toBeUndefined();
    expect(flipped.state[0]?.pending).toBeUndefined();
  });

  test("changes nothing without an answer", async () => {
    const state = [{ ...listed, flags: ["good"] }];
    const sources = [source("docs", [alpha])];
    const failing = await run({
      config: {
        inspection: {
          flags: ["good"],
          inspect: () => Promise.reject(new Error("broken")),
        },
      },
      sources,
      state,
    });

    expect(failing.state).toEqual(state);
    expect(failing.report.unverified).toBe(1);
  });
});

test("the order of sources' answers doesn't matter", async () => {
  const items: SourceItem[] = Array.from({ length: 30 }, (_, index) => ({
    description: `Tool ${index % 7}`,
    id: `npm:tool-${index}`,
    links: [
      `https://github.com/o/r${index % 11}${index % 3 === 0 ? `/tree/main/packages/${index}` : ""}`,
      `https://site${index % 5}.dev`,
    ],
    title: `tool-${index}`,
  }));
  const sites = Array.from({ length: 5 }, (_, index) => ({
    url: `https://site${index}.dev`,
  }));
  const world = {
    packages: Object.fromEntries(
      items.map(({ title }) => [title, createPackage()])
    ),
    repositories: Array.from({ length: 11 }, (_, index) =>
      createRepository(index + 1, `o/r${index}`)
    ),
  };
  const update = async (seed: number, state: StateEntity[] = []) => {
    const result = await run({
      sources: [
        source("npm", shuffle(items, seed)),
        source("docs", shuffle(sites, seed)),
      ],
      state: shuffle(state, seed),
      world,
    });
    return { json: serializeState(result.state), state: result.state };
  };

  const expected = await update(0);
  for (let seed = 1; seed <= 25; seed += 1) {
    expect((await update(seed)).json).toBe(expected.json);
    expect((await update(seed, expected.state)).json).toBe(expected.json);
  }

  const keys = expected.state.flatMap(({ aliases, id }) => [id, ...aliases]);
  const urls = expected.state.map(({ url }) => url);
  expect(new Set(keys).size).toBe(keys.length);
  expect(new Set(urls).size).toBe(urls.length);

  const readme = renderReadme(TEMPLATE, createConfig(), expected.state);
  for (const url of urls) {
    expect(readme.split(`](${url})`)).toHaveLength(2);
  }
});

function run({
  config,
  curated = "",
  days = 0,
  previousRun,
  sources = [],
  state = [],
  template = TEMPLATE,
  world,
}: RunOptions) {
  const now = addDays(NOW, days);

  return updateState({
    config: createConfig({ ...config, sources }),
    context: createContext({ now }),
    curated: parseCurated(curated, ["themes", "tools", "tools/cli"]),
    lookups: createFakeLookups(world),
    now,
    previousRun,
    state,
    template,
  });
}

function inspectWith(
  result: Omit<Extract<InspectionResult, { kind: "ok" }>, "kind">
): Partial<AwesomeUserConfig> {
  return {
    inspection: {
      flags: ["good"],
      inspect: async () => ({ ...result, kind: "ok" }),
    },
  };
}

function source(
  id: string,
  items: SourceItem[],
  options: Partial<Source> = {}
) {
  return createSource(items, { id, trusted: true, ...options });
}

function entity(entity: Partial<StateEntity>): StateEntity {
  return {
    aliases: [],
    description: "",
    flags: [],
    id: "url:example.com",
    section: "tools",
    since: { listed: "2026-01-01" },
    status: "listed",
    title: entity.id ?? "Example",
    url: "https://example.com",
    ...entity,
  };
}

function shuffle<T>(values: T[], seed: number): T[] {
  let random = seed;
  return values
    .map((value) => {
      random = (random * 1_103_515_245 + 12_345) % 2_147_483_648;
      return { random, value };
    })
    .sort((a, b) => a.random - b.random)
    .map(({ value }) => value);
}

interface RunOptions {
  config?: Partial<AwesomeUserConfig>;
  curated?: string;
  days?: number;
  previousRun?: Run;
  sources?: Source[];
  state?: StateEntity[];
  template?: string;
  world?: World;
}
