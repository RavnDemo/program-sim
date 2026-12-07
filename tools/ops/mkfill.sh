#!/bin/bash
# usage: mkfill.sh <who>  → tools/ops/.secrets/fill-<who>.js, which fills H1 sign-up/sign-in password fields without the password passing through the agent
set -e
who=$1
export OP_SERVICE_ACCOUNT_TOKEN="$(security find-generic-password -a "$USER" -s op-ravn-demo -w)"
OUT="$(cd "$(dirname "$0")" && pwd)/.secrets"; mkdir -p "$OUT"
pw="$(op read "op://RavnDemo/H1 ravndemo_$who/password")"
python3 - "$who" "$pw" > "$OUT/fill-$who.js" <<'PY'
import json,sys
who,pw=sys.argv[1],sys.argv[2]
print("""() => {
  const pw = %s;
  const set = (el, v) => { const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value'); d.set.call(el, v); el.dispatchEvent(new Event('input', {bubbles: true})); el.dispatchEvent(new Event('change', {bubbles: true})); };
  const fields = [...document.querySelectorAll('input[type=password]')];
  fields.forEach(f => set(f, pw));
  return { filled: fields.length };
}""" % json.dumps(pw))
PY
chmod 600 "$OUT/fill-$who.js"
echo "$OUT/fill-$who.js"
