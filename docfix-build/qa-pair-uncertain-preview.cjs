'use strict';
// Regression: one photographed pair must never collapse into one PDF page merely
// because physical edge verification is uncertain. The previews remain
// individually editable and excluded from export until manually confirmed.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'app/index.html'),'utf8');
const from=source.indexOf('function decideTwoUpProof(');
const to=source.indexOf('async function makeImageEntries(',from);
assert.ok(from>0&&to>from,'pair decision must be extracted from application');
const q=(x0,y0,x1,y1)=>[{x:x0,y:y0},{x:x1,y:y0},{x:x1,y:y1},{x:x0,y:y1}];
const pair=[{quad:q(.21,.12,.79,.32),confidence:.86},
            {quad:q(.21,.57,.79,.77),confidence:.86}];
const original={width:1200,height:1800};
const scanner={validQuad:a=>Array.isArray(a)&&a.length===4&&a.every(p=>p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1)};
const extract=win=>new Function('window',source.slice(from,to)+';return decideTwoUpProof;')(win);
const verified=extract({DocFixScanner:scanner,DocFixPairProof:{
 verify:()=>({verified:true,cards:pair.map(c=>({...c,physicallyVerified:true}))}),
 geometry:()=>({ok:true})
}})(original,pair);
assert.equal(verified.cards.length,2);
assert.equal(verified.needsReview,false,'verified pair has no manual block');
assert.ok(verified.cards.every(c=>c.physicallyVerified===true));
const unsure=extract({DocFixScanner:scanner,DocFixPairProof:{
 verify:()=>({verified:false,reason:'one of the four edges is too pale'}),
 geometry:()=>({ok:true})
}})(original,pair);
assert.equal(unsure.cards.length,2,'two independently plausible cards must retain separate previews');
assert.equal(unsure.needsReview,true,'provisional previews must require manual confirmation');
assert.strictEqual(unsure.cards[0],pair[0],'provisional candidate retains original geometry and provenance');
const invalid=extract({DocFixScanner:scanner,DocFixPairProof:{
 verify:()=>({verified:false,reason:'overlap'}),
 geometry:()=>({ok:false,reason:'overlap'})
}})(original,pair);
assert.equal(invalid.cards,null,'implausible paired geometry cannot be split');
assert.equal(invalid.needsReview,true);
assert.ok(source.includes("const conservativeSegment=!!projection||(uncertainPair&&!sourceVerified)"),
 'unverified pair must use conservative, source-first preview path');
assert.ok(source.includes("fixed.manualPending=true;fixed.cropVerified=false;fixed.cropped=false;"),
 'uncertain pair cannot become export-ready automatically');
assert.ok(source.includes("if(entries.some(e=>e.manualPending===true))"),
 'PDF export must reject pending previews');
// Manual commit moved to docfix-manual-edit.js. Exercise the actual
// delegated operation rather than looking for obsolete inline strings.
assert.ok(source.includes('window.DocFixManualEdit?.commit(e,editSource,editRotation,editQuad,mode,'));
const win={};new Function('window',fs.readFileSync(path.join(__dirname,'app/docfix-manual-edit.js'),'utf8'))(win);
const commit=win.DocFixManualEdit.commit;
for(const mode of ['full','crop']){
 const e={original,processed:{width:120,height:80},manualPending:true,cropVerified:false};
 const ok=commit(e,original,0,pair[0].quad,mode,{validQuad:scanner.validQuad,rotatedQuad:x=>x,crop:()=>({width:200,height:120}),quality:()=>({issues:[],review:false})});
 assert.equal(ok,true);assert.equal(e.manualPending,false);assert.equal(e.cropVerified,mode==='crop'?true:undefined);
}
const pending={original,processed:{width:120,height:80},manualPending:true,cropVerified:false};
assert.equal(commit(pending,original,0,null,'crop',{validQuad:scanner.validQuad}),false);
assert.equal(pending.manualPending,true);assert.equal(pending.cropVerified,false);
console.log('DocFix paired screenshot recovery PASS: 2 previews on audit uncertainty, export blocked, verified pair unchanged');

