'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'app/ocr-max.js'),'utf8');
const clip=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i);return src.slice(i,j);};
const timers=new Map();let seq=0,created=0,terminated=0;
const clock=(fn,ms)=>{timers.set(++seq,{fn,ms});return seq;};
const clear=id=>timers.delete(id);
const flush=async()=>{for(let i=0;i<60;i++)await Promise.resolve();};
async function fire(ms){
 await flush();const pair=[...timers].find(([,t])=>t.ms===ms);
 assert.ok(pair,'expected pending timer '+ms);timers.delete(pair[0]);pair[1].fn();await flush();
}
const makeWorker=()=>({setParameters:async()=>{},recognize:async()=>({data:{text:'FIXTURE',confidence:99}}),terminate:async()=>{terminated++;}});
const factory=new Function('setTimeout','clearTimeout','loadTesseract','abs',
 'let workerPromise=null,workerIdleTimer=null;'+clip('const OCR_TIMEOUT=','function makeCanvas(')+clip('async function recognizeOne(','// OCR-only rescue')+
 ';return {boundedOcr,startOcrWorker,stopOcrWorker,worker,releaseWorkerNow,recognizeOne};');
const api=factory(clock,clear,async()=>({createWorker:async()=>{created++;return makeWorker();}}),x=>x);
const settle=p=>p.then(value=>({value}),error=>({error:error.message}));
(async()=>{
 assert.equal(await api.boundedOcr(async()=>42,20000),42);
 assert.equal(timers.size,0);
 const stuck=settle(api.boundedOcr(()=>new Promise(()=>{}),20000));
 await fire(20000);assert.equal((await stuck).error,'Tempo massimo OCR locale superato');assert.equal(timers.size,0);
 let resolveLate;
 const late=settle(api.startOcrWorker(()=>new Promise(r=>{resolveLate=r;})));
 await fire(30000);assert.equal((await late).error,'Tempo massimo OCR locale superato');
 const before=terminated;resolveLate(makeWorker());await flush();assert.equal(terminated,before+1);assert.equal(timers.size,0);
 const first=await api.worker();assert.equal(await api.worker(),first);assert.equal(created,1);
 first.recognize=()=>new Promise(()=>{});
 const read=settle(api.recognizeOne(first,{width:800,height:500},'6'));
 await fire(20000);assert.equal((await read).error,'Tempo massimo OCR locale superato');
 await api.releaseWorkerNow();const second=await api.worker();assert.ok(second!==first);assert.equal(created,2);
 assert.equal((await api.recognizeOne(second,{},'6')).text,'FIXTURE');
 await api.releaseWorkerNow();assert.equal(timers.size,0);
 const stop=api.stopOcrWorker({terminate:()=>new Promise(()=>{})});await fire(1500);await stop;assert.equal(timers.size,0);
 // A timeout aborts remaining expensive variants and releases scratch
 // canvases; a later independent document is not skipped.
 let calls=0,releases=0;const originals=[{width:800,height:500},{width:800,height:500}],scratch=[];
 const make=()=>{const c={width:800,height:500};scratch.push(c);return c;};
 const multi=new Function('upscale','makeCanvas','window','worker','loadTesseract','recognizeOne','localScore','illuminationRescue','directionalRescue','sleep','releaseWorkerNow','console',
 clip('async function localMultiPass(','function providerLabel(')+';return localMultiPass;')(
  make,make,{DocFixScanner:{process:make}},async()=>({}),async()=>({PSM:{}}),
  async()=>{if(++calls===1)throw Error('Tempo massimo OCR locale superato');return {text:'FIXTURE',confidence:98};},
  ()=>.95,()=>null,()=>null,async()=>{},async()=>{releases++;},{warn:()=>{}});
 assert.equal((await settle(multi(originals[0]))).error,'Tempo massimo OCR locale superato');
 assert.equal(calls,1);assert.equal(releases,1);
 assert.equal((await multi(originals[1])).best.text,'FIXTURE');assert.equal(calls,4);
 assert.ok(scratch.every(c=>c.width===1&&c.height===1));
 assert.ok(originals.every(c=>c.width===800&&c.height===500));
 console.log('PASS OCR watchdog: hung startup/read/termination, late worker cleanup, fresh worker, aborted pass sequence and next document');
})().catch(error=>{console.error(error);process.exitCode=1;});
