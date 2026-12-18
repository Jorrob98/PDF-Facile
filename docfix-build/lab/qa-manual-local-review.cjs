'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const app=path.join(__dirname,'..','app'),src=fs.readFileSync(path.join(app,'ocr-max.js'),'utf8'),html=fs.readFileSync(path.join(app,'index.html'),'utf8');
const env={};new Function('window',fs.readFileSync(path.join(app,'ocr-local-review.js'),'utf8'))(env);
const i=src.indexOf('async function readLocalReview('),j=src.indexOf('async function analyzeEntry(',i),k=src.indexOf('function enqueue(',j);
assert.ok(i>=0&&j>i&&k>j);
assert.ok(html.indexOf('src="./ocr-local-review.js"')<html.indexOf('src="./ocr-max.js"'));
assert.ok(src.includes('queue.push({entry,force,reviewLocal:reviewLocal===true})')&&src.includes('analyzeEntry(x.entry,x.force,x.reviewLocal)'));
assert.ok(src.includes('enqueueLocalReview(entry)')&&src.includes("alt.value=String(r.localReview.alternative||'')"));
const api=env.DocFixLocalBackgroundReview;
let cases=0;
function fixture(color=false,blank=false){
 const w=160,h=144,d=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let v=220+Math.round(x/16);if(!blank&&x>30&&x<80&&y%12===5)v-=25;d.set([v,v,v,255],(y*w+x)*4)}
 if(color)d.set([230,160,230,255],0);
 return {width:w,height:h,data:d};
}
function setup(opts={}){
 const source=opts.source||fixture(),original=source.data.slice(),state={calls:0,worker:0,release:0,put:0,c:null,current:true};
 const make=(s,w,h)=>{if(opts.alias)return s;if(opts.makeFail)throw Error('make fail');const copy=s.data.slice();const g={getImageData(){return {data:copy}},putImageData(){state.put++}};state.c={width:w,height:h,getContext(){return g}};return state.c};
 const worker=async()=>{state.worker++;if(opts.staleWorker)state.current=false;if(opts.workerFail)throw Error('worker');return {}};
 const recognize=async(w,c,psm,geometry)=>{state.calls++;assert.equal(psm,'11');assert.equal(geometry,false);if(opts.staleRead)state.current=false;if(opts.readFail)throw Error('ocr');return {text:opts.text??'TARGA: ZZO00ZZ',confidence:96}};
 const release=async()=>{state.release++};
 const f=new Function('window','makeCanvas','worker','recognizeOne','releaseWorkerNow',src.slice(i,j)+';return readLocalReview;')(opts.noApi?{}:env,make,worker,recognize,release);
 return {source,original,state,run:()=>f(source,opts.primary??'TARGA: ZZ000ZZ',()=>state.current)};
}
async function run(){
 for(const [opts,status,review,calls,releases] of [
  [{},'conflicting-reading',true,1,0],
  [{text:'TARGA: ZZ000ZZ'},'same-reading',false,1,0],
  [{primary:''},'unverified-recovery',true,1,0],
  [{text:''},'no-alternative',false,1,0],
  [{source:fixture(true)},'not-applicable',false,0,0],
  [{source:fixture(false,true)},'not-applicable',false,0,0],
  [{alias:true},'not-applicable',false,0,0],
  [{noApi:true},'unavailable',false,0,0],
  [{makeFail:true},'failed',false,0,0],
  [{workerFail:true},'failed',false,0,1],
  [{readFail:true},'failed',false,1,1],
  [{staleWorker:true},'cancelled',false,0,0],
  [{staleRead:true},'cancelled',false,1,0]
 ]){
  const t=setup(opts),r=await t.run();assert.equal(r.status,status);assert.equal(r.review,review);assert.equal(r.consensusVotes,0);assert.equal(t.state.calls,calls);assert.equal(t.state.release,releases);assert.deepEqual(t.source.data,t.original);if(t.state.c)assert.equal(t.state.c.width,1);assert.equal(t.source.width,160);assert.equal(t.source.height,144);cases++;
 }
 // Execute the actual analyzeEntry function using controlled primary OCR results.
 // The complete primary result and its votes must not depend on the alternate.
 async function integrated(reviewLocal){
  const entry={processed:{width:160,height:144},ocrRevision:0},results=[{text:'TARGA: ZZ000ZZ',confidence:95,score:.9,name:'natural'}],seen=[];
  const primary={best:results[0],results};
  const dependencies={
   host:()=>({indexOf:()=>0}),repaint:()=>{},localMultiPass:async()=>primary,probePermit:async()=>null,clamp:(v,a,b)=>Math.max(a,Math.min(b,v)),
   signals:()=>({plates:['ZZ000ZZ']}),mergeDisplayFields:(a,b)=>a.concat(b),labeledFields:()=>[],classifyDocument:()=>({type:'vehicle'}),
   validatedFields:()=>[{name:'Targa',value:'ZZ000ZZ'}],consensusFiscalFields:(r)=>{seen.push(r);return []},recoverTd1Zone:async()=>null,
   td1Fields:()=>[],resolveVerifiedFields:(f,r)=>{seen.push(r);return f},reconcileBusinessFields:(f,r)=>{seen.push(r);return f},
   pairingEvidence:(r)=>{seen.push(r);return {id:'ZZ000ZZ'}},
   readLocalReview:async(s,p)=>({status:'conflicting-reading',review:true,alternative:'TARGA: ZZO00ZZ',consensusVotes:0}),
   console:{error(){}}
  };
  const fn=new Function(...Object.keys(dependencies),src.slice(j,k)+';return analyzeEntry;')(...Object.values(dependencies));
  await fn(entry,false,reviewLocal);
  assert.equal(entry.ocrState,'ready');assert.ok(seen.every(r=>r===results&&r.length===1));assert.equal(results[0].text,'TARGA: ZZ000ZZ');
  return entry.ocrResult;
 }
 const primary=await integrated(false),withReview=await integrated(true);
 assert.equal(withReview.localReview.alternative,'TARGA: ZZO00ZZ');assert.equal(withReview.localReview.consensusVotes,0);delete withReview.localReview;
 assert.deepEqual(withReview,primary);cases++;
 console.log('PASS '+cases+' manual review integration cases; primary OCR and consensus unchanged');
}
run().catch(e=>{console.error(e);process.exitCode=1});
