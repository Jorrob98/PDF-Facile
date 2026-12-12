'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'app/ocr-max.js'),'utf8');
const i=src.indexOf('function highlightContrastRGBA('),j=src.indexOf('function illuminationRescue(',i);
assert.ok(i>=0&&j>i);
const fn=new Function(src.slice(i,j)+';return highlightContrastRGBA;')();
const w=240,h=160;
function fixture({uniform=false,clipped=false,color=false,alpha=false,patchX=80,patchY=40}={}){
 const d=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const patch=uniform||x>=patchX&&x<patchX+40&&y>=patchY&&y<patchY+40;
  const ink=patch&&!clipped&&x%10===4;
  const v=patch?(ink?231:255):220;
  d.set([v,ink&&color?190:v,v,ink&&alpha?100:255],(y*w+x)*4);
 }
 return d;
}
for(const [patchX,patchY] of [[0,0],[20,20],[80,40],[180,100],[200,120]]){
 const d=fixture({patchX,patchY}),before=d.slice();
 const r=fn(d,w,h);assert.ok(r?.changed>0);
 let changed=0;
 for(let k=0;k<d.length;k+=4){
  const v=before[k];assert.equal(d[k+3],before[k+3]);
  if(v===231){assert.ok(d[k]<231&&231-d[k]<=20);changed++;}
  else assert.equal(d[k],v);
  assert.equal(d[k],d[k+1]);assert.equal(d[k],d[k+2]);
 }
 assert.equal(r.changed,changed);
}
for(const opts of [{uniform:true},{clipped:true},{color:true},{alpha:true}]){
 const d=fixture(opts),before=d.slice();assert.equal(fn(d,w,h),null);assert.deepEqual(d,before);
}
assert.equal(fn(new Uint8Array(4),1,1),null);
assert.ok(src.includes('if(highlightContrastRGBA(d,w,h)){g.putImageData(image,0,0);return c;}'));
console.log('PASS 5 localized highlights, 4 abstentions, clipping/colour/alpha preservation, OCR-only integration');
