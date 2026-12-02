import {randomBytes} from 'node:crypto';
import {writeFile,mkdir} from 'node:fs/promises';
await mkdir('.data',{recursive:true,mode:0o700});
const password=randomBytes(24).toString('base64url'),secret=randomBytes(48).toString('hex');
try{
  await writeFile('.env.selfhost',`AUTH_MODE=selfhost\nSTORE_MODE=sqlite\nHOST=127.0.0.1\nPORT=3051\nPUBLIC_BASE_URL=http://127.0.0.1:3051\nADMIN_PASSWORD=${password}\nSESSION_SECRET=${secret}\nDATA_PATH=.data/selfhost.sqlite\nCONNECTIONS_FILE=.data/connections.json\nPUBLIC_FORM_ORIGINS=\n`,{flag:'wx',mode:0o600});
}catch(error){if(error.code==='EEXIST'){console.error('Setup already exists. No settings or password were changed.');process.exit(1);}throw error;}
try{await writeFile('.data/connections.json',JSON.stringify({connections:[]},null,2)+'\n',{flag:'wx',mode:0o600});}catch(error){if(error.code!=='EEXIST')throw error;}
console.log('Self-host setup created in .env.selfhost. Keep this file private.');
console.log('Owner password (store it securely): '+password);
console.log('Run npm run selfhost, then open http://127.0.0.1:3051.');
console.log('For public hosting, configure an HTTPS PUBLIC_BASE_URL and a reverse proxy first.');
