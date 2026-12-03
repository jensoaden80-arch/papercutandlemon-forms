import {build} from 'esbuild';
import {policies} from './policies.mjs';
import {mkdir,copyFile,writeFile,readFile,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
const root=resolve(import.meta.dirname,'..'),out=resolve(root,'dist');
await mkdir(resolve(out,'assets'),{recursive:true});
await build({entryPoints:[resolve(root,'src/client.jsx')],bundle:true,minify:true,sourcemap:false,outdir:out,entryNames:'client',format:'esm',target:['es2022'],external:['/assets/*'],define:{'process.env.NODE_ENV':'"production"'},legalComments:'eof'});
await build({entryPoints:[resolve(root,'src/portable.jsx')],bundle:true,minify:true,outdir:out,entryNames:'portable',format:'esm',target:['es2022'],external:['/assets/*'],define:{'process.env.NODE_ENV':'"production"'},legalComments:'eof'});
const portableCSS=await readFile(resolve(out,'portable.css'),'utf8');await writeFile(resolve(out,'portable.css'),portableCSS.replaceAll('/assets/','./assets/'));
for(const name of ['SpaceGrotesk.woff2','DMSans.woff2','SpaceGrotesk-OFL.txt','DMSans-OFL.txt'])await copyFile(resolve(root,'assets/fonts',name),resolve(out,'assets',name));
await copyFile(resolve(root,'assets/mark.svg'),resolve(out,'assets/mark.svg'));
let notices='Third-party dependency licences, collected from installed packages. Original application code: MIT.\n\n';
notices+='--- Rune Icons arrow artwork: Rune Icons Team, Apache-2.0 ---\n'+await readFile(resolve(root,'assets/RuneIcons-LICENSE.txt'),'utf8')+'\n';
const modules=resolve(root,'node_modules'),dirs=[];
for(const name of await readdir(modules)){if(name.startsWith('.'))continue;if(name.startsWith('@'))for(const sub of await readdir(resolve(modules,name)))dirs.push(resolve(modules,name,sub));else dirs.push(resolve(modules,name));}
for(const dir of dirs){try{const pkg=JSON.parse(await readFile(resolve(dir,'package.json'),'utf8'));for(const name of await readdir(dir))if(/^(licen[sc]e|copying|notice)(\.|$)/i.test(name)){try{notices+=`\n--- ${pkg.name}@${pkg.version}: ${name} ---\n`+await readFile(resolve(dir,name),'utf8')+'\n';}catch{}}}catch{}}
await writeFile(resolve(out,'THIRD-PARTY-NOTICES.txt'),notices);
const version=createHash('sha256').update(await readFile(resolve(out,'client.js'))).update(await readFile(resolve(out,'client.css'))).digest('hex').slice(0,16);
const html=`<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#faf9f5"><meta name="robots" content="noindex"><title>Forms — PapercutandLemon</title><link rel="icon" href="/assets/mark.svg" type="image/svg+xml"><link rel="preload" href="/assets/DMSans.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/client.css?v=${version}"></head><body><div id="root"></div><script type="module" src="/client.js?v=${version}"></script></body></html>`;
await Promise.all(['index.html','public.html'].map(name=>writeFile(resolve(out,name),html)));
console.log('Built Forms interface in dist/.');

for(const [slug,page] of Object.entries(policies))await writeFile(resolve(out,`${slug}.html`),html.replace('<div id="root"></div>',`<main class="policy"><nav><a href="/app">PapercutandLemon Forms</a><a href="/${slug==='privacy'?'usage':'privacy'}">${slug==='privacy'?'Usage & limits':'Privacy'}</a></nav><h1>${page.title}</h1>${page.body}<p><a href="/app">Open your workspace →</a></p></main>`).replace(/<script type="module"[^>]*><\/script>/,'').replace('<title>Forms — PapercutandLemon</title>',`<title>${slug==='privacy'?'Privacy':'Usage & limits'} — PapercutandLemon</title>`));
