# The GitHub program (`programs/sdk`)

Reports go to [RavnDemo/bramble-sdk](https://github.com/RavnDemo/bramble-sdk) through GitHub's private vulnerability
reporting. The library's bugs are real, and the corpus describes them.

## Setup

1. **A reporter who isn't an owner of RavnDemo.** GitHub refuses a private report from anyone who administers the
   repository (403, checked 2026-12-23). List them in `programs/sdk/config/personas.yml`.
2. **Two secrets on this repository:**
   - `GH_TEAM_TOKEN`: the maintainer's. Fine-grained, `bramble-sdk` only, *Repository security advisories: read and write*.
   - `GH_DEMO_TOKEN`: the reporter's. Not tried yet. If a fine-grained token can't report to a repository its owner
     doesn't own, use a classic one.
3. **RavnBot** installed on RavnDemo for `bramble-sdk`, and linked to the Ravn org `bramble-market`.
4. Actions → **sim-sdk** → `check`, live. Then `file` `SDK-001`, live, and follow it into Ravn.
5. Set the variables `SIM_SDK_ENABLED` and `SIM_SDK_LIVE` to `true`.

## How outcomes map

| Corpus | GitHub |
| --- | --- |
| `triaged` | Draft: the report is accepted |
| `resolved` | Stays in draft, with a comment |
| `informative`, `not-applicable`, `duplicate`, `spam` | Closed. GitHub records no reason, so the comment gives it |
| `needs-more-info` | A comment |
| Internal notes, bounties | Skipped |

**Never publish these advisories.** GitHub reviews every published advisory for its global database, and Bramble is
fictional.

GitHub sends no webhook when a report is accepted or closed, only when one is reported or published. Until Ravn reads
the state itself, decisions made here don't reach it live.

Commenting, closing, reopening (closed → draft) and changing severity were checked against GitHub on 2026-12-23, on a
maintainer's draft.
