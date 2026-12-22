(()=>{'use strict';
const VERSION='1.9.30';
let workerPromise=null,workerIdleTimer=null,queue=[],queuedEntries=new Set(),running=false,cloudStatus=null,settingsOpen=false;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

function ensureStyle(){
 if(document.getElementById('docfix-ocr-max-style'))return;
 const s=document.createElement('style');s.id='docfix-ocr-max-style';s.textContent=`
 .ocr-max-button{appearance:none;border:1px solid #b8d9d2;background:#e8faf6;color:#086b61;border-radius:12px;padding:9px 13px;font:900 12px/1 system-ui;box-shadow:0 5px 16px #173b4b0d}
 .ocr-max-button.active{background:#087f79;color:#fff;border-color:#087f79}.ocr-max-button:disabled{opacity:.55}
 .ocr-page-status{width:100%;margin-top:9px;border:1px solid #d3e5e4;border-radius:10px;background:#f5fbfa;color:#235868;padding:8px 10px;text-align:left;font:800 11px/1.35 system-ui}
 .ocr-page-status.working{color:#775315;background:#fff8e7;border-color:#efd8a0}.ocr-page-status.bad{color:#9a3f35;background:#fff5f3;border-color:#efc6c2}
 .ocr-modal{position:fixed;inset:0;z-index:12000;display:grid;place-items:center;padding:24px;background:#102f4360;backdrop-filter:blur(8px)}
 .ocr-card{width:min(760px,100%);max-height:92vh;overflow:auto;background:#fff;border:1px solid #dce8eb;border-radius:22px;padding:24px;box-shadow:0 30px 100px #0c2f4444}
 .ocr-card h3{margin:0 0 7px;color:#12384e;font-size:24px}.ocr-card p{color:#607887;line-height:1.5}
 .ocr-grid{display:grid;grid-template-columns:1fr 1fr;gap:13px}.ocr-grid .wide{grid-column:1/-1}
 .ocr-field label{display:block;font-size:12px;font-weight:850;color:#365a6c;margin:0 0 6px}.ocr-field input{width:100%;border:1px solid #c8dce2;border-radius:10px;padding:11px 12px;color:#17384b;background:#fbfdfd}
 .ocr-provider{border:1px solid #dde8eb;border-radius:14px;padding:14px;margin:14px 0;background:#fbfdfd}.ocr-provider strong{display:flex;align-items:center;justify-content:space-between;gap:8px;color:#23495c}
 .ocr-ok{color:#087c70}.ocr-off{color:#8b6d3c}.ocr-actions{display:flex;justify-content:flex-end;gap:9px;flex-wrap:wrap;margin-top:18px}.ocr-actions button{border:0;border-radius:11px;padding:11px 14px;font-weight:850}
 .ocr-actions .primary{background:#0b8f84;color:#fff}.ocr-actions .secondary{background:#edf2f4;color:#405f70}.ocr-actions .danger{background:#fff0ef;color:#9b3d35}
 .ocr-result-meta{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}.ocr-chip{padding:6px 9px;border-radius:999px;background:#e9f6f3;color:#146d64;font-size:11px;font-weight:850}
 .ocr-text{width:100%;min-height:280px;resize:vertical;border:1px solid #cbdde2;border-radius:12px;padding:13px;font:13px/1.5 ui-monospace,SFMono-Regular,Consolas,monospace;color:#17384b;background:#fbfdfd}
 .ocr-fields{display:flex;flex-wrap:wrap;gap:7px;margin:8px 0}.ocr-field-chip{padding:7px 10px;border-radius:8px;background:#f0f5f7;color:#36596a;font:750 12px/1.45 system-ui;max-width:100%;overflow-wrap:anywhere;white-space:normal}
 .ocr-field-section,.ocr-raw-section,.ocr-local-review{border:1px solid #d6e2e8;border-radius:12px;padding:12px 14px;margin:12px 0}
 .ocr-field-section h4{font-size:14px;color:#23495c;margin:0 0 4px}.ocr-field-section p{font-size:12px;margin:0}.ocr-empty{font-size:12px;color:#40566c}
 .ocr-raw-section,.ocr-local-review{background:#fffaed;border-color:#e6c785;color:#794707}.ocr-raw-section summary{cursor:pointer;font-size:12px;font-weight:800}.ocr-local-review p{color:#694910;margin:6px 0;font-size:12px;overflow-wrap:anywhere}
 .ocr-card button:focus-visible,.ocr-card summary:focus-visible,.ocr-card textarea:focus-visible{outline:2px solid #087f92;outline-offset:2px}
 @media(max-width:700px){.ocr-grid{grid-template-columns:1fr}.ocr-grid .wide{grid-column:auto}.ocr-card{padding:18px}}
 `;document.head.appendChild(s);
}
function abs(p){return new URL(p,location.href).toString()}
async function loadTesseract(){
 if(window.Tesseract)return window.Tesseract;
 await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='./vendor/tesseract/tesseract.min.js';s.onload=resolve;s.onerror=()=>reject(Error('Motore OCR locale non disponibile'));document.head.appendChild(s)});
 return window.Tesseract;
}
// A hung WASM worker must not block all remaining documents. Timers are
// always cancelled; late worker initialization is disposed, never reused.
const OCR_TIMEOUT='Tempo massimo OCR locale superato';
function boundedOcr(task,ms){
 let timer;
 const work=Promise.resolve().then(task);
 return Promise.race([work,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(OCR_TIMEOUT)),ms);})])
  .finally(()=>clearTimeout(timer));
}
async function stopOcrWorker(w){
 if(!w)return;
 try{await boundedOcr(()=>w.terminate(),1500);}catch{}
}
async function startOcrWorker(factory){
 let abandoned=false;
 const creation=Promise.resolve().then(factory).then(w=>{
  if(abandoned){void stopOcrWorker(w);throw Error(OCR_TIMEOUT);}
  return w;
 });
 try{return await boundedOcr(()=>creation,30000);}
 catch(error){abandoned=true;throw error;}
}
async function worker(){
 if(workerIdleTimer){clearTimeout(workerIdleTimer);workerIdleTimer=null}
 if(!workerPromise){const pending=startOcrWorker(async()=>{
  const T=await boundedOcr(loadTesseract,12000);
  return T.createWorker(['ita','eng'],1,{
   // This worker only recognizes text (OEM 1); orientation detect retains legacy.
   legacyCore:false,legacyLang:false,cachePath:'docfix-ita-config-v1-lstm',
   workerPath:abs('./vendor/tesseract/worker.min.js'),
   corePath:abs('./vendor/tesseract-core/'),
   langPath:abs('./vendor/tessdata/'),gzip:true
  });
 });workerPromise=pending;pending.catch(()=>{if(workerPromise===pending)workerPromise=null;});}
 return workerPromise;
}
async function releaseWorkerNow(){
 if(workerIdleTimer){clearTimeout(workerIdleTimer);workerIdleTimer=null}
 const w=workerPromise;workerPromise=null;
 try{const resolved=await boundedOcr(()=>w,1500);await stopOcrWorker(resolved);}catch{if(w)void w.then(stopOcrWorker,()=>{});}
}
function scheduleWorkerRelease(){
 if(workerIdleTimer)clearTimeout(workerIdleTimer);
 workerIdleTimer=setTimeout(()=>{void releaseWorkerNow()},90000);
}
function makeCanvas(source,w,h,filter='none'){
 const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));
 try{
  const g=c.getContext('2d',{alpha:false});g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';g.filter=filter;g.drawImage(source,0,0,c.width,c.height);g.filter='none';return c;
 }catch(error){c.width=c.height=1;throw error;}
}
function upscale(source){
 const minSide=Math.min(source.width,source.height),maxSide=Math.max(source.width,source.height);
 let scale=Math.max(1,1450/Math.max(1,minSide));scale=Math.min(scale,2.4,3200/Math.max(1,maxSide));
 if(maxSide*scale<1800)scale=Math.min(2.4,1800/maxSide);
 return makeCanvas(source,source.width*scale,source.height*scale);
}
function normalizeTokens(text){return String(text||'').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').match(/[A-Z0-9]{2,}/g)||[]}
function cfValid(cf){
 cf=String(cf||'').toUpperCase();if(!/^[A-Z]{6}[0-9LMNPQRSTUV]{2}[A-EHLMPRST][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]$/.test(cf))return false;
 // Decode only the date positions, including omocodia; preserve printed CF.
 // YY=00 may be a leap year in a possible century. Do not infer the century.
 const digits=s=>Number(s.replace(/[LMNPQRSTUV]/g,c=>String('LMNPQRSTUV'.indexOf(c))));
 const year=digits(cf.slice(6,8)),month='ABCDEHLMPRST'.indexOf(cf[8]),encoded=digits(cf.slice(9,11));
 const day=encoded>=41?encoded-40:encoded;
 const max=[31,year%4===0?29:28,31,30,31,30,31,31,30,31,30,31][month];
 if(day<1||day>max||encoded===40||encoded>71)return false;
 const odd={0:1,1:0,2:5,3:7,4:9,5:13,6:15,7:17,8:19,9:21,A:1,B:0,C:5,D:7,E:9,F:13,G:15,H:17,I:19,J:21,K:2,L:4,M:18,N:20,O:11,P:3,Q:6,R:8,S:12,T:14,U:16,V:10,W:22,X:25,Y:24,Z:23};
 const even={0:0,1:1,2:2,3:3,4:4,5:5,6:6,7:7,8:8,9:9,A:0,B:1,C:2,D:3,E:4,F:5,G:6,H:7,I:8,J:9,K:10,L:11,M:12,N:13,O:14,P:15,Q:16,R:17,S:18,T:19,U:20,V:21,W:22,X:23,Y:24,Z:25};
 let sum=0;for(let i=0;i<15;i++)sum+=(i%2===0?odd:even)[cf[i]];return String.fromCharCode(65+(sum%26))===cf[15];
}
// Validate the printed code, including official omocodia letters. Never
// calculate or replace a person's tax code from inferred personal details.
function fiscalCandidates(text){
 const raw=String(text||'').toUpperCase();
 const found=new Set();
 const pattern=/\b[A-Z]{6}[0-9LMNPQRSTUV]{2}[A-EHLMPRST][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]\b/g;
 for(const x of raw.match(pattern)||[])if(cfValid(x))found.add(x);
 // Accept split printed codes only on a labelled line or immediately
 // below a label without any other value. Never join arbitrary fragments.
 const lines=raw.split(/\r?\n/);
 for(let i=0;i<lines.length;i++){
  const m=/^\s*(?:CODICE\s+FISCALE(?:\s*\/\s*FISCAL\s+CODE)?|FISCAL\s+CODE(?:\s*\/\s*CODICE\s+FISCALE)?)\s*[:.\-]?\s*(.*)$/.exec(lines[i]);
  if(!m)continue;
  const printed=m[1].trim()||String(lines[i+1]||'').trim();
  if(!/^[A-Z0-9\s]+$/.test(printed))continue;
  const candidate=printed.replace(/\s+/g,'');
  if(cfValid(candidate))found.add(candidate);
 }
 return [...found];
}
// Two printed lines may belong to one explicitly labelled tax code.
// Keep this evidence separate from single-pass exact codes: promotion
// requires agreement between two different preprocessing passes.
function wrappedFiscalCandidates(text){
 const lines=String(text||'').toUpperCase().split(/\r?\n/),found=new Set();
 const fragment=line=>/^[A-Z0-9 ]+$/.test(line)?line.replace(/ /g,''):'';
 for(let i=0;i<lines.length;i++){
  const m=/^\s*(?:CODICE\s+FISCALE(?:\s*\/\s*FISCAL\s+CODE)?|FISCAL\s+CODE(?:\s*\/\s*CODICE\s+FISCALE)?)\s*[:.\-]?\s*(.*)$/.exec(lines[i]);
  if(!m)continue;
  const inline=m[1].trim(),first=fragment(inline||String(lines[i+1]||'').trim());
  const second=fragment(String(lines[i+(inline?1:2)]||'').trim());
  if(![6,8,9,11,12].includes(first.length)||second.length!==16-first.length)continue;
  const code=first+second;
  if(cfValid(code))found.add(code);
 }
 return [...found];
}
function td1Check(text,digit){
 if(!/^[A-Z0-9<]+$/.test(text)||!/^\d$/.test(digit))return false;
 return [...text].reduce((n,c,i)=>n+(c==='<'?0:/\d/.test(c)?Number(c):c.charCodeAt(0)-55)*[7,3,1][i%3],0)%10===Number(digit);
}
function td1Date(raw){
 if(!/^\d{6}$/.test(raw))return false;
 const year=Number(raw.slice(0,2)),month=Number(raw.slice(2,4)),day=Number(raw.slice(4,6));
 return month>=1&&month<=12&&day>=1&&day<=[31,year%4===0?29:28,31,30,31,30,31,31,30,31,30,31][month-1];
}
// Strict normal-length Italian TD1 only; long numbers or uncertain dates
// remain in raw OCR. Never infer a full birth year or authenticate a document.
function validatedTD1(text,all=false){
 const lines=String(text||'').toUpperCase().split(/\r?\n/).map(x=>x.replace(/\s/g,'')).filter(Boolean);
 const records=new Map();
 for(let i=0;i+2<lines.length;i++){
  const [a,b,c]=lines.slice(i,i+3);
  if(!/^(?:ID|I<|C<|CR)ITA[A-Z0-9]{9}\d[A-Z0-9<]{15}$/.test(a)||
     !/^\d{7}[MF<]\d{7}[A-Z<]{3}[A-Z0-9<]{11}\d$/.test(b)||
     !/^[A-Z<]{30}$/.test(c)||!c.includes('<<'))continue;
  const number=a.slice(5,14),birth=b.slice(0,6),expiry=b.slice(8,14);
  if(!td1Date(birth)||!td1Date(expiry)||!td1Check(number,a[14])||
     !td1Check(birth,b[6])||!td1Check(expiry,b[14])||
     !td1Check(a.slice(5)+b.slice(0,7)+b.slice(8,15)+b.slice(18,29),b[29]))continue;
  // The checked numeric fields do not cover the name row or sex marker.
  // Retain exact normalized lines for internal consensus, without exposing
  // them as additional structured fields or guessing any character.
  const value={number,birth,expiry,issuer:'ITA',documentCode:a.slice(0,2),lineKey:[a,b,c].join('\n')};
  records.set(JSON.stringify(value),value);
 }
 return all?[...records.values()]:records.size===1?[...records.values()][0]:null;
}
function signals(text){
 const up=String(text||'').toUpperCase().replace(/[\s.-]+/g,' ');
 const cfs=fiscalCandidates(text);
 const vins=up.match(/\b[A-HJ-NPR-Z0-9]{17}\b/g)||[];
 const plates=up.match(/\b[A-Z]{2}\s?[0-9]{3}\s?[A-Z]{2}\b/g)||[];
 const dates=up.match(/\b(?:0?[1-9]|[12][0-9]|3[01])[\/. -](?:0?[1-9]|1[0-2])[\/. -](?:19|20)[0-9]{2}\b/g)||[];
 const mrz=String(text||'').toUpperCase().split(/\r?\n/).map(x=>x.replace(/\s/g,'')).filter(x=>/^[A-Z0-9<]{28,44}$/.test(x));
 return {cfs:[...new Set(cfs)],vins:[...new Set(vins)],plates:[...new Set(plates)],dates:[...new Set(dates)],mrz:[...new Set(mrz)]};
}
// Strict residence-permit evidence, kept separate from geometry approval.
function permitMrzLine(value){
 const s=String(value||'').toUpperCase().replace(/\s/g,'');
 const m=/^CRITA([A-Z0-9]{9})(\d)[A-Z0-9<]{15}$/.exec(s);
 if(!m)return null;
 const sum=[...m[1]].reduce((n,c,i)=>n+(c>='0'&&c<='9'?Number(c):c.charCodeAt(0)-55)*[7,3,1][i%3],0);
 return sum%10===Number(m[2])?m[1]:null;
}
function permitEvidence(text,confidence=0){
 const up=String(text||'').toUpperCase(),flat=up.replace(/\s+/g,' ');
 const it=/\bPERMESSO\s+DI\s+SOGGIORNO\b/.test(flat),en=/\bRESIDENCE\s+PERMIT\b/.test(flat);
 const lines=up.split(/\r?\n/).map(x=>x.replace(/\s/g,'')).filter(Boolean);
 let mrz=false;
 for(let i=0;i+2<lines.length;i++){
  const [a,b,c]=lines.slice(i,i+3);
  if(/^CRITA[A-Z0-9]{10}[A-Z0-9<]{15}$/.test(a)&&/^[A-Z0-9<]{30}$/.test(b)&&
   (b.match(/[0-9]/g)||[]).length>=8&&/^[A-Z<]{30}$/.test(c)&&c.includes('<<'))mrz=true;
 }
 const front=(it&&en&&confidence>=.45)||((it||en)&&confidence>=.60);
 const back=mrz&&confidence>=.45;
 if(front===back)return null;
 return {type:'permit',side:front?'fronte':'retro',label:'Permesso di soggiorno · '+(front?'fronte':'retro')};
}
function permitZone(source,rect,scale,threshold=false){
 const [x0,y0,x1,y1]=rect,sx=Math.floor(x0*source.width),sy=Math.floor(y0*source.height),sw=Math.max(1,Math.floor(x1*source.width)-sx),sh=Math.max(1,Math.floor(y1*source.height)-sy);
 const w=Math.min(3000,Math.round(sw*scale)),h=Math.max(1,Math.round(sh*w/sw)),pad=20,c=document.createElement('canvas');c.width=w+2*pad;c.height=h+2*pad;
 const g=c.getContext('2d',{alpha:false,willReadFrequently:true});g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';g.filter='grayscale(1)';g.drawImage(source,sx,sy,sw,sh,pad,pad,w,h);g.filter='none';
 if(threshold){const image=g.getImageData(pad,pad,w,h),d=image.data,hist=new Uint32Array(256);for(let i=0;i<d.length;i+=4)hist[d[i]]++;const n=w*h;let total=0;for(let i=0;i<256;i++)total+=i*hist[i];let count=0,sum=0,best=-1,cut=128;for(let i=0;i<255;i++){count+=hist[i];sum+=i*hist[i];if(!count||count===n)continue;const delta=sum/count-(total-sum)/(n-count),score=count*(n-count)*delta*delta;if(score>best){best=score;cut=i;}}for(let i=0;i<d.length;i+=4)d[i]=d[i+1]=d[i+2]=d[i]>cut?255:0;g.putImageData(image,pad,pad);}
 return c;
}
async function readPermitZones(source,hint=null){
 if(source.width/source.height<1.40||source.width/source.height>1.85)return {hint,identifier:null};
 // A separate English worker for the Latin-alphabet identifier zones; close
 // the general worker first to avoid keeping two OCR engines in memory.
 let w=null;
 try{
  await releaseWorkerNow();const T=await boundedOcr(loadTesseract,12000);
  w=await startOcrWorker(()=>T.createWorker('eng',1,{legacyCore:true,legacyLang:true,workerPath:abs('./vendor/tesseract/worker.min.js'),corePath:abs('./vendor/tesseract-core/'),langPath:abs('./vendor/tessdata/'),gzip:true}));
  const read=async(rect,scale,psm,alphabet='',threshold=false)=>{
   const c=permitZone(source,rect,scale,threshold);
   try{return await boundedOcr(async()=>{await w.setParameters({tessedit_pageseg_mode:psm,tessedit_char_whitelist:alphabet,user_defined_dpi:'300'});const r=await w.recognize(c);return {text:String(r?.data?.text||'').toUpperCase().replace(/\s/g,''),confidence:Number(r?.data?.confidence)||0};},15000);}finally{c.width=c.height=1;}
  };
  const val=async(...args)=>(await read(...args)).text;
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<';
  if(!hint){
   const title=await read([.23,.015,.70,.12],3,'7');
   if(title.confidence>=60&&title.text.includes('PERMESSODISOGGIORNO'))hint={type:'permit',side:'fronte',label:'Permesso di soggiorno · fronte'};
  }
  if(!hint||hint.side==='retro'){
   const zone=[.045,.665,.97,.748],a=permitMrzLine(await val(zone,3,'7',alphabet)),b=permitMrzLine(await val(zone,3,'13',alphabet));
   if(a&&a===b){
    if(!hint){
     const second=await val([.045,.746,.97,.823],3,'7',alphabet),third=await val([.045,.819,.97,.90],3,'7',alphabet);
     if(second.length>=28&&second.length<=32&&(second.match(/[0-9]/g)||[]).length>=10&&(second.match(/</g)||[]).length>=4&&third.length>=28&&third.length<=32&&/^[A-Z<]+$/.test(third)&&(third.match(/</g)||[]).length>=6)hint={type:'permit',side:'retro',label:'Permesso di soggiorno · retro'};
    }
    if(hint?.side==='retro')return {hint,identifier:a};
   }
   return {hint,identifier:null};
  }
  if(hint.side==='fronte'){
   const serial='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',letters='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
   const a=await val([.70,.022,.988,.108],3,'7',serial),b=await val([.018,.14,.22,.21],3,'7',serial);
   if(!/^[A-Z0-9][0-9]{8}$/.test(a)||!/^[A-Z0-9][0-9]{8}$/.test(b)||a.slice(1)!==b.slice(1))return {hint,identifier:null};
   const vote=async(rects)=>{const counts=new Map();for(const [rect,scale,threshold] of rects){const x=await val(rect,scale,'10',letters,threshold);if(/^[A-Z]$/.test(x))counts.set(x,(counts.get(x)||0)+1);}const ranked=[...counts].sort((a,b)=>b[1]-a[1]);return ranked[0]?.[1]>=2&&ranked[0][1]>(ranked[1]?.[1]||0)?ranked[0][0]:null;};
   const la=await vote([[[.709,.030,.750,.110],5,true],[[.710,.030,.746,.110],6,true],[[.709,.030,.750,.110],5,false]]);
   const lb=await vote([[[.022,.151,.057,.207],5,false],[[.027,.153,.049,.204],5,true],[[.022,.151,.052,.207],6,true]]);
   if(!la||la!==lb||(/^[A-Z]/.test(a)&&a[0]!==la)||(/^[A-Z]/.test(b)&&b[0]!==la))return {hint,identifier:null};
   return {hint,identifier:la+a.slice(1)};
  }
  return {hint,identifier:null};
 }catch(error){if(String(error?.message||error)===OCR_TIMEOUT)throw error;console.warn('OCR permesso: lettura mirata non conclusiva');return {hint,identifier:null};}
 finally{await stopOcrWorker(w);}
}
async function readPermitIdentifier(source,hint){return (await readPermitZones(source,hint)).identifier;}
async function probePermit(entry,local,current){
 const source=entry.processed,found=(local.results||[]).map(r=>permitEvidence(r.text,r.confidence/100)).filter(Boolean);
 let hint=found.length&&new Set(found.map(x=>x.side)).size===1?found[0]:null;
 let alternate=null;
 try{
  if(found.length&&!hint)return null;
  if(!hint&&!entry.singleNearFrameProtected)return null;
  let result=await readPermitZones(source,hint);
  if(!result.hint&&entry.singleNearFrameProtected&&entry.orientationReview&&current()){
   alternate=document.createElement('canvas');alternate.width=source.width;alternate.height=source.height;
   const g=alternate.getContext('2d',{alpha:false});g.translate(alternate.width,alternate.height);g.rotate(Math.PI);g.drawImage(source,0,0);
   const rotated=await readPermitZones(alternate,null);
   if(rotated.hint&&current()){
    const u=upscale(alternate);let r;try{r=await recognizeOne(await worker(),u,'6');}finally{u.width=u.height=1;}
    if(current()&&host()?.confirmPermitOrientation?.(entry,source,alternate,180)){
     alternate=null;result=rotated;local.best={...r,name:'permit-180',score:localScore(r)};local.results.push(local.best);
    }
   }
  }
  if(!result.hint||!current())return null;
  if(entry.processed===source&&entry.singleNearFrameProtected&&entry.orientationReview)host()?.confirmPermitOrientation?.(entry,source,source,0);
  return result;
 }catch(error){if(String(error?.message||error)===OCR_TIMEOUT)await releaseWorkerNow();return null;}finally{if(alternate)alternate.width=alternate.height=1;}
}

// Semantic labels are informational; never change crop, page count or order.
function classifyDocument(text,confidence=0){
 const permit=permitEvidence(text,confidence);if(permit)return permit;
 const unknown={type:null,side:null,label:'Documento non identificato'};
 if(confidence<.60)return unknown;
 const up=String(text||'').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 const flat=up.replace(/\s+/g,' ');
 const cie=/\bCARTA\s+(?:DI\s+)?IDENTITA\b|\bIDENTITY\s+CARD\b/.test(flat);
 const licence=/\bPATENTE\s+DI\s+GUIDA\b|\bDRIVING\s+LICEN[CS]E\b/.test(flat);
 const health=/\bTESSERA\s+SANITARIA\b|\bTESSERA\s+(?:DEL\s+)?CODICE\s+FISCALE\b/.test(flat);
 const ehic=/\bTESSERA\s+EUROPEA\s+DI\s+ASSICURAZIONE\s+MALATTIA\b|\bEUROPEAN\s+HEALTH\s+INSURANCE\s+CARD\b/.test(flat);
 const mrz=up.split(/\r?\n/).map(x=>x.replace(/\s/g,'')).filter(x=>/^[A-Z0-9<]{30}$/.test(x)&&x.includes('<'));
 const italianId=mrz.some(x=>/^(?:ID|I<|C<)ITA/.test(x))&&mrz.length>=3;
 const categories=new Set(flat.match(/\b(?:AM|A1|A2|B1|BE|C1|CE|D1|DE|C1E|D1E)\b/g)||[]);
 const licenceTable=categories.size>=4&&/\b10\b/.test(flat)&&/\b11\b/.test(flat)&&/\b12\b/.test(flat);
 const personFields=/\bCOGNOME\b|\bSURNAME\b/.test(flat)&&/\bNOME\b|\bGIVEN\s+NAMES?\b/.test(flat);
 const cfField=/\bCODICE\s+FISCALE\b|\bFISCAL\s+CODE\b/.test(flat);
 // 1.9.68: additional document profiles require a title plus independent
 // structural field evidence, not merely a keyword in a declaration.
 const titles=up.split(/\r?\n/).slice(0,8).join(' ').replace(/\s+/g,' ');
 const passport=/\bPASSAPORTO\b|\bPASSPORT\b/.test(titles)&&/\b(?:PASSAPORTO|PASSPORT)\s*(?:N[O°.]|NUMBER|NUMERO)/.test(flat)&&personFields;
 const du=/\bDOCUMENTO\s+UNICO\s+DI\s+CIRCOLAZIONE\b/.test(titles)&&/\bTARGA\b|\bIMMATRICOLAZIONE\b/.test(flat)&&/\b(?:PROPRIETA|INTESTATARIO|VEICOLO)\b/.test(flat);
 const libretto=!du&&/\bCARTA\s+DI\s+CIRCOLAZIONE\b/.test(titles)&&/\bTARGA\b|\bIMMATRICOLAZIONE\b/.test(flat)&&/\b(?:TELAIO|VEICOLO|CILINDRATA)\b/.test(flat);
 const visura=/\bVISURA\s+(?:ORDINARIA|STORICA|CAMERALE)\b/.test(titles)&&/\bREGISTRO\s+(?:DELLE\s+)?IMPRESE\b/.test(flat)&&/\bREA\b|\bPARTITA\s+IVA\b/.test(flat);
 const coc=/\bCERTIFICATO\s+DI\s+CONFORMITA\b|\bCERTIFICATE\s+OF\s+CONFORMITY\b/.test(titles)&&/\b(?:OMOLOGAZIONE|TYPE\s+APPROVAL)\b/.test(flat)&&/\b(?:TELAIO|VIN|VEHICLE\s+IDENTIFICATION)\b/.test(flat);
 const hits=[cie||italianId,licence||licenceTable,health||ehic,passport,du,libretto,visura,coc].filter(Boolean).length;
 if(hits!==1)return unknown;
 const make=(type,side,label)=>({type,side,label:label+(side?' · '+side:' · lato da verificare')});
 if(passport)return make('passport','pagina dati','Passaporto');
 if(du)return {type:'du',side:null,label:'Documento unico di circolazione'};
 if(libretto)return {type:'registration',side:null,label:'Carta di circolazione'};
 if(visura)return {type:'company-register',side:null,label:'Visura camerale'};
 if(coc)return {type:'coc',side:null,label:'Certificato di conformità'};
 if(cie||italianId){
  // A TD1 Italian MRZ without a CIE title is a possible ID document,
  // not proof of the exact document type.
  if(italianId&&!cie)return make('id-td1','retro','Documento ID italiano (MRZ)');
  return make('cie',italianId?'retro':personFields?'fronte':null,'Carta d’identità');
 }
 if(licence||licenceTable)return make('licence',licenceTable?'retro':personFields||/\b4A\b|\b4B\b/.test(flat)?'fronte':null,'Patente');
 return make('cf',ehic?'retro':health&&cfField?'fronte':null,'Tessera sanitaria / CF');
}
function labeledFields(text){
 const lines=String(text||'').split(/\r?\n/).map(x=>x.replace(/\s+/g,' ').trim()).filter(Boolean);
 const specs=[
  ['Cognome',/^(?:COGNOME(?:\s*\/\s*SURNAME)?|SURNAME)\b[:\s.\-]*/i],
  ['Nome',/^(?:NOME(?:\s*\/\s*(?:NAME|GIVEN NAMES?))?|GIVEN NAMES?|NAME)\b[:\s.\-]*/i],
  ['Luogo e data di nascita',/^(?:LUOGO\s+E\s+DATA\s+DI\s+NASCITA|PLACE\s+AND\s+DATE\s+OF\s+BIRTH)\b[:\s.\-]*/i],
  ['Data di nascita',/^(?:DATA\s+DI\s+NASCITA|DATE\s+OF\s+BIRTH|BIRTH\s+DATE)\b[:\s.\-]*/i],
  ['Luogo di nascita',/^(?:LUOGO\s+DI\s+NASCITA|PLACE\s+OF\s+BIRTH)\b[:\s.\-]*/i],
  ['Sesso',/^(?:SESSO|SEX)\b[:\s.\-]*/i],
  ['Indirizzo',/^(?:INDIRIZZO(?:\s+DI\s+RESIDENZA)?|RESIDENZA|ADDRESS|RESIDENCE)\b[:\s.\-]*/i],
  ['Codice fiscale',/^(?:CODICE\s+FISCALE|FISCAL\s+CODE)\b[:\s.\-]*/i],
  ['Numero documento',/^(?:NUMERO\s+(?:DEL\s+)?DOCUMENTO|DOCUMENT\s+(?:NO|NUMBER)|NUMERO\s+PATENTE|DRIVING\s+LICEN[CS]E\s+(?:NO|NUMBER))\b[:\s.\-]*/i],
  ['Data rilascio',/^(?:DATA\s+(?:DI\s+)?RILASCIO|ISSUE\s+DATE|DATE\s+OF\s+ISSUE)\b[:\s.\-]*/i],
  ['Scadenza',/^(?:SCADENZA|DATA\s+DI\s+SCADENZA|EXPIRY|EXPIRATION|DATE\s+OF\s+EXPIRY)\b[:\s.\-]*/i]
 ];
 const looksLabel=line=>specs.some(([,re])=>re.test(line));
 const out=[];
 for(let i=0;i<lines.length;i++)for(const [name,re] of specs){
  if(!re.test(lines[i]))continue;
  let value=lines[i].replace(re,'').trim();
  if(value.length<1){
   for(let j=i+1;j<Math.min(lines.length,i+3);j++){
    if(looksLabel(lines[j]))break;
    if(lines[j].length>=1){value=lines[j];break}
   }
  }
  value=value.replace(/^[/:;,.\-\s]+/,'').trim();
  if(!value||value.length>100)continue;
  out.push({name,value,confidence:.68,source:'ocr-label'});
 }
 const seen=new Set();return out.filter(f=>{const k=f.name.toLowerCase()+'|'+f.value.toUpperCase();if(seen.has(k))return false;seen.add(k);return true});
}
// Only exact printed roles and company labels; no role is derived from
// page order or from the position of an isolated person's name.
function businessFields(text,includeAmbiguous=false){
 const out=[],lines=String(text||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const rules=[
  ['Venditore',/^(?:VENDITORE|CEDENTE)\s*[:\-]\s*(.+)$/i],
  ['Acquirente',/^(?:ACQUIRENTE|CESSIONARIO)\s*[:\-]\s*(.+)$/i],
  ['Denominazione / ragione sociale',/^(?:DENOMINAZIONE(?:\s+SOCIALE)?|RAGIONE\s+SOCIALE)\s*[:\-]\s*(.+)$/i],
  ['Denominazione commerciale',/^DENOMINAZIONE\s+COMMERCIALE\s*[:\-]\s*(.+)$/i]
 ];
 for(const [name,re] of rules){
  const anotherLabel=/(?:^|\s)(?:VENDITORE|CEDENTE|ACQUIRENTE|CESSIONARIO|DENOMINAZIONE(?:\s+(?:SOCIALE|COMMERCIALE))?|RAGIONE\s+SOCIALE|CODICE\s+FISCALE|PARTITA\s+IVA|SEDE\s+LEGALE)\s*[:\-]/i;
  const raw=lines.map(l=>re.exec(l)?.[1]?.trim()).filter(Boolean);
  if(raw.some(v=>anotherLabel.test(v)))continue;
  const values=[...new Set(raw.filter(v=>v.length<=120&&/[A-ZÀ-Ü]/i.test(v)))];
  if(values.length===1||includeAmbiguous)for(const value of values)out.push({name,value,confidence:.68,source:'ocr-label-explicit'});
 }
 return out;
}
// Reconcile explicit role labels across distinct local OCR passes. Never infer
// a role from document order or promote a spelling that the passes disagree on.
// An explicit role heading may be separated from its value by OCR line wrapping.
// Only the immediately adjacent line is evidence, and only cross-pass consensus
// can promote this candidate. Do not infer roles from positions or page order.
function wrappedBusinessFields(text){
 const lines=String(text||'').split(/\r?\n/),out=[];
 const rules=[
  ['Venditore',/^(?:VENDITORE|CEDENTE)\s*:\s*$/i],
  ['Acquirente',/^(?:ACQUIRENTE|CESSIONARIO)\s*:\s*$/i],
  ['Denominazione / ragione sociale',/^(?:DENOMINAZIONE(?:\s+SOCIALE)?|RAGIONE\s+SOCIALE)\s*:\s*$/i],
  ['Denominazione commerciale',/^DENOMINAZIONE\s+COMMERCIALE\s*:\s*$/i]
 ];
 const field=/^(?:VENDITORE|CEDENTE|ACQUIRENTE|CESSIONARIO|DENOMINAZIONE|RAGIONE\s+SOCIALE|CODICE\s+FISCALE|FISCAL\s+CODE|PARTITA\s+IVA|SEDE\s+LEGALE|COGNOME|NOME|INDIRIZZO|RESIDENZA|DATA|LUOGO|NUMERO\s+DOCUMENTO|TARGA|TELAIO|FIRMA|DOCUMENTO|PAGINA)\b/i;
 for(let i=0;i+1<lines.length;i++){
  if(/[\f\r]/.test(lines[i])||/[\f\r]/.test(lines[i+1]))continue;
  const heading=lines[i].trim(),value=lines[i+1].trim().replace(/\s+/g,' ');
  if(value.length<2||value.length>120||field.test(value)||!/^[\p{L}\p{N} .,&'’()\/-]+$/u.test(value)||(value.match(/\p{L}/gu)||[]).length<2)continue;
  for(const [name,re] of rules)if(re.test(heading))out.push({name,value,confidence:.68,source:'ocr-label-explicit'});
 }
 return out;
}
// Use bounded TSV word boxes only for explicit labels split by OCR whitespace.
// A different block, page, column, competing line or uncertain word vetoes a match.
function geometricBusinessFields(text,tsv,w,h){
 if(typeof tsv!=='string'||tsv.length>1048576||typeof text!=='string'||text.length>100000||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w>10000||h>10000)return [];
 const rows=tsv.split(/\r?\n/),header='level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext';
 if(rows.length>10000)return [];
 // Native GetTSVText output may begin with a page/word row, without a CLI header.
 const first=rows[0]?.replace(/^\uFEFF/,'');
 const from=first===header?1:0;
 if(from===0&&!/^(?:1\t[1-9]\d*\t0\t0\t0\t0\t|5\t[1-9]\d*\t)/.test(first||''))return [];
 if(from===0)rows[0]=first;
 const lines=new Map(),key=s=>s.trim().replace(/\s+/g,' ').toUpperCase();let words=0;
 for(const row of rows.slice(from)){
  if(!row)continue;
  const a=row.split('\t');if(a[0]!=='5')continue;
  if(a.length!==12||++words>4096||a.slice(1,10).some(v=>!/^\d+$/.test(v)))return [];
  const [page,block,par,line,word,x,y,bw,bh]=a.slice(1,10).map(Number),conf=Number(a[10]),value=a[11].trim();
  if(![page,block,par,line,word,x,y,bw,bh].every(Number.isSafeInteger)||Math.min(page,block,par,line,word,bw,bh)<1||x+bw>w||y+bh>h||!Number.isFinite(conf)||conf<0||conf>100||!value||value.length>120||/[\f\r\n]/.test(value))return [];
  const id=[page,block,par,line].join('/');let z=lines.get(id);
  if(!z){if(lines.size>=512)return [];z={page,block,x,y,r:x+bw,b:y+bh,conf,words:[],last:0};lines.set(id,z);}
  if(word<=z.last)return [];
  z.last=word;z.words.push(value);z.x=Math.min(z.x,x);z.y=Math.min(z.y,y);z.r=Math.max(z.r,x+bw);z.b=Math.max(z.b,y+bh);z.conf=Math.min(z.conf,conf);
 }
 const all=[...lines.values()].map(z=>({...z,text:z.words.join(' ')})),plain=text.split(/\r?\n/),out=[];
 for(let i=0;i+1<all.length;i++){
  const a=all[i],b=all[i+1];if(a.page!==b.page||a.block!==b.block||Math.min(a.conf,b.conf)<80)continue;
  const ah=a.b-a.y,bh=b.b-b.y,scale=Math.max(ah,bh),gap=b.y-a.b;
  if(Math.min(ah,bh)<.6*scale||gap<0||gap>1.5*scale||Math.abs(a.x-b.x)>.6*scale)continue;
  // Refuse parallel columns or another intervening line, even in a different block.
  if(all.some((z,j)=>j!==i&&j!==i+1&&z.page===a.page&&z.y<b.b&&z.b>a.y))continue;
  const proposed=wrappedBusinessFields(a.text+'\n'+b.text);if(proposed.length!==1)continue;
  // TSV must agree with the exact recognized text and an adjacent or blank-line split.
  // Never jump over a page break, another label or any nonempty text.
  let occurrences=0;
  for(let k=0;k<plain.length;k++){
   if(/[\f\r]/.test(plain[k])||key(plain[k])!==key(a.text))continue;
   let j=k+1;while(j<plain.length&&j-k<=4&&/^[ \t]*$/.test(plain[j]))j++;
   if(j-k<=4&&j<plain.length&&!/[\f\r]/.test(plain[j])&&key(plain[j])===key(b.text))occurrences++;
  }
  if(occurrences===1)out.push(proposed[0]);
 }
 return out;
}
function reconcileBusinessFields(fields,results,errors){
 const key=v=>String(v||'').trim().replace(/\s+/g,' ').toUpperCase();
 const byRole=new Map();
 for(const r of results||[]){
  for(const f of [...businessFields(r?.text,true),...(Array.isArray(r?.geometryRoles)?r.geometryRoles:[])]){
   if(!byRole.has(f.name))byRole.set(f.name,new Map());
   const values=byRole.get(f.name),k=key(f.value);
   if(!values.has(k))values.set(k,{field:f,votes:new Set()});
   if(r.name&&Number.isFinite(r.confidence)&&r.confidence>=80&&r.confidence<=100)values.get(k).votes.add(r.name);
  }
 }
 const conflicts=new Set([...byRole].filter(([,v])=>v.size>1).map(([name])=>name));
 for(const name of conflicts)errors.push(name+': letture OCR discordanti; controlla il documento originale.');
 const out=fields.filter(f=>f.source!=='ocr-label-explicit'||!conflicts.has(f.name));
 for(const [name,values] of byRole){
  if(values.size!==1||out.some(f=>f.name===name))continue;
  const {field,votes}=values.values().next().value;
  if(votes.size>=2)out.push({...field});
 }
 return out;
}
function validatedFields(text,hint){
 const out=businessFields(text),cf=fiscalCandidates(text),m=validatedTD1(text);
 if(cf.length===1)out.push({name:'Codice fiscale (controllo formale)',value:cf[0],confidence:.90,source:'cf-checksum'});
 if(m&&['id-td1','cie','permit'].includes(hint?.type)){
  out.push({name:'Numero documento (MRZ verificata)',value:m.number,confidence:.90,source:'mrz-check-digits'});
  out.push({name:'Nascita (MRZ AAMMGG)',value:m.birth,confidence:.90,source:'mrz-check-digits'});
  out.push({name:'Scadenza (MRZ AAMMGG)',value:m.expiry,confidence:.90,source:'mrz-check-digits'});
 }
 return out;
}
function mergeDisplayFields(primary=[],fallback=[]){
 const map=new Map();
 for(const f of [...primary,...fallback]){
  if(!f?.name||!f?.value)continue;
  const key=String(f.name).toLowerCase()+'|'+String(f.value).toUpperCase();
  const old=map.get(key);if(!old||(Number(f.confidence)||0)>(Number(old.confidence)||0))map.set(key,f);
 }
 return [...map.values()].sort((a,b)=>(b.confidence||0)-(a.confidence||0));
}
function localScore(r){
 const conf=clamp((Number(r.confidence)||0)/100,0,1),tokens=normalizeTokens(r.text),sig=signals(r.text);
 const validated=sig.cfs.length+sig.vins.length+sig.plates.length+sig.dates.length+sig.mrz.length;
 const chars=String(r.text||'').length,alnum=(String(r.text||'').match(/[A-Za-z0-9]/g)||[]).length/Math.max(1,chars);
 return conf*.68+Math.min(1,tokens.length/35)*.12+Math.min(1,validated/3)*.15+alnum*.05;
}
// Find a single explicit coded identifier on a two-word TSV line. Keep only
// bounded normalized coordinates; no OCR text/TSV archive, no inferred position.
function codedIdentifierZones(tsv,w,h){
 if(typeof tsv!=='string'||tsv.length>1048576||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w>10000||h>10000)return [];
 const rows=tsv.split(/\r?\n/),header='level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext';
 if(rows.length>10000)return [];
 // CLI output includes a heading; GetTSVText may start with a page row.
 const first=rows[0]?.replace(/^\uFEFF/,'');
 const from=first===header?1:0;
 if(from===0&&!/^(?:1\t[1-9]\d*\t0\t0\t0\t0\t|5\t[1-9]\d*\t)/.test(first||''))return [];
 if(from===0)rows[0]=first;
 const groups=new Map(),words=[];
 for(const row of rows.slice(from)){
  if(!row)continue;const a=row.split('\t');if(a[0]!=='5')continue;
  if(a.length!==12||words.length>=4096||a.slice(1,10).some(v=>!/^\d+$/.test(v)))return [];
  const [page,block,par,line,word,x,y,bw,bh]=a.slice(1,10).map(Number),conf=Number(a[10]),text=a[11].trim();
  if(![page,block,par,line,word,x,y,bw,bh].every(Number.isSafeInteger)||Math.min(page,block,par,line,word,bw,bh)<1||x+bw>w||y+bh>h||!Number.isFinite(conf)||conf<0||conf>100||!text||text.length>120)return [];
  const id=[page,block,par,line].join('/'),z={page,word,x,y,r:x+bw,b:y+bh,conf,text};
  if(!groups.has(id))groups.set(id,[]);groups.get(id).push(z);words.push(z);
 }
 const out=[];
 // Fiscal-code anchor: exact printed label plus a single adjacent 16-character
 // token, never a free search for an arbitrary number. Include a separate
 // label row immediately above a value, provided the geometry is unambiguous.
 if(new Set(words.map(z=>z.page)).size===1){
  const validToken=z=>/^[A-Z0-9]{16}$/i.test(z.text)&&z.b-z.y>=6&&(z.r-z.x)/(z.b-z.y)>=3.5&&(z.r-z.x)/(z.b-z.y)<=20;
  const labels=[['CODICE','FISCALE'],['FISCAL','CODE'],['NUMERO','IDENTIFICAZIONE','PERSONALE']];
  const emit=(b,layout=null)=>{
   const pad=Math.max(2,Math.round((b.b-b.y)*.18)),x0=b.x-pad,y0=b.y-pad,x1=b.r+pad,y1=b.b+pad;
   if(x0<0||y0<0||x1>w||y1>h||words.some(z=>z!==b&&z.page===b.page&&z.x<x1&&z.r>x0&&z.y<y1&&z.b>y0))return;
   out.push({kind:'fiscal',rect:[x0/w,y0/h,x1/w,y1/h],...(layout==='ehic-6'?{layout,token:b.text.toUpperCase()}: {})});
  };
  // EHIC rear: fields 6 and 7 share a row. Recognize the complete,
  // numbered pair of labels, and isolate only the left-hand value below 6.
  // Never search the adjacent institution identifier or the next row.
  // Accept exact Italian printed variants, including the elided article.
  // Normalise typographic apostrophes, not uncertain letters or numbers.
  const norm=z=>z.text.toUpperCase().replace(/[\u2018\u2019]/g,"'").replace(/[:.)]$/,'');
  const label6=[['6','NUMERO','IDENTIFICAZIONE','PERSONALE'],['6','NUMERO','DI','IDENTIFICAZIONE','PERSONALE']];
  const label7=[];
  for(const middle of [['NUMERO','IDENTIFICAZIONE'],['NUMERO','DI','IDENTIFICAZIONE']])
   for(const end of [['ISTITUZIONE'],["DELL'ISTITUZIONE"],["DELL'",'ISTITUZIONE']])label7.push(['7',...middle,...end]);
  const tokensMatch=(a,label)=>a.length===label.length&&a.every((z,i)=>z.conf>=80&&norm(z)===label[i]&&(i===0||z.x>=a[i-1].r-1));
  const matches=(a,labels)=>labels.some(label=>tokensMatch(a,label));
  const labelBounds=a=>({l:Math.min(...a.map(z=>z.x)),r:Math.max(...a.map(z=>z.r)),t:Math.min(...a.map(z=>z.y)),b:Math.max(...a.map(z=>z.b))});
  const numbered=[];
  for(const g of groups.values())for(const n of [4,5]){
   if(matches(g.slice(0,n),label6)&&matches(g.slice(n),label7))numbered.push([g.slice(0,n),g.slice(n)]);
  }
  const left=[...groups.values()].filter(g=>matches(g,label6)),right=[...groups.values()].filter(g=>matches(g,label7));
  if(left.length===1&&right.length===1)numbered.push([left[0],right[0]]);
  if(numbered.length===1){
   const [a,z]=numbered[0],l=labelBounds(a),r=labelBounds(z),height=Math.max(l.b-l.t,r.b-r.t);
   if(height>=6&&height<=h*.08&&l.r<r.l&&r.l-l.r<=w*.4&&Math.abs((l.t+l.b)-(r.t+r.b))<=height&&
      a.concat(z).every(v=>Math.abs((v.y+v.b)-(l.t+l.b))<=height*1.5)){
    const eligible=words.filter(v=>validToken(v)&&v.y>=l.b&&v.y-l.b<=height*2&&
     Math.abs(v.x-l.l)<=height*2&&v.r<r.l-Math.max(2,height*.25)&&v.r-v.x<=r.l-l.l);
    if(eligible.length===1)emit(eligible[0],'ehic-6');
   }
  }
  for(const g of groups.values())for(const label of labels){
   const n=label.length;
   if(g.length!==n&&g.length!==n+1)continue;
   const a=g.slice(0,n);
   if(a.some((z,i)=>z.word!==i+1||z.conf<80||z.text.toUpperCase().replace(/[:.]$/,'')!==label[i]))continue;
   const l=Math.min(...a.map(z=>z.x)),r=Math.max(...a.map(z=>z.r)),t=Math.min(...a.map(z=>z.y)),b=Math.max(...a.map(z=>z.b)),height=b-t;
   if(height<6||a.some(z=>Math.abs((z.y+z.b)-(t+b))>height))continue;
   if(g.length===n+1){
    const v=g[n];if(v.word===n+1&&validToken(v)&&v.x>=r&&v.x-r<=4*height&&Math.abs((v.y+v.b)-(t+b))<=Math.max(height,v.b-v.y))emit(v);
   }else{
    const nearby=words.filter(z=>validToken(z)&&z.y>=b&&z.y-b<=1.8*height&&Math.abs(z.x-l)<=Math.max(3,2*height));
    if(nearby.length===1)emit(nearby[0]);
   }
  }
 }
 for(const g of groups.values()){
  if(g.length!==2)continue;
  const [a,b]=g;
  const kind=/^(?:\(A\)|A[.:])$/i.test(a.text)?'plate':/^5[.):]$/.test(a.text)?'licence':null;
  if(!kind||a.conf<80||a.word!==1||b.word!==2||!/^[A-Z0-9]{6,16}$/i.test(b.text)||b.x<a.r||b.x-a.r>4*(a.b-a.y))continue;
  const height=b.b-b.y;
  if(Math.abs((a.y+a.b)-(b.y+b.b))>height||height<6||b.r-b.x<height||b.r-b.x>20*height)continue;
  const pad=Math.max(2,Math.round(height*.18)),x0=b.x-pad,y0=b.y-pad,x1=b.r+pad,y1=b.b+pad;
  if(x0<0||y0<0||x1>w||y1>h||words.some(z=>z!==b&&z.page===b.page&&z.x<x1&&z.r>x0&&z.y<y1&&z.b>y0))continue;
  out.push({kind,rect:[x0/w,y0/h,x1/w,y1/h]});
 }
 // Multiple labels on one page make the location ambiguous.
 return out.filter(z=>out.filter(x=>x.kind===z.kind).length===1);
}
function codedZoneTarget(results,hint,fields){
 const kind=hint?.type==='licence'&&hint.side==='fronte'?'licence':['registration','du'].includes(hint?.type)?'plate':(['cie','cf','id-td1'].includes(hint?.type)&&['fronte','retro'].includes(hint.side))?'fiscal':null;
 if(!kind)return null;
 const name=kind==='plate'?'Targa (A)':kind==='fiscal'?'Codice fiscale':'Numero patente (5)';
 if((fields||[]).some(f=>kind==='fiscal'?['cf-checksum','cf-consensus'].includes(f.source):f.name===name))return null;
 const observed=kind==='fiscal'?[...new Set((results||[]).flatMap(r=>[...fiscalCandidates(r?.text),...wrappedFiscalCandidates(r?.text)]))]:[];
 if(observed.length>1)return null;
 const anchors=[];
 for(const r of results||[]){
  if(typeof r?.name!=='string'||!r.name.trim()||!Number.isFinite(r.confidence)||r.confidence<80||r.confidence>100)continue;
  const matches=(Array.isArray(r.codedZones)?r.codedZones:[]).filter(z=>z?.kind===kind&&Array.isArray(z.rect)&&z.rect.length===4&&z.rect.every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&z.rect[2]>z.rect[0]&&z.rect[3]>z.rect[1]);
  if(matches.length===1)anchors.push({name:r.name.trim(),rect:matches[0].rect,layout:matches[0].layout,token:matches[0].token});
 }
 if(new Set(anchors.map(a=>a.name)).size<2)return null;
 const a=anchors[0].rect;
 const iou=(a,b)=>{const area=r=>(r[2]-r[0])*(r[3]-r[1]),i=Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0]))*Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1]));return i/(area(a)+area(b)-i);};
 // A contrast pass may omit the ascender/descender padding of the
 // same field. Permit a nested box only for the explicit EHIC 6/7 layout
 // with identical checksum-valid tokens, not arbitrary nearby rectangles.
 const nestedFiscal=(a,b)=>{
  if(kind!=='fiscal'||observed.length!==1||a.layout!=='ehic-6'||b.layout!=='ehic-6'||a.token!==observed[0]||b.token!==observed[0]||!cfValid(a.token))return false;
  const u=a.rect,v=b.rect,uw=u[2]-u[0],vw=v[2]-v[0],uh=u[3]-u[1],vh=v[3]-v[1];
  const ix=Math.max(0,Math.min(u[2],v[2])-Math.max(u[0],v[0])),iy=Math.max(0,Math.min(u[3],v[3])-Math.max(u[1],v[1]));
  return ix>=.98*Math.min(uw,vw)&&iy>=.98*Math.min(uh,vh)&&Math.min(uw,vw)>=.94*Math.max(uw,vw)&&
   Math.min(uh,vh)>=.60*Math.max(uh,vh)&&Math.abs((u[0]+u[2])-(v[0]+v[2]))<=.04*Math.max(uw,vw)&&
   Math.abs((u[1]+u[3])-(v[1]+v[3]))<=.30*Math.max(uh,vh);
 };
 if(anchors.some((x,i)=>anchors.slice(i+1).some(y=>iou(x.rect,y.rect)<.70&&!nestedFiscal(x,y))))return null;
 return {kind,name,...(kind==='fiscal'?{observed,...(anchors.every(a=>a.layout==='ehic-6')?{layout:'ehic-6'}:{})}:{}),rect:[Math.min(...anchors.map(b=>b.rect[0])),Math.min(...anchors.map(b=>b.rect[1])),Math.max(...anchors.map(b=>b.rect[2])),Math.max(...anchors.map(b=>b.rect[3]))]};
}
// The two independent zone reads are strictly review-only, including when
// the full-page identifier was contradictory. Never modify structured fields.
// OCR-only local background normalization for isolated EHIC fiscal rows.
// No changes to the processed preview, source or exported PDF.
function fiscalChannelRGBA(data,w,h,channel){
 if(!data||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<12||h<6||w*h>600000||data.length!==w*h*4||![1,2].includes(channel))return false;
 const n=w*h,ink=new Uint8Array(n),a=new Uint8Array(n),b=new Uint8Array(n),queue=new Int32Array(Math.max(w,h));
 for(let i=0;i<n;i++){if(data[i*4+3]!==255)return false;ink[i]=data[i*4+channel];}
 const rx=Math.max(2,Math.min(48,Math.round(h*.32))),ry=Math.max(1,Math.min(32,Math.round(h*.18)));
 function axis(src,dst,horizontal,r,max){
  const count=horizontal?h:w,len=horizontal?w:h,stride=horizontal?1:w;
  for(let k=0;k<count;k++){
   const start=horizontal?k*w:k;let head=0,tail=0,added=-1;
   for(let j=0;j<len;j++){
    const right=Math.min(len-1,j+r),left=Math.max(0,j-r);
    while(added<right){added++;const value=src[start+added*stride];while(tail>head&&(max?src[start+queue[tail-1]*stride]<=value:src[start+queue[tail-1]*stride]>=value))tail--;queue[tail++]=added;}
    while(tail>head&&queue[head]<left)head++;
    dst[start+j*stride]=src[start+queue[head]*stride];
   }
  }
 }
 axis(ink,a,true,rx,true);axis(a,b,false,ry,true);axis(b,a,true,rx,false);axis(a,b,false,ry,false);
 for(let i=0;i<n;i++){const value=Math.min(255,Math.floor(ink[i]*230/Math.max(70,b[i])));data[i*4]=data[i*4+1]=data[i*4+2]=value;}
 return true;
}
// Narrow Code 39 reader for horizontal fiscal barcodes on EHIC/CIE backs.
// Review only: exact start/stop, 16 symbols, quiet zones, valid CF checksum,
// at least three spatially separated rows and no competing valid reading.
function fiscalBarcodeRGBA(d,w,h,evidence=null){
 if(!d||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<400||h<200||w*h>4000000||d.length!==w*h*4)return null;
 const alphabet='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ',patterns=[0x034,0x121,0x061,0x160,0x031,0x130,0x070,0x025,0x124,0x064,0x109,0x049,0x148,0x019,0x118,0x058,0x00d,0x10c,0x04c,0x01c,0x103,0x043,0x142,0x013,0x112,0x052,0x007,0x106,0x046,0x016,0x181,0x0c1,0x1c0,0x091,0x190,0x0d0];
 const table=new Map(patterns.map((v,i)=>[v,alphabet[i]]));table.set(0x094,'*');
 const line=new Uint8Array(w),hist=new Uint32Array(256),hits=new Map();
 function symbol(r,i){
  const a=r.slice(i,i+9);if(a.length!==9)return null;
  const order=Array.from({length:9},(_,j)=>j).sort((j,k)=>a[j]-a[k]);
  if(a[order[6]]<a[order[5]]*1.25||a[order[8]]>a[order[6]]*2.7||a[order[5]]>a[order[0]]*3)return null;
  return table.get(order.slice(6).reduce((n,j)=>n|(1<<(8-j)),0))||null;
 }
 for(let y=Math.ceil(h*.29);y<Math.floor(h*.55);y+=Math.max(1,Math.floor(h/300))){
  hist.fill(0);let sum=0;
  for(let x=0;x<w;x++){const i=(y*w+x)*4,v=Math.round(.299*d[i]+.587*d[i+1]+.114*d[i+2]);if(d[i+3]!==255)return null;line[x]=v;hist[v]++;sum+=v;}
  let n=0,s=0,best=-1,threshold=0;
  for(let t=0;t<255;t++){n+=hist[t];s+=t*hist[t];if(!n||n===w)continue;const score=(s/n-(sum-s)/(w-n))**2*n*(w-n);if(score>best){best=score;threshold=t;}}
  if(threshold<35||threshold>215)continue;
  for(const delta of [0,-5,5]){
   const lengths=[],dark=[];let state=line[0]<=threshold+delta,start=0;
   for(let x=1;x<=w;x++){const v=x<w&&line[x]<=threshold+delta;if(x===w||v!==state){lengths.push(x-start);dark.push(state);start=x;state=v;}}
   if(lengths.length>650)continue;
   for(let i=1;i+179<lengths.length;i++){
    if(!dark[i]||symbol(lengths,i)!=='*')continue;
    const unit=lengths.slice(i,i+9).sort((a,b)=>a-b)[3];
    if(unit<1||lengths[i-1]<unit*5||lengths[i+179]<unit*5)continue;
    let value='';for(let j=1;j<=16;j++){const c=symbol(lengths,i+j*10);if(!c||c==='*'||lengths[i+j*10-1]>unit*4){value='';break;}value+=c;}
    if(value.length!==16||symbol(lengths,i+170)!=='*'||lengths[i+169]>unit*4||!cfValid(value))continue;
    if(!hits.has(value))hits.set(value,new Set());hits.get(value).add(y);
   }
  }
 }
 if(hits.size!==1){
  if(evidence instanceof Set&&hits.size>1)for(const value of hits.keys())evidence.add(value);
  return null;
 }
 const [value,rows]=hits.entries().next().value;
 if(rows.size<3||Math.max(...rows)-Math.min(...rows)<h*.025)return null;
 if(evidence instanceof Set)evidence.add(value);
 return {value,rows:rows.size};
}
// An explicit CIE rear profile is eligible. A generic Italian TD1 rear
// needs two independent, agreeing checksum-valid C< records; a barcode
// alone is never evidence of a document type or authority to pair it.
function fiscalBarcodeProfile(hint,results){
 if(hint?.side!=='retro')return false;
 if(hint.type==='cf'||hint.type==='cie')return true;
 if(hint.type!=='id-td1')return false;
 const seen=new Set(),votes=new Set();
 for(const r of results||[]){
  const records=validatedTD1(r?.text,true);
  if(records.length>1)return false;
  if(!records.length)continue;
  const m=records[0];
  if(m.documentCode!=='C<'||m.issuer!=='ITA'||!/^[A-Z]{2}\d{5}[A-Z]{2}$/.test(m.number))return false;
  seen.add(JSON.stringify(m));
  if(typeof r?.name==='string'&&r.name.trim()&&Number.isFinite(r.confidence)&&r.confidence>=80&&r.confidence<=100)votes.add(r.name.trim());
 }
 return seen.size===1&&votes.size>=2;
}
// Read independently of OCR proposals; retain competing valid codes.
function readFiscalBarcodeEvidence(source,hint,results,current){
 if(!current()||!source||!fiscalBarcodeProfile(hint,results))return null;
 let c=null;
 try{
  const scale=Math.min(1,1800/Math.max(source.width,source.height));
  c=makeCanvas(source,source.width*scale,source.height*scale);
  if(!c||c===source)return null;
  const g=c.getContext('2d',{willReadFrequently:true}),values=new Set();
  const decoded=fiscalBarcodeRGBA(g.getImageData(0,0,c.width,c.height).data,c.width,c.height,values);
  return current()?{decoded,values:[...values]}:null;
 }catch{return null;}finally{if(c&&c!==source)c.width=c.height=1;}
}
function fiscalBarcodeReview(source,hint,results,fields,current){
 if((fields||[]).some(f=>['cf-checksum','cf-consensus'].includes(f.source)))return null;
 const observed=new Set((results||[]).flatMap(r=>[...fiscalCandidates(r?.text),...wrappedFiscalCandidates(r?.text)]));
 if(observed.size>1)return null;
 const scan=readFiscalBarcodeEvidence(source,hint,results,current),r=scan?.decoded;
 if(!r||[...observed].some(v=>v!==r.value))return null;
 return {name:'Codice fiscale',value:r.value,reviewOnly:true,method:'code39',rows:r.rows};
}
// A formally valid disagreement blocks pairing and fiscal proposals.
// Never promote a barcode to a structured field or an identity proof.
function reconcileFiscalReadings(result,results,targeted,barcode){
 const fiscalField=f=>['cf-checksum','cf-consensus'].includes(f?.source)||/^codice fiscale(?:\s|\(|$)/i.test(String(f?.name||''));
 const fiscalProposal=result.codedReview?.name==='Codice fiscale'&&result.codedReview.reviewOnly===true;
 const fields=result.structuredFields||[];
 const observed=new Set((results||[]).flatMap(r=>[...fiscalCandidates(r?.text),...wrappedFiscalCandidates(r?.text)]));
 for(const value of targeted||[])if(cfValid(value))observed.add(value);
 for(const f of fields)if(fiscalField(f)&&cfValid(f.value))observed.add(f.value);
 if(fiscalProposal&&cfValid(result.codedReview.value))observed.add(result.codedReview.value);
 const decoded=barcode?.decoded;
 for(const value of barcode?.values||[])if(cfValid(value))observed.add(value);
 if(decoded&&cfValid(decoded.value))observed.add(decoded.value);
 if(observed.size>1){
  result.structuredFields=fields.filter(f=>!fiscalField(f));
  if(fiscalProposal)result.codedReview=null;
  result.pairingEvidence=null;result.photoPairEvidence=null;
  result.errors??=[];
  const message='Codici fiscali discordanti tra le letture: nessun abbinamento automatico. Controlla il documento originale.';
  if(!result.errors.includes(message))result.errors.push(message);
  result.fiscalCrossCheck='conflict';
  return;
 }
 if(!decoded||!cfValid(decoded.value)||!Number.isInteger(decoded.rows)||decoded.rows<3)return;
 if(fiscalProposal){
  result.codedReview={...result.codedReview,method:'ocr+code39',rows:decoded.rows};
 }else if(!result.codedReview&&!fields.some(f=>['cf-checksum','cf-consensus'].includes(f.source))){
  result.codedReview={name:'Codice fiscale',value:decoded.value,reviewOnly:true,method:'code39',rows:decoded.rows};
 }
 if((results||[]).some(r=>[...fiscalCandidates(r?.text),...wrappedFiscalCandidates(r?.text)].includes(decoded.value))||
    [...(targeted||[])].includes(decoded.value)||fiscalProposal)
  result.fiscalCrossCheck='agreement';
}
async function reviewCodedIdentifier(source,target,current,read=null,fiscalEvidence=null){
 if(!target||!current()||!source?.width||!source?.height)return null;
 const [x0,y0,x1,y1]=target.rect,sx=Math.floor(x0*source.width),sy=Math.floor(y0*source.height),sw=Math.ceil(x1*source.width)-sx,sh=Math.ceil(y1*source.height)-sy;
 if(sw<12||sh<6||sx<0||sy<0||sx+sw>source.width||sy+sh>source.height||sw/sh>22)return null;
 const values=[],confidences=[],fiscal=target.kind==='fiscal';
 if(fiscal&&!Array.isArray(target.observed))return null;
 const observed=new Set(fiscal?target.observed:[]);
 if(observed.size>1||Array.from(observed).some(v=>!cfValid(v)))return null;
 const fiscalRead=(r)=>{
  const value=String(r?.text||'').trim().toUpperCase();
  if(!cfValid(value))return null;
  observed.add(value);
  if(fiscalEvidence instanceof Set)fiscalEvidence.add(value);
  return Number.isFinite(r?.confidence)&&r.confidence>=75&&r.confidence<=100?{value,confidence:r.confidence}:null;
 };
 const proposal=(values,confidences)=>current()&&values.length===2&&values[0]===values[1]?{name:target.name,value:values[0],reviewOnly:true,lowConfidence:Math.min(...confidences)<80,confidence:Math.min(...confidences)}:null;
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
 try{
  const engine=read?null:await worker();
  // Moderate contrast and a different raster scale for licence identifiers;
  // retain the already validated plate rereading path.
  const variants=target.kind==='fiscal'?[['grayscale(1)','7',3],['grayscale(1) contrast(1.25)','7',2]]:target.kind==='licence'?[['none','7',4],['grayscale(1) contrast(1.12)','7',3]]:[['none','7',4],['grayscale(1) contrast(1.7)','7',4]];
  for(const [filter,psm,maxScale] of variants){
   const scale=Math.min(maxScale,1400/sw,180/sh),w=Math.max(1,Math.round(sw*scale)),h=Math.max(1,Math.round(sh*scale));
   if(!current())return null;
   const c=document.createElement('canvas');c.width=w+40;c.height=h+40;
   try{
    const g=c.getContext('2d',{alpha:false,willReadFrequently:true});g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';g.filter=filter;g.drawImage(source,sx,sy,sw,sh,20,20,w,h);g.filter='none';
    const r=read?await read(c,psm,alphabet):await recognizeOne(engine,c,psm,false,alphabet);
    if(!current())return null;
    if(fiscal){
     const result=fiscalRead(r);
     if(observed.size>1)return null;
     if(result){values.push(result.value);confidences.push(result.confidence);}
     continue;
    }
    if(!Number.isFinite(r?.confidence)||r.confidence<50||r.confidence>100)return null;
    const value=String(r.text||'').trim().toUpperCase();
    if(target.kind==='plate'?!/^[A-Z]{2}[0-9]{3}[A-Z]{2}$/.test(value):!(/^[A-Z0-9]{7,16}$/.test(value)&&/[0-9]/.test(value)))return null;
    values.push(value);confidences.push(r.confidence);
   }finally{c.width=c.height=1;}
  }
  const standard=proposal(values,confidences);
  if(standard||!fiscal||target.layout!=='ehic-6'||!current()||observed.size>1||sw*sh>600000)return standard;
  // Only after both usual reads, and never after a valid disagreement.
  // Two independently normalized channels must agree at the same floor.
  const recovered=[],scores=[],scale=Math.min(3,1400/sw,180/sh),w=Math.max(1,Math.round(sw*scale)),h=Math.max(1,Math.round(sh*scale));
  for(const channel of [2,1]){
   if(!current())return null;
   let raw=null,c=null;
   try{
    raw=document.createElement('canvas');raw.width=sw;raw.height=sh;
    const g=raw.getContext('2d',{alpha:false,willReadFrequently:true});g.drawImage(source,sx,sy,sw,sh,0,0,sw,sh);
    const img=g.getImageData(0,0,sw,sh);if(!fiscalChannelRGBA(img.data,sw,sh,channel))return null;g.putImageData(img,0,0);
    c=document.createElement('canvas');c.width=w+40;c.height=h+40;
    const a=c.getContext('2d',{alpha:false});a.fillStyle='#fff';a.fillRect(0,0,c.width,c.height);a.imageSmoothingEnabled=true;a.imageSmoothingQuality='high';a.drawImage(raw,0,0,sw,sh,20,20,w,h);
    const r=read?await read(c,'7',alphabet):await recognizeOne(engine,c,'7',false,alphabet);
    if(!current())return null;
    const value=fiscalRead(r);
    if(observed.size>1||!value)return null;
    recovered.push(value.value);scores.push(value.confidence);
   }finally{if(raw)raw.width=raw.height=1;if(c)c.width=c.height=1;}
  }
  return proposal(recovered,scores);
 }catch(error){if(!read&&String(error?.message||error)==='Tempo massimo OCR locale superato')await releaseWorkerNow();return null;}
}
async function recognizeOne(w,canvas,psm,withGeometry=false,alphabet=''){
 return boundedOcr(async()=>{
  await w.setParameters({tessedit_pageseg_mode:psm,preserve_interword_spaces:'1',user_defined_dpi:'300',tessedit_char_whitelist:alphabet});
  const r=await (withGeometry?w.recognize(canvas,{}, {text:true,tsv:true}):w.recognize(canvas));
  const text=String(r?.data?.text||'').trim(),confidence=Number(r?.data?.confidence)||0;
  const geometryRoles=withGeometry?geometricBusinessFields(text,r?.data?.tsv,canvas.width,canvas.height):[];
  const codedZones=withGeometry?codedIdentifierZones(r?.data?.tsv,canvas.width,canvas.height):[];
  return {text,confidence,...(geometryRoles.length?{geometryRoles}:{}),...(codedZones.length?{codedZones}:{})};
 },20000);
}
// OCR-only rescue for uneven exposure; no change to the original or PDF.
 // Estimate the light background locally using sampled tile quantiles.
 // Burned-out highlights cannot be reconstructed, so never invent ink.
 // OCR-only contrast recovery for locally bright, non-clipped detail.
 // Fully saturated highlights contain no recoverable ink. Never alter them.
 function highlightContrastRGBA(d,w,h){
  if(!d||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<128||h<128||w*h>6000000||d.length!==w*h*4)return null;
  const nx=12,ny=8,tiles=new Uint8Array(nx*ny),lum=i=>.299*d[i]+.587*d[i+1]+.114*d[i+2];
  const neutral=i=>d[i+3]===255&&Math.max(d[i],d[i+1],d[i+2])-Math.min(d[i],d[i+1],d[i+2])<=20;
  let normal=0,bright=0;
  for(let ty=0;ty<ny;ty++)for(let tx=0;tx<nx;tx++){
   const x0=Math.floor(tx*w/nx),x1=Math.floor((tx+1)*w/nx),y0=Math.floor(ty*h/ny),y1=Math.floor((ty+1)*h/ny);
   let count=0,white=0,mid=0,faint=0;
   for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
    const i=(y*w+x)*4,v=lum(i);count++;
    if(!neutral(i))continue;
    if(v>=244)white++;
    if(v>=170&&v<=235)mid++;
    if(v>=200&&v<=248.001&&Math.max(d[i],d[i+1],d[i+2])<250)faint++;
   }
   if(mid/count>=.60)normal++;
   if(white/count>=.70&&faint>=Math.max(3,Math.ceil(count*.008))){tiles[ty*nx+tx]=1;bright++;}
  }
  // Reject uniformly white paper, entirely clipped patches and colour-only areas.
  if(normal<12||!bright||bright>48)return null;
  // The local neighbourhood is read from immutable luminance rows.
  const rows=Array.from({length:5},()=>new Float32Array(w));
  const read=y=>{if(y>=h)return;for(let x=0;x<w;x++)rows[y%5][x]=lum((y*w+x)*4);};
  read(0);read(1);read(2);let changed=0;
  for(let y=0;y<h;y++){
   if(y>0)read(y+2);
   const ty=Math.min(ny-1,Math.floor(((y+1)*ny-1)/h));
   for(let x=0;x<w;x++){
    const tx=Math.min(nx-1,Math.floor(((x+1)*nx-1)/w));
    if(!tiles[ty*nx+tx])continue;
    const i=(y*w+x)*4,v=rows[y%5][x],peak=Math.max(d[i],d[i+1],d[i+2]);
    if(!neutral(i)||v<200||v>248.001||peak>=250)continue;
    // Near-white marks need extra ridge evidence, not merely a bright tile.
    // Preserve clipped pixels, isolated speckles and coloured/transparent marks.
    if(peak>=244){
     if(x<1||x>=w-1||y<1||y>=h-1||peak-Math.min(d[i],d[i+1],d[i+2])>=12)continue;
     const p=rows[(y-1)%5],c=rows[y%5],n=rows[(y+1)%5];
     const near=(a,b)=>Math.abs(a-v)<=2&&Math.abs(b-v)<=2;
     const flanks=(a,b)=>Math.min(a,b)>=v+5&&Math.abs(a-b)<=4;
     const cardinal=flanks(c[x-1],c[x+1])&&near(p[x],n[x])||flanks(p[x],n[x])&&near(c[x-1],c[x+1]);
     const diagonal=(flanks(p[x+1],n[x-1])&&near(p[x-1],n[x+1])||flanks(p[x-1],n[x+1])&&near(p[x+1],n[x-1]))&&Math.min(p[x],n[x],c[x-1],c[x+1])>=v+5;
     if(!cardinal&&!diagonal)continue;
     let safe=true;
     for(let yy=-1;yy<=1&&safe;yy++)for(let xx=-1;xx<=1;xx++)if(!neutral(i+(yy*w+xx)*4)){safe=false;break;}
     if(!safe)continue;
    }
    let local=v;
    for(let yy=Math.max(0,y-2);yy<=Math.min(h-1,y+2);yy++)
     for(let xx=Math.max(0,x-2);xx<=Math.min(w-1,x+2);xx++)local=Math.max(local,rows[yy%5][xx]);
    if(local<244||local-v<5)continue;
    const sub=Math.min(20,Math.round((local-v)*.55),Math.min(d[i],d[i+1],d[i+2]));
    if(sub>0){d[i]-=sub;d[i+1]-=sub;d[i+2]-=sub;changed++;}
   }
  }
  return changed?{tiles:bright,changed}:null;
 }
 // Bounded OCR-only enhancement of coherent, existing faint stroke centres.
 // A dark ridge needs brighter flanks on both sides and support in its
 // longitudinal neighbours; isolated dots and strong edges are unchanged.
 function coherentStrokeRGBA(d,w,h){
  if(!d||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<128||h<128||w*h>6000000||d.length!==w*h*4)return null;
  const lum=i=>.299*d[i]+.587*d[i+1]+.114*d[i+2];
  const neutral=i=>d[i+3]===255&&Math.max(d[i],d[i+1],d[i+2])-Math.min(d[i],d[i+1],d[i+2])<=20;
  const rows=Array.from({length:3},()=>new Float32Array(w));
  const read=y=>{for(let x=0;x<w;x++)rows[y%3][x]=lum((y*w+x)*4);};
  read(0);read(1);read(2);
  let changed=0;
  for(let y=1;y<h-1;y++){
   if(y>1)read(y+1);
   const p=rows[(y-1)%3],c=rows[y%3],n=rows[(y+1)%3];
   for(let x=1;x<w-1;x++){
    const i=(y*w+x)*4,v=c[x];
    if(!neutral(i)||v<105||v>235)continue;
    const valid=(a,b)=>{const lo=Math.min(a,b)-v,hi=Math.max(a,b)-v;return lo>=8&&hi<=45&&hi-lo<=12;};
    const near=(a,b)=>Math.abs(a-v)<=7&&Math.abs(b-v)<=7;
    const vertical=valid(c[x-1],c[x+1])&&near(p[x],n[x])&&Math.min(p[x-1],p[x+1],n[x-1],n[x+1])>=v+6&&[i-4,i+4,i-w*4,i+w*4].every(neutral);
    const horizontal=valid(p[x],n[x])&&near(c[x-1],c[x+1])&&Math.min(p[x-1],p[x+1],n[x-1],n[x+1])>=v+6&&[i-4,i+4,i-w*4,i+w*4].every(neutral);
    let diagonalContrast=0;
    // Diagonal ridges: two matching longitudinal neighbours, bright
    // perpendicular flanks and cardinal neighbours. No interpolation.
    if(!vertical&&!horizontal&&Math.max(d[i],d[i+1],d[i+2])-Math.min(d[i],d[i+1],d[i+2])<12&&Math.min(p[x],n[x],c[x-1],c[x+1])>=v+6){
     const down=valid(p[x+1],n[x-1])&&near(p[x-1],n[x+1]);
     const up=valid(p[x-1],n[x+1])&&near(p[x+1],n[x-1]);
     if(down||up){
      let safe=true;
      for(let yy=-1;yy<=1&&safe;yy++)for(let xx=-1;xx<=1;xx++)if(!neutral(i+(yy*w+xx)*4)){safe=false;break;}
      if(safe)diagonalContrast=Math.max(down?Math.min(p[x+1],n[x-1])-v:0,up?Math.min(p[x-1],n[x+1])-v:0);
     }
    }
    if(!vertical&&!horizontal&&!diagonalContrast)continue;
    const contrast=Math.max(vertical?Math.min(c[x-1],c[x+1])-v:0,horizontal?Math.min(p[x],n[x])-v:0,diagonalContrast);
    const sub=Math.min(10,Math.round(contrast*.30),Math.min(d[i],d[i+1],d[i+2]));
    if(sub>0){d[i]-=sub;d[i+1]-=sub;d[i+2]-=sub;changed++;}
   }
  }
  return changed?{changed}:null;
 }
 function illuminationRescue(source){
  const max=2400,scale=Math.min(1,max/Math.max(source.width,source.height));
  const c=makeCanvas(source,source.width*scale,source.height*scale);
  const g=c.getContext('2d',{willReadFrequently:true}),w=c.width,h=c.height;
  try{
   const image=g.getImageData(0,0,w,h),d=image.data,nx=12,ny=8,levels=new Float32Array(nx*ny);
   if(highlightContrastRGBA(d,w,h)){g.putImageData(image,0,0);return c;}
   if(coherentStrokeRGBA(d,w,h)){g.putImageData(image,0,0);return c;}
   const grey=(i)=>.299*d[i]+.587*d[i+1]+.114*d[i+2];
   for(let ty=0;ty<ny;ty++)for(let tx=0;tx<nx;tx++){
    const bins=new Uint32Array(32);let n=0;
    for(let y=Math.floor(ty*h/ny);y<Math.floor((ty+1)*h/ny);y+=5)
     for(let x=Math.floor(tx*w/nx);x<Math.floor((tx+1)*w/nx);x+=5){
      bins[Math.min(31,Math.floor(grey((y*w+x)*4)/8))]++;n++;
     }
    let count=0,b=0;for(;b<31;b++){count+=bins[b];if(count>=n*.83)break;}
    levels[ty*nx+tx]=Math.max(92,b*8+4);
   }
   for(let y=0;y<h;y++){
    const fy=clamp((y+.5)*ny/h-.5,0,ny-1),y0=Math.floor(fy),y1=Math.min(ny-1,y0+1),dy=fy-y0;
    for(let x=0;x<w;x++){
     const fx=clamp((x+.5)*nx/w-.5,0,nx-1),x0=Math.floor(fx),x1=Math.min(nx-1,x0+1),dx=fx-x0;
     const a=levels[y0*nx+x0]*(1-dx)+levels[y0*nx+x1]*dx;
     const b=levels[y1*nx+x0]*(1-dx)+levels[y1*nx+x1]*dx;
     const gain=clamp(225/(a*(1-dy)+b*dy),.92,1.65),i=(y*w+x)*4;
     const v=clamp(Math.round(grey(i)*gain),0,255);d[i]=d[i+1]=d[i+2]=v;
    }
   }
   g.putImageData(image,0,0);return c;
  }catch(error){c.width=c.height=1;throw error;}
 }
 /* OCR-only alternate for coherent dark bands and directional shadows.
   Independent brightness evidence in >=3 of 4 sections. No inpainting,
   no change to document canvas, crop, or exported PDF. */
