'use strict';
module.exports=async function groupWindowsQA(){
 const check=(v,m)=>{if(!v)throw Error(m)};
 const hash=async c=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,c.width,c.height).data))).join(',');
 const file=async i=>{
  const c=document.createElement('canvas');c.width=1200;c.height=1800;
  const g=c.getContext('2d',{alpha:false});
  const bg=g.createLinearGradient(0,0,1200,1800);bg.addColorStop(0,'#55575a');bg.addColorStop(1,'#35383d');g.fillStyle=bg;g.fillRect(0,0,c.width,c.height);
  const colors=i===0?['#e3cf9b','#85b9d1']:['#c2d6ae','#d4a0b7'];
  for(let n=0;n<2;n++){
   const x=150,y=180+n*790;g.fillStyle=colors[n];g.fillRect(x,y,900,560);
   g.fillStyle='#18202a';g.font='bold 54px Arial';g.fillText('FACSIMILE '+(i+1)+'-'+(n+1),x+65,y+105);
   g.font='32px Arial';g.fillText('DOCUMENTO SINTETICO DI PROVA',x+65,y+180);
   for(let j=0;j<5;j++)g.fillRect(x+65,y+230+j*43,280+j*60,10);
   g.fillStyle='#2c465c';g.fillRect(x+710,y+220,105,205);
   g.fillStyle='#fff';g.fillRect(x+740,y+250,45,145);
  }
  const blob=await new Promise(r=>c.toBlob(r,'image/png'));check(blob,'Synthetic source failed');c.width=c.height=1;
  return new File([blob],'synthetic-'+(i+1)+'.png',{type:'image/png'});
 };
 // Direct physical audit on new source pixels: one high-contrast card and
 // one deliberately borderless candidate. No invented proof or personal data.
 const mixedCanvas=document.createElement('canvas');mixedCanvas.width=1200;mixedCanvas.height=1800;
 const mg=mixedCanvas.getContext('2d',{alpha:false});mg.fillStyle='#414346';mg.fillRect(0,0,1200,1800);
 mg.fillStyle='#e7d4a0';mg.fillRect(150,180,900,560);
 mg.fillStyle='#17212a';mg.fillRect(240,290,450,28);mg.fillRect(240,420,310,25);
 const rect=(l,t,r,b)=>[{x:l/1200,y:t/1800},{x:r/1200,y:t/1800},{x:r/1200,y:b/1800},{x:l/1200,y:b/1800}];
 const mixedCandidates=[{quad:rect(150,180,1050,740),confidence:.88},{quad:rect(150,970,1050,1530),confidence:.88}];
 const beforeMixed=await hash(mixedCanvas);
 const mixedProof=window.DocFixPairProof.verify(mixedCanvas,mixedCandidates);
 check(mixedProof.verified===false&&mixedProof.partialCards?.length===2,'Actual individual physical proof missing: '+mixedProof.reason);
 check(mixedProof.partialCards[0].physicallyVerified===true&&mixedProof.partialCards[1].physicallyVerified===false,'Borderless candidate was approved');
 const mixedResult=decideTwoUpProof(mixedCanvas,mixedCandidates);
 check(mixedResult.partialVerified===true&&mixedResult.needsReview,'Renderer lost individual proof');
 check(await hash(mixedCanvas)===beforeMixed,'Individual audit changed original pixels');
 mixedCanvas.width=mixedCanvas.height=1;
 const files=[await file(0),await file(1)],sources=files.map((file,i)=>({file,id:i+1,batchId:1,batchPos:i,batchSize:2,documentMode:'cards'}));
 $('document-mode').value='cards';$('pdf-layout').value='a4';$('pdf-quality').value='compact';
 try{localStorage.setItem('docfix_crop_mode','smart');}catch{}
 const start=performance.now(),session=newLandscapeSession();let imported=[];
 try{for(const s of sources){const batch=await makeImageEntries(s.file,s.id,2,{...s,landscapeSession:session});check(batch.length===2,'Actual import did not produce two cards for synthetic source '+s.id+' (got '+batch.length+')');imported.push(...batch);}}
 finally{await closeLandscapeSession(session);}
 const importMs=Math.round(performance.now()-start),originals=[...new Set(imported.map(e=>e.original))];
 check(imported.length===4&&originals.length===2,'2+2 source provenance failed');
 const originalsBefore=await Promise.all(originals.map(hash)),previewsBefore=await Promise.all(imported.map(e=>hash(e.processed)));
 const initial=imported.map(e=>({source:e.sourceIndex,slot:e.splitSlot,pending:e.manualPending===true,verified:e.cropVerified===true,geometry:!!e.geometryReview,orientation:!!e.orientationReview}));
 check(imported.every(e=>e.processed&&e.processed.width>1&&e.processed.height>1),'Invalid imported preview');
 check(imported.every(e=>e.cropVerified===true||e.manualPending===true),'Unproved crop escaped gate');
 entries=imported;sourceFiles=sources;manuallyOrdered=false;repaint();
 const blobs=[],names=[],create=URL.createObjectURL.bind(URL),click=HTMLAnchorElement.prototype.click;
 URL.createObjectURL=function(b){if(b?.type==='application/pdf')blobs.push(b);return create(b);};
 HTMLAnchorElement.prototype.click=function(){if(this.download?.endsWith('.pdf')){names.push(this.download);return;}return click.call(this);};
 const inspect=async b=>{
  const engine=await window.DocFixPdfEngine.load(),task=engine.getDocument({data:new Uint8Array(await b.arrayBuffer())});
  try{const doc=await task.promise;let dims=[];for(let i=1;i<=doc.numPages;i++){const p=await doc.getPage(i),v=p.getViewport({scale:1});dims.push([Math.round(v.width),Math.round(v.height)]);p.cleanup?.();}return {pages:doc.numPages,bytes:b.size,dims};}finally{await task.destroy();}
 };
 let blocked=null,originalPdf=null,simulatedConfirmations=0,finalPdf=null,wrongOrderRejected=false;
 try{
  const auto=initial.every(x=>x.verified&&!x.pending);
  if(!auto){
   check(initial.some(x=>x.pending),'No safe export decision');
   await exportPdf();blocked=blobs.length===0;check(blocked,'Unverified official crop exported');
   await exportOriginalsSafely();check(blobs.length===1,'Original PDF missing: '+$('status').textContent);
   originalPdf=await inspect(blobs[0]);check(originalPdf.pages===2,'Expected two full originals');
   // Deliberate simulated operator confirmation on synthetic cards only.
   // This is NOT automatic approval and must be reported separately.
   for(const e of entries.filter(e=>e.manualPending===true)){
    check(window.DocFixScanner.validQuad(e.sourceQuad),'No editable source quad');
    const ok=window.DocFixManualEdit.commit(e,e.original,0,e.sourceQuad,'crop',{validQuad:q=>window.DocFixScanner.validQuad(q),rotatedQuad,crop:(c,q)=>window.DocFixScanner.process(c,{crop:true,quad:q,rotation:0,filter:'original',strength:0},4200),quality:qualityAudit});
    check(ok,'Simulated manual confirmation failed');simulatedConfirmations++;
   }
  }
  const n=blobs.length,t=performance.now();await exportPdf();check(blobs.length===n+1,'Official PDF missing: '+$('status').textContent);
  finalPdf={...await inspect(blobs[n]),ms:Math.round(performance.now()-t)};check(finalPdf.pages===4,'Official PDF did not contain four pages');
  check(finalPdf.dims.every(([w,h],i)=>{const c=entries[i].processed;return c.width>c.height?w===842&&h===595:w===595&&h===842;}),'Wrong A4 dimensions/orientation: '+JSON.stringify(finalPdf.dims));
  await verifyRasterVisual(blobs[n],entries,'a4');
  const reordered=entries.slice();[reordered[0],reordered[3]]=[reordered[3],reordered[0]];
  try{await verifyRasterVisual(blobs[n],reordered,'a4');}catch(e){wrongOrderRejected=true;}
  check(wrongOrderRejected,'Page swap not rejected');
  check(JSON.stringify(await Promise.all(originals.map(hash)))===JSON.stringify(originalsBefore),'Original pixels changed');
  if(auto)check(JSON.stringify(await Promise.all(imported.map(e=>hash(e.processed))))===JSON.stringify(previewsBefore),'Automatic export changed previews');
  return {scope:'actual Electron synthetic two-photo import and actual PDF bytes; no personal photos; simulated confirmation reported separately',individualPixelAudit:true,importMs,initial,automaticFourPagePdf:auto,blocked,originalPdf,simulatedConfirmations,finalPdf,wrongOrderRejected,originalPixelsUnchanged:true,order:entries.map(e=>({source:e.sourceIndex,slot:e.splitSlot})),names};
 }finally{URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click;}
};
