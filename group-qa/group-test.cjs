'use strict';
module.exports=async function groupWindowsQA(mode){
 const check=(v,m)=>{if(!v)throw Error(m)};
 const api=window.__DocFixOCRQA;
 const fixtures=[
 {kind:'patente',hint:{type:'licence',side:'fronte'},lines:['FACSIMILE - PATENTE DI GUIDA','1. ESEMPIO','2. PROVA','4a. 29.02.2024','4b. 28.02.2034','5. ZZ0000000'],expected:{'Cognome (1)':'ESEMPIO','Nome (2)':'PROVA','Rilascio patente (4a)':'29/02/2024','Scadenza patente (4b)':'28/02/2034','Numero patente (5)':'ZZ0000000'}},
 {kind:'libretto',hint:{type:'registration'},lines:['FACSIMILE - CARTA DI CIRCOLAZIONE','(A) ZZ123ZZ','(B) 01/03/2020','(E) ZZZ00000000000001'],expected:{'Targa (A)':'ZZ123ZZ','Prima immatricolazione (B)':'01/03/2020','Telaio (E)':'ZZZ00000000000001'}},

 ];
 if(!window.Tesseract)await script('./vendor/tesseract/tesseract.min.js');
 const url=p=>new URL(p,document.baseURI).href,legacy=mode!=='lstm',options={legacyCore:legacy,legacyLang:legacy,workerPath:url('./vendor/tesseract/worker.min.js'),corePath:url('./vendor/tesseract-core/'),langPath:url('./vendor/tessdata/'),gzip:true};
 const begin=performance.now(),w=await window.Tesseract.createWorker(['ita','eng'],1,options);
 const initMs=Math.round(performance.now()-begin),report=[];
 const read=async(c,psm,alphabet='')=>{
  const begin=performance.now();
  await w.setParameters({tessedit_pageseg_mode:psm,preserve_interword_spaces:'1',user_defined_dpi:'300',tessedit_char_whitelist:alphabet});
  const r=await w.recognize(c,{}, {text:true,tsv:true});
  return {text:String(r?.data?.text||''),confidence:Number(r?.data?.confidence)||0,codedZones:api.codedIdentifierZones(r?.data?.tsv,c.width,c.height),ms:Math.round(performance.now()-begin)};
 };
 let readsMs=0;
 try{
  for(const f of fixtures){
   const c=document.createElement('canvas');c.width=1500;c.height=100+f.lines.length*72;
   const g=c.getContext('2d',{alpha:false});g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.fillStyle='#111';g.font='46px monospace';f.lines.forEach((s,i)=>g.fillText(s,32,65+i*72));
   const contrast=document.createElement('canvas');contrast.width=c.width;contrast.height=c.height;const q=contrast.getContext('2d',{alpha:false});q.filter='grayscale(1) contrast(1.45)';q.drawImage(c,0,0);
   let bw=null;
   try{
    bw=window.DocFixScanner?.process?.(c,{crop:false,rotation:0,filter:'bw',strength:78},3000);check(bw&&bw!==c,'BW unavailable');
    const rows=[{name:'natural',...await read(c,'6')},{name:'contrast',...await read(contrast,'11')},{name:'bw',...await read(bw,'6')}];readsMs+=rows.reduce((n,r)=>n+r.ms,0);
    const errors=[],fields=f.hint?api.codedFieldConsensus(rows,f.hint,errors):[],target=f.hint?api.codedZoneTarget(rows,f.hint,fields):null,zoneReadings=[];
    const proposal=await api.reviewCodedIdentifier(c,target,()=>true,async(c,psm,alphabet)=>{const r=await read(c,psm,alphabet);zoneReadings.push({psm,text:r.text,confidence:r.confidence,ms:r.ms});readsMs+=r.ms;return r;});
    const matched=fields.filter(x=>f.expected?.[x.name]===x.value).length,wrong=fields.filter(x=>f.expected?.[x.name]!==x.value).length;
    check(wrong===0,'Wrong structured field');check(!!target,'Target missing');check(!!proposal&&proposal.reviewOnly&&f.expected[proposal.name]===proposal.value,'Expected review-only proposal missing or incorrect');check(!proposal||proposal.reviewOnly===true,'Review escaped gate');check(!proposal||f.expected[proposal.name]===proposal.value,'Incorrect synthetic review proposal');
    const alternatives=[];
    report.push({kind:f.kind,matched,expected:f.expected?Object.keys(f.expected).length:null,wrong,errors,readings:rows.map(r=>({name:r.name,confidence:r.confidence,text:r.text,ms:r.ms})),target:!!target,proposal,zoneReadings,alternatives});
   }finally{if(bw)bw.width=bw.height=1;contrast.width=contrast.height=c.width=c.height=1;}
  }
  const o=window.DocFixOCRMax,entry={ocrResult:{provider:'tesseract',text:'FACSIMILE',confidence:.80,signals:{plates:['ZZ123ZZ'],cfs:[],vins:[],dates:[],mrz:[]},structuredFields:[{name:'Targa (A)',value:'ZZ999ZZ',source:'ocr-coded-consensus',confidence:.68}],codedReview:{name:'Numero patente (5)',value:'ZZ0000000',reviewOnly:true,lowConfidence:true,confidence:52}}};
  o.openResult(entry);const modal=document.querySelector('.ocr-modal'),section=modal?.querySelector('.ocr-field-section'),raw=modal?.querySelector('.ocr-raw-section'),review=modal?.querySelector('.ocr-local-review');
  check(section?.textContent.includes('ZZ999ZZ')&&!section.textContent.includes('ZZ123ZZ'),'Structured separation failed');
  check(raw?.textContent.includes('ZZ123ZZ')&&raw.textContent.includes('NON verificate')&&!raw.open,'Raw details failed');
  check(review?.textContent.includes('BASSA CONFIDENZA')&&review.textContent.includes('NON verificata'),'Review warning missing');
  raw.open=true;const styles={warning:getComputedStyle(review).color,rawDisplay:getComputedStyle(raw).display,rawOpen:raw.open,chipWrap:getComputedStyle(raw.querySelector('.ocr-field-chip')).overflowWrap};
  check(styles.rawOpen&&styles.chipWrap==='anywhere','UI wrapping failed');
  modal.querySelector('.close').click();check(!document.querySelector('.ocr-modal'),'Modal cleanup failed');
  return {mode,scope:'two synthetic identifiers; actual production review function and live review UI; not real photographs',initMs,readsMs,report,ui:styles};
 }finally{await w.terminate();}
};
