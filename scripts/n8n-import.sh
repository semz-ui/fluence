#!/usr/bin/env bash
# Imports LendLoop's credentials and workflows into the local n8n (docker compose),
# then publishes the workflows. Re-running updates them in place.
#
#   LENDLOOP_INBOUND_HEX=<hex> CONVEX_INBOUND_HEX=<hex> npm run n8n:import
#
# The two values are the "n8n credential" lines printed by
#   node scripts/new-webhook-secret.mjs N8N_INBOUND_SECRET
#   node scripts/new-webhook-secret.mjs CONVEX_INBOUND_SECRET
# They're piped into the container over stdin and the temporary file inside the
# container is deleted right after import; nothing is written on the host.
set -euo pipefail
cd "$(dirname "$0")/.."

: "${LENDLOOP_INBOUND_HEX:?set LENDLOOP_INBOUND_HEX (n8n form of N8N_INBOUND_SECRET)}"
: "${CONVEX_INBOUND_HEX:?set CONVEX_INBOUND_HEX (n8n form of CONVEX_INBOUND_SECRET)}"

compose() { docker compose -f n8n/docker-compose.yml "$@"; }
n8n_cli() { compose exec -T n8n n8n "$@" 2>&1 | grep -vE "license SDK|migration lock|^\s*$" || true; }

echo "→ credentials"
node -e '
  const c = (id, name, type, data) => ({ id, name, type, data });
  process.stdout.write(JSON.stringify([
    c("llCryptoN8nIn001", "LendLoop Inbound Secret", "crypto", { hmacSecret: process.env.LENDLOOP_INBOUND_HEX }),
    c("llCryptoCvxIn001", "Convex Inbound Secret", "crypto", { hmacSecret: process.env.CONVEX_INBOUND_HEX }),
    c("llSmtpMailpit001", "Mailpit (local SMTP)", "smtp", { host: "mailpit", port: 1025, secure: false, disableStartTls: true, user: "", password: "" }),
  ]));
' | compose exec -T n8n tee /tmp/lendloop-credentials.json > /dev/null
n8n_cli import:credentials --input=/tmp/lendloop-credentials.json
compose exec -T n8n rm -f /tmp/lendloop-credentials.json

echo "→ workflows"
for f in n8n/workflows/*.json; do
  compose exec -T n8n tee "/tmp/$(basename "$f")" < "$f" > /dev/null
  n8n_cli import:workflow --input="/tmp/$(basename "$f")"
  compose exec -T n8n rm -f "/tmp/$(basename "$f")"
done

echo "→ publish"
for id in llWfErrorHandlr1 llWfLoanNotify01 llWfReminders001; do n8n_cli publish:workflow --id="$id" | head -1; done
echo "Done. Webhook: http://localhost:5678/webhook/loan-event · Mail: http://localhost:8025"
