import {resolve} from 'node:path';
import {configFromEnv,createApp} from './app.mjs';
import {createSQLiteStore,createFirestoreStore} from './store.mjs';
import {loadConnections,makeConnectorRuntime} from './connectors.mjs';
const config=configFromEnv(process.env,{local:process.argv.includes('--local')});
const store=config.storeMode==='sqlite'?await createSQLiteStore(resolve(config.dataPath)):await createFirestoreStore({projectId:config.projectId});
let verifyToken;
if(config.authMode==='firebase'){const {getAuth}=await import('firebase-admin/auth');verifyToken=token=>getAuth().verifyIdToken(token,true);}
const connections=config.authMode==='firebase'?[]:await loadConnections(config.connectionsFile);
const app=createApp({store,config,verifyToken,connectorRuntime:makeConnectorRuntime({connections})});
const server=app.listen(config.port,config.host,()=>console.log(`Forms ${config.authMode}: ${config.publicBaseUrl??`http://${config.host}:${config.port}`}`));
const timer=setInterval(()=>app.locals.deliveryWorker.tick().catch(()=>console.error('delivery_worker_failed')),5000);timer.unref();
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{clearInterval(timer);server.close(async()=>{await store.close();process.exit(0);});});
