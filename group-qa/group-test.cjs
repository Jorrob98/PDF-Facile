'use strict';
module.exports=async function groupWindowsQA(){
 const check=(v,m)=>{if(!v)throw Error(m)};
 const api=window.__DocFixOCRQA,base='TSTXXX90A01Z999';
 const cf=Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ',c=>base+c).find(api.cfValid);check(cf,'Fixture checksum failed');
 const checkDigit=s=>String([...s].reduce((n,c,i)=>n+(c==='<'?0:/\d/.test(c)?Number(c):c.charCodeAt(0)-55)*[7,3,1][i%3],0)%10);
 const number='XX1234567',birth='900101',expiry='301231',a='I<ITA'+number+checkDigit(number)+'<'.repeat(15),pre=birth+checkDigit(birth)+'M'+expiry+checkDigit(expiry)+'ITA'+'<'.repeat(11);
 const mrz=[a,pre+checkDigit(a.slice(5)+pre.slice(0,7)+pre.slice(8,15)+pre.slice(18,29)),'TEST<<ESEMPIO'.padEnd(30,'<')];
 const fixtures=[
 {kind:'patente',hint:{type:'licence',side:'fronte'},lines:['FACSIMILE - PATENTE DI GUIDA','1. ESEMPIO','2. PROVA','4a. 29.02.2024','4b. 28.02.2034','5. ZZ0000000'],expected:{'Cognome (1)':'ESEMPIO','Nome (2)':'PROVA','Rilascio patente (4a)':'29/02/2024','Scadenza patente (4b)':'28/02/2034','Numero patente (5)':'ZZ0000000'}},
 {kind:'libretto',hint:{type:'registration'},lines:['FACSIMILE - CARTA DI CIRCOLAZIONE','(A) ZZ123ZZ','(B) 01/03/2020','(E) ZZZ00000000000001'],expected:{'Targa (A)':'ZZ123ZZ','Prima immatricolazione (B)':'01/03/2020','Telaio (E)':'ZZZ00000000000001'}},
 {kind:'CF',hint:{type:'cf'},lines:['FACSIMILE - TESSERA SANITARIA','CODICE FISCALE: '+cf],expected:{CF:cf}},
 {kind:'CIE',hint:{type:'id-td1'},lines:['FACSIMILE - CARTA DI IDENTITA',...mrz],expected:{MRZ:number}}
 ];
 const report=[],started=performance.now();
 await withLandscapeReader(async read=>{
  for(const f of fixtures.filter(f=>['patente','libretto'].includes(f.kind))){
   const c=document.createElement('canvas');c.width=1500;c.height=100+f.lines.length*72;
   const g=c.getContext('2d',{alpha:false});g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.fillStyle='#111';g.font='46px monospace';f.lines.forEach((s,i)=>g.fillText(s,32,65+i*72));
   const contrast=document.createElement('canvas');contrast.width=c.width;contrast.height=c.height;const q=contrast.getContext('2d',{alpha:false});q.filter='grayscale(1) contrast(1.45)';q.drawImage(c,0,0);
   try{
    const rows=[{name:'natural',...await read(c,'6')},{name:'contrast',...await read(contrast,'11')}],errors=[],found={};
    const bw=window.DocFixScanner?.process?.(c,{crop:false,rotation:0,filter:'bw',strength:78},3000);check(bw&&bw!==c,'BW diagnostic unavailable');
    try{rows.push({name:'bw',...await read(bw,'6')});}finally{bw.width=bw.height=1;}
    if(f.kind==='CF'){const values=rows.map(r=>api.fiscalCandidates(r.text));if(values.every(v=>v.length===1&&v[0]===values[0][0]))found.CF=values[0][0];}
    else if(f.kind==='CIE'){const values=rows.map(r=>api.validatedTD1(r.text));if(values.every(v=>v&&JSON.stringify(v)===JSON.stringify(values[0])))found.MRZ=values[0].number;}
    else for(const z of api.codedFieldConsensus(rows,f.hint,errors))found[z.name]=z.value;
    const matched=Object.keys(f.expected).filter(k=>found[k]===f.expected[k]).length;
    const wrong=Object.keys(found).filter(k=>found[k]!==f.expected[k]).length;
    report.push({kind:f.kind,expected:Object.keys(f.expected).length,matched,wrong,confidence:rows.map(r=>r.confidence),syntheticReadings:rows.map(r=>({name:r.name,text:r.text})),errors,missing:Object.keys(f.expected).filter(k=>found[k]!==f.expected[k])});
   }finally{contrast.width=contrast.height=c.width=c.height=1;}
  }
 });
 check(report.length===2,'Missing fixture');
 check(report.every(r=>r.wrong===0),'False structured value on synthetic fixture');
 return {scope:'real bundled Italian/English Tesseract; 2 previously incomplete synthetic facsimiles, not real photographs; three passes and synthetic raw readings; actual production parsing functions extracted unchanged; hints fixed by fixture',report,matched:report.reduce((n,r)=>n+r.matched,0),expected:report.reduce((n,r)=>n+r.expected,0),elapsedMs:Math.round(performance.now()-started)};
};
