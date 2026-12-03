import express from 'express';
import {erasureWorker} from './erasure.mjs';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createService} from './service.mjs';
import {AppError} from '../shared/schema.mjs';
import {selfhostAuth} from './selfhost-auth.mjs';
import {makeConnectorRuntime} from './connectors.mjs';
import {deliveryWorker} from './deliveries.mjs';
import {projectFile,publicExport} from './exports.mjs';
import {CONNECTOR_GUIDES} from '../shared/connectors.mjs';
const catalogue=JSON.parse(readFileSync(new URL('../catalog/starter-catalog.json',import.meta.url),'utf8'));

export function configFromEnv(env=process.env,{local=false}={}){
  const authMode=local?'local':env.AUTH_MODE??'appwrite',storeMode=local?'sqlite':env.STORE_MODE??'appwrite';
  if(!['local','selfhost','appwrite'].includes(authMode)||!['sqlite','appwrite'].includes(storeMode))throw Error('Unsupported authentication or storage mode.');
  if(authMode==='local'&&(env.NODE_ENV==='production'||env.K_SERVICE||env.FUNCTION_TARGET||env.APPWRITE_FUNCTION_ID))throw Error('Local owner mode cannot run in a production/cloud environment.');
  let appwriteConfig=null;
  if(authMode==='appwrite'){
    if(storeMode!=='appwrite')throw Error('Appwrite access requires Appwrite persistence.');
    const endpoint=env.APPWRITE_ENDPOINT??env.APPWRITE_FUNCTION_API_ENDPOINT,projectId=env.APPWRITE_PROJECT_ID??env.APPWRITE_FUNCTION_PROJECT_ID;
    if(!endpoint||!projectId)throw Error('Configure the Appwrite endpoint and project.');
    const url=new URL(endpoint);
    if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.pathname!=='/v1')throw Error('Appwrite endpoint must be an HTTPS /v1 URL.');
    appwriteConfig={endpoint:url.href,projectId};
  }
  const allowedEmails=(env.ALLOWED_OWNER_EMAILS??'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
  const registrationMode=env.REGISTRATION_MODE??'invite';
  if(!['invite','public'].includes(registrationMode))throw Error('REGISTRATION_MODE must be invite or public.');
  if(authMode==='appwrite'&&registrationMode==='invite'&&!allowedEmails.length)throw Error('Configure ALLOWED_OWNER_EMAILS before starting the cloud beta.');
  const port=Number(env.PORT??3050);let publicBaseUrl=env.PUBLIC_BASE_URL?.replace(/\/$/,'')??(authMode==='local'?`http://127.0.0.1:${port}`:undefined),secureCookies=false;
  if(publicBaseUrl){const url=new URL(publicBaseUrl);if(url.pathname!=='/'||url.search||url.hash||url.username||url.password||!['http:','https:'].includes(url.protocol))throw Error('PUBLIC_BASE_URL must be a plain HTTP/HTTPS origin.');publicBaseUrl=url.origin;secureCookies=url.protocol==='https:';}
  if(authMode==='appwrite'&&(!publicBaseUrl||!secureCookies))throw Error('Appwrite requires an HTTPS PUBLIC_BASE_URL.');
  if(authMode==='selfhost'){
    if(storeMode!=='sqlite')throw Error('Self-hosted owner mode currently requires SQLite.');
    if(typeof env.ADMIN_PASSWORD!=='string'||env.ADMIN_PASSWORD.length<16||env.ADMIN_PASSWORD.length>256||!env.SESSION_SECRET||env.SESSION_SECRET.length<32)throw Error('Set ADMIN_PASSWORD (16–256 characters) and SESSION_SECRET (32+ characters).');
    if(!publicBaseUrl)throw Error('Set PUBLIC_BASE_URL for self-hosted mode.');
    if(!secureCookies&&!['localhost','127.0.0.1'].includes(new URL(publicBaseUrl).hostname))throw Error('A public self-hosted installation requires an HTTPS PUBLIC_BASE_URL.');
  }
  const publicOrigins=(env.PUBLIC_FORM_ORIGINS??'').split(',').map(x=>x.trim()).filter(Boolean).map(x=>{const u=new URL(x);if(!['http:','https:'].includes(u.protocol)||u.origin!==x||u.username||u.password)throw Error('PUBLIC_FORM_ORIGINS must contain exact HTTP/HTTPS origins.');return u.origin;});
  const limit=(name,fallback)=>{const value=Number(env[name]??fallback);if(!Number.isSafeInteger(value)||value<1||value>1000000)throw Error(`Invalid ${name}.`);return value;};
  const limits=authMode==='selfhost'?{forms:limit('MAX_FORMS',1000),published:limit('MAX_PUBLISHED_FORMS',1000),responsesPerForm:limit('MAX_RESPONSES_PER_FORM',10000)}:{forms:20,published:5,responsesPerForm:1000};
  return{authMode,storeMode,registrationMode,allowedEmails,appwriteConfig,publicBaseUrl,publicOrigins,secureCookies,adminPassword:env.ADMIN_PASSWORD,sessionSecret:env.SESSION_SECRET,connectionsFile:env.CONNECTIONS_FILE,limits,port,host:authMode==='local'?'127.0.0.1':env.HOST??'0.0.0.0',dataPath:env.DATA_PATH??'.data/forms.sqlite'};
}
export function createApp({store,config,verifyToken,authResolver,sessions,dist=resolve('dist'),clock,connectorRuntime}){
  const runtime=connectorRuntime??makeConnectorRuntime(),worker=deliveryWorker({store,runtime,clock});
  const limits=config.limits??{forms:20,published:5,responsesPerForm:1000};
  const app=express(),service=createService(store,{clock,runtime,templates:catalogue.templates,maxForms:limits.forms,maxPublished:limits.published,maxResponses:limits.responsesPerForm});app.disable('x-powered-by');
  const passwordAuth=config.authMode==='selfhost'?selfhostAuth(config):null;
  app.locals.deliveryWorker=worker;app.locals.erasureWorker=erasureWorker({store,clock});
  app.use((req,res,next)=>{
    res.set({'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=()','Cache-Control':'no-store'});
    if(req.path.startsWith('/api/'))res.set('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'");
    else{
      const publicPage=req.path.startsWith('/f/');
      res.set('Content-Security-Policy',`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors ${publicPage?'*':"'none'"}`);
      if(!publicPage)res.set('X-Frame-Options','DENY');
      res.set('Cross-Origin-Opener-Policy','same-origin-allow-popups');
    }
    next();
  });
  app.use('/api/public/forms',(req,res,next)=>{
    const origin=req.headers.origin;
    if(origin&&(config.publicOrigins??[]).includes(origin)){
      res.set({'Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600'});
      if(req.method==='OPTIONS')return res.status(204).end();
    }else if(origin&&origin!==config.publicBaseUrl&&config.authMode!=='local')return res.status(403).json({error:{code:'ORIGIN_REJECTED',message:'This website is not enabled for this form server.'}});
    next();
  });
  // Loopback mode still rejects cross-site browser requests and DNS rebinding.
  app.use((req,res,next)=>{
    if(config.authMode==='local'){
      const host=(req.headers.host??'').split(':')[0];
      if(!['127.0.0.1','localhost'].includes(host))return res.status(403).json({error:{code:'LOCAL_ONLY',message:'Local mode is available only on this computer.'}});
      if(req.headers.origin){try{const origin=new URL(req.headers.origin);if(!['http://127.0.0.1','http://localhost'].some(prefix=>origin.origin===`${prefix}:${req.socket.localPort}`))return res.status(403).json({error:{code:'ORIGIN_REJECTED',message:'This request is not allowed.'}});}catch{return res.status(403).end();}}
      if(req.headers['sec-fetch-site']==='cross-site'&&req.path.startsWith('/api/forms'))return res.status(403).end();
    }
    next();
  });
  const buckets=new Map();
  app.use('/api',(req,res,next)=>{
    const now=Date.now(),key=req.socket.remoteAddress??'unknown',entry=buckets.get(key);
    if(buckets.size>5000)for(const[k,v]of buckets)if(v.end<now)buckets.delete(k);
    if(!entry||entry.end<now)buckets.set(key,{count:1,end:now+60000});
    else if(++entry.count>300){res.set('Retry-After','60');return res.status(429).json({error:{code:'RATE_LIMIT',message:'Too many requests. Please try again in a minute.'}});}
    next();
  });
  app.use(express.json({limit:'64kb',strict:true}));
  // Cookies establish identity; every private write also needs our exact origin.
  app.use('/api/forms',(req,res,next)=>{
    if((sessions||passwordAuth)&&!['GET','HEAD','OPTIONS'].includes(req.method)&&req.headers.origin!==config.publicBaseUrl)return res.status(403).json({error:{code:'ORIGIN_REJECTED',message:'Open your workspace to make changes.'}});
    next();
  });
  const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res)).catch(next);
  const authenticate=async(req,res,next)=>{try{
    let identity;
    if(authResolver)identity=await authResolver(req);
    else if(sessions)identity=await sessions.identity(req);
    else if(config.authMode==='local')identity={uid:'local-owner',email:'local@papercutandlemon.invalid',name:'Your workspace',email_verified:true};
    else if(passwordAuth)identity=passwordAuth.identity(req);
    else{const bearer=req.headers.authorization??'';if(!bearer.startsWith('Bearer '))throw new AppError(401,'SIGN_IN_REQUIRED','Sign in to open your workspace.');try{identity=await verifyToken(bearer.slice(7));}catch{throw new AppError(401,'SESSION_EXPIRED','Your session expired. Sign in again.');}if(!identity.email_verified||!config.allowedEmails.includes((identity.email??'').toLowerCase()))throw new AppError(403,'INVITE_REQUIRED','This beta is available to invited business owners.');}
    if(!identity?.uid)throw new AppError(401,'SIGN_IN_REQUIRED','Sign in to continue.');req.owner=identity;next();
  }catch(e){next(e);}};
  const validId=(req,res,next)=>{if(req.params.id&&!/^[a-zA-Z0-9_-]{16,100}$/.test(req.params.id))return res.status(404).json({error:{code:'NOT_FOUND',message:'This form is not available.'}});next();};
  app.get('/healthz',(req,res)=>res.json({ok:true}));
  app.get('/readyz',wrap(async(req,res)=>{await store.list('system',{limit:1});res.json({ok:true});}));
  app.get('/api/config',(req,res)=>res.json({mode:config.authMode,registration:config.registrationMode??'invite',capabilities:{connectors:runtime.connections.length>0,portableExport:true},limits,publicBaseUrl:config.publicBaseUrl??null}));
  if(passwordAuth){app.post('/api/session',(req,res,next)=>{try{passwordAuth.login(req,res);}catch(e){next(e);}});app.delete('/api/session',(req,res,next)=>{try{passwordAuth.logout(req,res);}catch(e){next(e);}});}
  if(sessions){
    app.post('/api/session/code',wrap((req,res)=>sessions.start(req,res)));
    app.post('/api/session/verify',wrap((req,res)=>sessions.finish(req,res)));
    app.delete('/api/session',wrap((req,res)=>sessions.logout(req,res)));
  }
  app.get('/api/me',authenticate,(req,res)=>res.json({uid:req.owner.uid,email:req.owner.email,name:req.owner.name??'Your workspace'}));
  app.get('/api/catalog',authenticate,(req,res)=>res.json(catalogue));
  app.get('/api/connections',authenticate,(req,res)=>res.json({connections:runtime.connections,guides:CONNECTOR_GUIDES}));
  app.get('/api/forms',authenticate,wrap(async(req,res)=>res.json({forms:await service.list(req.owner,{trashed:req.query.view==='trash'})})));
  app.post('/api/forms',authenticate,wrap(async(req,res)=>{
    const project=req.body?.project;if(project&&(project.format!=='papercutandlemon.form'||project.schemaVersion!==1||!project.definition||typeof project.definition!=='object'))throw new AppError(422,'INVALID_PROJECT','Choose a supported PapercutandLemon form project.');
    res.status(201).json(await service.create(req.owner,req.body?.template??'blank',project?.definition));
  }));
  app.get('/api/forms/:id',authenticate,validId,wrap(async(req,res)=>res.json(await service.get(req.owner,req.params.id))));
  app.post('/api/forms/:id/trash',authenticate,validId,wrap(async(req,res)=>res.json(await service.trash(req.owner,req.params.id,req.body?.revision))));
  app.post('/api/forms/:id/erase',authenticate,validId,wrap(async(req,res)=>res.status(202).json(await service.erase(req.owner,req.params.id,req.body?.confirmation))));
  app.post('/api/forms/:id/restore',authenticate,validId,wrap(async(req,res)=>res.json(await service.restore(req.owner,req.params.id))));
  app.put('/api/forms/:id',authenticate,validId,wrap(async(req,res)=>res.json(await service.save(req.owner,req.params.id,req.body??{}))));
  app.post('/api/forms/:id/publish',authenticate,validId,wrap(async(req,res)=>res.json(await service.publish(req.owner,req.params.id,req.body?.revision))));
  app.post('/api/forms/:id/close',authenticate,validId,wrap(async(req,res)=>res.json(await service.close(req.owner,req.params.id))));
  app.put('/api/forms/:id/connections',authenticate,validId,wrap(async(req,res)=>res.json(await service.setConnections(req.owner,req.params.id,req.body?.connectionIds))));
  app.get('/api/forms/:id/deliveries',authenticate,validId,wrap(async(req,res)=>res.json({deliveries:await service.deliveries(req.owner,req.params.id)})));
  app.post('/api/forms/:id/deliveries/:jobId/retry',authenticate,validId,wrap(async(req,res)=>{const result=await worker.retry(req.owner,req.params.id,req.params.jobId,req.body??{});res.json(result);}));
  app.post('/api/forms/:id/connections/:connectionId/test',authenticate,validId,wrap(async(req,res)=>{
    const form=await service.get(req.owner,req.params.id),connection=runtime.connections.find(c=>c.id===req.params.connectionId);
    if(!connection)throw new AppError(404,'NOT_FOUND','Connection not configured.');
    const answers=Object.fromEntries(form.definition.questions.map(q=>[q.id,q.type==='email'?'demo@example.com':q.type==='number'?'1':q.type==='date'?'2026-12-02':q.type==='multiple'?[q.options[0]].filter(Boolean):q.type==='single'?q.options[0]??'':'Example answer']));
    try{await runtime.deliver(connection.id,{id:'test-'+randomUUID(),formId:form.id,definition:{...form.definition,title:'TEST · '+form.definition.title},answers,createdAt:new Date().toISOString()});res.json({ok:true,message:'The destination accepted a test request. Check the destination to confirm its result.'});}catch{throw new AppError(502,'TEST_FAILED','Test was not confirmed. Check the destination and server settings before trying again.');}
  }));
  app.get('/api/forms/:id/project.json',authenticate,validId,wrap(async(req,res)=>{res.set('Content-Disposition',`attachment; filename="form-${req.params.id}.json"`);res.json(projectFile(await service.get(req.owner,req.params.id)));}));
  app.get('/api/forms/:id/website.zip',authenticate,validId,wrap(async(req,res)=>{const form=await service.get(req.owner,req.params.id),version=form.publishedVersionId?await store.get('versions',form.publishedVersionId):null;res.set({'Content-Type':'application/zip','Content-Disposition':`attachment; filename="form-${req.params.id}-website.zip"`});res.send(await publicExport(form,version,{baseUrl:config.publicBaseUrl,dist}));}));
  app.get('/api/forms/:id/responses',authenticate,validId,wrap(async(req,res)=>res.json({responses:await service.responses(req.owner,req.params.id)})));
  app.get('/api/forms/:id/export.csv',authenticate,validId,wrap(async(req,res)=>{res.set({'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="form-${req.params.id}-responses.csv"`});res.send(await service.exportCSV(req.owner,req.params.id));}));
  app.get('/api/public/forms/:id',validId,wrap(async(req,res)=>res.json(await service.publicForm(req.params.id))));
  app.post('/api/public/forms/:id/responses',validId,wrap(async(req,res)=>res.status(201).json(await service.submit(req.params.id,req.body??{}))));
  app.use('/api',(req,res)=>res.status(404).json({error:{code:'NOT_FOUND',message:'This endpoint is not available.'}}));
  app.get('/privacy',(req,res)=>res.sendFile(resolve(dist,'privacy.html')));
  app.get('/usage',(req,res)=>res.sendFile(resolve(dist,'usage.html')));
  app.use('/docs',express.static(resolve(import.meta.dirname,'../docs'),{dotfiles:'deny'}));
  app.use(express.static(dist,{index:false,etag:true,maxAge:0,setHeaders(res,path){if(/\.(?:js|css|woff2|svg)$/.test(path))res.set('Cache-Control','public, max-age=300');}}));
  app.get(/^\/f\/[a-zA-Z0-9_-]+\/?$/,(req,res)=>res.sendFile(resolve(dist,'public.html')));
  app.get(/^\/(?:app(?:\/.*)?)?$/,(req,res)=>res.sendFile(resolve(dist,'index.html')));
  app.use((err,req,res,next)=>{
    const status=err.status??500;
    const code=err.type==='entity.too.large'?'PAYLOAD_TOO_LARGE':err.code??(status===400?'INVALID_JSON':'SERVER_ERROR');
    const message=err.type==='entity.too.large'?'This response is too large. Keep your answers shorter.':status>=500?'The request could not be completed. Please try again.':err.message;
    if(status>=500)console.error('request_failed',{code:err.code??'SERVER_ERROR',method:req.method});
    res.status(status).json({error:{code,message,...(err.details?{details:err.details}:{})}});
  });
  return app;
}
