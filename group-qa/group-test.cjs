'use strict';
module.exports=async function groupWindowsQA(){
 const check=(v,m)=>{if(!v)throw Error(m)};
 const hash=async c=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,c.width,c.height).data))).join(',');
 // Direct physical audit on new source pixels: one high-contrast card and
 // one deliberately borderless candidate. No invented proof or personal data.
 const mixedCanvas=document.createElement('canvas');mixedCanvas.width=1200;mixedCanvas.height=1800;
 const mg=mixedCanvas.getContext('2d',{alpha:false});mg.fillStyle='#414346';mg.fillRect(0,0,1200,1800);
 mg.fillStyle='#e7d4a0';mg.fillRect(150,180,900,560);
 mg.fillStyle='#17212a';mg.fillRect(240,290,450,28);mg.fillRect(240,420,310,25);
 const rect=(l,t,r,b)=>[{x:l/1200,y:t/1800},{x:r/1200,y:t/1800},{x:r/1200,y:b/1800},{x:l/1200,y:b/1800}];
 const mixedCandidates=[{quad:rect(150,180,1050,740),confidence:.88},{quad:rect(150,970,1050,1530),confidence:.88}];
 const beforeMixed=await hash(mixedCanvas);
 const mixedProof=window.DocFixPairProof.verifyProtected(mixedCanvas,mixedCandidates);
 check(Array.isArray(mixedProof)&&mixedProof.length===2,'Actual dual-scale proof missing');
 check(mixedProof[0].physicallyVerified===true&&mixedProof[1].physicallyVerified===false,'Borderless candidate approved');
 const scan=window.DocFixScanner;
 const original=mixedCanvas;
 const entriesLocal=mixedCandidates.map((c,i)=>({kind:'raster',original,processed:scan.process(original,{crop:true,quad:c.quad,rotation:0,filter:'original',strength:0},4200),sourceIndex:1,twoUp:true,splitCount:2,splitSlot:i,manualPending:true,cropVerified:false,geometryReview:true,orientationReview:true,rotation:0,sourceQuad:c.quad}));
 const before=entriesLocal.map(e=>e.processed),secondHash=await hash(before[1]);
 const start=performance.now();
 check(confirmProtectedTwoUp(entriesLocal),'Actual recovered preview commit failed');
 const elapsed=Math.round(performance.now()-start);
 check(entriesLocal[0].cropVerified===true&&!entriesLocal[0].manualPending&&!entriesLocal[0].geometryReview,'Verified card stayed pending');
 check(entriesLocal[1].manualPending===true&&!entriesLocal[1].cropVerified,'Unverified card approved');
 check(entriesLocal[0].orientationReview===true,'Orientation uncertainty cleared incorrectly');
 check(entriesLocal[0].processed!==before[0]&&before[0].width===1,'Superseded preview not released');
 check(entriesLocal[1].processed===before[1]&&await hash(before[1])===secondHash,'Other preview changed');
 check(await hash(original)===beforeMixed,'Original changed');
 entriesLocal.forEach(e=>e.processed.width=e.processed.height=1);
 return {scope:'actual Electron dual-resolution audit and original-source rewarp on synthetic pixels',verified:1,pending:1,originalPixelsUnchanged:true,neighbourUnchanged:true,orientationReviewRetained:true,elapsedMs:elapsed};
 }