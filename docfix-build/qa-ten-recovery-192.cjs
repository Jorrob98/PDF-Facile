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
const api=require('./app/recovery-pdf-plan.js'),manual=require('./app/docfix-manual-edit.js'),W=1000,H=1900;
const rects=Array.from({length:10},(_,i)=>[i%2?550:50,70+Math.floor(i/2)*365,400,250]);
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
for(const count of [9,10]){
 const group=regions.slice(0,count),original=fixture(rects.slice(0,count)),boxes=group.map(x=>x.quad);
 assert.equal(verify(original,group)?.length,count);
 assert.ok(original.reads.every(n=>n<W*H/3));
 assert.equal(verify(fixture(rects.slice(0,count),145,125),group)?.length,count);
 assert.equal(verify(fixture(rects.slice(0,count),132,125),group),null);
 assert.equal(verify(fixture(rects.slice(0,count-1)),group),null);
 assert.equal(verify(original,[...group.slice(0,-1),group[0]]),null);
 assert.equal(agree([{family:'ink',boxes},{family:'texture',boxes:boxes.slice().reverse()}]).length,count);
 assert.equal(window.DocFixVisionSupervisor.matchGroups(group,group.slice().reverse(),W,H).length,count);
 const contours=group.flatMap(x=>[{...x,family:'edge',score:1},{...x,family:'colour',score:.9}]);
 assert.equal(geom.consensus(contours).length,count);
 if(count===9)assert.equal(geom.consensus([...contours,{...regions[9],family:'edge',score:1}]).length,0);
 assert.equal(geom.consensus([...contours,{...group[0],family:'extra',score:1}]).length,count);
 const verified=group.map(x=>({...x,physicallyVerified:true}));
 assert.ok(manual.verifiedPadding(verified,{getItem:()=>JSON.stringify([.01,.01,.01])}).every(x=>x.learnedPadding===.01));
 const source={id:1,file:{name:'many.jpg'},imagePageCount:count,recoveryHash:'a',contentHash:'a'};
 const entries=group.map(g=>({kind:'raster',sourceIndex:1,original,processed:{width:400,height:250},sourceQuad:g.quad,rotation:0,cropVerified:true}));
 assert.equal(api.initializeCards(source,entries),true);
 const selected=[entries.at(-1),entries[0]],plans=api.capture([source],selected);
 assert.ok(plans);source.pdfPlan=plans.get(1);
 assert.deepEqual(api.resolve([source],entries).map(x=>x.entry),selected);
 assert.equal(api.resolve([source],entries.slice(0,-1)),null);
 const metadata=[{name:'many.jpg',pdfPlan:source.pdfPlan}],encoded=encode(metadata);
 assert.ok(encoded[0].extendedPdfPlanV4&&!encoded[0].extendedPdfPlanV3&&!encoded[0].pdfPlan);
 assert.deepEqual(decode(encoded),metadata);
 assert.throws(()=>decode([{...encoded[0],extendedPdfPlanV3:source.pdfPlan}]));
}
assert.equal(window.DocFixVisionSupervisor.matchGroups([...regions,regions[0]],[...regions,regions[0]],W,H),null);
assert.throws(()=>api.validate({version:3,kind:'cards',count:11}));
console.log('PASS nine/ten card source ROI audit, strict contrast, consensus, learned margins and rollback-compatible draft metadata');
