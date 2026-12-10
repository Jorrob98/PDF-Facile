'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'app/index.html'),'utf8');
const start=src.indexOf('function getMatrix(src,dst)'),end=src.indexOf('/* V7: document illumination model',start);
assert.ok(start>=0&&end>start);
function canvas(w=0,h=0){
 const c={width:w,height:h,data:null};
 c.getContext=()=>({
  getImageData(x,y,w,h){
   assert.ok(x>=0&&y>=0&&x+w<=c.width&&y+h<=c.height);
   const d=new Uint8ClampedArray(w*h*4);
   for(let yy=0;yy<h;yy++)for(let xx=0;xx<w;xx++)d.set(c.data.subarray(((y+yy)*c.width+x+xx)*4,((y+yy)*c.width+x+xx)*4+4),(yy*w+xx)*4);
   return {data:d};
  },createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(im){c.data=im.data}
 });
 return c;
}
const perspective=new Function('document','validQuad','area',src.slice(start,end)+';return perspective;')({createElement:()=>canvas()},()=>true,()=>1);
const q=[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];
for(const [w,h,limit] of [[101,65,50],[65,101,50],[151,99,80],[99,151,80],[111,111,70]]){
 const c=canvas(w,h);c.data=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4;c.data.set([30+Math.round(x/(w-1)*90),40+Math.round(y/(h-1)*90),75,255],i);
 }
 const original=c.data.slice(),out=perspective(c,q,limit);
 const at=(x,y)=>Array.from(out.data.subarray((y*out.width+x)*4,(y*out.width+x)*4+4));
 assert.deepEqual(at(0,0),[30,40,75,255]);
 assert.deepEqual(at(out.width-1,0),[120,40,75,255]);
 assert.deepEqual(at(0,out.height-1),[30,130,75,255]);
 assert.deepEqual(at(out.width-1,out.height-1),[120,130,75,255]);
 assert.ok(out.data.every((v,i)=>i%4!==2||v===75));
 assert.deepEqual(c.data,original);
 const skew=[{x:.05,y:.02},{x:.95,y:.06},{x:.98,y:.96},{x:.02,y:.90}];
 const rotated=perspective(c,skew,limit);
 assert.ok(rotated.data.every((v,i)=>i%4!==2||v===75));
 assert.deepEqual(c.data,original);
}
const c=canvas(101,101);c.data=new Uint8ClampedArray(101*101*4).fill(77);
const rect=[{x:.105,y:.105},{x:.895,y:.105},{x:.895,y:.895},{x:.105,y:.895}];
const result=perspective(c,rect,4200);
assert.equal(result.width,81);assert.equal(result.height,81);
assert.ok(result.data.every(v=>v===77));assert.ok(c.data.every(v=>v===77));
console.log('PASS perspective boundaries: 5 full-frame scaled and 5 skewed synthetic rasters; conservative native crop; source unchanged');
