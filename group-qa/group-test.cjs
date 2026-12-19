'use strict';
module.exports=async function groupWindowsQA(){
 const check=(v,m)=>{if(!v)throw Error(m)};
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
 const blob=await new Promise(r=>c.toBlob(r,'image/png'));check(blob?.size,'PNG encoding failed');
 const stats=new Map(),restorers=[];
 function measure(name,fn){return function(...args){
  const start=performance.now(),record=()=>{const v=stats.get(name)||{calls:0,ms:0,maxMs:0};const elapsed=performance.now()-start;v.calls++;v.ms+=elapsed;v.maxMs=Math.max(v.maxMs,elapsed);stats.set(name,v);};
  try{const r=fn.apply(this,args);if(r&&typeof r.then==='function')return Promise.resolve(r).finally(record);record();return r;}catch(e){record();throw e;}
 };}
 function moduleTimes(name,methods){const original=window[name];if(!original)return;const copy={...original};for(const k of methods)if(typeof original[k]==='function')copy[k]=measure(name+'.'+k,original[k]);window[name]=Object.freeze(copy);restorers.push(()=>window[name]=original);}
 const oldPrimary=makeImageEntriesPrimary,oldBase=makeImageEntriesBase,oldLandscape=finishLandscapeEntries,oldQuality=qualityAudit,oldNormalize=photoNormalize;
 makeImageEntriesPrimary=measure('import.primary',oldPrimary);makeImageEntriesBase=measure('import.baseIncludingPrimary',oldBase);finishLandscapeEntries=measure('import.landscapeOrientation',oldLandscape);qualityAudit=measure('quality.audit',oldQuality);photoNormalize=measure('photo.normalize',oldNormalize);
 restorers.push(()=>{makeImageEntriesPrimary=oldPrimary;makeImageEntriesBase=oldBase;finishLandscapeEntries=oldLandscape;qualityAudit=oldQuality;photoNormalize=oldNormalize;});
 moduleTimes('DocFixOpenCV',['detect','detectTextureGroups','inspect']);
 moduleTimes('DocFixVisionSupervisor',['propose','proposeGroup','auditDenseReview']);
 moduleTimes('DocFixScanner',['process','resize','detectDocument']);
 moduleTimes('DocFixCardFinish',['finish']);
 moduleTimes('DocFixNeuralEdges',['detect','propose','predict']);
 moduleTimes('DocFixLandscapeOrientation',['probe']);
 localStorage.removeItem('docfix_crop_mode');
 let list=[];
 const heap=()=>performance.memory?.usedJSHeapSize??null;
 const initialHeap=heap(),start=performance.now();
 try{
  list=await window.DocFixDesktopDiagnostics.makeImageEntries(new File([blob],'synthetic-profile.png',{type:'image/png'}),0,1,{documentMode:'cards'});
  const importMs=Math.round(performance.now()-start),afterHeap=heap();
  check(list.length===10&&list.every(e=>e.manualPending===true&&e.cropVerified===false),'Unexpected source separation or review state');
  check(list.every(e=>Math.max(...quads.map(q=>window.DocFixOpenCV.overlap(q,e.sourceQuad).iou))>=.85),'Unexpected geometry');
  check((await window.DocFixNeuralEdges.selfTest()).ok,'Actual ONNX model self-test failed');
  const hash=async p=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',p.getContext('2d').getImageData(0,0,p.width,p.height).data))).map(v=>v.toString(16).padStart(2,'0')).join('');
  const rows=[];for(const e of list)rows.push({quad:e.sourceQuad,rotation:e.rotation,manual:e.manualPending,proof:e.denseEdgeEvidence,orientation:e.ocrOrientationState??null,pixels:await hash(e.processed)});
  const unique=new Set(list.flatMap(e=>[e.original,e.processed]));
  const canvasBytes=[...unique].filter(Boolean).reduce((n,x)=>n+x.width*x.height*4,0);
  const timings=[...stats.entries()].map(([stage,v])=>({stage,calls:v.calls,ms:Math.round(v.ms*10)/10,maxMs:Math.round(v.maxMs*10)/10})).sort((a,b)=>b.ms-a.ms);
  return {scope:'one synthetic ten-card Windows Electron import, instrumented; inclusive timings may overlap; JS heap is a snapshot, not peak memory',importMs,initialHeap,afterHeap,retainedCanvasBytesEstimate:canvasBytes,documents:list.length,manualGatePreserved:true,rows,timings};
 }finally{for(const r of restorers.reverse())r();for(const v of new Set([c,...list.flatMap(e=>[e.processed,e.original])]))if(v)v.width=v.height=1;}
};