function directionalLightRGBA(d,w,h){
 if(!d||!Number.isInteger(w)||!Number.isInteger(h)||w<128||h<128||w*h>6000000||d.length!==w*h*4)return null;
 const clamp=(v,l,u)=>Math.max(l,Math.min(u,v));
 const percentile=(a,p)=>{const s=a.slice().sort((x,y)=>x-y);return s[Math.floor((s.length-1)*p)];};
 function axis(vertical){
  const n=vertical?h:w,across=vertical?w:h,bands=Math.ceil(n/16),levels=Array.from({length:bands},()=>[]);
  const hist=new Uint32Array(32);
  for(let b=0;b<bands;b++)for(let q=0;q<4;q++){
   hist.fill(0);let samples=0;
   for(let v=Math.floor(b*n/bands);v<Math.floor((b+1)*n/bands);v+=3)
    for(let u=Math.floor(q*across/4);u<Math.floor((q+1)*across/4);u+=4){
     const i=(vertical?v*w+u:u*w+v)*4,l=.299*d[i]+.587*d[i+1]+.114*d[i+2];
     hist[Math.min(31,l>>3)]++;samples++;
    }
   let total=0,k=0;for(;k<31;k++){total+=hist[k];if(total>=samples*.8)break;}
   levels[b].push(k*8+4);
  }
  // Reference is the upper-middle background, not the brightest glare.
  const refs=[0,1,2,3].map(q=>percentile(levels.map(v=>v[q]),.6));
  if(refs.some(v=>v<112))return null;
  let changed=0,score=0;
  const gains=levels.map(row=>{
   const ratios=row.map((v,q)=>refs[q]/Math.max(72,v)).sort((a,b)=>a-b);
   if(ratios[1]<1.13)return 1;
   const gain=clamp(ratios[1],1,1.65);changed++;score+=gain-1;return gain;
  });
  if(changed<2||changed>bands*.6)return null;
  return {vertical,gains,score:score/bands};
 }
 const axes=[axis(true),axis(false)].filter(Boolean).sort((a,b)=>b.score-a.score);
 if(!axes.length)return null;
 const a=axes[0],n=a.vertical?h:w,weights=new Float32Array(n);
 for(let t=0;t<n;t++){
  const f=clamp((t+.5)*a.gains.length/n-.5,0,a.gains.length-1),k=Math.floor(f),p=f-k;
  weights[t]=a.gains[k]*(1-p)+a.gains[Math.min(a.gains.length-1,k+1)]*p;
 }
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4,gain=weights[a.vertical?y:x],v=Math.min(255,Math.round((.299*d[i]+.587*d[i+1]+.114*d[i+2])*gain));
  d[i]=d[i+1]=d[i+2]=v;
 }
 return {axis:a.vertical?'rows':'columns',score:a.score};
}
// OCR-only attenuation of narrow coherent scanner bands. A scanline is
// eligible only when its residual agrees across almost the entire page,
// the flanking background agrees, and the affected band is very narrow.
// Do not interpolate characters or change the source/exported photograph.
function scannerStripeRGBA(d,w,h,maxAdd=32){
 if(!d||!Number.isInteger(w)||!Number.isInteger(h)||w<128||h<128||w*h>6000000||d.length!==w*h*4||!Number.isInteger(maxAdd)||maxAdd<1||maxAdd>32)return null;
 const median=xs=>{xs.sort((a,b)=>a-b);return xs[Math.floor(xs.length/2)];};
 const lum=i=>.299*d[i]+.587*d[i+1]+.114*d[i+2];
 const neutral=i=>d[i+3]===255&&Math.max(d[i],d[i+1],d[i+2])-Math.min(d[i],d[i+1],d[i+2])<=24;
 function axis(rows){
  const n=rows?h:w,m=rows?w:h,idx=(v,u)=>(rows?v*w+u:u*w+v)*4;
  const residual=new Float32Array(n);
  for(let v=6;v<n-6;v++){
   const sections=[];
   for(let q=0;q<8;q++){
    const deltas=[];let count=0;
    const start=Math.floor(q*m/8),end=Math.floor((q+1)*m/8);
    for(let u=start;u<end;u+=3){
     count++;const i=idx(v,u),a=idx(v-5,u),b=idx(v+5,u);
     if(!neutral(i)||!neutral(a)||!neutral(b))continue;
     const l=lum(i),left=lum(a),right=lum(b);
     if(left<160||right<160||Math.abs(left-right)>12||l<105||l>245)continue;
     deltas.push((left+right)/2-l);
    }
    if(deltas.length>=Math.max(3,Math.ceil(count*.70)))sections.push(median(deltas));
   }
   if(sections.length<7)continue;
   const votes=sections.filter(x=>x>=16&&x<=65);
   if(votes.length<7)continue;
   const mid=median(votes);
   if(votes.some(x=>Math.abs(x-mid)>10))continue;
   residual[v]=mid;
  }
  const bands=[];
  for(let i=6;i<n-6;i++){
   if(!residual[i])continue;
   const first=i;while(i+1<n-6&&residual[i+1])i++;
   if(i-first+1>4)return null;
   // A narrow line must have quiet flanks on either side.
   if((first>6&&residual[first-2])||(i+2<n-6&&residual[i+2]))return null;
   bands.push([first,i]);
  }
  if(!bands.length||bands.length>3)return null;
  return {rows,bands,residual,idx,across:m};
 }
 const a=axis(true),b=axis(false);
 // Conflicting axes may be a printed grid: abstain.
 if(!!a===!!b)return null;
 const z=a||b;let changed=0;
 // Assess each scanline against its own untouched luminance. A faint
 // local stroke inside a scanner band is not part of the uniform defect.
 // Only one line of scratch memory; no second image allocation.
 const line=new Float32Array(z.across);
 for(const [first,last] of z.bands)for(let v=first;v<=last;v++){
  for(let u=0;u<z.across;u++)line[u]=lum(z.idx(v,u));
  for(let u=0;u<z.across;u++){
  const i=z.idx(v,u),left=z.idx(v-5,u),right=z.idx(v+5,u);
  if(!neutral(i)||!neutral(left)||!neutral(right))continue;
  const l=lum(i),x=lum(left),y=lum(right),delta=(x+y)/2-l;
  if(l<105||l>245||Math.min(x,y)<160||Math.abs(x-y)>12||Math.abs(delta-z.residual[v])>=7.5)continue;
  // Broad faint ink can have a flat interior; compare its residual to
  // the band-wide consensus as well as local neighbours. Do not lift
  // even moderately coloured ink on the correction copy.
  if(Math.max(d[i],d[i+1],d[i+2])-Math.min(d[i],d[i+1],d[i+2])>=12)continue;
  let localMax=line[u];
  for(let k=Math.max(0,u-2);k<=Math.min(z.across-1,u+2);k++)localMax=Math.max(localMax,line[k]);
  if(localMax-line[u]>=8)continue;
  const add=Math.min(maxAdd,Math.round(delta*.8),255-Math.max(d[i],d[i+1],d[i+2]));
  if(add>0){d[i]+=add;d[i+1]+=add;d[i+2]+=add;changed++;}
 }
 }
 return changed?{axis:z.rows?'rows':'columns',bands:z.bands.length,changed}:null;
}
function directionalRescue(source){
 const scale=Math.min(1,2400/Math.max(source.width,source.height));
 const c=makeCanvas(source,source.width*scale,source.height*scale);
 let keep=false;
 try{
  const g=c.getContext('2d',{willReadFrequently:true}),img=g.getImageData(0,0,c.width,c.height);
  if(!directionalLightRGBA(img.data,c.width,c.height)&&!scannerStripeRGBA(img.data,c.width,c.height))return null;
  g.putImageData(img,0,0);keep=true;return c;
 }finally{if(!keep&&c!==source)c.width=c.height=1;}
}
async function localMultiPass(source,current=()=>true,full=false){
 const results=[];let natural=null;
 const best=()=>results.sort((a,b)=>b.score-a.score)[0];
 const needsRescue=()=>{const r=best();return !r||r.score<.79||r.confidence<80;};
 try{
  if(!current())return {best:{text:'',confidence:0,score:0,name:'none'},results};
  const w=await worker(),T=await loadTesseract(),P=T.PSM||{};
  // No large raster while the worker is starting, or if the job was cancelled.
  if(!current())return {best:{text:'',confidence:0,score:0,name:'none'},results};
  natural=upscale(source);
  async function pass(name,make,psm){
   if(!current())return;
   let c=null;
   try{c=make();if(!c)return;if(!c.width||!c.height)throw Error('Anteprima OCR non valida');
    const r=await recognizeOne(w,c,psm,true);
    if(current())results.push({...r,name,score:localScore(r)});
   }catch(e){if(String(e?.message||e)==='Tempo massimo OCR locale superato')throw e;console.warn('OCR pass failed',name,e);}
   finally{if(c&&c!==natural&&c!==source)c.width=c.height=1;}
   await sleep(0);
  }
  await pass('natural',()=>natural,P.SINGLE_BLOCK??'6');
  await pass('contrast',()=>makeCanvas(natural,natural.width,natural.height,'grayscale(1) contrast(1.34) brightness(1.05)'),P.SPARSE_TEXT??'11');
  // Skip the third pass only on two highly confident, identical complete texts.
  // Manual Rileggi al massimo still evaluates all ordinary variants.
  const normalized=r=>String(r?.text||'').trim().replace(/\s+/g,' ');
  const agree=results.length===2&&results.every(r=>Number.isFinite(r.confidence)&&r.confidence>=94&&r.confidence<=100&&r.score>=.86)&&normalized(results[0]).length>=160&&normalized(results[0])===normalized(results[1]);
  if(full||!agree)await pass('bw',()=>{
   let c=null;try{c=window.DocFixScanner?.process?.(natural,{crop:false,rotation:0,filter:'bw',strength:78},3000)||null}catch{}
   // A borrowed input is not an independent preprocessing pass.
   return c&&c!==natural&&c!==source?c:makeCanvas(natural,natural.width,natural.height,'grayscale(1) contrast(1.8)');
  },P.SINGLE_BLOCK??'6');
  if(current()&&needsRescue()){
   await pass('illumination-rescue',()=>illuminationRescue(natural),P.SPARSE_TEXT??'11');
   if(current()&&needsRescue())await pass('rescue',()=>makeCanvas(natural,natural.width,natural.height,'grayscale(1) contrast(1.95) brightness(1.08)'),P.SPARSE_TEXT??'11');
   if(current()&&needsRescue())await pass('directional-rescue',()=>directionalRescue(natural),P.SPARSE_TEXT??'11');
  }
  if(!results.length&&current())void releaseWorkerNow();
  return {best:best()||{text:'',confidence:0,score:0,name:'none'},results};
 }catch(e){await releaseWorkerNow();throw e;}
 finally{if(natural&&natural!==source)natural.width=natural.height=1;}
}
 function providerLabel(p){return p==='google'?'Google Vision':p==='google-rescue'?'Google Vision · rescue':p==='azure'?'Azure Read':p==='azure-id'?'Azure ID Document':p==='tesseract'?'Tesseract IT+EN':p==='pdf-text'?'Testo PDF originale':String(p||'OCR')}
