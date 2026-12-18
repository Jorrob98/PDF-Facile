'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),lab=__dirname;
const source=fs.readFileSync(path.join(root,'app/ocr-max.js'),'utf8'),start=source.indexOf('function highlightContrastRGBA('),end=source.indexOf(' /* OCR-only alternate for coherent dark bands',start);
assert.ok(start>=0&&end>start);
const filter=fs.readFileSync(path.join(lab,'local-background.cjs'),'utf8'),guard=fs.readFileSync(path.join(lab,'review-local-candidate.cjs'),'utf8');
const files=JSON.parse(fs.readFileSync(path.join(lab,'fixtures/manifest.json'),'utf8'));
assert.equal(files.length,36);
for(const f of files){assert.match(f.id,/^(H)?\d{2}$/);assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(lab,'fixtures',f.id+'.png'))).digest('hex'),f.sha256)}
const server=http.createServer((req,res)=>{
 let u;
 try{u=new URL(req.url,'http://127.0.0.1');if(u.pathname==='/'){res.setHeader('content-type','text/html');return res.end('<!doctype html><meta charset="utf-8"><script src="/app/vendor/tesseract/tesseract.min.js"></script>')}
 const f=path.resolve(root,'.'+decodeURIComponent(u.pathname));
 if(!f.startsWith(root+path.sep)||(!u.pathname.startsWith('/app/vendor/')&&!u.pathname.startsWith('/lab/fixtures/'))){res.writeHead(403);return res.end()}
 const ext=path.extname(f);res.setHeader('content-type',ext==='.js'?'application/javascript':ext==='.wasm'?'application/wasm':ext==='.png'?'image/png':'application/octet-stream');
 fs.createReadStream(f).on('error',()=>{res.writeHead(404);res.end()}).pipe(res);
 }catch(e){res.writeHead(400);res.end()}
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser,worker;
 const origin='http://127.0.0.1:'+server.address().port;
 try{
  browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage']});
  const context=await browser.newContext({serviceWorkers:'block'}),blocked=[];
  await context.route('**/*',r=>{if(r.request().url().startsWith(origin+'/'))return r.continue();blocked.push(r.request().url());return r.abort()});
  const page=await context.newPage();page.on('pageerror',e=>console.error('PAGE_ERROR',String(e)));
  await page.goto(origin+'/');
  await page.evaluate(async ({fragment,filter,guard})=>{
   const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
   function makeCanvas(source,w,h){const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d',{alpha:false}).drawImage(source,0,0,w,h);return c}
   window.qaCurrent=new Function('makeCanvas','clamp',fragment+';return illuminationRescue;')(makeCanvas,clamp);
   const m={exports:{}},g={exports:{}};
   new Function('module',filter)(m);new Function('module',guard)(g);
   window.qaLocal=m.exports.localBackgroundRGBA;window.qaReview=g.exports.reviewLocalCandidate;
   window.qaWorker=await Tesseract.createWorker(['ita','eng'],1,{legacyCore:true,legacyLang:true,workerPath:location.origin+'/app/vendor/tesseract/worker.min.js',corePath:location.origin+'/app/vendor/tesseract-core/',langPath:location.origin+'/app/vendor/tessdata/',gzip:true});
   await window.qaWorker.setParameters({tessedit_pageseg_mode:'11',preserve_interword_spaces:'1',user_defined_dpi:'300'});
  },{fragment:source.slice(start,end),filter,guard});
  const norm=s=>String(s||'').toUpperCase().replace(/\s+/g,' ').trim();
  function distance(a,b){let p=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){let q=[i];for(let j=1;j<=b.length;j++)q.push(Math.min(q[j-1]+1,p[j]+1,p[j-1]+(a[i-1]!==b[j-1])));p=q}return p[b.length]}
  const out=[];
  for(const f of files){
   const r=await page.evaluate(async f=>{
    const im=new Image();im.src='/lab/fixtures/'+f.id+'.png';await im.decode();
    const c=document.createElement('canvas');c.width=f.w;c.height=f.h;const g=c.getContext('2d',{alpha:false});g.drawImage(im,0,0);
    const original=g.getImageData(0,0,f.w,f.h),old=qaCurrent(c);
    const tmp=document.createElement('canvas');tmp.width=f.w;tmp.height=f.h;
    const t=tmp.getContext('2d',{alpha:false});t.drawImage(c,0,0);
    const pixels=t.getImageData(0,0,f.w,f.h),status=qaLocal(pixels.data,f.w,f.h);
    if(status)t.putImageData(pixels,0,0);
    const read=async image=>{const start=performance.now(),r=await qaWorker.recognize(image,{}, {text:true,tsv:true});return {text:r.data.text,confidence:r.data.confidence,ms:Math.round(performance.now()-start),tsv:typeof r.data.tsv==='string'&&r.data.tsv.length>0}};
    const primary=await read(old),alternative=status?await read(tmp):null;
    const review=qaReview(primary.text,alternative?.text);
    const now=g.getImageData(0,0,f.w,f.h).data;
    if(!original.data.every((v,i)=>v===now[i]))throw Error('Original canvas mutated');
    old.width=old.height=tmp.width=tmp.height=c.width=c.height=1;
    return {primary,alternative,review,status};
   },f);
   const p=norm(r.primary.text),a=r.alternative?norm(r.alternative.text):p;
   assert.equal(norm(r.review.text),p);assert.equal(r.review.consensusVotes,0);
   assert.ok(r.primary.tsv);if(r.alternative)assert.ok(r.alternative.tsv);
   out.push({id:f.id,expected:f.expected,primary:p,alternative:a,primaryErrors:distance(f.expected,p),alternativeErrors:distance(f.expected,a),review:r.review.review,primaryConfidence:r.primary.confidence,alternativeConfidence:r.alternative?.confidence??null,primaryMs:r.primary.ms,alternativeMs:r.alternative?.ms??null,filter:r.status});
   console.log('OCR_FIXTURE',JSON.stringify(out.at(-1)));
  }
  await page.evaluate(()=>qaWorker.terminate());
  assert.equal(blocked.length,0,'Unexpected external request');
  const summary={tesseract:require('tesseract.js/package.json').version,core:require('tesseract.js-core/package.json').version,fixtures:out.length,primaryExact:out.filter(x=>x.primaryErrors===0).length,alternativeExact:out.filter(x=>x.alternativeErrors===0).length,primaryErrors:out.reduce((s,x)=>s+x.primaryErrors,0),alternativeErrors:out.reduce((s,x)=>s+x.alternativeErrors,0),improved:out.filter(x=>x.alternativeErrors<x.primaryErrors).length,worsened:out.filter(x=>x.alternativeErrors>x.primaryErrors).length,review:out.filter(x=>x.review).length,plate21:out.find(x=>x.id==='21'),externalRequests:blocked.length,primaryReplacement:false};
  assert.equal(summary.tesseract,'6.0.1');assert.equal(summary.core,'6.0.0');
  fs.writeFileSync(path.join(lab,'bundled-ocr-result.json'),JSON.stringify({summary,out},null,2));
  console.log('BUNDLED_OCR_RESULT',JSON.stringify(summary));
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve))}
})().catch(e=>{console.error(e);process.exitCode=1});
