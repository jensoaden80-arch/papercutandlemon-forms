import serverless from 'serverless-http';
import {resolve} from 'node:path';
import {configFromEnv,createApp} from './app.mjs';
import {createAppwriteStore} from './appwrite-store.mjs';
import {appwriteSessions} from './appwrite-auth.mjs';

export function functionHandler({env=process.env,makeStore=createAppwriteStore,makeSessions=appwriteSessions}={}){
  const config=configFromEnv({...env,AUTH_MODE:'appwrite',STORE_MODE:'appwrite',NODE_ENV:'production'});
  return async({req})=>{
    // Appwrite injects a fresh scoped key into each execution. Never cache it,
    // trust a browser user-ID header, or serialize it into response/config data.
    const key=req.headers['x-appwrite-key'];
    if(!key)return new Response('Service unavailable.',{status:503});
    const store=makeStore({...config.appwriteConfig,key,databaseId:env.APPWRITE_DATABASE_ID??'forms'});
    const app=createApp({store,config,sessions:makeSessions(config,{key,store}),dist:resolve(import.meta.dirname,'../dist')});
    const handle=serverless(app,{binary:true});
    const headers={...req.headers};
    for(const name of Object.keys(headers))if(name.startsWith('x-appwrite-'))delete headers[name];
    // Do not trust arbitrary forwarded IP headers for the application's limiter.
    const result=await handle({httpMethod:req.method,path:req.path??'/',headers,body:req.bodyText??'',queryStringParameters:req.query??{},requestContext:{identity:{sourceIp:'appwrite-gateway'}}});
    const body=Buffer.from(result.body,result.isBase64Encoded?'base64':'utf8');
    const responseHeaders=new Headers(result.headers);
    for(const [name,values]of Object.entries(result.multiValueHeaders??{}))if(name.toLowerCase()==='set-cookie'){responseHeaders.delete(name);for(const value of values)responseHeaders.append(name,value);}
    return new Response([204,304].includes(result.statusCode)?null:body,{status:result.statusCode,headers:responseHeaders});
  };
}
let handler;
export default context=>{handler??=functionHandler();return handler(context);};
