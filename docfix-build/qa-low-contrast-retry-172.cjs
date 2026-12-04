'use strict';
const assert=require('node:assert/strict');
const api=require('./app/docfix-portrait-pair-retry.js'),w=600,h=800;
function fixture(n,delta,noise=false){const d=new Uint8Array(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++){let k=(y*w+x)*4,v=230-Math.floor(y/100)+(noise?((x*13+y*7)%3-1):0);for(let z=0;z<n;z++){const top=55+z*(n===3?240:335),x0=285,ww=n===3?125:190,hh=n===3?200:300;if(x>=x0&&x<x0+ww&&y>=top&&y<top+hh)v-=delta;}d[k]=d[k+1]=d[k+2]=v;d[k+3]=255;}return d;}
for(const delta of [9,10,11,12,13,14]){
 const proposals=api.detectRGBA(fixture(2,delta),w,h);assert.equal(proposals?.length,2);
 for(let i=0;i<2;i++){const p=proposals[i];assert.equal(p.lowContrast,true);assert.equal(p.fitted,false);assert.ok(p.support.every(x=>x>=.73));
  const top=55+i*335;const ideal=[{x:285,y:top},{x:475,y:top},{x:475,y:top+300},{x:285,y:top+300}];assert.ok(p.quad.every((q,j)=>Math.hypot(q.x*w-ideal[j].x,q.y*h-ideal[j].y)<=10));
 }
}
assert.equal(api.detectRGBA(fixture(2,20),w,h)?.[0].lowContrast,false);
assert.equal(api.detectRGBA(fixture(2,12,true),w,h)?.length,2);
for(const n of [0,1,3])assert.equal(api.detectRGBA(fixture(n,12),w,h),null);
console.log('PASS low-contrast: six intensity differences, noisy pair, original high-contrast path and blank/single/triple rejection; provisional only');
