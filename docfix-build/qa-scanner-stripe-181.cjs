'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'app/ocr-max.js'),'utf8');
const clip=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i);return src.slice(i,j);};
const correct=new Function(clip('function scannerStripeRGBA(','function directionalRescue(')+';return scannerStripeRGBA;')();
const w=320,h=256;
function fixture({axis='rows',width=2,delta=40,partial=false,rule=false,grid=false,colour=false,none=false}={}){
 const data=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const ink=x%24>=9&&x%24<12&&y%21>=5&&y%21<11;
  const band=axis==='rows'?y>=90&&y<90+width:x>=120&&x<120+width;
  const active=!none&&((band&&(!partial||(axis==='rows'?x<w/2:y<h/2)))||(grid&&x>=120&&x<122));
  let v=ink?43:220;
  if(active)v=rule?40:Math.max(0,v-delta);
  const i=(y*w+x)*4;data[i]=v;data[i+1]=active&&colour?Math.min(255,v+55):v;data[i+2]=v;data[i+3]=255;
 }
 return data;
}
for(const opts of [{axis:'rows',width:1,delta:28},{axis:'columns',width:3,delta:40},{axis:'rows',width:4,delta:55}]){
 const d=fixture(opts),before=d.slice(),r=correct(d,w,h);assert.equal(r?.axis,opts.axis);assert.equal(r.bands,1);
 let n=0;
 for(let i=0;i<d.length;i+=4){
  const x=i/4%w,y=Math.floor(i/4/w),band=opts.axis==='rows'?y>=90&&y<90+opts.width:x>=120&&x<120+opts.width;
  assert.equal(d[i+3],before[i+3]);
  if(!band||before[i]<105)assert.equal(d[i],before[i]);
  else if(d[i]>before[i]){n++;assert.ok(d[i]-before[i]<=32);assert.ok(d[i]<=220);}
 }
 assert.ok(n>100);
}
for(const opts of [{none:true},{width:12},{partial:true},{rule:true},{grid:true},{colour:true},{delta:8}]){
 const d=fixture(opts),before=d.slice();assert.equal(correct(d,w,h),null);assert.deepEqual(d,before);
}
assert.equal(correct(new Uint8Array(4),1,1),null);
assert.ok(src.includes('!directionalLightRGBA(img.data,c.width,c.height)&&!scannerStripeRGBA(img.data,c.width,c.height)'));
assert.ok(src.includes("if(current()&&needsRescue())await pass('directional-rescue'"));
console.log('PASS scanner stripe rescue: 3 narrow coherent bands, 7 abstentions, preserved dark strokes and other pixels, integrated OCR-only fallback');

 // Colour-photo correction is a separate manual review, never a consensus vote.
 const reviewSrc=fs.readFileSync(path.join(__dirname,'app','ocr-local-review.js'),'utf8'),win={};
 new Function('window',reviewSrc)(win);
 const photo=win.DocFixLocalBackgroundReview.photoLightRGBA;
 function photoFixture(mode){
  const w=320,h=256,d=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   let base=mode==='shadow'&&y>h*.55?120:200;
   if(mode==='dark')base=55;
   const ink=x%24>=9&&x%24<12&&y%21>=5&&y%21<11;
   const v=ink?15:base,i=(y*w+x)*4;
   d.set([v,mode==='neutral'?v:Math.min(255,v+30),v,255],i);
  }
  return d;
 }
 const colour=photoFixture('shadow'),before=colour.slice(),r=photo(colour,320,256);
 assert.ok(r?.changed>1000&&r.maxAdd<=32);
 for(let i=0;i<colour.length;i+=4){
  const delta=colour[i]-before[i];assert.ok(delta>=0&&delta<=32);assert.equal(colour[i+1]-before[i+1],delta);assert.equal(colour[i+2]-before[i+2],delta);assert.equal(colour[i+3],before[i+3]);if(before[i]===15)assert.equal(delta,0);
 }
 for(const mode of ['uniform','neutral','dark']){
  const d=photoFixture(mode),saved=d.slice();assert.equal(photo(d,320,256),null);assert.deepEqual(d,saved);
 }
 assert.equal(photo(new Uint8Array(4),1,1),null);
 assert.ok(src.includes("photo?'6':'11',false"));
 assert.ok(src.includes('consensusVotes:0,confidence:Math.max'));
 console.log('PASS photo light correction: capped equal-channel gain, dark text preserved, three abstentions and manual review-only integration');
