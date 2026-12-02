'use strict';
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {createVault}=require('./app/recovery-main.cjs');
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'docfix-recovery-171-'));
 const opts={available:()=>true,seal:x=>Buffer.from(x,'hex'),unseal:x=>x.toString('hex')};
 let v=createVault(dir,opts);
 const meta=(hash,bytes)=>({hash,name:'fixture.pdf',size:bytes.length,type:'application/pdf',lastModified:1,mode:'page'});
 const a=Buffer.from('anonymous old fixture'),b=Buffer.from('anonymous staged fixture');
 const count=Number(process.env.DOCFIX_RECOVERY_CYCLES||100);
 try{
  const id=await v.store(a);assert.deepEqual((await v.list()).items,[]);await v.commit([meta(id,a)]);
  const original=await fs.readFile(path.join(dir,'draft.bin'));
  const bid=await v.store(b),bf=path.join(dir,'objects',bid+'.bin');
  const bad=await fs.readFile(bf);bad[bad.length-1]^=1;await fs.writeFile(bf,bad);
  await assert.rejects(v.commit([meta(bid,b)]),/Integrità/);
  assert.deepEqual(await fs.readFile(path.join(dir,'draft.bin')),original);
  assert.deepEqual(Buffer.from(await v.read(id)),a);
  assert.equal(await v.store(b),bid);await v.commit([meta(bid,b)]);
  v=createVault(dir,opts);assert.deepEqual(Buffer.from(await v.read(bid)),b);
  const start=performance.now();
  for(let i=0;i<count;i++){
   const bytes=Buffer.from('anonymous fixture '+i),hash=await v.store(bytes);
   await v.commit([meta(hash,bytes),meta(hash,bytes)]);
   if(i%10===0)v=createVault(dir,opts);
   assert.deepEqual(Buffer.from(await v.read(hash)),bytes);
   assert.equal((await fs.readdir(path.join(dir,'objects'))).length,1);
  }
  console.log(JSON.stringify({pass:true,cycles:count,elapsedMs:Math.round(performance.now()-start),rssMiB:Math.round(process.memoryUsage().rss/1048576),sameLengthCorruptionRejected:true,oldManifestPreserved:true,stagedListPreserved:true,dedup:true}));
 }finally{await fs.rm(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
