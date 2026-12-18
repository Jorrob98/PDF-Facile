'use strict';
// Only the existing HTTPS update channel. Never launch or replace an updater
// until its complete byte count and SHA-256 are independently verified.
const https=require('node:https'),fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {Transform}=require('node:stream'),{pipeline}=require('node:stream/promises');
const LIMIT=220*1024*1024,SMALL_LIMIT=2*1024*1024;
function openResponse(url,headers,signal,request=https.get,redirects=0){
 return new Promise((resolve,reject)=>{
  let parsed;
  try{parsed=new URL(url);if(parsed.protocol!=='https:'||parsed.username||parsed.password)throw Error('Indirizzo aggiornamento non sicuro');if(redirects>6)throw Error('Troppi reindirizzamenti durante il download');}
  catch(e){reject(e);return;}
  const req=request(parsed,{headers:{'User-Agent':'DocFix-Desktop-Updater','Accept':'application/vnd.github+json',...headers},signal},res=>{
   const code=res.statusCode||0;
   if(code>=300&&code<400&&res.headers.location){
    res.on('error',()=>{});res.resume();
    try{resolve(openResponse(new URL(res.headers.location,parsed).href,headers,signal,request,redirects+1));}catch(e){reject(e);}return;
   }
   if(code!==200){res.on('error',()=>{});res.resume();reject(Error('Server aggiornamenti non disponibile ('+code+')'));return;}
   resolve(res);
  });
  req.on('error',reject);req.setTimeout(25000,()=>req.destroy(Error('Timeout connessione aggiornamenti')));
 });
}
function declaredSize(res){
 const value=res.headers['content-length'];if(value===undefined)return null;
 const n=Number(value);if(!Number.isSafeInteger(n)||n<0)throw Error('Dimensione risposta non valida');return n;
}
async function readSmall(url,headers={},request=https.get){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);let res;
 try{
  res=await openResponse(url,headers,controller.signal,request);
  const length=declaredSize(res);if(length!==null&&length>SMALL_LIMIT)throw Error('Metadati aggiornamento troppo grandi');
  const chunks=[];let total=0;
  for await(const chunk of res){total+=chunk.length;if(total>SMALL_LIMIT)throw Error('Metadati aggiornamento troppo grandi');chunks.push(chunk);}
  if(!res.complete||length!==null&&total!==length)throw Error('Risposta aggiornamento incompleta');
  return Buffer.concat(chunks,total);
 }finally{clearTimeout(timer);if(res&&!res.complete)res.destroy();}
}
// Verify actual bytes on disk, not only the data passed through the network transform.
// This complements existing channel checks; it does not authenticate a publisher.
function sameFile(a,b){return a.isFile()&&b.isFile()&&a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeMs===b.mtimeMs&&a.ctimeMs===b.ctimeMs;}
async function verifyPersisted(file,size,expected,signal){
 const named=await fsp.lstat(file);if(!named.isFile()||named.size!==size)throw Error('File aggiornamento su disco non valido');
 const handle=await fsp.open(file,'r+');
 try{
  const before=await handle.stat();if(!sameFile(named,before))throw Error('File aggiornamento sostituito');
  await handle.sync();signal.throwIfAborted();
  const sha=crypto.createHash('sha256'),buf=Buffer.allocUnsafe(Math.min(size,65536));let offset=0;
  while(offset<size){signal.throwIfAborted();const {bytesRead}=await handle.read(buf,0,Math.min(buf.length,size-offset),offset);if(bytesRead===0)throw Error('File aggiornamento su disco incompleto');sha.update(buf.subarray(0,bytesRead));offset+=bytesRead;}
  const after=await handle.stat(),current=await fsp.lstat(file);
  if(!sameFile(before,after)||!sameFile(after,current)||sha.digest('hex')!==expected)throw Error('Verifica SHA-256 su disco fallita');
  signal.throwIfAborted();return after;
 }finally{await handle.close();}
}
async function streamVerified({url,destination,size,expected,onProgress=()=>{},request=https.get}){
 if(!Number.isSafeInteger(size)||size<1||size>LIMIT||!(/^[a-f0-9]{64}$/i.test(expected||'')))throw Error('Metadati pacchetto aggiornamento non validi');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),240000);
 const temp=destination+'.'+crypto.randomBytes(8).toString('hex')+'.part';let res,total=0,last=0,actual;
 try{
  await fsp.mkdir(path.dirname(destination),{recursive:true});
  res=await openResponse(url,{'Accept':'application/octet-stream'},controller.signal,request);
  const length=declaredSize(res);if(length!==null&&length!==size)throw Error('Dimensione aggiornamento non valida');
  const sha=crypto.createHash('sha256');
  const verify=new Transform({transform(chunk,encoding,callback){
   total+=chunk.length;if(total>size){callback(Error('Dimensione aggiornamento non valida'));return;}
   sha.update(chunk);const now=Date.now();if(now-last>=100||total===size){last=now;try{onProgress(total,size);}catch{}}
   callback(null,chunk);
  }});
  await pipeline(res,verify,fs.createWriteStream(temp,{flags:'wx',mode:0o600}),{signal:controller.signal});
  if(!res.complete||total!==size)throw Error('Download aggiornamento incompleto');
  actual=sha.digest('hex');if(actual!==expected.toLowerCase())throw Error('Verifica SHA-256 aggiornamento fallita');
  const persisted=await verifyPersisted(temp,size,actual,controller.signal);
  if(!sameFile(persisted,await fsp.lstat(temp)))throw Error('File aggiornamento sostituito prima della consegna');
  controller.signal.throwIfAborted();
  // Atomic replace; the old verified file remains available on any failure.
  await fsp.rename(temp,destination);
  return {size:total,sha256:actual};
 }finally{clearTimeout(timer);if(res&&!res.complete)res.destroy();await fsp.rm(temp,{force:true}).catch(()=>{});}
}
module.exports={readSmall,streamVerified,LIMIT,verifyPersisted};
