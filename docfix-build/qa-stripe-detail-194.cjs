'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'app/ocr-max.js'),'utf8');
const i=src.indexOf('function scannerStripeRGBA('),j=src.indexOf('function directionalRescue(',i);
assert.ok(i>=0&&j>i);
const correct=new Function(src.slice(i,j)+';return scannerStripeRGBA;')();
const w=320,h=256;
function fixture(axis,offset,strokeWidth){
 const d=new Uint8ClampedArray(w*h*4);
 const idx=(v,u)=>(axis==='rows'?v*w+u:u*w+v)*4;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const v=axis==='rows'?y:x,u=axis==='rows'?x:y;
  const band=v>=90&&v<=91;
  const faint=band&&u>=offset&&u<offset+strokeWidth;
  const value=band?(faint?170:180):220;
  d.set([value,value,value,255],(y*w+x)*4);
 }
 return {d,idx};
}
let cases=0;
for(const axis of ['rows','columns'])for(const offset of [0,20,71,120,190])for(const width of [1,2]){
 const {d,idx}=fixture(axis,offset,width),before=d.slice();
 const result=correct(d,w,h,18);assert.equal(result?.axis,axis);
 for(let v=90;v<=91;v++)for(let u=offset;u<offset+width;u++){
  const k=idx(v,u);assert.equal(d[k],before[k]);assert.equal(d[k+1],before[k+1]);assert.equal(d[k+2],before[k+2]);
 }
 const k=idx(90,220);assert.equal(d[k],198);
 for(let k=0;k<d.length;k+=4){assert.equal(d[k+3],before[k+3]);assert.ok(d[k]>=before[k]&&d[k]-before[k]<=18);}
 cases++;
}
console.log('PASS '+cases+' narrow faint stroke cases in horizontal and vertical scanner bands');
