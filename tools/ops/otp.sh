#!/bin/bash
export OP_SERVICE_ACCOUNT_TOKEN="$(security find-generic-password -a "$USER" -s op-ravn-demo -w)"
op item get "H1 ravndemo_$1" --vault RavnDemo --otp
