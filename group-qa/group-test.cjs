'use strict';
module.exports=async function groupWindowsQA(code){
 const check=(v,m)=>{if(!v)throw Error(m)};
 const cv=window.DocFixOpenCV,vision=window.DocFixVisionSupervisor,diag=window.DocFixDesktopDiagnostics;
 check(cv?.detect&&cv?.detectTextureGroups&&vision?.auditDenseReview&&diag?.makeImageEntries,'Application modules missing');
 const previous={DocFixOpenCV:cv,DocFixNeuralEdges:window.DocFixNeuralEdges};
 new Function('window',code.old)(previous);
 const clip=(s,a,b)=>{let i=s.indexOf(a),j=s.indexOf(b,i+1);check(i>=0&&j>i,'Missing matcher');return s.slice(i,j)};
 const getMatcher=s=>new Function('window',clip(s,'const area=q=>','function cyclicAlign(')+clip(s,'function provisionalDenseGroup(','async function proposeGroup(')+';return provisionalDenseGroup;')(window);
 const oldMatch=getMatcher(code.old),newMatch=getMatcher(code.current);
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
 const tests=[];
 for(const [n,angle,complex,full] of [[6,25,true,true],[10,35,true,true],[10,45,true,true]]){
  const {c,quads}=fixture(n,angle,complex),g=c.getContext('2d'),before=g.getImageData(0,0,W,H).data;
  const start=performance.now(),regions=await cv.detectTextureGroups(c),contours=await cv.detect(c);
  const detectedMs=Math.round(performance.now()-start);
  const old=oldMatch(contours,regions,W,H),now=newMatch(contours,regions,W,H);
  const seeded=quads.map(quad=>({quad:quad.map(p=>({x:p.x,y:p.y})),denseReviewOnly:true}));
  // A known-source padded contour tests the real physical audit independently
  // of whether the region detector located every document.
  for(const s of seeded){const center=s.quad.reduce((a,p)=>({x:a.x+p.x/4,y:a.y+p.y/4}),{x:0,y:0});s.quad=s.quad.map(p=>({x:center.x+(p.x-center.x)*1.02,y:center.y+(p.y-center.y)*1.02}));}
  const proofs=vision.auditDenseReview(c,seeded);
  check(Array.isArray(proofs)&&proofs.length===n,'Physical audit result length');
  const actualProofs=now?vision.auditDenseReview(c,now):null;
  const blank=document.createElement('canvas');blank.width=W;blank.height=H;const bg=blank.getContext('2d');bg.fillStyle='#aaa';bg.fillRect(0,0,W,H);
  const rejected=vision.auditDenseReview(blank,seeded);check(rejected.every(x=>x===null),'Blank source incorrectly confirmed');blank.width=blank.height=1;
  let pipeline=null;
  if(full){
   localStorage.removeItem('docfix_crop_mode');
   const blob=await new Promise(r=>c.toBlob(r,'image/png')),t=performance.now();
   const out=await diag.makeImageEntries(new File([blob],'synthetic.png',{type:'image/png'}),0,1,{documentMode:'cards'});
   const elapsed=Math.round(performance.now()-t),entries=out.map(e=>{const scores=e.sourceQuad?quads.map(q=>cv.overlap(q,e.sourceQuad).iou):[];const max=Math.max(0,...scores);return {match:max,sample:max>0?scores.indexOf(max)+1:null,verified:e.cropVerified===true,manual:e.manualPending===true,edgeEvidence:e.denseEdgeEvidence?.sides===4};});
   check(out.length>=1&&out.length<=10&&new Set(out.map(e=>e.processed)).size===out.length,'Invalid output count or alias');
   check(out.every(e=>!e.denseEdgeEvidence||e.cropVerified!==true&&e.manualPending===true),'Review-only proof promoted to verified');
   pipeline={count:out.length,exact:out.length===n&&entries.every(e=>e.match>=.85)&&new Set(entries.map(e=>e.sample)).size===n,edgeEvidence:entries.filter(e=>e.edgeEvidence).length,verified:entries.filter(e=>e.verified).length,elapsedMs:elapsed,entries};
   for(const v of new Set([...out.map(e=>e.processed),...out.map(e=>e.original)]))if(v&&v!==c)v.width=v.height=1;
  }
  const after=g.getImageData(0,0,W,H).data;check(before.every((v,i)=>v===after[i]),'Source mutated');
  tests.push({n,angle,complex,regions:regions.length,contours:contours.length,oldMatches:old?.length||0,newMatches:now?.length||0,knownSeedFourEdges:proofs.filter(Boolean).length,actualFourEdges:actualProofs?.filter(Boolean).length||0,blankFalsePositives:rejected.filter(Boolean).length,detectedMs,pipeline});
  console.log('TILTED_FIXTURE',JSON.stringify(tests.at(-1)));
  c.width=c.height=1;
 }
 return {tests,sourcePreserved:true,reviewGatePreserved:true,scope:'synthetic, actual OpenCV and app import, separate known-seed source-edge test'};
};
