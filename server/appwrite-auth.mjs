import {Account} from 'node-appwrite';
import {appwriteClient} from './appwrite-store.mjs';
import {AppError} from '../shared/schema.mjs';
import {createHash} from 'node:crypto';

const cookieName='__Host-pcl_session';
export function appwriteSessions(config,{key,store,accountFactory,clock=()=>Date.now()}={}){
  const throttleMany=async rules=>{
    if(!store)throw Error('Persistent sign-in limiting is required.');
    const now=clock();
    await store.transaction(async tx=>{
      const entries=[];
      for(const [kind,subject,max,windowMs,cooldown=0] of rules){
        const id=createHash('sha256').update(`${kind}:${subject}`).digest('hex');
        const previous=await tx.get('auth-rates',id),entry=previous&&previous.end>now?previous:{count:0,end:now+windowMs,last:0};
        if(entry.count>=max||entry.last&&now-entry.last<cooldown)throw new AppError(429,'RATE_LIMIT','Too many sign-in attempts. Please wait before trying again.');
        entries.push({id,value:{count:entry.count+1,end:entry.end,last:now}});
      }
      for(const {id,value} of entries)tx.set('auth-rates',id,value);
    });
  };
  const throttle=(...rule)=>throttleMany([rule]);
  const account=({session,admin=false}={})=>{
    if(accountFactory)return accountFactory({session,admin});
    const client=appwriteClient({...config.appwriteConfig,...(admin?{key}:{})});
    if(session)client.setSession(session);
    return new Account(client);
  };
  const readCookie=req=>{
    const value=(req.headers.cookie??'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1);
    if(!value||value.length>8192||!/^[A-Za-z0-9._~%-]+$/.test(value))return null;
    try{return decodeURIComponent(value);}catch{return null;}
  };
  const allowed=email=>config.registrationMode==='public'||config.allowedEmails.includes((email??'').toLowerCase());
  const check=identity=>{
    if(!identity?.$id||!identity.status||!identity.emailVerification||!allowed(identity.email))throw new AppError(403,'INVITE_REQUIRED','This pilot is available to invited business owners.');
    return{uid:identity.$id,email:identity.email,name:identity.name,email_verified:true};
  };
  const sameOrigin=req=>{
    if(req.headers.origin!==config.publicBaseUrl)throw new AppError(403,'ORIGIN_REJECTED','Open this website to sign in.');
  };
  return{
    async identity(req){
      const session=readCookie(req);if(!session)throw new AppError(401,'SIGN_IN_REQUIRED','Sign in to open your workspace.');
      let identity;try{identity=await account({session}).get();}catch{throw new AppError(401,'SESSION_EXPIRED','Your session expired. Sign in again.');}
      return check(identity);
    },
    async start(req,res){
      sameOrigin(req);
      const email=String(req.body?.email??'').trim().toLowerCase();
      if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new AppError(422,'INVALID_EMAIL','Enter a valid email address.');
      if(!allowed(email))throw new AppError(403,'INVITE_REQUIRED','This pilot is available to invited business owners.');
      // Atomically check all budgets before recording a new address. A blocked
      // request cannot fill storage with counters for arbitrary new emails.
      await throttleMany([['global-hour','email',100,60*60*1000],['global-day','email',500,24*60*60*1000],['send',email,10,60*60*1000,60000]]);
      const token=await account({admin:true}).createEmailToken({userId:'unique()',email,phrase:true});
      await store.transaction(async tx=>tx.set('auth-challenges',token.userId,{email,expires:clock()+15*60*1000}));
      // The server SDK can return a secret. Never return it to the browser.
      res.json({userId:token.userId,phrase:token.phrase??'',message:'Check your email for a sign-in code.'});
    },
    async finish(req,res){
      sameOrigin(req);
      const {userId,code}=req.body??{};
      if(typeof userId!=='string'||!/^[a-zA-Z0-9._-]{1,36}$/.test(userId)||typeof code!=='string'||!/^\d{6}$/.test(code))throw new AppError(422,'INVALID_CODE','Enter the six-digit code from your email.');
      const challenge=await store.get('auth-challenges',userId);
      if(!challenge||challenge.expires<=clock()||!allowed(challenge.email))throw new AppError(401,'INVALID_CODE','Request a new code to sign in.');
      await throttle('verify',userId,10,15*60*1000);
      let session;try{session=await account({admin:true}).createSession({userId,secret:code});}catch{throw new AppError(401,'INVALID_CODE','That code is incorrect or has expired. Request a new code.');}
      try{const identity=check(await account({session:session.secret}).get());if(identity.email.toLowerCase()!==challenge.email)throw new AppError(401,'INVALID_CODE','Request a new code to sign in.');}catch(error){try{await account({session:session.secret}).deleteSession({sessionId:'current'});}catch{}throw error;}
      if(!session.secret)throw Error('Provider did not return a server session.');
      await store.transaction(async tx=>tx.delete('auth-challenges',userId));
      const maxAge=Math.max(0,Math.min(8*60*60,Math.floor((Date.parse(session.expire)-Date.now())/1000)));
      res.setHeader('Set-Cookie',`${cookieName}=${encodeURIComponent(session.secret)}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${maxAge}`);
      res.json({ok:true});
    },
    async logout(req,res){
      sameOrigin(req);const session=readCookie(req);
      if(session)try{await account({session}).deleteSession({sessionId:'current'});}catch{}
      res.setHeader('Set-Cookie',`${cookieName}=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0`);res.json({ok:true});
    }
  };
}

// Verify a short-lived Appwrite JWT through the provider on every private API
// request. Never trust x-appwrite-user-id or an email supplied by the browser.
export function appwriteVerifier(config,{getAccount}={}){
  return async token=>{
    if(typeof token!=='string'||token.length>8192)throw Error('Invalid session.');
    const account=getAccount?await getAccount(token):await new Account(appwriteClient({...config,jwt:token})).get();
    if(!account.$id||!account.status)throw Error('Account unavailable.');
    return{uid:account.$id,email:account.email,name:account.name,email_verified:account.emailVerification===true};
  };
}
