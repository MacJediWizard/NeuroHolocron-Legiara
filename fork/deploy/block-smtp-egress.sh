#!/usr/bin/env bash
# Rejects SMTP from bot computers so no bot can send mail from this host's IP, whatever it is
# told or given. Keys on the rakazo-c* bridges the supervisor creates when
# SANDBOX_COMPUTER_EGRESS=restricted, so Mailcow or other containers on the host are untouched.
#   sudo bash block-smtp-egress.sh           apply (idempotent)
#   sudo bash block-smtp-egress.sh --remove  remove
set -euo pipefail

ports=25,465,587,2525
for ipt in iptables ip6tables; do
  command -v "$ipt" >/dev/null && "$ipt" -S DOCKER-USER >/dev/null 2>&1 || continue
  rule=(DOCKER-USER -i rakazo-c+ -p tcp -m multiport --dports "$ports" -j REJECT)
  if [[ "${1:-}" == "--remove" ]]; then
    while "$ipt" -C "${rule[@]}" 2>/dev/null; do "$ipt" -D "${rule[@]}"; done
  elif ! "$ipt" -C "${rule[@]}" 2>/dev/null; then
    "$ipt" -I "${rule[@]}"
  fi
done
iptables -S DOCKER-USER | grep -- '--dports' || echo "No SMTP block rules present."
