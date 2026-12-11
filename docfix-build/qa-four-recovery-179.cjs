'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.join(__dirname,'app',f),'utf8');
const clip=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i);return s.slice(i,j);};
const html=read('index.html'),cv=read('docfix-opencv-geometry.js');
const area='const area=q=>Math.abs(q.reduce((s,p,i)=>s+p.x*q[(i+1)%q.length].y-p.y*q[(i+1)%q.length].x,0))/2;';
const overlap=new Function(area+clip(cv,'function overlap(','function consensus(')+';return overlap;')();
const window={DocFixScanner:{validQuad:new Function(clip(html,'function validQuad(','function downsample(')+';return validQuad;')(),resize:c=>c},DocFixOpenCV:{overlap}};
for(const p of ['card-quad-audit.js','card-pair-proof.js','docfix-vision-supervisor.js'])new Function('window',read(p))(window);
const recoverCode=clip(html,'function verifyRecoveredGroup(','async function makeImageEntriesPrimary(');
const pad=clip(html,'function expandQuadSafe(','// Preserve the bottom MRZ');
const verify=new Function('window',pad+recoverCode+';return verifyRecoveredGroup;')(window);
const W=1000,H=880,rects=[[55,65,420,280],[525,65,420,280],[55,520,420,280],[525,520,420,280]];
const quad=(x,y,w,h)=>[{x:x/W,y:y/H},{x:(x+w)/W,y:y/H},{x:(x+w)/W,y:(y+h)/H},{x:x/W,y:(y+h)/H}];
const group=rects.map(r=>({quad:quad(...r),agreement:true,independent:true,matchedSides:4}));
function fixture(fg,bg,rectangles=rects){
 const data=new Uint8ClampedArray(W*H*4);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const v=rectangles.some(([l,t,w,h])=>x>=l&&x<l+w&&y>=t&&y<t+h)?fg:bg,i=(y*W+x)*4;
  data[i]=data[i+1]=data[i+2]=v;data[i+3]=255;
 }
 return {width:W,height:H,getContext:()=>({getImageData:()=>({data})})};
}
for(const [fg,bg] of [[220,55],[180,120],[160,125],[145,125]]){
 const c=fixture(fg,bg),v=verify(c,group);assert.equal(v?.length,4);assert.ok(v.every(r=>r.physicallyVerified));assert.equal(c.width,W);
}
assert.equal(verify(fixture(132,125),group),null);
assert.equal(verify(fixture(220,55,rects.slice(0,3)),group),null);
assert.equal(verify(fixture(220,55),[...group.slice(0,3),group[2]]),null);
const agree=new Function('overlap',clip(cv,'function agreeTextureGroups(','async function detectTextureGroups(')+';return agreeTextureGroups;')(overlap);
const boxes=group.map(x=>x.quad);
assert.equal(agree([{family:'ink',boxes},{family:'texture',boxes:boxes.slice().reverse()}]).length,4);
assert.equal(agree([{family:'ink',boxes},{family:'ink',boxes}]).length,0);
const api=require('./app/recovery-pdf-plan.js');
const original=fixture(160,125);
const source={id:1,file:{name:'four.jpg'},imagePageCount:4,recoveryHash:'a',contentHash:'a'};
const pdf={id:2,file:{name:'test.pdf'},pdfPageCount:2,recoveryHash:'b',contentHash:'b'};
const entries=group.map(g=>({kind:'raster',sourceIndex:1,original,processed:{width:420,height:280},sourceQuad:g.quad,rotation:0,cropVerified:true}));
const docs=[0,1].map(i=>({kind:'vector',sourceIndex:2,sourcePageIndex:i,original:{width:600,height:800},processed:{width:600,height:800}}));
assert.equal(api.initializeCards(source,entries),true);
entries[2].cardRecoveryEdit=api.captureCardEdit(entries[2],'crop');
const wanted=[entries[3],docs[1],entries[2],entries[0],docs[0]],plans=api.capture([source,pdf],wanted);
assert.ok(plans);source.pdfPlan=plans.get(1);pdf.pdfPlan=plans.get(2);
assert.equal(source.pdfPlan.count,4);
const rebuilt=entries.map(e=>({...e,cardRecoveryEdit:null}));
assert.equal(api.initializeCards(source,rebuilt),true);
const restored=api.resolve([source,pdf],[...rebuilt].reverse().concat(docs));
assert.deepEqual(restored.map(x=>x.entry),[rebuilt[3],docs[1],rebuilt[2],rebuilt[0],docs[0]]);
assert.ok(restored[2].edit);
assert.equal(api.resolve([source,pdf],[...rebuilt.slice(0,3),...docs]),null);
assert.equal(api.resolve([source,pdf],[...rebuilt.slice(0,3),rebuilt[2],...docs]),null);
assert.equal(api.initializeCards(source,[...entries,entries[0]]),false);
async function recover(refined,fail=false){
 const old={kind:'raster',original,processed:{width:600,height:400},sourceQuad:group[0].quad};
 const prior=[old],owned=[];let calls=0;
 const ctx={...window,DocFixScanner:{...window.DocFixScanner,process(){if(fail&&++calls===4)throw Error('fixture failure');const c={width:420,height:280};owned.push(c);return c;}},
 DocFixOpenCV:{overlap,detectTextureGroups:async()=>group},DocFixVisionSupervisor:{...window.DocFixVisionSupervisor,proposeGroup:async()=>refined},
 DocFixGroup2:{recognizeMRZOrientation:()=>({trustworthy:true,angle:0})}};
 const make=new Function('window','makeImageEntriesPrimary','documentMode','cropMode','nearlyBlankCandidate','rotate','qualityAudit',
  pad+recoverCode+';return makeImageEntriesBase;')(ctx,async()=>prior,()=> 'auto',()=> 'smart',()=>false,c=>c,()=>({review:false,issues:[],metrics:{}}));
 const result=await make({name:'fixture.jpg'},1);
 return {result,old,prior,owned};
}
(async()=>{
 const good=await recover(group);assert.equal(good.result.length,4);assert.ok(good.result.every(e=>e.cropVerified&&e.fourUp&&!e.manualPending));assert.equal(good.old.processed.width,1);
 for(const args of [[null,false],[group,true]]){
  const failed=await recover(...args);assert.equal(failed.result,failed.prior);assert.equal(failed.old.processed.width,600);assert.ok(failed.owned.every(c=>c.width===1));
 }
 assert.equal(original.width,W);
 console.log('PASS four-card pixel perimeter audit, weak/missing edge rejection, mixed PDF recovery and atomic group replacement');
})().catch(error=>{console.error(error);process.exitCode=1;});
