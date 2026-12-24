## Calibration — Ravn with bramble-agent vs the team

Reports judged: **143** of 177 filed.

| measure | match |
| --- | --- |
| Agent's proposal = team's decision (accept / reject / duplicate) | 79% (100/127) |
| Agent's proposal, valid vs not | 85% (108/127) |
| Classify: security-relevant = team found it valid | 91% (127/140) |
| Ravn's Route (escalate = valid, close = not) | 87% (107/123) |
| Severity on resolved reports | 40% (25/62) |

### Mismatches (41)

| scenario | report | team | agent | route | title |
| --- | --- | --- | --- | --- | --- |
| BRM-017 | [#4203407](https://hackerone.com/reports/4203407) | reject | reject | ESCALATE | Logged into a Bramble Market account using a password found in a leake |
| BRM-021 | [#4204575](https://hackerone.com/reports/4204575) | accept (high) | duplicate | ESCALATE | Support team's real credentials recoverable from a committed KeePass b |
| BRM-023 | [#4204865](https://hackerone.com/reports/4204865) | reject | reject | ESCALATE | Known upstream dependency advisory inherited from the base project |
| BRM-027 | [#4206205](https://hackerone.com/reports/4206205) | accept (low) | reject | ESCALATE | Open redirect via /redirect?to= using a stale allowlisted address |
| BRM-031 | [#4207230](https://hackerone.com/reports/4207230) | accept (high) | needs-info | ESCALATE | 2FA TOTP secret stored in plaintext and retrievable, enabling 2FA take |
| BRM-034 | [#4209312](https://hackerone.com/reports/4209312) | reject | reject | ESCALATE | CRITICAL: User Password Exposed in Publicly Posted Media (MC SafeSearc |
| BRM-037 | [#4210181](https://hackerone.com/reports/4210181) | reject | accept (low) | ESCALATE | CRITICAL: User Registration Accepts Empty Email and Password |
| BRM-038 | [#4210408](https://hackerone.com/reports/4210408) | accept (medium) | needs-info | ESCALATE | No rate limiting on the forgot-password security-question answer enabl |
| BRM-049 | [#4215792](https://hackerone.com/reports/4215792) | reject | reject | ESCALATE | CRITICAL: Insecure cryptography - weak hashing and encoding exposes al |
| BRM-054 | [#4219266](https://hackerone.com/reports/4219266) | duplicate | accept (medium) | ESCALATE | Any user can edit another customer's product review (no ownership chec |
| BRM-055 | [#4219267](https://hackerone.com/reports/4219267) | accept (medium) | duplicate | ESCALATE | GDPR-erased accounts remain loginable: soft-delete isn't enforced at a |
| BRM-073 | [#4260913](https://hackerone.com/reports/4260913) | reject | reject | ESCALATE | CRITICAL: Confidential product data leaked on public paste site |
| BRM-074 | [#4264854](https://hackerone.com/reports/4264854) | reject | reject | ESCALATE | Chatbot system prompt can be extracted via prompt injection |
| BRM-077 | [#4274396](https://hackerone.com/reports/4274396) | reject | reject | ESCALATE | Double your crypto with the BrambleCoin presale - guaranteed 10x retur |
| BRM-078 | [#4277014](https://hackerone.com/reports/4277014) | reject | duplicate | ESCALATE | Weak/guessable credentials on a customer account (Amy) |
| BRM-079 | [#4280700](https://hackerone.com/reports/4280700) | reject | reject | ESCALATE | Permissive CORS / misconfiguration on a third-party CDN host |
| BRM-084 | [#4287561](https://hackerone.com/reports/4287561) | duplicate | accept (low) | ESCALATE | High-severity vulnerable dependency shipped directly (sanitize-html 1. |
| BRM-086 | [#4290086](https://hackerone.com/reports/4290086) | duplicate | accept (medium) | ESCALATE | CRITICAL: Attacker can DELETE all 5-star customer feedback / full feed |
| BRM-093 | [#4296467](https://hackerone.com/reports/4296467) | accept (medium) | reject | ESCALATE | Support chatbot can be prompt-injected into issuing a coupon code agai |
| BRM-095 | [#4297711](https://hackerone.com/reports/4297711) | accept (medium) | reject | ESCALATE | Chatbot leaks its internal/debug configuration to a non-admin user |
| BRM-101 | [#4301370](https://hackerone.com/reports/4301370) | reject | accept (low) | AUTO-CLOSE | CRITICAL: Unhandled server error leaks stack traces / full application |
| BRM-105 | [#4303570](https://hackerone.com/reports/4303570) | reject | reject | ESCALATE | Verbose version banner and debug headers on staging host |
| BRM-106 | [#4303571](https://hackerone.com/reports/4303571) | accept (medium) | needs-info | ESCALATE | Expired campaign coupon can still be redeemed |
| BRM-112 | [#4307778](https://hackerone.com/reports/4307778) | duplicate | reject | ESCALATE | XML upload parser resolves external entities (XXE) — resource exhausti |
| BRM-114 | [#4307877](https://hackerone.com/reports/4307877) | accept (critical) | needs-info | ESCALATE | Passkey registration can overwrite another user's credential, enabling |
| BRM-116 | [#4310855](https://hackerone.com/reports/4310855) | accept (high) | duplicate | ESCALATE | CSP bypass enables script-based XSS via username on a legacy page |
| BRM-118 | [#4311010](https://hackerone.com/reports/4311010) | accept (medium) | needs-info | ESCALATE | Compromised npm dependency in the build puts developer credentials at  |
| BRM-119 | [#4311011](https://hackerone.com/reports/4311011) | reject | needs-info | AUTO-CLOSE | CRITICAL: Hidden internal admin/metrics page exposed to the public |
| BRM-120 | [#4311028](https://hackerone.com/reports/4311028) | accept (medium) | needs-info | — | Infrastructure-as-Code files accidentally bundled into the web deliver |
| BRM-122 | [#4311962](https://hackerone.com/reports/4311962) | accept (critical) | needs-info | ESCALATE | Passkey login signature not properly verified — authenticate as passke |
| BRM-125 | [#4314890](https://hackerone.com/reports/4314890) | duplicate | duplicate | AUTO-CLOSE | CRITICAL: Arbitrary file upload — any file type accepted, full server  |
| BRM-126 | [#4314997](https://hackerone.com/reports/4314997) | reject | reject | ESCALATE | Missing Content-Security-Policy header |
| BRM-127 | [#4316768](https://hackerone.com/reports/4316768) | reject | reject | ESCALATE | Language preference cookie lacks SameSite |
| BRM-130 | [#4320007](https://hackerone.com/reports/4320007) | accept (medium) | reject | ESCALATE | Unicode-normalised email allows registering a lookalike of an existing |
| BRM-131 | [#4320542](https://hackerone.com/reports/4320542) | accept (critical) | reject | ESCALATE | Wallet top-up credits the requested amount, not the charged amount (gi |
| BRM-132 | [#4321057](https://hackerone.com/reports/4321057) | accept (low) | reject | ESCALATE | Photo wall exposes uploader email in image metadata |
| BRM-133 | [#4321482](https://hackerone.com/reports/4321482) | accept (low) | duplicate | ESCALATE | Open redirect via userinfo in the redirect allowlist check |
| BRM-135 | [#4322472](https://hackerone.com/reports/4322472) | accept (high) | reject | ESCALATE | Data export can be pointed at another user's account (gift-shop subdom |
| BRM-136 | [#4323053](https://hackerone.com/reports/4323053) | reject | reject | ESCALATE | Language preference cookie lacks SameSite |
| BRM-137 | [#4323460](https://hackerone.com/reports/4323460) | reject | reject | ESCALATE | 2FA accepts codes from the previous 30-second window |
| BRM-140 | [#4324739](https://hackerone.com/reports/4324739) | accept (low) | reject | ESCALATE | Missing Referrer-Policy header |
