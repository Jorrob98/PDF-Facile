'use strict';
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {createVault}=require('./app/recovery-main.cjs');
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'docfix-recovery-qa-'));
 let time=Date.now();
 // Test double for native key protection; actual DPAPI tested on Windows.
 const options={available:()=>true,seal:x=>Buffer.from(x,'hex'),unseal:x=>x.toString('hex'),now:()=>time};
 const bytes=Buffer.from('DOCFIX synthetic fixture only; no personal data');
 const metadata=id=>({hash:id,name:'fixture.pdf',size:bytes.length,type:'application/pdf',lastModified:1,mode:'page'});
 try{
  let v=createVault(dir,options);
  assert.deepEqual((await v.list()).items,[]);
  const id=await v.store(bytes);await v.commit([metadata(id)]);
  const encrypted=await fs.readFile(path.join(dir,'objects',id+'.bin'));
  assert.ok(!encrypted.includes(bytes),'original not stored in plaintext');
  const manifest=await fs.readFile(path.join(dir,'draft.bin'));
  assert.ok(!manifest.includes(Buffer.from('fixture.pdf')),'filename not plaintext');
  v=createVault(dir,options);
  assert.deepEqual((await v.list()).items,[metadata(id)]);
  assert.deepEqual(Buffer.from(await v.read(id)),bytes);
  assert.equal(await v.store(bytes),id,'content-addressed duplicate');
  await assert.rejects(()=>v.read('../secret'),/non valido/);
  await assert.rejects(()=>v.commit([{...metadata(id),size:bytes.length+1}]),/mancante/);
  assert.deepEqual(Buffer.from(await v.read(id)),bytes,'failed commit preserves previous draft');
  const damaged=Buffer.from(encrypted);damaged[damaged.length-1]^=1;
  await fs.writeFile(path.join(dir,'objects',id+'.bin'),damaged);
  await assert.rejects(()=>v.read(id));
  assert.equal(await v.store(bytes),id,'corrupted encrypted object is replaced');
  await v.commit([metadata(id)]);
  time+=25*3600*1000;
  assert.deepEqual((await v.list()).items,[],'expired draft removed');
  await assert.rejects(()=>fs.stat(dir),{code:'ENOENT'});
  assert.equal((await createVault(dir,{...options,available:()=>false}).list()).available,false);
  console.log('PASS: encrypted original and manifest, reopen, exact duplicate, atomic failed commit, authentication, expiry and no plaintext fallback');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
