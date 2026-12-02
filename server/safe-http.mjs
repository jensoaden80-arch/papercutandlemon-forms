import https from 'node:https';
import {lookup} from 'node:dns/promises';
import {isIP} from 'node:net';
import ipaddr from 'ipaddr.js';

export function publicAddress(address){
  try{return ipaddr.parse(address).range()==='unicast';}catch{return false;}
}
export function checkedURL(value,allowedHosts){
  const url=new URL(value);
  if(url.protocol!=='https:'||url.username||url.password||url.hash||url.port&&url.port!=='443'||isIP(url.hostname.replace(/^\[|\]$/g,'')))throw Error('Use an HTTPS destination with a public hostname and no embedded credentials.');
  if(allowedHosts&&!allowedHosts.includes(url.hostname))throw Error('This destination hostname is not allowed.');
  return url;
}
export async function sendHTTPS(value,{headers={},body,method='POST',allowedHosts,timeout=12000}={}){
  const url=checkedURL(value,allowedHosts),addresses=await lookup(url.hostname,{all:true});
  if(!addresses.length||addresses.some(a=>!publicAddress(a.address)))throw Error('Private or reserved network destinations are not allowed.');
  const target=addresses[0],payload=JSON.stringify(body);
  return new Promise((resolve,reject)=>{
    const request=https.request(url,{method,headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload),...headers},lookup:(host,options,done)=>options?.all?done(null,[target]):done(null,target.address,target.family)},response=>{
      let text='',bytes=0;response.on('data',part=>{bytes+=part.length;if(bytes>1024*1024){request.destroy(Error('Destination response was too large.'));return;}text+=part.toString();});
      response.on('end',()=>resolve({status:response.statusCode,text}));response.on('error',reject);
    });
    request.setTimeout(timeout,()=>request.destroy(Error('Destination timed out.')));request.on('error',reject);request.end(payload);
  });
}
