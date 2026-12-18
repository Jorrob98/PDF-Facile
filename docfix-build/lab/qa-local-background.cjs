'use strict';
const assert=require('node:assert/strict');
const {localBackgroundRGBA:fn}=require('./local-background.cjs');
function fixture(w,h,p){const a=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++){let v=p(x,y);a.set(Array.isArray(v)?v:[v,v,v,255],(y*w+x)*4)}return a}
function reference(d,w,h){
 let a=Uint8Array.from({length:w*h},(_,k)=>Math.round(.299*d[k*4]+.587*d[k*4+1]+.114*d[k*4+2]));
 function line(s,vertical,radius,op){const b=new Uint8Array(s.length);for(let y=0;y<h;y++)for(let x=0;x<w;x++){let a=[];for(let t=-radius;t<=radius;t++){let xx=x+(vertical?0:t),yy=y+(vertical?t:0);if(xx>=0&&xx<w&&yy>=0&&yy<h)a.push(s[yy*w+xx])}b[y*w+x]=op(a)}return b}
 for(let max of [true,false])for(let vertical of [false,true])a=line(a,vertical,12,v=>max?Math.max(...v):Math.min(...v));
 for(let vertical of [false,true])a=line(a,vertical,4,v=>Math.round(v.reduce((s,n)=>s+n,0)/v.length));
 let n=0;for(let k=0;k<a.length;k++){let v=Math.round(.299*d[k*4]+.587*d[k*4+1]+.114*d[k*4+2]);if(a[k]-v>6)n++}
 if(n<32||n>a.length*.35)return null;
 const b=d.slice();for(let k=0;k<a.length;k++){let i=k*4,v=Math.round(.299*d[i]+.587*d[i+1]+.114*d[i+2]),out=Math.max(0,250-5*Math.max(0,a[k]-v-6));b[i]=b[i+1]=b[i+2]=out}return {data:b,evidence:n};
}
let count=0;
for(let [w,h] of [[128,128],[129,173],[173,129],[256,128]])for(let profile of [0,1,2]){
 const d=fixture(w,h,(x,y)=>{const v=218+Math.round(22*x/w)+Math.round(12*y/h);return (profile===0?(x>22&&x<80&&y%12===5):profile===1?(y>10&&y<110&&x%17===2):(x>20&&x<100&&x===y))?v-20:v});
 const before=d.slice(),expected=reference(before,w,h),r=fn(d,w,h);assert.ok(expected&&r);assert.equal(r.evidence,expected.evidence);assert.deepEqual(d,expected.data);assert.equal(r.scratchBytes,2*w*h+4*Math.max(w,h));count++;
}
for(let p of [()=>255,()=>220,(x,y)=>x===20&&y===20?[220,190,220,255]:220,(x,y)=>x===20&&y===20?[220,220,220,120]:220,(x,y)=>x===20&&y===20?205:220]){let d=fixture(128,128,p),before=d.slice();assert.equal(fn(d,128,128),null);assert.deepEqual(d,before);count++}
for(let [w,h,n] of [[127,128,127*128*4],[128,128,4],[Infinity,128,4],[6000001,128,4]]){let d=new Uint8ClampedArray(n),before=d.slice();assert.equal(fn(d,w,h),null);assert.deepEqual(d,before);count++}
console.log('PASS '+count+' cases: exact reference equivalence, memory accounting, abstention and malformed inputs');
