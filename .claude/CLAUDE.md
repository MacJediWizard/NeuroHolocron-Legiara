## Fork

This repository is a fork of upstream Rakazo (`upstream` remote) published under the brand in
`fork/brand.json`. Never hand-edit a file that comes from upstream: the fork layer is only
`fork/`, `.claude/CLAUDE.md`, `docs/fork*.md` and `.github/workflows/fork-*`. Brand text is
produced by `node fork/brand.mjs` and icons by `node fork/icons.mjs`. Pull upstream with
`fork/sync.sh`, which takes upstream's tree and re-applies the layer. A change needed in
upstream code goes upstream as a pull request from MacJediWizard/rakazo. Details: `docs/fork.md`.
