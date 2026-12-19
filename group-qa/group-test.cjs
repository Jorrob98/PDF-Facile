'use strict';
module.exports=async function groupWindowsQA(){
 const check=(v,m)=>{if(!v)throw Error(m)};
 const api=window.__DocFixOCRQA;
 const fixtures=[
 {kind:'patente',hint:{type:'licence',side:'fronte'},lines:['FACSIMILE - PATENTE DI GUIDA','1. ESEMPIO','2. PROVA','4a. 29.02.2024','4b. 28.02.2034','5. ZZ0000000'],expected:{'Cognome (1)':'ESEMPIO','Nome (2)':'PROVA','Rilascio patente (4a)':'29/02/2024','Scadenza patente (4b)':'28/02/2034','Numero patente (5)':'ZZ0000000'}},
 {kind:'libretto',hint:{type:'registration'},lines:['FACSIMILE - CARTA DI CIRCOLAZIONE','(A) ZZ123ZZ','(B) 01/03/2020','(E) ZZZ00000000000001'],expected:{'Targa (A)':'ZZ123ZZ','Prima immatricolazione (B)':'01/03/2020','Telaio (E)':'ZZZ00000000000001'}}
 ];
 if(!window.Tesseract)await script('./vendor/tesseract/tesseract.min.js');
 const url=p=>new URL(p,document.baseURI).href,options={legacyCore:true,legacyLang:true,workerPath:url('./vendor/tesseract/worker.min.js'),corePath:url('./vendor/tesseract-core/'),langPath:url('./vendor/tessdata/'),gzip:true};
 async function trial(config,label){
  console.log('DOCFIX_DICT_START '+label);
  const w=await window.Tesseract.createWorker(['ita','eng'],1,options,config);
  console.log('DOCFIX_DICT_READY '+label);
  const report=[];
  const read=async(c,psm,alphabet='')=>{await w.setParameters({tessedit_pageseg_mode:psm,preserve_interword_spaces:'1',user_defined_dpi:'300',tessedit_char_whitelist:alphabet});const r=await w.recognize(c,{}, {text:true,tsv:true});return {text:String(r?.data?.text||''),confidence:Number(r?.data?.confidence)||0,codedZones:api.codedIdentifierZones(r?.data?.tsv,c.width,c.height),tsvDiagnostic:typeof r?.data?.tsv==='string'?r.data.tsv.slice(0,12000):null};};
  try{
   for(const f of fixtures){
    const c=document.createElement('canvas');c.width=1500;c.height=100+f.lines.length*72;
    const g=c.getContext('2d',{alpha:false});g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.fillStyle='#111';g.font='46px monospace';f.lines.forEach((s,i)=>g.fillText(s,32,65+i*72));
    const hash=async()=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',g.getImageData(0,0,c.width,c.height).data))).join(',');
    const before=await hash();
    const contrast=document.createElement('canvas');contrast.width=c.width;contrast.height=c.height;const q=contrast.getContext('2d',{alpha:false});q.filter='grayscale(1) contrast(1.45)';q.drawImage(c,0,0);
    let bw=null;
    try{
     bw=window.DocFixScanner?.process?.(c,{crop:false,rotation:0,filter:'bw',strength:78},3000);check(bw&&bw!==c,'BW unavailable');
     const rows=[{name:'natural',...await read(c,'6')},{name:'contrast',...await read(contrast,'11')},{name:'bw',...await read(bw,'6')}],errors=[],fields=api.codedFieldConsensus(rows,f.hint,errors);
     const target=api.codedZoneTarget(rows,f.hint,fields),zoneReadings=[];
     const proposal=await api.reviewCodedIdentifier(c,target,()=>true,async(c,psm,alphabet)=>{const r=await read(c,psm,alphabet);zoneReadings.push({psm,text:r.text,confidence:r.confidence});return r;});
     const matched=fields.filter(x=>f.expected[x.name]===x.value).length,wrong=fields.filter(x=>f.expected[x.name]!==x.value).length;
     check(await hash()===before,'Original changed');check(wrong===0,'Wrong structured field');check(!proposal||proposal.reviewOnly===true,'Review escaped gate');check(!proposal||f.expected[proposal.name]===proposal.value,'Incorrect synthetic review proposal');check(!proposal||proposal.confidence>=50,'Review confidence invalid');
     report.push({kind:f.kind,matched,expected:Object.keys(f.expected).length,wrong,errors,anchors:rows.map(r=>({name:r.name,confidence:r.confidence,zones:r.codedZones,text:r.text})),target:!!target,proposal,proposalCorrect:proposal?f.expected[proposal.name]===proposal.value:null,zoneReadings});
    }finally{if(bw)bw.width=bw.height=1;contrast.width=contrast.height=c.width=c.height=1;}
   }
   return report;
  }finally{await w.terminate();}
 }
 const baseline=await trial({},'native-tsv');
 return {scope:'synthetic licence/registration, actual production review function, alphanumeric whitelist and two distinct preprocessing variants, unchanged structured-field gate',baseline};
};
