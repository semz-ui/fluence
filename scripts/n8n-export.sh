#!/usr/bin/env bash
# Exports LendLoop's workflows from the local n8n into n8n/workflows/*.json,
# dropping instance-specific fields (sharing, version ids, timestamps, static
# data such as dedupe ids) so the files diff cleanly and can be imported anywhere.
# Credentials are referenced by id and name only; n8n never exports their values
# inside a workflow. The script fails if anything that looks like a secret appears.
set -euo pipefail
cd "$(dirname "$0")/.."
compose() { docker compose -f n8n/docker-compose.yml "$@"; }

# workflow id:file (plain list: macOS ships bash 3.2, without associative arrays)
for pair in llWfLoanNotify01:A-loan-notifications.json llWfReminders001:B-due-date-reminders.json llWfErrorHandlr1:C-error-handler.json; do
  id="${pair%%:*}"; file="${pair#*:}"
  tmp="/tmp/export-$id.json"
  compose exec -T n8n n8n export:workflow --id="$id" --output="$tmp" > /dev/null 2>&1
  compose exec -T n8n cat "$tmp" | node -e '
    let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
      let wf = JSON.parse(s); wf = Array.isArray(wf) ? wf[0] : wf;
      const keep = ["id", "name", "nodes", "connections", "settings", "pinData", "meta"];
      const out = Object.fromEntries(keep.filter((k) => k in wf).map((k) => [k, wf[k]]));
      out.active = false; out.pinData = {};
      process.stdout.write(JSON.stringify(out, null, 2) + "\n");
    });' > "n8n/workflows/$file"
  compose exec -T n8n rm -f "$tmp"
  echo "exported $file"
done

# Secret check: whsec_ secrets, long hex/base64 runs, private keys, bearer tokens.
if grep -nE 'whsec_[A-Za-z0-9+/=]{8,}|[0-9a-f]{40,}|[A-Za-z0-9+/]{43,}={0,2}|BEGIN [A-Z ]*PRIVATE KEY|Bearer [A-Za-z0-9._-]{20,}' n8n/workflows/*.json; then
  echo "✗ possible secret in exported workflows (lines above)" >&2; exit 1
fi
echo "✓ no secrets found in n8n/workflows"
