/* DocFix vision V3 — conservative OCR orientation, offline.
 * Rotates existing pixels only; never verifies the crop or document count. */
(()=>{'use strict';
 const norm=t=>String(t||'').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ');
 const groups=[/\b(?:TESSERA SANITARIA|TESSERA EUROPEA DI ASSICURAZIONE MALATTIA|EUROPEAN HEALTH INSURANCE CARD)\b/,/\b(?:CARTA DI IDENTITA|IDENTITY CARD|PATENTE DI GUIDA|DRIVING LICEN[CS]E|PERMESSO DI SOGGIORNO|RESIDENCE PERMIT)\b/,/\b(?:REPUBBLICA ITALIANA|MINISTERO DELL.INTERNO|MINISTERO DELLA SALUTE)\b/,/\b(?:CODICE FISCALE|FISCAL CODE)\b/,/\b(?:DATA DI NASCITA|DATE OF BIRTH|LUOGO DI NASCITA|PLACE OF BIRTH)\b/,/\b(?:COGNOME|SURNAME|GIVEN NAMES?)\b/,/\b(?:SCADENZA|DATE OF EXPIRY|EXPIRY DATE|CARD EXPIRY|VALIDITA)\b/,/\b(?:CITTADINANZA|NATIONALITY|COMUNE DI|QUESTURA DI|DATE AND AUTHORITY OF ISSUE)\b/,/\b(?:NUMERO DI IDENTIFICAZIONE|IDENTIFICATION NUMBER|PERSONAL IDENTIFICATION)\b/];
 function evidence(r){
  const t=norm(r?.text),conf=Number(r?.confidence)||0;
  const hits=groups.map(re=>re.test(t)),n=hits.filter(Boolean).length,title=hits[0]||hits[1];
  const lines=String(r?.text||'').toUpperCase().split(/\r?\n/).map(x=>x.replace(/\s/g,''));
  const mrz=lines.some(x=>/^(?:C[<R]|I[<D])ITA[A-Z0-9<]{19,28}$/.test(x))&&lines.some(x=>/^[A-Z<]{24,34}$/.test(x)&&x.includes('<<'));
  const strong=conf>=50&&((title&&n>=2)||n>=3||mrz&&n>=1);
  return {strong,n,title,mrz,score:n*2+(title?3:0)+(mrz?4:0)+conf/100,confidence:conf};
 }
 function choose(results){
  if(!Array.isArray(results)||results.length!==2||new Set(results.map(r=>r.angle)).size!==2||!results.every(r=>[0,90,180,270].includes(r.angle)))return null;
  if((results[0].angle-results[1].angle+360)%360!==180)return null;
  const rank=results.map(r=>({angle:r.angle,...evidence(r)})).sort((a,b)=>b.score-a.score);
  if(!rank[0].strong||rank[0].score-rank[1].score<3||rank[1].strong)return null;
  return {angle:rank[0].angle,score:rank[0].score,margin:rank[0].score-rank[1].score,reason:'semantic-ocr-consensus'};
 }
 function select(passes){
  const results=passes.map(choose).filter(Boolean);
  return results.length&&new Set(results.map(x=>x.angle)).size===1?results.sort((a,b)=>b.margin-a.margin)[0]:null;
 }
 function eligible(e){
  if(!e||e.kind!=='raster'||e.pageProtected||e.singleNearFrameProtected||e.userOrientationConfirmed||
     !e.processed?.width||!e.processed?.height||(!e.sourceQuad&&!e.cropped))return false;
  const w=e.processed.width,h=e.processed.height,r=Math.max(w,h)/Math.min(w,h);
  return Math.min(w,h)>=120&&r>=1.28&&r<=2.05;
 }
 async function probe(source,read,isCurrent=()=>true){
  if(!source?.width||!source?.height||typeof read!=='function')return null;
  const angles=source.width>=source.height?[0,180]:[90,270],passes=[];
  // Bounded OCR copies only. Never change the stored source.
  const scan=async(mode)=>{
   const results=[];
   for(const angle of angles){
    if(!isCurrent())return null;
    const rotated=document.createElement('canvas'),sw=angle%180?source.height:source.width,sh=angle%180?source.width:source.height;
    const scale=Math.min(2.4,1400/sw),w=Math.max(1,Math.round(sw*scale)),h=Math.max(1,Math.round(sh*scale));
    rotated.width=w;rotated.height=h;let header=null;
    try{
     const g=rotated.getContext('2d',{alpha:false});g.fillStyle='#fff';g.fillRect(0,0,w,h);g.translate(w/2,h/2);g.rotate(angle*Math.PI/180);
     if(mode==='contrast')g.filter='grayscale(1) contrast(1.45)';
     g.drawImage(source,-source.width*scale/2,-source.height*scale/2,source.width*scale,source.height*scale);
     let c=rotated;
     if(mode==='header'){
      header=document.createElement('canvas');header.width=w;header.height=Math.max(1,Math.round(h*.23));
      header.getContext('2d',{alpha:false}).drawImage(rotated,0,0);c=header;
     }
     const r=await read(c,mode==='contrast'?'11':'6');
     results.push({angle,text:r?.text||'',confidence:Number(r?.confidence)||0});
    }finally{if(header)header.width=header.height=1;rotated.width=rotated.height=1;}
   }
   return results;
  };
  for(const mode of ['natural','contrast']){
   const p=await scan(mode);if(!p)return null;passes.push(p);
  }
  // The title strip is a further independent reading, never a guess.
  if(!select(passes)&&passes.some(p=>p.some(r=>evidence(r).n>0))){
   const p=await scan('header');if(!p)return null;passes.push(p);
  }
  return isCurrent()?select(passes):null;
 }
 window.DocFixOcrOrientation=Object.freeze({evidence,choose,select,eligible,probe});
})();