---
"awesome-awesome": minor
---

Adds the `inspection`, `directory` and source `priority` options, and the `--snapshot` and `--record` flags for `awesome update`, `awesome import` and `awesome compare`

- `inspection` checks the content of each project, for example its README. It can keep a project out of the list or give it a flag.
- `directory` lets a list live in a folder while its README is written to the root of the repository.
- `priority` decides which source provides the title, URL and description of a project.
- `--snapshot` answers from recorded files instead of the network, and `--record` adds missing answers to them.

Sources can use their own flags, and `markers` accepts more than one emoji for a flag. `parseList()` and `lintReadme()` are exported to read and check other awesome lists.
