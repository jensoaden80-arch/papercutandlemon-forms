import {mkdir,readFile,writeFile,cp,readdir,mkdtemp} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {spawnSync} from 'node:child_process';
const root=resolve(import.meta.dirname,'..');
await mkdir(resolve(root,'release'),{recursive:true});
const out=await mkdtemp(resolve(root,'release/appwrite-'));
// Allowlist source instead of archiving the working directory. In particular,
// do not include .env files, SQLite databases, connector credentials or Git.
const files=['package.json','package-lock.json','LICENSE','ASSET-NOTICES.md','appwrite-schema.json','src','server','shared','catalog','assets','scripts/build.mjs','scripts/policies.mjs','docs'];
for(const name of files){await mkdir(resolve(out,name,'..'),{recursive:true});await cp(resolve(root,name),resolve(out,name),{recursive:true});}
async function inspect(dir){for(const e of await readdir(dir,{withFileTypes:true})){if(e.isSymbolicLink()||e.name.startsWith('.env')||/credentials|service-account|\.sqlite/.test(e.name))throw Error('Unsafe deployment file.');if(e.isDirectory())await inspect(join(dir,e.name));}}
await inspect(out);
const pkg=JSON.parse(await readFile(resolve(out,'package.json'),'utf8'));const entrypoint=process.argv[2]??'server/appwrite-function.mjs';if(!['server/appwrite-function.mjs','server/appwrite-maintenance.mjs','server/appwrite-smoke.mjs'].includes(entrypoint))throw Error('Unsupported entry point.');pkg.main=entrypoint;await writeFile(resolve(out,'package.json'),JSON.stringify(pkg,null,2)+'\n');
const archive=resolve(root,'release/papercutandlemon-appwrite.tar.gz');
const result=spawnSync('tar',['-czf',archive,'-C',out,'.'],{stdio:'inherit'});if(result.status!==0)process.exit(result.status??1);
console.log(archive);
