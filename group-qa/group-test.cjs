'use strict';
module.exports=async function groupWindowsQA(code){
 const check=(v,m)=>{if(!v)throw Error(m)};
 const scan=window.DocFixScanner,cv=window.DocFixOpenCV,vision=window.DocFixVisionSupervisor,diag=window.DocFixDesktopDiagnostics;
 check(scan?.process&&cv?.detectTextureGroups&&vision?.compatible&&diag?.qualityAudit,'Real app modules missing');
 const geometry=new Function('window',code.support+';return {verifyRecoveredGroup,nearlyBlankCandidate};')(window);
 const rects=Array.from({length:10},(_,i)=>[i%2?550:50,70+Math.floor(i/2)*365,400,250]);
 const quad=(x,y,w,h)=>[{x:x/1000,y:y/1900},{x:(x+w)/1000,y:y/1900},{x:(x+w)/1000,y:(y+h)/1900},{x:x/1000,y:(y+h)/1900}];
 function fixture(n){
  const c=document.createElement('canvas');c.width=1000;c.height=1900;
  const g=c.getContext('2d',{alpha:false,willReadFrequently:true});g.fillStyle='rgb(55,55,55)';g.fillRect(0,0,c.width,c.height);
  rects.slice(0,n).forEach(([x,y,w,h],i)=>{
   g.fillStyle='rgb(220,220,220)';g.fillRect(x,y,w,h);
   g.fillStyle='rgb(40,40,40)';g.font='23px Arial';g.fillText('FACSIMILE '+(i+1),x+27,y+50);
   g.font='16px Arial';g.fillText('DOCUMENTO DI PROVA',x+27,y+78);
   for(let j=0;j<7;j++)for(let k=0;k<8;k++){g.fillStyle=(j+k+i)%3?'#747474':'#454545';g.fillRect(x+32+k*42,y+96+j*17,22,6);}
  });
  return c;
 }
 const trials=[];
 for(const n of [2,6,10]){
  const c=fixture(n),g=c.getContext('2d'),before=g.getImageData(0,0,c.width,c.height).data;
  const t=performance.now(),found=await cv.detectTextureGroups(c);
  const expected=rects.slice(0,n).map(r=>quad(...r));
  const matches=found.map(x=>Math.max(0,...expected.map(q=>cv.overlap(q,x.quad).iou)));
  const allMatched=found.length===n&&matches.every(v=>v>=.65)&&new Set(found.map(x=>expected.map(q=>cv.overlap(q,x.quad).iou).indexOf(Math.max(...expected.map(q=>cv.overlap(q,x.quad).iou))))).size===n;
  const after=g.getImageData(0,0,c.width,c.height).data;check(before.every((v,i)=>v===after[i]),'Detector mutated source');
  trials.push({expected:n,detected:found.length,matched:allMatched,ms:Math.round(performance.now()-t),iou:matches});
  c.width=c.height=1;
 }
 // Exercise the new extension path with known geometry seeds. The seed
 // provider and first pass are fixtures; physical source audits, matching,
 // crop/warp, quality evaluation and canvas pixels are the real modules.
 const original=fixture(10),g=original.getContext('2d'),originalPixels=g.getImageData(0,0,original.width,original.height).data;
 const seeds=rects.map(r=>({quad:quad(...r),agreement:true,independent:true,matchedSides:4}));
 const proved=geometry.verifyRecoveredGroup(original,seeds);
 check(proved?.length===10&&proved.every(x=>x.physicallyVerified),'Actual 10-ROI perimeter audit did not verify fixture');
 const initialQuad=proved[0].quad,initial=scan.process(original,{crop:true,quad:initialQuad,rotation:0,filter:'original',strength:0},4200);
 const oldPixels=initial.getContext('2d').getImageData(0,0,initial.width,initial.height).data;
 const prior=[{kind:'raster',original,processed:initial,sourceQuad:initialQuad,cropVerified:true,review:false,manualPending:false,rotation:0,splitSlot:0,splitCount:1,title:'Existing verified card',source:'fixture.png',sourceIndex:0}];
 const proxy={DocFixScanner:scan,DocFixOpenCV:{...cv,detectTextureGroups:async()=>seeds},DocFixVisionSupervisor:{...vision,proposeGroup:async()=>seeds},DocFixQuadAudit:window.DocFixQuadAudit,DocFixPairProof:window.DocFixPairProof,DocFixManualEdit:window.DocFixManualEdit,DocFixGroup2:window.DocFixGroup2,localStorage:window.localStorage};
 const deps={window:proxy,makeImageEntriesPrimary:async()=>prior,documentMode:()=> 'cards',cropMode:()=> 'smart',verifyRecoveredGroup:geometry.verifyRecoveredGroup,nearlyBlankCandidate:geometry.nearlyBlankCandidate,rotate:(c,a)=>window.DocFixGroup2.rotateCanvas(c,a),qualityAudit:diag.qualityAudit,console};
 const make=new Function(...Object.keys(deps),code.extension+';return makeImageEntriesBase;')(...Object.values(deps));
 const out=await make({name:'fixture.png'},0,1,{documentMode:'cards'});
 check(out.length===10&&out[0].processed===initial&&prior[0].splitCount===1,'Extension did not preserve existing crop');
 check(out.every((e,i)=>e.splitCount===10&&e.splitSlot===i&&e.cropVerified===true&&e.processed.width>1&&e.processed.height>1),'Invalid separated page metadata');
 check(new Set(out.map(e=>e.processed)).size===10,'Aliased crop');
 check(out.every((e,i)=>cv.overlap(e.sourceQuad,proved[i].quad).iou>.85),'Wrong source regions');
 const retained=initial.getContext('2d').getImageData(0,0,initial.width,initial.height).data,after=g.getImageData(0,0,original.width,original.height).data;
 check(oldPixels.length===retained.length&&oldPixels.every((v,i)=>v===retained[i]),'Existing pixels changed');
 check(originalPixels.every((v,i)=>v===after[i]),'Source changed');
 const dims=out.map(e=>({w:e.processed.width,h:e.processed.height}));
 for(const e of out)e.processed.width=e.processed.height=1;original.width=original.height=1;
 return {actualOpenCV:trials,controlledExtension:{sourceROIs:proved.length,outputCount:out.length,retainedPixels:oldPixels.length/4,originalPixelsUnchanged:true,existingCropUnchanged:true,distinctCanvases:true,actualPhysicalAudit:true,actualPerspectiveWarp:true,seedProviders:'fixture',dims}};
};
