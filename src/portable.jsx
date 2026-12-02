import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {normalizeDefinition} from '../shared/schema.mjs';
import {FormRenderer} from './renderer.jsx';
import './styles.css';
function Portable(){
  const [project,setProject]=useState(null),[error,setError]=useState('');const intent=useRef(null);
  useEffect(()=>{fetch('./form.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('The form project could not be loaded. Serve all exported files together over HTTP or HTTPS.');return r.json();}).then(p=>{if(p.format!=='papercutandlemon.public-form'||p.schemaVersion!==1)throw Error('This form format is not supported.');p.definition=normalizeDefinition(p.definition,{publish:true});const endpoint=new URL(p.submissionUrl);if(!['http:','https:'].includes(endpoint.protocol)||endpoint.username||endpoint.password)throw Error('This form has no valid submission endpoint.');setProject(p);}).catch(e=>setError(e.message));},[]);
  const send=async(answers,website)=>{
    const signature=JSON.stringify(answers);if(intent.current?.signature!==signature)intent.current={signature,requestId:crypto.randomUUID()};
    let response;
    try{response=await fetch(project.submissionUrl,{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({answers,website,versionId:project.versionId,requestId:intent.current.requestId})});}catch{throw Error('Could not reach the submission service. Check your connection and try again.');}
    let data;try{data=await response.json();}catch{throw Error('The submission service returned an unreadable response. Try again.');}
    if(!response.ok)throw Object.assign(Error(data.error?.message??'The response could not be accepted.'),{details:data.error?.details});
    return data;
  };
  return <main className="public-page">{error?<section className="form-sheet"><h1>Form setup needs attention.</h1><p role="alert">{error}</p></section>:project?<FormRenderer definition={project.definition} onSubmit={send}/>:<p>Opening form…</p>}</main>;
}
createRoot(document.getElementById('root')).render(<Portable/>);
