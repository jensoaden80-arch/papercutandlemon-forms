import {createHash,randomInt} from 'node:crypto';
import {Client,TablesDB,Query} from 'node-appwrite';
import {AppError} from '../shared/schema.mjs';

// Appwrite IDs are limited to 36 characters. Keep the original logical key in
// the record and check it on reads so a hash collision can never alias data.
export const rowIdFor=(bucket,id)=>createHash('sha256').update(JSON.stringify([bucket,id])).digest('hex').slice(0,36);
const notFound=e=>e?.code===404;
const conflict=e=>e?.code===409;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export function appwriteClient({endpoint,projectId,key,jwt}){
  const client=new Client().setEndpoint(endpoint).setProject(projectId);
  if(key)client.setKey(key);
  if(jwt)client.setJWT(jwt);
  return client;
}

export function createAppwriteStore({endpoint,projectId,key,databaseId='forms',tableId='records',guardTableId='guards',tables,attempts=5}={}){
  const db=tables??new TablesDB(appwriteClient({endpoint,projectId,key}));
  const address=(bucket,id)=>({databaseId,tableId,rowId:rowIdFor(bucket,id)});
  const decode=(row,bucket,id)=>{
    if(row.bucket!==bucket||(id!==undefined&&row.recordKey!==id))throw Error('Stored record identity mismatch.');
    return JSON.parse(row.body);
  };
  const encode=(bucket,id,value)=>({bucket,recordKey:id,ownerId:value.ownerId??'',formId:value.formId??'',createdAt:value.createdAt??'',updatedAt:value.updatedAt??value.createdAt??'',body:JSON.stringify(value)});
  const get=async(bucket,id,transactionId)=>{
    try{return decode(await db.getRow({...address(bucket,id),...(transactionId?{transactionId}:{})}),bucket,id);}
    catch(error){if(notFound(error))return undefined;throw error;}
  };
  return{
    get,
    async list(bucket,{where,orderBy='createdAt',direction='desc',limit=1000}={}){
      if(!['createdAt','updatedAt'].includes(orderBy)||!['asc','desc'].includes(direction)||!Number.isSafeInteger(limit)||limit<1||limit>10000)throw Error('Unsupported record query.');
      if(where&&!['ownerId','formId'].includes(where[0]))throw Error('Unsupported record filter.');
      const results=[];let cursor;
      while(results.length<limit){
        const size=Math.min(100,limit-results.length);
        const queries=[Query.equal('bucket',[bucket]),...(where?[Query.equal(where[0],[where[1]])]:[]),direction==='desc'?Query.orderDesc(orderBy):Query.orderAsc(orderBy),Query.limit(size),...(cursor?[Query.cursorAfter(cursor)]:[])];
        const page=await db.listRows({databaseId,tableId,queries,total:false});
        for(const row of page.rows)results.push(decode(row,bucket));
        if(page.rows.length<size)break;cursor=page.rows.at(-1).$id;
      }
      return results;
    },
    async transaction(fn){
      for(let attempt=0;attempt<attempts;attempt++){
        const transaction=await db.createTransaction({ttl:60}),transactionId=transaction.$id;
        const guarded=new Set(),reads=new Map(),writes=new Map();
        // TablesDB detects conflicts from the time a WRITE is staged, not the
        // time an ordinary getRow is read. Stage a guard replacement BEFORE each
        // business read. Every writer replaces the same guard in its commit.
        // This protects read-modify-write counters and absent-record reads
        // across independent function containers; a process mutex would not.
        const guard=async(bucket,id)=>{
          const rowId=rowIdFor(bucket,id);if(guarded.has(rowId))return;
          const params={databaseId,tableId:guardTableId,rowId};
          try{await db.getRow(params);}catch(error){if(!notFound(error))throw error;try{await db.createRow({...params,data:{revision:0},permissions:[]});}catch(error){if(!conflict(error))throw error;}}
          // An atomic increment is commutative in TablesDB and does NOT make
          // a read-modify-write transaction conflict. Use a replacement write.
          await db.updateRow({...params,data:{revision:randomInt(1,2147483647)},transactionId});guarded.add(rowId);
        };
        try{
          const result=await fn({
            async get(bucket,id){const k=rowIdFor(bucket,id);if(writes.has(k))return structuredClone(writes.get(k).value);if(!reads.has(k)){await guard(bucket,id);reads.set(k,await get(bucket,id,transactionId));}return structuredClone(reads.get(k));},
            set(bucket,id,value){writes.set(rowIdFor(bucket,id),{bucket,id,value:structuredClone(value)});},
            delete(bucket,id){writes.set(rowIdFor(bucket,id),{bucket,id,value:undefined});}
          });
          for(const {bucket,id,value}of writes.values()){
            await guard(bucket,id);
            if(value===undefined){if(await get(bucket,id,transactionId)!==undefined)await db.deleteRow({...address(bucket,id),transactionId});}
            else await db.upsertRow({...address(bucket,id),data:encode(bucket,id,value),permissions:[],transactionId});
          }
          await db.updateTransaction({transactionId,commit:true});return structuredClone(result);
        }catch(error){
          try{await db.updateTransaction({transactionId,rollback:true});}catch{}
          if(conflict(error)&&attempt+1<attempts){await pause(10*2**attempt+Math.random()*20);continue;}
          if(conflict(error))throw new AppError(503,'STORE_BUSY','This form is busy. Please try again shortly.');
          throw error;
        }
      }
    },
    async close(){}
  };
}
