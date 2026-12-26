# awesome-awesome

## 0.1.1

### Patch Changes

- [#5](https://github.com/trueberryless/awesome-awesome/pull/5) [`796c5de`](https://github.com/trueberryless/awesome-awesome/commit/796c5de70db98e69358d712033d473cca986356a) Thanks [@trueberryless](https://github.com/trueberryless)! - Refactors how tracking parameters are removed from URLs.

## 0.1.0

### Minor Changes

- [`4f495e2`](https://github.com/trueberryless/awesome-awesome/commit/4f495e2a2a82c0b4aa3728cc4741af050a61519b) Thanks [@trueberryless](https://github.com/trueberryless)! - Adds the `awesome` command with `update`, `import`, `render`, `check`, `why` and `compare`, which generates an awesome list from npm, GitHub, crates.io, git repositories and custom sources.

- [#2](https://github.com/trueberryless/awesome-awesome/pull/2) [`c4864bb`](https://github.com/trueberryless/awesome-awesome/commit/c4864bbe5819054bdf99917f4b5a34e57c0b3278) Thanks [@trueberryless](https://github.com/trueberryless)! - Adds the `inspection` and `directory` options, and the `--snapshot` and `--record` flags for `awesome update`, `awesome import` and `awesome compare`
  
  - `inspection` checks the content of each project, for example its README. It can keep a project out of the list or give it a flag.
  - `directory` lets a list live in a folder while its README is written to the root of the repository.
  - `--snapshot` answers from recorded files instead of the network, and `--record` adds missing answers to them.
  
  Sources can use their own flags, and `markers` accepts more than one emoji for a flag. `lintReadme()` is exported to check a README with awesome-lint.

- [#3](https://github.com/trueberryless/awesome-awesome/pull/3) [`9c6c22e`](https://github.com/trueberryless/awesome-awesome/commit/9c6c22e0660f4e36ee41fcb0d41969dbae8a2898) Thanks [@trueberryless](https://github.com/trueberryless)! - Adds the `topic` option with `tags`, `context`, `exclude` and `platforms`, which builds a list from a few tags that are searched on many platforms
  
  - `context` and `exclude` tell projects apart that share a name. Ambiguous ones appear under "Triage" in the report.
  - A list with a `topic` gets default sources, sections, rules and thresholds, and `README.template.md` is optional for every list.
  - `topicSources()` creates the same sources for lists that combine them with their own.
  - New adapters: `gitlabSearch()`, `forgejoSearch()`, `packagistSearch()`, `nugetSearch()`, `pubSearch()`, `hexSearch()`, `rubyGemsSearch()`, `aurSearch()`, `flathubSearch()`, `openVsxSearch()`, `wordPressSearch()`, `dockerHubSearch()`, `artifactHubSearch()`, `huggingFaceSearch()`, `wikipediaCategory()` and `openLibrarySearch()`.
  
  Projects on GitHub can be listed without `GITHUB_TOKEN`, and `repository` accepts a URL on any platform.
