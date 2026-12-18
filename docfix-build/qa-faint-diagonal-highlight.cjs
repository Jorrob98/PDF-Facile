'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'app/ocr-max.js'),'utf8');
const i=src.indexOf('function highlightContrastRGBA('),j=src.indexOf('function illuminationRescue(',i);
assert.ok(i>=0&&j>i);
const {highlightContrastRGBA:highlight,coherentStrokeRGBA:stroke}=new Function(src.slice(i,j)+';return {highlightContrastRGBA,coherentStrokeRGBA};')();
const w=240,h=160;
function fill(v){const d=new Uint8ClampedArray(w*h*4);for(let i=0;i<d.length;i+=4)d.set([v,v,v,255],i);return d;}
function set(d,x,y,v){d.set(Array.isArray(v)?v:[v,v,v,255],(y*w+x)*4);}
function points(dir,x,y,n){return Array.from({length:n},(_,i)=>dir==='down'?[x+i,y+i]:dir==='up'?[x+i,y-i]:dir==='vertical'?[x,y+i]:[x+i,y]);}
function check(d,orig,allowed,max){let changed=0;for(let i=0;i<d.length;i+=4){assert.equal(d[i+3],orig[i+3]);const diff=orig[i]-d[i];assert.ok(diff>=0&&diff<=max);assert.equal(orig[i+1]-d[i+1],diff);assert.equal(orig[i+2]-d[i+2],diff);if(diff){assert.ok(allowed.has(i/4));changed++;}}return changed;}
let count=0;
for(const dir of ['down','up'])for(const delta of [12,25,40])for(const x of [10,80,150]){
 const d=fill(220),ps=points(dir,x,dir==='up'?90:15,30);
 for(const [a,b] of ps)set(d,a,b,220-delta);
 const orig=d.slice(),r=stroke(d,w,h);assert.ok(r);assert.equal(check(d,orig,new Set(ps.map(([a,b])=>b*w+a)),10),28);assert.equal(r.changed,28);count++;
}
function patch(){const d=fill(220);for(let y=40;y<80;y++)for(let x=80;x<120;x++)set(d,x,y,255);return d;}
for(const dir of ['down','up','vertical','horizontal'])for(const v of [244,246,248]){
 const d=patch(),ps=points(dir,85,dir==='up'?70:45,20);
 for(const [a,b] of ps)set(d,a,b,v);
 const orig=d.slice(),r=highlight(d,w,h);assert.ok(r,dir+' '+v);assert.equal(check(d,orig,new Set(ps.map(([a,b])=>b*w+a)),20),18);assert.equal(r.changed,18);count++;
}
for(const type of ['clipped','uniform','dots','colour','alpha','gradient']){
 const d=patch();
 if(type==='uniform')for(let y=40;y<80;y++)for(let x=80;x<120;x++)set(d,x,y,246);
 if(type==='dots')for(let y=45;y<75;y+=4)for(let x=85;x<115;x+=4)set(d,x,y,246);
 if(type==='colour'||type==='alpha')for(const [x,y] of points('down',85,45,20))set(d,x,y,type==='colour'?[248,235,248,255]:[246,246,246,100]);
 if(type==='gradient')for(let y=40;y<80;y++)for(let x=80;x<120;x++)set(d,x,y,244+Math.floor((x-80)/8));
 const orig=d.slice();assert.equal(highlight(d,w,h),null,type);assert.deepEqual(d,orig);count++;
}
console.log('PASS '+count+' diagonal ridge, near-white highlight and abstention scenarios');
