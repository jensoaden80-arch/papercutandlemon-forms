import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createHmac} from 'node:crypto';
import {unzipSync,strFromU8} from 'fflate';
import {createSQLiteStore} from '../server/store.mjs';
import {createService} from '../server/service.mjs';
import {createApp,configFromEnv} from '../server/app.mjs';
import {makeConnectorRuntime,loadConnections} from '../server/connectors.mjs';
import {deliveryWorker} from '../server/deliveries.mjs';
import {publicAddress,checkedURL,sendHTTPS} from '../server/safe-http.mjs';
import {projectFile,publicExport} from '../server/exports.mjs';
const owner={uid:'owner',email:'owner@example.com'};
async function fixture(t){const directory=await mkdtemp(join(tmpdir(),'pcl-selfhost-'));const store=await createSQLiteStore(join(directory,'test.sqlite'));t.after(async()=>{await store.close();await rm(directory,{recursive:true,force:true});});return{store,directory};}
const event={id:'response_123456789',formId:'form_123456789',createdAt:'2026-12-02T12:00:00.000Z',definition:{title:'Enquiry',questions:[{id:'name',label:'Your name',type:'text'},{id:'email',label:'Email',type:'email'},{id:'budget',label:'Budget',type:'number'},{id:'choices',label:'Choices',type:'multiple'}]},answers:{name:'=SUM(A1)',email:'demo@example.com',budget:'12.5',choices:['A','B']}};
async function published(service){let form=await service.create(owner,'enquiry');return service.publish(owner,form.id,form.revision);}
const input=f=>({requestId:crypto.randomUUID(),versionId:f.publishedVersionId,answers:{your_name:'Demo',your_email:'demo@example.com',project_brief:'Synthetic test'},website:''});

