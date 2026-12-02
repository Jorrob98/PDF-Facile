'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {createVault}=require('./app/recovery-main.cjs');
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'docfix-vault-boundaries-'));
 let time=Date.now();const opts={available:()=>true,seal:x=>Buffer.from(x,'hex'),unseal:x=>x.toString('hex'),now:()=>time};
 try{
  let v=createVault(dir,opts);const bytes=Buffer.from('anonymous fixture'),id=await v.store(bytes),meta={hash:id,name:'fixture.jpg',size:bytes.length,type:'image/jpeg',lastModified:1,mode:'auto'};
  await v.commit([meta]);const manifest=path.join(dir,'draft.bin'),key=path.join(dir,'key.bin'),object=path.join(dir,'objects',id+'.bin');
  const original=await fs.readFile(manifest),keyBytes=await fs.readFile(key),objectBytes=await fs.readFile(object);
  await assert.rejects(v.commit(Array(1)),/File di ripristino/);assert.deepEqual(await fs.readFile(manifest),original);
  time-=120000;await assert.rejects(v.list(),/Data copia/);assert.deepEqual(await fs.readFile(manifest),original);time+=120000;
  await fs.unlink(key);v=createVault(dir,opts);await assert.rejects(v.store(bytes),/Chiave mancante/);await assert.rejects(fs.stat(key),{code:'ENOENT'});assert.deepEqual(await fs.readFile(manifest),original);await fs.writeFile(key,keyBytes);
  v=createVault(dir,opts);assert.deepEqual(Buffer.from(await v.read(id)),bytes);
  await fs.truncate(manifest,256*1024*1024);v=createVault(dir,opts);await assert.rejects(v.list(),/Dimensione/);await fs.writeFile(manifest,original);
  await fs.truncate(key,256*1024*1024);v=createVault(dir,opts);await assert.rejects(v.list(),/Dimensione/);await fs.writeFile(key,keyBytes);
  await fs.truncate(object,256*1024*1024);v=createVault(dir,opts);await assert.rejects(v.read(id));await assert.rejects(v.commit([meta]));assert.deepEqual(await fs.readFile(manifest),original);assert.equal(await v.store(bytes),id);assert.deepEqual(Buffer.from(await v.read(id)),bytes);
  assert.notDeepEqual(await fs.readFile(object),objectBytes);assert.equal((await fs.stat(object)).size,bytes.length+28);
  const start=performance.now();for(let i=0;i<1000;i++){await v.commit([meta]);if(i%25===0)v=createVault(dir,opts);assert.deepEqual(Buffer.from(await v.read(id)),bytes);}
  console.log(JSON.stringify({pass:true,cycles:1000,elapsedMs:Math.round(performance.now()-start),rssMiB:Math.round(process.memoryUsage().rss/1048576),sparseManifestRejected:true,clockRollbackPreserved:true,missingKeyPreserved:true,oversizeFilesRejected:true,repairedObject:true}));
 }finally{await fs.rm(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
