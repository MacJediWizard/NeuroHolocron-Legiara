# Legiara CLI

Chat with your [Legiara](https://legiara.com) bots and delegate tasks from a terminal or script.

## Install

Requires Node.js 24.24.0 or newer in the 24.x line, or Node.js 26.15.1 or newer.

```sh
npm install --global @rakazo/cli
```

## Connect to Legiara

In Legiara, open **Settings → API keys** and create a key. Enter the key
when prompted. If you self-host, replace `https://app.legiara.com` with your Legiara base URL.

```sh
rakazo login --url https://app.legiara.com
rakazo bots
```

## Chat and delegate tasks

Use a bot's exact name or the ID shown by `rakazo bots`. The examples use a bot
named `Research`.

```sh
rakazo chat Research "Summarize this week's release notes"
rakazo task create Research "Compare these three vendors and report back"
rakazo task get TASK_ID
rakazo task wait TASK_ID
rakazo task send TASK_ID "Include pricing in the comparison"
```

Replace `TASK_ID` with the ID printed by `rakazo task create`. Add `--wait` to
`task create` or `task send` to wait in the same command. Add `--json` to bot,
chat, or task commands for machine-readable output. For scripts, set
`RAKAZO_URL` and `RAKAZO_API_KEY` to override the saved login.

Run `rakazo --help` for command options. See the
[Legiara API documentation](https://github.com/macjediwizard/neuroholocron-legiara/blob/main/docs/bot-api.md)
for more on authentication, tasks, and callbacks.
