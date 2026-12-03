# PapercutandLemon Forms

Build a form, make it yours and run it on your own infrastructure. Original code is **MIT licensed**. Self-hosted mode needs no PapercutandLemon account, subscription, licence activation or central connector service.

The first public hosted release is deployed on Appwrite Cloud. See [Appwrite deployment](docs/appwrite-deployment.md) and [launch status](docs/launch-status.md) for verification and operational limits. Self-hosted mode remains independent of that service.

## Start on your computer

Use Node **22.13+** and npm. From this source folder:

```sh
npm ci
npm run build
npm run setup
npm run selfhost
```

Open **http://127.0.0.1:3051**. Setup generates an owner password, prints it once and saves it in private `.env.selfhost`. Store it securely. Setup refuses to overwrite existing settings. This is a single-owner installation: anyone with that password can manage all its forms. Respondents need no login.

`npm run dev` remains a passwordless loopback-only development mode at port 3050. Never expose it through a proxy or tunnel. Public installations use password-protected self-hosted mode.

## What works

- Blank forms and twelve editable templates across eight purposes.
- Seven question types, branding, interactive previews, required validation, explicit draft/publish and close/reopen.
- Desktop drag reordering, move buttons, duplication and reusable question/group copies saved in this browser. Browser-local block libraries are not separately synced/exported; inserted fields are part of a form project.
- Private response inbox and CSV export.
- Recoverable Trash from the form library or Share screen. Restored published forms stay closed until reopened; questions and answers are preserved. This is not permanent data erasure.
- Editable form-project JSON export/import and published website-files ZIP. No responses or credentials are included. The website snapshot still needs its configured submission server online.
- Connector setup directory, per-form connection selection, synthetic test action and delivery status with explicit review of uncertain outcomes.

## Ten destination paths

| Destination | Included method |
| --- | --- |
| Google Sheets | Native append using your service account |
| Notion | Native create-page using your internal connection |
| Microsoft Excel | Manual CSV export/import; no live sync |
| Airtable | Native record creation with Personal Access Token |
| Email / Gmail | SMTP notifications; provider/account policy applies |
| Slack | Incoming webhook notifications |
| Discord | Incoming webhook notifications |
| n8n | JSON webhook into your workflow |
| Make | JSON webhook into a scenario |
| Zapier | JSON webhook into Catch Hook; eligible paid provider plan required |

Open **Connect → Show setup options** for the advanced guides, mapping IDs and configuration examples. Responses are saved automatically without configuring a connection. Settings and credentials live on your submission server, never in public form files. This initial DIY setup involves editing private configuration and environment files; it is not a one-click OAuth installation.

See [connector contract and sources](docs/connectors.md) and [self-hosting instructions](docs/self-hosting.md). This shortlist is curated, not a measured popularity ranking. No real provider credentials are included. Provider plans, quotas, domains and hosting can have costs. There is no PapercutandLemon software or connector charge.

## Ownership and delivery

Your server stores definitions, published versions, answers and delivery jobs in SQLite. Enabled destinations receive the configured data. The code sends no records to a PapercutandLemon-operated server. The local inbox is on your infrastructure; no central managed inbox is required. Trash is recoverable. Permanent deletion from Trash removes a form and its stored answers through a background worker. Automatic age-based retention and single-answer deletion are not included; choose a suitable retention and backup process for your installation.

A saved response and completed delivery are separate. One stable submission ID is used across delivery attempts. Only definitive rate limiting is automatically retried. Ambiguous timeouts/crashes become **unknown**: check the destination before manually retrying. Arbitrary providers do not guarantee exactly-once writes. Notifications omit answer content unless configured fields are selected.

## Verification and limits

Run `npm run build` and `npm test`. Tests use temporary databases and controlled transports. They do not establish live Google/Notion/Airtable/SMTP delivery or public deployment. Test every enabled destination with your own synthetic example first. The Docker recipe is supplied, but this development machine has no Docker and an image build must be verified on the target.

Defaults: 40 questions, 64 KB payloads, 20 accepted responses/form/minute and a basic per-process network limiter. Self-hosted defaults are 1,000 forms, 1,000 open forms and 10,000 responses/form; adjust MAX_FORMS, MAX_PUBLISHED_FORMS and MAX_RESPONSES_PER_FORM as server capacity permits. These are operating limits, not paid tiers. Form lists show up to 100 entries and owner delivery views up to 200. Larger installations need pagination work.

No uploads, branching, scored quizzes, payments, guaranteed scheduling, arbitrary executable widgets or team permissions yet. The managed version uses Appwrite; no Firebase or GCP account is required.

## Source distribution

`npm run release` builds an allowlisted source ZIP under release/. It excludes databases, secrets, logs, personal Firebase selection, screenshots and unrelated projects. All needed assets are inside this folder; no sibling design folders are required.

[MIT licence](LICENSE) · [Asset notices](ASSET-NOTICES.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

## Public hosted release

Verified email signup opens a private workspace without an invitation. Hosted use is free within the published limits. Public deployment, abuse controls, background erasure and remaining boundaries are described in [production-v1.md](docs/production-v1.md) and [launch-status.md](docs/launch-status.md). The self-hosted default remains invitation-only for Appwrite cloud mode until an operator deliberately sets `REGISTRATION_MODE=public`.
