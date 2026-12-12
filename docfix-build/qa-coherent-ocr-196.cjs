'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'app/ocr-max.js'),'utf8');
const i=src.indexOf('function coherentStrokeRGBA('),j=src.indexOf('function illuminationRescue(',i);
assert.ok(i>=0&&j>i);
const fn=new Function(src.slice(i,j)+';return coherentStrokeRGBA;')();
const w=160,h=144;
const make=()=>{const d=new Uint8ClampedArray(w*h*4);for(let i=0;i<d.length;i+=4)d.set([220,220,220,255],i);return d;};
const set=(d,x,y,v)=>d.set([v,v,v,255],(y*w+x)*4);
for(const horizontal of [false,true])for(const offset of [2,17,51,100,130])for(const delta of [12,25,40]){
 const d=make();
 for(let t=10;t<60;t++)set(d,horizontal?t:offset,horizontal?offset:t,220-delta);
 const before=d.slice(),r=fn(d,w,h);assert.ok(r?.changed>0);
 let count=0;
 for(let k=0;k<d.length;k+=4){
  const v=before[k];assert.ok(d[k]<=v&&v-d[k]<=10);assert.equal(d[k+1],d[k]);assert.equal(d[k+2],d[k]);assert.equal(d[k+3],255);
  if(d[k]<v){assert.equal(v,220-delta);count++;}
 }
 assert.equal(count,48);assert.equal(r.changed,count);
}
for(const type of ['blank','dot','strong','edge','color','transparent']){
 const d=make();
 if(type==='dot')set(d,40,40,195);
 if(type==='strong')for(let t=10;t<60;t++)set(d,40,t,60);
 if(type==='edge')for(let y=10;y<60;y++)for(let x=40;x<90;x++)set(d,x,y,195);
 if(type==='color')for(let t=10;t<60;t++)d.set([195,160,195,255],(t*w+40)*4);
 if(type==='transparent')for(let t=10;t<60;t++)d.set([195,195,195,100],(t*w+40)*4);
 const before=d.slice();assert.equal(fn(d,w,h),null);assert.deepEqual(d,before);
}
assert.equal(fn(new Uint8Array(4),1,1),null);
assert.ok(src.includes('if(coherentStrokeRGBA(d,w,h)){g.putImageData(image,0,0);return c;}'));
console.log('PASS 30 coherent stroke cases, 6 abstentions, bounded contrast and OCR-only integration');