const start=source.indexOf('function padTwoCardQuad('),end=source.indexOf('function safeRefineMultiQuad(',start);
assert.ok(start>=0&&end>start);
const area=a=>Math.abs(a.reduce((sum,z,i)=>sum+z.x*a[(i+1)%4].y-z.y*a[(i+1)%4].x,0))/2;
const pad=new Function('window',source.slice(start,end)+';return padTwoCardQuad;')({DocFixScanner:{...scanner,area}});
const first=q(.15,.12,.85,.39),second=q(.15,.51,.85,.78);
const normal=pad(first,second,original),wide=pad(first,second,original,{conservative:true});
assert.ok(Math.abs(normal[2].y-(.39+.27*.047))<1e-9);
assert.ok(Math.abs(wide[2].y-(.39+.27*.075))<1e-9);
assert.ok(wide[2].y<second[0].y);assert.ok(wide[0].x<=first[0].x);
for(const [a,b] of [[first,q(.15,.391,.85,.661)],[q(.15,.15,.45,.65),q(.451,.15,.751,.65)],[q(.02,.02,.72,.28),q(.02,.4,.72,.66)]]){
 const c=pad(a,b,original,{conservative:true});
 assert.ok(c.every(z=>z.x>=0&&z.y>=0&&z.x<=1&&z.y<=1));
 assert.ok(area(c)>=area(a)*.999);
 const ov=Math.max(0,Math.min(c[2].x,b[2].x)-Math.max(c[0].x,b[0].x))*Math.max(0,Math.min(c[2].y,b[2].y)-Math.max(c[0].y,b[0].y));
 assert.ok(ov<=1e-8);
}
assert.ok(source.includes('conservative:!sourceVerified&&(uncertainPair||!!projection)'));
console.log('PASS conservative two-card padding: old verified margin retained, weak bottom protected, adjacent and frame guards');

 // Exercise the real normalization path; a hostile/shrunken neural
 // suggestion and a licence finish must not undo the protected crop.
 async function protectedNormalization(){
  const start=source.indexOf('async function normalizeKnownCard('),end=source.indexOf('// Never let an earlier 2-up success',start);
  assert.ok(start>=0&&end>start);
  const calls=[],protectedQuad=wide.map(z=>({...z})),shrunken=q(.25,.20,.75,.30);
  const win={DocFixScanner:{...scanner,area,process:(o,opts)=>{calls.push({kind:'warp',o,opts});return {width:700,height:440};}},
   DocFixVisionSupervisor:{propose:async()=>{calls.push({kind:'neural'});return {quad:shrunken,agreement:false};}},
   DocFixLicenceFinish:{correct:()=>{calls.push({kind:'licence'});return {applied:true,verified:true,canvas:{width:500,height:300}};}},
   DocFixGroup2:{recognizeMRZOrientation:()=>({trustworthy:true,angle:0})}};
  const run=new Function('window','cropMode','inferTextOrientation','textLines','qualityAudit',
   source.slice(start,end)+';return normalizeKnownCard;')(win,()=> 'smart',async()=>({trustworthy:false,angle:0}),()=>({vertical:false}),()=>({review:false,issues:[]}));
  for(const cardKind of ['generic','identity','cf','licence']){
   calls.length=0;
   const out=await run(original,protectedQuad,'sample',.86,{multiSafe:true,cardKind,conservativeSegment:true});
   assert.equal(calls.length,1);assert.equal(calls[0].kind,'warp');assert.strictEqual(calls[0].o,original);
   assert.deepEqual(calls[0].opts.quad,protectedQuad);assert.deepEqual(out.sourceQuad,protectedQuad);
   assert.equal(out.manualPending,true);assert.equal(out.cropVerified,false);assert.equal(out.cropped,false);
  }
  calls.length=0;
  const proven=await run(original,first,'sample',.86,{multiSafe:true,sourceVerified:true});
  assert.equal(calls.length,1);assert.deepEqual(calls[0].opts.quad,first);assert.equal(proven.cropVerified,true);assert.equal(proven.manualPending,false);
  calls.length=0;
  const other=await run(original,first,'sample',.86,{multiSafe:true});
  assert.equal(calls[0].kind,'neural');assert.equal(other.cropVerified,false);assert.equal(other.manualPending,true);
  console.log('PASS 6 actual normalization scenarios: protected region preserved, single warp, verified path unchanged and ordinary neural path retained');
 }
 protectedNormalization().catch(e=>{console.error(e);process.exitCode=1;});

const mixed=extract({DocFixScanner:scanner,DocFixPairProof:{
 verify:()=>({verified:false,partialCards:[{...pair[0],physicallyVerified:true},{...pair[1],physicallyVerified:false}],reason:'one proven'}),
 geometry:()=>({ok:true})
}})(original,pair);
assert.equal(mixed.partialVerified,true);assert.equal(mixed.needsReview,true);assert.equal(mixed.cards[0].physicallyVerified,true);assert.equal(mixed.cards[1].physicallyVerified,false);
console.log('PASS renderer retains individual verification without approving other card');

 // Rewarp source only on proof; preserve old previews on errors and never
 // approve the other card. Rotation and original identity stay unchanged.
 const startProtected=source.indexOf('function confirmProtectedTwoUp('),endProtected=source.indexOf('async function makeImageEntries(',startProtected);
 assert.ok(startProtected>=0&&endProtected>startProtected);
 function confirmFixture(mode){
  const firstOld={width:700,height:440},secondOld={width:700,height:440};
  const items=[first,second].map((sourceQuad,i)=>({kind:'raster',original,processed:i?secondOld:firstOld,sourceIndex:1,twoUp:true,splitCount:2,splitSlot:i,manualPending:true,cropVerified:false,rotation:0,sourceQuad,orientationReview:true}));
  let calls=0;const created=[];
  const win={DocFixScanner:{...scanner,process(o,opts){calls++;assert.strictEqual(o,original);assert.deepEqual(opts.quad,first);if(mode==='alias')return secondOld;const c={width:710,height:450};created.push(c);return c;}},
   DocFixPairProof:{verifyProtected:()=>mode==='no-proof'?null:[{quad:first,physicallyVerified:true},{quad:second,physicallyVerified:false}]}};
  const apply=new Function('window','rotate','multiCropHealthy','nearlyBlankCandidate','qualityAudit',source.slice(startProtected,endProtected)+';return confirmProtectedTwoUp;')(win,c=>c,()=>true,()=>mode==='blank',()=>({review:false,issues:[],metrics:{}}));
  const ok=apply(items);assert.equal(ok,mode==='good');
  assert.equal(items[0].cropVerified,mode==='good');assert.equal(items[0].manualPending,mode!=='good');assert.equal(items[1].manualPending,true);
  assert.strictEqual(items[1].processed,secondOld);assert.equal(secondOld.width,700);assert.equal(original.width,1200);
  assert.equal(firstOld.width,mode==='good'?1:700);
  if(mode==='good'){assert.equal(items[0].orientationReview,true);assert.equal(items[0].review,true);}
  if(mode==='blank')assert.ok(created.every(c=>c.width===1&&c.height===1));
 }
 for(const mode of ['good','alias','no-proof','blank'])confirmFixture(mode);
 console.log('PASS four actual recovered-preview commit scenarios: individual rewarp, alias/blank rollback, original preserved');
