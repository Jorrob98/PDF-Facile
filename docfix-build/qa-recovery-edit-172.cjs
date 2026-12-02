'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const api=require('./app/recovery-edit.js'),{createVault}=require('./app/recovery-main.cjs');
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'docfix-edit-172-')),opts={available:()=>true,seal:x=>Buffer.from(x,'hex'),unseal:x=>x.toString('hex')};
 try{
 const quad=[{x:.08,y:.09},{x:.94,y:.10},{x:.90,y:.88},{x:.06,y:.85}],original={width:800,height:1200};
 const item={id:7,file:{name:'fixture.jpg',type:'image/jpeg'}};
 const entry=()=>({kind:'raster',sourceIndex:7,original,processed:{width:500,height:300},rotation:90,cropVerified:true,cropped:true,sourceQuad:quad});
 const helpers={rotate:(c,a)=>a%180?{width:c.height,height:c.width}:c,rotatedQuad:(q)=>q,validQuad:api.validQuad,crop:()=>({width:700,height:440}),quality:()=>({review:false,issues:[],metrics:{}})};
 const edit=api.capture(item,[entry()],'crop');assert.equal(edit.mode,'crop');assert.deepEqual(edit.quad,quad);
 assert.equal(api.capture(item,[entry(),entry()],'crop'),null);assert.equal(api.capture({...item,file:{name:'fixture.pdf'}},[entry()],'crop'),null);
 assert.equal(api.capture(item,[{...entry(),sourceIndex:8}],'crop'),null);assert.equal(api.capture(item,[{...entry(),cropVerified:false}],'crop'),null);
 assert.equal(api.capture(item,[{...entry(),splitCount:2}],'crop'),null);assert.equal(api.capture(item,[{...entry(),manualSplitPair:true}],'crop'),null);
 for(const invalid of [{...edit,rotation:45},{...edit,width:0},{...edit,version:99},{...edit,quad:[quad[0],quad[2],quad[1],quad[3]]},{...edit,quad:[{x:-1,y:0},...quad.slice(1)]}])assert.throws(()=>api.validate(invalid));
 let e=entry();assert.equal(api.restore(item,[e],edit,helpers),true);assert.equal(e.rotation,90);assert.equal(e.manualPending,true);assert.equal(e.cropVerified,false);assert.equal(e.geometryReview,true);assert.equal(e.visualProvisional,true);assert.equal(e.original,original);assert.equal(e.processed.width,700);
 e=entry();assert.equal(api.restore(item,[e,entry()],edit,helpers),false);assert.equal(e.cropVerified,true);
 assert.equal(api.restore(item,[{...entry(),original:{width:801,height:1200}}],edit,helpers),false);
 e=entry();const full=api.capture(item,[{...e,cropped:false,sourceQuad:null}],'full');assert.equal(full.quad,null);assert.equal(api.restore(item,[e],full,helpers),true);assert.equal(e.processed.width,1200);assert.equal(e.manualPending,true);
 let vault=createVault(dir,opts);const bytes=Buffer.from('anonymous fixture'),hash=await vault.store(bytes),meta={hash,name:'fixture.jpg',size:bytes.length,type:'image/jpeg',lastModified:1,mode:'auto'};
 await vault.commit([meta]);assert.equal((await vault.list()).items[0].edit,undefined); // backwards compatibility
 await vault.commit([{...meta,edit}]);vault=createVault(dir,opts);assert.deepEqual((await vault.list()).items[0].edit,edit);assert.deepEqual(Buffer.from(await vault.read(hash)),bytes);
 const encrypted=await fs.readFile(path.join(dir,'draft.bin'));assert.ok(!encrypted.includes(Buffer.from('quad'))&&!encrypted.includes(Buffer.from('fixture.jpg')));
 await assert.rejects(vault.commit([{...meta,edit:{...edit,rotation:45}}]));assert.deepEqual((await vault.list()).items[0].edit,edit);
 const cycles=Number(process.env.DOCFIX_EDIT_CYCLES||1000),start=performance.now();
 for(let i=0;i<cycles;i++){const value={...edit,rotation:[0,90,180,270][i%4]};await vault.commit([{...meta,edit:value}]);if(i%10===0)vault=createVault(dir,opts);assert.deepEqual((await vault.list()).items[0].edit,value);assert.deepEqual(Buffer.from(await vault.read(hash)),bytes);}
 console.log(JSON.stringify({pass:true,cycles,elapsedMs:Math.round(performance.now()-start),rssMiB:Math.round(process.memoryUsage().rss/1048576),legacy:true,invalidEditRejected:true,encrypted:true,restoreSafety:true,multiRejected:true}));
 }finally{await fs.rm(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
