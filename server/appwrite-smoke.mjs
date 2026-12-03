// Operator-only qualification function. Never deploy this with public execute
// permissions. It creates only synthetic fixtures and requires no customer data.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Account,Users,TablesDB} from 'node-appwrite';
import {appwriteClient,createAppwriteStore} from './appwrite-store.mjs';
import {createService} from './service.mjs';
import {erasureWorker} from './erasure.mjs';
import {functionHandler} from './appwrite-function.mjs';

export default async({req,res})=>{
  const config={endpoint:process.env.APPWRITE_FUNCTION_API_ENDPOINT,projectId:process.env.APPWRITE_FUNCTION_PROJECT_ID,key:req.headers['x-appwrite-key']};
  const store=createAppwriteStore(config),service=createService(store),users=new Users(appwriteClient(config));
  const prefix=randomUUID().slice(0,8),emails=[`qa-a-${prefix}@papercutandlemon.invalid`,`qa-b-${prefix}@papercutandlemon.invalid`];
  const createdUsers=[],checks=[];
  try{
    const owners=[];
    for(const email of emails){
      const id=randomUUID();await users.create({userId:id,email,name:'Disposable cloud qualification'});createdUsers.push(id);
      await users.updateEmailVerification({userId:id,emailVerification:true});owners.push({uid:id,email});
    }
    const draft=await service.create(owners[0],'enquiry'),form=await service.publish(owners[0],draft.id,draft.revision);
    checks.push('create and publish on real TablesDB');
    const input={requestId:randomUUID(),versionId:form.publishedVersionId,answers:{your_name:'Synthetic qualification',your_email:'qa@example.invalid',project_brief:'No customer information.'},website:''};
    const receipts=await Promise.all(Array.from({length:4},()=>service.submit(form.id,input)));
    assert.equal(new Set(receipts.map(x=>x.receipt)).size,1);assert.equal((await service.get(owners[0],form.id)).responseCount,1);assert.equal((await service.responses(owners[0],form.id)).length,1);
    checks.push('concurrent duplicate requests store exactly one response');
    assert.equal((await service.list(owners[1])).length,0);await assert.rejects(()=>service.responses(owners[1],form.id),e=>e.status===404);
    checks.push('second business cannot list/read first business answers');
    const edited=await service.save(owners[0],form.id,{definition:{...form.definition,title:'A private new draft'},revision:form.revision});
    assert.notEqual((await service.publicForm(form.id)).definition.title,edited.definition.title);
    checks.push('saved draft does not overwrite published snapshot');
    await service.trash(owners[0],form.id,edited.revision);await assert.rejects(()=>service.publicForm(form.id),e=>e.status===404);
    const restored=await service.restore(owners[0],form.id);assert.equal(restored.state,'closed');assert.equal((await service.responses(owners[0],form.id)).length,1);
    checks.push('Trash stops collection and restore keeps answers closed');
    const handle=functionHandler({env:{...process.env,PUBLIC_BASE_URL:req.bodyJson?.baseUrl??'https://papercutandlemon-forms.appwrite.network',REGISTRATION_MODE:'public',ALLOWED_OWNER_EMAILS:''}});
    const invoke=(path,{method='GET',body,cookie}={})=>handle({req:{method,path,query:{},headers:{host:'papercutandlemon-forms.appwrite.network',origin:'https://papercutandlemon-forms.appwrite.network','content-type':'application/json','x-appwrite-key':config.key,...(cookie?{cookie}:{})},bodyText:body?JSON.stringify(body):''}});
    const cookies=[];
    // Custom auth tokens are alphanumeric, unlike numeric Email OTP. Exchange
    // them with the provider directly; don't weaken the product's OTP checks
    // just to accommodate the synthetic test setup.
    for(const owner of owners){const token=await users.createToken({userId:owner.uid,length:6,expire:300});const session=await new Account(appwriteClient(config)).createSession({userId:owner.uid,secret:token.secret});assert.ok(session.secret);cookies.push('__Host-pcl_session='+encodeURIComponent(session.secret));}
    assert.equal((await invoke('/api/forms')).status,401);
    assert.equal((await invoke(`/api/forms/${form.id}/responses`,{cookie:cookies[0]})).status,200);
    assert.equal((await invoke(`/api/forms/${form.id}/responses`,{cookie:cookies[1]})).status,404);
    const csv=await invoke(`/api/forms/${form.id}/export.csv`,{cookie:cookies[0]});assert.equal(csv.status,200);assert.ok((await csv.text()).includes('Synthetic qualification'));
    checks.push('public-mode outsider sessions, private workspaces, API and CSV');
    const csrf=await handle({req:{method:'POST',path:'/api/forms',query:{},headers:{'content-type':'application/json','x-appwrite-key':config.key,cookie:cookies[0],origin:'https://untrusted.example'},bodyText:JSON.stringify({template:'blank'})}});assert.equal(csrf.status,403);checks.push('cookie writes reject foreign origins');
    const client=new TablesDB(appwriteClient({...config,key:undefined}));
    await assert.rejects(()=>client.listRows({databaseId:'forms',tableId:'records'}),e=>[401,403,404].includes(e.code));
    checks.push('direct anonymous database reads denied');
    // Demonstrate atomic response caps with two independent transactional calls.
    const capped=createService(store,{maxResponses:1});const capDraft=await capped.create(owners[1],'enquiry'),capForm=await capped.publish(owners[1],capDraft.id,capDraft.revision);
    const raced=await Promise.allSettled([capped.submit(capForm.id,{...input,requestId:randomUUID(),versionId:capForm.publishedVersionId}),capped.submit(capForm.id,{...input,requestId:randomUUID(),versionId:capForm.publishedVersionId})]);
    assert.equal(raced.filter(x=>x.status==='fulfilled').length,1);assert.equal((await capped.get(owners[1],capForm.id)).responseCount,1);
    checks.push('concurrent response limit enforced atomically');
    await service.trash(owners[1],capForm.id,capForm.revision);
    await service.trash(owners[0],form.id,restored.revision);
    await assert.rejects(()=>service.erase(owners[1],form.id,'DELETE'),e=>e.status===404);
    await service.erase(owners[0],form.id,'DELETE');await service.erase(owners[1],capForm.id,'DELETE');
    const worker=erasureWorker({store});
    for(const id of [form.id,capForm.id])for(let i=0;i<12&&await store.get('erasures',id);i++)await worker.step(id);
    for(const id of [form.id,capForm.id]){assert.equal(await store.get('erasures',id),undefined);assert.equal(await store.get('trash',id),undefined);assert.equal((await store.list(`forms/${id}/responses`)).length,0);assert.equal((await store.list('versions',{where:['formId',id]})).length,0);}
    checks.push('durable erasure removes synthetic answers, versions and Trash on real TablesDB');
    return Response.json({ok:true,checks,fixtureOwnerIds:createdUsers,fixtureFormIds:[form.id,capForm.id]});
  }catch(error){return Response.json({ok:false,checks,error:{name:error.name,code:error.code,type:error.type,message:error.message},fixtureOwnerIds:createdUsers},{status:500});}
  finally{for(const userId of createdUsers)try{await users.delete({userId});}catch{}}
};
