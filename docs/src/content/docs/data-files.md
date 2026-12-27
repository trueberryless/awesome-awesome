---
title: Data files
description: The files in a list repository, and who writes each of them.
---

A list repository contains files that you write and files that `awesome-awesome` writes. It never writes to your files, and your edits to its files are overwritten.

| File                 | Written by        | Content                                   |
| -------------------- | ----------------- | ----------------------------------------- |
| `awesome.config.ts`  | You               | Sources, sections, rules and limits       |
| `README.template.md` | You               | The text around the entries, optional     |
| `data/curated.yaml`  | You               | Corrections to single entries             |
| `data/state.json`    | `awesome-awesome` | Every known project                       |
| `README.md`          | `awesome-awesome` | The list                                  |
| `CONTRIBUTING.md`    | `awesome-awesome` | How to add or change an entry             |
| `.awesome/`          | `awesome-awesome` | Reports, not committed                    |
| `.cache/`            | `awesome-awesome` | Responses and the last run, not committed |

## `awesome.config.ts`

| Option         | Content                                                                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`         | Name of the list                                                                                                                                 |
| `repository`   | URL of the list on any platform                                                                                                                        |
| `topic`        | Tags to search on many platforms, see [topics](/topics/). It provides defaults for `sources`, `sections`, `rules` and `thresholds` |
| `sources`      | Where projects come from, see [adapters](/adapters/). When several sources know a project, the first one provides its title, URL and description |
| `sections`     | The sections in their final order. Each has an `id`, a `title`, an optional Markdown `intro` and optional `subsections`                          |
| `rules`        | How projects are sorted into sections, see [rules](/rules/)                                                                                      |
| `thresholds`   | Limits for `stars`, `downloads` and `pushedDays`, see [lifecycle](/lifecycle/#thresholds)                                                        |
| `sortPrefixes` | Prefixes to ignore when sorting, such as `starlight-`. `@scope/` stands for every npm scope                                                      |
| `directory`    | Folder of the list, when it isn't the root of the repository |
| `inspection`   | A check of the content of each project, see [lifecycle](/lifecycle/#inspection) |
| `markers`      | Emojis for each flag you want to show                                                                                                          |

The flags for `markers` are `cli`, `crate`, `npm`, `official`, `pinned` and `template`. A project gets `pinned` from `data/curated.yaml` and `official` from the `flags` option of a source. The others are detected. You can also use your own flags, which come from the `flags` of a source or an [inspection](/lifecycle/#inspection).

With `directory: "list"`, all of these files are in `list/`, except for `README.md` and `CONTRIBUTING.md`, which are written to the root of the repository. Run the commands in the folder or pass it as `--cwd`.

## `data/curated.yaml`

Everything in this file beats the sources and the rules. All four keys are optional:

```yaml
pinned:
  - npm:@astrojs/starlight
includes:
  - url: https://example.com/guide
    section: guides
    title: The Guide
    description: Explains everything.
rejects:
  - id: npm:some-spam
    reason: Not related to Starlight.
overrides:
  https://github.com/me/my-plugin:
    section: plugins
    description: A better description.
```

- `pinned` entries come first in their section.
- `includes` adds projects that no source finds. Without a `title` or `description`, they use those of the page, repository or package.
- `rejects` keeps a project out for as long as it is in this file.
- `overrides` replaces the `section`, `title` or `description` of an entry.

Pinned, included and [imported](/getting-started/#create-a-list) projects skip the thresholds and the waiting time, but they still leave the list when they are gone. A subsection is written as `section/subsection`.

You can refer to a project by its id, one of its aliases or its URL.

## `data/state.json`

The state holds one object per project, sorted by id:

```json
{
  "id": "gh:123456",
  "aliases": ["npm:my-plugin"],
  "title": "my-plugin",
  "url": "https://github.com/me/my-plugin",
  "description": "A better description.",
  "section": "plugins",
  "flags": ["npm"],
  "status": "listed",
  "since": { "candidate": "2026-06-01", "listed": "2026-06-08" }
}
```

`pending` appears while a flag of an [inspection](/lifecycle/#inspection) waits for its second run. `imported` marks the entries of `awesome import`, which keep their title, description and section.

A repository is identified by its number on GitHub, so it keeps its history when it is renamed:

| Id                   | Project                              |
| -------------------- | ------------------------------------ |
| `gh:<number>`        | A GitHub repository                  |
| `gh:<number>/<path>` | A folder in a GitHub repository      |
| `npm:<name>`         | A package without a known repository |
| `crates:<name>`      | A crate without a known repository   |
| `atstore:<id>`       | An app from a custom atstore source  |
| `url:<address>`      | Any other page                       |

Projects from several sources are merged when they link to the same repository or package. When a source returns the repository itself, packages that link to it only add flags, their update date and downloads, and the names and keywords that [rules](/rules/) look at. They can't rename or remove the entry, because anyone can publish a package that names your repository.

## `README.template.md`

The template needs `{{toc}}` and `{{sections}}` exactly once. Sections without entries are left out. No URL appears twice, so a project that the template links to is not listed again and shows up under "Triage" in the report.

## The report

`awesome update` writes `.awesome/report.md` and `.awesome/report.json` with the groups Added, Removed, Moved, Updated, Triage and Degraded sources. `awesome compare` writes `compare.md` and `compare.json` to the same folder.
