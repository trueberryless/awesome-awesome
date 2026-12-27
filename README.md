# `awesome-awesome` 😎

Deterministic engine for self-updating awesome lists.

## Features

- **Finds entries.** Adapters search npm, GitHub and crates.io and read files in git repositories, and you can write your own source.
- **Repeatable.** The same inputs always give the same bytes, so git only shows real changes.
- **Patient.** An outage never removes an entry, and dead projects leave after a grace period.
- **Yours to correct.** One YAML file pins, adds, rejects and rewrites entries.
- **No AI.** Sections come from an ordered list of rules in your config.

## Documentation

- [Getting started](https://awesome-awesome-awesome.netlify.app/getting-started/): set up a list and update it in CI
- [Contract](https://awesome-awesome-awesome.netlify.app/contract/): what you can rely on
- [Data files](https://awesome-awesome-awesome.netlify.app/data-files/): which files exist and who writes them
- [Rules](https://awesome-awesome-awesome.netlify.app/rules/): sort projects into sections
- [Lifecycle](https://awesome-awesome-awesome.netlify.app/lifecycle/): when projects join and leave the list
- [Adapters](https://awesome-awesome-awesome.netlify.app/adapters/): where projects come from
- [AI review](https://awesome-awesome-awesome.netlify.app/recipes/ai-review/): an optional job that comments on pull requests

## Project structure

This project uses pnpm workspaces. The package is in [`packages/awesome-awesome/`](https://github.com/trueberryless/awesome-awesome/tree/main/packages/awesome-awesome), and its documentation is in [`docs/`](https://github.com/trueberryless/awesome-awesome/tree/main/docs).

The tests replay recorded responses. `RECORD=1 pnpm test --run npm crates git` records them again, which needs a `GITHUB_TOKEN` for the ones from GitHub. The "Cassettes" workflow does the same and uploads the result.

## License

Licensed under the MIT License, Copyright © trueberryless.

See [LICENSE](https://github.com/trueberryless/awesome-awesome/blob/main/LICENSE) for more information.
