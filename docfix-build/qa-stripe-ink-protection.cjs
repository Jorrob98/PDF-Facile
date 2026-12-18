'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'app/ocr-max.js'),'utf8');
const i=src.indexOf('function scannerStripeRGBA('),j=src.indexOf('function directionalRescue(',i);
assert.ok(i>=0&&j>i);
const correct=new Function(src.slice(i,j)+';return scannerStripeRGBA;')();
const w=320,h=256;let cases=0;
function fixture(axis,width,rgb){
 const d=new Uint8ClampedArray(w*h*4),idx=(v,u)=>(axis==='rows'?v*w+u:u*w+v)*4,n=axis==='rows'?h:w,m=axis==='rows'?w:h;
 for(let v=0;v<n;v++)for(let u=0;u<m;u++){
 const band=v>=90&&v<90+width,ink=band&&u>=40&&u<58;
 d.set([...(ink?rgb:band?[180,180,180]:[220,220,220]),255],idx(v,u));}
 return {d,idx};
}
for(const axis of ['rows','columns'])for(const width of [1,2,4])for(const rgb of [[170,170,170],[171,171,171],[172,172,172],[188,174,180],[174,188,180],[180,174,188]]){
 const {d,idx}=fixture(axis,width,rgb),before=d.slice();
 assert.equal(correct(d,w,h,18)?.axis,axis);
 for(let v=90;v<90+width;v++)for(let u=40;u<58;u++){const k=idx(v,u);assert.deepEqual(d.slice(k,k+4),before.slice(k,k+4));}
 for(let v=90;v<90+width;v++)for(let u=80;u<200;u++)assert.equal(d[idx(v,u)],198);
 for(let k=0;k<d.length;k+=4){assert.equal(d[k+3],before[k+3]);for(let c=0;c<3;c++)assert.ok(d[k+c]>=before[k+c]&&d[k+c]-before[k+c]<=18);}
 cases++;
}
for(const axis of ['rows','columns']){
 const {d}=fixture(axis,5,[170,170,170]),before=d.slice();assert.equal(correct(d,w,h,18),null);assert.deepEqual(d,before);cases++;
}
console.log('PASS '+cases+' broad faint ink and stripe rejection cases');
