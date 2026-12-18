'use strict';
module.exports=async function groupWindowsQA(code){
 const check=(v,m)=>{if(!v)throw Error(m)};
 const scan=window.DocFixScanner,cv=window.DocFixOpenCV,vision=window.DocFixVisionSupervisor,diag=window.DocFixDesktopDiagnostics;
 check(scan?.process&&cv?.detectTextureGroups&&vision?.compatible&&diag?.makeImageEntries,'Real app modules missing');
 const c=document.createElement('canvas');c.width=1000;c.height=1900;
 const g=c.getContext('2d',{alpha:false,willReadFrequently:true});g.fillStyle='rgb(55,55,55)';g.fillRect(0,0,c.width,c.height);
 const rects=Array.from({length:10},(_,i)=>[i%2?550:50,70+Math.floor(i/2)*365,400,250]);
 rects.forEach(([x,y,w,h],i)=>{
  g.fillStyle='rgb(220,220,220)';g.fillRect(x,y,w,h);
  g.fillStyle='rgb(40,40,40)';g.font='23px Arial';g.fillText('FACSIMILE '+(i+1),x+27,y+50);
  g.font='16px Arial';g.fillText('DOCUMENTO DI PROVA',x+27,y+78);
  for(let j=0;j<7;j++)for(let k=0;k<8;k++){g.fillStyle=(j+k+i)%3?'#747474':'#454545';g.fillRect(x+32+k*42,y+96+j*17,22,6);}
 });
 const pixels=g.getImageData(0,0,c.width,c.height).data;
 const blob=await new Promise(r=>c.toBlob(r,'image/png'));check(blob&&blob.size>0,'PNG encoding failed');
 const f=new File([blob],'ten-synthetic-cards.png',{type:'image/png'});
 localStorage.removeItem('docfix_crop_mode');
 const t=performance.now();
 const out=await diag.makeImageEntries(f,0,1,{documentMode:'cards'});
 const elapsedMs=Math.round(performance.now()-t);
 const expected=rects.map(([x,y,w,h])=>[{x:x/1000,y:y/1900},{x:(x+w)/1000,y:y/1900},{x:(x+w)/1000,y:(y+h)/1900},{x:x/1000,y:(y+h)/1900}]);
 check(Array.isArray(out)&&out.length>=1&&out.length<=10,'Unsafe output count');
 const entries=out.map(e=>{const scores=e.sourceQuad?expected.map(q=>cv.overlap(q,e.sourceQuad).iou):[];const best=Math.max(0,...scores);return {w:e.processed?.width,h:e.processed?.height,cropVerified:e.cropVerified===true,manualPending:e.manualPending===true,pageProtected:e.pageProtected===true,singleNearFrameProtected:e.singleNearFrameProtected===true,match:best,sample:best>0?scores.indexOf(best)+1:null,how:e.how}});
 const original=out[0].original;
 const actual=original?.width===1000&&original?.height===1900?original.getContext('2d').getImageData(0,0,1000,1900).data:null;
 const sourcePreserved=!!actual&&pixels.every((v,i)=>v===actual[i]);
 check(entries.every(e=>e.w>1&&e.h>1),'Invalid output canvas');
 const exact=out.length===10&&entries.every(e=>e.match>=.85)&&new Set(entries.map(e=>e.sample)).size===10;
 const fullyVerified=exact&&entries.every(e=>e.cropVerified);
 const unique=new Set(out.map(e=>e.processed)).size===out.length;
 check(unique,'Aliased output');
 const verdict={expected:10,detected:out.length,exact,fullyVerified,sourcePreserved,unique,elapsedMs,entries,method:'real application makeImageEntries; no injected proposals or detectors'};
 // This exploratory run records detector failures rather than pretending
 // that successful execution implies ten correctly verified outputs.
 const all=new Set([c,...out.map(e=>e.processed),...out.map(e=>e.original)]);for(const v of all)if(v)v.width=v.height=1;
 return verdict;
};
