import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {zipSync,strToU8} from 'fflate';
import {AppError} from '../shared/schema.mjs';
export function projectFile(form){return{format:'papercutandlemon.form',schemaVersion:1,definition:form.definition};}
export async function publicExport(form,version,{baseUrl,dist=resolve('dist')}={}){
  if(!baseUrl)throw new AppError(409,'PUBLIC_URL_REQUIRED','Configure PUBLIC_BASE_URL before downloading a website form.');
  if(form.state!=='published'||!version)throw new AppError(409,'PUBLISH_REQUIRED','Publish the form before downloading its website files.');
  const config={format:'papercutandlemon.public-form',schemaVersion:1,formId:form.id,versionId:version.id,definition:version.definition,submissionUrl:`${baseUrl}/api/public/forms/${form.id}/responses`};
  const files={
    'index.html':strToU8('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="strict-origin-when-cross-origin"><title>Business form</title><link rel="stylesheet" href="./portable.css"></head><body><div id="root"></div><script src="./portable.js" type="module"></script></body></html>'),
    'form.json':strToU8(JSON.stringify(config,null,2)),
    'README.md':strToU8(`# Your portable form\n\nUpload all these files together to a static website, preserving the assets folder. Serve over HTTP/HTTPS; opening index.html directly as a local file is unsupported.\n\nThis download is a published snapshot, independent of future edits. It sends answers to ${baseUrl}, which you must keep running. Closing the form on that installation also closes this copy.\n\nFor an external website, add that site's exact origin (scheme + hostname + optional port) to PUBLIC_FORM_ORIGINS on your submission server and restart it. Test one response before sharing. Use HTTPS for a public deployment. No passwords or connector secrets belong in form.json.\n\nThe business operating the submission server controls stored responses and connectors. This export does not send data to PapercutandLemon's servers. Browser extensions or modifications to these files can change behaviour.\n\nOriginal code: MIT. Fonts: SIL OFL. Preserve LICENSE, notices and font licences.\n`)
  };
  for(const name of ['portable.js','portable.css','THIRD-PARTY-NOTICES.txt'])files[name]=await readFile(resolve(dist,name));
  for(const name of ['DMSans.woff2','SpaceGrotesk.woff2','DMSans-OFL.txt','SpaceGrotesk-OFL.txt'])files[`assets/${name}`]=await readFile(resolve(dist,'assets',name));
  files.LICENSE=await readFile(resolve(import.meta.dirname,'../LICENSE'));
  return Buffer.from(zipSync(files,{level:6}));
}
