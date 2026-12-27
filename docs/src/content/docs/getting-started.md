---
title: Getting started
description: Set up a list repository and keep it up to date.
---

`awesome-awesome` generates the README of an awesome list. You describe where projects come from and which sections exist, and the `awesome` command finds the projects, sorts them into sections and removes the ones that are gone. You need Node.js 24 or later.

## Create a list

Install the package in the repository of your list:

```shell
npm install --save-dev awesome-awesome
```

Create `awesome.config.ts`. A [topic](/topics/) with a few tags is enough to search many platforms and to get default sections:

```ts
// awesome.config.ts
import { defineConfig } from "awesome-awesome";

export default defineConfig({
  name: "Awesome AT Protocol",
  repository: "https://github.com/me/awesome-atproto",
  topic: { tags: ["atproto", "bluesky"] },
});
```

If you want to decide where projects come from and how they are sorted, set the [sources](/adapters/), sections and [rules](/rules/) yourself. This list collects Starlight plugins from npm and has a single section:

```ts
// awesome.config.ts
import { defineConfig, npmSearch } from "awesome-awesome";

export default defineConfig({
  name: "Awesome Starlight",
  repository: "https://github.com/me/awesome-starlight",
  sources: [npmSearch({ query: "keywords:starlight-plugin" })],
  sections: [{ id: "plugins", title: "Plugins" }],
  rules: [{ section: "plugins", keywords: "starlight-plugin" }],
});
```

To write your own introduction, create `README.template.md` with everything around the entries. Without it, the README gets a short default one. The entries replace `{{sections}}`, and the table of contents replaces `{{toc}}`:

```md
# Awesome AT Protocol [![Awesome](https://awesome.re/badge.svg)](https://awesome.re)

> Apps, tools and libraries for the AT Protocol.

## Contents

{{toc}}

{{sections}}
```

Keep the reports and the cache out of git:

```text
# .gitignore
.awesome/
.cache/
```

If you already have a list, start from its entries. Entries keep their title and description, and their section when its title matches one in your config:

```shell
npx awesome import README.md
```

Imported entries skip the thresholds, but they still leave the list when they are gone. Use `overrides` in [`data/curated.yaml`](/data-files/#datacuratedyaml) to change one later, or `rejects` to remove it.

Then run the first update. A token in `GITHUB_TOKEN` is optional, but `awesome-awesome` needs it to search GitHub and to see stars:

```shell
npx awesome update
```

New projects appear in the README after they [qualify twice](/lifecycle/), at least six days apart. To list them right away, set `trusted: true` on their source.

## Commands

| Command                         | What it does                                                                                             |
| ------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `awesome update`                | Finds projects and writes the state, the README, the contributing guide and a report                     |
| `awesome import <README>`       | Adds the entries of an existing README, given as a path or URL                                           |
| `awesome render`                | Writes the README and the contributing guide from the state                                              |
| `awesome check`                 | Checks the data, the generated files and the [awesome-lint](https://npmx.dev/package/awesome-lint) rules |
| `awesome why <id or URL>`       | Explains the status and section of a project, based on the last update                                   |
| `awesome compare <path or URL>` | Shows what other lists have that yours doesn't, and why                                                  |

Every command accepts `--cwd` with the folder of the list and `--now` with a date that replaces today. `awesome check --offline` skips the one lint rule that needs the GitHub API. It asks for a description, a license and the topics `awesome` and `awesome-list` on your repository.

To run a command without the network, record the answers first. `awesome update --snapshot recorded --record` saves them to the folder `recorded`, and `awesome update --snapshot recorded` only uses the saved ones. `awesome import` and `awesome compare` accept the same options. Answers that aren't recorded count as unknown, so they never remove an entry.

Commands exit with `0` when they succeed and with `1` when they fail. `awesome update` exits with `2` when the result is [unsafe](/lifecycle/#unsafe-runs).

## Update the list in CI

This workflow for GitHub Actions updates the list every week. For GitLab, Forgejo, Tangled and cron, see [Run it on any CI](/recipes/other-ci/). It commits only when something changed and uses the report as the commit body:

```yaml
# .github/workflows/update.yaml
name: Update

on:
  schedule:
    - cron: "0 5 * * 1"
  workflow_dispatch:

permissions:
  contents: write

concurrency: update

jobs:
  update:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - uses: actions/cache@v6
        with:
          path: .cache
          key: awesome-${{ github.run_id }}
          restore-keys: awesome-
      - run: npm ci
      - run: npx awesome update
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
      - run: npx awesome check --offline
      - run: |
          git add README.md CONTRIBUTING.md data/state.json
          git diff --cached --quiet && exit 0
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          { echo "chore: update list"; echo; cat .awesome/report.md; } | git commit -F -
          git push
```

The first run only commits candidates, and the list fills up a week later.

An unsafe update stops the workflow before the commit. Run `awesome update` locally to review it, and commit the result yourself if it is right.
