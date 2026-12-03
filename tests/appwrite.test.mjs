import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createSQLiteStore} from '../server/store.mjs';
import {appwriteSessions,appwriteVerifier} from '../server/appwrite-auth.mjs';
import {createAppwriteStore,rowIdFor} from '../server/appwrite-store.mjs';
import {functionHandler} from '../server/appwrite-function.mjs';
import {configFromEnv} from '../server/app.mjs';

const env={APPWRITE_ENDPOINT:'https://sgp.cloud.appwrite.io/v1',APPWRITE_PROJECT_ID:'test-project',PUBLIC_BASE_URL:'https://forms.example.com',ALLOWED_OWNER_EMAILS:'owner@example.com',AUTH_MODE:'appwrite',STORE_MODE:'appwrite'};
const config=configFromEnv(env),owner={$id:'owner',email:'owner@example.com',status:true,emailVerification:true,name:'Owner'};
async function sqlite(t){const dir=await mkdtemp(join(tmpdir(),'pcl-appwrite-'));const s=await createSQLiteStore(join(dir,'data.sqlite'));t.after(async()=>{await s.close();await rm(dir,{recursive:true,force:true});});return s;}
const request=body=>({headers:{origin:env.PUBLIC_BASE_URL},body});
const response=()=>({headers:{},setHeader(k,v){this.headers[k]=v;},json(value){this.value=value;return this;}});

