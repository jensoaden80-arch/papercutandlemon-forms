import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createSQLiteStore} from '../server/store.mjs';
import {createService} from '../server/service.mjs';
import {createApp,configFromEnv} from '../server/app.mjs';
import {validateAnswers,normalizeDefinition,initialDefinition,csvCell} from '../shared/schema.mjs';
const alice={uid:'alice',email:'alice@example.com'},bob={uid:'bob',email:'bob@example.com'};
async function fixture(t,options={}){const folder=await mkdtemp(join(tmpdir(),'pcl-forms-'));const filename=join(folder,'store.sqlite');const store=await createSQLiteStore(filename);t.after(async()=>{await store.close();await rm(folder,{recursive:true,force:true});});return{store,filename,service:createService(store,options)};}
const submission=(f,answers={your_name:'Ada',your_email:'ada@example.com',project_brief:'A website'})=>({requestId:crypto.randomUUID(),versionId:f.publishedVersionId,answers,website:''});
async function published(service){const f=await service.create(alice,'enquiry');return service.publish(alice,f.id,f.revision);}

test('all seven question types validate and reject malformed, unknown and missing answers',()=>{
  const d=initialDefinition();d.questions=['text','textarea','email','number','date','single','multiple'].map((type,i)=>({id:`field_${i}`,type,label:type,required:true,help:'',options:['A','B']}));
  const def=normalizeDefinition(d,{publish:true});
  const answers={field_0:'Hello',field_1:'A longer answer',field_2:'hello@example.com',field_3:'12.3',field_4:'2026-12-02',field_5:'A',field_6:['A','B']};
  assert.deepEqual(validateAnswers(def,answers),answers);
  for(const [key,value]of [['field_2','bad@'],['field_3','Infinity'],['field_4','2026-02-30'],['field_5','C'],['field_6',['A','A']],['field_0','']])assert.throws(()=>validateAnswers(def,{...answers,[key]:value}),e=>e.status===422&&!!e.details[key]);
  assert.throws(()=>validateAnswers(def,{...answers,unknown:'bad'}));
});
test('publishing requires complete labels and distinct choices; drafts may remain incomplete',()=>{
  const d=initialDefinition('feedback');d.questions[0].options=['Good','Good'];assert.doesNotThrow(()=>normalizeDefinition(d));assert.throws(()=>normalizeDefinition(d,{publish:true}));d.questions[0].options=['Good','Bad'];d.questions[0].label='';assert.throws(()=>normalizeDefinition(d,{publish:true}));
});
test('owners cannot list, read, edit, close or export another owner’s form',async t=>{
  const {service}=await fixture(t);const f=await published(service);assert.equal((await service.list(bob)).length,0);
  for(const fn of [()=>service.get(bob,f.id),()=>service.save(bob,f.id,{definition:f.definition,revision:f.revision}),()=>service.publish(bob,f.id,f.revision),()=>service.close(bob,f.id),()=>service.responses(bob,f.id),()=>service.exportCSV(bob,f.id)])await assert.rejects(fn,e=>e.status===404);
});
test('100 business owners keep separate libraries and response inboxes even with identical questions',async t=>{
  const {service}=await fixture(t);const records=[];
  for(let i=0;i<100;i++){
    const owner={uid:`business-${i}`,email:`owner-${i}@example.com`};
    const draft=await service.create(owner,'enquiry'),form=await service.publish(owner,draft.id,draft.revision);
    await service.submit(form.id,submission(form,{your_name:`Business ${i}`,your_email:`respondent-${i}@example.com`,project_brief:'Private enquiry'}));
    records.push({owner,form});
  }
  for(let i=0;i<records.length;i++){
    const {owner,form}=records[i],other=records[(i+1)%records.length].form;
    assert.deepEqual((await service.list(owner)).map(f=>f.id),[form.id]);
    const rows=await service.responses(owner,form.id);assert.equal(rows.length,1);assert.equal(rows[0].formId,form.id);assert.equal(rows[0].answers.your_name,`Business ${i}`);
    await assert.rejects(()=>service.responses(owner,other.id),e=>e.status===404);
  }
});
test('draft edits do not change the public snapshot; old open forms retain their version',async t=>{
  const {service}=await fixture(t);const f=await published(service);const draft=await service.save(alice,f.id,{definition:{...f.definition,title:'New title'},revision:f.revision});
  assert.equal((await service.publicForm(f.id)).definition.title,'New project enquiry');
  const next=await service.publish(alice,f.id,draft.revision);assert.notEqual(next.publishedVersionId,f.publishedVersionId);
  await service.submit(f.id,submission(f));const rows=await service.responses(alice,f.id);assert.equal(rows[0].definition.title,'New project enquiry');assert.equal((await service.publicForm(f.id)).definition.title,'New title');
});
test('optimistic edit conflicts preserve the newer draft',async t=>{
  const {service}=await fixture(t);const f=await service.create(alice,'enquiry');await service.save(alice,f.id,{definition:{...f.definition,title:'Saved first'},revision:f.revision});
  await assert.rejects(()=>service.save(alice,f.id,{definition:{...f.definition,title:'Stale edit'},revision:f.revision}),e=>e.code==='EDIT_CONFLICT');assert.equal((await service.get(alice,f.id)).definition.title,'Saved first');
});
test('concurrent submission retries store exactly one response; changed answers require a new ID',async t=>{
  const {service}=await fixture(t);const f=await published(service),input=submission(f);const results=await Promise.all(Array.from({length:12},()=>service.submit(f.id,input)));assert.equal(new Set(results.map(r=>r.receipt)).size,1);assert.equal((await service.responses(alice,f.id)).length,1);assert.equal((await service.get(alice,f.id)).responseCount,1);
  await assert.rejects(()=>service.submit(f.id,{...input,answers:{...input.answers,your_name:'Different'}}),e=>e.code==='REQUEST_REUSED');
});
test('close rejects new submissions but safe retries still return their receipt; reopen uses same address',async t=>{
  const {service}=await fixture(t);const f=await published(service),input=submission(f),receipt=await service.submit(f.id,input);await service.close(alice,f.id);await assert.rejects(()=>service.publicForm(f.id),e=>e.status===410);await assert.rejects(()=>service.submit(f.id,submission(f)),e=>e.status===410);assert.deepEqual(await service.submit(f.id,input),receipt);const reopened=await service.publish(alice,f.id,f.revision);assert.equal(reopened.id,f.id);assert.ok(await service.publicForm(f.id));
});
test('response and publication caps are enforced atomically',async t=>{
  const {service}=await fixture(t,{maxResponses:1,maxPublished:1});const f=await published(service),other=await service.create(alice,'enquiry');await assert.rejects(()=>service.publish(alice,other.id,other.revision),e=>e.code==='PUBLISH_LIMIT');const settled=await Promise.allSettled([service.submit(f.id,submission(f)),service.submit(f.id,submission(f))]);assert.equal(settled.filter(s=>s.status==='fulfilled').length,1);assert.equal((await service.get(alice,f.id)).responseCount,1);await assert.rejects(()=>service.publicForm(f.id),e=>e.code==='FORM_FULL');
});
test('honeypot and per-form burst limits reject new writes',async t=>{
  const {service}=await fixture(t,{clock:()=>new Date('2026-12-02T10:00:00Z')});const f=await published(service);await assert.rejects(()=>service.submit(f.id,{...submission(f),website:'spam.example'}),e=>e.code==='REJECTED');for(let i=0;i<20;i++)await service.submit(f.id,submission(f));await assert.rejects(()=>service.submit(f.id,submission(f)),e=>e.status===429);
});
test('CSV preserves historic columns and neutralises formulas and quote injection',async t=>{
  const {service}=await fixture(t);const f=await published(service);await service.submit(f.id,submission(f,{your_name:'=HYPERLINK("evil")',your_email:'a@example.com',project_brief:'Two\nlines, "quoted"'}));const csv=await service.exportCSV(alice,f.id);assert.ok(csv.startsWith('\uFEFF'));assert.ok(csv.includes("'=HYPERLINK"));assert.ok(csv.includes('Two\nlines, ""quoted""'));assert.equal(csvCell('  +SUM(A1)'), '"\'  +SUM(A1)"');
});
test('SQLite data survives a separate connection',async t=>{
  const {service,filename}=await fixture(t);const f=await published(service);await service.submit(f.id,submission(f));const second=await createSQLiteStore(filename);try{assert.equal((await second.get('forms',f.id)).responseCount,1);}finally{await second.close();}
});
test('cloud config fails closed without invitations and rejects local mode in production',()=>{
  assert.throws(()=>configFromEnv({}));assert.throws(()=>configFromEnv({AUTH_MODE:'local',NODE_ENV:'production'}));assert.equal(configFromEnv({},{local:true}).host,'127.0.0.1');
});
test('HTTP API enforces cloud sign-in, invitation, tenant access, validation and payload limits',async t=>{
  const {store,service}=await fixture(t);const f=await published(service);const config={authMode:'firebase',allowedEmails:['alice@example.com','bob@example.com']};const app=createApp({store,config,verifyToken:async token=>{if(token==='invalid')throw Error('invalid');return token==='alice'?{...alice,email_verified:true}:token==='bob'?{...bob,email_verified:true}:{uid:'outsider',email:'outsider@example.com',email_verified:true};}});
  const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)));const base=`http://127.0.0.1:${server.address().port}`;
  const get=(path,token)=>fetch(base+path,{headers:token?{Authorization:`Bearer ${token}`}:{}});
  assert.equal((await get('/api/forms')).status,401);assert.equal((await get('/api/forms','invalid')).status,401);assert.equal((await get('/api/forms','outsider')).status,403);assert.equal((await get(`/api/forms/${f.id}`,'bob')).status,404);assert.equal((await get(`/api/forms/${f.id}/responses`)).status,401);
  // Knowing a private URL must not bypass ownership, including exports and connector actions.
  for(const suffix of ['','/responses','/export.csv','/project.json','/website.zip','/deliveries']){
    assert.equal((await get(`/api/forms/${f.id}${suffix}`,'bob')).status,404,suffix||'private form');
  }
  for(const [method,suffix,body]of [
    ['PUT','',{definition:f.definition,revision:f.revision}],
    ['POST','/publish',{revision:f.revision}],['POST','/close',{}],
    ['PUT','/connections',{connectionIds:[]}],
    ['POST','/connections/foreign-connection/test',{}],
    ['POST','/deliveries/foreign-job/retry',{}]
  ])assert.equal((await fetch(base+`/api/forms/${f.id}${suffix}`,{method,headers:{Authorization:'Bearer bob','Content-Type':'application/json'},body:JSON.stringify(body)})).status,404,suffix||'edit form');
  assert.deepEqual((await(await get('/api/forms','bob')).json()).forms,[]);
  const pub=await get(`/api/public/forms/${f.id}`);assert.equal(pub.status,200);assert.equal((await pub.json()).ownerId,undefined);
  const bad=await fetch(base+`/api/public/forms/${f.id}/responses`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...submission(f),answers:{}})});assert.equal(bad.status,422);
  const huge=await fetch(base+`/api/public/forms/${f.id}/responses`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:'x'.repeat(70000)})});assert.equal(huge.status,413);
});
