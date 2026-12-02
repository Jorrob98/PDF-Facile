/* Preserve explicit page order only when the mapping to original files is exact. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.DocFixRecoveryOrder=api;})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 function orderSources(sources,pages){
  if(!Array.isArray(sources)||!Array.isArray(pages)||sources.length!==pages.length||sources.length>12)return null;
  const map=new Map();
  for(const s of sources){if(!s||!Number.isSafeInteger(s.id)||s.id<1||map.has(s.id))return null;map.set(s.id,s);}
  const result=[];
  for(const p of pages){if(!p||!map.has(p.sourceIndex))return null;result.push(map.get(p.sourceIndex));map.delete(p.sourceIndex);}
  return map.size===0?result:null;
 }
 return Object.freeze({orderSources});
});
