import { describe, expect, test } from "vitest";

import {
  artifactHubSearch,
  dockerHubSearch,
  flathubSearch,
  huggingFaceSearch,
  openVsxSearch,
  wordPressSearch,
} from "../../src/adapters/catalogs.ts";
import { forgejoSearch, gitlabSearch } from "../../src/adapters/forges.ts";
import {
  openLibrarySearch,
  wikipediaCategory,
} from "../../src/adapters/knowledge.ts";
import {
  aurSearch,
  hexSearch,
  nugetSearch,
  packagistSearch,
  pubSearch,
  rubyGemsSearch,
} from "../../src/adapters/registries.ts";
import type { HttpClient, Source, SourceItem } from "../../src/libs/types.ts";
import { createContext, respondWith } from "./utils.ts";

const REPOSITORY = "https://github.com/o/a";

test.each<[string, Source, unknown[], SourceItem]>([
  [
    "GitLab",
    gitlabSearch({ topic: "a" }),
    [
      [
        {
          archived: true,
          last_activity_at: "2026-01-01T00:00:00Z",
          name: "a",
          star_count: 3,
          topics: ["a"],
          web_url: "https://gitlab.com/o/a",
        },
      ],
    ],
    {
      signals: { stars: 3, topics: ["a"] },
      status: { kind: "gone", reason: "archived" },
      url: "https://gitlab.com/o/a",
    },
  ],
  [
    "Forgejo",
    forgejoSearch({ host: "git.example.com", topic: "a" }),
    [
      {
        data: [
          {
            archived: false,
            html_url: "https://git.example.com/o/a",
            name: "a",
            stars_count: 2,
            updated_at: "2026-01-01T00:00:00Z",
            website: "",
          },
        ],
      },
      { data: [] },
    ],
    { signals: { stars: 2 }, url: "https://git.example.com/o/a" },
  ],
  [
    "Packagist",
    packagistSearch({ tag: "a" }),
    [
      {
        results: [
          {
            abandoned: "o/b",
            name: "o/a",
            repository: REPOSITORY,
            url: "https://packagist.org/packages/o/a",
          },
        ],
      },
    ],
    {
      links: [REPOSITORY],
      signals: { keywords: ["a"], languages: ["PHP"] },
      status: { kind: "gone", reason: "abandoned" },
    },
  ],
  [
    "NuGet",
    nugetSearch({ tag: "a" }),
    [
      {
        data: [{ id: "O.A", projectUrl: REPOSITORY, tags: ["a"] }],
        totalHits: 1,
      },
    ],
    { links: [REPOSITORY], url: "https://www.nuget.org/packages/O.A" },
  ],
  [
    "pub.dev",
    pubSearch({ topic: "a" }),
    [
      { packages: [{ package: "a" }] },
      {
        isDiscontinued: true,
        latest: { pubspec: { repository: REPOSITORY, topics: ["a"] } },
      },
    ],
    {
      links: [REPOSITORY],
      signals: { keywords: ["a"], languages: ["Dart"] },
      status: { kind: "gone", reason: "discontinued" },
    },
  ],
  [
    "Hex",
    hexSearch({ query: "a" }),
    [
      [
        {
          html_url: "https://hex.pm/packages/a",
          meta: { links: { GitHub: REPOSITORY, Spec: "https://spec.dev" } },
          name: "a",
          updated_at: "2026-01-01T00:00:00Z",
        },
      ],
      [],
    ],
    { links: [REPOSITORY], url: "https://hex.pm/packages/a" },
  ],
  [
    "RubyGems",
    rubyGemsSearch({ query: "a" }),
    [
      [
        {
          homepage_uri: null,
          name: "a",
          project_uri: "https://rubygems.org/gems/a",
          source_code_uri: REPOSITORY,
        },
      ],
      [],
    ],
    { links: [REPOSITORY], url: "https://rubygems.org/gems/a" },
  ],
  [
    "the AUR",
    aurSearch({ keyword: "a" }),
    [
      {
        results: [
          {
            Description: "A tool",
            LastModified: 1_767_225_600,
            Name: "a",
            URL: REPOSITORY,
          },
        ],
      },
    ],
    {
      description: "A tool",
      links: [REPOSITORY],
      signals: { pushedAt: "2026-01-01T00:00:00.000Z" },
      url: "https://aur.archlinux.org/packages/a",
    },
  ],
  [
    "Open VSX",
    openVsxSearch({ query: "a" }),
    [
      { extensions: [{ name: "a", namespace: "o" }], totalSize: 1 },
      {
        deprecated: true,
        displayName: "A",
        name: "a",
        namespace: "o",
        repository: `${REPOSITORY}.git`,
      },
    ],
    {
      links: [REPOSITORY],
      status: { kind: "gone", reason: "deprecated" },
      title: "A",
      url: "https://open-vsx.org/extension/o/a",
    },
  ],
  [
    "Docker Hub",
    dockerHubSearch({ query: "a" }),
    [{ next: null, results: [{ repo_name: "a", star_count: 9 }] }],
    { signals: { stars: 9 }, url: "https://hub.docker.com/_/a" },
  ],
  [
    "Artifact Hub",
    artifactHubSearch({ query: "a" }),
    [
      {
        packages: [
          {
            name: "A",
            normalized_name: "a",
            repository: { kind: 0, name: "charts" },
            stars: 4,
            ts: 1_767_225_600,
          },
          {
            name: "B",
            normalized_name: "b",
            repository: { kind: 9_999, name: "charts" },
            ts: 1_767_225_600,
          },
        ],
      },
      { keywords: ["a"] },
    ],
    {
      signals: { keywords: ["a"], stars: 4 },
      url: "https://artifacthub.io/packages/helm/charts/a",
    },
  ],
  [
    "Flathub",
    flathubSearch({ query: "a" }),
    [
      {
        hits: [{ app_id: "dev.a", name: "A", updated_at: 1_767_225_600 }],
        totalPages: 1,
      },
    ],
    { title: "A", url: "https://flathub.org/apps/dev.a" },
  ],
  [
    "WordPress",
    wordPressSearch({ tag: "a" }),
    [
      {
        info: { pages: 1 },
        plugins: [
          {
            last_updated: "2026-01-01 9:21pm GMT",
            name: "A",
            slug: "a",
            tags: { a: "a" },
          },
        ],
      },
    ],
    {
      signals: { keywords: ["a"], pushedAt: "2026-01-01" },
      url: "https://wordpress.org/plugins/a/",
    },
  ],
  [
    "Hugging Face",
    huggingFaceSearch({ tag: "a", type: "datasets" }),
    [[{ id: "o/a", likes: 5, tags: ["a"] }]],
    { signals: { stars: 5 }, url: "https://huggingface.co/datasets/o/a" },
  ],
  [
    "Open Library",
    openLibrarySearch({ subject: "a" }),
    [
      {
        docs: [
          {
            author_name: ["Ada"],
            first_publish_year: 2000,
            key: "/works/1",
            title: "A",
          },
        ],
        numFound: 1,
      },
    ],
    { description: "Ada, 2000", url: "https://openlibrary.org/works/1" },
  ],
])("reads results of %s", async (_, source, bodies, expected) => {
  const { degraded, items } = await source.discover(
    createContext({ http: respondWith(bodies) })
  );

  expect(degraded).toBeUndefined();
  expect(items).toHaveLength(1);
  expect(items).toMatchObject([expected]);
});

