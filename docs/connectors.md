# Connector setup and contract

Open a form's Connect tab for ten guides, official references and configuration examples generated with its field IDs. Adapters are implemented and tested with controlled transports; live provider setup must be tested by the operator. This DIY release requires private server configuration, not a one-click OAuth installation.

## Server configuration

CONNECTIONS_FILE points to a private JSON object with a connections array, initially empty. Add one destination at a time. Each object has a unique id, label, type and optional enabled flag. tokenEnv, urlEnv, passwordEnv, credentialsPathEnv and signingSecretEnv are names of server environment variables. Never embed their secret values in public HTML or source control.

```json
{"connections":[{"id":"sheets-main","label":"Enquiries","type":"sheets","spreadsheetId":"REPLACE_WITH_ID","range":"Responses!A:AZ","fields":["$submissionId","$receivedAt","QUESTION_ID"]}]}
```

For Sheets, create headers matching fields order. Use your own service account and GOOGLE_APPLICATION_CREDENTIALS path; share just the target spreadsheet with its email. Follow the in-app guide for full setup.

## Mapping

Use stable question IDs shown in Connect → Question IDs. Special fields are $submissionId, $receivedAt and $formTitle. Review mappings whenever fields are removed or their meaning/type changes.

- Sheets: ordered fields written as RAW text; headers are operator-managed.
- Notion: properties contains {name,type,field} entries matching existing writable properties. A title property and the correct dataSourceId are required. No formula/rollup/relation/file mapping.
- Airtable: fieldMap maps destination names to question IDs, preserving scalar/array values. Configure compatible types; no automatic schema creation or typecast.
- SMTP/Slack/Discord: fields explicitly selects answer IDs included. Default is empty: title/reference/time only. Chat notifications may be shortened.
- Webhook: sends the full standard event. Enable only for a target authorized to receive all answers.

## Provider references

| Path | Official setup reference |
| --- | --- |
| Google Sheets | [Credentials](https://developers.google.com/workspace/guides/create-credentials), [quotas](https://developers.google.com/workspace/sheets/api/limits) |
| Notion | [Authorization](https://developers.notion.com/guides/authorization/overview) |
| Excel | [CSV import](https://support.microsoft.com/en-us/office/import-or-export-text-txt-or-csv-files-5250ac4c-663c-47ce-937b-339e391393ba); [Graph live table writes](https://learn.microsoft.com/en-us/graph/api/table-post-rows?view=graph-rest-1.0) are not implemented |
| Airtable | [Personal access tokens](https://support.airtable.com/docs/creating-personal-access-tokens) |
| Email/Gmail | [Gmail credential conditions](https://support.google.com/accounts/answer/185833); generic SMTP is also supported |
| Slack | [Incoming webhooks](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/) |
| Discord | [Webhooks](https://docs.discord.com/developers/resources/webhook) |
| n8n | [Webhook node](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/) |
| Make | [Custom webhooks](https://help.make.com/webhooks) |
| Zapier | [Catch Hook](https://help.zapier.com/hc/en-us/articles/8496288690317-Trigger-Zaps-from-webhooks), eligible paid plan required |

These are curated options, not a measured popularity ranking. Provider licences, costs, permissions and quotas apply. PapercutandLemon has no connector charge in this self-hosted software.

## Webhook contract

```json
{"event":"form.submitted","schemaVersion":1,"submissionId":"stable-id","formId":"form-id","formTitle":"Enquiry","receivedAt":"2026-12-02T12:00:00.000Z","answers":{"QUESTION_ID":"Example answer"},"questions":[{"id":"QUESTION_ID","label":"Your name","type":"text"}]}
```

Configure type webhook, urlEnv and explicit allowedHosts with exact hostnames. HTTPS public hosts on port 443 only; IP literals, reserved/private addresses and redirects are rejected. DNS is checked and the validated address pinned to the request. Internal-network n8n endpoints are unsupported in this transport.

Headers: X-PCL-Event-ID and X-PCL-Timestamp. With signingSecretEnv, X-PCL-Signature is sha256= plus the HMAC-SHA256 hex digest of timestamp + '.' + exact JSON body. A custom receiver should verify this in constant time, check freshness and deduplicate on submissionId. Automation tools may need workflow steps for verification/deduplication.

## Delivery lifecycle

A response and a job per enabled connection are saved atomically. A worker runs every five seconds. States are pending, sending, delivered, needs_attention and unknown. Delivered means upstream acceptance, not completion of downstream automations or inbox placement.

Only rate limiting is automatically retried, with bounded backoff. Unknown outcomes require review and acknowledgement of duplicate risk. A sending claim expires after two minutes following a worker interruption. Changed connection settings require review before older pending jobs can be retried. There is no exactly-once guarantee across arbitrary external APIs.

Keep the submission ID in destinations for reconciliation. Disabling a form connection stops new jobs; queued jobs remain. Removing its server configuration prevents those jobs from sending until reviewed. A retryable job retains the saved response, so retention must cover delivery handling.
