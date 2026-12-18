'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const html=fs.readFileSync(path.join(__dirname,'..','app','index.html'),'utf8'),cv=fs.readFileSync(path.join(__dirname,'..','app','docfix-opencv-geometry.js'),'utf8');
const a=html.indexOf('function planVerifiedGroupExtension('),b=html.indexOf('async function makeImageEntriesPrimary(',a);
assert.ok(a>=0&&b>a);
const areaCode=cv.slice(cv.indexOf('const area=q=>'),cv.indexOf('const cross=',cv.indexOf('const area=q=>')));
const overlapCode=cv.slice(cv.indexOf('function overlap('),cv.indexOf('function consensus('));
const geom=new Function(areaCode+overlapCode+';return {area,overlap};')();
const rect=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
const valid=q=>Array.isArray(q)&&q.length===4&&q.every((p,i)=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1&&((q[(i+1)%4].x-p.x)*(q[(i+2)%4].y-q[(i+1)%4].y)-(q[(i+1)%4].y-p.y)*(q[(i+2)%4].x-q[(i+1)%4].x))>1e-8);
const coords=Array.from({length:10},(_,i)=>rect(.045+(i%2)*.48,.025+Math.floor(i/2)*.195,.43,.165));
const clone=q=>q.map(p=>({...p}));
function setup(n,m,opts={}){
 const original={width:1200,height:1800,pixels:Uint8Array.from({length:1200*1800},(_,i)=>i%251)};
 const crop=q=>{const x=Math.round(q[0].x*original.width),y=Math.round(q[0].y*original.height),w=Math.round((q[1].x-q[0].x)*original.width),h=Math.round((q[3].y-q[0].y)*original.height),pixels=new Uint8Array(w*h);for(let row=0;row<h;row++)pixels.set(original.pixels.subarray((y+row)*original.width+x,(y+row)*original.width+x+w),row*w);return {width:w,height:h,pixels}};
 const entries=coords.slice(0,n).map((q,i)=>({kind:'raster',original,processed:crop(q),sourceQuad:clone(q),cropVerified:i===0,review:i!==0,manualPending:i!==0,rotation:0,splitSlot:i,splitCount:n,title:'old '+i,source:'photo.png',sourceIndex:7,extra:{sentinel:i}}));
 const group=coords.slice(0,m).map(q=>({quad:clone(q),physicallyVerified:true,agreement:true,independent:true,matchedSides:4}));
 if(m>10)group.push({...group[0],quad:rect(.48,.04,.05,.05)});
 let detection=0,propose=0,verify=0,process=0;const created=[];
 const scan={area:geom.area,validQuad:valid,process(o,s){process++;if(opts.throwAt===process)throw Error('crop failure');const c=opts.aliasAt===process?entries[0].processed:opts.duplicateAt===process?created[0]:crop(s.quad);if(!entries.some(e=>e.processed===c)&&!created.includes(c))created.push(c);return c}};
 const vision={compatible:(a,b)=>valid(a)&&valid(b)&&geom.overlap(a,b).iou>=.76,proposeGroup:async(o,g)=>{propose++;return opts.noAgreement?null:g},matchGroups:()=>null};
 const window={DocFixScanner:scan,DocFixVisionSupervisor:vision,DocFixOpenCV:{overlap:geom.overlap,detectTextureGroups:async()=>{detection++;return group}},DocFixGroup2:{recognizeMRZOrientation:()=>({trustworthy:true,angle:0})}};
 const deps={window,makeImageEntriesPrimary:async()=>entries,documentMode:()=>opts.page?'page':'auto',cropMode:()=>opts.manual?'manual':'smart',verifyRecoveredGroup:(o,g)=>{verify++;return opts.noProof?null:g},nearlyBlankCandidate:c=>opts.blankAt===created.indexOf(c)+1,rotate:c=>c,qualityAudit:()=>({review:false,issues:[],metrics:{}}),console:{warn(){}}};
 const run=new Function(...Object.keys(deps),html.slice(a,b)+';return makeImageEntriesBase;')(...Object.values(deps));
 return {entries,original,group,created,crop,counts:()=>({detection,propose,verify,process}),run:()=>run({name:'photo.png'},7,1,{})};
}
async function run(){
 let count=0;
 for(let m=2;m<=10;m++)for(let n of [1,m-1]){
  const t=setup(n,m),saved=t.entries.map(e=>({e,canvas:e.processed,w:e.processed.width,h:e.processed.height,quad:e.sourceQuad,fields:e.extra,oldSlot:e.splitSlot,oldCount:e.splitCount}));
  const bytes=t.original.pixels.slice(),out=await t.run();
  assert.equal(out.length,m);assert.equal(t.counts().process,m-n);assert.deepEqual(t.original.pixels,bytes);
  for(let i=0;i<n;i++){const o=out[i],s=saved[i];assert.equal(o.processed,s.canvas);assert.equal(o.processed.width,s.w);assert.equal(o.processed.height,s.h);assert.equal(o.sourceQuad,s.quad);assert.equal(o.extra,s.fields);assert.equal(o.cropVerified,s.e.cropVerified);assert.equal(s.e.splitSlot,s.oldSlot);assert.equal(s.e.splitCount,s.oldCount);}
  for(let i=n;i<m;i++){assert.deepEqual(out[i].processed.pixels,t.crop(coords[i]).pixels);assert.equal(out[i].cropVerified,true);}
  out.forEach((e,i)=>{assert.equal(e.splitSlot,i);assert.equal(e.splitCount,m);assert.equal(e.twoUp,m===2);assert.equal(e.threeUp,m===3);assert.equal(e.fourUp,m===4)});count++;
 }
 for(const type of ['page','manual','pageProtected','singleNearFrameProtected','contactGroup','manualSplitPair','sameCount','maxCount','overLimit','noAgreement','noProof','missingMatch','overlap','duplicateMatch','badPhysical','badQuad','throwAt','aliasAt','duplicateAt','blankAt']){
  const n=type==='maxCount'?10:type==='duplicateMatch'?2:1,m=type==='sameCount'?n:type==='overLimit'?11:type==='maxCount'?10:4;
  const opts={};if(['page','manual','noAgreement','noProof'].includes(type))opts[type]=true;if(['throwAt','aliasAt','duplicateAt','blankAt'].includes(type))opts[type]=2;
  const t=setup(n,m,opts);
  if(['pageProtected','singleNearFrameProtected','contactGroup','manualSplitPair'].includes(type))t.entries[0][type]=true;
  if(type==='missingMatch')t.group[0].quad=rect(.02,.85,.1,.07);
  if(type==='overlap')t.group[1].quad=rect(.06,.03,.43,.165);
  if(type==='duplicateMatch')t.entries[1].sourceQuad=clone(t.entries[0].sourceQuad);
  if(type==='badPhysical')t.group[2].physicallyVerified=false;
  if(type==='badQuad')t.group[2].quad[0].x=NaN;
  const before=t.entries.map(e=>({w:e.processed.width,h:e.processed.height,count:e.splitCount,slot:e.splitSlot})),out=await t.run();
  assert.equal(out,t.entries,type);assert.deepEqual(t.entries.map(e=>({w:e.processed.width,h:e.processed.height,count:e.splitCount,slot:e.splitSlot})),before,type);
  assert.ok(t.created.every(c=>c.width===1&&c.height===1),type);
  if(['page','manual','pageProtected','singleNearFrameProtected','contactGroup','manualSplitPair','maxCount'].includes(type))assert.equal(t.counts().detection,0,type);
  count++;
 }
 // Detection order must not move existing pages.
 const t=setup(2,5);t.group.reverse();const out=await t.run();assert.equal(out.length,5);assert.equal(out[0].processed,t.entries[0].processed);assert.equal(out[1].processed,t.entries[1].processed);assert.equal(out[2].sourceQuad,t.group[0].quad);count++;
 console.log('PASS '+count+' verified group extension, original preview preservation and atomic rollback cases');
}
run().catch(e=>{console.error(e);process.exitCode=1});
