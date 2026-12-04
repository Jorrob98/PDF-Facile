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
   Object.assign(e,patch);success=true;return true;
  }catch{return false;}
  finally{if(!success&&result&&result!==source&&result!==previous&&result!==e.original)result.width=result.height=1;}
 }
 return Object.freeze({commit});
});
