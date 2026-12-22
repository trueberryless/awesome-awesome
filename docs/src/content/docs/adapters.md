---
title: Adapters
description: Find projects on package registries, code forges and catalogs, or write your own source.
---

An adapter creates a source for `sources` in your config. If you only want to search for a few tags, a [topic](/topics/) creates the sources for you. All adapters accept these options in addition to their own:

| Option       | Content                                                                            |
| ------------ | ---------------------------------------------------------------------------------- |
| `id`         | Name for rules and reports, for example `npm:keywords:starlight-plugin` by default |
| `trusted`    | List projects without the [waiting time](/lifecycle/)                              |
| `thresholds` | Other [limits](/lifecycle/#thresholds) for this source, or `false` for none        |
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

## Code forges

`gitlabSearch()` and `forgejoSearch()` return repositories with a topic. They search gitlab.com and Codeberg, or another instance of GitLab, Forgejo or Gitea with `host`:

```ts
gitlabSearch({ topic: "atproto" });
forgejoSearch({ host: "gitea.com", topic: "atproto" });
```

## Package registries

| Adapter | Finds |
| --- | --- |
| `packagistSearch({ tag })` | PHP packages with a tag |
| `nugetSearch({ tag })` | .NET packages with a tag |
| `pubSearch({ topic })` | Dart and Flutter packages with a topic |
| `aurSearch({ keyword })` | Packages with a keyword in the Arch User Repository |
| `hexSearch({ query })` | Elixir and Erlang packages that match a text |
| `rubyGemsSearch({ query })` | Ruby gems that match a text |

## Catalogs

| Adapter | Finds |
| --- | --- |
| `flathubSearch({ query })` | Linux applications |
| `openVsxSearch({ query })` | Extensions for VS Code and compatible editors |
| `wordPressSearch({ tag })` | WordPress plugins with a tag |
| `dockerHubSearch({ query })` | Container images, at most 200 for one search |
| `artifactHubSearch({ query })` | Helm charts and other packages for Kubernetes |
| `huggingFaceSearch({ tag, type })` | Hugging Face `"models"` by default, or `"datasets"` or `"spaces"`. Likes count as `stars` |

A `query` also returns loose matches, so use rules that check for the right words, or a [topic](/topics/), which drops results without one of your tags.

## Articles and books

`wikipediaCategory()` returns the articles of a Wikipedia category without its subcategories, and `language` selects another edition than `en`. `openLibrarySearch()` returns books about a subject, the best rated first:

```ts
wikipediaCategory({ category: "Beekeeping" });
openLibrarySearch({ subject: "beekeeping", limit: 50 });
```

## Number of results

The adapters for forges, registries, catalogs, articles and books stop after 500 results. Set `limit` to change that.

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
