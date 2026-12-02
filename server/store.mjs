import {mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';

const copy=x=>x===undefined?undefined:structuredClone(x);
export async function createSQLiteStore(filename){
  await mkdir(dirname(filename),{recursive:true});
  const {DatabaseSync}=await import('node:sqlite');
  const db=new DatabaseSync(filename);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; CREATE TABLE IF NOT EXISTS documents (bucket TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (bucket,id));');
  const get=db.prepare('SELECT body FROM documents WHERE bucket=? AND id=?');
  const set=db.prepare('INSERT INTO documents(bucket,id,body) VALUES(?,?,?) ON CONFLICT(bucket,id) DO UPDATE SET body=excluded.body');
  const del=db.prepare('DELETE FROM documents WHERE bucket=? AND id=?');
  const api={
    async get(bucket,id){const r=get.get(bucket,id);return r?JSON.parse(r.body):undefined;},
    set(bucket,id,value){set.run(bucket,id,JSON.stringify(value));},
    delete(bucket,id){del.run(bucket,id);},
    async list(bucket,{where,orderBy='createdAt',direction='desc',limit=1000}={}){
      let rows=db.prepare('SELECT body FROM documents WHERE bucket=?').all(bucket).map(r=>JSON.parse(r.body));
      if(where)rows=rows.filter(r=>r[where[0]]===where[1]);
      return rows.sort((a,b)=>String(a[orderBy]).localeCompare(String(b[orderBy]))*(direction==='desc'?-1:1)).slice(0,limit);
    }
  };
  let chain=Promise.resolve();
  return{...api,
    transaction(fn){const job=chain.then(async()=>{db.exec('BEGIN IMMEDIATE');try{const result=await fn(api);db.exec('COMMIT');return copy(result);}catch(error){db.exec('ROLLBACK');throw error;}});chain=job.catch(()=>{});return job;},
    async close(){await chain;db.close();}
  };
}
export async function createFirestoreStore({projectId}={}){
  const {getApps,initializeApp,applicationDefault}=await import('firebase-admin/app');
  const {getFirestore}=await import('firebase-admin/firestore');
  if(!getApps().length)initializeApp({credential:applicationDefault(),...(projectId?{projectId}:{})});
  const db=getFirestore();
  const ref=(bucket,id)=>db.collection(bucket).doc(id);
  return{
    async get(bucket,id){const snap=await ref(bucket,id).get();return snap.exists?snap.data():undefined;},
    async list(bucket,{where,orderBy='createdAt',direction='desc',limit=1000}={}){
      let query=db.collection(bucket);if(where)query=query.where(where[0],'==',where[1]);
      // Owner-form lists are capped before in-memory sorting; response subcollections use one field index.
      if(!where)query=query.orderBy(orderBy,direction);
      const snap=await query.limit(limit).get();return snap.docs.map(d=>d.data()).sort((a,b)=>String(a[orderBy]).localeCompare(String(b[orderBy]))*(direction==='desc'?-1:1));
    },
    transaction(fn){return db.runTransaction(async t=>fn({async get(bucket,id){const s=await t.get(ref(bucket,id));return s.exists?s.data():undefined;},set(bucket,id,value){t.set(ref(bucket,id),value);},delete(bucket,id){t.delete(ref(bucket,id));}}));},
    async close(){await db.terminate();}
  };
}
