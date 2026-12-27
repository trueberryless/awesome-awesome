---
title: Topics
description: Build a list from a few tags that are searched on many platforms.
---

A topic is the shortest way to a list. You name the tags that projects about your topic use, and `awesome-awesome` searches for them on GitHub, GitLab, npm, Flathub, Hugging Face and [many other platforms](#platforms):

```ts
// awesome.config.ts
import { defineConfig } from "awesome-awesome";

export default defineConfig({
  name: "Awesome AT Protocol",
  repository: "https://github.com/me/awesome-atproto",
  topic: { tags: ["atproto", "bluesky"] },
});
```

A project that several platforms know becomes a single entry when they link to the same repository.

## Words with several meanings

Many names mean more than one thing. Mastodon is a social network, a metal band and an extinct animal, so its tag alone doesn't prove much. Add `context` with words that confirm the meaning, and `exclude` with words that rule it out:

```ts
// awesome.config.ts
topic: {
  tags: ["mastodon"],
  context: ["fediverse", "activitypub", "social network"],
  exclude: ["metal band"],
},
```

These words are searched in the name, the description and the tags of a project. Case and punctuation don't matter, but only whole words match, so `mastodon` doesn't find "mastodons".

- A project with a word from `exclude` is kept out, and it leaves the list if it is already there.
- With `context`, a new project needs one of its words or a second one of your `tags`.
- A listed project stays when its description stops mentioning the topic.

Projects that are held back appear under "Triage" in `.awesome/report.md` with the reason. Add the good ones to `includes` in [`data/curated.yaml`](/data-files/#datacuratedyaml), and use the others to find better words for `context` and `exclude`. The words can't judge how useful a project is, so expect to add a few entries to `rejects` as well.

Pinned, included and imported projects and those from sources with `trusted: true` aren't checked.

## Platforms

Every platform is searched unless you choose some with `platforms`:

```ts
topic: { tags: ["atproto"], platforms: ["github", "gitlab", "npm"] },
```

| Platform             | Finds                                         |
| -------------------- | --------------------------------------------- |
| `github`             | Repositories on GitHub, which needs a token   |
| `gitlab`             | Projects on gitlab.com                        |
| `codeberg`           | Repositories on Codeberg                      |
| `npm`                | JavaScript packages                           |
| `crates`             | Rust crates                                   |
| `packagist`          | PHP packages                                  |
| `nuget`              | .NET packages                                 |
| `pub`                | Dart and Flutter packages                     |
| `hex`                | Elixir and Erlang packages                    |
| `rubygems`           | Ruby gems                                     |
| `aur`                | Packages in the Arch User Repository          |
| `flathub`            | Linux applications                            |
| `openvsx`            | Extensions for VS Code and compatible editors |
| `wordpress`          | WordPress plugins                             |
| `docker`             | Container images on Docker Hub                |
| `artifacthub`        | Helm charts and other packages for Kubernetes |
| `models`, `datasets` | Models and datasets on Hugging Face           |

Only GitHub needs a token, in `GITHUB_TOKEN`. Codeberg refuses automated searches when it is busy. A platform that refuses a search is listed under "Degraded sources" in the report, and the update continues without it.

PyPI is missing because it has no search API. Python projects are found through their repositories.

## Defaults

A topic also fills in the options you leave out:

- `sections` and `rules` sort projects by kind, such as applications, editor extensions and models, and then by programming language. Everything else goes to "More". Your own `sections` replace both.
- `thresholds` are 10 stars, 100 downloads and an update in the last two years. Listed projects stay until they fall below 5 stars or 50 downloads, or aren't updated for three years.
- `sources` are all platforms.

A project only has to meet the [thresholds](/lifecycle/#thresholds) its platform has numbers for. Raise them when a popular topic brings too many small projects.

To combine the platforms with your own sources, create them with `topicSources()`:

```ts
// awesome.config.ts
import { defineConfig, gitlabSearch, topicSources } from "awesome-awesome";

const tags = ["atproto", "bluesky"];

export default defineConfig({
  name: "Awesome AT Protocol",
  repository: "https://github.com/me/awesome-atproto",
  topic: { tags },
  sources: [
    ...topicSources({ tags }),
    gitlabSearch({ host: "gitlab.example.com", topic: "atproto" }),
  ],
});
```

Their ids are the platform and the tag, for example `npm:atproto`, which you can use in the `source` condition of a [rule](/rules/).

## Topics that aren't software

Most of these platforms are about software. For other topics, use [`wikipediaCategory()` and `openLibrarySearch()`](/adapters/#articles-and-books) or [write your own source](/adapters/#write-your-own).
