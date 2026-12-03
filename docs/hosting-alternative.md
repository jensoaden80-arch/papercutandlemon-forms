# Historical provider research

Migration has now been implemented. For the actual deployment and remaining checks, use [launch status](launch-status.md) and [Appwrite deployment](appwrite-deployment.md). The research below predates implementation.

# Managed hosting alternative — 3 December 2026

## User constraints

- No registered business; cannot complete the GCP verification currently requested.
- Leave GCP rather than repeat the billing/verification loop.
- Prefer one managed platform for the website, authentication, response storage and server code.
- The founder should handle account access and payment; implementation and deployment setup should be handled with guidance.

## Recommendation: Appwrite Cloud

Appwrite has Sites for the React website, Auth for business accounts, Databases for forms and answers, Functions for validation/private APIs, and Storage for files if uploads are added later. This can replace the proposed Firebase deployment without requiring a separate Render server or a Google Cloud account. It does not automatically implement our application or customer integrations.

I inspected the live signup page on 3 December: it offered Google/GitHub sign-up and Name, Email and Password fields. The initial form did not request company incorporation documents. This only establishes the initial signup requirements, not a promise that paid onboarding or account review will never request additional information. Use accurate individual details.

Start with email/password authentication for our customers to keep the initial launch independent of Google OAuth setup. We can add social sign-in later if useful. Appwrite Console developer signup and our Forms customer signup are separate accounts/flows.

## Verified pricing and payment limits

The current machine-readable pricing page includes:

- Free: $0, limited resources, up to two projects, pausing after one week of inactivity. A development/pilot option, not the recommendation for continuous business availability.
- Start: from $10/month, available in India among the listed countries; daily backups, no inactivity pausing, included resources plus usage overages.
- Pro: from $25/month, larger allowances and additional administrative features.

These are USD starting prices, not a fixed INR bill or an unlimited-use promise. Verify the actual account's checkout, taxes, selected resources and budget cap before buying. The general backup documentation still says Pro and above, while the current pricing page lists daily backups on Start; confirm Start's backup/restore controls in the account before relying on them for production.

The payment FAQ specifically describes Indian recurring-card verification for an authorization up to $150. That is not the plan price and does not establish a $150 charge, but it means we must not promise a verification-free paid plan. Acceptable payment and account eligibility should be checked before a full migration. No account was created, no card entered and no subscription purchased during this research.

## What we would change

Retain the design, question types, templates, renderer, validation rules and most owner/public form behavior. Replace the Firebase sign-in integration, add an Appwrite storage adapter/schema and transactional operations, and adapt the API to Appwrite Functions and Sites routing. Preserve local/self-hosted functionality and existing local records.

Before using customer data, verify two separate accounts, private form and response access, public submission validation, idempotent retries, draft/publish snapshots, CSV, Trash/restore, and backup restoration on the live Appwrite deployment. Porting infrastructure does not by itself prove these behaviors.

## Next step

Create a free Appwrite Cloud account with the preferred founder email and verify the email address. Inspect the available plans and paid-account requirements before committing to a subscription or full backend migration. The recommendation has been researched; migration and deployment have not started.

## Primary references

- [Actual signup page](https://appwrite.io/sign-up)
- [Sites and deployments](https://appwrite.io/products/sites)
- [Current pricing including regional Start plan](https://appwrite.io/pricing.md)
- [Payment FAQ](https://appwrite.io/pricing)
- [Email/password authentication](https://appwrite.io/docs/products/auth/email-password)
- [Database transactions](https://appwrite.io/docs/products/databases/tablesdb/transactions)
- [Backup and restore documentation](https://appwrite.io/docs/advanced/security/backups)
- [Terms](https://appwrite.io/terms)
