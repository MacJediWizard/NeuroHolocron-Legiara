# Fork

This repository is Rakazo (`upstream`, github.com/rakazobot/rakazo) published as the product
named in `fork/brand.json`. Everything outside the fork layer is upstream's code with that
brand applied; nothing else is changed by hand.

## Fork layer

| Path                                 | Purpose                                                               |
| ------------------------------------ | --------------------------------------------------------------------- |
| `fork/brand.json`                    | Product name, app ids, domain, source repo, operator                  |
| `fork/icon.png`                      | Master image every platform icon is generated from                    |
| `fork/brand.mjs`                     | Rewrites upstream brand text across tracked files; `--check` verifies |
| `fork/icons.mjs`                     | Writes every platform icon from `fork/icon.png`                       |
| `fork/sync.sh`                       | Pulls upstream and re-applies the layer                               |
| `fork/deploy/`                       | Shadow-mode self-host overlay, inbound mail bridge, runbook           |
| `.github/workflows/fork-*.yml`       | Fork-only CI                                                          |
| `.claude/CLAUDE.md`, `docs/fork.md`  | Fork instructions and docs                                            |

The brand rewrite leaves upstream's name in changelogs, LICENSE and NOTICE (credit), database
migrations (checksummed), lockfiles, lines marked `brand:keep`, and workflow lines that test
`github.repository`, so steps reserved for upstream's own repository stay off here. Internal ids
(`@rakazo/*`, `RAKAZO_*`, storage keys, database names, native module ids, `X-Rakazo-*`
headers) are not brand text. The source repo is written lowercase, as upstream's is, because
image names and repo checks depend on it.

When a sync's tests fail on the name, the fix goes in `fork/brand.mjs`: a rule when upstream copy
is at a length budget, or an entry in `FIXTURES` when a test spells the name in a form the rules
leave alone (lowercase, or joined onto other text).

## Pulling upstream

```bash
fork/sync.sh            # merge upstream/main, take its tree, re-apply brand and icons
pnpm lint && pnpm check && pnpm test
git commit
```

The merge commit records upstream's tip as a parent, so each sync only carries the commits
since the last one. Conflicts never need resolving: upstream's version always wins and the
brand is applied again. If a fork change is ever needed in an upstream file, send it upstream
instead (pull requests go from MacJediWizard/rakazo).

## Teams

Use upstream's primitives: an organization per group that must stay separate (members,
roles, invites, its own models, connections, MCP servers, vault and audit log), shared Spaces
for groups that work together inside one organization, OIDC SSO for sign-in and SCIM for
user provisioning.

## Repository settings

Upstream workflows that need upstream's secrets or vendors (Depot, signing, store, triage,
dependency bots) are switched off in the repository's Actions settings rather than edited, so
the files stay upstream's.
