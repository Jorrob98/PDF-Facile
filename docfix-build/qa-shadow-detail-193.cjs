'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'app/index.html'),'utf8');
const i=src.indexOf('function paperShadowRGBA('),j=src.indexOf('function paperShadowCopy(',i);
assert.ok(i>=0&&j>i);
const correct=new Function('const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));'+src.slice(i,j)+';return paperShadowRGBA;')();
const w=64,h=48,model={variation:65,target:220,ambient:220,sample:()=>155};
const make=(value=155)=>{const a=new Uint8ClampedArray(w*h*4);for(let k=0;k<a.length;k+=4)a.set([value,value,value,255],k);return a;};
const put=(a,x,y,r,g=r,b=r,alpha=255)=>a.set([r,g,b,alpha],(y*w+x)*4);
const pixel=(a,x,y)=>Array.from(a.slice((y*w+x)*4,(y*w+x)*4+4));
for(const [x,y] of [[10,10],[12,11],[31,22],[0,0],[63,47]]){
 const a=make();put(a,x,y,140);const before=a.slice();
 assert.equal(correct(a,w,h,model),true);
 assert.deepEqual(pixel(a,x,y),pixel(before,x,y));
 assert.deepEqual(pixel(a,40,30),[171,171,171,255]);
 for(let k=0;k<a.length;k++){assert.ok(a[k]>=before[k]&&a[k]-before[k]<=18);if(k%4===3)assert.equal(a[k],before[k]);}
}
const a=make();for(let x=10;x<40;x++)put(a,x,20,133);
put(a,10,5,160,100,100);put(a,12,5,155,155,155,100);put(a,14,5,40);
const before=a.slice();assert.equal(correct(a,w,h,model),true);
for(let x=10;x<40;x++)assert.deepEqual(pixel(a,x,20),pixel(before,x,20));
for(const x of [10,12,14])assert.deepEqual(pixel(a,x,5),pixel(before,x,5));
const clean=make(220);assert.equal(correct(clean,w,h,{...model,variation:7}),false);assert.deepEqual(clean,make(220));
const gradient=make();for(let y=0;y<h;y++)for(let x=0;x<w;x++)put(gradient,x,y,145+Math.floor(x/8));
assert.equal(correct(gradient,w,h,model),true);assert.ok(pixel(gradient,25,25)[0]>148);
const invalid=make();assert.equal(correct(invalid,w,h,{...model,sample:()=>NaN}),false);assert.deepEqual(invalid,make());
console.log('PASS faint grayscale strokes, edges, colour, alpha, smooth shadow, row boundaries and malformed model');
