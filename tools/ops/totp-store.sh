#!/bin/bash
# usage: totp-store.sh <who>  — moves the extracted TOTP secret into 1Password and deletes the temp file
set -e
D="$(cd "$(dirname "$0")" && pwd)/.secrets"; mkdir -p "$D"; who=$1
export OP_SERVICE_ACCOUNT_TOKEN="$(security find-generic-password -a "$USER" -s op-ravn-demo -w)"
secret=$(python3 -c 'import json,re,sys;print(json.loads(re.search(r"\{.*\}",open(sys.argv[1]).read(),re.S).group(0))["secret"])' "$D/totp-$who.json")
op item edit "H1 ravndemo_$who" --vault RavnDemo "one-time password[otp]=otpauth://totp/HackerOne:ravndemo_$who?secret=$secret&issuer=HackerOne" >/dev/null
rm -P "$D/totp-$who.json"
echo "stored TOTP for $who"
