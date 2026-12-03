import {randomUUID} from 'node:crypto';
import {AppError} from '../shared/schema.mjs';
export function deliveryWorker({store,runtime,clock=()=>new Date()}){
  let running=false;
  const now=()=>clock().toISOString();
  async function tick(){
    if(running)return;running=true;
    try{
      // A single SQLite installation has one worker. The managed store also uses transactional claims.
      const jobs=[...await store.list('deliveries',{where:['state','pending'],orderBy:'createdAt',direction:'asc',limit:1000}),...await store.list('deliveries',{where:['state','sending'],orderBy:'createdAt',direction:'asc',limit:1000})];
      for(const job of jobs){
        if(job.state==='sending'&&job.leaseUntil<now()){
          await store.transaction(async tx=>{const current=await tx.get('deliveries',job.id);if(current?.state==='sending'&&current.leaseUntil<now())tx.set('deliveries',job.id,{...current,state:'unknown',message:'The worker stopped during delivery. Check the destination before retrying.',updatedAt:now()});});continue;
        }
        if(job.state!=='pending'||job.nextAttemptAt>now())continue;
        const claim=randomUUID();
        const claimed=await store.transaction(async tx=>{const current=await tx.get('deliveries',job.id),form=await tx.get('forms',job.formId);if(!current||current.state!=='pending'||current.nextAttemptAt>now())return null;if(!form){tx.set('deliveries',job.id,{...current,state:'needs_attention',message:'The form is in Trash or unavailable. Restore it and review this delivery before retrying.',updatedAt:now()});return null;}const next={...current,state:'sending',claim,attempts:current.attempts+1,leaseUntil:new Date(clock().getTime()+120000).toISOString(),updatedAt:now()};tx.set('deliveries',job.id,next);return next;});
        if(!claimed)continue;
        let state='delivered',message='Destination accepted the request.',nextAttemptAt=now();
        try{
          if(runtime.revision(claimed.connectionId)!==claimed.connectionRevision)throw Object.assign(Error('Connection settings changed. Check the destination before retrying.'),{deliveryState:'needs_attention'});
          const response=await store.get(`forms/${claimed.formId}/responses`,claimed.responseId);
          if(!response||response.deleted)throw Object.assign(Error('The source response has been deleted.'),{deliveryState:'needs_attention'});
          await runtime.deliver(claimed.connectionId,response);
        }catch(error){
          state=error.deliveryState??'unknown';
          if(state==='retryable'&&claimed.attempts<5){state='pending';nextAttemptAt=new Date(clock().getTime()+Math.min(900,60*2**(claimed.attempts-1))*1000).toISOString();message='Rate limited by destination. A later attempt is scheduled.';}
          else if(state==='retryable'){state='needs_attention';message='The destination remained rate limited after five attempts.';}
          else message=state==='needs_attention'?'Check destination settings, permissions and field mapping before retrying.':'Delivery outcome is unknown. Check the destination before retrying to avoid duplicates.';
        }
        await store.transaction(async tx=>{const current=await tx.get('deliveries',job.id);if(current?.claim===claim&&current.state==='sending')tx.set('deliveries',job.id,{...current,state,message,nextAttemptAt,updatedAt:now()});});
      }
    }finally{running=false;}
  }
  return{tick,
    async retry(owner,formId,jobId,{acknowledgeDuplicates=false}={}){
      return store.transaction(async tx=>{
        const form=await tx.get('forms',formId),job=await tx.get('deliveries',jobId);
        if(!form||form.ownerId!==owner.uid||!job||job.formId!==formId)throw new AppError(404,'NOT_FOUND','Delivery not found.');
        if(!['unknown','needs_attention'].includes(job.state))throw new AppError(409,'RETRY_UNAVAILABLE','This delivery cannot be retried now.');
        if(job.state==='unknown'&&!acknowledgeDuplicates)throw new AppError(409,'DUPLICATE_RISK','Check the destination and acknowledge the duplicate risk first.');
        const revision=runtime.revision(job.connectionId);if(!revision)throw new AppError(409,'CONNECTION_MISSING','Restore the configured connection before retrying.');
        const next={...job,connectionRevision:revision,state:'pending',attempts:0,nextAttemptAt:now(),updatedAt:now(),message:'Manual retry requested.'};tx.set('deliveries',jobId,next);return{id:next.id,state:next.state};
      });
    }
  };
}
