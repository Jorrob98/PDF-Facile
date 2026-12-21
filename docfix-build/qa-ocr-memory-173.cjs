'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'app/ocr-max.js'),'utf8');
const start=src.indexOf('async function localMultiPass('),end=src.indexOf('function providerLabel(',start);
assert.ok(start>=0&&end>start);
assert.ok(!src.includes('canvasBase64(')&&!src.includes('local.variants'));
assert.ok(src.includes('localMultiPass(entry.processed,current)'));
async function scenario(opts={}){
 let alloc=0,peak=0,total=0,calls=[],released=0,valid=!opts.cancelBefore;
 const source={width:800,height:500};
 function canvas(name){total++;alloc++;peak=Math.max(peak,alloc);let w=800,h=500,freed=false;
  return {name,get width(){return w},set width(v){w=v;if(v===1&&!freed){alloc--;freed=true}},get height(){return h},set height(v){h=v}};
 }
 const fn=new Function('upscale','makeCanvas','window','worker','loadTesseract','recognizeOne','localScore','illuminationRescue','directionalRescue','sleep','releaseWorkerNow','console',src.slice(start,end)+';return localMultiPass;')(
  ()=>canvas('natural'),(c,w,h,f)=>canvas(f.includes('1.95')?'rescue':f.includes('1.34')?'contrast':'bw'),
  {DocFixScanner:{process:c=>opts.alias==='natural'?c:opts.alias==='source'?source:canvas('bw')}},async()=>{if(opts.workerFail)throw Error('worker');if(opts.cancelStartup)valid=false;return {}},async()=>({PSM:{}}),
  async(w,c)=>{calls.push(c.name);if(opts.cancelAfter&&calls.length>=opts.cancelAfter)valid=false;if(opts.error===c.name)throw Error('mock');return {text:c.name,confidence:c.name==='directional-rescue'?92:c.name==='illumination-rescue'&&!opts.directional?90:opts.low?60:95}},
  r=>r.confidence/100,()=>canvas('illumination-rescue'),()=>opts.directional?canvas('directional-rescue'):null,async()=>{},()=>{released++},{warn:()=>{}});
 let result,failed=false;
 try{result=await fn(source,()=>valid);}catch(e){failed=true;}
 assert.equal(failed,!!opts.workerFail);assert.ok(peak<=2);assert.equal(alloc,0);assert.equal(source.width,800);assert.equal(source.height,500);
 return {calls,best:result?.best.name,released,total};
}
(async()=>{
 for(let i=0;i<1000;i++){
  const a=await scenario();assert.deepEqual(a.calls,['natural','contrast','bw']);assert.equal(a.best,'natural');
  const b=await scenario({low:true});assert.deepEqual(b.calls,['natural','contrast','bw','illumination-rescue']);assert.equal(b.best,'illumination-rescue');
  const c=await scenario({low:true,error:'illumination-rescue'});assert.equal(c.calls.at(-1),'rescue');
  const d=await scenario({cancelAfter:1});assert.deepEqual(d.calls,['natural']);assert.equal(d.best,'none');
  const e=await scenario({error:'natural'});assert.equal(e.best,'contrast');
  const f=await scenario({workerFail:true});assert.equal(f.released,1);
  const g=await scenario({low:true,directional:true});assert.equal(g.calls.at(-1),'directional-rescue');assert.equal(g.best,'directional-rescue');
 }
 console.log('PASS 7000 simulated OCR passesets: peak 2 scratch canvases, no leaks, cancellation, fallback, worker failure');
 const early=await scenario({cancelBefore:true}),during=await scenario({cancelStartup:true}),failed=await scenario({workerFail:true});
 for(const r of [early,during,failed]){assert.equal(r.total,0);assert.deepEqual(r.calls,[]);}
 for(const alias of ['source','natural']){const r=await scenario({alias});assert.deepEqual(r.calls,['natural','contrast','bw']);assert.equal(r.total,3);}
 const a=src.indexOf('function makeCanvas('),b=src.indexOf('function upscale(',a);
 const build=new Function('document',src.slice(a,b)+';return makeCanvas;');
 for(const stage of ['getContext','fillRect','drawImage']){
  const c={width:0,height:0,getContext(){if(stage==='getContext')throw Error('mock');return {fillRect(){if(stage==='fillRect')throw Error('mock')},drawImage(){if(stage==='drawImage')throw Error('mock')}}}};
  let threw=false;try{build({createElement:()=>c})({},1200,900)}catch{threw=true}
  assert.equal(threw,true);assert.equal(c.width,1);assert.equal(c.height,1);
 }
 console.log('PASS 8 new OCR canvas allocation, startup cancellation, alias fallback and failed-render cleanup scenarios');
})().catch(e=>{console.error(e);process.exitCode=1;});

 // Verify the exact text worker factory, not an unrelated benchmark worker.
 async function workerSelection(){
  const start=src.indexOf('async function worker(){'),end=src.indexOf('function makeCanvas(',start);
  assert.ok(start>=0&&end>start);
  const calls=[],stopped=[],timers=new Set(),engine={terminate:async()=>{}};
  const T={createWorker:async(...a)=>{calls.push(a);return engine;}};
  const build=new Function('loadTesseract','boundedOcr','startOcrWorker','stopOcrWorker','abs','clearTimeout','setTimeout',
   'let workerPromise=null,workerIdleTimer=null;'+src.slice(start,end)+';return {worker,releaseWorkerNow,scheduleWorkerRelease};');
  const api=build(async()=>T,async f=>f(),async f=>f(),async w=>{if(w)stopped.push(w)},x=>x,id=>timers.delete(id),f=>{timers.add(f);return f;});
  const [a,b]=await Promise.all([api.worker(),api.worker()]);
  assert.equal(a,engine);assert.equal(b,engine);assert.equal(calls.length,1);
  assert.deepEqual(calls[0][0],['ita','eng']);assert.equal(calls[0][1],1);
  assert.equal(calls[0][2].legacyCore,false);assert.equal(calls[0][2].legacyLang,false);assert.equal(calls[0][2].cachePath,'docfix-ita-config-v1-lstm');
  api.scheduleWorkerRelease();assert.equal(timers.size,1);await api.worker();assert.equal(timers.size,0);
  await api.releaseWorkerNow();assert.equal(stopped.length,1);await api.worker();assert.equal(calls.length,2);
  await api.releaseWorkerNow();assert.equal(stopped.length,2);
  assert.ok(src.includes("T.createWorker('eng',1,{legacyCore:true,legacyLang:true"));
  console.log('PASS selective LSTM text worker, concurrent reuse, idle timer cancellation, release and recreation; English permit legacy unchanged');
 }
 workerSelection().catch(e=>{console.error(e);process.exitCode=1;});
