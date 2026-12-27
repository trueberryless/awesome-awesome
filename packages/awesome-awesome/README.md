# `awesome-awesome` 😎

Deterministic engine for self-updating awesome lists.

## Features

- **Finds entries.** Name a topic, and it is searched on GitHub, GitLab, npm, Flathub, Hugging Face and many other platforms. You can also write your own source.
- **Repeatable.** The same inputs always give the same bytes, so git only shows real changes.
- **Patient.** An outage never removes an entry, and dead projects leave after a grace period.
- **Yours to correct.** One YAML file pins, adds, rejects and rewrites entries.
- **Runs anywhere.** GitHub Actions, GitLab CI, Forgejo Actions, Tangled spindles or a cron job.
- **No AI.** Sections come from an ordered list of rules in your config.

## Usage

```shell
npm install --save-dev awesome-awesome
npx awesome update
```

The [getting started guide](https://awesome-awesome-awesome.netlify.app/getting-started/) shows how to set up a list.

## Documentation

- [Getting started](https://awesome-awesome-awesome.netlify.app/getting-started/): set up a list and update it in CI
- [Topics](https://awesome-awesome-awesome.netlify.app/topics/): search many platforms with a few tags
- [Contract](https://awesome-awesome-awesome.netlify.app/contract/): what you can rely on
- [Data files](https://awesome-awesome-awesome.netlify.app/data-files/): which files exist and who writes them
- [Rules](https://awesome-awesome-awesome.netlify.app/rules/): sort projects into sections
- [Lifecycle](https://awesome-awesome-awesome.netlify.app/lifecycle/): when projects join and leave the list
- [Adapters](https://awesome-awesome-awesome.netlify.app/adapters/): where projects come from
- [Run it on any CI](https://awesome-awesome-awesome.netlify.app/recipes/other-ci/): GitLab, Forgejo, Tangled and cron
- [AI review](https://awesome-awesome-awesome.netlify.app/recipes/ai-review/): an optional job that comments on pull requests

## License

Licensed under the MIT license, Copyright © trueberryless.

See [LICENSE](https://github.com/trueberryless/awesome-awesome/blob/main/LICENSE) for more information.
