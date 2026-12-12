'use strict';
// A single local practice draft. Original bytes only, never OCR results.
// Windows safeStorage protects the AES key; metadata and originals use GCM.
// No unencrypted fallback, no filesystem paths supplied by the renderer.
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {validate:validateEdit}=require('./recovery-edit.js');
const {validate:validatePdfPlan,isPdf}=require('./recovery-pdf-plan.js');
const MAX_FILE=45*1024*1024,MAX_TOTAL=100*1024*1024,MAX_FILES=12,TTL=24*3600*1000;
const validHash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
// Keep original bytes and legacy metadata readable by releases whose
// card-plan validator accepts only two or three cards. Store the complete
// cross-file order as optional authenticated metadata, never plaintext.
// Older versions ignore the optional metadata and recover originals only.
function encodeCompatibleItems(items){
 const extended=items.some(x=>x.pdfPlan?.kind==='cards'&&x.pdfPlan.count>3);
 const large=items.some(x=>x.pdfPlan?.kind==='cards'&&x.pdfPlan.count>4);
 const dense=items.some(x=>x.pdfPlan?.kind==='cards'&&x.pdfPlan.count>6);
 const extra=items.some(x=>x.pdfPlan?.kind==='cards'&&x.pdfPlan.count>8);
 const key=extra?'extendedPdfPlanV4':dense?'extendedPdfPlanV3':large?'extendedPdfPlanV2':'extendedPdfPlan';
 return extended?items.map(x=>{
  const {pdfPlan,...original}=x;
  return pdfPlan?{...original,[key]:pdfPlan}:original;
 }):items;
}
function decodeCompatibleItems(items){
 if(!Array.isArray(items))return items;
 const v1=items.some(x=>x?.extendedPdfPlan!=null),v2=items.some(x=>x?.extendedPdfPlanV2!=null),v3=items.some(x=>x?.extendedPdfPlanV3!=null),v4=items.some(x=>x?.extendedPdfPlanV4!=null);
 if(!v1&&!v2&&!v3&&!v4)return items;
 if(Number(v1)+Number(v2)+Number(v3)+Number(v4)>1||items.some(x=>x?.pdfPlan!=null))throw Error('Metadati ripristino incompatibili');
 const key=v4?'extendedPdfPlanV4':v3?'extendedPdfPlanV3':v2?'extendedPdfPlanV2':'extendedPdfPlan',min=v4?8:v3?6:v2?4:3;
 if(!items.some(x=>x?.[key]?.kind==='cards'&&x[key].count>min))throw Error('Piano esteso non valido');
 return Array.from(items,x=>{
  if(!x)return x;
  const {extendedPdfPlan,extendedPdfPlanV2,extendedPdfPlanV3,extendedPdfPlanV4,...original}=x;
  const plan=v4?extendedPdfPlanV4:v3?extendedPdfPlanV3:v2?extendedPdfPlanV2:extendedPdfPlan;
  return plan==null?original:{...original,pdfPlan:plan};
 });
}
function createVault(dir,{available,seal,unseal,now=Date.now}){
 const keyFile=path.join(dir,'key.bin'),manifestFile=path.join(dir,'draft.bin'),objects=path.join(dir,'objects');
 let key=null;
 // Check the open descriptor and cap the allocation even if a damaged file grows.
 async function boundedRead(file,max,exact){
  const h=await fs.open(file,'r');
  try{
   const st=await h.stat();
   if(!st.isFile()||st.size>max||(exact!==undefined&&st.size!==exact))throw Error('Dimensione copia di ripristino non valida');
   const b=Buffer.alloc(st.size);let offset=0;
   while(offset<b.length){const {bytesRead}=await h.read(b,offset,b.length-offset,offset);if(!bytesRead)throw Error('Copia di ripristino incompleta');offset+=bytesRead;}
   const tail=Buffer.alloc(1);if((await h.read(tail,0,1,offset)).bytesRead)throw Error('Copia di ripristino modificata durante la lettura');
   return b;
  }finally{await h.close();}
 }
 async function atomic(file,data){
  const temp=file+'.'+crypto.randomBytes(8).toString('hex')+'.tmp';
  try{
   const handle=await fs.open(temp,'wx',0o600);
   try{await handle.writeFile(data);await handle.sync();}finally{await handle.close();}
   await fs.rename(temp,file);
  }
  finally{await fs.rm(temp,{force:true}).catch(()=>{});}
 }
 async function getKey(create=false){
  if(!available())throw Error('Ripristino cifrato non disponibile su questo dispositivo');
  if(key)return key;
  try{
   const sealed=await boundedRead(keyFile,65536),decoded=unseal(sealed);
   if(!validHash(decoded))throw Error('Chiave di ripristino non valida');
   key=Buffer.from(decoded,'hex');
   return key;
  }catch(e){if(e.code!=='ENOENT'||!create)throw e;}
  // Do not create a replacement key over an existing encrypted manifest.
  try{await fs.stat(manifestFile);throw Error('Chiave mancante: copia di ripristino conservata');}
  catch(e){if(e.code!=='ENOENT')throw e;}
  await fs.mkdir(objects,{recursive:true});
  const fresh=crypto.randomBytes(32);
  await atomic(keyFile,seal(fresh.toString('hex')));key=fresh;return key;
 }
 function encrypt(data,k){
  const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',k,iv);
  const bytes=Buffer.concat([c.update(data),c.final()]);return Buffer.concat([iv,c.getAuthTag(),bytes]);
 }
 function decrypt(data,k){
  if(data.length<28)throw Error('Copia di ripristino incompleta');
  const d=crypto.createDecipheriv('aes-256-gcm',k,data.subarray(0,12));
  d.setAuthTag(data.subarray(12,28));return Buffer.concat([d.update(data.subarray(28)),d.final()]);
 }
 function validList(items){
  if(!Array.isArray(items)||items.length>MAX_FILES)throw Error('Elenco ripristino non valido');
  const out=Array.from(items,x=>{
   if(!x||!validHash(x.hash)||typeof x.name!=='string'||!x.name||x.name.length>240||
      /[\/\\\x00-\x1f]/.test(x.name)||!Number.isSafeInteger(x.size)||x.size<1||x.size>MAX_FILE)
    throw Error('File di ripristino non valido');
   return {hash:x.hash,name:x.name,size:x.size,type:String(x.type||'').slice(0,80),
    lastModified:Number.isSafeInteger(x.lastModified)?x.lastModified:0,
    mode:['page','cards'].includes(x.mode)?x.mode:'auto',...(x.edit==null?{}:{edit:validateEdit(x.edit)}),...(x.pdfPlan==null?{}:{pdfPlan:(()=>{const p=validatePdfPlan(x.pdfPlan);if(isPdf(x)!==(p.version===1))throw Error('Piano incompatibile con il file originale');return p;})()})};
  });
  if(out.reduce((n,x)=>n+x.size,0)>MAX_TOTAL)throw Error('Copia di ripristino troppo grande');
  return out;
 }
 async function clear(){if(key)key.fill(0);key=null;await fs.rm(dir,{recursive:true,force:true});}
 async function list(){
  if(!available())return {available:false,items:[]};
  let raw;
  try{raw=await boundedRead(manifestFile,65536);}
  catch(e){if(e.code==='ENOENT'){return {available:true,items:[]};}throw e;}
  const k=await getKey(),draft=JSON.parse(decrypt(raw,k).toString('utf8'));
  if(!Number.isFinite(draft?.time)||draft.time>now()+60000)throw Error('Data copia di ripristino non valida: copia conservata');
  if(now()-draft.time>TTL){
   await clear();return {available:true,items:[]};
  }
  return {available:true,time:draft.time,items:validList(decodeCompatibleItems(draft.items))};
 }
 async function store(bytes){
  if(!(bytes instanceof ArrayBuffer)&&!ArrayBuffer.isView(bytes))throw Error('Dati di ripristino non validi');
  const b=Buffer.from(bytes instanceof ArrayBuffer?bytes:bytes.buffer,bytes.byteOffset||0,bytes.byteLength);
  if(!b.length||b.length>MAX_FILE)throw Error('Dimensione file di ripristino non valida');
  const id=hash(b),k=await getKey(true),file=path.join(objects,id+'.bin');
  await fs.mkdir(objects,{recursive:true});
  // Rewrite only if missing or invalid; never trust a truncated object.
  let existing=false;
  try{const x=await boundedRead(file,b.length+28,b.length+28);const plain=decrypt(x,k);try{existing=hash(plain)===id;}finally{plain.fill(0);}}catch{}
  if(!existing)await atomic(file,encrypt(b,k));
  return id;
 }
 async function commit(items){
  const out=validList(items);
  if(!out.length){await clear();return;}
  const k=await getKey(true);
  // Authenticate every referenced object before replacing the previous index.
  // Size alone accepts same-length corruption. Read one object at a time.
  const checked=new Map();
  for(const x of out){
   if(checked.has(x.hash)){if(checked.get(x.hash)!==x.size)throw Error('Dimensione originale incoerente');continue;}
   const file=path.join(objects,x.hash+'.bin'),s=await fs.stat(file);
   if(s.size!==x.size+28)throw Error('Originale di ripristino mancante');
   let data;
   try{data=decrypt(await boundedRead(file,x.size+28,x.size+28),k);if(data.length!==x.size||hash(data)!==x.hash)throw Error('Hash non valido');}
   catch{throw Error('Integrità originale di ripristino non valida');}
   finally{if(data)data.fill(0);}
   checked.set(x.hash,x.size);
  }
  await atomic(manifestFile,encrypt(Buffer.from(JSON.stringify({time:now(),items:encodeCompatibleItems(out)})),k));
  const live=new Set(out.map(x=>x.hash+'.bin'));
  // The new manifest is already committed. A failed cleanup must not
  // report a failed checkpoint or delete any live object.
  for(const name of await fs.readdir(objects).catch(()=>[]))if(!live.has(name))await fs.rm(path.join(objects,name),{force:true}).catch(()=>{});
 }
 async function read(id){
  if(!validHash(id))throw Error('Riferimento ripristino non valido');
  const draft=await list(),item=draft.items.find(x=>x.hash===id);
  if(!item)throw Error('File non presente nella pratica salvata');
  const file=path.join(objects,id+'.bin'),s=await fs.stat(file);
  if(s.size!==item.size+28)throw Error('Originale di ripristino incompleto');
  const data=decrypt(await boundedRead(file,item.size+28,item.size+28),await getKey());
  try{
   if(data.length!==item.size||hash(data)!==id)throw Error('Verifica integrità originale fallita');
   return data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength);
  }finally{data.fill(0);}
 }
 return {list,store,commit,read,clear};
}
function registerRecovery({app,ipcMain,safeStorage,authorize}){
 const vault=createVault(path.join(app.getPath('userData'),'recovery-v1'),{
  available:()=>safeStorage.isEncryptionAvailable()&&(process.platform==='win32'||process.platform==='darwin'||(typeof safeStorage.getSelectedStorageBackend==='function'&&safeStorage.getSelectedStorageBackend()!=='basic_text')),
  seal:s=>safeStorage.encryptString(s),unseal:b=>safeStorage.decryptString(b)
 });
 let queue=Promise.resolve();
 for(const [name,fn] of Object.entries(vault)){
  ipcMain.handle('docfix:recovery:'+name,(event,...args)=>{
   if(!authorize(event))return {ok:false,error:'Accesso ripristino non autorizzato'};
   const job=queue.then(()=>fn(...args));
   queue=job.catch(()=>{});
   return job.then(value=>({ok:true,value})).catch(e=>({ok:false,error:String(e?.message||e)}));
  });
 }
}
module.exports={createVault,registerRecovery};
