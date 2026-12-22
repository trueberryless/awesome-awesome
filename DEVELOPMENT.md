# Development

This repository is a pnpm workspace:

- [`packages/awesome-awesome/`](packages/awesome-awesome) contains the package.
- [`list/`](list) contains the Awesome Awesome list. The "Update" workflow writes its `README.md` and `CONTRIBUTING.md` to the root.
- [`docs/`](docs) contains the documentation.

## Tests

The tests replay recorded responses. `RECORD=1 pnpm test --run npm crates git` records them again, which needs a `GITHUB_TOKEN` for the ones from GitHub. The "Cassettes" workflow does the same and uploads the result.

## Benchmark

`pnpm bench` builds the list from the snapshot in `list/cassettes/`, without the network. It writes the results to `list/benchmark.json` and `docs/src/content/docs/benchmark.md`. Commit both when they change.

`RECORD=1 pnpm bench:record` replaces the snapshot and needs a `GITHUB_TOKEN`. The "Record benchmark" workflow does the same and pushes the result to the branch `chore/bench-snapshot`.
