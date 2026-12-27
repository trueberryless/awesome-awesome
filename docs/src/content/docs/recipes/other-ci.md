---
title: Run it on any CI
description: Update a list with GitLab CI, Forgejo Actions, Tangled spindles or cron.
---

An update is a command that writes files, so it runs on every system with Node.js 24 and git. Your job always does the same three things: run `awesome update`, commit the files when they changed, and push.

Put the first two into a script, so that the workflow only has to push:

```shell
# update.sh
set -e
npm ci
npx awesome update
npx awesome check --offline

git add README.md CONTRIBUTING.md data/state.json
git diff --cached --quiet && exit 0
git config user.name "awesome-bot"
git config user.email "awesome-bot@example.com"
{ echo "chore: update list"; echo; cat .awesome/report.md; } | git commit -F -
```

An [unsafe update](/lifecycle/#unsafe-runs) stops the script before the commit.

## GitHub token

A token is optional. Without one, the repository search on GitHub is skipped, and projects on GitHub that other platforms find are checked through their public page. The list then has no star counts for them.

To include GitHub, create a [fine-grained token](https://github.com/settings/personal-access-tokens) with access to public repositories only, and save it as the secret `GH_TOKEN`. The examples pass it on as `GITHUB_TOKEN`.

## GitLab CI

Turn on **Settings > CI/CD > Job token permissions > Allow Git push requests to the repository**, which lets the job push with its own token. Then add a weekly schedule under **Build > Pipeline schedules**:

```yaml
# .gitlab-ci.yml
update:
  image: node:24
  rules:
    - if: $CI_PIPELINE_SOURCE == "schedule"
  variables:
    GITHUB_TOKEN: $GH_TOKEN
  cache:
    key: awesome
    paths: [.cache/]
  script:
    - sh update.sh
    - git push "https://gitlab-ci-token:$CI_JOB_TOKEN@$CI_SERVER_HOST/$CI_PROJECT_PATH.git" "HEAD:$CI_DEFAULT_BRANCH"
```

Without `GH_TOKEN`, remove the `variables`.

## Forgejo Actions

Replace `docker` with a label of your runner:

```yaml
# .forgejo/workflows/update.yaml
on:
  schedule:
    - cron: "0 5 * * 1"
  workflow_dispatch:

jobs:
  update:
    runs-on: docker
    container:
      image: node:24
    steps:
      - uses: https://data.forgejo.org/actions/checkout@v7
      - uses: https://data.forgejo.org/actions/cache@v6
        with:
          path: .cache
          key: awesome-${{ github.run_id }}
          restore-keys: awesome-
      - run: sh update.sh
        env:
          GITHUB_TOKEN: ${{ secrets.GH_TOKEN }}
      - run: git push
```

Keep the `env` even without a token. `GITHUB_TOKEN` can contain a token for Forgejo, which GitHub doesn't accept.

## Tangled spindles

A spindle clones over HTTPS, so pushing needs an SSH key. Create one for this job, add the public key to your account and save the private key as the secret `SSH_KEY`. Every secret is available as an environment variable, so a secret for GitHub can be called `GITHUB_TOKEN` directly.

```yaml
# .tangled/workflows/update.yml
when:
  - event: schedule
    schedule:
      - cron: "H 5 * * 1"
  - event: manual

engine: microvm
image: nixos

dependencies:
  - git
  - nodejs_24
  - openssh

steps:
  - name: Update
    command: sh update.sh
  - name: Push
    command: |
      (umask 077 && printf '%s\n' "$SSH_KEY" > /tmp/key)
      export GIT_SSH_COMMAND="ssh -i /tmp/key -o StrictHostKeyChecking=accept-new"
      git push git@tangled.org:me/awesome-atproto HEAD:main
```

## Cron

On your own server, clone the repository and add a line to the crontab:

```text
0 5 * * 1 cd /srv/awesome-atproto && git pull --ff-only && sh update.sh && git push
```

## Keep the cache

`.cache/` remembers how many items each source returned, which is how a [shrinking source](/lifecycle/#degraded-sources) is noticed. An update also works without it, but then a search that returns too little isn't recognized. If every run starts without it, projects that no source returns anymore also stay in the list for as long as any source is degraded, because nothing remembers where they came from.
