export const CONNECTOR_GUIDES=[
 {id:'sheets',name:'Google Sheets',method:'Native adapter',summary:'Append answers to a spreadsheet you own.',guide:'google-sheets',cost:'Sheets API has quotas; your server still needs hosting.'},
 {id:'notion',name:'Notion',method:'Native adapter',summary:'Create a page in a selected data source.',guide:'notion',cost:'Requires a Notion account, a connection and access to the target.'},
 {id:'excel',name:'Microsoft Excel',method:'CSV export',summary:'Download responses and import them into Excel.',guide:'excel',cost:'Manual export is included. Live Microsoft Graph sync is not included.'},
 {id:'airtable',name:'Airtable',method:'Native adapter',summary:'Create a record using a field mapping.',guide:'airtable',cost:'Airtable plan and API limits apply.'},
 {id:'smtp',name:'Email / Gmail',method:'SMTP adapter',summary:'Send a notification to a configured recipient.',guide:'email',cost:'Requires an SMTP provider. Gmail app-password availability depends on the account.'},
 {id:'slack',name:'Slack',method:'Incoming webhook',summary:'Post a notification in a chosen channel.',guide:'slack',cost:'Requires permission to install a Slack app.'},
 {id:'discord',name:'Discord',method:'Incoming webhook',summary:'Post a notification to a channel webhook.',guide:'discord',cost:'Requires permission to create a channel webhook.'},
 {id:'n8n',name:'n8n',method:'Webhook adapter',summary:'Start a workflow on your n8n installation.',guide:'n8n',cost:'Self-host n8n under its own licence, or use its paid cloud service.'},
 {id:'make',name:'Make',method:'Webhook adapter',summary:'Send answers into a Make scenario.',guide:'make',cost:'Make quotas and plan charges may apply.'},
 {id:'zapier',name:'Zapier',method:'Webhook adapter',summary:'Trigger a Zap using Catch Hook.',guide:'zapier',cost:'Webhooks by Zapier requires an eligible paid plan.'}
];
