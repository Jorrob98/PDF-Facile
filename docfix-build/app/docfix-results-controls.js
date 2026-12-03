/* Local presentation preference and transactional manual rotation. No document persistence here. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else{root.DocFixResultsControls=api;api.mount(root.document,()=>root.localStorage);}})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const key='docfix.previewSize.v1';
 const mode=v=>['compact','auto','large'].includes(v)?v:'auto';
 function mount(doc,storage){
  const workspace=doc?.getElementById('workspace'),select=doc?.getElementById('preview-size');
  if(!workspace||!select)return false;
  let value='auto';try{value=mode(storage()?.getItem(key));}catch{}
  const apply=v=>{const m=mode(v);workspace.dataset.previewSize=m;select.value=m;return m;};
  apply(value);
  select.addEventListener('change',()=>{const m=apply(select.value);try{storage()?.setItem(key,m);}catch{}});
  return true;
 }
 function percentage(done,total){
  if(!Number.isFinite(done)||!Number.isFinite(total)||total<=0)return 0;
  return Math.min(100,Math.max(0,Math.round(done/total*100)));
 }
 function rotateEntry(e,angle,rotate){
  if(!e?.processed||![90,180,270].includes(angle)||typeof rotate!=='function')return false;
  const previous=e.processed,w=previous.width,h=previous.height;
  if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1)return false;
  let next;
  try{next=rotate(previous,angle);}catch{return false;}
  if(!next||next===previous||next.width!==(angle===180?w:h)||next.height!==(angle===180?h:w))return false;
  // Do not resize or destroy the old canvas: background OCR or undo can still own it.
  e.processed=next;e.rotation=((Number(e.rotation)||0)+angle)%360;
  e.orientationReview=false;e.userOrientationConfirmed=true;e.ocrOrientationState='manual';
  e.review=Boolean(e.manualPending||e.geometryReview||e.qualityReview||e.cropVerified===false);
  return true;
 }
 return Object.freeze({mode,mount,percentage,rotateEntry});
});
