# awesome-awesome

## 0.1.4

### Patch Changes

- [#16](https://github.com/trueberryless/awesome-awesome/pull/16) [`f0a67c0`](https://github.com/trueberryless/awesome-awesome/commit/f0a67c071a4dfd09dfc7ffbda049c7386c1eb26a) Thanks [@trueberryless](https://github.com/trueberryless)! - Fixes a source's `downloads` threshold being ignored for a repository that another source returns, which listed projects that didn't qualify

- [#15](https://github.com/trueberryless/awesome-awesome/pull/15) [`1288102`](https://github.com/trueberryless/awesome-awesome/commit/12881026bf8ff6b7cf9ee5c9501ff4ab11dbecca) Thanks [@trueberryless](https://github.com/trueberryless)! - Updates the homepage and the links in the README to the new documentation at https://awesome-awesome-awesome.netlify.app/

## 0.1.3

### Patch Changes

- [#13](https://github.com/trueberryless/awesome-awesome/pull/13) [`2ff846f`](https://github.com/trueberryless/awesome-awesome/commit/2ff846f48fb7644ef32093c9dc960bf1db796813) Thanks [@trueberryless](https://github.com/trueberryless)! - Fixes packages showing the title and description of their repository when their source uses the repository as the `url`

## 0.1.2

### Patch Changes

- [#11](https://github.com/trueberryless/awesome-awesome/pull/11) [`0fb097b`](https://github.com/trueberryless/awesome-awesome/commit/0fb097b9bba15d70c11290f0aaecd7393a7f2b78) Thanks [@trueberryless](https://github.com/trueberryless)! - Fixes pinned and included projects without a `title` or `description` showing only their address. They use the title and description of their page or package instead.

- [#11](https://github.com/trueberryless/awesome-awesome/pull/11) [`0fb097b`](https://github.com/trueberryless/awesome-awesome/commit/0fb097b9bba15d70c11290f0aaecd7393a7f2b78) Thanks [@trueberryless](https://github.com/trueberryless)! - Fixes `awesome check` failing for a new list that only has candidates, which kept the first update from ever being committed

- [#11](https://github.com/trueberryless/awesome-awesome/pull/11) [`0fb097b`](https://github.com/trueberryless/awesome-awesome/commit/0fb097b9bba15d70c11290f0aaecd7393a7f2b78) Thanks [@trueberryless](https://github.com/trueberryless)! - Fixes entries of `awesome import` losing their title, description and section, or leaving the list because of the thresholds. Entries imported with an earlier version aren't marked in `data/state.json`, so add `"imported": true` to those you want to keep as they are.

- [#11](https://github.com/trueberryless/awesome-awesome/pull/11) [`0fb097b`](https://github.com/trueberryless/awesome-awesome/commit/0fb097b9bba15d70c11290f0aaecd7393a7f2b78) Thanks [@trueberryless](https://github.com/trueberryless)! - Fixes packages of other people being able to rename, describe or remove the entry of a repository by linking to it. An entry for a repository that a source returns itself now uses the title, description and status of the repository, so some titles can change once from the package name to the repository name.

- [#11](https://github.com/trueberryless/awesome-awesome/pull/11) [`0fb097b`](https://github.com/trueberryless/awesome-awesome/commit/0fb097b9bba15d70c11290f0aaecd7393a7f2b78) Thanks [@trueberryless](https://github.com/trueberryless)! - Fixes `overrides` being ignored for entries of a source that is degraded

- [#11](https://github.com/trueberryless/awesome-awesome/pull/11) [`0fb097b`](https://github.com/trueberryless/awesome-awesome/commit/0fb097b9bba15d70c11290f0aaecd7393a7f2b78) Thanks [@trueberryless](https://github.com/trueberryless)! - Fixes `rejects` counting as unsafe removals, which stopped the update of small lists after a single rejected entry

- [#11](https://github.com/trueberryless/awesome-awesome/pull/11) [`0fb097b`](https://github.com/trueberryless/awesome-awesome/commit/0fb097b9bba15d70c11290f0aaecd7393a7f2b78) Thanks [@trueberryless](https://github.com/trueberryless)! - Fixes projects that are gone staying in the list for as long as any unrelated source was degraded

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