async function getCloudStatus(){
 if(!window.DocFixOCRCloud)return {google:{configured:false},azure:{configured:false},secureStorage:false};
 const r=await window.DocFixOCRCloud.status();cloudStatus=r;return r;
}
function host(){return window.DocFixOcrHost||null}
function repaint(){try{host()?.repaint?.()}catch{}}

// Secondary read of the bottom of a verified, oriented Italian ID card.
// The crop is temporary. Two agreeing checksum-valid zone reads are required;
// never replace the displayed text, rotate a page or infer its exact type.
// Find three equally spaced text bands near the bottom of an already
// verified landscape card. A barcode or a missing band is not an MRZ.
function mrzRowRects(d,w,h){
 if(!d||!Number.isInteger(w)||!Number.isInteger(h)||w<240||h<150||w*h>1200000||d.length!==w*h*4)return null;
 const x0=Math.floor(w*.05),x1=Math.ceil(w*.95),radius=Math.max(3,Math.round(w*.012)),scores=new Float32Array(h),prefix=new Float32Array(w+1);
 for(let y=Math.floor(h*.55);y<h;y++){
  prefix[0]=0;
  for(let x=0;x<w;x++){const i=(y*w+x)*4;prefix[x+1]=prefix[x]+.299*d[i]+.587*d[i+1]+.114*d[i+2];}
  let count=0;
  for(let x=x0;x<x1;x++){const l=Math.max(0,x-radius),r=Math.min(w,x+radius+1),v=prefix[x+1]-prefix[x];if((prefix[r]-prefix[l])/(r-l)-v>18)count++;}
  scores[y]=count/(x1-x0);
 }
 const bands=[];
 let start=-1;
 for(let y=Math.ceil(h*.58);y<=h;y++){
  let sum=0;for(let j=-2;j<=2;j++)sum+=scores[Math.max(0,Math.min(h-1,y+j))];
  const active=y<h&&sum/5>.16;
  if(active&&start<0)start=y;
  if(!active&&start>=0){const end=y-1,n=end-start+1;if(n>=h*.012&&n<=h*.085)bands.push({start,end,n,center:(start+end)/2});start=-1;}
 }
 const triples=[];
 for(let i=0;i+2<bands.length;i++){
  const a=bands.slice(i,i+3),d1=a[1].center-a[0].center,d2=a[2].center-a[1].center;
  if(d1<h*.035||d2<h*.035||d1>h*.13||d2>h*.13||Math.max(d1,d2)/Math.min(d1,d2)>1.25||Math.max(...a.map(b=>b.n))/Math.min(...a.map(b=>b.n))>1.55||a[2].end<h*.80)continue;
  const pad=Math.max(2,Math.floor(Math.min(d1,d2)*.12));
  if(a[0].start-pad<0||a[2].end+pad>=h||a.some((b,i)=>i>0&&b.start-pad<=a[i-1].end+pad))continue;
  triples.push(a.map(b=>[.015,(b.start-pad)/h,.985,(b.end+pad+1)/h]));
 }
 return triples.length===1?triples[0]:null;
}
function detectMrzRows(c){
 let scratch=null;
 try{
  const scale=Math.min(1,1000/Math.max(c.width,c.height));
  scratch=makeCanvas(c,c.width*scale,c.height*scale);
  if(!scratch||scratch===c)return null;
  const g=scratch.getContext('2d',{willReadFrequently:true});
  return mrzRowRects(g.getImageData(0,0,scratch.width,scratch.height).data,scratch.width,scratch.height);
 }catch{return null;}finally{if(scratch&&scratch!==c)scratch.width=scratch.height=1;}
}
async function readMrzRows(source,rects,current,read,{rawLineRetry=false,evidence=null}={}){
 if(!Array.isArray(rects)||rects.length!==3||typeof read!=='function')return null;
 const records=[];
 for(const threshold of [false,true]){
  const lines=[];
  for(const rect of rects){
   if(!current())return null;
   let zone=null;
   try{
    zone=permitZone(source,rect,2,threshold);
    const normalize=r=>String(r?.text||'').trim().toUpperCase().replace(/ /g,'');
    let r=await read(zone,threshold,'7'),line=normalize(r);
    if(!current())return null;
    // Raw-line mode bypasses Tesseract line segmentation heuristics.
    // Retry only malformed length/shape, not an already complete reading.
    // Never use it to resolve disagreement, repair symbols or bypass confidence.
    if(rawLineRetry===true&&!/^[A-Z0-9<]{30}$/.test(line)){
     r=await read(zone,threshold,'13');line=normalize(r);
    }
    if(!current()||!Number.isFinite(r?.confidence)||r.confidence<75||r.confidence>100||!/^[A-Z0-9<]{30}$/.test(line))return null;
    lines.push(line);
   }finally{if(zone&&zone!==source)zone.width=zone.height=1;}
  }
  const record=validatedTD1(lines.join('\n'));
  if(!record)return null;
  if(evidence instanceof Map)evidence.set(JSON.stringify(record),record);
  records.push({record,lines:lines.join('\n')});
 }
 // Full row text must agree as well as the checksum-validated fields.
 return current()&&records.length===2&&records[0].lines===records[1].lines?records[0].record:null;
}
async function recoverTd1Zone(entry,local,hint,current,read=null,zoneEvidence=null){
 const c=entry?.processed;
 if(!current()||!c?.width||!c?.height||entry.cropVerified!==true||entry.geometryReview||entry.orientationReview||
    entry.manualPending||entry.pageProtected||c.width/c.height<1.35||c.width/c.height>1.92||
    !['cie','id-td1','permit'].includes(hint?.type)||hint.side!=='retro'||validatedTD1(local?.best?.text,true).length)return null;
 // Count all checksum-valid records, even when one OCR pass contains
 // multiple documents. A conflict is a veto, not an absent result.
 const observed=new Map(),votes=new Map();
 for(const p of local.results||[]){
  const records=validatedTD1(p?.text,true);
  for(const record of records)observed.set(JSON.stringify(record),record);
  if(records.length!==1||typeof p?.name!=='string'||!p.name.trim()||!Number.isFinite(p.confidence)||p.confidence<80||p.confidence>100)continue;
  const key=JSON.stringify(records[0]);if(!votes.has(key))votes.set(key,new Set());votes.get(key).add(p.name.trim());
 }
 if(observed.size>1)return null;
 if(observed.size===1){
  const [key,record]=observed.entries().next().value;
  if((votes.get(key)?.size||0)>=2)return current()?record:null;
 }
 let w=null;
 const results=[];
 let zoneIncomplete=false;
 for(const threshold of [false,true]){
  if(!current())return null;
  let zone=null;
  try{
   zone=permitZone(c,[.015,.48,.985,.995],2,threshold);
   if(!read&&!w)w=await worker();
   const r=read?await read(zone,threshold):await recognizeOne(w,zone,'6',false,'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<');
   if(!current())return null;
   const candidates=validatedTD1(r?.text,true);
   for(const candidate of candidates){
    const key=JSON.stringify(candidate);observed.set(key,candidate);
    if(zoneEvidence instanceof Map)zoneEvidence.set(key,candidate);
   }
   if(candidates.length>1)return null;
   if(observed.size>1)return null;
   if(!Number.isFinite(r?.confidence)||r.confidence<75||r.confidence>100||candidates.length!==1){zoneIncomplete=true;continue;}
   const mrz=candidates[0];
   results.push(mrz);
  }catch(error){if(String(error?.message||error)==='Tempo massimo OCR locale superato')await releaseWorkerNow();return null;}
  finally{if(zone&&zone!==c)zone.width=zone.height=1;}
 }
 if(zoneIncomplete){
  // The actual worker may try a bounded per-row rescue. The injected read
  // callback used by unit tests remains a full-zone callback.
  if(read||!current())return null;
  try{
   const rects=detectMrzRows(c);
   if(!rects)return null;
   if(!w)w=await worker();
   const record=await readMrzRows(c,rects,current,(zone,threshold,psm)=>recognizeOne(w,zone,psm,false,'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<'),{rawLineRetry:true,evidence:zoneEvidence});
   if(!record||[...observed.keys()].some(k=>k!==JSON.stringify(record)))return null;
   return current()?record:null;
  }catch(error){if(String(error?.message||error)==='Tempo massimo OCR locale superato')await releaseWorkerNow();return null;}
 }
 if(results.length!==2||JSON.stringify(results[0])!==JSON.stringify(results[1]))return null;
 // An independently valid full-page pass must not disagree.
 for(const p of local.results||[]){
  if(validatedTD1(p?.text,true).some(m=>JSON.stringify(m)!==JSON.stringify(results[0])))return null;
 }
 return current()?results[0]:null;
}
function consensusFiscalFields(results,hint){
 if(!['cie','cf'].includes(hint?.type))return [];
 const all=new Set(),votes=new Map();
 for(const r of results||[]){
  const cfs=[...new Set([...fiscalCandidates(r?.text),...wrappedFiscalCandidates(r?.text)])];
  for(const cf of cfs)all.add(cf);
  if(cfs.length!==1||!r.name||!Number.isFinite(r.confidence)||r.confidence<80||r.confidence>100)continue;
  const cf=cfs[0];if(!votes.has(cf))votes.set(cf,new Set());votes.get(cf).add(r.name);
 }
 if(all.size!==1)return [];
 const cf=[...all][0];
 return (votes.get(cf)?.size||0)>=2?[{name:'Codice fiscale (controllo formale)',value:cf,confidence:.90,source:'cf-consensus'}]:[];
}
// Harmonised printed field codes, display-only. Require exact agreement
// across two distinct preprocessing passes; a contradictory valid candidate
// (even at low confidence) vetoes that field. Never infer from page order.
function codedFieldConsensus(results,hint,errors=[]){
 const license=hint?.type==='licence'&&hint.side==='fronte',vehicle=['du','registration'].includes(hint?.type);
 if(!license&&!vehicle)return [];
 const date=v=>{
  const m=/^(\d{2})[./-](\d{2})[./-]((?:19|20)\d{2})$/.exec(v);
  if(!m)return null;
  const d=new Date(Date.UTC(+m[3],+m[2]-1,+m[1]));
  return d.getUTCFullYear()===+m[3]&&d.getUTCMonth()===+m[2]-1&&d.getUTCDate()===+m[1]?m[1]+'/'+m[2]+'/'+m[3]:null;
 };
 const name=v=>/^[\p{L}][\p{L} '\u2019-]{1,70}$/u.test(v)?v.toUpperCase():null;
 const id=v=>/^[A-Z0-9]{7,16}$/.test(v)&&/[0-9]/.test(v)?v:null;
 const vin=v=>/^[A-HJ-NPR-Z0-9]{17}$/.test(v)&&/[0-9]/.test(v)?v:null;
 const plate=v=>/^[A-Z]{2}[0-9]{3}[A-Z]{2}$/.test(v.replace(/ /g,''))?v.replace(/ /g,''):null;
 const rules=license?[
  ['Cognome (1)',/^1[.):]\s*(.+)$/i,name],['Nome (2)',/^2[.):]\s*(.+)$/i,name],
  ['Rilascio patente (4a)',/^4\s*A[.):]?\s+(.+)$/i,date],['Scadenza patente (4b)',/^4\s*B[.):]?\s+(.+)$/i,date],
  ['Numero patente (5)',/^5[.):]\s*(.+)$/i,id]
 ]:[
  ['Targa (A)',/^(?:\(A\)|A[.:])\s*(.+)$/i,plate],
  ['Prima immatricolazione (B)',/^(?:\(B\)|B[.:])\s*(.+)$/i,date],
  ['Telaio (E)',/^(?:\(E\)|E[.:])\s*(.+)$/i,vin]
 ];
 const out=[];
 for(const [label,re,validate] of rules){
  const values=new Set(),votes=new Map();
  for(const r of results||[]){
   const local=new Set();
   for(const line of String(r?.text||'').split(/\r?\n/)){
    const match=re.exec(line.trim());if(!match)continue;
    const value=validate(match[1].trim().replace(/ +/g,' ').toUpperCase());
    if(value){local.add(value);values.add(value);}
   }
   if(local.size!==1||typeof r.name!=='string'||!r.name||!Number.isFinite(r.confidence)||r.confidence<80||r.confidence>100)continue;
   const value=[...local][0];if(!votes.has(value))votes.set(value,new Set());votes.get(value).add(r.name);
  }
  if(values.size>1){errors.push(label+': letture discordanti; verificare il documento originale.');continue;}
  if(values.size===1){const value=[...values][0];if((votes.get(value)?.size||0)>=2)out.push({name:label,value,confidence:.68,source:'ocr-coded-consensus'});}
 }
 return out;
}
function td1Fields(m){
 return m?[{name:'Numero documento (MRZ verificata)',value:m.number,confidence:.90,source:'mrz-check-digits'},
 {name:'Nascita (MRZ AAMMGG)',value:m.birth,confidence:.90,source:'mrz-check-digits'},
 {name:'Scadenza (MRZ AAMMGG)',value:m.expiry,confidence:.90,source:'mrz-check-digits'}]:[];
}
// Keep raw OCR available, but remove a validated label when distinct
// checksum-valid values disagree between preprocessing passes.
function resolveVerifiedFields(fields,results,errors,zone=null,zoneEvidence=null){
 const codes=new Set(),mrzs=new Set();
 for(const r of results||[]){
  for(const cf of [...fiscalCandidates(r?.text),...wrappedFiscalCandidates(r?.text)])codes.add(cf);
  for(const m of validatedTD1(r?.text,true))mrzs.add(JSON.stringify(m));
 }
 if(zone)mrzs.add(JSON.stringify(zone));
 if(zoneEvidence instanceof Map)for(const key of zoneEvidence.keys())mrzs.add(key);
 const cfConflict=codes.size>1,mrzConflict=mrzs.size>1;
 if(cfConflict)errors.push('Codici fiscali discordanti nelle letture OCR: controlla il documento originale.');
 if(mrzConflict)errors.push('Dati MRZ discordanti nelle letture OCR: controlla il documento originale.');
 return fields.filter(f=>!(cfConflict&&['cf-checksum','cf-consensus'].includes(f.source))&&
   !(mrzConflict&&f.source==='mrz-check-digits'));
}
// Manual review-only rescue. Keep primary reading, structured fields and
// consensus untouched; the transformed copy is never a new evidence vote.
async function readLocalReview(source,primary,current){
 const empty=status=>({status,review:false,alternative:null,consensusVotes:0});
 if(!current())return empty('cancelled');
 const api=window.DocFixLocalBackgroundReview;
 if(!api?.localBackgroundRGBA||!api?.reviewLocalCandidate)return empty('unavailable');
 if(!source||!Number.isFinite(source.width)||!Number.isFinite(source.height)||source.width<128||source.height<128)return empty('not-applicable');
 let c=null,started=false;
 try{
  const scale=Math.min(1,2400/Math.max(source.width,source.height));
  c=makeCanvas(source,source.width*scale,source.height*scale);
  if(!c||c===source)return empty('not-applicable');
  const g=c.getContext('2d',{willReadFrequently:true}),img=g.getImageData(0,0,c.width,c.height);
  const neutral=api.localBackgroundRGBA(img.data,c.width,c.height);
  const photo=!neutral&&api.photoLightRGBA?.(img.data,c.width,c.height);
  if(!neutral&&!photo)return empty('not-applicable');
  if(!current())return empty('cancelled');
  g.putImageData(img,0,0);
  started=true;
  const w=await worker();
  if(!current())return empty('cancelled');
  const r=await recognizeOne(w,c,photo?'6':'11',false);
  if(!current())return empty('cancelled');
  const review=api.reviewLocalCandidate(primary,r.text);
  // Only a separate, unverified display value is stored. No score, geometry,
  // signals, structured fields or candidates are returned from this pass.
  return {status:review.status,review:review.review,alternative:review.alternative,consensusVotes:0,confidence:Math.max(0,Math.min(100,Number(r.confidence)||0))};
 }catch(error){
  if(started)await releaseWorkerNow();
  return empty(current()?'failed':'cancelled');
 }finally{if(c&&c!==source)c.width=c.height=1;}
}
async function analyzeEntry(entry,force=false,reviewLocal=false){
 if(!entry?.processed||host()?.indexOf?.(entry)<0)return;
 if(entry.embeddedText&&entry.embeddedText.length>=20&&!force){
  entry.ocrResult={text:entry.embeddedText,confidence:.995,score:.995,provider:'pdf-text',signals:signals(entry.embeddedText),candidates:[{provider:'pdf-text',text:entry.embeddedText,confidence:.995}],errors:[],localPasses:[]};
  entry.ocrResult.documentHint=classifyDocument(entry.embeddedText,.995);
  entry.ocrResult.structuredFields=mergeDisplayFields(validatedFields(entry.embeddedText,entry.ocrResult.documentHint),labeledFields(entry.embeddedText));
  entry.ocrState='ready';repaint();return;
 }
 if(entry.ocrState==='working')return;
 if(entry.ocrResult&&!force)return;
 entry.ocrState='working';entry.ocrError='';repaint();
 const revision=entry.ocrRevision||0;
 const current=()=>host()?.indexOf?.(entry)>=0&&(entry.ocrRevision||0)===revision;
 let local=null;
 try{
  local=await (force?localMultiPass(entry.processed,current,true):localMultiPass(entry.processed,current));
  if(!current())return;
  const permit=await probePermit(entry,local,current);
  // Local-only processing. No image serialization or cloud IPC.
  if(!current())return;
  const final={provider:'tesseract',text:local.best.text,confidence:clamp(local.best.confidence/100,0,1),score:local.best.score,signals:signals(local.best.text)};
  const candidates=[final],errors=[];
  const result={
   text:String(final.text||'').trim(),
   confidence:clamp(Number(final.confidence)||0,0,1),
   score:clamp(Number(final.score)||Number(final.confidence)||0,0,1),
   provider:final.provider||'tesseract',
   signals:final.signals||signals(final.text),
   structuredFields:mergeDisplayFields(final.structuredFields||[],labeledFields(final.text)),
   candidates,errors,
   documentHint:permit?.hint||classifyDocument(final.text,clamp(Number(final.confidence)||0,0,1)),
   permitIdentifier:permit?.identifier||null,
   localPasses:local.results.map(x=>({name:x.name,confidence:x.confidence,score:x.score}))
  };
  const extraCf=consensusFiscalFields(local.results,result.documentHint);
  const zoneEvidence=new Map();
  const m=await recoverTd1Zone(entry,local,result.documentHint,current,null,zoneEvidence);
  if(!current())return;
  result.structuredFields=resolveVerifiedFields(mergeDisplayFields([...validatedFields(final.text,result.documentHint),...extraCf,...td1Fields(m)],result.structuredFields),local.results,errors,m,zoneEvidence);
  result.structuredFields=reconcileBusinessFields(result.structuredFields,local.results,errors);
  result.structuredFields=mergeDisplayFields(result.structuredFields,codedFieldConsensus(local.results,result.documentHint,errors));
  result.pairingEvidence=pairingEvidence(local.results,result.documentHint,result.permitIdentifier);
  if(entry.splitCount===2&&entry.cropVerified===true&&!entry.manualPending&&!entry.geometryReview&&!entry.orientationReview)
   result.photoPairEvidence=photoPairEvidence(local.results);
  if(errors.includes('Dati MRZ discordanti nelle letture OCR: controlla il documento originale.')){
   result.pairingEvidence=null;result.photoPairEvidence=null;
  }
  const codedTarget=codedZoneTarget(local.results,result.documentHint,result.structuredFields),fiscalEvidence=new Set();
  const cropTrusted=entry.cropVerified===true&&!entry.manualPending&&!entry.geometryReview&&!entry.orientationReview;
  if(codedTarget&&cropTrusted){
   result.codedReview=await reviewCodedIdentifier(entry.processed,codedTarget,current,null,fiscalEvidence);
   if(!current())return;
  }
  if(cropTrusted){
   const barcode=readFiscalBarcodeEvidence(entry.processed,result.documentHint,local.results,current);
   if(!current())return;
   reconcileFiscalReadings(result,local.results,fiscalEvidence,barcode);
  }
  if(reviewLocal){
   result.localReview=await readLocalReview(entry.processed,result.text,current);
   if(!current())return;
  }
  entry.ocrResult=result;
  entry.ocrState=entry.ocrResult.text?'ready':'bad';
 }catch(e){
  console.error('OCR MAX',e);if(current()){entry.ocrState='bad';entry.ocrError=String(e?.message||e);}
 }finally{
  if(host()?.indexOf?.(entry)>=0&&(entry.ocrRevision||0)!==revision&&entry.ocrState==='working')entry.ocrState='queued';
  repaint();
 }
}
// Compare the existing OCR result without rerunning the primary OCR job.
function localReviewCurrent(entry,snapshot,source,revision){
 return !!entry&&host()?.indexOf?.(entry)>=0&&entry.ocrResult===snapshot&&entry.processed===source&&(entry.ocrRevision||0)===revision;
}
async function reviewExistingEntry(entry,job){
 const {snapshot,source,revision}=job;
 const current=()=>localReviewCurrent(entry,snapshot,source,revision);
 if(!current()||snapshot?.provider!=='tesseract'||entry.ocrState==='working')return false;
 const oldState=entry.ocrState;entry.ocrState='working';repaint();
 let review;
 try{review=await readLocalReview(source,snapshot.text,current);}
 catch(error){review={status:'failed',review:false,alternative:null,consensusVotes:0};}
 finally{
  if(current()){entry.ocrState=oldState;repaint();}
  else if(host()?.indexOf?.(entry)>=0&&entry.ocrState==='working'){entry.ocrState='queued';repaint();}
 }
 if(!current())return false;
 entry.ocrResult={...snapshot,localReview:{status:String(review?.status||'failed'),review:review?.review===true,alternative:review?.review===true&&typeof review.alternative==='string'&&review.alternative.trim()?review.alternative:null,consensusVotes:0,confidence:Math.max(0,Math.min(100,Number(review?.confidence)||0))}};
 repaint();return true;
}
function enqueueLocalReview(entry){
 if(!entry?.processed||entry.ocrResult?.provider!=='tesseract'||entry.ocrState==='working'||queuedEntries.has(entry)||host()?.indexOf?.(entry)<0)return false;
 const job={entry,reviewOnly:true,snapshot:entry.ocrResult,source:entry.processed,revision:entry.ocrRevision||0};
 queuedEntries.add(entry);queue.push(job);void drain();return true;
}
function enqueue(entry,force=false,reviewLocal=false){
 if(!entry)return;
 if(queuedEntries.has(entry)&&!force)return;
 if(force){entry.ocrRevision=(entry.ocrRevision||0)+1;queue=queue.filter(x=>x.entry!==entry);queuedEntries.delete(entry)}
 queuedEntries.add(entry);queue.push({entry,force,reviewLocal:reviewLocal===true});void drain();
}
async function drain(){
 if(running)return;running=true;let didPrimary=false;
 try{
  while(queue.length){
   // Reset or removal may clear the queue during the busy wait.
   // Re-check it AFTER every await, before trying to access x.entry.
   while(queue.length&&host()?.isBusy?.())await sleep(250);
   const x=queue.shift();
   if(!x)continue;
   queuedEntries.delete(x.entry);
   if(host()?.indexOf?.(x.entry)<0)continue;
   if(x.reviewOnly){try{await reviewExistingEntry(x.entry,x);}catch(error){console.warn('DocFix: confronto riflessi non riuscito',error);}continue;}
   didPrimary=true;
   try{await analyzeEntry(x.entry,x.force,x.reviewLocal);}
   catch(error){
    console.error('DocFix OCR coda',error);
    if(host()?.indexOf?.(x.entry)>=0){
     x.entry.ocrState='bad';
     x.entry.ocrError=String(error?.message||error);
     repaint();
    }
   }
  }
 }finally{
  running=false;scheduleWorkerRelease();
  if(queue.length)void drain();
  else if(didPrimary)try{host()?.onOcrComplete?.();}catch(error){console.warn('DocFix: ordine OCR non applicato',error);}
 }
}

