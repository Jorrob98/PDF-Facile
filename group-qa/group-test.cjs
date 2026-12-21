'use strict';
module.exports=async function groupWindowsQA(mode){
 const check=(v,m)=>{if(!v)throw Error(m)};
 const api=window.__DocFixActualOCRQA;
 check(api,'Actual OCR QA hook missing');
 const fixtures=[
 {kind:'patente',hint:{type:'licence',side:'fronte'},lines:['FACSIMILE - PATENTE DI GUIDA','1. ESEMPIO','2. PROVA','4a. 29.02.2024','4b. 28.02.2034','5. ZZ0000000'],expected:{'Cognome (1)':'ESEMPIO','Nome (2)':'PROVA','Rilascio patente (4a)':'29/02/2024','Scadenza patente (4b)':'28/02/2034','Numero patente (5)':'ZZ0000000'}},
 {kind:'libretto',hint:{type:'registration'},lines:['FACSIMILE - CARTA DI CIRCOLAZIONE','(A) ZZ123ZZ','(B) 01/03/2020','(E) ZZZ00000000000001'],expected:{'Targa (A)':'ZZ123ZZ','Prima immatricolazione (B)':'01/03/2020','Telaio (E)':'ZZZ00000000000001'}},
 {kind:'italiano',lines:['FACSIMILE - CERTIFICATO','Comune di Esempio','Validità e conformità','Identità, qualità, perché','Via della Libertà 10']}
 ];
 const begin=performance.now(),w=await api.worker(),initMs=Math.round(performance.now()-begin);
 check(w===await api.worker(),'Worker not reused');
 const report=[];let readsMs=0;
 try{
  for(const f of fixtures){
   const c=document.createElement('canvas');c.width=1500;c.height=100+f.lines.length*72;
   const g=c.getContext('2d',{alpha:false});g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.fillStyle='#111';g.font='46px monospace';f.lines.forEach((s,i)=>g.fillText(s,32,65+i*72));
   const hash=async()=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',g.getImageData(0,0,c.width,c.height).data))).join(',');
   try{
    const before=await hash(),t=performance.now();
    const local=await api.localMultiPass(c,()=>true);
    const errors=[],fields=f.hint?api.codedFieldConsensus(local.results,f.hint,errors):[];
    const target=f.hint?api.codedZoneTarget(local.results,f.hint,fields):null,proposal=await api.reviewCodedIdentifier(c,target,()=>true);
    readsMs+=Math.round(performance.now()-t);
    check(await hash()===before,'Original raster changed');
    check(local.best?.text?.trim().length>0,'Missing OCR text');
    check(fields.every(x=>f.expected?.[x.name]===x.value),'Wrong structured field');
    check(!proposal||proposal.reviewOnly&&f.expected?.[proposal.name]===proposal.value,'Wrong review proposal');
    report.push({kind:f.kind,best:local.best,passes:local.results,fields,errors,proposal});
   }finally{c.width=c.height=1;}
  }
  return {mode,scope:'actual private OCR worker and full localMultiPass; synthetic data only',initMs,readsMs,report};
 }finally{await api.releaseWorkerNow();}
};
