'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'app/index.html'),'utf8');
const clip=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i);return src.slice(i,j);};
const correct=new Function('const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));'+clip('function paperShadowRGBA(','function paperShadowCopy(')+';return paperShadowRGBA;')();
const model={variation:65,target:220,ambient:220,sample:()=>155},pixels=Uint8ClampedArray.from([155,155,155,255]);
for(const mod of [{target:NaN},{target:Infinity},{sample:null},{variation:NaN}]){
 const c=pixels.slice();assert.equal(correct(c,1,1,{...model,...mod}),false);assert.deepEqual(c,pixels);
}
const code=clip('function stripePdfEligible(','window.DocFixPDFVisualQA=Object.freeze');
async function run(failAt,enhance){
 const original={width:1000,height:800},p={kind:'raster',processed:original},calls=[],copies=[],notes=[],qa=[];
 const win={DocFixScanner:{process(c){if(failAt==='filter')throw Error('fixture');const copy={width:c.width,height:c.height};copies.push(copy);return copy;}},
 DocFixGroup5:{create:async(p,{encodeJPEG})=>{await encodeJPEG(p[0].processed);return 'PDF';}}};
 const fn=new Function('window','exportLayout','jpegBytes','progress','wait','verifyRasterVisual','console','note',
 code+';return exportRasterOffline;')(win,()=> 'document',async c=>{calls.push(c===original?'original':'corrected');if(failAt==='jpeg'&&c!==original)throw Error('fixture');},()=>{},async()=>{},async(b,p,m)=>{qa.push(p[0].processed);if(failAt==='verify'&&qa.length===1)throw Error('fixture');}, {warn(){}},x=>notes.push(x));
 let value,error;try{value=await fn([p],{enhance});}catch(e){error=e;}
 assert.ok(copies.every(c=>c.width===1&&c.height===1));assert.equal(original.width,1000);assert.equal(original.height,800);
 assert.ok(qa.every(c=>c===original));return {value,error,calls,notes};
}
(async()=>{
 for(const failure of ['filter','jpeg','verify']){
  const r=await run(failure,true);assert.equal(r.value,'PDF');assert.equal(r.calls.at(-1),'original');assert.equal(r.notes.length,1);
 }
 const clean=await run(null,true);assert.deepEqual(clean.calls,['corrected']);assert.equal(clean.notes.length,0);
 const plain=await run('verify',false);assert.ok(plain.error);assert.deepEqual(plain.calls,['original']);assert.equal(plain.notes.length,0);
 console.log('PASS shadow export fallback, unchanged source reference, malformed model rejection and no recursive retry on plain failure');
})().catch(error=>{console.error(error);process.exitCode=1;});
