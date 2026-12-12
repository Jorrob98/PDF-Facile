'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'app','index.html'),'utf8');
const i=src.indexOf('async function makeImageEntriesBase('),j=src.indexOf('async function makeImageEntriesPrimary(',i);
assert.ok(i>=0&&j>i);
const code=src.slice(i,j);
async function run({count=8,mode='mrz',failure='',alias=false}={}){
 const group=Array.from({length:count},(_,i)=>({quad:[i],agreement:true,independent:true,matchedSides:4}));
 const original={width:4000,height:3000},old={width:3000,height:2000},prior=[{original,processed:old}];
 const crops=[],rotations=[],samples=[];let calls=0,rotCalls=0;
 const canvas=(w,h)=>({width:w,height:h});
 const bytes=c=>c.width*c.height*4;
 const live=()=>[...crops,...rotations].reduce((n,c)=>n+(c.width>1&&c.height>1?bytes(c):0),0);
 const window={DocFixScanner:{validQuad:()=>true,process(){
  samples.push(live());calls++;
  if(failure==='process'&&calls===count)throw Error('last crop failed');
  if(alias&&calls===2)return crops[0];
  const c=mode==='layout'?canvas(1500,2400):canvas(2400,1500);crops.push(c);return c;
 }},DocFixOpenCV:{detectTextureGroups:async()=>group},DocFixVisionSupervisor:{proposeGroup:async()=>group},DocFixGroup2:{
 recognizeMRZOrientation:()=>mode==='mrz'?{trustworthy:true,angle:180}:mode==='none'?{trustworthy:true,angle:0}:null
 }};
 const rotate=c=>{rotCalls++;if(failure==='alias'&&rotCalls===count)return old;
  const r=failure==='invalid'&&rotCalls===count?canvas(0,0):canvas(c.height,c.width);rotations.push(r);return r;};
 const make=new Function('window','makeImageEntriesPrimary','documentMode','cropMode','verifyRecoveredGroup','nearlyBlankCandidate','rotate','qualityAudit',code+';return makeImageEntriesBase;')(window,async()=>prior,()=> 'auto',()=> 'smart',()=>group,()=>false,rotate,()=>({review:false,issues:[],metrics:{}}));
 const out=await make({name:'fixture.jpg'},1);
 assert.equal(original.width,4000);assert.equal(original.height,3000);
 if(failure||alias){
  assert.equal(out,prior);assert.equal(old.width,3000);
  assert.ok([...crops,...rotations].every(c=>c.width===1&&c.height===1));
 }else{
  assert.equal(out.length,count);assert.equal(old.width,1);
  assert.ok(out.every(e=>e.processed.width>1&&e.processed.height>1));
  assert.equal(new Set(out.map(e=>e.processed)).size,count);
  if(mode==='none'){assert.equal(rotations.length,0);assert.ok(crops.every(c=>c.width>1));}
  else {assert.ok(crops.every(c=>c.width===1&&c.height===1));assert.ok(rotations.every(c=>c.width>1));}
  const pageBytes=2400*1500*4;
  assert.equal(samples.at(-1),(count-1)*pageBytes);
  if(mode!=='none')assert.ok(samples.at(-1)<(count-1)*pageBytes*2);
 }
 return samples;
}
(async()=>{
 for(const count of [2,3,7,8])for(const mode of ['mrz','layout','none'])await run({count,mode});
 for(const failure of ['process','alias','invalid'])await run({failure});
 await run({alias:true});
 console.log('PASS 16 group memory scenarios: early rotation release, no-rotation, invalid and aliased previews, atomic rollback');
})().catch(error=>{console.error(error);process.exitCode=1;});
