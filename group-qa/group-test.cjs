'use strict';
module.exports=async function groupWindowsQA(){
 const check=(v,m)=>{if(!v)throw Error(m)};
 const c=document.createElement('canvas');c.width=1152;c.height=2048;const g=c.getContext('2d',{alpha:false});
 g.fillStyle='#ded9cc';g.fillRect(0,0,c.width,c.height);g.fillStyle='#a5c4d6';g.fillRect(150,240,850,560);
 g.fillStyle='#344254';g.font='44px Arial';g.fillText('FACSIMILE - DOCUMENTO DI PROVA',180,320);
 g.fillStyle='#ecdfb0';g.fillRect(150,1000,850,560);
 const q=[{x:150/1152,y:240/2048},{x:1000/1152,y:240/2048},{x:1000/1152,y:760/2048},{x:150/1152,y:760/2048}];
 const preview=window.DocFixScanner.process(c,{crop:true,quad:q,rotation:0,filter:'original',strength:0},4200);
 const e={kind:'raster',original:c,processed:preview,sourceIndex:1,sourceQuad:q,twoUp:true,splitCount:2,splitSlot:0,rotation:0,manualPending:true,cropVerified:false,geometryReview:true,visualProvisional:true,review:true,title:'Facsimile'};
 const hash=async z=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',z.getContext('2d',{willReadFrequently:true}).getImageData(0,0,z.width,z.height).data))).join(',');
 const before=await hash(c),previewBefore=await hash(preview),saved=JSON.stringify(q);entries=[e];
 try{
  openCorrection(0);check(!$('editor').hidden&&editIndex===0,'Editor did not open');
  const start=editQuad.map(p=>({...p}));$('edit-side').value='2';
  for(let i=0;i<5;i++)$('edit-side-out10').click();
  check(Math.abs((editQuad[2].y-start[2].y)*2048-50)<1e-6&&Math.abs((editQuad[3].y-start[3].y)*2048-50)<1e-6,'Bottom endpoints did not move together by 50 source pixels');
  check(editQuad[0].y===start[0].y&&editQuad[1].y===start[1].y,'Opposite side moved');
  $('edit-side-in').click();check(Math.abs((editQuad[2].y-start[2].y)*2048-49)<1e-6,'One pixel inward failed');
  check(e.manualPending&&!e.cropVerified&&JSON.stringify(e.sourceQuad)===saved&&e.processed===preview,'Draft operation changed committed crop');
  $('edit-cancel').click();check($('editor').hidden&&editIndex===-1,'Cancel did not close');
  check(e.manualPending&&!e.cropVerified&&JSON.stringify(e.sourceQuad)===saved&&await hash(preview)===previewBefore,'Cancel changed committed preview');
  check(await hash(c)===before,'Original changed');
  return {scope:'actual Electron editor with synthetic weak-border card; manual draft only',outwardPx:50,inwardPx:1,unchangedOppositeSide:true,manualGatePreserved:true,cancelPreservedPreview:true,originalPixelsUnchanged:true};
 }finally{if(!$('editor').hidden)closeCorrection();entries=[];preview.width=preview.height=1;c.width=c.height=1;}
};