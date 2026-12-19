'use strict';
module.exports=async function groupWindowsQA(){
 const check=(v,m)=>{if(!v)throw Error(m)};
 const ai=window.DocFixNeuralEdges;
 check((await ai.selfTest()).ok,'Initial ONNX self-test failed');
 const c=document.createElement('canvas');c.width=640;c.height=400;
 const g=c.getContext('2d',{alpha:false});g.fillStyle='#374151';g.fillRect(0,0,640,400);g.fillStyle='#f8fafc';g.fillRect(80,48,480,304);g.fillStyle='#1f2937';g.font='25px Arial';g.fillText('FACSIMILE - DOCUMENTO DI PROVA',100,95);
 for(let i=0;i<8;i++)g.fillRect(100,120+i*24,380-i*15,8);
 const rough=[{x:80/640,y:48/400},{x:560/640,y:48/400},{x:560/640,y:352/400},{x:80/640,y:352/400}];
 const before=await crypto.subtle.digest('SHA-256',g.getImageData(0,0,640,400).data);
 const expected=await ai.propose(c,rough,{format:'card'});
 const samples=[],start=performance.now();let nonNull=0;
 try{
  for(let i=0;i<40;i++){
   const actual=await ai.propose(c,rough,{format:'card'});
   check(JSON.stringify(actual)===JSON.stringify(expected),'Repeated neural proposal changed');
   if(actual)nonNull++;
   const test=await ai.selfTest();check(test.ok&&test.tensorLength>=65536,'Repeated self-test failed');
   if((i+1)%10===0)samples.push({iterations:i+1,ms:Math.round(performance.now()-start),heap:performance.memory?.usedJSHeapSize??null});
  }
  const after=await crypto.subtle.digest('SHA-256',g.getImageData(0,0,640,400).data);
  check(new Uint8Array(before).every((v,i)=>v===new Uint8Array(after)[i]),'Original mutated');
  // Exercise actual CSS rules in the running browser, without import/export.
  const bodyHad=document.body.classList.contains('has-document'),workspace=$('workspace');
  const previousHidden=workspace.hidden,card=document.createElement('article');
  card.className='page-card needs-check';const tag=document.createElement('span');tag.className='tag warning';tag.textContent='Bordi da verificare';card.append(tag);
  const preview=document.createElement('button');preview.className='preview';const img=document.createElement('img');preview.append(img);card.append(preview);workspace.append(card);document.body.classList.add('has-document');workspace.hidden=false;
  try{
   const tagStyle=getComputedStyle(tag),cardStyle=getComputedStyle(card),imageStyle=getComputedStyle(img);
   check(tagStyle.color==='rgb(121, 71, 7)','Warning color mismatch '+tagStyle.color);
   check(cardStyle.borderTopColor==='rgb(214, 166, 74)','Review border mismatch '+cardStyle.borderTopColor);
   check(imageStyle.objectFit==='contain','Thumbnail not contained');
   return {scope:'40 repeated real ONNX proposals and self-tests, synthetic card; heap snapshots not peak; computed CSS only',samples,nonNull,expected,originalPreserved:true,ui:{warning:tagStyle.color,border:cardStyle.borderTopColor,objectFit:imageStyle.objectFit},elapsedMs:Math.round(performance.now()-start)};
  }finally{card.remove();workspace.hidden=previousHidden;if(!bodyHad)document.body.classList.remove('has-document');}
 }finally{c.width=c.height=1;}
};
