# Security

Report vulnerabilities privately using [GitHub's report form](https://github.com/jensoaden80-arch/papercutandlemon-forms/security/advisories/new). Do not post credentials, answers or a live customer exploit in a public issue. Repository maintainers should monitor these private reports; this project does not promise a security-response service level.

Protect owner credentials, database and backups. Use HTTPS for public deployments and keep the app behind a proxy. Passwordless development mode must never be public. Provider secrets belong on the server and permissions should be narrow.

The per-process limiter is not a distributed anti-abuse service. CORS is not public submission authentication. SMTP settings are trusted operator configuration. HTTPS connector targets are DNS-checked and private network webhooks are unsupported.

This early release has no automatic answer-deletion UI, team permissions, independent penetration test or compliance certification. Test access, mapping and restore procedures and choose deployment/data sensitivity accordingly.
