'use strict';
// This function runs inside the real application renderer, under its normal
// BrowserWindow security and offline policy. The document host alone is a fixture.
module.exports=async function panelWindowsQA(){
 const check=(v,m)=>{if(!v)throw Error(m)};
 const wait=async(f,ms=90000)=>{const end=Date.now()+ms;while(Date.now()<end){if(f())return;await new Promise(r=>setTimeout(r,50))}throw Error('Panel review timed out')};
 check(window.DocFixOCRMax&&window.DocFixLocalBackgroundReview,'Actual OCR scripts missing');
 check(document.querySelector('#dropzone')&&document.querySelector('#download'),'Actual app DOM missing');
 const im=new Image();im.src='data:image/png;base64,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';await im.decode();
 const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;
 const g=c.getContext('2d',{alpha:false,willReadFrequently:true});g.drawImage(im,0,0);
 const bytes=g.getImageData(0,0,c.width,c.height).data;
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(v=>v.toString(16).padStart(2,'0')).join('');
 check(digest==='d0d8d63c3255b423b4d1e4b319b6819c8daed19812642fc1d5b8778a4954657d','Fixture pixel digest mismatch '+digest);
 const eligibility=window.DocFixLocalBackgroundReview.localBackgroundRGBA(bytes.slice(),c.width,c.height);
 check(eligibility?.evidence>0,'Known fixture not eligible');
 const snapshot={provider:'tesseract',text:'VENDITORE: ESEMPIO BETA',confidence:.93,score:.91,signals:{cfs:[],vins:[],plates:[],dates:[],mrz:[]},structuredFields:[{name:'Venditore',value:'ESEMPIO BETA'}],candidates:[{provider:'tesseract',text:'VENDITORE: ESEMPIO BETA'}],errors:[],localPasses:[{name:'natural',confidence:93,score:.91}]};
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
  check(norm(r.alternative)==='VENDITORE: ESEMPIO ALFA','Actual local OCR text mismatch: '+JSON.stringify(r));
  const after=g.getImageData(0,0,c.width,c.height).data;check(bytes.every((v,i)=>v===after[i]),'Original image changed');
  window.DocFixOCRMax.openResult(e);
  wrap=[...document.querySelectorAll('.ocr-modal')].at(-1);
  check(wrap.querySelector('.ocr-text').value===snapshot.text,'Primary textarea changed');
  const alt=wrap.querySelector('.ocr-alt-text');
  check(alt?.readOnly&&norm(alt.value)==='VENDITORE: ESEMPIO ALFA','Read-only alternative UI missing');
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
