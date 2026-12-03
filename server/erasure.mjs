import {createHash} from 'node:crypto';
// Each batch is small enough for provider transaction/execution limits. A job
// remains durable until all child data and the Trash record have been removed.
export function erasureWorker({store,clock=()=>new Date(),batchSize=8}={}){
  async function step(id){
    const job=await store.get('erasures',id);if(!job)return false;
    const phases=[{bucket:`forms/${id}/responses`},{bucket:'versions',where:['formId',id]},{bucket:'deliveries',where:['formId',id]}];
    const phase=phases[job.phase];
    const rows=phase?await store.list(phase.bucket,{...(phase.where?{where:phase.where}:{}),limit:batchSize}):[];
    return store.transaction(async tx=>{
      const current=await tx.get('erasures',id),form=await tx.get('trash',id);
      if(!current||current.phase!==job.phase)return false;
      if(!form||form.state!=='purging'||form.ownerId!==current.ownerId)throw Error('Erasure state mismatch.');
      if(phase){
        // A different worker can have removed this same page. Deletes and the
        // checkpoint commit together; no answer can be added to a trashed form.
        for(const row of rows)tx.delete(phase.bucket,row.id);
        tx.set('erasures',id,{...current,phase:rows.length?job.phase:job.phase+1,updatedAt:clock().toISOString()});
      }else{
        tx.delete('rates',createHash('sha256').update(id).digest('hex'));
        tx.delete('trash',id);tx.delete('erasures',id);
      }
      return true;
    });
  }
  return{step,async tick({maxSteps=8}={}){
    const jobs=await store.list('erasures',{orderBy:'updatedAt',direction:'asc',limit:5});let steps=0;
    for(const job of jobs)while(steps<maxSteps){const advanced=await step(job.id);steps++;if(!advanced)break;}
    return{steps};
  }};
}
