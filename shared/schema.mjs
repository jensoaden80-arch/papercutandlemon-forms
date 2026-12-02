export const TYPES = [
  {value:'text',label:'Short answer',symbol:'Aa'},
  {value:'textarea',label:'Long answer',symbol:'¶'},
  {value:'email',label:'Email address',symbol:'@'},
  {value:'number',label:'Number',symbol:'#'},
  {value:'date',label:'Date',symbol:'31'},
  {value:'single',label:'Choose one',symbol:'○'},
  {value:'multiple',label:'Choose several',symbol:'☑'}
];
export const ACCENTS = [
  {value:'#9B3C24',label:'Burnt orange'}, {value:'#1B6652',label:'Forest'},
  {value:'#655078',label:'Plum'}, {value:'#252720',label:'Ink'}
];
export const MAX_FIELDS=40;
export class AppError extends Error { constructor(status,code,message,details){super(message);this.status=status;this.code=code;this.details=details;} }
const fail=(message,details)=>{throw new AppError(422,'VALIDATION_ERROR',message,details);};
const plain=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
const str=(value,name,max,required=false)=>{
  if(typeof value!=='string'||value.length>max)fail(`${name} must be text of up to ${max} characters.`);
  const s=value.trim(); if(required&&!s)fail(`${name} is required.`); return s;
};
export function normalizeDefinition(input,{publish=false}={}){
  if(!plain(input))fail('A form definition is required.');
  const title=str(input.title,'Form title',100,true);
  const businessName=str(input.businessName??'','Business name',100);
  const description=str(input.description??'','Introduction',1200);
  const confirmation=str(input.confirmation??'Thank you. Your response has been received.','Confirmation',600,true);
  if(!ACCENTS.some(a=>a.value===input.accent))fail('Choose one of the supported accent colours.');
  if(!Array.isArray(input.questions)||input.questions.length>MAX_FIELDS)fail(`Use up to ${MAX_FIELDS} questions.`);
  if(publish&&!input.questions.length)fail('Add at least one question before publishing.');
  const ids=new Set();
  const questions=input.questions.map((q,i)=>{
    if(!plain(q)||typeof q.id!=='string'||!/^[a-zA-Z0-9_-]{4,80}$/.test(q.id)||ids.has(q.id))fail('Questions need unique valid identifiers.');
    ids.add(q.id);
    if(!TYPES.some(t=>t.value===q.type))fail('This question type is not supported.');
    const label=str(q.label,`Question ${i+1}`,180,publish);
    const help=str(q.help??'','Help text',500);
    if(typeof q.required!=='boolean')fail('Choose whether the question is required.');
    let options=[];
    if(['single','multiple'].includes(q.type)){
      if(!Array.isArray(q.options)||q.options.length>30)fail('Use up to 30 choices per question.');
      options=q.options.map(o=>str(o,'Choice',100));
      if(publish&&(options.length<2||options.some(o=>!o)||new Set(options).size!==options.length))fail(`Add at least two different, non-empty choices for “${label}”.`);
    }
    return{id:q.id,type:q.type,label,help,required:q.required,options};
  });
  return{title,businessName,description,confirmation,accent:input.accent,questions};
}
export function validateAnswers(definition,input){
  if(!plain(input))fail('Answers must be an object.');
  const fieldIds=new Set(definition.questions.map(q=>q.id));
  if(Object.keys(input).some(k=>!fieldIds.has(k)))fail('The response contains an unknown question.');
  const answers={},errors={};
  for(const q of definition.questions){
    const raw=input[q.id];
    if(q.type==='multiple'){
      if(raw===undefined||raw===null){answers[q.id]=[];if(q.required)errors[q.id]='Choose at least one option.';continue;}
      if(!Array.isArray(raw)||raw.length>30||raw.some(v=>typeof v!=='string')||new Set(raw).size!==raw.length||raw.some(v=>!q.options.includes(v))){errors[q.id]='Choose from the available options.';continue;}
      answers[q.id]=raw;if(q.required&&!raw.length)errors[q.id]='Choose at least one option.';continue;
    }
    if(raw!==undefined&&raw!==null&&typeof raw!=='string'){errors[q.id]='Enter a valid answer.';continue;}
    const value=(raw??'').trim();
    if(value.length>5000){errors[q.id]='Keep this answer under 5,000 characters.';continue;}
    if(q.required&&!value){errors[q.id]='Complete this required question.';continue;}
    if(value){
      if(q.type==='email'&&(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)||value.length>254))errors[q.id]='Enter a valid email address.';
      if(q.type==='number'&&(!/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value)||!Number.isFinite(Number(value))))errors[q.id]='Enter a valid number.';
      if(q.type==='date'&&(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value))errors[q.id]='Enter a valid date.';
      if(q.type==='single'&&!q.options.includes(value))errors[q.id]='Choose from the available options.';
    }
    answers[q.id]=value;
  }
  if(Object.keys(errors).length)fail('Check the highlighted answers.',errors);
  return answers;
}
export function canonical(value){if(Array.isArray(value))return`[${value.map(canonical).join(',')}]`;if(plain(value))return`{${Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')}}`;return JSON.stringify(value);}
export function initialDefinition(template='blank'){
  const question=(id,type,label,required=true,options=[])=>({id,type,label,required,options,help:''});
  const base={title:'Untitled form',businessName:'',description:'',accent:ACCENTS[0].value,confirmation:'Thank you. Your response has been received.',questions:[]};
  if(template==='enquiry')return{...base,title:'New project enquiry',description:'Tell us a little about what you have in mind.',questions:[question('your_name','text','Your name'),question('your_email','email','Email address'),question('project_brief','textarea','What do you have in mind?')]};
  if(template==='feedback')return{...base,title:'A little feedback',description:'Help us understand what worked and what could be better.',questions:[question('experience','single','How was your experience?',true,['Good','Okay','Needs work']),question('feedback','textarea','What would you like us to know?'),question('reply_email','email','Email address, if you would like a reply',false)]};
  return base;
}
export function csvCell(value){let s=Array.isArray(value)?value.join('; '):String(value??'');if(/^[\s\u0000-\u001F]*[=+@-]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
export function toCSV(rows){
  const columns=new Map();
  for(const r of [...rows].reverse())for(const q of r.definition.questions)columns.set(q.id,q.label);
  const fields=[...columns.entries()];
  const header=['Response ID','Received at','Form version',...fields.map(([id,label])=>`${label} [${id}]`)];
  return '\uFEFF'+[header,...rows.map(r=>[r.id,r.createdAt,r.versionId,...fields.map(([id])=>r.answers[id]??'')])].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
}
