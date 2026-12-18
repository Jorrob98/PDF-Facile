'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const app=path.join(__dirname,'..','app'),manual=fs.readFileSync(path.join(app,'docfix-manual-edit.js'),'utf8'),cv=fs.readFileSync(path.join(app,'docfix-opencv-geometry.js'),'utf8'),html=fs.readFileSync(path.join(app,'index.html'),'utf8');
const clip=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert.ok(i>=0&&j>i);return s.slice(i,j)};
const geom=new Function(clip(cv,'const area=q=>','const cross=')+clip(cv,'function overlap(','function consensus(')+';return {overlap};')();
const moduleBox={exports:{}};new Function('module',manual)(moduleBox);const api=moduleBox.exports;
const rect=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
const fixture=(n)=>{const original={width:1800,height:3000},entries=Array.from({length:n},(_,i)=>({kind:'raster',original,processed:{width:480,height:300},sourceIndex:7,splitCount:n,splitSlot:i,sourceQuad:rect(.05+i%2*.5,.04+Math.floor(i/2)*.19,.4,.13),manualPending:true,cropVerified:false,textureRecovery:true,visionGroupAgreement:false,denseEdgeEvidence:{sides:4,coverage:[.91,.92,.93,.94],strength:45}}));return entries;};
let cases=0;
for(const n of [4,6,10]){
 const list=fixture(n);for(const e of list){assert.equal(api.rememberDenseProof(e),true);const before=JSON.stringify(e.sourceQuad),r=api.denseReviewSuggestion(e,list,geom.overlap);assert.ok(r?.denseProof);assert.deepEqual(r.quad,e.sourceQuad);assert.equal(r.learned,false);r.quad[0].x+=.001;assert.equal(JSON.stringify(e.sourceQuad),before);assert.equal(e.manualPending,true);assert.equal(e.cropVerified,false);}cases++;
}
for(const type of ['unbound','changed-quad','source-change','size-change','missing-peer','overlap','duplicate-slot','protected-peer','bad-source','wrong-count','nonfinite','bad-state','weak','bad-coverage','unverified-method']){
 const list=fixture(6),e=list[0];if(type==='weak')e.denseEdgeEvidence.strength=31;
 if(type==='bad-coverage')e.denseEdgeEvidence.coverage=[1,1,1,.82];
 if(type==='unverified-method')e.visionGroupAgreement=true;
 if(type!=='unbound')api.rememberDenseProof(e);
 if(type==='changed-quad')e.sourceQuad[0].x+=.001;
 if(type==='source-change')e.original={...e.original};
 if(type==='size-change')e.original.width++;
 if(type==='missing-peer')list.pop();
 if(type==='overlap')list[1].sourceQuad=rect(.06,.05,.4,.13);
 if(type==='duplicate-slot')list[1].splitSlot=0;
 if(type==='protected-peer')list[1].pageProtected=true;
 if(type==='bad-source')list[1].original={...e.original};
 if(type==='wrong-count')e.splitCount=3;
 if(type==='nonfinite')e.sourceQuad[0].x=NaN;
 if(type==='bad-state')e.manualPending=false;
 assert.equal(api.denseReviewSuggestion(e,list,geom.overlap),null,type);cases++;
}
const list=fixture(4),e=list[0];api.rememberDenseProof(e);const hooks={validQuad:()=>true,rotatedQuad:q=>q,crop:()=>({width:480,height:300}),quality:()=>({issues:[],review:false,metrics:{}})};
assert.equal(api.commit(e,e.original,0,e.sourceQuad,'crop',hooks),true);assert.equal(e.denseEdgeEvidence,undefined);assert.equal(e.manualPending,false);assert.equal(api.denseReviewSuggestion(e,list,geom.overlap),null);cases++;
assert.ok(html.includes('if(denseProvisional)for(const e of proposals)window.DocFixManualEdit?.rememberDenseProof?.(e)'));assert.ok(html.includes('denseReviewSuggestion?.(e,entries,window.DocFixOpenCV?.overlap)'));cases++;
// New regressions: revoked or mutated evidence must fail closed, without touching export state.
for(const type of ['failed-refresh','weakened-evidence','mutated-evidence','missing-evidence','invalid-size','negative-overlap','valid-refresh']){
 const list=fixture(4),e=list[0];assert.equal(api.rememberDenseProof(e),true);
 if(type==='failed-refresh'){e.denseEdgeEvidence.strength=31;assert.equal(api.rememberDenseProof(e),false);e.denseEdgeEvidence.strength=45;}
 if(type==='weakened-evidence')e.denseEdgeEvidence.coverage[0]=.82;
 if(type==='mutated-evidence')e.denseEdgeEvidence.coverage[0]=.90;
 if(type==='missing-evidence')delete e.denseEdgeEvidence;
 if(type==='invalid-size'){e.original.width=0;assert.equal(api.rememberDenseProof(e),false);e.original.width=1800;}
 if(type==='valid-refresh'){e.denseEdgeEvidence.strength=48;assert.equal(api.rememberDenseProof(e),true);}
 const suggestion=api.denseReviewSuggestion(e,list,type==='negative-overlap'?()=>({contain:-.1}):geom.overlap);
 assert.equal(!!suggestion,type==='valid-refresh',type);assert.equal(e.manualPending,true);assert.equal(e.cropVerified,false);cases++;
}
console.log('PASS '+cases+' dense editor suggestion, stale evidence rejection and manual confirmation cases');
