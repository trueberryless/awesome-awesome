---
title: Adapters
description: Find projects on npm, GitHub and crates.io, or write your own source.
---

An adapter creates a source for `sources` in your config. Four of them are built in, and all of them accept these options in addition to their own:

| Option       | Content                                                                            |
| ------------ | ---------------------------------------------------------------------------------- |
| `id`         | Name for rules and reports, for example `npm:keywords:starlight-plugin` by default |
| `trusted`    | List projects without the [waiting time](/lifecycle/)                              |
| `thresholds` | Other [limits](/lifecycle/#thresholds) for this source, or `false` for none        |
| `priority`   | Sources with a higher number win when several provide a title, URL or description  |
| `flags`      | Flags for every project, such as `["official"]`                                    |

## `npmSearch()`

Returns every package for a [search text](https://github.com/npm/registry/blob/main/docs/REGISTRY-API.md#get-v1search):

```ts
npmSearch({ query: "keywords:starlight-plugin" });
```

## `githubSearch()`

Returns every repository for a [search query](https://docs.github.com/en/search-github/searching-on-github/searching-for-repositories):

```ts
githubSearch({ query: "topic:atproto" });
```

It needs a token in `GITHUB_TOKEN`, and the default token of GitHub Actions is enough. GitHub returns at most 1,000 results for one search, so larger searches are split by creation date.

## `cratesSearch()`

Returns every crate with a keyword:

```ts
cratesSearch({ keyword: "atproto" });
```

## `gitFiles()`

Reads files from a git repository, which is handy for projects that keep a list in their docs. Only the files that match `paths` are downloaded, and `parse` turns them into items:

```ts
gitFiles({
  id: "starlight-docs",
  repository: "https://github.com/withastro/starlight",
  paths: ["/docs/src/content/docs/resources/plugins.mdx"],
  trusted: true,
  parse: (files) =>
    [...files.values()].flatMap((text) =>
      [...text.matchAll(/href="(https:[^"]+)"\s+title="([^"]+)"/g)].map(
        ([, url, title]) => ({ title, url })
      )
    ),
});
```

`paths` uses the syntax of `.gitignore`. Set `ref` to read another branch or a tag.

If the file is another awesome list, `parseList()` returns the `title`, `url` and `description` of its entries. It also returns the `headings` above each entry and the `parents`, which are the titles of the list items around it.

## Write your own

A source is an object with an `id` and a `discover()` function that returns items. Each item needs an `id` or a `url`:

```ts
import type { Source } from "awesome-awesome";

export function appDirectory(): Source {
  return {
    id: "app-directory",
    async discover({ http }) {
      const result = await http.request("https://apps.example.com/api/apps");
      if (result.kind !== "ok") return { degraded: result.reason, items: [] };

      const apps: { name: string; repository: string; website: string }[] =
        JSON.parse(result.text);
      return {
        items: apps.map(({ name, repository, website }) => ({
          title: name,
          url: website,
          links: [repository],
        })),
      };
    },
  };
}
```

Return `degraded` with a reason when the result is incomplete, so that nothing is removed because of it. An error in `discover()` has the same effect.

`discover()` receives `http`, `git`, `github` and `now`. Use `http` instead of `fetch()` to get retries, rate limits and the cache. The order of the items doesn't matter.

Items can say more about a project:

| Field         | Content                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------ |
| `title`       | Name of the project                                                                        |
| `description` | Any text, which is reduced to plain text with at most 160 characters                       |
| `links`       | Repository and homepage, used to recognize the project in other sources                    |
| `section`     | Section in the source, for the `sourceSection` condition of a [rule](/rules/)              |
| `flags`       | Flags such as `official`, or your own                                                                   |
| `signals`     | Numbers and keywords for thresholds and rules, such as `stars`, `downloads` and `keywords` |
| `status`      | `{ kind: "ok" }` or `{ kind: "gone", reason }`, if the source knows it                     |
