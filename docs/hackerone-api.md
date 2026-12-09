# HackerOne REST API: findings for the demo-program simulator

Researched 2026-11-10 from the official docs. Pages are versioned, and most endpoint blocks say "Last revised: 2026-09-23".

- Customer API: https://api.hackerone.com/customer-resources/ · objects: https://api.hackerone.com/customer-reference/ · auth, limits, changelog: https://api.hackerone.com/getting-started/
- Hacker API: https://api.hackerone.com/hacker-resources/ · https://api.hackerone.com/getting-started-hacker-api/
- Webhooks: https://api.hackerone.com/webhooks/
- Help center: docs.hackerone.com (index at https://docs.hackerone.com/llms.txt)

Anything not stated in those docs is marked **UNCONFIRMED**.

---

## 0. Common to both APIs

| | |
|---|---|
| Base URL | `https://api.hackerone.com/v1/...`. The docs say: "There is no default version, so the requested version must be specified in the resource URL." |
| Format | JSON:API (`{"data": {"type": ..., "attributes": {...}}}`). Send `Content-Type: application/json` and `Accept: application/json`. |
| Auth | HTTP Basic. The "API Token identifier and value are used as the username and password". |
| Pagination | `page[number]` (default 1) and `page[size]` (1–100, default 25). Follow `links.next`. |
| Errors | 401 means bad or missing creds. A 401 carries a `detail` only when the cause is safe to disclose, e.g. "a Customer API token or SCIM credentials were used" on the Hacker API. 403 means no permission or plan. 422 means a validation failure. 429 means rate-limited. |

### Rate limits

| API | Read | Write | Endpoint-specific |
|---|---|---|---|
| Hacker | 600/min | **25 per 20 s** | structured scopes: **50/min** (added 2026-06-22) |
| Customer | 600/min, report pages **300/min** | **25 per 20 s** | billing transactions: 10/min |

The write limit binds the simulator: 25 writes per 20 s, per token. The docs don't say whether the limit is per token, per user or per org (**UNCONFIRMED**).

---

## 1. Hacker API

### Auth
- Username = **the hacker's HackerOne username**. Password = the personal API token. From [API Tokens for Researchers](https://docs.hackerone.com/en/articles/8410331-api-tokens-for-researchers): "There is no separate 'token identifier' for personal Hacker API tokens."
- Create the token at **https://hackerone.com/settings/api_token/edit** and click **Generate API token**. Each account has exactly one token: "This revokes any previously generated token." The value is shown once.
- The getting-started page also says: "API tokens can be generated from your Settings if you're already using the HackerOne Professional, Community, or Enterprise edition." Whether a brand-new hacker account can always generate one is **UNCONFIRMED**. The researcher article gives no prerequisite.

### Endpoints (complete list from the docs)

| Method | Path | Notes |
|---|---|---|
| GET | `/v1/hackers/programs` | Programs visible to the hacker, paginated |
| GET | `/v1/hackers/programs/{handle}` | |
| GET | `/v1/hackers/programs/{handle}/structured_scopes` | Filters: `filter[id__gt]`, `filter[created_at__gt]`, `filter[updated_at__gt]`. Sorted by id ascending. 50/min. |
| GET | `/v1/hackers/programs/{handle}/weaknesses` | paginated |
| GET | `/v1/hackers/programs/{handle}/scope_exclusions` | |
| **POST** | **`/v1/hackers/reports`** | Submit a report |
| GET | `/v1/hackers/reports/{id}` | Includes `activities`. The docs note: "`vulnerability_information` will only be included in the response if the hacker owns the report being viewed." |
| GET | `/v1/hackers/me/reports` | The hacker's own reports, paginated |
| GET | `/v1/hackers/hacktivity` | |
| GET | `/v1/hackers/payments/balance` · `/earnings` · `/payouts` | |
| GET/POST/PATCH/DELETE | `/v1/hackers/report_intents[/{id}]`, `POST /v1/hackers/report_intents/{id}/submit`, `.../attachments` | AI-assisted drafts. The docs say the program "needs to enable Report Assistant". Not needed for us. |

### Submit a report: `POST /v1/hackers/reports`

```json
{
  "data": {
    "type": "report",
    "attributes": {
      "team_handle": "ravn-demo-juice-shop",
      "title": "Reflected XSS in /search?q=",
      "vulnerability_information": "## Steps to reproduce\n1. ...",
      "impact": "An attacker can ...",
      "severity_rating": "medium",
      "weakness_id": 60,
      "structured_scope_id": 12345
    }
  }
}
```

| Field | Required | Notes |
|---|---|---|
| `data.type` | yes | `"report"` |
| `team_handle` | yes | The program handle |
| `title` | yes | |
| `vulnerability_information` | yes | Markdown |
| `impact` | yes | |
| `severity_rating` | no, **but see below** | One of `none`, `low`, `medium`, `high`, `critical` |
| `weakness_id` | no | integer, from `/hackers/programs/{handle}/weaknesses` |
| `structured_scope_id` | no | integer, from `/hackers/programs/{handle}/structured_scopes` |

- ❗ **Severity is effectively required for us.** Changelog, 2026-09-14: "Severity is now required by default for eligible new programs … Omitting it returns 422 identifying `severity_rating`." For manual-rating programs, `none` is valid. A program can turn the requirement off under its submission settings.
- **The hacker endpoint has no attachments field.** The customer create endpoint has `attachment_ids`; the hacker one doesn't.
- The response is a `report` object.

### Comment or reply as a hacker: ❗ NOT IN THE API
- The Hacker API has **no endpoint to post a comment or activity** on a report: there's no `POST /hackers/reports/{id}/activities`. Its only write endpoints are report create and report intents.
- So a hacker **cannot reply to needs-more-info, comment, or request mediation over REST**. Using the GraphQL endpoint (`hackerone.com/graphql`) with an API token instead of a browser session is **UNCONFIRMED** and undocumented for API tokens.

### Private or sandbox programs
- The docs never say "public only". `team_handle` is any program the hacker can submit to, and `GET /hackers/programs` lists the programs visible to the hacker. That submission works for an invited-only or sandbox program is **UNCONFIRMED** in the docs, but expected.
- A disclosed HackerOne report, [#2490953](https://hackerone.com/reports/2490953) (resolved 2024), describes exactly our flow: "With your second ID create a Sandbox Program and Invite your active ID to that Program … with the Active ID Create a Few reports for your own Sandbox Program". So hackers *can* be invited to a sandbox and submit to it. That was through the UI; the API path is **UNCONFIRMED**.

---

## 2. Customer API

### Auth and permissions
- Create tokens under **Organization Settings > API Tokens > Create API Token**, which only org admins can do. You enter an *identifier*, then pick groups. The identifier is the Basic-auth username ("not an email address").
- **Permissions come only from groups:** "When no groups are selected, the user will be added to the organization without any access rights. The API token will inherit the permissions of the group you add it to." Organization Admin can be toggled per token.
- The plan must include API access. Otherwise: `403 "API access is not included in this organization's current plan."` A read-only plan answers writes with 403 `"This organization's current plan only includes read-only API access."` The getting-started page says a **sandbox lets you "select any product edition, giving you access to almost all features"**.
- Permission names used by the endpoints we need:

| Permission | Needed for |
|---|---|
| **Report Management** | state changes, public comments, severity, weakness, scope, assignee, `POST /reports` |
| *(none extra)* | internal comments: "Posting internal comments do not require any additional permissions" |
| **Reward Management** | bounties. Without it the call returns **404**, not 403. |
| **Program Management** | `POST /programs/{id}/hacker_invitations` |

Program and org IDs come from `GET /v1/me/programs`, `GET /v1/me/organizations` and `GET /v1/organizations/{organization_id}/programs`.

### Endpoints

| Action | Method and path | Body `data.type` |
|---|---|---|
| Get report | `GET /v1/reports/{id}` | n/a. Includes reporter, assignee, program, weakness, severity, bounties, **activities**, attachments, structured scope, summaries, custom fields. |
| List reports | `GET /v1/reports?filter[program][]=<handle>` | n/a. `filter[program][]` or `filter[inbox_ids][]` is **required**. Also `filter[state][]`, `filter[reporter][]`, `filter[id][]`, `filter[created_at__gt]`, `filter[last_activity_at__gt]`, `sort=-reports.created_at`, and more. |
| Program activities feed | `GET /v1/incremental/activities?handle=<handle>&updated_at_after=<iso>` | n/a. Optional `report_id`. Ordered by updated date. |
| Change state | `POST /v1/reports/{id}/state_changes` | `state-change` |
| Comment | `POST /v1/reports/{id}/activities` | `activity-comment` |
| Severity | `POST /v1/reports/{id}/severities` | `severity` |
| Weakness | `PUT /v1/reports/{id}/weakness` | `report-weakness` |
| Structured scope | `PUT /v1/reports/{id}/structured_scope` | `report-structured-scope` |
| Assign | `PUT /v1/reports/{id}/assignee` | `user` · `group` · `nobody` |
| Award bounty | `POST /v1/reports/{id}/bounties` | *(no type: see below)* |
| Title | `PUT /v1/reports/{id}/title` | |
| Create or import report | `POST /v1/reports` | `report` |
| Program weaknesses | `GET /v1/programs/{id}/weaknesses` | n/a. `{id}` is the **numeric program id**, not the handle. |
| Program scopes | `GET /v1/programs/{id}/structured_scopes` | n/a |
| Invite hacker | `POST /v1/programs/{id}/hacker_invitations` | `hacker-invitation` |
| Create asset | `POST /v1/organizations/{org_id}/assets` | `asset` |
| Put asset in program scope | `POST /v1/organizations/{org_id}/assets/{asset_id}/scopes` | `structured-scope` |

Other report endpoints, unused by us: `close_comments`, `ineligible_for_bounty`, `bounty_suggestions`, `swags`, `summaries`, `retests`, `report_tags`, `participants`, `transfer`, `redact`, `escalate`, `disclosure_requests`, `cves`, `pdf`, `issue_tracker_reference_id`, and `POST /v1/reports/attachments`.

### State change: `POST /v1/reports/{id}/state_changes`

```json
{ "data": { "type": "state-change",
  "attributes": {
    "state": "duplicate",
    "message": "Duplicate of an earlier report.",
    "original_report_id": 3141592,
    "attachment_ids": []
}}}
```

- `state` is required. Values: `new`, `pending-program-review`, `triaged`, `needs-more-info`, `resolved`, `not-applicable`, `informative`, `duplicate`, `spam`, `retesting`.
- `message` is marked required. Its description says it is "Required when the new state is needs-more-info, informative, or duplicate." **Always send one.**
- `original_report_id` is optional: "Only available when closing the report as duplicate."
- One documented gap: the API can't "invite the finder of the duplicate to the original report".
- Reputation side effects, verbatim: "Closing a report as resolved will automatically recognize the finder in the program's hall of fame and reputation will be given. If a report is closed as N/A, Informative, or Spam, reputation will be deducted from the finder's track record."

Allowed transitions, from the docs table:

| From | To |
|---|---|
| `new` | duplicate, informative, needs-more-info, not-applicable, pending-program-review, resolved, spam, triaged |
| `triaged` | duplicate, informative, needs-more-info, new, not-applicable, pending-program-review, resolved, spam, triaged |
| `needs-more-info` | duplicate, informative, new, not-applicable, pending-program-review, resolved, spam, triaged |
| `pending-program-review` | duplicate, informative, needs-more-info, new, not-applicable, resolved, spam, triaged |
| `resolved` · `informative` · `not-applicable` · `duplicate` · `spam` | new, triaged (reopen) |
| `editing` | deleted, needs-more-info, new, not-applicable |

The simulator should therefore go new → triaged → resolved. An N/A can be reopened through `new`.

**Reopen, probed live 2026-12-08** (team token, sandbox program): spam → `triaged` ✓, then back to `spam` ✓;
informative → `new` ✓, then back to `informative` ✓; resolved → `triaged` ✓, then `resolved` again ✓;
resolved → `needs-more-info` ✗ (`Cannot transition from resolved to needs-more-info`). So a reopen is a state change
to `new` or `triaged`; the reporter can't reopen through the API, only comment. Ravn sees `activity-bug-reopened` /
`report_reopened` for it.

### Comment: `POST /v1/reports/{id}/activities`

```json
{ "data": { "type": "activity-comment",
  "attributes": { "message": "Thanks, reproduced.", "internal": false, "attachment_ids": [] } } }
```

- `message` and **`internal` are both required**. `internal: true` makes it program-only.
- A public comment notifies every subscriber, including the reporter.

### Severity: `POST /v1/reports/{id}/severities`

```json
{ "data": { "type": "severity",
  "attributes": { "rating": "high", "message": "Adjusted after triage" } } }
```

- Send either `rating` (`none`/`low`/`medium`/`high`/`critical`) or CVSS metrics plus a `calculation_method` such as `cvss_3_0_hackerone`.
- Each call **creates a new severity**, which becomes the current one.
- ❗ The rating is **capped at the asset's `max_severity`**. Out-of-scope assets cap at `none`. Set `"override_max_severity": true` (added 2026-10-30) to bypass the cap.

### Weakness and scope

```json
{ "data": { "type": "report-weakness", "attributes": { "weakness_id": 60 } } }
{ "data": { "type": "report-structured-scope", "attributes": { "structured_scope_id": 12345 } } }
```

- Both require Report Management. A missing permission returns **404**.
- ❗ Both endpoints say: "**cannot be used for reports that have been reported outside of the HackerOne platform**." This most likely means reports imported through `POST /reports` (**UNCONFIRMED** wording).

### Assign: `PUT /v1/reports/{id}/assignee`

```json
{ "data": { "id": 4242, "type": "user", "attributes": { "message": "Taking this one" } } }
```

- `type` is `user`, `group` or `nobody`. `id` is required unless the type is `nobody`.
- ❗ "**It is not possible to assign API users to a report.**" The assignee must be a human program member or a group.
- The message is posted as an internal comment.

### Bounty: `POST /v1/reports/{id}/bounties`

```json
{ "data": { "message": "Thanks for the report!", "amount": 500, "bonus_amount": 0 } }
```

- There is no `type` or `attributes` wrapper; that is verbatim from the docs. `message` is required, plus at least one of `amount` or `bonus_amount`. `amount` must be at least the program minimum.
- "Your program needs to be able to award bounties and the report needs to be eligible for bounties. If either case is false, the call will result in a 403."
- Whether a **sandbox** program can award bounties, and whether money moves or a balance is needed, is **UNCONFIRMED**. The docs say nothing about sandbox payments. `GET /v1/programs/{id}/billing/balance` exists to check. Treat bounties as optional in the simulator, and degrade on 403.

### Create report as the customer: `POST /v1/reports`
The docs describe it as **an import**: "can be used to import known vulnerabilities into the HackerOne platform to detect duplicates and to encourage having a central vulnerability management system."

```json
{ "data": { "type": "report", "attributes": {
  "team_handle": "ravn-demo-juice-shop", "title": "...", "vulnerability_information": "...",
  "impact": "...", "severity_rating": "low", "weakness_id": 60, "structured_scope_id": 12345,
  "source": "ravn-sim", "attachment_ids": [] } } }
```

- Required: `team_handle`, `title`, `vulnerability_information`, `impact`, and **`source`** (free-form, e.g. "detectify").
- `severity_rating` is required when the program requires severity, as above.
- A program with **required custom fields returns 400**, because custom field values can't be sent through the API.
- The report object carries `source` (null on normal submissions). The reporter is presumably the API user, not a hacker (**UNCONFIRMED**).
- **Verdict: this doesn't look like a normal hacker submission.** It has no hacker reporter, the weakness and scope endpoints may refuse it, and no reputation flows. **Use the Hacker API for submissions.**

### Structured scope creation
- Program-level create, update and archive scope endpoints were **removed** on 2026-04-07: "Assets are managed via the organization asset management endpoints."
- Step 1: `POST /v1/organizations/{org_id}/assets`

  ```json
  { "data": { "type": "asset", "attributes": {
      "asset_type": "url", "identifier": "https://juice.example.com",
      "description": "Juice Shop fork", "max_severity": "critical" } } }
  ```

  - Required: `asset_type` and `identifier`.
  - `asset_type` is one of: `domain`, `url`, `wildcard`, `cidr`, `api`, `sourceCode`, `androidPlayStore`, `androidApk`, `iosAppStore`, `iosIpa`, `iosTestflight`, `windowsMicrosoftStore`, `executable`, `hardware`, `smartContract`, `aiModel`, `awsCloudConfig`, `azureCloudConfig`, `otherAsset`.
  - Set `max_severity` high enough, or severities get capped.
- Step 2: `POST /v1/organizations/{org_id}/assets/{asset_id}/scopes`

  ```json
  { "data": { "type": "structured-scope",
      "attributes": { "eligible_for_submission": true, "eligible_for_bounty": true, "instruction": "..." },
      "relationships": { "programs": { "data": [ { "id": 123, "type": "program" } ] } } } }
  ```

  - Required: `eligible_for_submission`, `eligible_for_bounty`, and `relationships.programs`.
  - Returns structured-scope objects. Their ids are the `structured_scope_id` used in reports.
- The required permission for the asset endpoints isn't stated (**UNCONFIRMED**). Assume Organization Admin, or doing it once in the UI.

### Inviting hackers: `POST /v1/programs/{id}/hacker_invitations`

```json
{ "data": { "type": "hacker-invitation", "attributes": {
  "usernames": ["sim-hacker-1"], "email_addresses": [],
  "message": "Welcome to the demo program", "context": "Just getting started", "bcc_me": false } } }
```

- `message` and `context` are required. Needs Program Management.
- The response lists which invites succeeded and which failed.
- The UI path is *Engagements > Settings > Program > Invitations > "Manually invite a hacker by email or username"*. The help center says "Manual invitations are only applicable for Bug Bounty Programs", so pick a Bounty edition for the sandbox.

---

## 3. How Customer-API actions appear in the timeline (actor)

- From the docs: "All different actors on the platform, hackers, API users, and program users, have a user account."
- The activity `relationships.actor.data` is a oneOf, discriminated on type: **`user`** or **`program`**. **No `bot` actor type is documented anywhere** in the customer or hacker reference.
- A comment posted with an API token comes back as:

  ```json
  "actor": { "data": { "id": "1337", "type": "user",
    "attributes": { "username": "api-example", "name": "API Example", "disabled": false, ... } } }
  ```

  So the actor is **a `user`, whose username is the token's API-user name**.
- Some activities, e.g. the `activity-bounty-awarded` example, show actor `"type": "program"`.
- The user object has `user_type` ("The type of user account", string or null), but **its enum isn't documented**. Every example shows `"hacker"`, even for `api_user`. Whether an API user is marked distinctly, and how it renders in the UI, is **UNCONFIRMED**.
- **What this means for the consumer:** `ravn-platform/services/adapter-hackerone/src/normalize.ts:239` drops a comment when `actor?.type === "bot"`.
  - The documented HackerOne types are `user` and `program`, so on real payloads that check should never fire.
  - The simulator's triage-token comments will arrive as `type: "user"` and **will not be dropped**.
  - By the same logic, Ravn's own write-back comments aren't caught by that filter either, unless something else marks them. Worth checking with the ravn-platform worker.
- The assignee endpoint can't target API users. So a token can triage, but "assigned to" must be a human member.

---

## 4. Sandbox programs

| Question | Answer | Source |
|---|---|---|
| How to create | Self-serve while logged in: **https://hackerone.com/teams/new/sandbox**. "You can select any product edition, giving you access to almost all features HackerOne offers." | api getting-started; HackerOne `/security` policy |
| Limit | "Researchers may create up to **30 sandbox programs**." | HackerOne `/security` policy |
| Is it private? | It's a distinct program state: "Sandbox" vs "Invite-only". The policy says "It is **not** a vulnerability if a researcher cannot distinguish a Sandbox program from an Invite-only program." So it isn't public. | `/security` policy |
| Inviting team members | An old doc line said "It is currently **not** possible to invite program members to new programs in the sandbox." Report [#1088966](https://hackerone.com/reports/1088966) showed the team-members page works anyway, and it was resolved in 2021. Current state is **UNCONFIRMED**; expect it to work. | #1088966 |
| Inviting hackers | Works through the UI per [#2490953](https://hackerone.com/reports/2490953): the program owner invites a hacker username, and that hacker files reports. API (`hacker_invitations`) on a sandbox is **UNCONFIRMED**. | #2490953 |
| API tokens on a sandbox org | Implied by "HackerOne offers a sandbox for customers to help test API functionality." | api getting-started |
| Effect on reputation and signal | **UNCONFIRMED.** Neither the [Reputation](https://docs.hackerone.com/en/articles/8369865-reputation) nor the Signal docs mention sandboxes. The state-change docs say resolve adds and N/A, Informative or Spam deduct, without a sandbox exception. #2490953 shows sandbox reports *did* feed hacker **testimonials** in 2024, which suggests they aren't fully isolated. | |
| Test bounties | **UNCONFIRMED.** Nothing documented. The bounty endpoint returns 403 when "your program needs to be able to award bounties" is false. | |
| Severity requirement | New programs created after August/September 2026 require severity by default. A new sandbox will, so send `severity_rating` or disable the requirement in submission settings. | changelog 2026-09-14 |

---

## 5. Webhooks (reference)

- Configured per program under *Engagements > (program) Settings > Automation > Webhooks*. They are "bound to the permissions of the user that creates the webhook".
- The docs say they're not available on every edition.
- Headers: `X-H1-Event` (the event name), `X-H1-Delivery` (a GUID), and `X-H1-Signature: sha256=<hex HMAC-SHA256(body, secret)>`. With no secret, the key is an empty string.
- Body: `{"data": {"activity": {...}, "report": {...}}}`.

| Event | When |
|---|---|
| `report_created` | a new report is created (activity `activity-bug-filed`) |
| `report_comment_created` | any comment |
| `report_triaged` · `report_resolved` · `report_needs_more_info` · `report_new` · `report_reopened` · `report_retesting` | state changes |
| `report_closed_as_duplicate` · `report_closed_as_informative` · `report_closed_as_not_applicable` · `report_closed_as_spam` | closes |
| `report_bounty_awarded` · `report_bounty_suggested` · `report_not_eligible_for_bounty` · `report_swag_awarded` | rewards |
| `report_user_assigned` · `report_group_assigned` · `report_comments_closed` · `report_custom_field_value_updated` · `report_prioritised` | other |
| `report_agreed_on_going_public` · `report_became_public` · `report_manually_disclosed` · `report_undisclosed` | disclosure |
| `report_retest_approved` · `report_retest_rejected` · `report_retest_user_completed` · `report_retest_user_expired` · `report_retest_user_left` | retests |
| `program_hacker_joined` · `program_hacker_left` | private programs only |

Matching activity types: `activity-bug-filed`, `activity-comment`, `activity-bug-triaged`, `activity-bug-needs-more-info`, `activity-bug-resolved`, `activity-bug-informative`, `activity-bug-not-applicable`, `activity-bug-duplicate` (with `original_report_id`), `activity-bug-spam`, `activity-bug-new`, `activity-bug-reopened`, `activity-report-severity-updated`, `activity-report-vulnerability-types-updated` (weakness), `activity-changed-scope`, `activity-user-assigned-to-bug`, `activity-bounty-awarded`.

---

## 6. Open questions to settle against the live sandbox
1. Does `POST /v1/hackers/reports` accept a sandbox program the hacker was invited to? Expected yes.
2. **Hacker replies.** No REST endpoint exists. Choose between dropping hacker replies, using GraphQL with a token (UNCONFIRMED), or a browser.
3. Does a sandbox program accept `POST /reports/{id}/bounties`? Does it need a balance?
4. Do sandbox closes move a hacker account's reputation and signal? This matters if signal could go negative and block invitations; the auto-invite criteria include "Non-negative signal".
5. What do the actor `username` and `user_type` look like on a comment posted by the API token, in both the activity and the webhook payload?
6. Which group or permission do the asset and scope endpoints need?