test('Appwrite config fails closed without HTTPS, persistence, endpoint or invitations',()=>{
  for(const patch of [{PUBLIC_BASE_URL:''},{APPWRITE_ENDPOINT:'http://localhost/v1'},{APPWRITE_ENDPOINT:'https://host/v1?key=secret'},{APPWRITE_PROJECT_ID:''},{ALLOWED_OWNER_EMAILS:''},{STORE_MODE:'sqlite'}])assert.throws(()=>configFromEnv({...env,...patch}));
  assert.throws(()=>configFromEnv({AUTH_MODE:'local',APPWRITE_FUNCTION_ID:'cloud'}));
});
test('Appwrite identity comes from the provider, not a user header or supplied email',async()=>{
  const verify=appwriteVerifier(config.appwriteConfig,{getAccount:async token=>{assert.equal(token,'jwt');return owner;}});
  assert.deepEqual(await verify('jwt'),{uid:'owner',email:owner.email,name:'Owner',email_verified:true});
  await assert.rejects(()=>appwriteVerifier(config.appwriteConfig,{getAccount:async()=>({...owner,status:false})})('jwt'));
});
test('email-code flow never exposes provider secrets and uses a secure HttpOnly cookie',async t=>{
  const store=await sqlite(t);let secretUsed=false,revoked=false;
  const sessions=appwriteSessions(config,{store,key:'private-key',accountFactory:({session,admin})=>({
    async createEmailToken({email}){assert.ok(admin);assert.equal(email,owner.email);return{userId:'owner',phrase:'gentle paper',secret:'must-not-be-returned'};},
    async createSession({secret}){assert.ok(admin);secretUsed=secret==='123456';return{secret:'provider-secret',expire:new Date(Date.now()+3600000).toISOString()};},
    async get(){assert.equal(session,'provider-secret');return owner;},
    async deleteSession(){revoked=true;}
  })});
  const started=response();await sessions.start(request({email:owner.email}),started);assert.equal(started.value.secret,undefined);assert.equal(started.value.phrase,'gentle paper');
  await assert.rejects(()=>sessions.start(request({email:owner.email}),response()),e=>e.status===429);
  await assert.rejects(()=>sessions.start(request({email:'other@example.com'}),response()),e=>e.status===403);
  await assert.rejects(()=>sessions.start({headers:{origin:'https://evil.example'},body:{email:owner.email}},response()),e=>e.status===403);
  const finished=response();await sessions.finish(request({userId:'owner',code:'123456'}),finished);assert.ok(secretUsed);assert.equal(finished.value.secret,undefined);
  const cookie=finished.headers['Set-Cookie'];for(const value of ['__Host-pcl_session=','Secure','HttpOnly','SameSite=Strict','Path=/'])assert.ok(cookie.includes(value));
  assert.equal((await sessions.identity({headers:{cookie}})).uid,'owner');
  const out=response();await sessions.logout({headers:{origin:env.PUBLIC_BASE_URL,cookie}},out);assert.ok(revoked);assert.ok(out.headers['Set-Cookie'].includes('Max-Age=0'));
});
test('unverified or uninvited sessions are rejected even with a valid provider session',async t=>{
  const store=await sqlite(t);
  for(const patch of [{emailVerification:false},{email:'outsider@example.com'},{status:false}]){
    const sessions=appwriteSessions(config,{store,accountFactory:()=>({get:async()=>({...owner,...patch})})});
    await assert.rejects(()=>sessions.identity({headers:{cookie:'__Host-pcl_session=secret'}}),e=>e.status===403);
  }
});
test('verification guesses are persistently limited across separate runtime instances',async t=>{
  const store=await sqlite(t);let providerCalls=0;
  await store.transaction(async tx=>tx.set('auth-challenges','owner',{email:owner.email,expires:Date.now()+900000}));
  const make=()=>appwriteSessions(config,{store,accountFactory:()=>({async createSession(){providerCalls++;throw Error('bad code');}})});
  for(let i=0;i<10;i++)await assert.rejects(()=>make().finish(request({userId:'owner',code:'000000'}),response()),e=>e.status===401);
  await assert.rejects(()=>make().finish(request({userId:'owner',code:'000000'}),response()),e=>e.status===429);assert.equal(providerCalls,10);
});
test('Appwrite bridge serves HTML and byte-exact fonts without exposing the execution key',async t=>{
  const store=await sqlite(t),handle=functionHandler({env,makeStore:()=>store,makeSessions:()=>({identity:async()=>{throw Object.assign(Error('sign in'),{status:401});},finish:async(req,res)=>res.json({received:req.body})})});
  const call=path=>handle({req:{method:'GET',path,query:{},headers:{host:'forms.example.com','x-appwrite-key':'never-leak','x-appwrite-user-id':'forged'},bodyText:''}});
  const html=await call('/app');assert.equal(html.status,200);assert.ok((await html.text()).includes('PapercutandLemon'));
  const font=await call('/assets/DMSans.woff2');assert.equal(font.status,200);assert.deepEqual(Buffer.from(await font.arrayBuffer()),await readFile(new URL('../dist/assets/DMSans.woff2',import.meta.url)));
  const publicConfig=await call('/api/config');assert.ok(!(await publicConfig.text()).includes('never-leak'));
  const invalid=await handle({req:{method:'POST',path:'/api/session/verify',query:{},headers:{host:'forms.example.com','x-appwrite-key':'never-leak','content-type':'application/json',origin:env.PUBLIC_BASE_URL},bodyText:JSON.stringify({userId:'owner',code:'123456'})}});
  assert.equal(invalid.status,200);assert.deepEqual((await invalid.json()).received,{userId:'owner',code:'123456'});
  assert.equal((await call('/api/forms')).status,401);
  assert.equal((await handle({req:{headers:{}}})).status,503);
});
test('record identifiers fit Appwrite limits and distinguish bucket/key boundaries',()=>{
  assert.equal(rowIdFor('forms','a'.repeat(64)).length,36);assert.notEqual(rowIdFor('ab','c'),rowIdFor('a','bc'));assert.notEqual(rowIdFor('forms','id'),rowIdFor('trash','id'));
});
test('transaction stages conflict protection before reading and rolls back on failure',async()=>{
  const calls=[];const tables={
    async createTransaction(){return{$id:'tx'};},
    async getRow(p){calls.push(['get',p.tableId,p.transactionId]);if(p.tableId==='guards')return{revision:0};return{bucket:'forms',recordKey:'f',body:'{"revision":1}'};},
    async updateRow(p){calls.push(['guard',p.transactionId]);},
    async upsertRow(p){calls.push(['set',p.permissions,p.transactionId]);},
    async updateTransaction(p){calls.push([p.commit?'commit':'rollback']);}
  };
  const store=createAppwriteStore({tables});await store.transaction(async tx=>{const f=await tx.get('forms','f');tx.set('forms','f',{...f,revision:2});});
  assert.deepEqual(calls.map(c=>c[0]),['get','guard','get','set','commit']);assert.deepEqual(calls.find(c=>c[0]==='set')[1],[]);
  calls.length=0;await assert.rejects(()=>store.transaction(async tx=>{await tx.get('forms','f');throw Error('invalid');}));assert.equal(calls.at(-1)[0],'rollback');assert.ok(!calls.some(c=>c[0]==='set'));
});
