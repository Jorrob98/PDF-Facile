'use strict';
// This function runs inside the real application renderer, under its normal
// BrowserWindow security and offline policy. The document host alone is a fixture.
module.exports=async function panelWindowsQA(){
 const check=(v,m)=>{if(!v)throw Error(m)};
 const wait=async(f,ms=90000)=>{const end=Date.now()+ms;while(Date.now()<end){if(f())return;await new Promise(r=>setTimeout(r,50))}throw Error('Panel review timed out')};
 check(window.DocFixOCRMax&&window.DocFixLocalBackgroundReview,'Actual OCR scripts missing');
 check(document.querySelector('#dropzone')&&document.querySelector('#download'),'Actual app DOM missing');
 const c=document.createElement('canvas');c.width=960;c.height=350;
 const g=c.getContext('2d',{alpha:false,willReadFrequently:true});g.fillStyle='rgb(225,225,225)';g.fillRect(0,0,c.width,c.height);g.fillStyle='rgb(180,180,180)';g.font='42px Arial';g.fillText('TARGA: ZZ000ZZ',75,160);
 const bytes=g.getImageData(0,0,c.width,c.height).data;
 const snapshot={provider:'tesseract',text:'TARGA: ZZO00ZZ',confidence:.93,score:.91,signals:{cfs:[],vins:[],plates:['ZZO00ZZ'],dates:[],mrz:[]},structuredFields:[{name:'Targa',value:'ZZO00ZZ'}],candidates:[{provider:'tesseract',text:'TARGA: ZZO00ZZ'}],errors:[],localPasses:[{name:'natural',confidence:93,score:.91}]};
 const e={processed:c,ocrRevision:3,ocrResult:snapshot,ocrState:'ready',ocrError:''};
 const oldHost=window.DocFixOcrHost;let paired=0,painted=0;
 window.DocFixOcrHost=Object.freeze({entries:()=>[e],indexOf:x=>x===e?0:-1,repaint:()=>painted++,isBusy:()=>false,onOcrComplete:()=>paired++});
 try{
  window.DocFixOCRMax.openResult(e);
  let wrap=document.querySelector('.ocr-modal:last-of-type')||document.querySelector('.ocr-modal');
  check(wrap?.querySelector('.review-local'),'Review button missing');
  check(wrap.querySelector('.ocr-text').value===snapshot.text,'Primary not shown');
  wrap.querySelector('.review-local').click();
  await wait(()=>!!e.ocrResult?.localReview&&e.ocrState!=='working');
  const r=e.ocrResult.localReview,rest={...e.ocrResult};delete rest.localReview;
  check(JSON.stringify(rest)===JSON.stringify(snapshot),'Primary result modified');
  check(e.ocrRevision===3&&paired===0,'Review changed revision or invoked pairing');
  check(r.status==='conflicting-reading'&&r.review&&r.consensusVotes===0,'Expected alternative comparison not returned: '+JSON.stringify(r));
  const norm=s=>String(s||'').trim().replace(/\s+/g,' ').toUpperCase();
  check(norm(r.alternative)==='TARGA: ZZ000ZZ','Actual local OCR text mismatch: '+JSON.stringify(r));
  const after=g.getImageData(0,0,c.width,c.height).data;check(bytes.every((v,i)=>v===after[i]),'Original image changed');
  window.DocFixOCRMax.openResult(e);
  wrap=[...document.querySelectorAll('.ocr-modal')].at(-1);
  check(wrap.querySelector('.ocr-text').value===snapshot.text,'Primary textarea changed');
  const alt=wrap.querySelector('.ocr-alt-text');
  check(alt?.readOnly&&norm(alt.value)==='TARGA: ZZ000ZZ','Read-only alternative UI missing');
  check(wrap.querySelector('.ocr-review-note').textContent.includes('differiscono'),'Disagreement notice missing');
  wrap.querySelector('.close').click();
  // A non-applicable image must preserve primary evidence and not trigger OCR.
  g.fillStyle='rgb(225,225,225)';g.fillRect(0,0,c.width,c.height);
  e.ocrResult=snapshot;
  window.DocFixOCRMax.openResult(e);wrap=[...document.querySelectorAll('.ocr-modal')].at(-1);wrap.querySelector('.review-local').click();
  await wait(()=>!!e.ocrResult?.localReview&&e.ocrState!=='working');
  check(e.ocrResult.localReview.status==='not-applicable'&&e.ocrResult.text===snapshot.text&&paired===0,'Blank review gate failed');
  let offline=false;try{await fetch('https://example.com/docfix-panel-qa',{cache:'no-store'})}catch{offline=true}
  check(offline,'External network not blocked');
  return {actualAppDOM:true,realTesseract:true,primaryUnchanged:true,fieldsUnchanged:true,readOnlyAlternative:true,discordanceNotice:true,noPairing:true,revisionUnchanged:true,originalPixelsUnchanged:true,blankAbstention:true,offlinePolicy:true,repaints:painted,actualAlternative:r.alternative};
 }finally{window.DocFixOcrHost=oldHost;for(const m of document.querySelectorAll('.ocr-modal'))m.remove();c.width=c.height=1;}
};
