'use strict';
module.exports=async function groupWindowsQA(){
 const check=(v,m)=>{if(!v)throw Error(m)};
 const api=window.__DocFixEhicQA;check(api?.fiscalBarcodeReview,'Missing barcode hook');
 const cfBase='TSTXXX90A01Z999',odd=[1,0,5,7,9,13,15,17,19,21,2,4,18,20,11,3,6,8,12,14,16,10,22,25,24,23];
 const encode=s=>s+String.fromCharCode(65+[...s].reduce((n,c,i)=>n+(i%2?(c>='0'&&c<='9'?+c:c.charCodeAt(0)-65):odd[c>='0'&&c<='9'?+c:c.charCodeAt(0)-65]),0)%26);
 const expected=encode(cfBase),other=encode('TSTXXX90A02Z999');
 const c=document.createElement('canvas');c.width=1400;c.height=880;
 const g=c.getContext('2d',{alpha:false,willReadFrequently:true});
 const symbols='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ*',patterns=[52,289,97,352,49,304,112,37,292,100,265,73,328,25,280,88,13,268,76,28,259,67,322,19,274,82,7,262,70,22,385,193,448,145,400,208,148];
 const render=()=>{
  const bg=g.createLinearGradient(0,0,1400,880);bg.addColorStop(0,'#a5bacd');bg.addColorStop(1,'#e1e9f1');g.fillStyle=bg;g.fillRect(0,0,1400,880);
  g.fillStyle='#192e42';g.font='34px Arial';g.fillText('FACSIMILE - TESSERA EUROPEA DI ASSICURAZIONE MALATTIA',32,70);
  g.fillStyle='#ebebeb';g.fillRect(170,300,920,130);
  let x=220;g.fillStyle='#414141';
  for(const s of '*'+expected+'*'){const bits=patterns[symbols.indexOf(s)];for(let i=0;i<9;i++){const n=bits&(1<<(8-i))?9:3;if(i%2===0)g.fillRect(x,316,n,95);x+=n;}x+=3;}
 };
 render();
 const hash=async()=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',g.getImageData(0,0,c.width,c.height).data))).join(',');
 const before=await hash(),t=performance.now(),hint={type:'cf',side:'retro'};
 try{
  const barcode=api.readFiscalBarcodeEvidence(c,hint,[],()=>true);
  check(barcode?.decoded?.value===expected&&barcode.values.length===1,'Actual independent barcode read failed');
  const elapsedMs=Math.round(performance.now()-t);
  const target={kind:'fiscal',name:'Codice fiscale',rect:[.16,.60,.65,.66],observed:[]};
  const empty=()=>({structuredFields:[],pairingEvidence:expected,photoPairEvidence:{type:'cf',id:expected},errors:[]});
  // Simulated OCR outcomes, real production reread lifecycle and barcode.
  let calls=0,evidence=new Set(),r=empty();
  r.codedReview=await api.reviewCodedIdentifier(c,target,()=>true,async()=>({text:expected,confidence:85}),evidence);
  check(evidence.size===1&&r.codedReview?.value===expected,'Targeted evidence not retained');
  api.reconcileFiscalReadings(r,[],evidence,barcode);
  check(r.codedReview?.method==='ocr+code39'&&r.codedReview.reviewOnly&&r.structuredFields.length===0,'Agreement improperly promoted');
  evidence=new Set();r=empty();
  r.codedReview=await api.reviewCodedIdentifier(c,target,()=>true,async()=>({text:++calls===1?expected:other,confidence:40}),evidence);
  check(!r.codedReview&&evidence.size===2,'Rejected targeted conflict lost');
  api.reconcileFiscalReadings(r,[],evidence,barcode);
  check(r.fiscalCrossCheck==='conflict'&&!r.codedReview&&!r.pairingEvidence&&!r.photoPairEvidence,'Conflict escaped reconciliation');
  r=empty();r.structuredFields=[{name:'Codice fiscale (controllo formale)',source:'cf-checksum',value:other},{name:'Nome',value:'FACSIMILE'}];
  api.reconcileFiscalReadings(r,[{text:other}],new Set(),barcode);
  check(r.fiscalCrossCheck==='conflict'&&r.structuredFields.length===1&&r.structuredFields[0].name==='Nome','Conflicting structured field retained');
  r=empty();r.pairingEvidence=null;r.photoPairEvidence=null;api.reconcileFiscalReadings(r,[],new Set(),barcode);
  check(r.codedReview?.method==='code39'&&r.codedReview.reviewOnly&&r.structuredFields.length===0&&!r.pairingEvidence,'Barcode alone promoted');
  check(await hash()===before,'Source pixels changed');
  return {scope:'actual Electron barcode and production targeted OCR lifecycle with simulated text outcomes',barcodeRows:barcode.decoded.rows,elapsedMs,agreementReviewOnly:true,discardedTargetedConflictRetained:true,structuredConflictVeto:true,barcodeOnlyNotPromoted:true,originalPixelsUnchanged:true};
 }finally{c.width=c.height=1;}
};