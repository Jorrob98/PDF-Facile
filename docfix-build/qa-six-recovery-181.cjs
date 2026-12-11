'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.join(__dirname,'app',f),'utf8');
const clip=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i);return s.slice(i,j);};
const html=read('index.html'),cv=read('docfix-opencv-geometry.js'),main=read('recovery-main.cjs');
const geom=new Function(clip(cv,'const area=','function ready(')+';return {overlap,consensus};')();
const window={DocFixScanner:{validQuad:new Function(clip(html,'function validQuad(','function downsample(')+';return validQuad;')(),resize:c=>c},DocFixOpenCV:{overlap:geom.overlap}};
for(const p of ['card-quad-audit.js','card-pair-proof.js','docfix-vision-supervisor.js'])new Function('window',read(p))(window);
const recoverCode=clip(html,'function verifyRecoveredGroup(','async function makeImageEntriesPrimary(');
const pad=clip(html,'function expandQuadSafe(','// Preserve the bottom MRZ');
const verify=new Function('window',pad+recoverCode+';return verifyRecoveredGroup;')(window);
const agree=new Function('overlap',clip(cv,'function agreeTextureGroups(','async function detectTextureGroups(')+';return agreeTextureGroups;')(geom.overlap);
const {encode,decode}=new Function(clip(main,'function encodeCompatibleItems(','function createVault(')+';return {encode:encodeCompatibleItems,decode:decodeCompatibleItems};')();
const api=require('./app/recovery-pdf-plan.js'),W=1000,H=1000;
const rects=[[55,35,420,260],[525,35,420,260],[55,370,420,260],[525,370,420,260],[55,705,420,260],[525,705,420,260]];
const quad=(x,y,w,h)=>[{x:x/W,y:y/H},{x:(x+w)/W,y:y/H},{x:(x+w)/W,y:(y+h)/H},{x:x/W,y:(y+h)/H}];
const regions=rects.map(r=>({quad:quad(...r),agreement:true,independent:true,matchedSides:4}));
function fixture(rectangles,fg=220,bg=55){
 const data=new Uint8ClampedArray(W*H*4);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const v=rectangles.some(([l,t,w,h])=>x>=l&&x<l+w&&y>=t&&y<t+h)?fg:bg,i=(y*W+x)*4;
  data[i]=data[i+1]=data[i+2]=v;data[i+3]=255;
 }
 return {width:W,height:H,getContext:()=>({getImageData:()=>({data})})};
}
for(const count of [5,6]){
 const group=regions.slice(0,count),original=fixture(rects.slice(0,count)),boxes=group.map(x=>x.quad);
 assert.equal(verify(original,group)?.length,count);
 assert.equal(verify(fixture(rects.slice(0,count),145,125),group)?.length,count);
 assert.equal(verify(fixture(rects.slice(0,count),132,125),group),null);
 assert.equal(verify(fixture(rects.slice(0,count-1)),group),null);
 assert.equal(verify(original,[...group.slice(0,-1),group[0]]),null);
 assert.equal(agree([{family:'ink',boxes},{family:'texture',boxes:boxes.slice().reverse()}]).length,count);
 assert.equal(agree([{family:'ink',boxes},{family:'ink',boxes}]).length,0);
 assert.equal(window.DocFixVisionSupervisor.matchGroups(group,group.slice().reverse(),W,H).length,count);
 assert.equal(window.DocFixVisionSupervisor.matchGroups(group,group.slice(0,-1),W,H),null);
 const contours=group.flatMap(x=>[{...x,family:'edge',score:1},{...x,family:'colour',score:.9}]);
 assert.equal(geom.consensus(contours).length,count);
 const source={id:1,file:{name:'many.jpg'},imagePageCount:count,recoveryHash:'a',contentHash:'a'};
 const pdf={id:2,file:{name:'test.pdf'},pdfPageCount:2,recoveryHash:'b',contentHash:'b'};
 const entries=group.map(g=>({kind:'raster',sourceIndex:1,original,processed:{width:420,height:260},sourceQuad:g.quad,rotation:0,cropVerified:true}));
 const docs=[0,1].map(i=>({kind:'vector',sourceIndex:2,sourcePageIndex:i,original:{width:600,height:800},processed:{width:600,height:800}}));
 assert.equal(api.initializeCards(source,entries),true);
 entries[2].cardRecoveryEdit=api.captureCardEdit(entries[2],'crop');
 const selected=[entries.at(-1),docs[1],entries[2],entries[0],docs[0]],plans=api.capture([source,pdf],selected);
 assert.ok(plans);source.pdfPlan=plans.get(1);pdf.pdfPlan=plans.get(2);
 assert.equal(source.pdfPlan.count,count);
 const rebuilt=entries.map(e=>({...e,cardRecoveryEdit:null}));
 assert.equal(api.initializeCards(source,rebuilt),true);
 const restored=api.resolve([source,pdf],[...rebuilt].reverse().concat(docs));
 assert.deepEqual(restored.map(x=>x.entry),[rebuilt.at(-1),docs[1],rebuilt[2],rebuilt[0],docs[0]]);
 assert.ok(restored[2].edit);
 assert.equal(api.resolve([source,pdf],[...rebuilt.slice(0,-1),...docs]),null);
 const metadata=[{name:'many.jpg',pdfPlan:source.pdfPlan},{name:'test.pdf',pdfPlan:pdf.pdfPlan}];
 const encoded=encode(metadata);assert.ok(encoded.every(x=>x.extendedPdfPlanV2&&!x.pdfPlan&&!x.extendedPdfPlan));
 assert.deepEqual(decode(encoded),metadata);
 // 1.9.80 knows only extendedPdfPlan; this extra key is ignored by its original validator.
 const legacy=encoded.map(({extendedPdfPlanV2,...x})=>x);
 assert.deepEqual(legacy,[{name:'many.jpg'},{name:'test.pdf'}]);
 assert.throws(()=>decode([{...encoded[0],extendedPdfPlan:source.pdfPlan},encoded[1]]));
}
assert.equal(agree([{family:'ink',boxes:regions.slice(0,5).map(x=>x.quad)},{family:'texture',boxes:regions.slice(0,5).map(x=>x.quad)},{family:'ink',boxes:regions.map(x=>x.quad)},{family:'texture',boxes:regions.map(x=>x.quad)}]).length,0);
const ordinary=[{name:'old.pdf',pdfPlan:{version:1,count:1,pages:[{index:0,rank:0}]}}];
assert.deepEqual(encode(ordinary),ordinary);
const four=[{name:'four.jpg',pdfPlan:{kind:'cards',count:4}}];assert.ok(encode(four)[0].extendedPdfPlan);assert.deepEqual(decode(encode(four)),four);
async function recover(group,refined,fail=false){
 const original=fixture(rects.slice(0,group.length));
 const old={kind:'raster',original,processed:{width:600,height:400},sourceQuad:group[0].quad};
 const prior=[old],owned=[];let calls=0;
 const ctx={...window,DocFixScanner:{...window.DocFixScanner,process(){if(fail&&++calls===group.length)throw Error('fixture failure');const c={width:420,height:260};owned.push(c);return c;}},
 DocFixOpenCV:{overlap:geom.overlap,detectTextureGroups:async()=>group},DocFixVisionSupervisor:{...window.DocFixVisionSupervisor,proposeGroup:async()=>refined},
 DocFixGroup2:{recognizeMRZOrientation:()=>({trustworthy:true,angle:0})}};
 const make=new Function('window','makeImageEntriesPrimary','documentMode','cropMode','nearlyBlankCandidate','rotate','qualityAudit',
  pad+recoverCode+';return makeImageEntriesBase;')(ctx,async()=>prior,()=> 'auto',()=> 'smart',()=>false,c=>c,()=>({review:false,issues:[],metrics:{}}));
 const result=await make({name:'fixture.jpg'},1);return {result,old,prior,owned,original};
}
(async()=>{
 for(const count of [5,6]){
  const group=regions.slice(0,count),good=await recover(group,group);
  assert.equal(good.result.length,count);assert.ok(good.result.every(e=>e.cropVerified&&!e.manualPending&&e.splitCount===count));assert.equal(good.old.processed.width,1);
  for(const args of [[null,false],[group,true]]){
   const failed=await recover(group,...args);assert.equal(failed.result,failed.prior);assert.equal(failed.old.processed.width,600);assert.ok(failed.owned.every(c=>c.width===1));assert.equal(failed.original.width,W);
  }
 }
 console.log('PASS five/six-card source perimeter audit, independent contour consensus, mixed draft and compatibility metadata, atomic failure recovery');
})().catch(error=>{console.error(error);process.exitCode=1;});
