# Launch status — 3 December 2026

PapercutandLemon Forms public v1 is being released at https://papercutandlemon-forms.appwrite.network/app on Appwrite Cloud, Singapore. The Start plan is active ($10/month). No Firebase or GCP is needed. Customer use is free within the explicit limits; no customer billing is implemented.

## Release verification

50 local automated checks pass on Node 22. They cover seven question types, 100 separate business libraries, ownership, draft snapshots, concurrent retries and quotas, CSV safety, secure sessions, explicit public signup, persistent email limits, cross-origin write rejection, Trash/restore and permanent deletion of 1,000 synthetic responses across restarts. A failed deletion batch rolls back both its answer deletes and checkpoint; concurrent workers finish safely.

Cloud qualification uses disposable provider users and uniquely identified synthetic forms. It checks actual TablesDB transactions, public-mode provider sessions for addresses outside the old invitation list, separate private inboxes/CSV, anonymous database denial, write-origin checks and complete synthetic form erasure. These tests never delete existing founder/customer records. A synthetic provider session is not a deliverability test to a new mailbox; the founder previously tested the actual email-code pilot successfully.

## Public behavior

Users enter an email, receive a provider sign-in code and verify it to open their own private workspace. There is no invitation-list requirement in public mode. They can start blank or choose one of 12 templates, use seven question types, reorder questions, change branding, preview, publish and share a URL or iframe. Answers stay in the owner’s private inbox and can be exported to CSV. Respondents need no login.

Limits: 20 active forms, 5 published at once, 40 questions, 1,000 responses per form, 100 retained forms including Trash. Rate limits include 20 accepted responses per form per minute. Sign-in dispatch has per-email and shared budgets; the included firewall adds per-IP request limits. These are operational limits, not paid plans or capacity guarantees.

Trash can be restored. A typed DELETE confirmation queues permanent removal of the form, versions, responses and delivery metadata. The private scheduled worker processes small transactional batches and continues after browser closure. Daily rolling backups retain copies for 7 days; exports and external copies are outside our deletion control. Automatic age-based retention, single-answer deletion and self-service account deletion are not included; privacy/account requests go to jenso@17humans.com. Public privacy and usage pages explain these boundaries.

## Operational safeguards

- Start $10/month is active. The existing $10 add-on budget was preserved, not raised; it excludes the base subscription and taxes.
- Daily database/function backup policy: seven-day retention, 00:00 UTC / 05:30 India. A real recovery drill matched 47 records and 55 guards, schema, indexes and permissions in a separate temporary database. The live database was never overwritten. Auth users are outside this tested backup scope.
- Five-minute runtime/database readiness check at /readyz is enabled, with notifications to the existing owner.
- The public function retains only row read/write and session-write scopes. The maintenance worker has only row read/write, no public execute permission. Temporary qualification has elevated user-management permissions only while tests run, then is removed.
- All database tables remain private to server keys. Workspace authorization uses the provider user ID for every private read/write. Published snapshots expose only public questions, not answers or owner identities.
- Source/deployment archives exclude environment files, customer records and secrets. Local SQLite records have not been migrated or removed.

## Limits of this release

Hosted Sheets/Notion OAuth, payment collection, uploads, branching, scoring, custom domains, staff roles and subscriptions are not implemented. Self-hosted adapters/guides are separate, and website export needs a running backend. The source stays MIT licensed. This first public release has no uptime SLA, regulatory certification or high-volume capacity claim. Keep exports for business-critical responses.
