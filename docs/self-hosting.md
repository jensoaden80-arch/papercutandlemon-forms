# Self-hosting Forms

Operate the public form and its private submission server on infrastructure you control. They can run together; exported website files can alternatively run on a separate static host and call your server.

## Start locally

Use Node 22.13+ and npm. Run `npm ci`, `npm run build`, `npm run setup`, then `npm run selfhost`. Open http://127.0.0.1:3051 with the generated owner password. Keep `.env.selfhost` private and outside source control. Never expose the passwordless development mode publicly.

## Choose a machine

Use a Linux server or suitable machine you control that runs continuously and persists its database. A static-only host can display exported forms but cannot run the private connector backend. If the submission machine goes offline, forms cannot submit to it. The software charges nothing; your machine, domain, network and provider costs remain yours.

## Direct Node deployment

Copy the clean source folder to the server, install dependencies, build and run setup. Edit `.env.selfhost` privately:

```dotenv
AUTH_MODE=selfhost
STORE_MODE=sqlite
HOST=127.0.0.1
PORT=3051
PUBLIC_BASE_URL=https://forms.example.com
DATA_PATH=.data/selfhost.sqlite
CONNECTIONS_FILE=.data/connections.json
PUBLIC_FORM_ORIGINS=https://www.example.com
# Retain the strong ADMIN_PASSWORD and SESSION_SECRET created by setup.
```

Replace the domains. PUBLIC_BASE_URL is the exact origin of the owner/submission app, with no path. PUBLIC_FORM_ORIGINS is only needed for exports on another website; separate exact origins with commas. It is a browser policy, not authentication for public submissions. Run `npm run selfhost` under a process manager that restarts after a crash or reboot.

Use one process/worker for each SQLite installation. Do not share the database file across machines or network storage. Owner sessions expire after eight hours. Changing SESSION_SECRET invalidates existing sessions; changing ADMIN_PASSWORD alone does not revoke already signed-in sessions.

## Docker alternative

Install Docker/Compose on the target using official vendor instructions. Run setup first to create private settings and `.data/connections.json`, then:

```sh
docker compose up --build -d
docker compose logs --tail=50 forms
```

The host port is 127.0.0.1:3051. The .data folder is mounted for persistence. The container runs as an unprivileged node user; the host directory must be writable by that container user (typically UID 1000). Set narrowly scoped ownership rather than making secrets world-readable. Use paths inside /app/.data for mounted credentials. Secrets are excluded from the image build. This recipe still needs an image build on the target: Docker is unavailable on the development machine.

## DNS and HTTPS

Point your domain at the server and place a reverse proxy in front of its loopback port. An example Caddy configuration is in examples/Caddyfile. Replace the domain and match the port. DNS/network access must permit certificate provisioning. See [Caddy's reverse-proxy guide](https://caddyserver.com/docs/quick-starts/reverse-proxy).

Public self-hosting refuses an HTTP PUBLIC_BASE_URL except for localhost testing. An HTTPS origin enables Secure, HttpOnly, SameSite=Strict owner cookies. Open the exact configured origin when signing in. Do not expose the raw application port publicly. Configure capacity, monitoring and abuse controls for your actual traffic.

## Connect a destination

Open a form → Connect and follow the desired provider guide. Put connection objects in .data/connections.json and secrets in the referenced server environment variables. Restart after changes. Choose the configured connection for the form, save and use Send example test. Confirm the expected external row/page/message as well as the app's acceptance message.

Tests send synthetic values. The worker checks for jobs every five seconds. A form confirmation means the response is saved on this installation; it does not mean every external delivery completed.

## Host an exported form

Publish, then choose Share → Download website files. Unzip and upload every file with the assets folder intact. Use HTTP/HTTPS, not a file:// page. Add that website's exact origin to PUBLIC_FORM_ORIGINS and restart your submission service. Test one response from the external site without owner login.

The export is a published snapshot. Publish/download again to distribute edits. Closing the form on its server closes exported copies too. If you move the server, update/re-export its submission URL. No connector tokens or passwords belong in the website files.

## Backups and upgrades

Back up the private settings, connector configuration and full .data folder securely. Stop the app during filesystem copies so the SQLite/WAL files form a consistent set, or use a proper online SQLite backup tool. Encrypt copies containing answers or credentials. Test restoring to a non-public installation before collecting important data.

For upgrades: stop, back up, update source/dependencies, build, restart and verify sign-in, drafts, public submission and destination delivery. Keep a rollback/restore path. Future major schema changes may require migrations.

After a worker crash, an expired sending job becomes unknown. Check the destination before retrying; a network timeout does not prove that a record was not created. Changed connection settings also require review of older pending jobs.

## Before public use

- Verify unauthenticated users cannot read owner forms, answers, deliveries or exports.
- Verify public respondents can submit, and closed forms reject new responses.
- Verify TLS, origins, restart persistence and a backup restoration.
- Check that no secrets appear in exports or source releases.
- Verify every enabled connection's mapping and permissions with synthetic data.
- Set a retention/privacy policy matching your actual server, backups and destinations. This release has no automatic answer-deletion UI or compliance certification.
