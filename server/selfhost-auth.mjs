import {randomBytes,createHmac,scryptSync,timingSafeEqual} from 'node:crypto';
import {AppError} from '../shared/schema.mjs';
const cookieName='pcl_owner';
export function selfhostAuth(config,{clock=()=>Date.now()}={}){
  const passwordHash=scryptSync(config.adminPassword,config.sessionSecret,64);
  const sign=value=>createHmac('sha256',config.sessionSecret).update(value).digest('base64url');
  const options=`Path=/; HttpOnly; SameSite=Strict${config.secureCookies?'; Secure':''}`;
  const failures=new Map();
  function sameOrigin(req){
    if(!req.headers.origin)throw new AppError(403,'ORIGIN_REQUIRED','Open the owner workspace from its configured address.');
    if(req.headers.origin!==config.publicBaseUrl)throw new AppError(403,'ORIGIN_REJECTED','Open the owner workspace from its configured address.');
  }
  return{
    login(req,res){
      sameOrigin(req);
      const key=req.socket.remoteAddress??'unknown',now=clock(),prior=failures.get(key);
      if(prior?.until>now&&prior.count>=5)throw new AppError(429,'SIGN_IN_LIMIT','Too many sign-in attempts. Try again in 15 minutes.');
      if(failures.size>10000)for(const[k,v]of failures)if(v.until<=now)failures.delete(k);
      if(failures.size>20000&&!prior)throw new AppError(429,'SIGN_IN_LIMIT','Please try again later.');
      const supplied=req.body?.password;
      const candidate=typeof supplied==='string'&&supplied.length<=256?supplied:'';
      if(!timingSafeEqual(scryptSync(candidate,config.sessionSecret,64),passwordHash)){
        failures.set(key,{count:prior?.until>now?prior.count+1:1,until:prior?.until>now?prior.until:now+900000});
        throw new AppError(401,'SIGN_IN_FAILED','That owner password did not match.');
      }
      failures.delete(key);
      const payload=Buffer.from(JSON.stringify({uid:'selfhost-owner',expires:now+8*3600000,nonce:randomBytes(16).toString('hex')})).toString('base64url');
      res.setHeader('Set-Cookie',`${cookieName}=${payload}.${sign(payload)}; Max-Age=28800; ${options}`);
      res.json({ok:true});
    },
    logout(req,res){sameOrigin(req);res.setHeader('Set-Cookie',`${cookieName}=; Max-Age=0; ${options}`);res.json({ok:true});},
    identity(req){
      if(!['GET','HEAD','OPTIONS'].includes(req.method))sameOrigin(req);
      const cookie=(req.headers.cookie??'').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1);
      const [payload,signature]=cookie?.split('.')??[];
      if(!payload||!signature||payload.length>512||!/^[a-zA-Z0-9_-]+$/.test(payload)||!/^[a-zA-Z0-9_-]{43}$/.test(signature))throw new AppError(401,'SIGN_IN_REQUIRED','Sign in with your owner password.');
      const expected=sign(payload);
      if(!timingSafeEqual(Buffer.from(signature),Buffer.from(expected)))throw new AppError(401,'SIGN_IN_REQUIRED','Sign in again.');
      let data;try{data=JSON.parse(Buffer.from(payload,'base64url').toString());}catch{throw new AppError(401,'SIGN_IN_REQUIRED','Sign in again.');}
      if(data.uid!=='selfhost-owner'||!Number.isFinite(data.expires)||data.expires<=clock())throw new AppError(401,'SESSION_EXPIRED','Your session expired. Sign in again.');
      return{uid:'selfhost-owner',email:'Owner of this installation',name:'Your workspace'};
    }
  };
}
