# Shadow-mode deploy

Runs Legiara from the published images on one Docker host with every outbound email path closed.
Bots can receive mail at their own addresses; nothing in the stack can send it.

| File                        | Goes to the host as          | Does                                                     |
| --------------------------- | ---------------------------- | -------------------------------------------------------- |
| `docker-compose.shadow.yml` | `docker-compose.override.yml` | Forces account and bot email off; adds the mail bridge   |
| `inbound-mail/`             | `inbound-mail/`              | SMTP in for one domain, posted to the API; never relays  |
| `block-smtp-egress.sh`      | `block-smtp-egress.sh`       | Rejects ports 25/465/587/2525 from bot computers         |

The override name matters: `install-images.sh` and plain `docker compose` both load
`docker-compose.override.yml`, so rerunning the installer cannot start the stack without the guard.

## What stays off

- `EMAIL_PROVIDER=none`, `SMTP_URL`, `EMAIL_API_KEY`, `BOT_EMAIL_SMTP_URL` are blanked on the API
  and worker by the override, whatever `.env` says.
- No cold-sending domain, relay host or SMTP credential goes in `.env`. Turning sending on later
  is a deliberate edit to the override, reviewed in a pull request.
- Signups are closed; the owner account is created from the shell.
- The `updater` profile stays off: upgrades are a deliberate tag change.

## 1. Host

Linux, Docker Engine with the iptables backend, Compose plugin, 4 vCPU / 8 GB recommended (local
Docker computers run on the same host).

```bash
sudo mkdir -p /opt/legiara && sudo chown "$USER" /opt/legiara && cd /opt/legiara
git clone --depth 1 https://github.com/macjediwizard/neuroholocron-legiara src
cp src/infra/compose/{install-images.sh,docker-compose.images.yml,.env.images.example} .
cp src/fork/deploy/docker-compose.shadow.yml docker-compose.override.yml
cp -r src/fork/deploy/inbound-mail src/fork/deploy/block-smtp-egress.sh .
```

## 2. Generate `.env`

```bash
bash install-images.sh --local --prepare-only
```

This writes `.env` with random secrets and starts nothing. Then set these in `.env`:

```env
# Pin the image built from the fork's current main (CI publishes sha-<full commit> on every main push).
RAKAZO_IMAGE_TAG=sha-<full commit of main>
RAKAZO_COMPUTER_IMAGE_TAG=sha-<full commit of main>

# Public origin behind the reverse proxy.
RAKAZO_HOST=legiara.example.com
BETTER_AUTH_URL=https://legiara.example.com
WEB_ORIGIN=https://legiara.example.com
API_URL=https://legiara.example.com
# Address the reverse proxy reaches this host on (127.0.0.1 if the proxy runs on this host
# with host networking; otherwise this host's private IP, firewalled to the proxy).
RAKAZO_WEB_BIND=127.0.0.1

SIGNUPS_ENABLED=false
SANDBOX_PROVIDER=docker
SANDBOX_COMPUTER_EGRESS=restricted

# Bare `docker compose` in this folder then always includes the guard.
COMPOSE_FILE=docker-compose.images.yml:docker-compose.override.yml
```

Get the commit with `git -C src rev-parse HEAD`. Check `.env` has no `SMTP_URL`, `EMAIL_*` or
`BOT_EMAIL_SMTP_URL` values; the override blanks them anyway.

## 3. Start

```bash
docker compose pull
docker compose up -d --wait
docker compose ps
```

Prove the guard before going further. Every line must be empty or `none`:

```bash
for s in api worker; do
  docker compose exec "$s" printenv EMAIL_PROVIDER SMTP_URL EMAIL_API_KEY BOT_EMAIL_SMTP_URL
done
```

## 4. Block SMTP from bot computers

`restricted` egress already keeps computers off the host and private networks. This adds the
SMTP ports on top, so no bot can send mail from this IP even with credentials it found:

```bash
sudo bash src/infra/compose/restrict-computer-egress.sh
sudo bash block-smtp-egress.sh
```

The second script does not persist across reboots. Persist it with a oneshot unit:

