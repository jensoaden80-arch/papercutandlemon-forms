# Launch status — 3 December 2026

The private Forms pilot is deployed at https://papercutandlemon-forms.appwrite.network/app on Appwrite Cloud, Singapore. Google Cloud and Firebase are no longer required. The founder purchased the Start plan. Its activation and included production services were verified on 3 December 2026.

The founder reports that they tested the pilot and it is running well. This is user-reported acceptance of the pilot, separate from the automated verification below. The connected project now has two application users. The paid-plan infrastructure setup below is complete. Customer onboarding, deletion/retention, privacy information and wider capacity/acceptance checks remain outstanding.

## Verified

- 45 local automated checks pass on Node 22, including ownership, validation, draft snapshots, submission retries, response caps, exports, Trash/restore, secure cookie settings, sign-in limits and byte-exact font delivery.
- Eight qualification checks passed against real Appwrite TablesDB and provider sessions: create/publish; concurrent duplicate requests produce one answer; two synthetic businesses stay isolated; private edits preserve the published snapshot; Trash stops collection and restore keeps answers closed; real sessions protect the private API and CSV; anonymous database reads fail; concurrent submissions cannot exceed a response cap.
- The cloud race test caught and corrected a real adapter issue: commutative guard increments did not prevent conflicting counter updates. Guards now use replacement writes before business reads. This was retested on the provider.
- Source archives exclude local answers and secrets. Original local SQLite data remains on this computer and was not migrated into a founder account.

## Pilot behavior

Owners sign in with an email code, build from a blank form or one of twelve templates, edit seven supported question types, reorder questions, customize branding, publish, share a URL or iframe, and read/export answers privately. Published questions are separate from drafts. Trash is recoverable. Respondents need no login.

The pilot invitation list contains the two founder addresses supplied during setup. A private owner library is not a multi-staff team. The operating caps are 20 forms, 5 published forms, 1,000 answers per form and 40 questions; they are not paid plans.

## Paid production services verified

- Start plan active, base price $10/month. The existing $10 add-on budget cap was preserved, not raised. That cap excludes the recurring plan price and taxes; third-party services are separate.
- Daily backup policy enabled for TablesDB and function configuration/deployments, retained seven days. Schedule: 00:00 UTC / 05:30 India time. The provider's listed resources do not include application Auth users; do not describe this as an independently verified full account-recovery backup.
- Initial on-demand backup completed. Restored into a separate database; all 47 application records and 55 transaction guards matched exactly. Table permissions, disabled client access, columns and indexes were preserved. The live database was never overwritten. The temporary recovery copy was removed after verification; the backup remains.
- Five-minute HTTPS/runtime/database readiness check enabled using an included synthetic check. Observed HTTP 200 and provider result `ok`. Future outage/recovery notifications target only the existing Appwrite account owner.
- Live `/readyz` remained healthy throughout. No application code or existing customer records changed during setup.

## Still required before wider customer launch

1. Customer invitation/onboarding beyond the two configured founder addresses.
2. Permanent deletion/retention controls and customer-facing privacy/operating information. Trash currently retains answers indefinitely.
3. Representative customer acceptance and measured capacity checks before opening unrestricted registration or making capacity claims.

## Features not enabled in the hosted pilot

Inbox and CSV work without any connector. Per-customer Google Sheets, Notion and other OAuth connections, payment collection, uploads, conditional branching, team roles and subscriptions are not implemented. Self-hosted connector adapters and technical guides remain available separately; they are not live customer integrations. A website-file export still needs a running submission server and explicit external-origin configuration.

The correct current description is a deployed, tested private pilot with listed operational gaps. It is not full Typeform/Tally parity or an always-on production guarantee.
