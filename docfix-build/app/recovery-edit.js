/* Offline recovery of explicit single-photo manual edits. No inferred approvals. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.DocFixRecoveryEdit=api;})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const angles=[0,90,180,270];
 const fullQuad=()=>[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];
 function validQuad(q){
  if(!Array.isArray(q)||q.length!==4||!Array.from(q).every(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1))return false;
  const crosses=q.map((p,i)=>{const a=q[(i+1)%4],b=q[(i+2)%4];return (a.x-p.x)*(b.y-a.y)-(a.y-p.y)*(b.x-a.x);});
  const area=Math.abs(q.reduce((s,p,i)=>s+p.x*q[(i+1)%4].y-p.y*q[(i+1)%4].x,0))/2;
  return area>=.002&&crosses.every(n=>n>1e-7);
 }
 function validate(edit){
  if(edit==null)return null;
  if(!edit||edit.version!==1||!['crop','full'].includes(edit.mode)||!angles.includes(edit.rotation)||
    !Number.isSafeInteger(edit.width)||!Number.isSafeInteger(edit.height)||edit.width<1||edit.height<1||edit.width>50000||edit.height>50000)throw Error('Correzione di ripristino non valida');
  if(edit.mode==='crop'&&!validQuad(edit.quad))throw Error('Angoli di ripristino non validi');
  return {version:1,mode:edit.mode,width:edit.width,height:edit.height,rotation:edit.rotation,quad:edit.mode==='crop'?edit.quad.map(p=>({x:p.x,y:p.y})):null};
 }
 function eligible(item,entries){
  if(!item||!Array.isArray(entries)||entries.length!==1||/\.pdf$/i.test(item.file?.name||'')||item.file?.type==='application/pdf')return false;
  const e=entries[0];return e?.kind==='raster'&&e.sourceIndex===item.id&&e.original?.width>0&&e.original?.height>0&&e.sourcePageIndex==null&&!e.manualSplitPair&&!e.contactGroup&&!e.twoUp&&!e.threeUp&&Number(e.splitCount||1)===1;
 }
 function capture(item,entries,mode){
  if(!eligible(item,entries))return null;
  const e=entries[0];if(mode==='crop'&&e.cropVerified!==true||mode==='full'&&e.cropped!==false)return null;
  return validate({version:1,mode,width:e.original.width,height:e.original.height,rotation:e.rotation||0,quad:mode==='crop'?e.sourceQuad:null});
 }
 function restore(item,entries,edit,helpers){
  const d=validate(edit);if(!d||!eligible(item,entries))return false;
  const e=entries[0];if(e.original.width!==d.width||e.original.height!==d.height)return false;
  const previous=e.processed,original=e.original,quad=d.mode==='crop'?d.quad:fullQuad();
  // Stage a valid replacement before releasing the current preview.
  const validCanvas=c=>c&&Number.isSafeInteger(c.width)&&Number.isSafeInteger(c.height)&&c.width>1&&c.height>1;
  let source,result,applied=false;
  try{
   source=helpers.rotate(original,d.rotation);
   if(!validCanvas(source)||source===previous&&source!==original||d.rotation!==0&&source===original)return false;
   const swap=d.rotation===90||d.rotation===270;
   if(source.width!==(swap?original.height:original.width)||source.height!==(swap?original.width:original.height))return false;
   if(d.mode==='crop'){
    const rotated=helpers.rotatedQuad(quad,d.rotation);if(!helpers.validQuad(rotated))return false;
    result=helpers.crop(source,rotated);
   }else result=source;
   if(!validCanvas(result)||d.mode==='crop'&&(result===source||result===original||result===previous))return false;
   const q=helpers.quality(result,d.mode==='crop'?quad:null);
   if(!q||typeof q.review!=='boolean'||!Array.isArray(q.issues)||!validCanvas(result))return false;
   Object.assign(e,{processed:result,sourceQuad:quad,rotation:d.rotation,vectorCrop:null,cropped:false,cropVerified:false,geometryReview:true,orientationReview:false,manualPending:true,visualProvisional:true,review:true,qualityReview:!!q.review,qualityIssues:q.issues||[],qualityMetrics:q.metrics,how:'Correzione manuale recuperata · conferma il perimetro prima del PDF'});
   applied=true;
   if(previous&&previous!==original&&previous!==result)previous.width=previous.height=1;
   return true;
  }catch{
   return false;
  }finally{
   for(const c of new Set([source,result]))if(c&&c!==original&&c!==previous&&(!applied||c!==result))c.width=c.height=1;
  }
 }
 return Object.freeze({validate,validQuad,eligible,capture,restore});
});
