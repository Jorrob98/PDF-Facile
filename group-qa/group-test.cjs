'use strict';
module.exports=async function groupWindowsQA(){
 const check=(v,m)=>{if(!v)throw Error(m)};
 const api=window.__DocFixEhicQA;check(api,'Missing private OCR hook');
 const cfBase='TSTXXX90A01Z999',odd=[1,0,5,7,9,13,15,17,19,21,2,4,18,20,11,3,6,8,12,14,16,10,22,25,24,23];
 const expected=cfBase+String.fromCharCode(65+[...cfBase].reduce((n,c,i)=>n+(i%2?(c>='0'&&c<='9'?+c:c.charCodeAt(0)-65):odd[c>='0'&&c<='9'?+c:c.charCodeAt(0)-65]),0)%26);
 const source=document.createElement('canvas');source.width=1800;source.height=650;
 const g=source.getContext('2d',{alpha:false});g.fillStyle='#fff';g.fillRect(0,0,1800,650);g.fillStyle='#101010';
 g.font='bold 34px Arial';g.fillText('FACSIMILE - TESSERA EUROPEA DI ASSICURAZIONE MALATTIA',32,70);
 g.font='30px Arial';g.fillText('6 Numero identificazione personale',32,280);g.fillText('7 Numero identificazione istituzione',960,280);
 g.font='bold 46px monospace';g.fillText(expected,32,340);g.fillText('ENTE00001',960,340);
 const pixels=()=>g.getImageData(0,0,source.width,source.height).data;
 const hash=async()=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',pixels()))).join(',');
 const before=await hash(),report=[];const start=performance.now(),w=await api.worker();let alternative=null;
 try{
  alternative=document.createElement('canvas');alternative.width=source.width;alternative.height=source.height;
  const a=alternative.getContext('2d',{alpha:false});a.filter='grayscale(1) contrast(1.15)';a.drawImage(source,0,0);
  for(const [name,c,psm] of [['natural',source,'6'],['contrast',alternative,'6']]){
   const r=await api.recognizeOne(w,c,psm,true);
   const zones=r.codedZones||[];
   report.push({...r,name});
   check(zones.filter(z=>z.kind==='fiscal').length===1,'Actual numbered label not isolated in '+name+' confidence='+r.confidence+' zones='+JSON.stringify(zones));
   check(zones.find(z=>z.kind==='fiscal').rect[2]<.53,'Institution column crossed');
  }
  const target=api.codedZoneTarget(report,{type:'cf',side:'retro'},[]);
  // New diagnostic: distinguish page-level confidence, actual native TSV
  // rectangles and text disagreement. All content is generated above.
  const diagnostic=report.map(r=>({name:r.name,confidence:r.confidence,zones:r.codedZones,text:r.text}));
  if(!target)throw Error('Two-pass fiscal geometry missing: '+JSON.stringify(diagnostic));
  const review=await api.reviewCodedIdentifier(source,target,()=>true);
  check(review?.reviewOnly===true&&review.value===expected,'Checksum-valid review-only identifier not recovered');
  // Exercise actual production crop/filter/recognize with a new synthetic
  // coloured illumination gradient. Simulate only the two primary OCR misses
  // to force the newly introduced fallback; report this explicitly.
  const coloured=document.createElement('canvas');coloured.width=source.width;coloured.height=source.height;
  let forcedReads=0,channelReview=null;
  try{
   const cg=coloured.getContext('2d',{alpha:false,willReadFrequently:true});cg.drawImage(source,0,0);
   const img=cg.getImageData(0,0,coloured.width,coloured.height);
   for(let y=0;y<coloured.height;y++)for(let x=0;x<coloured.width;x++){
    const i=(y*coloured.width+x)*4,v=img.data[i]/255;
    img.data[i]=Math.round(v*(125+100*x/coloured.width));
    img.data[i+1]=Math.round(v*(145+90*x/coloured.width));
    img.data[i+2]=Math.round(v*(158+80*x/coloured.width));
   }
   cg.putImageData(img,0,0);
   const hashColour=async()=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',cg.getImageData(0,0,coloured.width,coloured.height).data))).join(',');
   const colourBefore=await hashColour();
   check(target.layout==='ehic-6','Missing explicit layout evidence');
   channelReview=await api.reviewCodedIdentifier(coloured,target,()=>true,async(c,psm,alphabet)=>{
    forcedReads++;
    if(forcedReads<=2)return {text:'',confidence:0};
    return api.recognizeOne(w,c,psm,false,alphabet);
   });
   check(forcedReads===4,'Fallback did not complete two channel reads: '+forcedReads);
   check(channelReview?.reviewOnly===true&&channelReview.value===expected,'Actual channel recovery not validated');
   check(await hashColour()===colourBefore,'Colour source changed');
  }finally{coloured.width=coloured.height=1;}
  check(await hash()===before,'Original pixels changed');
  return {scope:'actual native TSV and production fiscal reread on fabricated two-column layout',passes:report.map(r=>({name:r.name,confidence:r.confidence,zones:r.codedZones.length})),reviewOnly:true,correct:true,confidence:review.confidence,channelFallback:{simulatedPrimaryMisses:2,actualChannelReads:forcedReads-2,correct:true,confidence:channelReview.confidence},originalPixelsUnchanged:true,elapsedMs:Math.round(performance.now()-start)};
 }finally{if(alternative)alternative.width=alternative.height=1;source.width=source.height=1;await api.releaseWorkerNow();}
};