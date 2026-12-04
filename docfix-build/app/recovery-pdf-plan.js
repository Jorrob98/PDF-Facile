/* Encrypted manifest metadata for explicit PDF page selection, order and corrections.
 * Stable source page indices only. Never infer identity from OCR or preview order. */
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./recovery-edit.js'):root.DocFixRecoveryEdit);if(typeof module==='object'&&module.exports)module.exports=api;else root.DocFixPdfRecovery=api;})(typeof window==='object'?window:globalThis,function(edit){
 'use strict';
 const MAX=40;
 const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
 const isPdf=s=>/\.pdf$/i.test(s?.file?.name||s?.name||'')||(s?.file?.type||s?.type)==='application/pdf';
 function validate(plan){
  if(plan==null)return null;
  if(plan.version!==1||!integer(plan.count,1,MAX)||!Array.isArray(plan.pages)||!plan.pages.length||plan.pages.length>plan.count)throw Error('Piano PDF di ripristino non valido');
  const indices=new Set(),ranks=new Set();
  const pages=Array.from(plan.pages,p=>{
   if(!p||!integer(p.index,0,plan.count-1)||!integer(p.rank,0,MAX-1)||indices.has(p.index)||ranks.has(p.rank))throw Error('Pagina PDF duplicata o non valida');
   indices.add(p.index);ranks.add(p.rank);
   return {index:p.index,rank:p.rank,...(p.edit==null?{}:{edit:edit.validate(p.edit)})};
  });
  return {version:1,count:plan.count,pages};
 }
 function capture(sources,entries){
  if(!Array.isArray(sources)||!sources.length||sources.length>12||!Array.isArray(entries)||!entries.length||entries.length>MAX||sources.some(s=>!isPdf(s)||!integer(s.pdfPageCount,1,MAX)))return null;
  if(sources.reduce((sum,s)=>sum+s.pdfPageCount,0)>MAX)return null;
  const ids=new Map(sources.map(s=>[s.id,{version:1,count:s.pdfPageCount,pages:[]}]));
  if(ids.size!==sources.length)return null;
  for(let rank=0;rank<entries.length;rank++){
   const e=entries[rank],p=ids.get(e?.sourceIndex);
   if(!p||!integer(e.sourcePageIndex,0,p.count-1))return null;
   p.pages.push({index:e.sourcePageIndex,rank,...(e.pdfRecoveryEdit?{edit:e.pdfRecoveryEdit}:{})});
  }
  try{return new Map([...ids].map(([id,p])=>[id,validate(p)]));}catch{return null;}
 }
 function resolve(sources,entries){
  if(!Array.isArray(sources)||!sources.length||!Array.isArray(entries)||sources.some(s=>!isPdf(s)||!s.pdfPlan||s.recoveryHash!==s.contentHash||!s.recoveryHash))return null;
  const selected=[],seen=new Set(),ids=new Set();
  try{
   for(const s of sources){
    if(ids.has(s.id))return null;ids.add(s.id);
    const plan=validate(s.pdfPlan),actual=entries.filter(e=>e.sourceIndex===s.id);
    if(actual.length!==plan.count||s.pdfPageCount!==plan.count||new Set(actual.map(e=>e.sourcePageIndex)).size!==plan.count||actual.some(e=>!integer(e.sourcePageIndex,0,plan.count-1)))return null;
    for(const p of plan.pages){
     if(seen.has(p.rank))return null;seen.add(p.rank);
     const entry=actual.find(e=>e.sourcePageIndex===p.index);
     if(!entry||p.edit&&(entry.original?.width!==p.edit.width||entry.original?.height!==p.edit.height))return null;
     selected.push({rank:p.rank,entry,edit:p.edit||null});
    }
   }
   if(entries.some(e=>!ids.has(e.sourceIndex))||selected.length>MAX)return null;
   selected.sort((a,b)=>a.rank-b.rank);
   if(selected.some((p,i)=>p.rank!==i))return null;
   return selected;
  }catch{return null;}
 }
 function captureEdit(e,mode){
  if(!e||!integer(e.sourcePageIndex,0,MAX-1)||!e.original||mode==='crop'&&e.cropVerified!==true||mode==='full'&&e.cropped!==false)return null;
  return edit.validate({version:1,mode,width:e.original.width,height:e.original.height,rotation:e.rotation||0,quad:mode==='crop'?e.sourceQuad:null});
 }
 // Stage replacements on shallow entry clones. The caller commits the entire
 // order only after every requested edit succeeds. Keep original canvases.
 function stage(plan,helpers){
  if(!Array.isArray(plan)||!plan.length)return null;
  const out=[],allocated=new Set();
  try{
   for(const p of plan){
    const e=p.entry;
    if(!p.edit){out.push(e);continue;}
    const d=edit.validate(p.edit),clone={...e},original=e.original;
    let rotated=null,result=null;
    try{
     rotated=helpers.rotate(original,d.rotation);if(rotated!==original)allocated.add(rotated);
     if(d.mode==='crop'){
      const quad=helpers.rotatedQuad(d.quad,d.rotation);
      if(!helpers.validQuad(quad))throw Error('Angoli PDF non validi');
      result=helpers.crop(rotated,quad);
     }else result=rotated;
     if(!result?.width||!result?.height)throw Error('Anteprima PDF non valida');
     if(result!==original)allocated.add(result);
     const quality=helpers.quality(result,d.mode==='crop'?d.quad:null);
     Object.assign(clone,{processed:result,sourceQuad:d.quad,rotation:d.rotation,vectorCrop:null,cropped:d.mode==='crop',cropVerified:false,geometryReview:true,orientationReview:false,manualPending:true,review:true,visualProvisional:true,qualityReview:!!quality.review,qualityIssues:quality.issues||[],qualityMetrics:quality.metrics,pdfRecoveryEdit:d,how:'Correzione PDF recuperata · conferma prima del PDF'});
     out.push(clone);
    }finally{
     if(rotated&&rotated!==original&&rotated!==result){rotated.width=rotated.height=1;allocated.delete(rotated);}
    }
   }
   return out;
  }catch{
   for(const c of allocated)if(c)c.width=c.height=1;
   return null;
  }
 }
 return Object.freeze({isPdf,validate,capture,resolve,captureEdit,stage});
});