// Pair suggestions do not change page order or remove pages. Only unique,
 // same-kind, opposite-side matches with an exact common identifier qualify.
 function pairHints(entries){
  const candidates=entries.map((e,i)=>{
   const r=e.ocrResult,h=r?.documentHint;
   if(h?.type==='permit'){
    const id=r.permitIdentifier;return h.side&&/^[A-Z][0-9]{8}$/.test(id||'')?{i,id,type:h.type,side:h.side}:null;
   }
   if(e.manualPending||!h?.type||!h.side||h.type==='id-td1'||r.confidence<.85)return null;
   let id=null;
   if(h.type==='cf'){
    const cfs=(r.signals?.cfs||[]).filter(cfValid);
    if(cfs.length===1)id=cfs[0];
   }else{
    const fields=(r.structuredFields||[]).filter(f=>f.name==='Numero documento')
     .map(f=>String(f.value).toUpperCase().replace(/\s+/g,'')).filter(v=>/^[A-Z0-9]{7,16}$/.test(v)&&/[0-9]/.test(v));
    const unique=[...new Set(fields)];if(unique.length===1)id=unique[0];
   }
   return id?{i,id,type:h.type,side:h.side}:null;
  }).filter(Boolean),out=new Map();
  for(const a of candidates){
   const group=candidates.filter(b=>b.type===a.type&&b.id===a.id);
   if(group.length!==2)continue;
   const b=group.find(b=>b.i!==a.i&&b.side!==a.side);
   if(b)out.set(a.i,b.i);
  }
  return out;
 }
 // A complete set of independently read, verified cards may be reordered
 // only when all identifiers have a unique reciprocal front/back match.
 // Never infer identity from photo order, or change a mixed/partial set.
 // Two different local preprocessing passes must agree on document type,
 // side and exact identifier. A weak field label alone is not enough.
 function pairingEvidence(results,hint,permitIdentifier=null){
  if(!hint||!['fronte','retro'].includes(hint.side))return null;
  if(hint.type==='permit')return /^[A-Z][0-9]{8}$/.test(permitIdentifier||'')?permitIdentifier:null;
  if(!['cf','cie','licence'].includes(hint.type))return null;
  const votes=new Map(),observed=new Set();
  for(const p of results||[]){
   if(!p?.name||!Number.isFinite(p.confidence)||p.confidence<85)continue;
   const h=classifyDocument(p.text,p.confidence/100);
   if(h.type!==hint.type||h.side!==hint.side)continue;
   const ids=hint.type==='cf'?signals(p.text).cfs:labeledFields(p.text)
    .filter(f=>f.name==='Numero documento').map(f=>String(f.value).toUpperCase().replace(/\s+/g,''))
    .filter(v=>/^[A-Z0-9]{7,16}$/.test(v)&&/[0-9]/.test(v));
   const unique=[...new Set(ids)];
   if(unique.length>1)return null;
   if(unique.length!==1)continue;
   const id=unique[0];observed.add(id);
   if(!votes.has(id))votes.set(id,new Set());
   votes.get(id).add(p.name);
  }
  if(observed.size!==1)return null;
  const id=[...observed][0];return votes.get(id).size>=2?id:null;
 }
 function planVerifiedPairOrder(entries){
  if(!Array.isArray(entries)||entries.length<2||entries.length>40||entries.length%2!==0)return null;
  if(new Set(entries).size!==entries.length)return null;
  const allowed=new Set(['cf','cie','licence','permit']);
  if(Array.from(entries).some(e=>{
   const r=e?.ocrResult,h=r?.documentHint;
   return !e||e.kind!=='raster'||e.pageProtected||e.manualPending||e.geometryReview||e.orientationReview||
    e.cropVerified!==true||e.ocrState!=='ready'||e.pairLabel||e.twoUp||e.threeUp||
    !Number.isFinite(r?.confidence)||r.confidence<.90||r.confidence>1||
    !allowed.has(h?.type)||!['fronte','retro'].includes(h?.side)||typeof r.pairingEvidence!=='string'||!r.pairingEvidence;
  }))return null;
  let pairs;
  try{pairs=pairHints(entries);}catch{return null;}
  if(pairs.size!==entries.length)return null;
  const seen=new Set(),order=[];
  for(let i=0;i<entries.length;i++){
   if(seen.has(i))continue;
   const j=pairs.get(i);
   if(!Number.isInteger(j)||j<0||j>=entries.length||i===j||seen.has(j)||pairs.get(j)!==i)return null;
   const a=entries[i].ocrResult.documentHint,b=entries[j].ocrResult.documentHint;
   if(a.type!==b.type||a.side===b.side||entries[i].ocrResult.pairingEvidence!==entries[j].ocrResult.pairingEvidence)return null;
   order.push(...(a.side==='fronte'?[i,j]:[j,i]));seen.add(i);seen.add(j);
  }
  if(seen.size!==entries.length)return null;
  return {order,changed:order.some((v,i)=>v!==i),pairs:order.length/2};
 }
 // Mixed practices: only reorder a complete independently verified run
 // between immovable full-page documents. No cross-boundary matching.
 // Uncertain, unresolved or manually grouped cards block their whole run.
 // A complete four/six-card photograph may be ordered internally, but
 // never joined to another photograph or an incomplete selection.
 function completePhotoPairGroup(group,all){
  const first=group[0],count=first?.splitCount;
  if(![4,6].includes(count)||group.length!==count||!first.original||
     !Number.isInteger(first.sourceIndex)||first.sourceIndex<0)return null;
  if(all.filter(e=>e.sourceIndex===first.sourceIndex).length!==count)return null;
  const slots=new Set(),anchors=new Set(),canvases=new Set();
  for(const e of group){
   if(e.sourceIndex!==first.sourceIndex||e.original!==first.original||e.splitCount!==count||
      e.manualSplitPair||e.contactGroup||e.pairGroup!=null||e.twoUp||e.threeUp||
      !Number.isInteger(e.splitSlot)||e.splitSlot<0||e.splitSlot>=count||
      !e.processed||e.processed===e.original||canvases.has(e.processed))return null;
   const q=e.cardRecoveryAnchor;
   if(!Array.isArray(q)||q.length!==4||Array.from(q).some(p=>!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>1||p.y<0||p.y>1))return null;
   const key=q.map(p=>p.x.toFixed(5)+','+p.y.toFixed(5)).sort().join(';');
   if(slots.has(e.splitSlot)||anchors.has(key))return null;
   slots.add(e.splitSlot);anchors.add(key);canvases.add(e.processed);
  }
  return planVerifiedPairOrder(group);
 }
 // Two complete photographs, each containing one side of a CIE and TS.
 // Use exact identifiers from two named high-confidence readings, not
 // visual position or a guessed identity. A C<ITA rear record is usable
 // only when paired to the matching CIE front in the complete set.
 function photoPairEvidence(results){
  const observed=new Map(),votes=new Map(),mrzRecords=new Set();
  for(const p of results||[]){
   if(typeof p?.text!=='string')continue;
   const h=classifyDocument(p.text,1),records=validatedTD1(p.text,true),found=[];
   for(const record of records)mrzRecords.add(record.lineKey);
   if(records.length>1||mrzRecords.size>1)return null;
   const cfs=[...new Set([...fiscalCandidates(p.text),...wrappedFiscalCandidates(p.text)])];
   if(cfs.length>1)return null;
   if(h.type==='cf'&&['fronte','retro'].includes(h.side)&&cfs.length===1)
    found.push({type:'cf',side:h.side,id:cfs[0]});
   if(h.type==='cie'&&h.side==='fronte'){
    const ids=[...new Set(p.text.toUpperCase().match(/\b[A-Z]{2}\d{5}[A-Z]{2}\b/g)||[])];
    if(ids.length>1)return null;
    if(ids.length===1)found.push({type:'cie',side:'fronte',id:ids[0]});
   }
   if((h.type==='id-td1'||h.type==='cie')&&h.side==='retro'&&records.length===1&&records[0].documentCode==='C<'&&/^[A-Z]{2}\d{5}[A-Z]{2}$/.test(records[0].number))
    found.push({type:'cie',side:'retro',id:records[0].number});
   if(found.length>1)return null;
   if(found.length!==1)continue;
   const f=found[0],key=JSON.stringify(f);observed.set(key,f);
   if(typeof p.name!=='string'||!p.name.trim()||!Number.isFinite(p.confidence)||p.confidence<85||p.confidence>100)continue;
   if(!votes.has(key))votes.set(key,new Set());votes.get(key).add(p.name.trim());
  }
  if(observed.size!==1)return null;
  const [key,value]=observed.entries().next().value;
  return (votes.get(key)?.size||0)>=2?value:null;
 }
 function completeTwoPhotoPairSet(entries){
  if(entries.length!==4)return null;
  const groups=new Map(),canvases=new Set(),sourceQuads=new Map();
  for(const e of entries){
   const r=e?.ocrResult,f=r?.photoPairEvidence;
   if(!e||e.kind!=='raster'||e.splitCount!==2||!Number.isInteger(e.sourceIndex)||e.sourceIndex<0||!e.original||!e.processed||
    e.processed===e.original||canvases.has(e.processed)||e.manualPending||e.geometryReview||e.orientationReview||e.pageProtected||
    e.manualSplitPair||e.contactGroup||e.pairGroup!=null||e.pairLabel||e.threeUp||e.cropVerified!==true||e.ocrState!=='ready'||
    !Number.isFinite(r?.confidence)||r.confidence<.90||r.confidence>1||!f||!['cie','cf'].includes(f.type)||!['fronte','retro'].includes(f.side)||
    !(f.type==='cf'?cfValid(f.id):typeof f.id==='string'&&/^[A-Z]{2}\d{5}[A-Z]{2}$/.test(f.id))||
    !Number.isInteger(e.splitSlot)||e.splitSlot<0||e.splitSlot>=2)return null;
   // Normal two-card imports carry twoUp and sourceQuad, not a recovery
   // anchor. Only the current confirmed source quad can be used there.
   const q=e.twoUp===true?e.sourceQuad:e.cardRecoveryAnchor;
   if(!Array.isArray(q)||q.length!==4||Array.from(q).some(p=>!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>1||p.y<0||p.y>1))return null;
   if(!q.every((p,i)=>{const a=q[(i+1)%4],b=q[(i+2)%4];return (a.x-p.x)*(b.y-a.y)-(a.y-p.y)*(b.x-a.x)>1e-8;}))return null;
   sourceQuads.set(e,q);
   if(!groups.has(e.sourceIndex))groups.set(e.sourceIndex,[]);
   groups.get(e.sourceIndex).push(e);canvases.add(e.processed);
  }
  if(groups.size!==2)return null;
  const g=[...groups.values()];
  if(g[0][0].original===g[1][0].original)return null;
  for(const a of g){
   if(a.length!==2||a[0].original!==a[1].original||a[0].splitSlot===a[1].splitSlot)return null;
   const bounds=q=>[Math.min(...q.map(p=>p.x)),Math.min(...q.map(p=>p.y)),Math.max(...q.map(p=>p.x)),Math.max(...q.map(p=>p.y))];
   const p=bounds(sourceQuads.get(a[0])),q=bounds(sourceQuads.get(a[1]));
   if(p[2]<=p[0]||p[3]<=p[1]||q[2]<=q[0]||q[3]<=q[1]||Math.min(p[2],q[2])>Math.max(p[0],q[0])&&Math.min(p[3],q[3])>Math.max(p[1],q[1]))return null;
   const [f,z]=a.map(e=>e.ocrResult.photoPairEvidence);
   if(f.type===z.type||f.side!==z.side)return null;
  }
  const order=[];
  for(const type of ['cie','cf']){
   const a=entries.findIndex(e=>e.ocrResult.photoPairEvidence.type===type&&e.ocrResult.photoPairEvidence.side==='fronte');
   const b=entries.findIndex(e=>e.ocrResult.photoPairEvidence.type===type&&e.ocrResult.photoPairEvidence.side==='retro');
   if(a<0||b<0||entries[a].sourceIndex===entries[b].sourceIndex||entries[a].ocrResult.photoPairEvidence.id!==entries[b].ocrResult.photoPairEvidence.id)return null;
   order.push(a,b);
  }
  if(new Set(order).size!==4)return null;
  return {order,changed:order.some((i,j)=>i!==j),pairs:2};
 }
 function planMixedPairOrder(entries){
  if(!Array.isArray(entries)||entries.length<2||entries.length>40||
     Array.from(entries).some(e=>!e)||new Set(entries).size!==entries.length)return null;
  const across=completeTwoPhotoPairSet(entries);if(across)return across;
  const order=entries.map((_,i)=>i);
  const boundary=e=>e.kind==='vector'||(e.kind==='raster'&&e.pageProtected===true&&
    e.manualPending!==true&&!e.twoUp&&!e.threeUp&&Number(e.splitCount||1)===1);
  const standalone=e=>Number(e.splitCount||1)===1&&!e.manualSplitPair&&!e.contactGroup;
  let start=0,pairs=0;
  while(start<entries.length){
   const first=entries[start];if(boundary(first)){start++;continue;}
   let end=start+1,plan=null;
   if(standalone(first)){
    while(end<entries.length&&!boundary(entries[end])&&standalone(entries[end]))end++;
    plan=planVerifiedPairOrder(entries.slice(start,end));
   }else{
    while(end<entries.length&&!boundary(entries[end])&&!standalone(entries[end])&&
       entries[end].sourceIndex===first.sourceIndex)end++;
    plan=completePhotoPairGroup(entries.slice(start,end),entries);
   }
   if(plan&&plan.order.length===end-start){
    for(let i=0;i<end-start;i++)order[start+i]=start+plan.order[i];
    pairs+=plan.pairs;
   }
   start=end;
  }
  return pairs?{order,changed:order.some((i,j)=>i!==j),pairs}:null;
 }
 function decorate(entries){
 const cards=Array.from(document.querySelectorAll('.page-card')),pairs=pairHints(entries);
 entries.forEach((e,i)=>{
  const card=cards[i];if(!card)return;
  let b=card.querySelector('.ocr-page-status');
  if(!b){b=document.createElement('button');b.type='button';b.className='ocr-page-status';card.querySelector('.card-info')?.appendChild(b);}
  b.classList.toggle('working',e.ocrState==='working');b.classList.toggle('bad',e.ocrState==='bad');
  if(e.ocrState==='working')b.textContent='OCR MAX · lettura approfondita in corso…';
  else if(e.ocrState==='ready'){
   const pct=Math.round((e.ocrResult?.confidence||0)*100),prov=providerLabel(e.ocrResult?.provider);
   const hint=e.ocrResult?.documentHint;
   b.textContent=(hint?.type?hint.label+' · ':'')+'OCR MAX · '+prov+(pct?' · '+pct+'%':'')+(pct<70?' · leggibilità da verificare':'')+(pairs.has(i)?' · possibile abbinamento pag. '+(pairs.get(i)+1):'')+' · apri testo';
  }else if(e.ocrState==='bad')b.textContent='OCR MAX · da riprovare'+(e.ocrError?' · '+e.ocrError:'');
  else b.textContent='OCR MAX · in attesa';
  b.onclick=()=>e.ocrResult?openResult(e):enqueue(e,true);
 });
}
function fieldChips(s,structured=[]){
 const raw=[...(s?.cfs||[]).map(x=>'CF '+x),...(s?.vins||[]).map(x=>'VIN '+x),...(s?.plates||[]).map(x=>'Targa '+x),...(s?.dates||[]).map(x=>'Data '+x),...(s?.mrz||[]).map(x=>'MRZ '+x)];
 const fields=[];
 for(const f of structured||[]){
  const pct=['cf-checksum','cf-consensus','mrz-check-digits'].includes(f.source)?'':Number.isFinite(Number(f.confidence))?' · '+Math.round(Number(f.confidence)*100)+'%':'';
  fields.push(String(f.name||'Campo')+': '+String(f.value||'')+pct);
 }
 const chips=values=>[...new Set(values)].map(x=>'<span class="ocr-field-chip">'+escapeHtml(x)+'</span>').join('');
 return '<section class="ocr-field-section"><h4>Campi estratti</h4><p>Controlli formali OCR, non autenticazione del documento.</p><div class="ocr-fields">'+(chips(fields)||'<span class="ocr-empty">Nessun campo strutturato disponibile</span>')+'</div></section>'+
 (raw.length?'<details class="ocr-raw-section"><summary>Rilevazioni grezze · NON verificate</summary><div class="ocr-fields">'+chips(raw)+'</div></details>':'');
}
function escapeHtml(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function modal(html){
 const wrap=document.createElement('div');wrap.className='ocr-modal';wrap.innerHTML='<div class="ocr-card">'+html+'</div>';document.body.appendChild(wrap);wrap.addEventListener('click',e=>{if(e.target===wrap&&wrap.dataset.locked!=='1')wrap.remove()});return wrap;
}
function openResult(entry){
 const r=entry.ocrResult||{},s=r.signals||signals(r.text),providers=[...new Set((r.candidates||[]).map(x=>providerLabel(x.provider)))];
 const wrap=modal(`
  <h3>OCR MAX · testo recuperato</h3>
  <p>Il testo viene scelto confrontando più letture. Controlla sempre i campi evidenziati se il documento originale è molto rovinato.</p>
  <div class="ocr-result-meta">
   <span class="ocr-chip">Motore scelto: ${escapeHtml(providerLabel(r.provider))}</span>
   <span class="ocr-chip">Confidenza: ${Math.round((r.confidence||0)*100)}%</span>
   ${providers.map(x=>'<span class="ocr-chip">'+escapeHtml(x)+'</span>').join('')}
  </div>
  ${fieldChips(s,r.structuredFields)}
  ${r.codedReview?.reviewOnly===true?'<div class="ocr-local-review"><strong>Rilettura mirata · NON verificata</strong><p>'+escapeHtml(r.codedReview.name)+': '+escapeHtml(r.codedReview.value)+(['code39','ocr+code39'].includes(r.codedReview.method)?(r.codedReview.method==='ocr+code39'?' · OCR e Code 39 concordanti, ':' · codice a barre Code 39, ')+escapeHtml(String(r.codedReview.rows))+' righe concordanti':'')+(r.codedReview.lowConfidence?' · BASSA CONFIDENZA ('+escapeHtml(String(Math.round(r.codedReview.confidence)))+'%)':'')+' — confrontare con l’originale. Non utilizzata nei campi strutturati.</p></div>':''}
  ${r.fiscalCrossCheck==='agreement'?'<p>Codice fiscale: letture OCR e codice a barre concordanti. Controllo di coerenza, non verifica dell’identità.</p>':''}
  <textarea class="ocr-text" spellcheck="false"></textarea>
  ${r.localReview?'<div class="ocr-local-review"><strong>Confronto riflessi · proposta non verificata</strong><p class="ocr-review-note"></p>'+(r.localReview.review&&r.localReview.alternative?'<textarea class="ocr-text ocr-alt-text" spellcheck="false" readonly aria-label="Lettura alternativa non verificata"></textarea>':'')+'</div>':''}
  ${r.errors?.length?'<p>'+r.errors.map(escapeHtml).join(' · ')+'</p>':''}
  <div class="ocr-actions"><button class="secondary copy">Copia testo</button><button class="secondary retry">Rileggi al massimo</button>${r.provider==='tesseract'?'<button class="secondary review-local">Rileggi + confronto riflessi (sperimentale)</button>':''}<button class="primary close">Chiudi</button></div>
 `);
 const ta=wrap.querySelector('.ocr-text');ta.value=r.text||'';
 const note=wrap.querySelector('.ocr-review-note'),alt=wrap.querySelector('.ocr-alt-text');
 if(note){
  const messages={'same-reading':'Le letture coincidono; non costituiscono una verifica indipendente. Nessun campo modificato.','incomplete-field':'Il confronto non ha prodotto un valore completo: controlla il documento originale. Nessun campo compilato automaticamente da questa rilettura.','conflicting-reading':'Le letture differiscono: confronta la proposta con il documento originale. Il testo principale e i campi restano invariati.','unverified-recovery':'La proposta va verificata sul documento originale; nessun campo è stato promosso.','no-alternative':'Nessuna lettura aggiuntiva utile.','not-applicable':'Filtro non adatto a questa immagine.','unavailable':'Filtro non disponibile.','failed':'Rilettura alternativa non riuscita; risultato principale conservato.','cancelled':'Rilettura annullata.'};
  note.textContent=messages[r.localReview.status]||'Proposta non verificata.';
 }
 if(alt)alt.value=String(r.localReview.alternative||'');
 const reviewButton=wrap.querySelector('.review-local');
 if(reviewButton)reviewButton.onclick=()=>{if(enqueueLocalReview(entry))wrap.remove();};
 wrap.querySelector('.copy').onclick=async()=>{try{await navigator.clipboard.writeText(ta.value);wrap.querySelector('.copy').textContent='Copiato ✓'}catch{}};
 wrap.querySelector('.retry').onclick=()=>{wrap.remove();entry.ocrResult=null;enqueue(entry,true)};
 wrap.querySelector('.close').onclick=()=>wrap.remove();
}
async function openSettings(){
 if(settingsOpen)return;settingsOpen=true;
 try{
  const st=await getCloudStatus();
  const wrap=modal(`
   <h3>OCR MAX 1.9.30</h3>
   <p>Tesseract italiano+inglese lavora in locale. In questa versione l’elaborazione cloud è disattivata: le configurazioni precedenti restano disponibili, ma nessuna immagine viene inviata ai provider.</p>
   <div class="ocr-provider"><strong>Google Vision EU <span class="${st.google?.configured?'ocr-ok':'ocr-off'}">${st.google?.configured?'Configurato ✓':'Da configurare'}</span></strong>
    <div class="ocr-grid" style="margin-top:12px">
     <div class="ocr-field"><label>Project ID Google Cloud</label><input class="g-project" autocomplete="off" value="${escapeHtml(st.google?.projectId||'')}"></div>
     <div class="ocr-field"><label>API key Google Vision</label><input class="g-key" type="password" autocomplete="new-password" placeholder="${st.google?.configured?'Salvata · lascia vuoto per mantenerla':'Inserisci API key'}"></div>
    </div>
   </div>
   <div class="ocr-provider"><strong>Azure Document Intelligence <span class="${st.azure?.configured?'ocr-ok':'ocr-off'}">${st.azure?.configured?'Configurato ✓':'Facoltativo · fallback'}</span></strong>
    <div class="ocr-grid" style="margin-top:12px">
     <div class="ocr-field wide"><label>Endpoint Azure</label><input class="a-endpoint" autocomplete="off" value="${escapeHtml(st.azure?.endpoint||'')}" placeholder="https://...cognitiveservices.azure.com"></div>
     <div class="ocr-field wide"><label>Azure key</label><input class="a-key" type="password" autocomplete="new-password" placeholder="${st.azure?.configured?'Salvata · lascia vuoto per mantenerla':'Inserisci chiave'}"></div>
    </div>
   </div>
   <p>Le chiavi configurate vengono conservate sul PC per compatibilità con le versioni precedenti. In DocFix 1.9.67 non vengono usate per riconoscere i documenti.</p>
   <div class="ocr-actions"><button class="danger clear-g">Rimuovi Google</button><button class="danger clear-a">Rimuovi Azure</button><button class="secondary close">Annulla</button><button class="primary save">Salva OCR MAX</button></div>
  `);
  wrap.dataset.locked='1';
  const close=()=>{wrap.remove();settingsOpen=false};
  wrap.querySelector('.close').onclick=close;
  wrap.querySelector('.save').onclick=async()=>{
   const r=await window.DocFixOCRCloud.saveConfig({
    googleProjectId:wrap.querySelector('.g-project').value,
    googleApiKey:wrap.querySelector('.g-key').value,
    azureEndpoint:wrap.querySelector('.a-endpoint').value,
    azureKey:wrap.querySelector('.a-key').value
   });
   if(!r?.ok){alert(r?.error||'Impossibile salvare OCR MAX');return}
   cloudStatus=r;close();refreshHeader();
  };
  wrap.querySelector('.clear-g').onclick=async()=>{const r=await window.DocFixOCRCloud.saveConfig({clearGoogle:true});if(r?.ok){cloudStatus=r;close();refreshHeader();}};
  wrap.querySelector('.clear-a').onclick=async()=>{const r=await window.DocFixOCRCloud.saveConfig({clearAzure:true});if(r?.ok){cloudStatus=r;close();refreshHeader();}};
 }catch(e){settingsOpen=false;alert(String(e?.message||e))}
}
async function refreshHeader(){
 ensureStyle();const tools=document.querySelector('.desktop-tools');if(!tools)return;
 let b=document.getElementById('docfix-ocr-max-button');
 if(!b){b=document.createElement('button');b.id='docfix-ocr-max-button';b.className='ocr-max-button';b.type='button';b.onclick=openSettings;tools.insertBefore(b,tools.firstChild);}
 const st=cloudStatus||await getCloudStatus().catch(()=>null);
 b.classList.toggle('active',false);
 b.textContent='OCR MAX · LOCALE';
 b.title='Configura OCR MAX';
}

document.addEventListener('docfix:entries-added',e=>{for(const entry of e.detail?.entries||[])enqueue(entry,false)});
document.addEventListener('docfix:entry-changed',e=>{const entry=e.detail?.entry;if(entry){entry.ocrResult=null;enqueue(entry,true)}});
document.addEventListener('docfix:reset',()=>{queue=[];queuedEntries.clear();if(!running)void releaseWorkerNow()});
document.addEventListener('docfix:repaint',e=>decorate(e.detail?.entries||[]));
document.addEventListener('DOMContentLoaded',()=>{ensureStyle();setTimeout(refreshHeader,0);const existing=host()?.entries?.()||[];for(const e of existing)if(!e.ocrResult)enqueue(e,false);});
window.DocFixOCRMax=Object.freeze({version:VERSION,analyzeEntry,openResult,openSettings,signals,classifyDocument,pairHints,planVerifiedPairOrder,pairingEvidence,planMixedPairOrder,scannerStripeRGBA,illuminationRescue,permitEvidence,permitMrzLine,readPermitIdentifier,readPermitZones,probePermit});
})();