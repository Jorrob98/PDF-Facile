'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'app/stability.js'),'utf8');
const a=src.indexOf(' let updateInFlight=false;'),b=src.indexOf(" window.addEventListener('error'",a);
assert.ok(a>=0&&b>a);
(async()=>{
 let active=false,modal=false,toasts=[],installCount=0,mode='error',checkResolve=null;
 const button=()=>({hidden:false,disabled:false,textContent:'',title:'',dataset:{},classList:{remove(){},add(){}}});
 const document={body:{classList:{contains:()=>active}},querySelector:()=>modal?{remove(){modal=false}}:null};
 const window={DocFixUpdater:{check:async()=>mode==='delay'?new Promise(r=>checkResolve=r):({ok:true,available:mode!=='none',latest:'1.9.71'}),install:async()=>{installCount++;return mode==='error'?{ok:false,error:'network'}:{ok:true,available:true,launching:true}}}};
 const f=new Function('window','document','toast','openUpdateProgress','progressView','console','setTimeout',src.slice(a,b)+';return {handleUpdate,refreshUpdateButton};')(window,document,x=>toasts.push(x),()=>{modal=true},()=>({update(){},error(){}}),{error(){},warn(){}},fn=>fn());
 active=true;await f.handleUpdate(button());assert.ok(installCount===0&&toasts.length===1);
 active=false;const err=button();await f.handleUpdate(err);assert.ok(!modal&&!err.hidden&&!err.disabled&&installCount===1);
 mode='none';const no=button();await f.handleUpdate(no);assert.ok(!no.disabled&&no.textContent.includes('Nessun aggiornamento'));
 mode='delay';const wait=button(),first=f.handleUpdate(wait);await f.handleUpdate(button());assert.ok(checkResolve);active=true;checkResolve({ok:true,available:true,latest:'1.9.71'});await first;assert.ok(installCount===1&&!wait.disabled&&!modal);
 mode='success';active=false;const ok=button();await f.handleUpdate(ok);await f.refreshUpdateButton(ok);await f.handleUpdate(button());assert.ok(installCount===2&&modal&&ok.hidden);
 console.log('PASS: active practice, failed-update modal cleanup, no-update state, racing practice and duplicate install guard');
})().catch(e=>{console.error(e);process.exitCode=1;});
