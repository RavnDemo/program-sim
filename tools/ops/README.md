# Operator helpers (run on a Mac with the 1Password CLI)

They read secrets from 1Password vault **RavnDemo** through the service account whose token is in the macOS keychain
(`security … -s op-ravn-demo`), and never print a secret. Anything they generate goes to `tools/ops/.secrets/`
(gitignored, mode 600); delete it when done.

| script | does |
| --- | --- |
| `h1team.sh METHOD PATH [json]` | Customer API call as `bramble-triage` |
| `otp.sh <who>` | current TOTP code for `ravndemo_<who>` (triage, nightjar, quillfeather, slopstorm) |
| `mkfill.sh <who>` | writes `.secrets/fill-<who>.js`, a Chrome DevTools MCP `evaluate_script` file that fills a password field without the password passing through the agent |
| `totp-store.sh <who>` / `backup-store.sh <who>` | move a captured TOTP seed / backup codes from `.secrets/` into 1Password, then delete the file. `backup-store.sh` leaves the first code in `.secrets/firstcode-<who>` for the confirm step; it prints no secret |

The service-account refresh token for Ravn (`isa.enc` on the `ledger` branch) is renewed **only** by the `sim`
workflow. Never renew it from here: a spent refresh token presented twice revokes the chain.
