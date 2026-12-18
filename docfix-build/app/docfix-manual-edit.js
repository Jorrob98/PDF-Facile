/* Prepare the entire manual edit before changing the current entry.
 * Scratch canvas ownership: never destroy the original, existing preview or active editor. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.DocFixManualEdit=api;})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 function commit(e,source,rotation,quad,mode,h){
  if(!e?.original||!source?.width||!source?.height||![0,90,180,270].includes(rotation)||!['crop','full'].includes(mode))return false;
  if(mode==='full'&&e.manualSplitPair===true)return false;
  const previous=e.processed;
  let result=null,success=false;
  try{
   if(mode==='crop'&&!h.validQuad(quad))return false;
   const sourceQuad=mode==='crop'?h.rotatedQuad(quad,(360-rotation)%360):null;
   if(sourceQuad&&!h.validQuad(sourceQuad))return false;
   result=mode==='crop'?h.crop(source,quad):source;
   if(!result||!Number.isSafeInteger(result.width)||!Number.isSafeInteger(result.height)||result.width<2||result.height<2)return false;
   const quality=h.quality(result,sourceQuad);
   if(!quality||!Array.isArray(quality.issues))return false;
   const patch={rotation,processed:result,cropped:mode==='crop',cropVerified:mode==='crop'?true:undefined,sourceQuad,vectorCrop:null,geometryReview:false,orientationReview:false,manualPending:false,visualProvisional:false,userOrientationConfirmed:true,ocrOrientationState:'manual',qualityReview:!!quality.review,qualityIssues:quality.issues,qualityMetrics:quality.metrics,review:!!quality.review,how:(mode==='crop'?'Ritaglio verificato':'Pagina completa · Verso confermato')+(quality.issues.length?' · '+quality.issues.join(' · '):'')};
   Object.assign(e,patch);denseProofs.delete(e);delete e.denseEdgeEvidence;success=true;return true;
  }catch{return false;}
  finally{if(!success&&result&&result!==source&&result!==previous&&result!==e.original)result.width=result.height=1;}
 }
 // Learn only small, symmetric outward margins from explicitly confirmed
 // edits. Persist anonymous bounded numbers, never photos, text, file names,
 // source coordinates or identities. These are review suggestions only.
 const key='docfix_review_padding_v1';
 const quad=q=>Array.isArray(q)&&q.length===4&&Array.from(q).every(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1)&&q.every((p,i)=>{
  const b=q[(i+1)%4],c=q[(i+2)%4];return (b.x-p.x)*(c.y-b.y)-(b.y-p.y)*(c.x-b.x)>.004;
 });
 const signature=q=>q.map(p=>p.x.toFixed(5)+','+p.y.toFixed(5)).join(';');
 const center=q=>({x:q.reduce((n,p)=>n+p.x,0)/4,y:q.reduce((n,p)=>n+p.y,0)/4});
 const expand=(q,pad)=>{const c=center(q);return q.map(p=>({x:c.x+(p.x-c.x)*(1+2*pad),y:c.y+(p.y-c.y)*(1+2*pad)}));};
 const bounds=q=>({l:Math.min(...q.map(p=>p.x)),r:Math.max(...q.map(p=>p.x)),t:Math.min(...q.map(p=>p.y)),b:Math.max(...q.map(p=>p.y))});
 const disjoint=(a,b)=>{a=bounds(a);b=bounds(b);return a.r<=b.l||b.r<=a.l||a.b<=b.t||b.b<=a.t;};
 function load(storage){
  try{const x=JSON.parse(storage?.getItem(key)||'[]');return Array.isArray(x)&&x.length<=12&&Array.from(x).every(v=>Number.isFinite(v)&&v>=.003&&v<=.035)?x:[];}catch{return [];}
 }
 function resetPadding(storage){try{storage?.removeItem(key);}catch{}}
 function reviewSuggestion(e,entries,storage){
  if(!e||!e.original||!Array.isArray(entries)||e.kind!=='raster'||e.manualPending!==true||e.pageProtected||e.singleNearFrameProtected||e.manualSplitPair||e.contactGroup||
    ![3,4,5,6,7,8,9,10].includes(e.splitCount)||!quad(e.sourceQuad)||!quad(e.cardRecoveryAnchor)||signature(e.sourceQuad)!==signature(e.cardRecoveryAnchor))return null;
  const group=entries.filter(x=>x?.sourceIndex===e.sourceIndex);
  if(!Number.isInteger(e.sourceIndex)||group.length!==e.splitCount||!group.includes(e)||group.some(x=>x.original!==e.original||x.splitCount!==e.splitCount||!Number.isInteger(x.splitSlot)||x.splitSlot<0||x.splitSlot>=e.splitCount||!quad(x.cardRecoveryAnchor)||x.manualSplitPair||x.contactGroup)||new Set(group.map(x=>x.splitSlot)).size!==group.length||new Set(group.map(x=>signature(x.cardRecoveryAnchor))).size!==group.length)return null;
  const others=group.filter(x=>x!==e);
  if(others.some(x=>x.pageProtected||x.singleNearFrameProtected||!quad(x.sourceQuad)))return null;
  const neighbours=others.map(x=>x.sourceQuad);
  if(neighbours.some(q=>!disjoint(e.sourceQuad,q)))return null;
  const samples=load(storage).sort((a,b)=>a-b),mid=samples[Math.floor(samples.length/2)];
  const pad=samples.length>=3&&samples.filter(x=>Math.abs(x-mid)<=.006).length>=Math.ceil(samples.length*.75)?mid:0;
  const proposed=pad?expand(e.sourceQuad,pad):e.sourceQuad;
  const learned=pad>0&&quad(proposed)&&neighbours.every(q=>disjoint(proposed,q));
  return {quad:(learned?proposed:e.sourceQuad).map(p=>({...p})),base:e.sourceQuad.map(p=>({...p})),learned};
 }
 // A four-edge result belongs only to the exact source canvas and quad.
 const denseProofs=new WeakMap();
 function validDenseEvidence(p){
  return p?.sides===4&&Array.isArray(p.coverage)&&p.coverage.length===4&&Array.from(p.coverage).every(v=>Number.isFinite(v)&&v>=.83&&v<=1)&&Number.isFinite(p.strength)&&p.strength>=32;
 }
 function rememberDenseProof(e){
  if(e&&typeof e==='object')denseProofs.delete(e);
  const p=e?.denseEdgeEvidence;
  if(!e||e.kind!=='raster'||e.manualPending!==true||e.cropVerified!==false||e.textureRecovery!==true||e.visionGroupAgreement!==false||!e.original||!Number.isSafeInteger(e.original.width)||!Number.isSafeInteger(e.original.height)||e.original.width<2||e.original.height<2||!quad(e.sourceQuad)||!validDenseEvidence(p))return false;
  denseProofs.set(e,{source:e.original,w:e.original.width,h:e.original.height,points:e.sourceQuad.map(p=>({x:p.x,y:p.y})),strength:p.strength,coverage:[...p.coverage]});
  return true;
 }
 function denseReviewSuggestion(e,entries,overlap){
  if(!e||!Array.isArray(entries)||typeof overlap!=='function'||e.kind!=='raster'||e.manualPending!==true||e.cropVerified!==false||e.pageProtected||e.singleNearFrameProtected||e.manualSplitPair||e.contactGroup||e.textureRecovery!==true||e.visionGroupAgreement!==false||
     !Number.isInteger(e.sourceIndex)||!Number.isInteger(e.splitCount)||e.splitCount<4||e.splitCount>10||!quad(e.sourceQuad))return null;
  const proof=denseProofs.get(e),p=e.denseEdgeEvidence;
  if(!proof||!e.original||!validDenseEvidence(p)||proof.strength!==p.strength||!proof.coverage.every((v,i)=>v===p.coverage[i])||proof.source!==e.original||proof.w!==e.original.width||proof.h!==e.original.height||!proof.points.every((p,i)=>p.x===e.sourceQuad[i].x&&p.y===e.sourceQuad[i].y))return null;
  const group=entries.filter(x=>x?.sourceIndex===e.sourceIndex);
  if(group.length!==e.splitCount||!group.includes(e)||group.some(x=>x.original!==e.original||x.splitCount!==e.splitCount||!Number.isInteger(x.splitSlot)||x.splitSlot<0||x.splitSlot>=e.splitCount||!quad(x.sourceQuad)||x.pageProtected||x.singleNearFrameProtected||x.manualSplitPair||x.contactGroup)||new Set(group.map(x=>x.splitSlot)).size!==group.length)return null;
  try{for(let i=0;i<group.length;i++)for(let j=i+1;j<group.length;j++){const v=overlap(group[i].sourceQuad,group[j].sourceQuad);if(!Number.isFinite(v?.contain)||v.contain<0||v.contain>.005)return null;}}catch{return null;}
  return {quad:proof.points.map(p=>({...p})),base:proof.points.map(p=>({...p})),learned:false,denseProof:true};
 }
 function recordPadding(suggestion,confirmed,storage){
  if(!suggestion||!quad(suggestion.base)||!quad(suggestion.quad)||!quad(confirmed))return false;
  const base=suggestion.base,c=center(base),sizes=base.map((p,i)=>{
   const x=p.x-c.x,y=p.y-c.y,d=x*x+y*y,q=confirmed[i];return ((q.x-c.x)*x+(q.y-c.y)*y)/d;
  });
  const factor=sizes.reduce((a,b)=>a+b,0)/4,pad=(factor-1)/2;
  if(!Number.isFinite(pad)||pad<.003||pad>.035)return false;
  const expected=expand(base,pad);
  if(expected.some((p,i)=>Math.hypot(p.x-confirmed[i].x,p.y-confirmed[i].y)>.0025))return false;
  if(confirmed.every((p,i)=>Math.hypot(p.x-suggestion.quad[i].x,p.y-suggestion.quad[i].y)<.002))return false;
  try{if(!storage?.setItem)return false;storage.setItem(key,JSON.stringify([...load(storage),Math.round(pad*10000)/10000].slice(-12)));return true;}catch{return false;}
 }
 // Learned padding is allowed in automatic recognition ONLY after an
 // independent physical audit has already approved every region.
 // Never shrink or translate any verified crop, or change group count.
 function verifiedPadding(group,storage){
  if(!Array.isArray(group)||group.length<3||group.length>10||
    Array.from(group).some(c=>!c||c.physicallyVerified!==true||c.independent!==true||c.agreement!==true||c.matchedSides!==4||!quad(c.quad)))return group;
  const samples=load(storage).sort((a,b)=>a-b),mid=samples[Math.floor(samples.length/2)];
  if(samples.length<3||samples.filter(v=>Math.abs(v-mid)<=.006).length<Math.ceil(samples.length*.75))return group;
  // Existing automatic margins are retained. The additional learned
  // expansion is limited to 1.5% per side and applies atomically.
  const cap=Math.min(.015,mid);
  // Try smaller symmetric margins before abandoning learning entirely.
  // Never exceed the learned cap; every candidate is an atomic group.
  for(const pad of [...new Set([cap,.01,.005,.003].filter(v=>v<=cap))]){
   const expanded=group.map(c=>({...c,quad:expand(c.quad,pad)}));
   if(expanded.some(c=>!quad(c.quad))||expanded.some((a,i)=>expanded.some((b,j)=>i!==j&&!disjoint(a.quad,b.quad))))continue;
   return expanded.map(c=>({...c,learnedPadding:pad}));
  }
  return group;
 }
 return Object.freeze({commit,reviewSuggestion,rememberDenseProof,denseReviewSuggestion,recordPadding,resetPadding,verifiedPadding});
});
