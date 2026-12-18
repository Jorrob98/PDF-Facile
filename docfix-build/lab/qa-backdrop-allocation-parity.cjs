'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const s=fs.readFileSync(path.join(__dirname,'..','app','docfix-opencv-geometry.js'),'utf8');
const start=s.indexOf('function backdropSignals('),end=s.indexOf('function paleForegroundSignals(',start);
assert.ok(start>=0&&end>start);
const current=new Function(s.slice(start,end)+';return backdropSignals;')();
const reference=new Function("function backdropSignals(lab,w,h){\n  const signals=[];\n  for(const axis of [0,1]){\n   const n=axis===0?h:w,cross=axis===0?w:h,margin=Math.max(4,Math.round(cross*.06));\n   const left=new Float32Array(n*3),right=new Float32Array(n*3);\n   const pixel=(i,j,k)=>lab[((axis===0?i:j)*w+(axis===0?j:i))*3+k];\n   for(let i=0;i<n;i++)for(let k=0;k<3;k++){\n    const a=[],b=[];for(let j=0;j<margin;j++){a.push(pixel(i,j,k));b.push(pixel(i,cross-1-j,k));}\n    a.sort((x,y)=>x-y);b.sort((x,y)=>x-y);left[i*3+k]=(a[(margin-1)>>1]+a[margin>>1])/2;right[i*3+k]=(b[(margin-1)>>1]+b[margin>>1])/2;\n   }\n   const weights=Array.from({length:25},(_,i)=>Math.exp(-((i-12)**2)/(2*4.1**2))),sum=weights.reduce((a,b)=>a+b,0);\n   function smooth(input){const out=new Float32Array(input.length);for(let i=0;i<n;i++)for(let k=0;k<3;k++){let v=0;for(let j=0;j<25;j++)v+=weights[j]*input[Math.max(0,Math.min(n-1,i+j-12))*3+k];out[i*3+k]=v/sum;}return out;}\n   const a=smooth(left),b=smooth(right),signal=new Float32Array(w*h);\n   for(let y=0;y<h;y++)for(let x=0;x<w;x++){\n    const i=axis===0?y:x,t=(axis===0?x:y)/Math.max(1,cross-1),k=(y*w+x)*3;\n    signal[y*w+x]=Math.hypot(...[0,1,2].map(z=>lab[k+z]-a[i*3+z]-(b[i*3+z]-a[i*3+z])*t));\n   }\n   signals.push(signal);\n  }\n  return signals;\n }\n "+';return backdropSignals;')();
let seed=0x9e3779b9;function rng(){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0;}
let n=0,pixels=0;
for(const [w,h] of [[120,120],[121,137],[384,640],[640,384],[640,640]])for(const kind of ['uniform','gradient','texture','noise']){
 const d=new Uint8Array(w*h*3);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let k=0;k<3;k++){
  const i=(y*w+x)*3+k;
  d[i]=kind==='uniform'?70+k*40:kind==='gradient'?Math.round(20+110*x/w+60*y/h+k*20):kind==='texture'?((x%31<20&&y%27<18)?210:45)+k*10:rng()&255;
 }
 const before=d.slice(),old=reference(d,w,h),now=current(d,w,h);
 assert.equal(now.length,2);
 for(let i=0;i<2;i++)assert.deepEqual(now[i],old[i],w+'x'+h+' '+kind);
 assert.deepEqual(d,before);
 n++;pixels+=w*h;
}
console.log('PASS '+n+' backdrop signal exact equality cases; '+pixels+' input pixels; 2 planes each');
