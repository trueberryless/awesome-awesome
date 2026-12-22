---
title: Rules
description: Sort projects into sections with an ordered list of rules.
---

Rules decide which section a project belongs to. They are checked from top to bottom, and the first match wins, so put specific rules before general ones:

```ts
// awesome.config.ts
rules: [
  { section: "official", source: "docs", sourceSection: "Integrations" },
  { section: "tools/cli", bin: true },
  { section: "themes", keywords: ["starlight-theme", "theme"] },
  { section: "plugins", peerDependencies: "@astrojs/starlight" },
],
```

A rule matches when all of its conditions match. Where a condition takes several values, one of them is enough:

| Condition          | Compared with                                                   |
| ------------------ | --------------------------------------------------------------- |
| `source`           | The `id` of a source that found the project                     |
| `sourceSection`    | The section in which that source lists the project              |
| `keywords`         | Keywords on npm and crates.io                                   |
| `topics`           | Topics on GitHub, GitLab or Forgejo                                                |
| `name`             | A regular expression for the title, package and repository names |
| `language`         | The main language on GitHub, or `Rust` for crates               |
| `peerDependencies` | Peer dependencies of the npm package                            |
| `bin`              | Whether the npm package has an executable                       |
| `isTemplate`       | Whether the repository is a template                            |

Keywords, topics, languages and peer dependencies ignore upper and lower case. A crate only has the keyword that `cratesSearch()` looked for.

To move a single project, use `overrides` in [`data/curated.yaml`](/data-files/#datacuratedyaml) instead of a rule.

## Projects without a match

A new project that matches no rule isn't listed. It appears under "Triage" in the report until you add a rule, an override or a reject. An entry that is already listed keeps its section.

`awesome why` shows which rule matched and everything the rules can look at:

```shell
npx awesome why npm:my-plugin
```

## Test your rules

`classify()` returns the `index` and `section` of the first match, or `undefined`. You can use it to cover your rules with a table of examples, here with [Vitest](https://vitest.dev):

```ts
import { classify, parseConfig } from "awesome-awesome";
import { expect, test } from "vitest";

import config from "./awesome.config.ts";

const signals = {
  bin: false,
  isTemplate: false,
  keywords: [],
  languages: [],
  names: [],
  peerDependencies: [],
  topics: [],
};

test.each([
  ["a theme", { keywords: ["starlight-theme"] }, "themes"],
  ["a command", { bin: true }, "tools/cli"],
])("sorts %s", (title, facts, section) => {
  const match = classify(parseConfig(config), {
    signals: { ...signals, ...facts },
    sources: [],
    title,
  });

  expect(match?.section).toBe(section);
});
```
