'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.join(__dirname,'app',f),'utf8'),src=read('ocr-max.js'),html=read('index.html');
const clip=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i);return s.slice(i,j);};
const fields=clip(src,'function cfValid(','function signals(');
const code=clip(src,'async function recoverTd1Zone(','async function analyzeEntry(');
const check=s=>String([...s].reduce((n,c,i)=>n+(c==='<'?0:/\d/.test(c)?Number(c):c.charCodeAt(0)-55)*[7,3,1][i%3],0)%10);
function mrz(n='XX1234567'){
 const a='I<ITA'+n+check(n)+'<'.repeat(15),pre='900101'+check('900101')+'M301231'+check('301231')+'ITA'+'<'.repeat(11);
 return [a,pre+check(a.slice(5)+pre.slice(0,7)+pre.slice(8,15)+pre.slice(18,29)),'TEST<<ESEMPIO'.padEnd(30,'<')].join('\n');
}
const good=mrz();
async function zone(opts={}){
 const original={width:1600,height:1000},owned=[];
 const e={processed:original,cropVerified:true,...opts.entry},hint={type:'id-td1',side:'retro'};
 let n=0,live=true;
 const {recoverTd1Zone:recover}=new Function('permitZone','worker','recognizeOne',fields+code+';return {recoverTd1Zone,consensusFiscalFields};')(
  ()=>{const c={width:800,height:250};owned.push(c);return c;},async()=>({}),async()=>{throw Error('test must inject reader');});
 const result=await recover(e,{best:{text:opts.best||'MRZ non completa'},results:opts.results||[]},hint,()=>live,async()=>{
  n++;if(opts.cancel&&n===2)live=false;
  if(opts.fail&&n===2)throw Error('test');
  return {text:opts.conflict&&n===2?mrz('YY7654321'):good,confidence:opts.low?60:92};
 });
 assert.ok(owned.every(c=>c.width===1&&c.height===1));
 assert.equal(original.width,1600);assert.equal(original.height,1000);
 return {result,n};
}
async function runPass(opts={}){
 const text='DOCUMENTO UNICO DI CIRCOLAZIONE TARGA XX123XX VEICOLO ESEMPIO '.repeat(4).trim(),calls=[],owned=[];
 const c=(name)=>{const v={name,width:800,height:500};owned.push(v);return v;};
 const fn=new Function('upscale','makeCanvas','window','worker','loadTesseract','recognizeOne','localScore','illuminationRescue','directionalRescue','sleep','releaseWorkerNow','console',clip(src,'async function localMultiPass(','function providerLabel(')+';return localMultiPass;')(
  ()=>c('natural'),(a,w,h,f)=>c(f.includes('1.34')?'contrast':'other'),{DocFixScanner:{process:()=>c('bw')}},async()=>({}),async()=>({PSM:{}}),
  async(w,x)=>{calls.push(x.name);return {text:opts.diff&&x.name==='contrast'?text+' X':text,confidence:opts.low?91:97};},()=>.92,()=>null,()=>null,async()=>{},async()=>{},{warn:()=>{}});
 const original={width:800,height:500};
 await fn(original,()=>true,!!opts.full);assert.ok(owned.every(x=>x.width===1));assert.equal(original.width,800);return calls;
}
(async()=>{
 const r=await zone();assert.equal(r.result.number,'XX1234567');assert.equal(r.n,2);
 for(const opts of [{conflict:true},{cancel:true},{fail:true},{low:true},{results:[{text:mrz('YY7654321')}]}])assert.equal((await zone(opts)).result,null);
 for(const opts of [{entry:{cropVerified:false}},{entry:{orientationReview:true}},{best:good}]){
  const r=await zone(opts);assert.equal(r.result,null);assert.equal(r.n,0);
 }
 const cf=new Function(fields+code+';return consensusFiscalFields;')();
 const s='RSSMRA85T10A562S';
 // Use a standard checksum-valid specimen rather than relying on a generated identity.
 const checkCF=new Function(fields+';return cfValid;')();
 const valid=Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ').map(x=>s.slice(0,15)+x).find(checkCF);
 const same=[{name:'natural',confidence:95,text:valid},{name:'contrast',confidence:91,text:valid}];
 assert.equal(cf(same,{type:'cf'})[0].value,valid);
 assert.deepEqual(cf(same.slice(0,1),{type:'cf'}),[]);
 assert.deepEqual(cf(same,{type:'du'}),[]);
 assert.deepEqual(await runPass(),['natural','contrast']);
 for(const opts of [{full:true},{diff:true},{low:true}])assert.deepEqual(await runPass(opts),['natural','contrast','bw']);
 const next=new Function(clip(html,'function nextPendingCrop(','function openCorrection(')+';return nextPendingCrop;')();
 const entries=[{manualPending:true},{manualPending:false},{manualPending:true}];
 assert.equal(next(entries,0),2);assert.equal(next(entries,2),0);assert.equal(next([{manualPending:true}],0),-1);assert.equal(next(entries,-1),-1);
 const scratch=new Function('entries','lastRemoved',clip(html,'function releaseEditorScratch(','function closeCorrection(')+';return releaseEditorScratch;');
 const original={width:800,height:500},processed={width:700,height:400},removed={width:600,height:350},temp={width:900,height:600};
 const release=scratch([{original,processed}],{entry:{original:removed}});for(const c of [original,processed,removed,temp])release(c);
 assert.equal(original.width,800);assert.equal(processed.width,700);assert.equal(removed.width,600);assert.equal(temp.width,1);
 assert.ok(html.includes("edit-next').onclick=()=>commitEditor('crop',true)"));
 assert.ok(src.includes('entry.ocrResult=result;'));
 console.log('PASS targeted TD1 agreement, no stale/ambiguous results, early-stop/full OCR, fiscal consensus, next correction and canvas protection');
})().catch(error=>{console.error(error);process.exitCode=1;});