test('selfhost configuration requires strong secrets, SQLite and HTTPS for public origins',()=>{
  const base={AUTH_MODE:'selfhost',STORE_MODE:'sqlite',ADMIN_PASSWORD:'a'.repeat(24),SESSION_SECRET:'b'.repeat(64),PUBLIC_BASE_URL:'https://forms.example.com'};
  const config=configFromEnv(base);assert.equal(config.secureCookies,true);assert.equal(config.limits.forms,1000);
  for(const patch of [{ADMIN_PASSWORD:'short'},{SESSION_SECRET:'short'},{PUBLIC_BASE_URL:'http://forms.example.com'},{STORE_MODE:'firestore'},{PUBLIC_BASE_URL:'https://forms.example.com/path'},{PUBLIC_FORM_ORIGINS:'*'}])assert.throws(()=>configFromEnv({...base,...patch}));
});
test('selfhost API protects owner data with signed cookies and same-origin mutations',async t=>{
  const {store}=await fixture(t);
  const config=configFromEnv({AUTH_MODE:'selfhost',STORE_MODE:'sqlite',ADMIN_PASSWORD:'a'.repeat(24),SESSION_SECRET:'b'.repeat(64),PUBLIC_BASE_URL:'http://127.0.0.1:3051',PUBLIC_FORM_ORIGINS:'https://www.example.com'});
  const app=createApp({store,config}),server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)));const base=`http://127.0.0.1:${server.address().port}`;
  const request=(path,options={})=>fetch(base+path,options);
  assert.equal((await request('/api/forms')).status,401);
  assert.equal((await request('/api/session',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://evil.example'},body:JSON.stringify({password:config.adminPassword})})).status,403);
  const login=await request('/api/session',{method:'POST',headers:{'Content-Type':'application/json',Origin:config.publicBaseUrl},body:JSON.stringify({password:config.adminPassword})});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie');assert.ok(cookie.includes('HttpOnly'));assert.ok(cookie.includes('SameSite=Strict'));
  const authCookie=cookie.split(';')[0];assert.equal((await request('/api/forms',{headers:{Cookie:authCookie}})).status,200);
  assert.equal((await request('/api/forms',{headers:{Cookie:authCookie+'tampered'}})).status,401);
  assert.equal((await request('/api/forms',{method:'POST',headers:{Cookie:authCookie,'Content-Type':'application/json',Origin:'https://evil.example'},body:'{}'})).status,403);
  const preflight=await request('/api/public/forms/1234567890123456/responses',{method:'OPTIONS',headers:{Origin:'https://www.example.com','Access-Control-Request-Method':'POST'}});assert.equal(preflight.status,204);assert.equal(preflight.headers.get('access-control-allow-origin'),'https://www.example.com');assert.equal(preflight.headers.get('access-control-allow-credentials'),null);
  assert.equal((await request('/api/public/forms/1234567890123456',{headers:{Origin:'https://evil.example'}})).status,403);
  const logout=await request('/api/session',{method:'DELETE',headers:{Cookie:authCookie,Origin:config.publicBaseUrl}});assert.equal(logout.status,200);assert.ok(logout.headers.get('set-cookie').includes('Max-Age=0'));
});
test('owner sign-in limits incorrect attempts without logging supplied passwords',async t=>{
  const {selfhostAuth}=await import('../server/selfhost-auth.mjs');const auth=selfhostAuth({adminPassword:'correct password long',sessionSecret:'s'.repeat(40),publicBaseUrl:'https://forms.example.com',secureCookies:true});
  const req={headers:{origin:'https://forms.example.com'},socket:{remoteAddress:'127.0.0.1'},body:{password:'wrong'}};
  for(let i=0;i<5;i++)assert.throws(()=>auth.login(req,{}),e=>e.status===401);assert.throws(()=>auth.login(req,{}),e=>e.status===429);
});
test('all twelve catalogue templates clone editable fields with independent IDs',async t=>{
  const {store}=await fixture(t),catalogue=JSON.parse(await readFile(new URL('../catalog/starter-catalog.json',import.meta.url),'utf8'));const service=createService(store,{templates:catalogue.templates});
  for(const blueprint of catalogue.templates){const form=await service.create(owner,blueprint.id);assert.equal(form.definition.title,blueprint.definition.title);assert.notEqual(form.definition.questions[0].id,blueprint.definition.questions[0].id);await service.publish(owner,form.id,form.revision).catch(e=>{if(e.code!=='PUBLISH_LIMIT')throw e;});}
  await assert.rejects(()=>service.create(owner,'does-not-exist'),e=>e.status===422);
});
test('project export/import includes no owner, responses, connector selection or credentials',async t=>{
  const {store}=await fixture(t),service=createService(store),form=await published(service);await service.submit(form.id,input(form));const project=projectFile(form);assert.deepEqual(Object.keys(project).sort(),['definition','format','schemaVersion']);assert.ok(!JSON.stringify(project).includes('ownerId'));const copy=await service.create(owner,'blank',project.definition);assert.notEqual(copy.definition.questions[0].id,form.definition.questions[0].id);assert.equal(copy.responseCount,0);assert.deepEqual(copy.connectionIds,[]);
});
test('website ZIP has a public snapshot, local renderer/assets/licences and the operator endpoint',async t=>{
  const {store}=await fixture(t),service=createService(store),form=await published(service),version=await store.get('versions',form.publishedVersionId);const bytes=await publicExport(form,version,{baseUrl:'https://forms.example.com',dist:resolve('dist')});const files=unzipSync(bytes);for(const name of ['index.html','form.json','portable.js','portable.css','LICENSE','THIRD-PARTY-NOTICES.txt','assets/DMSans.woff2'])assert.ok(files[name],name);const config=JSON.parse(strFromU8(files['form.json']));assert.equal(config.submissionUrl,`https://forms.example.com/api/public/forms/${form.id}/responses`);assert.equal(config.versionId,form.publishedVersionId);assert.equal(config.ownerId,undefined);assert.equal(config.connectionIds,undefined);assert.ok(strFromU8(files['portable.css']).includes('./assets/'));
});
test('outbound destinations reject private/reserved addresses, credentials, redirects targets and IP literals',async()=>{
  for(const address of ['127.0.0.1','10.0.0.1','169.254.169.254','100.64.0.1','192.168.1.1','::1','::ffff:127.0.0.1','fc00::1','2001:db8::1'])assert.equal(publicAddress(address),false,address);
  assert.equal(publicAddress('8.8.8.8'),true);assert.equal(publicAddress('2606:4700:4700::1111'),true);
  for(const url of ['http://example.com','https://user:pass@example.com','https://127.0.0.1','https://example.com:8443'])assert.throws(()=>checkedURL(url));assert.throws(()=>checkedURL('https://evil.example',['safe.example']));await assert.rejects(()=>sendHTTPS('https://127.0.0.1',{body:{}}));
});
test('connection loader rejects missing credentials and unsafe webhook configuration',async t=>{
  const {directory}=await fixture(t),path=join(directory,'connections.json');
  await writeFile(path,JSON.stringify({connections:[{id:'hook',label:'Hook',type:'webhook',urlEnv:'HOOK_URL'}]}));await assert.rejects(()=>loadConnections(path,{HOOK_URL:'https://example.com/hook'}));
  await writeFile(path,JSON.stringify({connections:[{id:'slack',label:'Slack',type:'slack',urlEnv:'SLACK_URL'}]}));await assert.rejects(()=>loadConnections(path,{SLACK_URL:'https://evil.example/hook'}));
});
test('Sheets adapter uses RAW ordered values and an authorized server token',async()=>{
  let captured;const runtime=makeConnectorRuntime({connections:[{id:'sheet',type:'sheets',spreadsheetId:'spreadsheet123',range:'Responses!A:Z',fields:['$submissionId','name','choices']}],googleToken:async()=> 'fake-token',transport:async(url,options)=>{captured={url,...options};return{status:200,text:'{}'};}});await runtime.deliver('sheet',event);assert.ok(captured.url.includes('valueInputOption=RAW'));assert.equal(captured.headers.Authorization,'Bearer fake-token');assert.deepEqual(captured.body.values,[[event.id,'=SUM(A1)','A; B']]);
});
test('Notion and Airtable payloads preserve explicitly mapped fields',async()=>{
  const requests=[];const runtime=makeConnectorRuntime({env:{NOTION_TOKEN:'fake',AIRTABLE_TOKEN:'fake'},connections:[{id:'notion',type:'notion',tokenEnv:'NOTION_TOKEN',dataSourceId:'x',properties:[{name:'Name',type:'title',field:'$submissionId'},{name:'Budget',type:'number',field:'budget'},{name:'Tags',type:'multi_select',field:'choices'}]},{id:'airtable',type:'airtable',baseId:'app123',table:'Responses',tokenEnv:'AIRTABLE_TOKEN',fieldMap:{Name:'name',Budget:'budget'}}],transport:async(url,options)=>{requests.push({url,...options});return{status:200,text:'{}'};}});await runtime.deliver('notion',event);await runtime.deliver('airtable',event);assert.equal(requests[0].body.parent.data_source_id,'x');assert.equal(requests[0].body.properties.Budget.number,12.5);assert.deepEqual(requests[0].body.properties.Tags.multi_select,[{name:'A'},{name:'B'}]);assert.deepEqual(requests[1].body.records,[{fields:{Name:'=SUM(A1)',Budget:12.5}}]);
});
test('SMTP and chat notifications omit answer contents unless allowed; Discord disables mentions',async()=>{
  const sent=[];let email;
  const runtime=makeConnectorRuntime({env:{SMTP_PASSWORD:'fake',SLACK_URL:'https://hooks.slack.com/services/fake',DISCORD_URL:'https://discord.com/api/webhooks/fake'},connections:[{id:'mail',type:'smtp',from:'owner@example.com',to:'owner@example.com',fields:[]},{id:'slack',type:'slack',urlEnv:'SLACK_URL',fields:['email']},{id:'discord',type:'discord',urlEnv:'DISCORD_URL',fields:[]}],smtpSend:async(c,message)=>{email=message;},transport:async(url,options)=>{sent.push({url,...options});return{status:200,text:'ok'};}});await runtime.deliver('mail',event);await runtime.deliver('slack',event);await runtime.deliver('discord',event);assert.ok(!email.text.includes(event.answers.email));assert.ok(sent[0].body.blocks[0].text.text.includes(event.answers.email));assert.ok(!sent[0].body.blocks[0].text.text.includes(event.answers.name));assert.deepEqual(sent[1].body.allowed_mentions,{parse:[]});
});
test('webhook event IDs and signatures remain verifiable for the exact payload',async()=>{
  let captured;const runtime=makeConnectorRuntime({env:{HOOK_URL:'https://example.com/hook',SIGNING_SECRET:'fake-secret'},clock:()=>1796212800000,connections:[{id:'hook',type:'webhook',urlEnv:'HOOK_URL',allowedHosts:['example.com'],signingSecretEnv:'SIGNING_SECRET'}],transport:async(url,options)=>{captured=options;return{status:200,text:'ok'};}});await runtime.deliver('hook',event);const expected='sha256='+createHmac('sha256','fake-secret').update(captured.headers['X-PCL-Timestamp']+'.'+JSON.stringify(captured.body)).digest('hex');assert.equal(captured.headers['X-PCL-Signature'],expected);assert.equal(captured.body.submissionId,event.id);assert.deepEqual(captured.body.answers,event.answers);
});
test('one idempotent submission creates one atomic delivery job and workers claim it once',async t=>{
  const {store}=await fixture(t);let calls=0;const runtime={connections:[{id:'hook',label:'Hook',type:'webhook'}],revision:()=> 'v1',deliver:async()=>{calls++;}};const service=createService(store,{runtime}),form=await published(service);await service.setConnections(owner,form.id,['hook']);const request=input(form);await Promise.all([service.submit(form.id,request),service.submit(form.id,request)]);assert.equal((await store.list('deliveries')).length,1);const w1=deliveryWorker({store,runtime}),w2=deliveryWorker({store,runtime});await Promise.all([w1.tick(),w2.tick()]);assert.equal(calls,1);assert.equal((await store.list('deliveries'))[0].state,'delivered');
});
test('a failed outbox write rolls back its response, count and all delivery jobs',async t=>{
  const {store}=await fixture(t);const runtime={connections:[{id:'hook'}],revision:()=> 'v1'};const service=createService(store,{runtime}),form=await published(service);await service.setConnections(owner,form.id,['hook']);const failing={...store,transaction:fn=>store.transaction(tx=>fn({...tx,set(bucket,id,data){if(bucket==='deliveries')throw Error('Disk failure');return tx.set(bucket,id,data);}}))};await assert.rejects(()=>createService(failing,{runtime}).submit(form.id,input(form)));assert.equal((await service.responses(owner,form.id)).length,0);assert.equal((await service.get(owner,form.id)).responseCount,0);
});
test('uncertain sends require owner acknowledgement before retry; wrong owners cannot retry',async t=>{
  const {store}=await fixture(t);const runtime={connections:[{id:'hook'}],revision:()=> 'v1',deliver:async()=>{throw Error('Contains secret token that must not be stored');}};const service=createService(store,{runtime}),form=await published(service);await service.setConnections(owner,form.id,['hook']);await service.submit(form.id,input(form));const worker=deliveryWorker({store,runtime});await worker.tick();const [job]=await store.list('deliveries');assert.equal(job.state,'unknown');assert.ok(!job.message.includes('secret'));await assert.rejects(()=>worker.retry(owner,form.id,job.id,{}),e=>e.code==='DUPLICATE_RISK');await assert.rejects(()=>worker.retry({uid:'other'},form.id,job.id,{acknowledgeDuplicates:true}),e=>e.status===404);await worker.retry(owner,form.id,job.id,{acknowledgeDuplicates:true});assert.equal((await store.get('deliveries',job.id)).state,'pending');
});
test('changed destination configuration requires review instead of sending queued answers',async t=>{
  const {store}=await fixture(t);let revision='v1',calls=0;const runtime={connections:[{id:'hook'}],revision:()=>revision,deliver:async()=>{calls++;}};const service=createService(store,{runtime}),form=await published(service);await service.setConnections(owner,form.id,['hook']);await service.submit(form.id,input(form));revision='v2';await deliveryWorker({store,runtime}).tick();assert.equal(calls,0);assert.equal((await store.list('deliveries'))[0].state,'needs_attention');
});
test('rate limits back off and expired send claims become unknown without a duplicate attempt',async t=>{
  const {store}=await fixture(t);let time=new Date('2026-12-02T12:00:00Z'),calls=0;const clock=()=>time,runtime={connections:[{id:'hook'}],revision:()=> 'v1',deliver:async()=>{calls++;throw Object.assign(Error('limited'),{deliveryState:'retryable'});}};const service=createService(store,{runtime,clock}),form=await published(service);await service.setConnections(owner,form.id,['hook']);await service.submit(form.id,input(form));const worker=deliveryWorker({store,runtime,clock});await worker.tick();const [job]=await store.list('deliveries');assert.equal(job.state,'pending');await worker.tick();assert.equal(calls,1);await store.transaction(async tx=>{const current=await tx.get('deliveries',job.id);tx.set('deliveries',job.id,{...current,state:'sending',leaseUntil:'2026-12-02T11:00:00Z'});});time=new Date('2026-12-02T12:05:00Z');await worker.tick();assert.equal(calls,1);assert.equal((await store.get('deliveries',job.id)).state,'unknown');
});
