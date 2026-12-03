# Managed Appwrite deployment

The hosted release uses Appwrite Cloud in Singapore. A Node 22 Function serves the React website and Express API at the same HTTPS origin; TablesDB holds private records and transactional guards. This avoids exposing session credentials to browser JavaScript or requiring customer Google OAuth setup. Appwrite Sites' `other` framework does not support the SSR adapter; this deployment deliberately uses the supported Function HTTP interface instead.

## Access and isolation

Owners request an email OTP, enter the six-digit code, and receive an eight-hour `Secure`, `HttpOnly`, `SameSite=Strict`, host-only cookie. The backend asks Appwrite to verify that session, checks verified email (and the invitation list only when REGISTRATION_MODE=invite), and checks ownership on every form, response and export request. Respondents need no account.

Tables have no client permissions and are disabled for client access. The function receives a short-lived key with `rows.read`, `rows.write`, and `sessions.write`; it does not publish this key. Public routes return only the published question snapshot and a submission receipt. They never return responses or owner identifiers.

Workspace means one owner, not a team with multiple staff roles. Each form has its own response bucket. Immutable published versions preserve the questions answered by older submissions. Responses, counters and duplicate-request handling commit together. Sign-in sends and code guesses have persistent limits. Response limits are operating safeguards, not a billing system.

## Deploy

Configure the two private tables using the schema recorded in `appwrite-schema.json`. The records table has bucket, recordKey, ownerId, formId, createdAt, updatedAt, and JSON body columns; guards are used to detect concurrent changes. Never give public read or write permissions to these tables.

Set the function variables from `.env.example`, with cloud modes and the actual endpoint, project and public HTTPS origin. REGISTRATION_MODE defaults to invite and requires ALLOWED_OWNER_EMAILS; set public deliberately to open verified registration. Do not commit .env files or copy local SQLite data into a deployment archive.

Run `npm run check`, then `npm run deploy`. This creates `release/papercutandlemon-appwrite.tar.gz`; it does not upload automatically or approve billing. Upload that source archive as an Appwrite Function deployment, with Node 22, entry point `server/appwrite-function.mjs` and build command `npm ci && npm run build`. Activate only after a successful build. A custom domain is optional; the public release uses an Appwrite HTTPS domain.

The package is allowlisted. It contains application source, assets and documentation; it excludes local answers, .env files, connector credentials, Git, screenshots and node_modules. The self-hosted single-owner SQLite mode remains available with no PapercutandLemon account or licence activation.

## Verification

`/healthz` checks the runtime. `/readyz` also checks a private database query. Neither returns customer data. The operator-only `server/appwrite-smoke.mjs` can be deployed temporarily with no public execute permission and extra user-management permissions solely to create disposable test identities. Remove that function after qualification. Do not grant user-management scopes to the public Forms function.

Local tests cover validation, ownership, duplicate retries, drafts, quotas, CSV, Trash/restore, cookie settings, sign-in throttling and binary assets. Cloud qualification must separately establish provider transactions and real sessions. An owner must also complete actual email-code delivery and sign-in in a real browser before inviting customers.

## Before a wider production launch

The founder purchased Start. Its active entitlement, daily seven-day database/function backup policy, separate-database restore drill, and five-minute readiness monitor have now been verified. See launch-status.md. The monitor alerts the existing account owner. This is operational setup, not an uptime SLA. Keep resource usage within the agreed allowances/budget. Authentication users are not among the resources listed by this backup policy; protect provider account access and preserve owner IDs when recovering application data.

Keep verifying scheduled backup success, recovery and availability. Remaining launch work includes a deletion/retention process, representative-user acceptance testing, first-customer onboarding and a measured capacity test. Trash currently retains answers indefinitely and is not permanent erasure. The application is not approved for sensitive or regulated collections.

Hosted integrations are not enabled: answers are available in the private inbox and CSV. The existing self-hosted connector adapters use operator-owned server credentials and controlled transport tests; they are not per-customer OAuth connections. Sheets/Notion/Excel automation needs its own tenant-scoped credential, consent, disconnect and delivery verification work. Never claim these are connected merely because the provider service is available.

The private erasure worker uses server/appwrite-maintenance.mjs, row read/write scopes, execute=[] and interval=1 minute. Package it with `node scripts/package-appwrite.mjs server/appwrite-maintenance.mjs`. Public requests cannot invoke it. Monitor its scheduled executions and durable erasure jobs. See [public v1](production-v1.md).
