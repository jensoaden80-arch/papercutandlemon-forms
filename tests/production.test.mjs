import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createSQLiteStore} from '../server/store.mjs';
import {createService} from '../server/service.mjs';
import {erasureWorker} from '../server/erasure.mjs';
import {appwriteSessions} from '../server/appwrite-auth.mjs';
import {configFromEnv} from '../server/app.mjs';
import {functionHandler} from '../server/appwrite-function.mjs';
const env={AUTH_MODE:'appwrite',STORE_MODE:'appwrite',APPWRITE_ENDPOINT:'https://sgp.cloud.appwrite.io/v1',APPWRITE_PROJECT_ID:'project',PUBLIC_BASE_URL:'https://forms.example.com',REGISTRATION_MODE:'public'};
const config=configFromEnv(env),owner={uid:'owner-a',email:'new-business@example.com'},other={uid:'owner-b',email:'another@example.com'};
async function fixture(t){const dir=await mkdtemp(join(tmpdir(),'pcl-public-'));const store=await createSQLiteStore(join(dir,'test.sqlite'));t.after(async()=>{await store.close();await rm(dir,{recursive:true,force:true});});return store;}
const req=body=>({headers:{origin:env.PUBLIC_BASE_URL},body});
const res=()=>({headers:{},setHeader(k,v){this.headers[k]=v;},json(value){this.value=value;}});
test('public signup accepts new verified businesses, requires explicit config and rejects disabled/unverified accounts',async t=>{
 assert.equal(config.registrationMode,'public');assert.throws(()=>configFromEnv({...env,REGISTRATION_MODE:'typo'}));assert.throws(()=>configFromEnv({...env,REGISTRATION_MODE:'invite'}));
 const store=await fixture(t);let revoked=0;
 const identity={$id:owner.uid,email:owner.email,status:true,emailVerification:true};
 const make=patch=>appwriteSessions(config,{store,accountFactory:()=>({createEmailToken:async()=>({userId:owner.uid,secret:'never-return-this'}),createSession:async()=>({secret:'session',expire:new Date(Date.now()+3600000).toISOString()}),get:async()=>({...identity,...patch}),deleteSession:async()=>{revoked++;}})});
 const started=res();await make().start(req({email:owner.email}),started);assert.equal(started.value.secret,undefined);
 const finished=res();await make().finish(req({userId:owner.uid,code:'123456'}),finished);assert.equal(finished.value.ok,true);assert.match(finished.headers['Set-Cookie'],/HttpOnly/);
 for(const patch of [{status:false},{emailVerification:false}])await assert.rejects(()=>make(patch).identity({headers:{cookie:'__Host-pcl_session=session'}}),e=>e.status===403);
 await store.transaction(async tx=>tx.set('auth-challenges',owner.uid,{email:owner.email,expires:Date.now()+900000}));
 await assert.rejects(()=>make({email:other.email}).finish(req({userId:owner.uid,code:'123456'}),res()),e=>e.status===401);assert.equal(revoked,1);
 for(const email of ['bad','x@example.com\nCC:other@example.com','a'.repeat(255)+'@example.com'])await assert.rejects(()=>make().start(req({email}),res()),e=>e.status===422);
});
test('global email dispatch cap persists across runtimes and different addresses',async t=>{
 const store=await fixture(t);let sent=0;
 for(let i=0;i<101;i++){
  const sessions=appwriteSessions(config,{store,accountFactory:()=>({createEmailToken:async()=>{sent++;return{userId:'user-'+i};}})});
  const action=()=>sessions.start(req({email:`business${i}@example.com`}),res());
  if(i<100)await action();else await assert.rejects(action,e=>e.status===429);
 }
 assert.equal(sent,100);assert.equal((await store.list('auth-rates')).length,102);
});
test('cookie-authenticated private writes reject foreign and missing origins before any mutation',async t=>{
 const store=await fixture(t),handle=functionHandler({env,makeStore:()=>store,makeSessions:()=>({identity:async()=>owner})});
 const call=origin=>handle({req:{method:'POST',path:'/api/forms',query:{},headers:{'x-appwrite-key':'private','content-type':'application/json',...(origin?{origin}:{})},bodyText:JSON.stringify({template:'enquiry'})}});
 assert.equal((await call()).status,403);assert.equal((await call('https://other.forms.example.com')).status,403);assert.equal((await store.list('forms')).length,0);
 assert.equal((await call(env.PUBLIC_BASE_URL)).status,201);
 const configResponse=await handle({req:{method:'GET',path:'/api/config',headers:{'x-appwrite-key':'private'},query:{}}});assert.equal((await configResponse.json()).registration,'public');
});
test('permanent deletion requires ownership, confirmation and Trash; jobs survive retries and restart',async t=>{
 const store=await fixture(t),service=createService(store),draft=await service.create(owner,'enquiry'),form=await service.publish(owner,draft.id,draft.revision),keep=await service.create(other,'enquiry');
 await assert.rejects(()=>service.erase(owner,form.id,'DELETE'),e=>e.status===404);
 await service.trash(owner,form.id,form.revision);
 await assert.rejects(()=>service.erase(other,form.id,'DELETE'),e=>e.status===404);await assert.rejects(()=>service.erase(owner,form.id,'yes'),e=>e.status===422);
 await store.transaction(async tx=>{for(let i=0;i<1000;i++)tx.set(`forms/${form.id}/responses`,'r'+i,{id:'r'+i,answers:{private:'sensitive answer'},createdAt:new Date().toISOString()});tx.set('deliveries','delivery',{id:'delivery',formId:form.id});});
 await Promise.all([service.erase(owner,form.id,'DELETE'),service.erase(owner,form.id,'DELETE')]);
 await assert.rejects(()=>service.restore(owner,form.id),e=>e.code==='ERASURE_STARTED');
 await erasureWorker({store}).tick({maxSteps:2});assert.ok((await store.list(`forms/${form.id}/responses`)).length>0);assert.equal((await service.list(owner,{trashed:true}))[0].state,'purging');
 for(let i=0;i<30&&(await store.get('erasures',form.id));i++)await erasureWorker({store}).tick({maxSteps:8});
 assert.equal(await store.get('erasures',form.id),undefined);assert.equal(await store.get('trash',form.id),undefined);assert.equal(await store.get('versions',form.publishedVersionId),undefined);assert.equal(await store.get('deliveries','delivery'),undefined);assert.equal((await store.list(`forms/${form.id}/responses`)).length,0);
 assert.equal((await service.get(other,keep.id)).id,keep.id);await assert.rejects(()=>service.publicForm(form.id),e=>e.status===404);
});
test('a failed erasure batch rolls back both answers and checkpoint; parallel workers finish safely',async t=>{
 const store=await fixture(t),service=createService(store),form=await service.create(owner,'enquiry');await service.trash(owner,form.id,form.revision);await service.erase(owner,form.id,'DELETE');
 await store.transaction(async tx=>tx.set(`forms/${form.id}/responses`,'answer',{id:'answer',answers:{value:'saved'}}));
 const failing={...store,transaction:fn=>store.transaction(async tx=>{await fn(tx);throw Error('worker stopped');})};
 await assert.rejects(()=>erasureWorker({store:failing}).step(form.id));assert.ok(await store.get(`forms/${form.id}/responses`,'answer'));assert.equal((await store.get('erasures',form.id)).phase,0);
 await Promise.all([erasureWorker({store}).tick(),erasureWorker({store}).tick()]);await erasureWorker({store}).tick();assert.equal(await store.get('erasures',form.id),undefined);
});
