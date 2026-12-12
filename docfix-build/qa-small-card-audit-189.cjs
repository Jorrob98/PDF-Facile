'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.join(__dirname,'app',f),'utf8');
const clip=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i);return s.slice(i,j);};
const html=read('index.html'),cv=read('docfix-opencv-geometry.js'),main=read('recovery-main.cjs');
const geom=new Function(clip(cv,'const area=','function ready(')+';return {overlap,consensus};')();
const window={DocFixScanner:{validQuad:new Function(clip(html,'function validQuad(','function downsample(')+';return validQuad;')(),resize:c=>c},DocFixOpenCV:{overlap:geom.overlap}};
for(const p of ['card-quad-audit.js','card-pair-proof.js','docfix-vision-supervisor.js'])new Function('window',read(p))(window);
const verify=new Function('window',clip(html,'function expandQuadSafe(','// Preserve the bottom MRZ')+clip(html,'function verifyRecoveredGroup(','async function makeImageEntriesBase(')+';return verifyRecoveredGroup;')(window);
const agree=new Function('overlap',clip(cv,'function agreeTextureGroups(','async function detectTextureGroups(')+';return agreeTextureGroups;')(geom.overlap);
const {encode,decode}=new Function(clip(main,'function encodeCompatibleItems(','function createVault(')+';return {encode:encodeCompatibleItems,decode:decodeCompatibleItems};')();
const W=1000,H=1500;
const rects=Array.from({length:8},(_,i)=>[i%2?550:50,70+Math.floor(i/2)*365,400,250]);
const quad=(x,y,w,h)=>[{x:x/W,y:y/H},{x:(x+w)/W,y:y/H},{x:(x+w)/W,y:(y+h)/H},{x:x/W,y:(y+h)/H}];
const regions=rects.map(r=>({quad:quad(...r),agreement:true,independent:true,matchedSides:4}));
function fixture(rectangles,fg=220,bg=55){
 const reads=[];
 return {width:W,height:H,reads,getContext:()=>({getImageData(x0,y0,w,h){
  reads.push(w*h);const data=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const v=rectangles.some(([l,t,r,b])=>x+x0>=l&&x+x0<l+r&&y+y0>=t&&y+y0<t+b)?fg:bg,i=(y*w+x)*4;
   data[i]=data[i+1]=data[i+2]=v;data[i+3]=255;
  }
  return {data};
 }})};
}
for(const count of [3,4,5,6]){
 const group=regions.slice(0,count),original=fixture(rects.slice(0,count));
 assert.equal(verify(original,group)?.length,count);
 assert.equal(original.reads.length,count);
 assert.ok(original.reads.every(n=>n<W*H/3));
 assert.equal(verify(fixture(rects.slice(0,count),145,125),group)?.length,count);
 assert.equal(verify(fixture(rects.slice(0,count),132,125),group),null);
 assert.equal(verify(fixture(rects.slice(0,count-1)),group),null);
 assert.equal(verify(original,[...group.slice(0,-1),group[0]]),null);
}
const large=[100,80,480,300],small=[[100,600,300,188],[550,900,300,188]];
const mixed=[large,...small],group=mixed.map(r=>({quad:quad(...r),agreement:true,independent:true,matchedSides:4}));
const photo=fixture(mixed);
assert.equal(verify(photo,group)?.length,3);
assert.equal(photo.reads.filter(n=>n===W*H).length,1);
assert.equal(photo.reads.length,3);
assert.equal(photo.width,W);assert.equal(photo.height,H);
console.log('PASS small-card ROIs in sparse and mixed groups, lazy full read, unchanged contrast gates and original preservation');
