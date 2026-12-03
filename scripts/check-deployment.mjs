import {readFile,access} from 'node:fs/promises';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..');
for(const file of ['dist/client.js','dist/client.css','dist/index.html','dist/public.html','dist/THIRD-PARTY-NOTICES.txt','server/appwrite-function.mjs'])await access(resolve(root,file));
const pkg=JSON.parse(await readFile(resolve(root,'package.json'),'utf8'));
for(const name of ['firebase','firebase-admin','firebase-functions'])if(pkg.dependencies[name])throw Error('Legacy Firebase dependencies must not be deployed.');
const bundle=await readFile(resolve(root,'dist/client.js'),'utf8');
for(const marker of ['SESSION_SECRET=','ADMIN_PASSWORD=','APPWRITE_API_KEY=','BEGIN PRIVATE KEY'])if(bundle.includes(marker))throw Error('A credential marker was found in the browser bundle.');
console.log('Appwrite deployment source checks passed. This does not replace live identity, storage, backup and operational checks.');
