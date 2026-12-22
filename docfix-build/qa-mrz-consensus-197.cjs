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

 // Three synthetic MRZ-like text rows; barcode above, no hidden identity data.
 const rows=new Function(clip('function mrzRowRects(','function detectMrzRows(')+';return mrzRowRects;')();
 function bands(mode){
  const w=640,h=400,d=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const line=[284,316,348].some((a,i)=>!(mode==='missing'&&i===1)&&y>=a&&y<a+18);
   const bar=y>=237&&y<252;
   const ink=(line||bar)&&x%18<7&&x>30&&x<610;
   const v=ink?35:220,i=(y*w+x)*4;d.set([v,v,v,255],i);
  }
  return d;
 }
 const rects=rows(bands('ok'),640,400);assert.equal(rects?.length,3);assert.equal(rows(bands('missing'),640,400),null);
 async function rowRead(){
  const original={width:640,height:400},made=[];
  const parse=new Function('permitZone',clip('function cfValid(','function signals(')+clip('async function readMrzRows(','async function recoverTd1Zone(')+';return readMrzRows;')(()=>{const c={width:100,height:50};made.push(c);return c;});
  for(const mode of ['ok','conflict','short','low','cancel']){
   let calls=0,active=true;
   const value=await parse(original,rects,()=>active,async()=>{
    const i=calls++%3,variant=calls>3&&mode==='conflict'?alt:m;
    if(mode==='cancel'&&calls===3)active=false;
    return {text:mode==='short'&&calls===2?'BAD':variant.split('\n')[i],confidence:mode==='low'&&calls===2?74:95};
   });
   assert.equal(value?.number??null,mode==='ok'?'XX1234567':null);
   assert.ok(made.every(c=>c.width===1&&c.height===1));
   assert.equal(original.width,640);
  }
  console.log('PASS MRZ row detection, missing-row veto, double-read consensus, disagreement, low confidence and cancellation');
 }
 rowRead().catch(e=>{console.error(e);process.exitCode=1;});

 // Raw-line retry is bounded, does not repair characters, and cannot
 // override a valid-length disagreement or low confidence.
 async function rawLineCases(){
  const source={width:640,height:400},made=[];
  const parse=new Function('permitZone',clip('function cfValid(','function signals(')+clip('async function readMrzRows(','async function recoverTd1Zone(')+';return readMrzRows;')(()=>{const c={width:100,height:50};made.push(c);return c;});
  for(const mode of ['retry','malformed-both','low-retry','valid-low','conflict','cancel']){
   let row=0,attempts=[],active=true;
   const result=await parse(source,rects,()=>active,async(zone,threshold,psm)=>{
    attempts.push(psm);
    const line=(threshold&&mode==='conflict'?alt:m).split('\n')[row%3];
    if(psm==='7'&&['retry','malformed-both','low-retry','cancel'].includes(mode)){
     if(mode==='cancel')active=false;
     return {text:line+'<<<',confidence:95};
    }
    if(psm==='13'&&mode==='malformed-both')return {text:'BAD',confidence:99};
    row++;
    return {text:line,confidence:mode==='low-retry'||mode==='valid-low'?74:95};
   },{rawLineRetry:true});
   assert.equal(result?.number??null,mode==='retry'?'XX1234567':null);
   assert.ok(attempts.length<=12);
   if(mode==='retry')assert.equal(attempts.length,12);
   if(['valid-low','conflict','cancel'].includes(mode))assert.ok(!attempts.includes('13'));
   assert.ok(made.every(c=>c.width===1&&c.height===1));
  }
  console.log('PASS 6 raw-line MRZ retry cases: strict checksums, bounded retries, no conflict override');
 }
 rawLineCases().catch(e=>{console.error(e);process.exitCode=1;});

 // Name and sex are not covered by the TD1 composite checksum.
 // Check exact normalized records, preserve disagreements from zone reads,
 // and do not stop after the first malformed zone pass.
 async function exactRecordCases(){
  const differentlyNamed=m.replace('TEST<<ESEMPIO','FEST<<ESEMPIO'),differentSex=m.replace('M301231','F301231');
  let reads=0;
  const owned=[],source={width:1600,height:1000};
  const api=new Function('permitZone','worker','recognizeOne',code+';return {recoverTd1Zone,validatedTD1,resolveVerifiedFields};')(
   ()=>{const c={width:100,height:100};owned.push(c);return c;},async()=>({}),async()=>{throw Error('unexpected worker');});
  for(const other of [differentlyNamed,differentSex]){
   assert.ok(api.validatedTD1(other));
   assert.equal(api.validatedTD1(m+'\n'+other),null);
   assert.equal(api.validatedTD1(m+'\n'+other,true).length,2);
   assert.equal(api.validatedTD1(m+'\n'+m,true).length,1);
   const fields=[{source:'mrz-check-digits',value:'XX1234567'},{source:'ocr-label',value:'FACSIMILE'}],errors=[];
   assert.deepEqual(api.resolveVerifiedFields(fields,[p('natural',m),p('contrast',other)],errors),fields.slice(1));assert.equal(errors.length,1);
  }
  for(const mode of ['first-invalid','zone-conflict','local-conflict','duplicate-name']){
   reads=0;const ev=new Map(),errors=[];
   const local=mode==='local-conflict'?[p('natural',m)]:mode==='duplicate-name'?[p('natural',m),p(' natural ',m)]:[];
   const val=await api.recoverTd1Zone({processed:source,cropVerified:true},{best:{text:''},results:local},{type:'cie',side:'retro'},()=>true,
    async()=>{reads++;return {text:mode==='first-invalid'&&reads===1?'MALFORMED':mode==='zone-conflict'&&reads===2?differentlyNamed:mode==='local-conflict'?differentlyNamed:m,confidence:95};},ev);
   assert.equal(reads,mode==='local-conflict'?1:2);
   assert.equal(val?.number??null,mode==='duplicate-name'?'XX1234567':null);
   if(mode==='zone-conflict'||mode==='local-conflict'){
    assert.deepEqual(api.resolveVerifiedFields([{source:'mrz-check-digits',value:'XX1234567'}],local,errors,null,ev),[]);assert.equal(errors.length,1);
   }
   if(mode==='first-invalid')assert.equal(ev.size,1);
  }
  assert.ok(owned.every(c=>c.width===1&&c.height===1));assert.equal(source.width,1600);
  assert.ok(src.includes("result.pairingEvidence=null;result.photoPairEvidence=null;"));
  console.log('PASS exact MRZ records: unchecked name/sex disagreements, second zone read retained, duplicate names not independent, conflict veto');
 }
 exactRecordCases().catch(e=>{console.error(e);process.exitCode=1;});

 async function rowConflictEvidence(){
  const ev=new Map(),source={width:640,height:400},made=[];
  const parse=new Function('permitZone',clip('function cfValid(','function signals(')+clip('async function readMrzRows(','async function recoverTd1Zone(')+';return readMrzRows;')(()=>{const c={width:100,height:50};made.push(c);return c;});
  let row=0;
  const r=await parse(source,rects,()=>true,async(c,threshold)=>({text:(threshold?m.replace('TEST<<ESEMPIO','FEST<<ESEMPIO'):m).split('\n')[row++%3],confidence:95}),{evidence:ev});
  assert.equal(r,null);assert.equal(ev.size,2);assert.equal(row,6);
  assert.ok(made.every(c=>c.width===1&&c.height===1));
  assert.equal(source.width,640);
  console.log('PASS row-level conflicting valid MRZ records retained for final veto');
 }
 rowConflictEvidence().catch(e=>{console.error(e);process.exitCode=1;});
