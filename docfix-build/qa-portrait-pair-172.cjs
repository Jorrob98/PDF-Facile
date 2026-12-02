'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {detectRGBA,match}=require('./app/docfix-portrait-pair-retry.js');
const w=600,h=800;
function fixture(count=2,variant=0){const d=new Uint8Array(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++){let k=(y*w+x)*4,v=215-((y/30)|0);d[k]=v;d[k+1]=v;d[k+2]=v;d[k+3]=255;}
 for(let j=0;j<count;j++){let y0=55+j*(count===3?240:335),x0=variant?90:285,ww=count===3?125:190,hh=count===3?200:300;for(let y=y0;y<y0+hh;y++)for(let x=x0;x<x0+ww;x++){let k=(y*w+x)*4,border=x-x0<4||x0+ww-x<4||y-y0<4||y0+hh-y<4,ink=(x-x0)%21<4&&y-y0>20&&y0+hh-y>20;d[k]=border?45:ink?35:130;d[k+1]=border?85:ink?35:175;d[k+2]=border?125:ink?35:205;}}
 return d;}
const rect=(x0,y0,x1,y1)=>[{x:x0,y:y0},{x:x1,y:y0},{x:x1,y:y1},{x:x0,y:y1}];
for(const variant of [0,1]){const result=detectRGBA(fixture(2,variant),w,h);assert.equal(result?.length,2);assert.ok(result.every(c=>c.fitted));const previous=[{sourceQuad:rect(.01,.01,.98,.49)},{sourceQuad:rect(.01,.49,.98,.97)}];assert.ok(match(previous,result));assert.deepEqual(match(previous.slice().reverse(),result),result.slice().reverse());assert.equal(match([previous[0],previous[0]],result),null);assert.equal(match(result.map(c=>({sourceQuad:c.quad})),result),null);}
for(const n of [0,1,3])assert.equal(detectRGBA(fixture(n),w,h),null);
assert.equal(detectRGBA(new Uint8Array(4),w,h),null);
if(process.argv[2]){const real=detectRGBA(fs.readFileSync(process.argv[2]),w,h);assert.equal(real?.length,2);assert.ok(real[0].bounds.y1<real[1].bounds.y0);console.log(JSON.stringify({privateReal:true,boxes:real.map(c=>({fitted:c.fitted,bounds:c.bounds}))}));}
console.log('PASS: two separated vertical card proposals, reverse association, no blank/single/triple false split, no unnecessary replacement');
