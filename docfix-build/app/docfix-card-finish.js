/* DocFix 1.9.69 — source-backed card finishing. Local OCR is used only
 * for orientation and explicit CIE profile evidence; no invented pixels.
 * A near-frame crop always retains its manual geometry lock. */
(()=>{'use strict';
 const norm=t=>String(t||'').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ');
 const markers=[/\b(?:REPUBBLICA ITALIANA|MINISTERO DELL.INTERNO|MINISTERO DELLA SALUTE)\b/,/\b(?:COGNOME|SURNAME|GIVEN NAMES?)\b/,/\b(?:DATA DI NASCITA|DATE OF BIRTH|LUOGO DI NASCITA|PLACE OF BIRTH)\b/,/\b(?:CODICE FISCALE|FISCAL CODE)\b/,/\b(?:SCADENZA|DATE OF EXPIRY|EXPIRY DATE|CARD EXPIRY|VALIDITA)\b/,/\b(?:CITTADINANZA|NATIONALITY|COMUNE DI|QUESTURA DI|DATE AND AUTHORITY OF ISSUE)\b/,/\b(?:NUMERO DI IDENTIFICAZIONE|IDENTIFICATION NUMBER|PERSONAL IDENTIFICATION)\b/];
 function evidence(r){
  const t=norm(r?.text),confidence=Number(r?.confidence)||0;
  const cie=/\b(?:CARTA DI IDENTITA|IDENTITY CARD)\b/.test(t),health=/\b(?:TESSERA SANITARIA|TESSERA EUROPEA DI ASSICURAZIONE MALATTIA|EUROPEAN HEALTH INSURANCE CARD)\b/.test(t),licence=/\b(?:PATENTE DI GUIDA|DRIVING LICEN[CS]E)\b/.test(t),permit=/\b(?:PERMESSO DI SOGGIORNO|RESIDENCE PERMIT)\b/.test(t);
  const titles=[cie,health,licence,permit].filter(Boolean).length;
  const fields=markers.filter(re=>re.test(t)).length;
  const lines=String(r?.text||'').toUpperCase().split(/\r?\n/).map(x=>x.replace(/\s/g,''));
  const mrz=lines.some(x=>/^(?:C[<R]|I[<D])ITA[A-Z0-9<]{19,28}$/.test(x))&&lines.some(x=>/^[A-Z<]{24,34}$/.test(x)&&x.includes('<<'));
  const strong=confidence>=52&&titles<=1&&((titles===1&&fields>=2)||fields>=3||mrz&&fields>=1);
  return {strong,cie:cie&&titles===1,fields,score:fields*2+titles*3+(mrz?4:0)+confidence/100};
 }
 function decide(results){
  if(!Array.isArray(results)||results.length!==2||!results.every(x=>[0,90,180,270].includes(x.angle))||(results[0].angle-results[1].angle+360)%360!==180)return null;
  const ranked=results.map(r=>({angle:r.angle,...evidence(r)})).sort((a,b)=>b.score-a.score);
  return ranked[0].strong&&!ranked[1].strong&&ranked[0].score-ranked[1].score>=3?ranked[0]:null;
 }
 const ratio=c=>Math.max(c.width,c.height)/Math.min(c.width,c.height);
 const bounds=q=>({l:Math.min(...q.map(p=>p.x)),r:Math.max(...q.map(p=>p.x)),t:Math.min(...q.map(p=>p.y)),b:Math.max(...q.map(p=>p.y))});
 const area=q=>Math.abs(q.reduce((s,p,i)=>s+p.x*q[(i+1)%4].y-p.y*q[(i+1)%4].x,0))/2;
 const median=v=>v.slice().sort((a,b)=>a-b)[v.length>>1];
 const inside=(p)=>p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1;
 function eligible(e){return e?.kind==='raster'&&e.manualPending===true&&e.orientationReview===true&&!e.pageProtected&&!e.singleNearFrameProtected&&!e.contactGroup&&e.sourceQuad?.length===4&&e.processed?.width>0&&e.processed?.height>0&&e.processed.height>e.processed.width*1.25&&ratio(e.processed)<=2.05&&Math.min(e.processed.width,e.processed.height)>=120;}
 function canExpand(e){
  if(!eligible(e)||!e.original||e.splitCount>1||e.twoUp||e.threeUp)return false;
  const r=ratio(e.original),a=area(e.sourceQuad),b=bounds(e.sourceQuad);
  return r>=1.50&&r<=1.79&&a>=.65&&a<.86&&Math.max(b.l,1-b.r,b.t,1-b.b)>.065;
 }
 // Seek four sustained OUTER color transitions near the image margin.
 // A fitted line is only a provisional suggestion. The previous crop is
 // never replaced by a smaller one. Border-touching photos are not certified.
 function outerQuad(source,rough){
  const scale=Math.min(1,800/Math.max(source.width,source.height)),w=Math.round(source.width*scale),h=Math.round(source.height*scale);
  const c=document.createElement('canvas');c.width=w;c.height=h;
  try{
   const g=c.getContext('2d',{alpha:false,willReadFrequently:true});g.drawImage(source,0,0,w,h);const data=g.getImageData(0,0,w,h).data;
   const rgb=(x,y)=>{const k=(y*w+x)*4;return [data[k],data[k+1],data[k+2]];};
   const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
   const fits=[];
   for(let side=0;side<4;side++){
    const n=side%2?h:w,d=side%2?w:h;
    const sample=(t,p)=>side===0?rgb(t,p):side===1?rgb(w-1-p,t):side===2?rgb(t,h-1-p):rgb(p,t);
    let best=null;
    for(let si=-30;si<=30;si++)for(let oi=3;oi<=57;oi++){
     const slope=si*.0025,off=oi*.002,near=[],far=[],inner=[],third=[0,0,0];let ok=true,good=0;
     for(let j=0;j<31;j++){
      const t=.13+.74*j/30,i=Math.round(t*(n-1)),p=Math.round((off+slope*(t-.5))*(d-1));
      if(p<3||p+13>=d){ok=false;break;}
      const v=dist(sample(i,p+3),sample(i,p-3)),f=dist(sample(i,p+7),sample(i,p-3)),u=dist(sample(i,p+7),sample(i,p+13));
      near.push(v);far.push(f);inner.push(u);if(v>=19&&f>=23){good++;third[Math.min(2,Math.floor(j/10))]++;}
     }
     if(!ok||good<22||third.some(x=>x<6)||median(near)<25||median(far)<28)continue;
     const score=median(near)*.65+median(far)*.35+25*good/31-median(inner)*.4-off*160;
     if(!best||score>best.score)best={slope,off,score,support:good/31};
    }
    if(!best)return null; // Never invent an unobserved side.
    const offset=best.off-1.6/(d-1),a=offset-best.slope/2,b=offset+best.slope/2;
    const endpoints=side===0?[{x:0,y:a},{x:1,y:b}]:side===1?[{x:1-a,y:0},{x:1-b,y:1}]:side===2?[{x:0,y:1-a},{x:1,y:1-b}]:[{x:a,y:0},{x:b,y:1}];
    fits.push(endpoints);
   }
   function cross(a,b){const u={x:a[1].x-a[0].x,y:a[1].y-a[0].y},v={x:b[1].x-b[0].x,y:b[1].y-b[0].y},d=u.x*v.y-u.y*v.x;if(Math.abs(d)<.1)return null;const p={x:b[0].x-a[0].x,y:b[0].y-a[0].y},t=(p.x*v.y-p.y*v.x)/d;return {x:a[0].x+t*u.x,y:a[0].y+t*u.y};}
   const q=fits.map((f,i)=>cross(fits[(i+3)%4],f));
   if(q.some(p=>!p||p.x<-.012||p.y<-.012||p.x>1.012||p.y>1.012))return null;
   const out=q.map(p=>({x:Math.min(1,Math.max(0,p.x)),y:Math.min(1,Math.max(0,p.y))}));
   const a=area(out),old=area(rough),before=bounds(rough),after=bounds(out);
   if(!window.DocFixScanner?.validQuad(out)||a<.84||a<old*1.08||a>.995||after.l>before.l+.015||after.r<before.r-.015||after.t>before.t+.025||after.b<before.b-.025)return null;
   return out;
  }finally{c.width=c.height=1;}
 }
 async function probe(source,read){
  const angles=source.width>=source.height?[0,180]:[90,270],decisions=[];
  for(const mode of ['natural','contrast']){
   const results=[];
   for(const angle of angles){
    const c=document.createElement('canvas'),sw=angle%180?source.height:source.width,sh=angle%180?source.width:source.height,s=Math.min(2,1400/sw);c.width=Math.round(sw*s);c.height=Math.round(sh*s);
    try{const g=c.getContext('2d',{alpha:false});g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.translate(c.width/2,c.height/2);g.rotate(angle*Math.PI/180);if(mode==='contrast')g.filter='grayscale(1) contrast(1.45)';g.drawImage(source,-source.width*s/2,-source.height*s/2,source.width*s,source.height*s);const r=await read(c,mode==='natural'?'6':'11');results.push({angle,text:r?.text||'',confidence:Number(r?.confidence)||0});}finally{c.width=c.height=1;}
   }
   const decision=decide(results);if(decision)decisions.push(decision);
   // A clearly supported result with multiple independent fields needs
   // no more expensive retry; ambiguous and conflicting passes abstain.
   if(decision?.fields>=4)break;
  }
  return decisions.length&&new Set(decisions.map(x=>x.angle)).size===1?decisions.sort((a,b)=>b.score-a.score)[0]:null;
 }
 async function finish(e,read){
  if(!eligible(e))return null;
  if(canExpand(e)){
   const d=await probe(e.original,read);
   if(d?.cie){
    const q=outerQuad(e.original,e.sourceQuad);
    // If physical proposal fails, preserve the original source for review
    // rather than crop through a full-frame CIE's printed material.
    const src=q?window.DocFixScanner.process(e.original,{crop:true,quad:q,rotation:0,filter:'original',strength:0},4200):e.original;
    if(src?.width&&src?.height){
     const result=window.DocFixGroup2.rotateCanvas(src,d.angle);if(src!==e.original&&result!==src)src.width=src.height=1;
     return {processed:result,sourceQuad:q||[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}],rotation:d.angle,expanded:true,outerSupported:!!q};
    }
   }
  }
  const d=await probe(e.processed,read);
  if(!d)return null;
  return {processed:window.DocFixGroup2.rotateCanvas(e.processed,d.angle),sourceQuad:e.sourceQuad,rotation:((Number(e.rotation)||0)+d.angle)%360,expanded:false};
 }
 window.DocFixCardFinish=Object.freeze({evidence,decide,eligible,canExpand,outerQuad,probe,finish});
})();
