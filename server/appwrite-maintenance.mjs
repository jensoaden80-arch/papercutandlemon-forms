import {createAppwriteStore} from './appwrite-store.mjs';
import {erasureWorker} from './erasure.mjs';
// Private, scheduled function: no public execute permissions, no auth scopes.
export default async({req})=>{
  const key=req.headers['x-appwrite-key'];if(!key)throw Error('Execution key required.');
  const store=createAppwriteStore({endpoint:process.env.APPWRITE_FUNCTION_API_ENDPOINT,projectId:process.env.APPWRITE_FUNCTION_PROJECT_ID,databaseId:process.env.APPWRITE_DATABASE_ID??'forms',key});
  const result=await erasureWorker({store}).tick({maxSteps:8});
  return new Response(JSON.stringify({ok:true,...result}),{headers:{'content-type':'application/json'}});
};
