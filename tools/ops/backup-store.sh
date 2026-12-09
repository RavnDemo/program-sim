#!/bin/bash
# usage: backup-store.sh <who> — moves extracted backup codes into 1Password; writes the first code (needed once to confirm setup)
# to .secrets/firstcode-<who> (mode 600) and prints only its path, so the code never reaches an agent's context
set -e
D="$(cd "$(dirname "$0")" && pwd)/.secrets"; mkdir -p "$D"; who=$1
export OP_SERVICE_ACCOUNT_TOKEN="$(security find-generic-password -a "$USER" -s op-ravn-demo -w)"
codes=$(python3 -c 'import json,re,sys;print(" ".join(json.loads(re.search(r"\{.*\}",open(sys.argv[1]).read(),re.S).group(0))["codes"]))' "$D/backup-$who.json")
[ -n "$codes" ] || { echo "no codes"; exit 1; }
op item edit "H1 ravndemo_$who" --vault RavnDemo "backup codes[concealed]=$codes" >/dev/null
rm -P "$D/backup-$who.json"
umask 077; printf %s "${codes%% *}" > "$D/firstcode-$who"
echo "stored $(wc -w <<<"$codes") codes; first code in $D/firstcode-$who (rm -P it after use)"
