'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'..','app','ocr-max.js'),'utf8');
const i=src.indexOf('function localReviewCurrent('),j=src.indexOf('// Pair suggestions',i);assert.ok(i>=0&&j>i);
const cut=src.slice(i,j);
function setup(){
 let entry={processed:{width:160,height:144},ocrRevision:2,ocrState:'ready',ocrError:'',ocrResult:{provider:'tesseract',text:'TARGA: ZZ000ZZ',signals:{plates:['ZZ000ZZ']},structuredFields:[{name:'Targa',value:'ZZ000ZZ'}],candidates:[{text:'TARGA: ZZ000ZZ'}]}};
 let present=true,primaryCalls=0,pairCalls=0,reviewCalls=0,releaseCalls=0;
 let action=async()=>({status:'conflicting-reading',review:true,alternative:'TARGA: ZZO00ZZ',consensusVotes:99,signals:{plates:['ZZO00ZZ']},confidence:94});
 const deps={host:()=>({indexOf:e=>present&&e===entry?0:-1,isBusy:()=>false,onOcrComplete:()=>pairCalls++}),repaint:()=>{},readLocalReview:async(...a)=>{reviewCalls++;return action(...a)},analyzeEntry:async()=>{primaryCalls++},sleep:async()=>{},scheduleWorkerRelease:()=>releaseCalls++,console:{warn(){},error(){}}};
 const fn=new Function(...Object.keys(deps),'let queue=[],queuedEntries=new Set(),running=false;\n'+cut+'\nreturn {enqueueLocalReview,reviewExistingEntry,enqueue,drain};')(...Object.values(deps));
 return {entry,fn,job:()=>({snapshot:entry.ocrResult,source:entry.processed,revision:entry.ocrRevision}),setAction:f=>action=f,remove:()=>present=false,counts:()=>({primaryCalls,pairCalls,reviewCalls,releaseCalls})};
}
async function run(){
 let count=0;
 for(const type of ['conflict','same','fail','stale-revision','stale-source','stale-result','removed','empty-primary','bad-state']){
  const t=setup(),e=t.entry;
  if(type==='empty-primary')e.ocrResult.text='';
  if(type==='bad-state')e.ocrState='bad';
  const original=e.ocrResult,oldState=e.ocrState,job=t.job();
  if(type==='same')t.setAction(async()=>({status:'same-reading',review:false,alternative:null,consensusVotes:0}));
  if(type==='fail')t.setAction(async()=>{throw Error('test failure')});
  if(type==='stale-revision')t.setAction(async()=>{e.ocrRevision++;return {status:'same-reading'}});
  if(type==='stale-source')t.setAction(async()=>{e.processed={width:200,height:200};return {status:'same-reading'}});
  if(type==='stale-result')t.setAction(async()=>{e.ocrResult={text:'NEW PRIMARY'};e.ocrState='ready';return {status:'same-reading'}});
  if(type==='removed')t.setAction(async()=>{t.remove();return {status:'same-reading'}});
  const done=await t.fn.reviewExistingEntry(e,job),stale=['stale-revision','stale-source','stale-result','removed'].includes(type);
  assert.equal(done,!stale);
  if(!stale){assert.equal(e.ocrState,oldState);const {localReview,...rest}=e.ocrResult;assert.deepEqual(rest,original);assert.equal(localReview.consensusVotes,0);assert.equal(localReview.status,type==='fail'?'failed':type==='same'?'same-reading':'conflicting-reading');assert.equal(localReview.signals,undefined);}
  else if(type==='stale-result')assert.equal(e.ocrResult.text,'NEW PRIMARY');
  else {assert.equal(e.ocrResult,original);if(type!=='removed')assert.equal(e.ocrState,'queued');}
  assert.equal(t.counts().primaryCalls,0);assert.equal(t.counts().pairCalls,0);count++;
 }
 const incomplete=setup();incomplete.entry.ocrResult.text='CODICE';
 const originalIncomplete=incomplete.entry.ocrResult;
 incomplete.setAction(async()=>({status:'incomplete-field',review:true,alternative:null,consensusVotes:0,confidence:95}));
 assert.equal(await incomplete.fn.reviewExistingEntry(incomplete.entry,incomplete.job()),true);
 const {localReview:warning,...unchanged}=incomplete.entry.ocrResult;
 assert.deepEqual(unchanged,originalIncomplete);assert.equal(warning.status,'incomplete-field');assert.equal(warning.review,true);assert.equal(warning.alternative,null);assert.equal(warning.consensusVotes,0);
 assert.equal(incomplete.counts().primaryCalls,0);assert.equal(incomplete.counts().pairCalls,0);count++;
 const t=setup();assert.equal(t.fn.enqueueLocalReview(t.entry),true);assert.equal(t.fn.enqueueLocalReview(t.entry),false);
 for(let i=0;i<32&&!t.counts().releaseCalls;i++)await Promise.resolve();
 assert.equal(t.entry.ocrState,'ready');assert.equal(t.entry.ocrResult.localReview.consensusVotes,0);assert.deepEqual(t.counts(),{primaryCalls:0,pairCalls:0,reviewCalls:1,releaseCalls:1});count++;
 const p=setup();p.entry.ocrResult.provider='pdf-text';assert.equal(p.fn.enqueueLocalReview(p.entry),false);assert.equal(p.counts().reviewCalls,0);count++;
 assert.ok(src.includes("if(reviewButton)reviewButton.onclick=()=>{if(enqueueLocalReview(entry))wrap.remove();};"));count++;
 assert.ok(src.includes("r.localReview.review&&r.localReview.alternative?"));count++;
 console.log('PASS '+count+' review-only queue, cancellation and primary preservation cases');
}
run().catch(e=>{console.error(e);process.exitCode=1});
