---
title: Lifecycle
description: When a project joins the list, and when it leaves.
---

Projects join and leave slowly, so a bad day on the network or a project close to a limit doesn't make your list flicker.

| Status      | In the README | Next step                                                                            |
| ----------- | ------------- | ------------------------------------------------------------------------------------ |
| `candidate` | No            | Listed when it still qualifies at least 6 days later, forgotten when it doesn't      |
| `listed`    | Yes           | Missing as soon as it is gone or no longer qualifies                                 |
| `missing`   | Yes           | Listed again when it qualifies, removed when it still doesn't at least 21 days later |
| `rejected`  | No            | Stays until you remove it from `rejects`, then starts as a candidate                 |

Projects from a source with `trusted: true` skip the waiting time, and so do pinned, included and imported ones. A project without a [matching rule](/rules/#projects-without-a-match) stays a candidate.

An entry isn't removed because a source stops returning it. Its repository, package or page is checked directly instead.

## Thresholds

Each threshold has a limit to `enter` the list and a more tolerant one to `exit` it:

```ts
// awesome.config.ts
thresholds: {
  stars: { enter: 30, exit: 20 },
  downloads: { enter: 100, exit: 50 },
  pushedDays: { enter: 365, exit: 540 },
},
```

A new project needs 30 stars here, but a listed one only leaves below 20. `pushedDays` counts the days since the last push or publish. `downloads` are monthly on npm and cover 90 days on crates.io. A project has to meet every threshold it has a number for, so a website without stars isn't held back by `stars`.

Set `thresholds` on a source to use other limits for its projects, or `false` to use none. A project that several sources find only has to meet the limits of one of them.

## Inspection

Thresholds only look at numbers. If you also want to check what a project contains, add an `inspection` to your config. It runs for every project that meets the thresholds:

```ts
// awesome.config.ts
inspection: {
  flags: ["documented"],
  async inspect({ repository }, { http }) {
    if (!repository) return { kind: "ok", flags: [] };

    const { name, owner } = repository;
    const readme = await http.request(
      `https://raw.githubusercontent.com/${owner}/${name}/HEAD/README.md`
    );
    if (readme.kind === "unknown") return readme;
    if (readme.kind === "gone") {
      return { kind: "ok", flags: [], exclusion: "no README" };
    }

    return {
      kind: "ok",
      flags: readme.text.includes("## Usage") ? ["documented"] : [],
    };
  },
},
markers: { documented: "📖" },
```

A new project with an `exclusion` isn't listed and appears under "Triage" in the report, and a listed one becomes missing. Projects from trusted sources stay in the list. List every flag that `inspect()` can return in `flags`.

An entry gets or loses one of these flags when two runs at least 6 days apart agree, so a short-lived change in a README doesn't show up in your list. When `inspect()` fails or returns `{ kind: "unknown", reason }`, nothing about the project changes.

`lintReadme()` returns the [awesome-lint](https://npmx.dev/package/awesome-lint) errors of a file, which helps if your list contains other awesome lists.

## Degraded sources

A source is degraded when it fails, when its result is incomplete, or when it returns less than 80% of the items of the last run. During that run, the projects it knows keep their status, and nothing new from it is added. A project that no source returns anymore belongs to the ones that returned it last, so a problem with any other source doesn't keep it in the list. This needs the [cache](/recipes/other-ci/#keep-the-cache) of the last run.

A source that shrank for good is only degraded once, because the next run compares with the new count.

## Unsafe runs

A run that removes more than 5% of the listed entries is unsafe. The files are still written so that you can review them, but `awesome update` exits with `2` and the report starts with a warning.

Entries that you reject yourself don't count. On a list with fewer than 20 entries, every other removal is unsafe.
