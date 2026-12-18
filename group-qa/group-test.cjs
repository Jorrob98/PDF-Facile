'use strict';
module.exports=async function groupWindowsQA(){
 const check=(v,m)=>{if(!v)throw Error(m)};
 const current=window.DocFixOpenCV,diag=window.DocFixDesktopDiagnostics,manual=window.DocFixManualEdit;
 check(current?.overlap&&diag?.makeImageEntries&&manual?.denseReviewSuggestion,'Application modules missing');
 const W=1800,H=3000;
 function fixture(n,angle,complex){
  const c=document.createElement('canvas');c.width=W;c.height=H;
  const g=c.getContext('2d',{alpha:false,willReadFrequently:true});
  if(complex){const bg=g.createLinearGradient(0,0,W,H);bg.addColorStop(0,'#39444e');bg.addColorStop(.5,'#777062');bg.addColorStop(1,'#514b44');g.fillStyle=bg;}
  else g.fillStyle='#373737';
  g.fillRect(0,0,W,H);
  if(complex){g.strokeStyle='rgba(15,15,15,.10)';g.lineWidth=2;for(let y=0;y<H;y+=19){g.beginPath();g.moveTo(0,y);g.lineTo(W,y+23);g.stroke();}}
  const quads=[];
  for(let i=0;i<n;i++){
   const cx=450+(i%2)*900,cy=angle===45?330+Math.floor(i/2)*585:300+Math.floor(i/2)*600,a=(i%2?angle:-angle)*Math.PI/180;
   g.save();g.translate(cx,cy);g.rotate(a);g.fillStyle=complex?(i%2?'#e7e1cf':'#cbdce7'):'#dcdcdc';g.fillRect(-240,-150,480,300);
   g.fillStyle='#282828';g.font='27px Arial';g.fillText('FACSIMILE '+(i+1),-212,-93);g.font='20px Arial';g.fillText('DOCUMENTO DI PROVA',-212,-58);
   for(let j=0;j<7;j++)for(let k=0;k<8;k++){g.fillStyle=(j+k+i)%3?'#747474':'#454545';g.fillRect(-206+k*54,-28+j*20,28,8);}
   g.restore();
   quads.push([[-240,-150],[240,-150],[240,150],[-240,150]].map(([x,y])=>({x:(cx+x*Math.cos(a)-y*Math.sin(a))/W,y:(cy+x*Math.sin(a)+y*Math.cos(a))/H})));
  }
  return {c,quads};
 }


 const {c,quads}=fixture(10,45,true);
 const hash=async canvas=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data))).map(v=>v.toString(16).padStart(2,'0')).join('');
 const inputDigest=await hash(c);
 const blob=await new Promise(r=>c.toBlob(r,'image/png'));check(blob?.size,'PNG encoding failed');
 localStorage.removeItem('docfix_crop_mode');
 const start=performance.now();
 const list=await diag.makeImageEntries(new File([blob],'synthetic-editor.png',{type:'image/png'}),0,1,{documentMode:'cards'});
 const importMs=Math.round(performance.now()-start);
 let editorMs=0,eligible=0;
 try{
  check(list.length===10&&list.every(e=>e.manualPending===true&&e.cropVerified===false),'Unexpected source separation or review state');
  check(list.every(e=>Math.max(...quads.map(q=>current.overlap(q,e.sourceQuad).iou))>=.85),'Unexpected geometry');
  const original=list[0].original;
  check(await hash(original)===inputDigest,'Original pixels changed at import');
  entries=list;repaint();
  const candidates=list.filter(e=>manual.denseReviewSuggestion(e,list,current.overlap)?.denseProof);
  eligible=candidates.length;check(eligible>0,'No source-bound four-edge suggestions available');
  const equalQuad=(a,b)=>a.length===b.length&&a.every((p,i)=>Math.abs(p.x-b[i].x)<1e-8&&Math.abs(p.y-b[i].y)<1e-8);
  const e=candidates[0],idx=list.indexOf(e),previous=e.processed,prevQuad=JSON.stringify(e.sourceQuad);
  const begin=performance.now();openCorrection(idx);editorMs=Math.round(performance.now()-begin);
  check(!$('editor').hidden&&$('corners').querySelectorAll('.corner').length===4,'Four handles not visible');
  check($('edit-suggestion').textContent.includes('Quattro bordi rilevati'),'Evidence label missing');
  check(equalQuad(editQuad,rotatedQuad(e.sourceQuad,e.rotation||0)),'Incorrect initial corners');
  const before=editQuad.map(p=>({...p})),r=editRotation;
  $('edit-rotate').click();check(editRotation===(r+90)%360&&equalQuad(editQuad,rotatedQuad(before,90)),'Rotation geometry changed');
  $('edit-left').click();check(editRotation===r&&equalQuad(editQuad,before),'Rotation round trip failed');
  $('edit-nudge-right').click();check(!equalQuad(editQuad,before)&&window.DocFixScanner.validQuad(editQuad),'Precision nudge failed');
  $('edit-cancel').click();check($('editor').hidden&&e.processed===previous&&JSON.stringify(e.sourceQuad)===prevQuad&&e.manualPending===true,'Cancel mutated entry');
  const proof=e.denseEdgeEvidence,oldStrength=proof.strength;
  proof.strength=31;check(!manual.rememberDenseProof(e),'Weak evidence registered');proof.strength=oldStrength;
  openCorrection(idx);check(!$('edit-suggestion').textContent.includes('Quattro bordi rilevati'),'Revoked evidence displayed as proven');
  $('edit-cancel').click();check(manual.rememberDenseProof(e),'Valid evidence could not be restored');
  openCorrection(idx);$('edit-apply').click();
  check($('editor').hidden&&e.manualPending===false&&e.cropVerified===true&&e.denseEdgeEvidence===undefined,'Manual apply failed');
  check(list.filter(x=>x.manualPending).length===9,'Confirmation affected other documents');
  check($('download-ready').disabled,'Cropped PDF gate unlocked prematurely');
  await exportPdf();check($('status').textContent.includes('Prima conferma'),'Cropped PDF export not blocked');
  check(await hash(original)===inputDigest,'Original pixels changed during editor');
  return {scope:'synthetic Windows Electron editor, single import; not real photos',documents:list.length,eligible,importMs,editorMs,rotation:true,nudge:true,cancel:true,revocation:true,apply:true,pdfGate:true,originalPreserved:true};
 }finally{if(!$('editor').hidden)closeCorrection();entries=[];for(const v of new Set([c,...list.map(e=>e.processed),...list.map(e=>e.original)]))if(v)v.width=v.height=1;}
};
