'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const s=fs.readFileSync(path.join(__dirname,'..','app','docfix-opencv-geometry.js'),'utf8');
const a=s.indexOf('function paleForegroundSignals('),b=s.indexOf('function rotatedRegionEligible(',a);
assert.ok(a>=0&&b>a);
const fn=new Function(s.slice(a,b)+';return paleForegroundSignals;')();
const w=384,h=640;
function fixture(n,angle){const gray=new Uint8Array(w*h),expected=new Uint8Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){let v=55+Math.round(55*(x/w+y/h)/2);if(y%13===0)v-=8;gray[y*w+x]=v;}for(let i=0;i<n;i++){const cx=96+(i%2)*192,cy=65+Math.floor(i/2)*126,a=(i%2?angle:-angle)*Math.PI/180;for(let y=Math.max(0,cy-65);y<Math.min(h,cy+65);y++)for(let x=cx-65;x<cx+65;x++){const u=(x-cx)*Math.cos(a)+(y-cy)*Math.sin(a),v=-(x-cx)*Math.sin(a)+(y-cy)*Math.cos(a);if(Math.abs(u)<=51&&Math.abs(v)<=32){gray[y*w+x]=210;expected[y*w+x]=1;}}}return {gray,expected};}
let count=0;
for(const n of [4,6,10])for(const angle of [25,35,45]){const {gray,expected}=fixture(n,angle),before=gray.slice(),r=fn(gray,w,h);assert.ok(r);assert.deepEqual(gray,before);for(let i=0;i<gray.length;i++){assert.equal(r.raw[i]>r.threshold,!!expected[i]);assert.equal(r.relative[i]>35,!!expected[i]);}count++;}
for(const v of [60,220]){assert.equal(fn(new Uint8Array(w*h).fill(v),w,h),null);count++;}
const bright=new Uint8Array(w*h).fill(210);for(let y=0;y<40;y++)bright.fill(55,y*w,(y+1)*w);assert.equal(fn(bright,w,h),null);count++;
assert.equal(fn(new Uint8Array(20),w,h),null);count++;
assert.equal(fn(new Uint8Array(20),Infinity,h),null);count++;
console.log('PASS '+count+' pale foreground masks, original preservation and abstention cases');
