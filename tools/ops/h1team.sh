#!/bin/bash
# usage: h1team.sh METHOD PATH [json-body]  — Customer API call as bramble-triage; token read from 1Password, never printed
export OP_SERVICE_ACCOUNT_TOKEN="$(security find-generic-password -a "$USER" -s op-ravn-demo -w)"
tok=$(op read "op://RavnDemo/H1 API token bramble-triage/credential")
if [ -n "$3" ]; then
  curl -s -u "bramble-triage:$tok" -X "$1" -H 'Content-Type: application/json' -d "$3" "https://api.hackerone.com/v1$2"
else
  curl -s -u "bramble-triage:$tok" -X "$1" "https://api.hackerone.com/v1$2"
fi
