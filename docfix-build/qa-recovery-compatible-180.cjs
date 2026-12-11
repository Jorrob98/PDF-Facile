'use strict';
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {createVault}=require('./app/recovery-main.cjs');
const norm=n=>Math.round(n*100000)/100000;
const quad=(x,y)=>[{x,y},{x:norm(x+.2),y},{x:norm(x+.2),y:norm(y+.2)},{x,y:norm(y+.2)}];
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'docfix-compat-qa-'));
 const opts={available:()=>true,seal:x=>Buffer.from(x,'hex'),unseal:x=>x.toString('hex')};
 const bytes=[Buffer.from('anonymous four-card fixture'),Buffer.from('anonymous PDF fixture')];
 try{
  let vault=createVault(dir,opts),ids=[];
  for(const b of bytes)ids.push(await vault.store(b));
  const items=[
   {hash:ids[0],name:'fixture.jpg',size:bytes[0].length,type:'image/jpeg',lastModified:1,mode:'cards',pdfPlan:{version:3,kind:'cards',count:4,width:1000,height:800,anchors:[quad(.1,.1),quad(.5,.1),quad(.1,.5),quad(.5,.5)],pages:[{index:3,rank:0},{index:0,rank:2}]}},
   {hash:ids[1],name:'fixture.pdf',size:bytes[1].length,type:'application/pdf',lastModified:1,mode:'page',pdfPlan:{version:1,count:1,pages:[{index:0,rank:1}]}}
  ];
  await vault.commit(items);
  const manifest=path.join(dir,'draft.bin'),sealed=await fs.readFile(manifest),key=await fs.readFile(path.join(dir,'key.bin'));
  const d=crypto.createDecipheriv('aes-256-gcm',key,sealed.subarray(0,12));d.setAuthTag(sealed.subarray(12,28));
  const plain=Buffer.concat([d.update(sealed.subarray(28)),d.final()]);
  const raw=JSON.parse(plain.toString('utf8'));plain.fill(0);
  assert.ok(raw.items.every(x=>x.extendedPdfPlan&&!('pdfPlan' in x)));
  assert.equal(raw.items[0].extendedPdfPlan.count,4);
  // A legacy decoder ignores unknown properties. Its original metadata
  // has no unsupported plan, so it can still list and read originals.
  const legacy=raw.items.map(({extendedPdfPlan,...item})=>item);
  assert.deepEqual(legacy,items.map(({pdfPlan,...item})=>item));
  assert.ok(!sealed.includes(Buffer.from('fixture.jpg')));
  vault=createVault(dir,opts);
  assert.deepEqual((await vault.list()).items,items);
  for(let i=0;i<ids.length;i++)assert.deepEqual(Buffer.from(await vault.read(ids[i])),bytes[i]);
  await assert.rejects(vault.commit([{...items[0],size:bytes[0].length+1},items[1]]));
  assert.deepEqual(await fs.readFile(manifest),sealed);
  // Existing ordinary drafts retain the same legacy format.
  await vault.commit(legacy);assert.deepEqual((await vault.list()).items,legacy);
  for(let i=0;i<ids.length;i++)assert.deepEqual(Buffer.from(await vault.read(ids[i])),bytes[i]);
  console.log('PASS encrypted extended metadata roundtrip, original compatibility, atomic failed commit and legacy format');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
