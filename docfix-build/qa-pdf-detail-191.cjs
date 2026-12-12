'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'app/index.html'),'utf8');
const i=src.indexOf('function missingRasterDetail('),j=src.indexOf('async function verifyRasterVisual(',i);
assert.ok(i>=0&&j>i);
const check=new Function(src.slice(i,j)+';return missingRasterDetail;')();
const w=160,h=120;
function fixture(bg=230){
 const d=new Uint8ClampedArray(w*h*4);
 for(let k=0;k<d.length;k+=4)d.set([bg,bg,bg,255],k);
 return d;
}
function block(d,x,y,bw,bh,v){
 for(let yy=y;yy<y+bh;yy++)for(let xx=x;xx<x+bw;xx++)d.set([v,v,v,255],(yy*w+xx)*4);
 return d;
}
const expected=block(fixture(),75,45,7,6,40);
const missing=fixture();
assert.equal(check(missing,expected,w,h),true);
assert.equal(check(expected,expected,w,h),false);
assert.equal(check(block(fixture(),76,46,7,6,50),expected,w,h),false);
assert.equal(check(block(fixture(245),75,45,7,6,65),expected,w,h),false);
assert.equal(check(fixture(),fixture(),w,h),false);
assert.equal(check(fixture(),block(fixture(),75,45,1,1,40),w,h),false);
assert.equal(check(fixture(),block(fixture(),0,0,7,6,40),w,h),true);
assert.equal(check(fixture(),block(fixture(),153,114,7,6,40),w,h),true);
assert.equal(check(fixture(),block(fixture(),75,45,7,6,180),w,h),false);
assert.throws(()=>check(new Uint8Array(4),expected,w,h));
assert.throws(()=>check(expected,expected,NaN,h));
assert.ok(src.includes('if(missingRasterDetail(d,e,actual.width,actual.height))throw Error'));
let total=0;
for(let y=8;y<104;y+=8)for(let x=8;x<144;x+=8){
 const ref=block(fixture(),x,y,7,6,40);
 assert.equal(check(missing,ref,w,h),true);
 assert.equal(check(ref,ref,w,h),false);total+=2;
}
console.log('PASS local detail loss guard, alignment tolerance, invalid data and '+total+' position checks');
