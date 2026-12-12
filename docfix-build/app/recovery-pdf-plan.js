/* Encrypted manifest metadata for explicit PDF page selection, order and corrections.
 * Stable source page indices only. Never infer identity from OCR or preview order. */
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./recovery-edit.js'):root.DocFixRecoveryEdit);if(typeof module==='object'&&module.exports)module.exports=api;else root.DocFixPdfRecovery=api;})(typeof window==='object'?window:globalThis,function(edit){
 'use strict';
 const MAX=40;
 const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
 const anchor=q=>{if(!edit.validQuad(q))return null;const normalized=q.map(p=>({x:Math.round(p.x*100000)/100000,y:Math.round(p.y*100000)/100000}));return edit.validQuad(normalized)?normalized:null;};
 const key=q=>JSON.stringify(q);
 function initializeCards(item,batch){
  if(!item||!Array.isArray(batch)||![2,3,4,5,6,7,8,9,10].includes(batch.length)||Array.from(batch).some(e=>e?.kind!=='raster'||e.sourceIndex!==item.id||e.sourcePageIndex!=null||e.manualSplitPair||e.contactGroup||e.original!==batch[0].original))return false;
  const anchors=batch.map(e=>anchor(e.sourceQuad));if(anchors.some(q=>!q)||new Set(anchors.map(key)).size!==batch.length)return false;
  item.cardRecoveryAnchors=anchors;
  for(let i=0;i<batch.length;i++)batch[i].cardRecoveryAnchor=anchors[i];
  return true;
 }
 const isPdf=s=>/\.pdf$/i.test(s?.file?.name||s?.name||'')||(s?.file?.type||s?.type)==='application/pdf';
 function validate(plan){
  if(plan==null)return null;
  const photo=plan.version===2&&plan.kind==='photo',cards=plan.version===3&&plan.kind==='cards';
  let anchors=null;
  if(cards){if(![2,3,4,5,6,7,8,9,10].includes(plan.count)||!integer(plan.width,1,50000)||!integer(plan.height,1,50000)||!Array.isArray(plan.anchors)||plan.anchors.length!==plan.count)throw Error('Piano tessere non valido');anchors=Array.from(plan.anchors,anchor);if(anchors.some(q=>!q)||new Set(anchors.map(key)).size!==plan.count)throw Error('Tessere ambigue');}
  if(photo){if(plan.count!==1||!integer(plan.width,1,50000)||!integer(plan.height,1,50000)||!Array.isArray(plan.pages)||plan.pages.length!==1||plan.pages[0]?.edit!=null)throw Error('Piano fotografia non valido');}
  if((plan.version!==1&&!photo&&!cards)||!integer(plan.count,1,MAX)||!Array.isArray(plan.pages)||!plan.pages.length||plan.pages.length>plan.count)throw Error('Piano PDF di ripristino non valido');
  const indices=new Set(),ranks=new Set();
  const pages=Array.from(plan.pages,p=>{
   if(!p||!integer(p.index,0,plan.count-1)||!integer(p.rank,0,MAX-1)||indices.has(p.index)||ranks.has(p.rank))throw Error('Pagina PDF duplicata o non valida');
   indices.add(p.index);ranks.add(p.rank);
   return {index:p.index,rank:p.rank,...(p.edit==null?{}:{edit:edit.validate(p.edit)})};
  });
  if(cards){if(pages.some(p=>p.edit&&(p.edit.mode!=='crop'||p.edit.width!==plan.width||p.edit.height!==plan.height)))throw Error('Correzione tessera incompatibile');return {version:3,kind:'cards',count:plan.count,width:plan.width,height:plan.height,anchors,pages};}
  return photo?{version:2,kind:'photo',count:1,width:plan.width,height:plan.height,pages}:{version:1,count:plan.count,pages};
 }
 function capture(sources,entries){
  if(!Array.isArray(sources)||!sources.length||sources.length>12||!Array.isArray(entries)||!entries.length||entries.length>MAX||Array.from(sources).some(s=>!s||!integer(s.id,1,Number.MAX_SAFE_INTEGER)))return null;
  const ids=new Map();
  for(const s of sources){
   if(isPdf(s)){if(!integer(s.pdfPageCount,1,MAX))return null;ids.set(s.id,{version:1,count:s.pdfPageCount,pages:[]});}
   else{const actual=entries.filter(e=>e.sourceIndex===s.id);
    if(s.imagePageCount===1&&edit.eligible(s,actual)){const original=actual[0].original;ids.set(s.id,{version:2,kind:'photo',count:1,width:original.width,height:original.height,pages:[]});}
    else{const anchors=s.cardRecoveryAnchors,original=actual[0]?.original;if(![2,3,4,5,6,7,8,9,10].includes(s.imagePageCount)||!Array.isArray(anchors)||anchors.length!==s.imagePageCount||!original||actual.some(e=>e.original!==original||e.manualSplitPair||e.contactGroup||!e.cardRecoveryAnchor))return null;ids.set(s.id,{version:3,kind:'cards',count:s.imagePageCount,width:original.width,height:original.height,anchors,pages:[]});}
   }
  }
  if([...ids.values()].reduce((sum,p)=>sum+p.count,0)>MAX)return null;
  if(ids.size!==sources.length)return null;
  for(let rank=0;rank<entries.length;rank++){
   const e=entries[rank],p=ids.get(e?.sourceIndex);
   if(!p)return null;
   if(p.kind==='photo'){if(e.sourcePageIndex!=null)return null;p.pages.push({index:0,rank});}
   else if(p.kind==='cards'){const index=p.anchors.findIndex(q=>key(q)===key(e.cardRecoveryAnchor));if(index<0)return null;p.pages.push({index,rank,...(e.cardRecoveryEdit?{edit:e.cardRecoveryEdit}:{})});}
   else{if(!integer(e.sourcePageIndex,0,p.count-1))return null;p.pages.push({index:e.sourcePageIndex,rank,...(e.pdfRecoveryEdit?{edit:e.pdfRecoveryEdit}:{})});}
  }
  try{return new Map([...ids].map(([id,p])=>[id,validate(p)]));}catch{return null;}
 }
 function resolve(sources,entries){
  if(!Array.isArray(sources)||!sources.length||!Array.isArray(entries)||Array.from(sources).some(s=>!s||!s.pdfPlan||s.recoveryHash!==s.contentHash||!s.recoveryHash))return null;
  const selected=[],seen=new Set(),ids=new Set();
  try{
   for(const s of sources){
    if(ids.has(s.id))return null;ids.add(s.id);
    const plan=validate(s.pdfPlan),actual=entries.filter(e=>e.sourceIndex===s.id);
    if(isPdf(s)){if(plan.version!==1||actual.length!==plan.count||s.pdfPageCount!==plan.count||new Set(actual.map(e=>e.sourcePageIndex)).size!==plan.count||actual.some(e=>!integer(e.sourcePageIndex,0,plan.count-1)))return null;}
    else if(plan.kind==='cards'){if(plan.version!==3||s.imagePageCount!==plan.count||actual.length!==plan.count||actual.some(e=>e.original?.width!==plan.width||e.original?.height!==plan.height||!e.cardRecoveryAnchor||e.manualSplitPair||e.contactGroup)||new Set(actual.map(e=>key(e.cardRecoveryAnchor))).size!==plan.count||plan.anchors.some(q=>!actual.some(e=>key(e.cardRecoveryAnchor)===key(q))))return null;}
    else{if(plan.version!==2||plan.kind!=='photo'||s.imagePageCount!==1||!edit.eligible(s,actual)||actual[0].original.width!==plan.width||actual[0].original.height!==plan.height||(s.recoveryEdit&&!s.recoveryEditApplied))return null;}
    for(const p of plan.pages){
     if(seen.has(p.rank))return null;seen.add(p.rank);
     const entry=plan.kind==='photo'?actual[0]:plan.kind==='cards'?actual.find(e=>key(e.cardRecoveryAnchor)===key(plan.anchors[p.index])):actual.find(e=>e.sourcePageIndex===p.index);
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
 function captureCardEdit(e,mode){
  if(!e?.cardRecoveryAnchor||mode!=='crop'||e.cropVerified!==true||!e.original)return null;
  return edit.validate({version:1,mode,width:e.original.width,height:e.original.height,rotation:e.rotation||0,quad:e.sourceQuad});
 }
 function captureEdit(e,mode){
  if(!e||!integer(e.sourcePageIndex,0,MAX-1)||!e.original||mode==='crop'&&e.cropVerified!==true||mode==='full'&&e.cropped!==false)return null;
  return edit.validate({version:1,mode,width:e.original.width,height:e.original.height,rotation:e.rotation||0,quad:mode==='crop'?e.sourceQuad:null});
 }
 // Stage replacements on shallow entry clones. The caller commits the entire
 // order only after every requested edit succeeds. Keep original canvases.
 function stage(plan,helpers){
  if(!Array.isArray(plan)||!plan.length)return null;
  const out=[],allocated=new Set(),protectedCanvases=new Set();
  for(const p of plan){if(!p?.entry)return null;for(const c of [p.entry.original,p.entry.processed])if(c)protectedCanvases.add(c);}
  const validCanvas=c=>c&&Number.isSafeInteger(c.width)&&Number.isSafeInteger(c.height)&&c.width>1&&c.height>1;
  const own=c=>{if(c&&!protectedCanvases.has(c))allocated.add(c);};
  try{
   for(const p of plan){
    const e=p.entry;
    if(!p.edit){out.push(e);continue;}
    const d=edit.validate(p.edit),clone={...e},original=e.original;
    let rotated=null,result=null;
    try{
     rotated=helpers.rotate(original,d.rotation);own(rotated);
     if(!validCanvas(rotated)||rotated!==original&&protectedCanvases.has(rotated))throw Error('Anteprima di rotazione non valida');
     if(d.mode==='crop'){
      const quad=helpers.rotatedQuad(d.quad,d.rotation);
      if(!helpers.validQuad(quad))throw Error('Angoli PDF non validi');
      result=helpers.crop(rotated,quad);
     }else result=rotated;
     own(result);
     if(!validCanvas(result)||d.mode==='crop'&&(result===rotated||protectedCanvases.has(result)))throw Error('Anteprima PDF non valida');
     const quality=helpers.quality(result,d.mode==='crop'?d.quad:null);
     if(!quality||!Array.isArray(quality.issues))throw Error('Verifica qualità non valida');
     Object.assign(clone,{processed:result,sourceQuad:d.quad,rotation:d.rotation,vectorCrop:null,cropped:d.mode==='crop',cropVerified:false,geometryReview:true,orientationReview:false,manualPending:true,review:true,visualProvisional:true,qualityReview:!!quality.review,qualityIssues:quality.issues||[],qualityMetrics:quality.metrics,...(e.cardRecoveryAnchor?{cardRecoveryEdit:d}:{pdfRecoveryEdit:d}),how:'Correzione recuperata · conferma prima del PDF'});
     out.push(clone);
    }finally{
     if(rotated&&allocated.has(rotated)&&rotated!==result){rotated.width=rotated.height=1;allocated.delete(rotated);}
    }
   }
   return out;
  }catch{
   for(const c of allocated)if(c)c.width=c.height=1;
   return null;
  }
 }
 return Object.freeze({isPdf,validate,capture,resolve,captureEdit,captureCardEdit,initializeCards,stage});
});
