'use strict';
// Offline geometry and import checks; never use uploaded identity photographs.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'app/card-pair-proof.js'),'utf8');
const b=(x0,y0,x1,y1)=>[{x:x0,y:y0},{x:x1,y:y0},{x:x1,y:y1},{x:x0,y:y1}];
const original={width:1200,height:1600},scratch={width:900,height:1200};
const cards=[{quad:b(.06,.20,.38,.59),confidence:.89},
 {quad:b(.56,.20,.89,.59),confidence:.88}];
let inspected=0;
const host={DocFixScanner:{
 validQuad:q=>Array.isArray(q)&&q.length===4&&q.every(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.y>=0&&p.x<=1&&p.y<=1),
 resize:()=>scratch
},DocFixQuadAudit:{
 inspectCanvas:(canvas,quad)=>{
  assert.strictEqual(canvas,scratch);inspected++;
  return {verified:true,quad,confidence:.95,support:{sidesOk:4}};
 }
}};
vm.runInNewContext(src,{window:host,Math,Number,Array,console});
const api=host.DocFixPairProof;
assert.equal(api.geometry(original,cards).ok,true,'two separate physical card rectangles');
const proof=api.verify(original,cards);
assert.equal(proof.verified,true,'two candidate cards are both independently verified');
assert.equal(proof.cards.length,2);
assert.ok(proof.cards.every(c=>c.physicallyVerified===true));
assert.equal(inspected,2,'both cards must pass separately');
assert.equal(scratch.width,1,'temporary geometry image is disposed');
assert.equal(original.width,1200,'untouched original is preserved');
const invalid=[
 {quad:b(.06,.20,.38,.59),confidence:.89},
 {quad:b(.19,.23,.48,.56),confidence:.89}
];
assert.equal(api.verify(original,invalid).verified,false,'overlapping face-like boxes are rejected');
const tiny=[cards[0],{quad:b(.60,.31,.68,.41)}];
assert.equal(api.verify(original,tiny).verified,false,'printed rectangle does not count as second document');
const unbalanced=[cards[0],{quad:b(.51,.2,.99,.81)}];
assert.equal(api.verify(original,unbalanced).verified,false,'inconsistent card sizes do not count as pair');
host.DocFixQuadAudit.inspectCanvas=(canvas,quad)=>{
 if(quad===cards[1].quad)return {verified:false,reason:'missing edge'};
 return {verified:true,quad,confidence:.95,support:{sidesOk:4}};
};
assert.equal(api.verify(original,cards).verified,false,'one uncertain card prevents proof of both');
host.DocFixQuadAudit.inspectCanvas=()=>{throw Error('synthetic interrupted detector')};
assert.equal(api.verify(original,cards).verified,false,'detector error keeps safe fallback');
assert.equal(original.width,1200,'failure never damages original');
const index=fs.readFileSync(path.join(__dirname,'app/index.html'),'utf8');
assert.ok(index.includes('card-pair-proof.js'),'pair verifier loaded');
assert.ok(index.includes("if(multi?.length===2&&cropMode()==='smart'&&!projection)"),'legacy engine remains unchanged');
assert.ok(index.includes('const verified=pair?.verify?.(original,candidates);')&&index.includes('const pairDecision=decideTwoUpProof(original,multi);'),'original source is independently verified before any accepted crop');
assert.ok(index.includes("const sourceVerified=cropMode()==='smart'?(!uncertainPair||partialPairVerified)&&multi[i].physicallyVerified===true"),'two-up label alone is never physical proof');
assert.ok(index.includes('uncertainPair=true;multi=null;'),'invalid geometry keeps whole original');
assert.ok(index.includes('fixed.manualPending=true;fixed.cropVerified=false;fixed.cropped=false;'),'unverified two-card previews require review, never export-ready');
assert.ok(index.includes('processed:original,rotation:0,review:true,cropVerified:false'),'source must remain editable');
console.log('DocFix independent 2-up proof PASS: both edges, overlap, internal face, size, failure, rollback');

 const strong={sidesOk:4,coverage:[.91,.92,.95,.90],strength:45,areaChange:1};
 const attempt=(p=strong,quad=cards[0].quad,side=0)=>{host.DocFixQuadAudit.inspectCanvas=(canvas,q)=>q===cards[side].quad?{verified:true,quad,confidence:.95,support:p}:{verified:false};return api.verify(original,cards);};
 const a=attempt();assert.equal(a.verified,false);assert.equal(a.partialCards?.length,2);assert.equal(a.partialCards[0].physicallyVerified,true);assert.equal(a.partialCards[1].physicallyVerified,false);
 const reverse=attempt(strong,cards[1].quad,1);assert.equal(reverse.partialCards?.[1].physicallyVerified,true);
 for(const p of [{...strong,coverage:[.82,.9,.9,.9]},{...strong,coverage:[.9,.9,.9,NaN]},{...strong,coverage:[.9,.9,.9]},{...strong,strength:31},{...strong,areaChange:.93},{...strong,areaChange:1.11},{...strong,sidesOk:3}])assert.equal(attempt(p).partialCards,undefined);
 assert.equal(attempt(strong,b(.12,.25,.32,.50)).partialCards,undefined);
 assert.equal(attempt(strong,b(.45,.20,.77,.59)).partialCards,undefined);
 assert.ok(index.includes('partialPairVerified&&sourceVerified?multi[i].quad'));
 assert.ok(index.includes('if(uncertainPair&&(!partialPairVerified||!sourceVerified))'));
 console.log('PASS individual four-edge proof: 2 partial successes and 9 weak/shifted/overlap vetoes');

 // Actual two-scale gate logic with independent source samples.
 const strongSupport={sidesOk:4,coverage:[.91,.92,.93,.95],strength:48,areaChange:1};
 let samples=[],reads=0;
 host.DocFixScanner.resize=(o,n)=>{const c={width:Math.round(n*.75),height:n};samples.push(c);return c;};
 const run=(mode)=>{
  samples=[];reads=0;
  host.DocFixQuadAudit.inspectCanvas=(c,q)=>{
   reads++;
   if(q===cards[1].quad)return {verified:false};
   return {verified:true,quad:mode==='drift'&&c.height===1400?b(.08,.20,.40,.59):q,confidence:.93,
    support:mode==='weak'&&c.height===1400?{...strongSupport,coverage:[.8,.9,.9,.9]}:strongSupport,
    printedRim:mode==='rim'};
  };
  return api.verifyProtected(original,cards);
 };
 const dual=run('good');assert.equal(dual[0].physicallyVerified,true);assert.equal(dual[1].physicallyVerified,false);
 assert.equal(reads,3);assert.ok(samples.every(c=>c.width===1&&c.height===1));
 for(const mode of ['drift','weak','rim']){assert.equal(run(mode),null);assert.ok(samples.every(c=>c.width===1&&c.height===1));}
 assert.equal(api.verifyProtected({width:600,height:800},cards),null);
 assert.equal(original.width,1200);
 console.log('PASS two-scale recovered-pair proof: strong individual, drift/weak/rim/small-source vetoes, release of samples');
