# Fork

This repository is Rakazo (`upstream`, github.com/rakazobot/rakazo) published as the product
named in `fork/brand.json`. Everything outside the fork layer is upstream's code with that
brand and the few patches in `fork/brand.mjs` applied; nothing else is changed by hand.

## Fork layer

| Path                                | Purpose                                                               |
| ----------------------------------- | --------------------------------------------------------------------- |
| `fork/brand.json`                   | Product name, app ids, domain, source repo, operator                  |
| `fork/icon.png`                     | Master image every platform icon is generated from                    |
| `fork/logo.mp4`                     | Animated logo the sign-in page shows (320px)                          |
| `fork/theme/theme.json`             | MacJediWizard colors (black and red) in both appearances             |
| `fork/deploy/docker-compose.theme.yml` | Mounts the theme in the web service; set `RAKAZO_THEME=/theme/theme.json` |
| `fork/brand.mjs`                    | Rewrites upstream brand text across tracked files; `--check` verifies |
| `fork/icons.mjs`                    | Writes every platform icon from `fork/icon.png`                       |
| `fork/www/`                         | Templates for the paid support pages                                  |
| `fork/web/BrandLogo.tsx`            | Sign-in page logo (animated, still when motion is reduced)            |
| `fork/sync.sh`                      | Pulls upstream and re-applies the layer                               |
| `fork/deploy/`                      | Shadow-mode self-host overlay, inbound mail bridge, runbook           |
| `.github/workflows/fork-*.yml`      | Fork-only CI                                                          |
| `.claude/CLAUDE.md`, `docs/fork.md` | Fork instructions and docs                                            |

The brand rewrite leaves upstream's name in changelogs, LICENSE and NOTICE (credit), database
migrations (checksummed), lockfiles, lines marked `brand:keep`, and workflow lines that test
`github.repository`, so steps reserved for upstream's own repository stay off here. Internal ids
(`@rakazo/*`, `RAKAZO_*`, storage keys, database names, native module ids, `X-Rakazo-*` and
`Sec-Rakazo-*` headers) are not brand text. The source repo is written lowercase, as upstream's is, because
image names and repo checks depend on it.

When a sync's tests fail on the name, the fix goes in `fork/brand.mjs`: a rule when upstream copy
is at a length budget, or an entry in `FIXTURES` when a test spells the name in a form the rules
leave alone (lowercase, or joined onto other text).

`PATCHES` in `fork/brand.mjs` holds the behavior changes: with no hosted server, the desktop app
opens setup on a first launch and offers no Cloud choice. A sync fails if upstream changes a
patched line; update the patch, or delete it once the fork runs a hosted server.

The mobile app's support prompt opens `/supporter` and `/priority-support`, which upstream
redirects to its own payment pages. Here `fork/www` generates a page for each, and
`paymentLinks` in `fork/brand.json` holds the links they open. An empty link shows that subscriptions are
not open. The brand check rejects any other Stripe payment link.

## Releasing

Set `version` in `fork/brand.json` to the new version, run `node fork/brand.mjs`, merge, then tag
that commit `vX.Y.Z`. The packaged desktop app pulls the server images with that tag, so a tag
that differs from the version fails the Fork brand check.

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

The Fork upstream sync workflow runs this every day and runs `pnpm checks` on the result, so the
fork never drifts far without notice. With a `FORK_SYNC_TOKEN` repository secret (a
fine-grained token for this repository with Contents, Pull requests and Workflows write) a
passing sync is pushed to `fork/upstream-sync` as a pull request for review; GitHub's own token
cannot push upstream's workflow changes or start CI on the pull request. Without the secret, or
when the merge or checks fail, it reports in an issue that closes once main contains upstream.
It never merges: review the upstream changelog, new migrations and settings first.

## Teams

Use upstream's primitives: an organization per group that must stay separate (members,
roles, invites, its own models, connections, MCP servers, vault and audit log), shared Spaces
for groups that work together inside one organization, OIDC SSO for sign-in and SCIM for
user provisioning.

## Repository settings

Upstream workflows that need upstream's secrets or vendors (Depot, signing, store, triage,
dependency bots) are switched off in the repository's Actions settings rather than edited, so
the files stay upstream's.
