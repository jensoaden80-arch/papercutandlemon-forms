import {readFile} from 'node:fs/promises';
import {createHmac,createHash} from 'node:crypto';
import {sendHTTPS,checkedURL} from './safe-http.mjs';
const types=new Set(['sheets','notion','airtable','smtp','slack','discord','webhook']);
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
const value=(event,id)=>id==='$submissionId'?event.id:id==='$receivedAt'?event.createdAt:id==='$formTitle'?event.definition.title:event.answers[id]??'';
const text=v=>Array.isArray(v)?v.join('; '):String(v??'');
function secret(env,key){if(typeof key!=='string'||!/^[A-Z][A-Z0-9_]{2,99}$/.test(key)||!env[key])throw Error('A required connector environment variable is missing.');return env[key];}
export async function loadConnections(file,env=process.env){
  if(!file)return[];
  const data=JSON.parse(await readFile(file,'utf8'));
  if(!Array.isArray(data.connections)||data.connections.length>30)throw Error('Configure up to 30 connections.');
  const ids=new Set();
  return data.connections.filter(c=>c.enabled!==false).map(c=>{
    if(!plain(c)||!types.has(c.type)||!/^[-a-zA-Z0-9_]{3,60}$/.test(c.id)||ids.has(c.id)||typeof c.label!=='string'||c.label.length>100)throw Error('Invalid connector configuration.');ids.add(c.id);
    if(c.type==='webhook')checkedURL(secret(env,c.urlEnv),c.allowedHosts);
    if(c.type==='webhook'&&(!Array.isArray(c.allowedHosts)||!c.allowedHosts.length))throw Error('Webhook connections require an explicit allowedHosts list.');
    if(['slack','discord'].includes(c.type))checkedURL(secret(env,c.urlEnv),c.type==='slack'?['hooks.slack.com']:['discord.com']);
    if(c.type==='sheets'&&(!/^[a-zA-Z0-9_-]{10,200}$/.test(c.spreadsheetId??'')||typeof c.range!=='string'||!Array.isArray(c.fields)||!c.fields.length))throw Error('Sheets requires a spreadsheetId, range and ordered fields.');
    if(c.type==='notion'&&(!/^[a-fA-F0-9-]{32,36}$/.test(c.dataSourceId??'')||!Array.isArray(c.properties)||!c.properties.length))throw Error('Notion requires a data source ID and property mapping.');
    if(c.type==='notion'){secret(env,c.tokenEnv);if(!c.properties.some(p=>p.type==='title')||c.properties.some(p=>!['title','rich_text','email','number','date','url','select','multi_select','checkbox'].includes(p.type)||typeof p.name!=='string'||typeof p.field!=='string'))throw Error('Notion mapping requires a title and supported writable property types.');}
    if(c.type==='airtable'){secret(env,c.tokenEnv);if(!/^app[a-zA-Z0-9]+$/.test(c.baseId??'')||typeof c.table!=='string'||!plain(c.fieldMap))throw Error('Airtable requires a base, table and fieldMap.');}
    if(c.type==='smtp'){secret(env,c.passwordEnv);if(typeof c.host!=='string'||!c.user||!c.from||!c.to||!([465,587].includes(c.port)))throw Error('SMTP requires host, port 465/587, user, from and to.');}
    return c;
  });
}
export const publicConnections=connections=>connections.map(c=>({id:c.id,label:c.label,type:c.type}));
export function makeConnectorRuntime({connections=[],env=process.env,transport=sendHTTPS,googleToken,smtpSend,clock=()=>Date.now()}={}){
  const byId=new Map(connections.map(c=>[c.id,c]));
  async function call(url,options){const result=await transport(url,options);if(result.status>=200&&result.status<300)return result;const error=Error(`Destination returned HTTP ${result.status}. Check its settings before retrying.`);error.deliveryState=[401,403,400,404,422].includes(result.status)?'needs_attention':result.status===429?'retryable':'unknown';throw error;}
  return{connections:publicConnections(connections),revision(id){
    const c=byId.get(id);if(!c)return null;
    const values=Object.entries(c).filter(([key])=>key.endsWith('Env')).map(([,key])=>env[key]??'');
    return createHash('sha256').update(JSON.stringify(c)+JSON.stringify(values)).digest('hex');
  },async deliver(id,event){
    const c=byId.get(id);if(!c){const e=Error('This connection is no longer configured.');e.deliveryState='needs_attention';throw e;}
    const mapped=fields=>fields.map(key=>value(event,key));
    if(c.type==='sheets'){
      let token;if(googleToken)token=await googleToken(c);else{const {GoogleAuth}=await import('google-auth-library');const auth=new GoogleAuth({...(c.credentialsPathEnv?{keyFile:secret(env,c.credentialsPathEnv)}:{}),scopes:['https://www.googleapis.com/auth/spreadsheets']});token=await auth.getAccessToken();}
      if(!token)throw Error('Google credentials could not be loaded.');
      await call(`https://sheets.googleapis.com/v4/spreadsheets/${c.spreadsheetId}/values/${encodeURIComponent(c.range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,{allowedHosts:['sheets.googleapis.com'],headers:{Authorization:`Bearer ${token}`},body:{values:[mapped(c.fields).map(text)]}});
    }else if(c.type==='notion'){
      const properties={};
      for(const p of c.properties){const raw=value(event,p.field),v=text(raw);if(!v&&p.type!=='title')continue;
        if(['title','rich_text'].includes(p.type)){properties[p.name]={[p.type]:Array.from({length:Math.ceil(Math.max(v.length,1)/1800)},(_,i)=>({text:{content:(v||'Response').slice(i*1800,(i+1)*1800)}}))};}
        else if(p.type==='number'){if(!Number.isFinite(Number(v)))throw Object.assign(Error('A mapped Notion number is not numeric.'),{deliveryState:'needs_attention'});properties[p.name]={number:Number(v)};}
        else if(p.type==='date')properties[p.name]={date:{start:v}};
        else if(p.type==='select')properties[p.name]={select:{name:v}};
        else if(p.type==='multi_select')properties[p.name]={multi_select:(Array.isArray(raw)?raw:[v]).map(name=>({name}))};
        else if(p.type==='checkbox')properties[p.name]={checkbox:raw===true||raw==='true'};
        else properties[p.name]={[p.type]:v};
      }
      await call('https://api.notion.com/v1/pages',{allowedHosts:['api.notion.com'],headers:{Authorization:`Bearer ${secret(env,c.tokenEnv)}`,'Notion-Version':'2026-12-01'},body:{parent:{type:'data_source_id',data_source_id:c.dataSourceId},properties}});
    }else if(c.type==='airtable'){
      const fields=Object.fromEntries(Object.entries(c.fieldMap).map(([name,id])=>{const raw=value(event,id),question=event.definition.questions.find(q=>q.id===id);return[name,question?.type==='number'&&raw!==''?Number(raw):raw];}));
      await call(`https://api.airtable.com/v0/${c.baseId}/${encodeURIComponent(c.table)}`,{allowedHosts:['api.airtable.com'],headers:{Authorization:`Bearer ${secret(env,c.tokenEnv)}`},body:{records:[{fields}],typecast:false}});
    }else if(c.type==='smtp'){
      const message={from:c.from,to:c.to,subject:`Form response: ${event.definition.title.replace(/[\r\n]/g,' ').slice(0,100)}`,text:summary(c,event),messageId:`<${event.id}.${c.id}@forms.invalid>`};
      if(smtpSend)await smtpSend(c,message);else{const {default:nodemailer}=await import('nodemailer');const transporter=nodemailer.createTransport({host:c.host,port:c.port,secure:c.port===465,requireTLS:true,auth:{user:c.user,pass:secret(env,c.passwordEnv)},connectionTimeout:10000,socketTimeout:15000,disableFileAccess:true,disableUrlAccess:true});await transporter.sendMail(message);}
    }else if(c.type==='slack'){
      const content=summary(c,event);await call(secret(env,c.urlEnv),{allowedHosts:['hooks.slack.com'],body:{text:'A form response was received.',blocks:[{type:'section',text:{type:'plain_text',text:content.slice(0,2950)+(content.length>2950?'\n[Notification shortened]':''),emoji:false}}]}});
    }else if(c.type==='discord'){
      const content=summary(c,event);const url=new URL(secret(env,c.urlEnv));url.searchParams.set('wait','true');await call(url.toString(),{allowedHosts:['discord.com'],body:{content:content.slice(0,1900)+(content.length>1900?'\n[Notification shortened]':''),allowed_mentions:{parse:[]}}});
    }else{
      const payload={event:'form.submitted',schemaVersion:1,submissionId:event.id,formId:event.formId,formTitle:event.definition.title,receivedAt:event.createdAt,answers:event.answers,questions:event.definition.questions.map(({id,label,type})=>({id,label,type}))};
      const timestamp=String(Math.floor(clock()/1000));const headers={'X-PCL-Event-ID':event.id,'X-PCL-Timestamp':timestamp};
      if(c.signingSecretEnv)headers['X-PCL-Signature']='sha256='+createHmac('sha256',secret(env,c.signingSecretEnv)).update(timestamp+'.'+JSON.stringify(payload)).digest('hex');
      await call(secret(env,c.urlEnv),{allowedHosts:c.allowedHosts,headers,body:payload});
    }
    return{state:'delivered'};
  }};
}
function summary(c,event){const wanted=c.fields??[];const qs=wanted.length?event.definition.questions.filter(q=>wanted.includes(q.id)):[];return[`${event.definition.title}`,`Response ${event.id}`,`Received ${event.createdAt}`,...qs.map(q=>`${q.label}: ${text(event.answers[q.id])}`)].join('\n');}
