/* DocFix 1.9.70 candidate — independently verify 0/180-degree card orientation.
 * Local OCR evidence only. No crop, field replacement, count or page-order change. */
(()=>{'use strict';
 const norm=s=>String(s||'').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ');
 const titles=[
  /\b(?:CARTA DI IDENTITA|IDENTITY CARD)\b/,
  /\b(?:TESSERA SANITARIA|TESSERA EUROPEA DI ASSICURAZIONE MALATTIA|EUROPEAN HEALTH INSURANCE CARD)\b/,
  /\b(?:PATENTE DI GUIDA|DRIVING LICEN[CS]E)\b/,
  /\b(?:PERMESSO DI SOGGIORNO|RESIDENCE PERMIT)\b/];
 const fields=[
  /\b(?:REPUBBLICA ITALIANA|MINISTERO DELL.INTERNO|MINISTERO DELLA SALUTE)\b/,
  /\b(?:COGNOME|SURNAME|GIVEN NAMES?)\b/,
  /\b(?:DATA DI NASCITA|DATE OF BIRTH|LUOGO DI NASCITA|PLACE OF BIRTH)\b/,
  /\b(?:CODICE FISCALE|FISCAL CODE)\b/,
  /\b(?:SCADENZA|DATE OF EXPIRY|EXPIRY DATE|CARD EXPIRY|VALIDITA)\b/,
  /\b(?:CITTADINANZA|NATIONALITY|COMUNE DI|QUESTURA DI|DATE AND AUTHORITY OF ISSUE)\b/,
  /\b(?:NUMERO DI IDENTIFICAZIONE|IDENTIFICATION NUMBER|PERSONAL IDENTIFICATION)\b/,
  /\b(?:EMISSIONE|ISSUING|DATA DI RILASCIO|DATE OF ISSUE)\b/];
 function mrz(text){
  const lines=String(text||'').toUpperCase().split(/\r?\n/).map(x=>x.replace(/\s/g,'')).filter(Boolean);
  for(let i=0;i+2<lines.length;i++){
   const [a,b,c]=lines.slice(i,i+3);
   if(/^(?:C[<R]|I[<D])ITA[A-Z0-9<]{25}$/.test(a)&&/^[A-Z0-9<]{30}$/.test(b)&&(b.match(/\d/g)||[]).length>=8&&/^[A-Z<]{30}$/.test(c)&&c.includes('<<'))return true;
  }
  return false;
 }
 function evidence(r,mode){
  const t=norm(r?.text),conf=Number(r?.confidence)||0;
  const titleHits=titles.map(re=>re.test(t)),n=titleHits.filter(Boolean).length,fieldCount=fields.filter(re=>re.test(t)).length,zone=mrz(r?.text);
  const title=n===1?titleHits.indexOf(true):-1;
  const strong=conf>=52&&n<=1&&(mode==='header'?(n===1&&fieldCount>=1):(n===1&&fieldCount>=2||fieldCount>=4||zone&&fieldCount>=1));
  return {strong,title,fieldCount,zone,score:fieldCount*2+(n===1?4:0)+(zone?5:0)+conf/100};
 }
 function vote(pass){
  if(!['natural','contrast','header'].includes(pass?.mode)||!Array.isArray(pass.readings)||pass.readings.length!==2||new Set(pass.readings.map(r=>r.angle)).size!==2||!pass.readings.every(r=>[0,180].includes(r.angle)))return null;
  const ranked=pass.readings.map(r=>({angle:r.angle,...evidence(r,pass.mode)})).sort((a,b)=>b.score-a.score);
  if(!ranked[0].strong||ranked[1].strong||ranked[0].score-ranked[1].score<3)return null;
  return {...ranked[0],mode:pass.mode};
 }
 function decide(passes){
  if(!Array.isArray(passes)||new Set(passes.map(p=>p.mode)).size!==passes.length)return null;
  // Abstain on any strong evidence for both directions, even if a single pass
  // would otherwise be rejected. Header alone cannot authorize a rotation.
  const strong=new Set(passes.flatMap(p=>p.readings.filter(r=>evidence(r,p.mode).strong).map(r=>r.angle)));
  if(strong.size!==1)return null;
  const votes=passes.map(vote).filter(Boolean);
  if(votes.length<2||new Set(votes.map(v=>v.angle)).size!==1||!votes.some(v=>v.mode!=='header'))return null;
  const types=new Set(votes.filter(v=>v.title>=0).map(v=>v.title));
  if(types.size>1)return null;
  return {angle:votes[0].angle,methods:votes.map(v=>v.mode),reason:'two-pass-bilingual-semantic-orientation'};
 }
 function eligible(e){
  const c=e?.processed;
  return e?.kind==='raster'&&!!c&&c.height>=120&&c.width/c.height>=1.35&&c.width/c.height<=1.9&&
   e.sourceQuad?.length===4&&(e.cropVerified===true||e.manualPending===true)&&!e.pageProtected&&!e.singleNearFrameProtected&&!e.contactGroup&&!e.userOrientationConfirmed&&!e.ocrOrientationState;
 }
 async function probe(source,read){
  if(!source?.width||!source?.height||source.width/source.height<1.35||source.width/source.height>1.9)return null;
  const passes=[];
  for(const mode of ['natural','contrast','header']){
   const readings=[];
   for(const angle of [0,180]){
    const c=document.createElement('canvas'),s=Math.min(2,1400/source.width);
    c.width=Math.round(source.width*s);c.height=Math.round(source.height*s);
    let header=null;
    try{
     const g=c.getContext('2d',{alpha:false});g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.translate(c.width/2,c.height/2);g.rotate(angle*Math.PI/180);
     if(mode==='contrast')g.filter='grayscale(1) contrast(1.45)';
     g.drawImage(source,-c.width/2,-c.height/2,c.width,c.height);
     let target=c;
     if(mode==='header'){header=document.createElement('canvas');header.width=c.width;header.height=Math.round(c.height*.30);header.getContext('2d',{alpha:false}).drawImage(c,0,0);target=header;}
     const r=await read(target,mode==='contrast'?'11':'6');
     readings.push({angle,text:r?.text||'',confidence:Number(r?.confidence)||0});
    }finally{if(header)header.width=header.height=1;c.width=c.height=1;}
   }
   passes.push({mode,readings});
   // A later pass cannot remove contradictory strong evidence. After
   // natural + contrast, a lone header vote cannot reach the two-vote gate.
   // These abstentions are logically final; no positive threshold changes.
   const directions=new Set(passes.flatMap(p=>p.readings.filter(r=>evidence(r,p.mode).strong).map(r=>r.angle)));
   if(directions.size>1)return null;
   if(mode==='contrast'){
    if(decide(passes))break;
    if(!passes.some(p=>vote(p)))return null;
   }
  }
  return decide(passes);
 }
 function apply(e,decision,rotate){
  if(!eligible(e)||!decision||![0,180].includes(decision.angle))return false;
  const before=e.processed;
  const next=decision.angle?rotate(before,180):before;
  if(!next||next.width!==before.width||next.height!==before.height)return false;
  e.processed=next;e.rotation=((Number(e.rotation)||0)+decision.angle)%360;
  e.ocrOrientationState='verified-landscape';
  // A verified recovery group sets review solely from its three explicit
  // checks. Clear only its orientation-only warning, never geometry/quality
  // or manual approval gates. Legacy preview warnings remain unchanged.
  const onlyOrientation=e.textureRecovery===true&&e.visionGroupAgreement===true&&
   e.cropVerified===true&&e.orientationReview===true&&!e.geometryReview&&!e.qualityReview&&!e.manualPending&&!e.visualProvisional;
  e.orientationReview=false;
  if(onlyOrientation)e.review=false;
  e.how=(e.how||'')+' · Verso verificato con due letture OCR locali';
  return true;
 }
 window.DocFixLandscapeOrientation=Object.freeze({evidence,mrz,vote,decide,eligible,probe,apply});
})();