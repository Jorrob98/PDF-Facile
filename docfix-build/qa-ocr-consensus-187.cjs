'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'app/ocr-max.js'),'utf8');
const clip=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i);return src.slice(i,j);};
const f=new Function(clip('function cfValid(','function td1Check(')+clip('function businessFields(','function validatedFields(')+';return {cfValid,fiscalCandidates,businessFields,reconcileBusinessFields};')();
const p=(name,text,confidence=95)=>({name,text,confidence});
const run=(fields,results)=>{const errors=[];const out=f.reconcileBusinessFields(fields,results,errors);return {out,errors};};
const original=f.businessFields('VENDITORE: ESEMPIO A\nACQUIRENTE: ESEMPIO B');
let r=run(original,[p('natural','VENDITORE: ESEMPIO A'),p('contrast','CEDENTE: ESEMPIO C')]);
assert.deepEqual(r.out,[original[1]]);assert.equal(r.errors.length,1);
r=run([], [p('natural','RAGIONE SOCIALE: ESEMPIO SRL'),p('contrast','DENOMINAZIONE SOCIALE: esempio   srl')]);
assert.equal(r.out.length,1);assert.equal(r.errors.length,0);
assert.deepEqual(run([], [p('natural','VENDITORE: ESEMPIO A'),p('natural','CEDENTE: ESEMPIO A')]).out,[]);
assert.deepEqual(run([], [p('natural','VENDITORE: ESEMPIO A'),p('contrast','CEDENTE: ESEMPIO A',50)]).out,[]);
assert.deepEqual(run(original,[p('natural','VENDITORE: ESEMPIO A\nCEDENTE: ESEMPIO C')]).out,[original[1]]);
assert.deepEqual(run(original,[p('natural','VENDITORE: ESEMPIO A'),p('contrast','CEDENTE: esempio   a')]).out,original);
assert.deepEqual(run([], [p('natural','ESEMPIO A'),p('contrast','ESEMPIO A')]).out,[]);
assert.deepEqual(f.businessFields('VENDITORE: ESEMPIO A\nCEDENTE: ESEMPIO C'),[]);
const code=Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ',c=>'TSTXXX90A01Z999'+c).find(f.cfValid);
assert.ok(code);
const split=code.slice(0,6)+' '+code.slice(6);
for(const label of ['CODICE FISCALE / FISCAL CODE:','FISCAL CODE / CODICE FISCALE:']){
 assert.deepEqual(f.fiscalCandidates(label+' '+split),[code]);
 assert.deepEqual(f.fiscalCandidates(label+'\n'+split),[code]);
}
assert.deepEqual(f.fiscalCandidates('NOTA '+split),[]);
assert.ok(src.includes('result.structuredFields=reconcileBusinessFields('));
console.log('PASS explicit role conflicts, independent agreement, low-confidence veto on promotion, bilingual fiscal labels and checksum');
