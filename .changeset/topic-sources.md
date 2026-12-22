---
"awesome-awesome": minor
---

Adds the `topic` option with `tags`, `context`, `exclude` and `platforms`, which builds a list from a few tags that are searched on many platforms

- `context` and `exclude` tell projects apart that share a name. Ambiguous ones appear under "Triage" in the report.
- A list with a `topic` gets default sources, sections, rules and thresholds, and `README.template.md` is optional for every list.
- `topicSources()` creates the same sources for lists that combine them with their own.
- New adapters: `gitlabSearch()`, `forgejoSearch()`, `packagistSearch()`, `nugetSearch()`, `pubSearch()`, `hexSearch()`, `rubyGemsSearch()`, `aurSearch()`, `flathubSearch()`, `openVsxSearch()`, `wordPressSearch()`, `dockerHubSearch()`, `artifactHubSearch()`, `huggingFaceSearch()`, `wikipediaCategory()` and `openLibrarySearch()`.

Projects on GitHub can be listed without `GITHUB_TOKEN`, and `repository` accepts a URL on any platform.
