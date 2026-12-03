import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createSQLiteStore} from '../server/store.mjs';
import {createService} from '../server/service.mjs';
import {createApp} from '../server/app.mjs';
import {deliveryWorker} from '../server/deliveries.mjs';

const owner={uid:'owner-a',email:'owner-a@example.com'},other={uid:'owner-b',email:'owner-b@example.com'};
async function fixture(t,options={}){const dir=await mkdtemp(join(tmpdir(),'pcl-trash-')),store=await createSQLiteStore(join(dir,'test.sqlite'));t.after(async()=>{await store.close();await rm(dir,{recursive:true,force:true});});return{store,service:createService(store,options)};}
async function published(service){const draft=await service.create(owner,'enquiry');return service.publish(owner,draft.id,draft.revision);}
const input=form=>({requestId:crypto.randomUUID(),versionId:form.publishedVersionId,answers:{your_name:'Private answer',your_email:'test@example.com',project_brief:'A test response'}});

test('Trash hides the form, stops public submissions and preserves answers when restored closed',async t=>{
  const {service}=await fixture(t),form=await published(service);await service.submit(form.id,input(form));
  await service.trash(owner,form.id,form.revision);
  assert.deepEqual(await service.list(owner),[]);assert.equal((await service.list(owner,{trashed:true}))[0].id,form.id);
  for(const operation of [()=>service.get(owner,form.id),()=>service.publicForm(form.id),()=>service.submit(form.id,input(form)),()=>service.exportCSV(owner,form.id)])await assert.rejects(operation,e=>e.status===404);
  const restored=await service.restore(owner,form.id);assert.equal(restored.state,'closed');assert.equal(restored.responseCount,1);assert.equal(restored.publishedVersionId,form.publishedVersionId);
  assert.equal((await service.responses(owner,form.id))[0].answers.your_name,'Private answer');assert.deepEqual(await service.list(owner,{trashed:true}),[]);
  await assert.rejects(()=>service.publicForm(form.id),e=>e.code==='FORM_CLOSED');
  const reopened=await service.publish(owner,form.id,restored.revision);assert.equal(reopened.id,form.id);assert.ok(await service.publicForm(form.id));
});
test('Trash ownership checks protect active and trashed forms including restore and listing',async t=>{
  const {service}=await fixture(t),form=await published(service);
  await assert.rejects(()=>service.trash(other,form.id,form.revision),e=>e.status===404);
  await service.trash(owner,form.id,form.revision);
  assert.deepEqual(await service.list(other,{trashed:true}),[]);
  for(const operation of [()=>service.trash(other,form.id,form.revision),()=>service.restore(other,form.id)])await assert.rejects(operation,e=>e.status===404);
});
test('concurrent Trash/restore retries change workspace quotas only once and cannot silently republish',async t=>{
  const {service}=await fixture(t,{maxForms:1,maxPublished:1}),form=await published(service);
  await Promise.all([service.trash(owner,form.id,form.revision),service.trash(owner,form.id,form.revision)]);
  const second=await service.create(owner,'blank');await assert.rejects(()=>service.restore(owner,form.id),e=>e.code==='FORM_LIMIT');
  await service.trash(owner,second.id,second.revision);
  const restored=await Promise.all([service.restore(owner,form.id),service.restore(owner,form.id)]);assert.equal(restored[0].state,'closed');assert.equal(restored[0].revision,restored[1].revision);
  await assert.rejects(()=>service.create(owner,'blank'),e=>e.code==='FORM_LIMIT');
  await service.publish(owner,form.id,restored[0].revision);
});
test('stale delete requests preserve newer edits; restored drafts keep their questions and invalidate old revisions',async t=>{
  const {service}=await fixture(t),form=await service.create(owner,'enquiry');const edited=await service.save(owner,form.id,{definition:{...form.definition,title:'New title'},revision:form.revision});
  await assert.rejects(()=>service.trash(owner,form.id,form.revision),e=>e.code==='EDIT_CONFLICT');
  await service.trash(owner,form.id,edited.revision);const restored=await service.restore(owner,form.id);assert.equal(restored.state,'draft');assert.equal(restored.definition.title,'New title');
  await assert.rejects(()=>service.save(owner,form.id,{definition:form.definition,revision:edited.revision}),e=>e.code==='EDIT_CONFLICT');
});
test('pending deliveries do not start for a trashed form; the owner must restore and review before retry',async t=>{
  let sent=0;const runtime={connections:[{id:'hook'}],revision:()=> 'revision-1',deliver:async()=>{sent++;}};
  const {store,service}=await fixture(t,{runtime}),form=await published(service);await service.setConnections(owner,form.id,['hook']);await service.submit(form.id,input(form));
  await service.trash(owner,form.id,form.revision);const worker=deliveryWorker({store,runtime});await worker.tick();assert.equal(sent,0);
  const [job]=await store.list('deliveries');assert.equal(job.state,'needs_attention');await assert.rejects(()=>worker.retry(owner,form.id,job.id,{}),e=>e.status===404);
  await service.restore(owner,form.id);await worker.tick();assert.equal(sent,0);await worker.retry(owner,form.id,job.id,{});await worker.tick();assert.equal(sent,1);
});
test('HTTP Trash and restore require authentication and ownership; public clients cannot restore',async t=>{
  const {store,service}=await fixture(t),form=await published(service),app=createApp({store,config:{authMode:'firebase',allowedEmails:[owner.email,other.email]},verifyToken:async token=>({...(token==='owner'?owner:other),email_verified:true})});
  const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)));const base=`http://127.0.0.1:${server.address().port}`;
  const request=(suffix,token,body={})=>fetch(`${base}/api/forms/${form.id}${suffix}`,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});
  assert.equal((await request('/trash',null,{revision:form.revision})).status,401);assert.equal((await request('/trash','other',{revision:form.revision})).status,404);
  assert.equal((await request('/trash','owner',{revision:form.revision})).status,200);assert.equal((await fetch(`${base}/api/public/forms/${form.id}`)).status,404);
  assert.equal((await request('/restore','other')).status,404);assert.equal((await request('/restore',null)).status,401);assert.equal((await request('/restore','owner')).status,200);
});
