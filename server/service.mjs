import {randomUUID,createHash} from 'node:crypto';
import {AppError,normalizeDefinition,validateAnswers,canonical,initialDefinition,toCSV} from '../shared/schema.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex');
const absent=()=>{throw new AppError(404,'NOT_FOUND','This form is not available.');};
const own=(form,owner)=>{if(!form||form.ownerId!==owner.uid)absent();return form;};
const responseBucket=id=>`forms/${id}/responses`;
export function createService(store,{clock=()=>new Date(),maxForms=20,maxResponses=1000,maxPublished=5,runtime,templates=[]}={}){
  const now=()=>clock().toISOString();
  return{
    async list(owner,{trashed=false}={}){return store.list(trashed?'trash':'forms',{where:['ownerId',owner.uid],orderBy:'updatedAt',limit:100});},
    async get(owner,id){return own(await store.get('forms',id),owner);},
    async trash(owner,id,revision){
      return store.transaction(async tx=>{
        const active=await tx.get('forms',id),existing=await tx.get('trash',id),workspaceId=hash(owner.uid),workspace=await tx.get('workspaces',workspaceId);
        if(!active)return own(existing,owner);
        const form=own(active,owner);
        if(form.revision!==revision)throw new AppError(409,'EDIT_CONFLICT','This form changed in another tab. Reload it before moving it to Trash.');
        const next={...form,state:'trashed',previousState:form.state,trashedAt:now(),updatedAt:now(),revision:form.revision+1};
        tx.set('trash',id,next);tx.delete('forms',id);
        const counters=workspace??{formCount:1,publishedCount:form.state==='published'?1:0};
        tx.set('workspaces',workspaceId,{...counters,formCount:Math.max(0,counters.formCount-1),publishedCount:Math.max(0,counters.publishedCount-(form.state==='published'?1:0))});
        return next;
      });
    },
    async restore(owner,id){
      return store.transaction(async tx=>{
        const deleted=await tx.get('trash',id),active=await tx.get('forms',id),workspaceId=hash(owner.uid),workspace=await tx.get('workspaces',workspaceId);
        if(!deleted)return own(active,owner);
        const form=own(deleted,owner),counters=workspace??{formCount:0,publishedCount:0};
        if(form.state==='purging')throw new AppError(409,'ERASURE_STARTED','Permanent deletion has started. This form cannot be restored.');
        if(active)throw new AppError(409,'RESTORE_CONFLICT','This form already exists. Reload your library.');
        if(counters.formCount>=maxForms)throw new AppError(409,'FORM_LIMIT',`Move another form to Trash before restoring this one. This installation allows ${maxForms} active forms per owner.`);
        const {trashedAt,previousState,...saved}=form;
        const next={...saved,state:form.publishedVersionId?'closed':'draft',revision:form.revision+1,updatedAt:now()};
        tx.set('forms',id,next);tx.delete('trash',id);tx.set('workspaces',workspaceId,{...counters,formCount:counters.formCount+1});
        return next;
      });
    },
    async erase(owner,id,confirmation){
      if(confirmation!=='DELETE')throw new AppError(422,'CONFIRM_DELETE','Type DELETE to permanently delete this form and its saved responses.');
      return store.transaction(async tx=>{
        const form=own(await tx.get('trash',id),owner),job=await tx.get('erasures',id);
        if(!job){tx.set('trash',id,{...form,state:'purging',updatedAt:now()});tx.set('erasures',id,{id,ownerId:owner.uid,phase:0,createdAt:now(),updatedAt:now()});}
        return{state:'purging',message:'Permanent deletion is queued. The form cannot be restored.'};
      });
    },
    async create(owner,template,imported){
      const id=randomUUID(),createdAt=now(),workspaceId=hash(owner.uid);
      const blueprint=templates.find(t=>t.id===template);
      if(!imported&&!blueprint&&!['blank','enquiry','feedback'].includes(template))throw new AppError(422,'UNKNOWN_TEMPLATE','Choose an available template.');
      const source=normalizeDefinition(imported??blueprint?.definition??initialDefinition(template));
      const definition=imported||blueprint?{...source,questions:source.questions.map(q=>({...q,id:randomUUID()}))}:source;
      return store.transaction(async tx=>{
        const workspace=await tx.get('workspaces',workspaceId)??{formCount:0,publishedCount:0};
        const retained=await store.list('trash',{where:['ownerId',owner.uid],limit:100});
        if(retained.length+workspace.formCount>=100)throw new AppError(409,'STORAGE_LIMIT','Your workspace keeps up to 100 forms including Trash. Permanently delete unused forms from Trash to create more.');
        if(workspace.formCount>=maxForms)throw new AppError(409,'FORM_LIMIT',`This workspace supports up to ${maxForms} forms per owner.`);
        const form={id,ownerId:owner.uid,definition,revision:1,state:'draft',publishedVersionId:null,publishedRevision:null,responseCount:0,connectionIds:[],createdAt,updatedAt:createdAt};
        tx.set('forms',id,form);tx.set('workspaces',workspaceId,{...workspace,formCount:workspace.formCount+1});return form;
      });
    },
    async save(owner,id,input){
      const definition=normalizeDefinition(input.definition);
      return store.transaction(async tx=>{
        const form=own(await tx.get('forms',id),owner);
        if(input.revision!==form.revision)throw new AppError(409,'EDIT_CONFLICT','This form changed in another tab. Reload the saved version before continuing.');
        const next={...form,definition,revision:form.revision+1,updatedAt:now()};tx.set('forms',id,next);return next;
      });
    },
    async publish(owner,id,revision){
      const workspaceId=hash(owner.uid);
      return store.transaction(async tx=>{
        const form=own(await tx.get('forms',id),owner),workspace=await tx.get('workspaces',workspaceId)??{formCount:1,publishedCount:0};
        if(form.revision!==revision)throw new AppError(409,'EDIT_CONFLICT','Save or reload the latest form before publishing.');
        if(form.state==='published'&&form.publishedRevision===form.revision)return form;
        if(form.state!=='published'&&workspace.publishedCount>=maxPublished)throw new AppError(409,'PUBLISH_LIMIT',`This workspace supports ${maxPublished} published forms per owner.`);
        const definition=normalizeDefinition(form.definition,{publish:true}),versionId=randomUUID();
        tx.set('versions',versionId,{id:versionId,formId:id,definition,createdAt:now()});
        const next={...form,state:'published',publishedVersionId:versionId,publishedRevision:form.revision,updatedAt:now()};
        tx.set('forms',id,next);
        if(form.state!=='published')tx.set('workspaces',workspaceId,{...workspace,publishedCount:workspace.publishedCount+1});
        return next;
      });
    },
    async close(owner,id){
      const workspaceId=hash(owner.uid);
      return store.transaction(async tx=>{
        const form=own(await tx.get('forms',id),owner),workspace=await tx.get('workspaces',workspaceId)??{formCount:1,publishedCount:0};
        const next={...form,state:'closed',updatedAt:now()};tx.set('forms',id,next);
        if(form.state==='published')tx.set('workspaces',workspaceId,{...workspace,publishedCount:Math.max(0,workspace.publishedCount-1)});
        return next;
      });
    },
    async publicForm(id){
      const form=await store.get('forms',id);if(!form||form.state==='draft')absent();
      if(form.state!=='published')throw new AppError(410,'FORM_CLOSED','This form is no longer accepting responses.');
      if(form.responseCount>=maxResponses)throw new AppError(410,'FORM_FULL','This form has reached its response limit. Please contact the business directly.');
      const version=await store.get('versions',form.publishedVersionId);if(!version)absent();
      return{id:form.id,versionId:version.id,definition:version.definition};
    },
    async submit(id,input){
      if(typeof input.requestId!=='string'||!/^[a-zA-Z0-9_-]{16,100}$/.test(input.requestId))throw new AppError(422,'INVALID_REQUEST','A valid submission request ID is required.');
      if(input.website)throw new AppError(422,'REJECTED','This response could not be accepted.');
      if(typeof input.versionId!=='string'||!/^[a-zA-Z0-9_-]{16,100}$/.test(input.versionId))throw new AppError(422,'INVALID_VERSION','Reload the form and try again.');
      const requestHash=hash(canonical({versionId:input.versionId,answers:input.answers}));
      const responseId=hash(input.requestId),createdAt=now(),minute=createdAt.slice(0,16),rateId=hash(id);
      return store.transaction(async tx=>{
        // Read the related records before staging writes.
        const form=await tx.get('forms',id),existing=await tx.get(responseBucket(id),responseId),version=await tx.get('versions',input.versionId),rate=await tx.get('rates',rateId);
        if(!form)absent();
        if(existing){if(existing.requestHash!==requestHash)throw new AppError(409,'REQUEST_REUSED','This request ID was already used for different answers.');return{receipt:existing.id,confirmation:existing.definition.confirmation};}
        if(form.state!=='published')throw new AppError(410,'FORM_CLOSED','This form is no longer accepting responses.');
        if(form.responseCount>=maxResponses)throw new AppError(410,'FORM_FULL','This form has reached its response limit.');
        if(!version||version.formId!==id)throw new AppError(409,'INVALID_VERSION','Reload the form and try again.');
        const rateCount=rate?.minute===minute?rate.count:0;
        if(rateCount>=20)throw new AppError(429,'RATE_LIMIT','This form is receiving a lot of responses. Please try again in a minute.');
        const answers=validateAnswers(version.definition,input.answers);
        const response={id:responseId,formId:id,versionId:version.id,definition:version.definition,answers,requestHash,createdAt};
        tx.set(responseBucket(id),responseId,response);tx.set('forms',id,{...form,responseCount:form.responseCount+1});tx.set('rates',rateId,{id:rateId,minute,count:rateCount+1});
        for(const connectionId of form.connectionIds??[]){const revision=runtime?.revision(connectionId);if(!revision)continue;const jobId=hash(`${id}:${responseId}:${connectionId}`);tx.set('deliveries',jobId,{id:jobId,formId:id,responseId,connectionId,connectionRevision:revision,state:'pending',attempts:0,nextAttemptAt:createdAt,createdAt,updatedAt:createdAt,message:'Saved on this installation; waiting for delivery.'});}
        return{receipt:responseId,confirmation:version.definition.confirmation};
      });
    },
    async setConnections(owner,id,connectionIds){
      if(!Array.isArray(connectionIds)||connectionIds.length>10||new Set(connectionIds).size!==connectionIds.length||connectionIds.some(key=>typeof key!=='string'||!runtime?.connections.some(c=>c.id===key)))throw new AppError(422,'INVALID_CONNECTION','Select a configured connection.');
      return store.transaction(async tx=>{const form=own(await tx.get('forms',id),owner);const next={...form,connectionIds,updatedAt:now()};tx.set('forms',id,next);return next;});
    },
    async deliveries(owner,id){own(await store.get('forms',id),owner);return(await store.list('deliveries',{where:['formId',id],limit:200,orderBy:'createdAt'})).map(({id,connectionId,responseId,state,attempts,message,createdAt,updatedAt})=>({id,connectionId,responseId,state,attempts,message,createdAt,updatedAt}));},
    async responses(owner,id){own(await store.get('forms',id),owner);return store.list(responseBucket(id),{limit:maxResponses});},
    async exportCSV(owner,id){const rows=await this.responses(owner,id);return toCSV(rows);}
  };
}
