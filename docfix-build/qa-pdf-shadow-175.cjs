'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'app/index.html'),'utf8');
const clip=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i);return src.slice(i,j);};
const correct=new Function('const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));'+clip('function paperShadowRGBA(','function paperShadowCopy(')+';return paperShadowRGBA;')();
const model={variation:65,target:220,ambient:220,sample:(x,y)=>x<12?155:220};
const before=Uint8ClampedArray.from([155,155,155,255,40,40,40,255,150,90,90,255,255,255,255,255,155,155,155,100,220,220,220,255]);
for(let n=0;n<1000;n++){
 const d=before.slice();assert.equal(correct(d,6,1,{...model,sample:()=>155}),true);
 assert.equal(d[0],171);assert.deepEqual(d.slice(4),before.slice(4));
 for(const field of [{variation:7},{ambient:170},{sample:()=>100},{sample:()=>NaN}]){
  const c=before.slice();assert.equal(correct(c,6,1,{...model,...field}),false);assert.deepEqual(c,before);
 }
}
for(const width of [25,31,37,48]){
 const d=new Uint8ClampedArray(width*4);
 for(let x=0;x<width;x++)d.set([155,155,155,255],x*4);
 const orig=d.slice();assert.equal(correct(d,width,1,model),true);
 assert.ok(d.every((v,i)=>v>=orig[i]&&v-orig[i]<=18));
 assert.equal(d[(width-1)*4],155);
}
const processSource=clip('function process(source,state,limit=1200){','function analyzeLighting(');
for(let n=0;n<1000;n++){
 const source={width:4000,height:3000},allocated=[];
 const create=()=>{const c={width:500,height:400};allocated.push(c);return c;};
 const fn=new Function('resize','perspective','rotate','filter',processSource+';return process;')(
  ()=>create(),()=>create(),c=>create(),c=>create());
 const out=fn(source,{crop:true,rotation:90,filter:'paper-shadow'},1200);
 assert.equal(allocated.length,4);assert.ok(allocated.slice(0,-1).every(c=>c.width===1&&c.height===1));
 assert.equal(out.width,500);assert.equal(source.width,4000);assert.equal(source.height,3000);
 const fail=new Function('resize','perspective','rotate','filter',processSource+';return process;')(
  ()=>create(),()=>create(),c=>create(),()=>{throw Error('injected')});
 assert.throws(()=>fail(source,{crop:true,rotation:90},1200));
 assert.ok(allocated.slice(-3).every(c=>c.width===1&&c.height===1));assert.equal(source.width,4000);
}
assert.ok(src.includes("enhance===true&&pages.every(e=>e.kind==='raster')"));
assert.ok(src.includes("exportRasterOffline(entries,{enhance:$('pdf-quality').value==='shadow'&&!containsVector})"));
assert.ok(src.includes('await verifyRasterVisual(blob,pages,mode)'));
assert.ok(src.includes('await exportRasterOffline(pages);'));
console.log('PASS 1000 bounded shadow cases, 1000 scratch cleanup cases, tail interpolation and raster-only export contract');
