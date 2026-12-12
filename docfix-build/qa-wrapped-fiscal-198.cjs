'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'app/ocr-max.js'),'utf8');
const clip=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i);return src.slice(i,j);};
const f=new Function(clip('function cfValid(','function signals(')+clip('function consensusFiscalFields(','async function analyzeEntry(')+';return {cfValid,fiscalCandidates,wrappedFiscalCandidates,consensusFiscalFields,resolveVerifiedFields};')();
const valid=s=>Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ',c=>s+c).find(f.cfValid);
const base='TSTXXX90A01Z999',map='LMNPQRSTUV',positions=[6,7,9,10,12,13,14];
const p=(name,text,confidence=95)=>({name,text,confidence}),hint={type:'cf'};
let count=0;
for(let mask=0;mask<128;mask++){
 const c=base.split('');positions.forEach((pos,i)=>{if(mask&(1<<i))c[pos]=map[Number(c[pos])];});
 const code=valid(c.join(''));assert.ok(code);
 for(const split of [6,8,9,11,12]){
  const a=code.slice(0,split),b=code.slice(split);
  const x='CODICE FISCALE: '+a+'\n'+b,y='FISCAL CODE / CODICE FISCALE:\n'+a+'\n'+b;
  assert.deepEqual(f.wrappedFiscalCandidates(x),[code]);
  assert.deepEqual(f.wrappedFiscalCandidates(y),[code]);
  assert.deepEqual(f.fiscalCandidates(x),[]);
  assert.equal(f.consensusFiscalFields([p('natural',x),p('contrast',y)],hint)[0].value,code);
  assert.equal(f.consensusFiscalFields([p('natural',code),p('contrast',y)],hint)[0].value,code);
  assert.deepEqual(f.consensusFiscalFields([p('natural',x)],hint),[]);
  count++;
 }
}
const code=valid(base),other=valid('TSTXXX91A01Z999'),wrap=c=>'CODICE FISCALE: '+c.slice(0,6)+'\n'+c.slice(6);
for(const t of [code.slice(0,6)+'\n'+code.slice(6),'NOTA: '+code.slice(0,6)+'\n'+code.slice(6),'CODICE FISCALE: '+code.slice(0,6)+'\n\n'+code.slice(6),'CODICE FISCALE: '+code.slice(0,6)+'\n'+code.slice(6)+' EXTRA','CODICE FISCALE: '+code.slice(0,6)+'\n'+code.slice(6,-1)+(code.endsWith('A')?'B':'A')])assert.deepEqual(f.wrappedFiscalCandidates(t),[]);
for(const results of [[p('natural',wrap(code)),p('natural',wrap(code))],[p('natural',wrap(code)),p('contrast',wrap(code),70)],[p('natural',code),p('contrast',wrap(other))],[p('natural',wrap(code)),p('contrast',wrap(code)),p('bw',wrap(other),40)]])assert.deepEqual(f.consensusFiscalFields(results,hint),[]);
assert.deepEqual(f.consensusFiscalFields([p('natural',wrap(code)),p('contrast',wrap(code))],{type:'du'}),[]);
const fields=[{source:'cf-checksum',value:code},{source:'ocr-label',value:code}],errors=[];
assert.deepEqual(f.resolveVerifiedFields(fields,[p('natural',code),p('contrast',wrap(other),40)],errors),fields.slice(1));assert.equal(errors.length,1);
console.log('PASS '+count+' wrapped-code configurations, 128 omocodia variants, independent-pass confirmation and conflict veto');