describe("pages", () => {
  test("follow the cursor of Wikipedia", async () => {
    const page = (title: string) => ({
      query: { pages: [{ fullurl: `https://w.org/${title}`, title }] },
    });
    const urls: string[] = [];
    const http = respondWith([
      { continue: { gcmcontinue: "page|2" }, ...page("A") },
      page("B"),
    ]);

    const { items } = await wikipediaCategory({ category: "Bees" }).discover(
      createContext({ http: spyOn(http, urls) })
    );

    expect(items.map(({ title }) => title)).toEqual(["A", "B"]);
    expect(urls[0]).not.toContain("gcmcontinue");
    expect(urls[1]).toContain("gcmcontinue=page%7C2");
  });

  test("follow the links of Hugging Face", async () => {
    const urls: string[] = [];
    const http: HttpClient = {
      request: async (url) => ({
        headers: url.endsWith("cursor=2")
          ? {}
          : {
              link: '<https://huggingface.co/api/models?cursor=2>; rel="next"',
            },
        kind: "ok",
        status: 200,
        text: JSON.stringify([{ id: `o/${urls.length}`, likes: 1 }]),
      }),
    };

    const { items } = await huggingFaceSearch({ tag: "a" }).discover(
      createContext({ http: spyOn(http, urls) })
    );

    expect(items).toHaveLength(2);
    expect(urls[1]).toBe("https://huggingface.co/api/models?cursor=2");
  });

  test("stop at the limit", async () => {
    const http: HttpClient = {
      request: async () => ({
        headers: {},
        kind: "ok",
        status: 200,
        text: JSON.stringify({
          next: "more",
          results: ["a", "b", "c"].map((name) => ({
            repo_name: name,
            star_count: 0,
          })),
        }),
      }),
    };

    const { items } = await dockerHubSearch({ limit: 2, query: "a" }).discover(
      createContext({ http })
    );

    expect(items).toHaveLength(2);
  });

  test("are degraded when one of them or a detail fails", async () => {
    const discover = (source: Source, bodies: unknown[]) =>
      source.discover(createContext({ http: respondWith(bodies) }));
    const page = { next: "more", results: [{ repo_name: "a", star_count: 0 }] };

    const list = await discover(dockerHubSearch({ query: "a" }), [page]);
    const detail = await discover(pubSearch({ topic: "a" }), [
      { packages: [{ package: "a" }] },
    ]);

    expect(list).toMatchObject({ degraded: "HTTP 500", items: [{}] });
    expect(detail.degraded).toBe("HTTP 500");
  });
});

function spyOn(http: HttpClient, urls: string[]): HttpClient {
  return {
    request(url, options) {
      urls.push(url);
      return http.request(url, options);
    },
  };
}
