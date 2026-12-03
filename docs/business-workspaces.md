# How business accounts stay separate

Think of the website as a building. Each owner signs into their own room. Their forms and answers belong to that room. A form's public link is a letterbox: people can read the published questions and post an answer, but cannot open the owner's room or see anyone's answers.

```mermaid
flowchart LR
  A[Business A signs in] --> AP[Private forms and answers A]
  B[Business B signs in] --> BP[Private forms and answers B]
  R[Respondent opens public link] --> Q[Published questions]
  Q --> V[Server checks the answer]
  V --> AP
```

Appwrite verifies sign-in. Our server checks ownership for every action: opening, editing, publishing, responses, CSV and Trash. It gets the owner's identity from the verified session, not from a form ID, email field or browser user header. Knowing another form's URL does not grant access. Direct browser access to the database is disabled.

A draft and a published form are separate versions. An answer records the version answered. The database saves the answer, response count and duplicate-request receipt together. Retrying one submission with the same ID does not create another answer. Each business sees its own inbox after signing in.

The hosted pilot uses one owner per private library. It does not yet support inviting employees into shared company roles. Respondents do not create accounts. Owners currently join by invitation and sign in with an email code.

Answers automatically stay in the private inbox. CSV downloads open in Excel or Google Sheets. Additional live app connections are a separate feature; a business does not need to configure hosting or connectors to use the inbox.

Moving a form to Trash stops collection and hides it from the active library. Restoring it keeps questions and answers, but a previously published form stays closed until its owner reopens it. Trash is recoverable; it is not permanent erasure.

The public deployment uses Appwrite Cloud, with no GCP billing or Google OAuth requirement. [Launch status](launch-status.md) distinguishes the verified private pilot from the remaining backup, monitoring, mailbox, retention and capacity checks. [Deployment details](appwrite-deployment.md) are for the operator, not steps a business customer must follow.
