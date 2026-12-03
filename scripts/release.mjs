import {readdir,readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,relative} from 'node:path';
import {zipSync,strToU8} from 'fflate';
const root=resolve(import.meta.dirname,'..');
const roots=['package.json','package-lock.json','index.mjs','appwrite-schema.json','LICENSE','README.md','ASSET-NOTICES.md','CONTRIBUTING.md','SECURITY.md','Dockerfile','.dockerignore','.gitignore','.github','compose.yaml','.env.example','src','server','shared','assets','catalog','scripts','tests','docs','examples'];
const files={};
async function collect(path){const absolute=resolve(root,path);let entries;try{entries=await readdir(absolute,{withFileTypes:true});}catch(error){if(error.code!=='ENOTDIR')throw error;files[`papercutandlemon-forms/${path}`]=await readFile(absolute);return;}
 for(const entry of entries){if(entry.isSymbolicLink())throw Error('Release files must not contain symbolic links.');const name=relative(root,resolve(absolute,entry.name));if(entry.isDirectory())await collect(name);else files[`papercutandlemon-forms/${name}`]=await readFile(resolve(root,name));}}
for(const item of roots)await collect(item);
for(const path of Object.keys(files))if(/(?:node_modules|\.data|\.env\.(?!example)|firebase-debug|review\/|credentials\.json|service-account)/.test(path))throw Error('Unsafe release file selection.');
files['papercutandlemon-forms/RELEASE-NOTES.txt']=strToU8('Source preview release. MIT licensed. No secrets, customer data or PapercutandLemon service dependency. Run npm ci, npm run build and npm run setup. See README.md for self-hosting and connector verification limits.\n');
await mkdir(resolve(root,'release'),{recursive:true});await writeFile(resolve(root,'release/papercutandlemon-forms-source.zip'),zipSync(files,{level:6}));
console.log(`Created release/papercutandlemon-forms-source.zip from ${Object.keys(files).length} allowlisted source files.`);
