'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'app/ocr-max.js'),'utf8');
const clip=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i);return src.slice(i,j);};
const check=s=>String([...s].reduce((n,c,i)=>n+(c==='<'?0:/\d/.test(c)?Number(c):c.charCodeAt(0)-55)*[7,3,1][i%3],0)%10);
function mrz(n,code='I<'){
 const a=code+'ITA'+n+check(n)+'<'.repeat(15),pre='900101'+check('900101')+'M301231'+check('301231')+'ITA'+'<'.repeat(11);
 return [a,pre+check(a.slice(5)+pre.slice(0,7)+pre.slice(8,15)+pre.slice(18,29)),'TEST<<ESEMPIO'.padEnd(30,'<')].join('\n');
}
const code=clip('function cfValid(','function signals(')+clip('async function recoverTd1Zone(','async function analyzeEntry(');
const m=mrz('XX1234567'),alt=mrz('YY7654321'),permit=mrz('AA1234567','CR'),p=(name,text,confidence=95)=>({name,text,confidence});
async function run(results,{best='',hint={type:'cie',side:'retro'},readText=m,entry={},active=true}={}){
 let calls=0;const owned=[],original={width:1600,height:1000};
 const api=new Function('permitZone','worker','recognizeOne',code+';return {recoverTd1Zone,validatedTD1,resolveVerifiedFields};')(
  ()=>{const c={width:100,height:100};owned.push(c);return c;},async()=>({}),async()=>{throw Error('unexpected worker');});
 const value=await api.recoverTd1Zone({processed:original,cropVerified:true,...entry},{best:{text:best},results},hint,()=>active,async()=>{calls++;return {text:readText,confidence:95};});
 assert.ok(owned.every(c=>c.width===1&&c.height===1));assert.equal(original.width,1600);
 return {value,calls,api};
}
(async()=>{
 let r=await run([p('natural',m),p('contrast',m)]);assert.equal(r.value.number,'XX1234567');assert.equal(r.calls,0);
 r=await run([p('natural',m),p('natural',m)]);assert.equal(r.calls,2);
 r=await run([p('natural',m,70),p('contrast',m)]);assert.equal(r.calls,2);
 r=await run([p('natural',m),p('contrast',m+'\n'+alt,40)]);assert.equal(r.value,null);assert.equal(r.calls,0);
 r=await run([p('natural',m+'\n'+alt)]);assert.equal(r.value,null);assert.equal(r.calls,0);
 r=await run([p('natural',m),p('contrast',alt)]);assert.equal(r.value,null);assert.equal(r.calls,0);
 r=await run([p('natural',m)],{best:m+'\n'+alt});assert.equal(r.calls,0);assert.equal(r.value,null);
 r=await run([p('natural',permit),p('contrast',permit)],{hint:{type:'permit',side:'retro'}});assert.equal(r.value.number,'AA1234567');assert.equal(r.calls,0);
 for(const opts of [{active:false},{entry:{cropVerified:false}},{hint:{type:'du',side:'retro'}}]){r=await run([p('natural',m),p('contrast',m)],opts);assert.equal(r.value,null);assert.equal(r.calls,0);}
 const api=r.api;assert.equal(api.validatedTD1(m+'\n'+alt),null);assert.equal(api.validatedTD1(m+'\n'+alt,true).length,2);assert.equal(api.validatedTD1(m+'\n'+m,true).length,1);
 const fields=[{source:'mrz-check-digits',value:'XX1234567'},{source:'ocr-label',value:'XX1234567'}],errors=[];
 assert.deepEqual(api.resolveVerifiedFields(fields,[p('natural',m+'\n'+alt)],errors),fields.slice(1));assert.equal(errors.length,1);
 console.log('PASS MRZ independent consensus, ambiguous-pass veto, permit support, zone avoidance, raw field retention');
})().catch(error=>{console.error(error);process.exitCode=1;});
