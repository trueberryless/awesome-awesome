---
title: Contract
description: What you can rely on when awesome-awesome updates your list.
---

An update runs without anyone watching, so `awesome-awesome` makes three promises about what it does to your repository.

## The same inputs give the same bytes

The state, the README and the report depend only on your files, the cache, the answers of the sources and the date. The order of search results, the language of the machine and the environment make no difference. You can replace the date with `--now` to repeat a run.

A [custom source](/adapters/#write-your-own) has to keep this promise too. Use the `now` it receives instead of the clock.

## Git only changes when an entry changes

Star counts, download numbers and the time of the last check never end up in committed files. When nothing happened to your projects, an update leaves git untouched.

## Trouble on the network removes nothing

Every answer falls into one of three groups, and only a clear "gone" counts against an entry:

| Result    | When                                                                                                                                                              |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ok`      | The project answers                                                                                                                                               |
| `gone`    | HTTP 404 or 410, a domain that doesn't exist, a package that is unpublished, deprecated or yanked, or a repository that is archived, disabled, private or missing |
| `unknown` | Everything else, such as a timeout, a TLS error, an unreachable host, or HTTP 403, 429 and 5xx                                                                    |

An `unknown` answer never changes the status of an entry.

Without `GITHUB_TOKEN`, only the public page of a GitHub repository is requested. A missing repository is still noticed, but an archived one isn't.

Rate limits, timeouts and server errors are retried with growing pauses. Unchanged responses come from `.cache/`, which the [workflow](/getting-started/#update-the-list-in-ci) keeps between runs. The cache also remembers how many items each source returned, which is how a [shrinking source](/lifecycle/#degraded-sources) is noticed.

## No AI

The engine never calls a language model. If you want one to look at a pull request, use a [separate job](/recipes/ai-review/).
