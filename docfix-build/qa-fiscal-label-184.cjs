'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'app/ocr-max.js'),'utf8');
const i=src.indexOf('function cfValid('),j=src.indexOf('function td1Check(',i);assert.ok(i>=0&&j>i);
const {cfValid,fiscalCandidates}=new Function(src.slice(i,j)+';return {cfValid,fiscalCandidates};')();
const valid=base=>Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ',c=>base+c).find(cfValid);
const cf=valid('TSTXXX90A01Z999'),other=valid('TSTXXX91A01Z999');assert.ok(cf&&other);
const split=cf.slice(0,6)+' '+cf.slice(6,11)+' '+cf.slice(11);
for(const label of ['CODICE FISCALE','CODICE FISCALE:','FISCAL CODE -',' codice  fiscale ']){
 assert.deepEqual(fiscalCandidates(label+'\n'+split),[cf]);
 assert.deepEqual(fiscalCandidates(label+' '+split),[cf]);
}
assert.deepEqual(fiscalCandidates(split),[]);
assert.deepEqual(fiscalCandidates('CODICE FISCALE\n\n'+split),[]);
assert.deepEqual(fiscalCandidates('CODICE FISCALE\nCOGNOME TEST\n'+split),[]);
assert.deepEqual(fiscalCandidates('CODICE FISCALE\n'+split+' / NOTE'),[]);
assert.deepEqual(fiscalCandidates('CODICE FISCALE\n'+split.slice(0,-1)+(cf.endsWith('A')?'B':'A')),[]);
assert.deepEqual(fiscalCandidates('CODICE FISCALE\n'+split+'\n'+other),[other,cf]);
console.log('PASS labelled next-line fiscal recovery, checksum, unrelated and conflicting value handling');
