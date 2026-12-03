# Public Forms v1

This release opens email-verified workspaces to the public. Each verified provider user ID owns its own forms; email addresses, public URLs and form IDs alone never authorize access to responses. Respondents do not need an account.

## Deployment controls

`REGISTRATION_MODE=public` explicitly opens signup. The default remains `invite`, requiring `ALLOWED_OWNER_EMAILS`. Public registration still requires enabled, provider-verified accounts. Sign-in codes are sent by Appwrite; no token secret is returned to the browser. Sessions last at most eight hours in a Secure, HttpOnly, SameSite=Strict host-only cookie. Cookie-authenticated private writes require the configured origin. There are no browser database permissions or public function user-management scopes.

Included Appwrite firewall rules protect the public function: sign-in paths allow 15 requests per IP per 15 minutes; other API paths allow 300/minute per IP. Application limits persist across runtimes: 10 code sends per email/hour, at least 60 seconds apart; 10 verification attempts per challenge; a shared initial dispatch budget of 100/hour and 500/day. A busy or attacked service may ask legitimate users to wait. Adjust those budgets only after observing real demand. No CAPTCHA or high-volume capacity guarantee is claimed.

## Data deletion

Trash remains recoverable. Owners may type DELETE in a confirmation dialog to irreversibly queue deletion. The server checks ownership and Trash state again. Restore is blocked once erasure starts. The private maintenance function, scheduled every minute, processes bounded batches of responses, published versions and delivery metadata before removing the Trash record and job. A transaction commits each batch and checkpoint together. Restarts and concurrent worker executions are safe. Large queues take longer; the interface refreshes progress while open. Deletion does not erase exports or copies already sent elsewhere.

The hosted v1 keeps answers until the owner deletes their form. Automatic age-based retention, single-answer deletion, team roles and self-service account deletion are not included. Account/privacy deletion requests go to jenso@17humans.com and require an operator to verify the requester. Daily backups retain copies for seven days; old operator-created archives may have their own retention. Auth users are outside the tested database/function backup scope.

## Service boundaries

Hosted usage is free: 20 active forms, 5 simultaneously published, 40 questions per form, 1,000 stored answers per form and 100 retained forms including Trash. Seven question types, 12 templates, design settings, share URLs, iframes, private inbox and CSV work. There is no customer billing. No file uploads, branching, scoring, live hosted Sheets/Notion OAuth, custom domains or staff access are promised. Self-hosted source remains MIT licensed; website exports need a submission backend.

The first public release is intended for modest business forms. It has no uptime SLA, sensitive-data certification or measured high-volume guarantee. Backups, recovery and the five-minute readiness monitor are operational safeguards, not a substitute for those guarantees. Users should keep exports of business-critical responses.
