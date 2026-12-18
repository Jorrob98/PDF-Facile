'use strict';
module.exports=async function groupWindowsQA(code){
 const check=(v,m)=>{if(!v)throw Error(m)};
 const current=window.DocFixOpenCV,diag=window.DocFixDesktopDiagnostics;
 check(current?.selfTest&&diag?.makeImageEntries,'Application modules missing');
 await current.selfTest();
 new Function('window',code.old)(window);
 const old=window.DocFixOpenCV;
 window.DocFixOpenCV=current;
 check(old!==current&&old.detectTextureGroups&&window.cv?.Mat,'Baseline runtime missing');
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

 const {c,quads}=fixture(10,45,true),g=c.getContext('2d'),before=g.getImageData(0,0,W,H).data;
 const blob=await new Promise(r=>c.toBlob(r,'image/png'));check(blob&&blob.size>0,'PNG encoding failed');
 const hash=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data))).map(v=>v.toString(16).padStart(2,'0')).join('');
 const inputDigest=await hash(before);
 async function trial(api){
  window.DocFixOpenCV=api;
  localStorage.removeItem('docfix_crop_mode');
  const start=performance.now();
  const out=await diag.makeImageEntries(new File([blob],'synthetic-benchmark.png',{type:'image/png'}),0,1,{documentMode:'cards'});
  const ms=Math.round(performance.now()-start);
  try{
   check(out.length===10&&new Set(out.map(e=>e.processed)).size===10,'Incorrect output count or alias');
   const rows=[];
   for(const e of out){
    const scores=quads.map(q=>api.overlap(q,e.sourceQuad).iou),match=Math.max(...scores);
    check(match>=.85&&e.denseEdgeEvidence?.sides===4&&e.manualPending===true&&e.cropVerified!==true,'Geometry or review gate failed');
    const p=e.processed;
    rows.push({quad:e.sourceQuad,match,sample:scores.indexOf(match)+1,w:p.width,h:p.height,pixels:await hash(p.getContext('2d').getImageData(0,0,p.width,p.height).data),manual:e.manualPending,proof:e.denseEdgeEvidence});
   }
   check(new Set(rows.map(r=>r.sample)).size===10,'Duplicate document');
   const orig=out[0].original;
   check(orig.width===W&&orig.height===H&&await hash(orig.getContext('2d').getImageData(0,0,W,H).data)===inputDigest,'Original changed');
   return {ms,rows};
  }finally{for(const v of new Set([...out.map(e=>e.processed),...out.map(e=>e.original)]))if(v&&v!==c)v.width=v.height=1;}
 }
 try{
  // One warmup per version, then alternate order on the same renderer.
  const baseline=await trial(old),warm=await trial(current);
  check(JSON.stringify(baseline.rows)===JSON.stringify(warm.rows),'Warmup results differ');
  const times=[[],[]],apis=[old,current];
  for(let k=0;k<3;k++){
   for(const j of k%2?[1,0]:[0,1]){
    const r=await trial(apis[j]);check(JSON.stringify(r.rows)===JSON.stringify(baseline.rows),'Crop result changed in trial '+k);
    times[j].push(r.ms);console.log('WINDOWS_AB_TRIAL',JSON.stringify({trial:k+1,variant:j?'optimized':'baseline',ms:r.ms}));
   }
  }
  check(await hash(g.getImageData(0,0,W,H).data)===inputDigest,'Source fixture mutated');
  const median=a=>a.slice().sort((x,y)=>x-y)[1];
  return {times,medians:times.map(median),matchedTrials:3,warmups:2,exactCropPixels:true,originalPreserved:true,allTenEdges:true,manualGatePreserved:true,inputDigest,scope:'same Windows Electron renderer, synthetic ten-card 45 degree complex background, complete makeImageEntries import; excludes file creation and output hashing'};
 }finally{window.DocFixOpenCV=current;c.width=c.height=1;}
};