```ini
# /etc/systemd/system/legiara-block-smtp.service
[Unit]
Description=Reject SMTP from Legiara bot computers
After=docker.service
Requires=docker.service

[Service]
Type=oneshot
ExecStart=/bin/bash /opt/legiara/block-smtp-egress.sh
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
```

`sudo systemctl daemon-reload && sudo systemctl enable --now legiara-block-smtp`

## 5. Owner account

```bash
read -r -p "Account email: " OWNER_EMAIL
read -r -s -p "Account password (16+ chars): " OWNER_PASSWORD; echo
export OWNER_EMAIL OWNER_PASSWORD
docker compose exec -e OWNER_EMAIL -e OWNER_PASSWORD api node dist/cli/bootstrap-owner.js
unset OWNER_EMAIL OWNER_PASSWORD
```

This creates a verified account without sending mail.

## 6. Reverse proxy

Proxy `https://legiara.example.com` to `RAKAZO_WEB_BIND:5173` with websockets on. The app keeps
one long-lived HTTP stream open, so turn buffering off and raise timeouts. For Nginx Proxy Manager,
in the proxy host's **Advanced** tab:

```nginx
proxy_buffering off;
proxy_request_buffering off;
proxy_read_timeout 3600s;
proxy_send_timeout 3600s;
client_max_body_size 50m;
```

NPM already sends `X-Forwarded-For`, which the API trusts from the stack's own networks.

## 7. Single sign-on (optional)

Create an OAuth2/OpenID provider in the identity provider with redirect URI
`https://legiara.example.com/api/auth/callback/oidc`, then add to `.env` and recreate the API:

```env
OIDC_ISSUER=https://identity.example.com/application/o/legiara/
OIDC_CLIENT_ID=...
OIDC_CLIENT_SECRET=...
OIDC_NAME=SSO
```

`docker compose up -d api`. Sign in with the bootstrapped account, then **Link SSO**. Signups stay
closed, so the provider cannot create accounts. Details: `docs/self-host-accounts.md`.

## 8. Agent mail

Agent mailboxes and task handoffs come from Legiara Mail
(`macjediwizard/neuroholocron-legiara-mail`), deployed in shadow mode with its own
`deploy/legiara-shadow/README.md`. Bots reach it as a remote MCP server. Start there.

The steps below turn on Legiara's built-in bot addresses as well. They are optional and stay off
unless `COMPOSE_PROFILES=mail` is set. If you use both, give each its own subdomain.

### Built-in bot addresses (optional, receive only)

Use a domain used for nothing else, never a cold-sending domain. Mailcow receives it, filters it,
and hands it to the bridge.

1. `.env`:

   ```env
   INBOUND_EMAIL_DOMAIN=bots.example.com
   INBOUND_EMAIL_SECRET=<openssl rand -base64 32>
   # Address Mailcow reaches this host on; firewall port 2525 to Mailcow's IP only.
   INBOUND_MAIL_BIND=127.0.0.1
   COMPOSE_PROFILES=mail
   ```

2. DNS: `MX bots.example.com -> <mailcow hostname>`, `TXT "v=spf1 -all"`, and
   `_dmarc.bots.example.com TXT "v=DMARC1; p=reject"`. Nothing sends as this domain, so spoofs
   of it are rejected elsewhere. No DKIM key.
3. Mailcow: add `bots.example.com` as a domain with **Relay this domain** and **Relay all
   recipients** on and no mailboxes. Under **Configuration → Routing → Transport maps**, add
   destination `bots.example.com`, next hop `[<this host>]:2525`.
4. `docker compose up -d --build inbound-mail api worker`
5. In Legiara, give a bot an address in its settings and send it a test from a normal mailbox.
   `docker compose logs -f inbound-mail` shows `delivered to 1 recipient(s)`.

The bridge answers `550` for any other domain and `451` when the API is down, so Mailcow queues
and retries rather than bouncing. Legiara stores each message once, so retries are harmless.

## Upgrade

```bash
git -C src pull --ff-only
# copy any changed fork/deploy files as in step 1, set both image tags to the new sha-<commit>
docker compose pull && docker compose up -d --wait
```
