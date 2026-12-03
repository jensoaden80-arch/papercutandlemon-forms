# Launch status — 3 December 2026

The private Forms pilot is deployed at https://papercutandlemon-forms.appwrite.network/app on Appwrite Cloud, Singapore. Google Cloud and Firebase are no longer required. The account remains on the free plan; no subscription was purchased.

## Verified

- 45 local automated checks pass on Node 22, including ownership, validation, draft snapshots, submission retries, response caps, exports, Trash/restore, secure cookie settings, sign-in limits and byte-exact font delivery.
- Eight qualification checks passed against real Appwrite TablesDB and provider sessions: create/publish; concurrent duplicate requests produce one answer; two synthetic businesses stay isolated; private edits preserve the published snapshot; Trash stops collection and restore keeps answers closed; real sessions protect the private API and CSV; anonymous database reads fail; concurrent submissions cannot exceed a response cap.
- The cloud race test caught and corrected a real adapter issue: commutative guard increments did not prevent conflicting counter updates. Guards now use replacement writes before business reads. This was retested on the provider.
- Source archives exclude local answers and secrets. Original local SQLite data remains on this computer and was not migrated into a founder account.

## Pilot behavior

Owners sign in with an email code, build from a blank form or one of twelve templates, edit seven supported question types, reorder questions, customize branding, publish, share a URL or iframe, and read/export answers privately. Published questions are separate from drafts. Trash is recoverable. Respondents need no login.

The pilot invitation list contains the two founder addresses supplied during setup. A private owner library is not a multi-staff team. The operating caps are 20 forms, 5 published forms, 1,000 answers per form and 40 questions; they are not paid plans.

## Still required before customer launch

1. A founder must complete actual email-code delivery and sign-in in a browser. The synthetic session checks do not prove that the founder's mailbox receives the email.
2. Approve a suitable paid Appwrite plan for continuous availability and applicable backups. The actual free-plan attempt to create a managed HTTP monitor was rejected with `additional_resource_not_allowed`; no monitor was enabled. Pricing/eligibility and backup facilities must be confirmed at checkout.
3. Configure backups and complete a restore drill into separate resources. No verified backup policy exists yet.
4. Add a permanent deletion/retention workflow and customer-facing privacy/operating terms. Trash retains answers indefinitely in this pilot.
5. Test representative nontechnical owners and measure capacity before advertising a broad production service.

## Features not enabled in the hosted pilot

Inbox and CSV work without any connector. Per-customer Google Sheets, Notion and other OAuth connections, payment collection, uploads, conditional branching, team roles and subscriptions are not implemented. Self-hosted connector adapters and technical guides remain available separately; they are not live customer integrations. A website-file export still needs a running submission server and explicit external-origin configuration.

The correct current description is a deployed, tested private pilot with listed operational gaps. It is not full Typeform/Tally parity or an always-on production guarantee.
