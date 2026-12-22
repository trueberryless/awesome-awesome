# `awesome-awesome` 😎

Deterministic engine for self-updating awesome lists.

## Features

- **Finds entries.** Adapters search npm, GitHub and crates.io and read files in git repositories, and you can write your own source.
- **Repeatable.** The same inputs always give the same bytes, so git only shows real changes.
- **Patient.** An outage never removes an entry, and dead projects leave after a grace period.
- **Yours to correct.** One YAML file pins, adds, rejects and rewrites entries.
- **No AI.** Sections come from an ordered list of rules in your config.

## Documentation

- [Getting started](https://github.com/trueberryless/awesome-awesome/blob/main/docs/src/content/docs/getting-started.md): set up a list and update it in CI
- [Contract](https://github.com/trueberryless/awesome-awesome/blob/main/docs/src/content/docs/contract.md): what you can rely on
- [Data files](https://github.com/trueberryless/awesome-awesome/blob/main/docs/src/content/docs/data-files.md): which files exist and who writes them
- [Rules](https://github.com/trueberryless/awesome-awesome/blob/main/docs/src/content/docs/rules.md): sort projects into sections
- [Lifecycle](https://github.com/trueberryless/awesome-awesome/blob/main/docs/src/content/docs/lifecycle.md): when projects join and leave the list
- [Adapters](https://github.com/trueberryless/awesome-awesome/blob/main/docs/src/content/docs/adapters.md): where projects come from
- [AI review](https://github.com/trueberryless/awesome-awesome/blob/main/docs/src/content/docs/recipes/ai-review.md): an optional job that comments on pull requests

## Project structure

This project uses pnpm workspaces. The package is in [`packages/awesome-awesome/`](https://github.com/trueberryless/awesome-awesome/tree/main/packages/awesome-awesome), and its documentation is in [`docs/`](https://github.com/trueberryless/awesome-awesome/tree/main/docs).

The tests replay recorded responses. `RECORD=1 pnpm test --run npm crates git` records them again, which needs a `GITHUB_TOKEN` for the ones from GitHub. The "Cassettes" workflow does the same and uploads the result.

## License

Licensed under the MIT License, Copyright © trueberryless.

See [LICENSE](https://github.com/trueberryless/awesome-awesome/blob/main/LICENSE) for more information.
