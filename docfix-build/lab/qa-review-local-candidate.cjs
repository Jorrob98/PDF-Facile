'use strict';
const assert=require('node:assert/strict');
const {reviewLocalCandidate:f}=require('./review-local-candidate.cjs');
const cases=[
 ['TARGA: ZZ000ZZ','TARGA: ZZO00ZZ','conflicting-reading',true],
 ['TARGA: ZZ000ZZ','TARGA: ZZ000ZZ','same-reading',false],
 ['CF: ABCDEF00A00A000A','CF: ABCDEF00A00A000O','conflicting-reading',true],
 ['TELAIO: ABC123456789','TELAIO: ABC123456788','conflicting-reading',true],
 ['DATA: 18/12/2026','DATA: 18/12/2028','conflicting-reading',true],
 ['VENDITORE: ESEMPIO ALFA','VENDITORE: ESEMPIO BETA','conflicting-reading',true],
 ['','NOME: ESEMPIO','unverified-recovery',true],
 ['TARGA: ZZ000ZZ','','no-alternative',false],
 ['A  B','A\nB','same-reading',false],
 ['É','E\u0301','same-reading',false],
 [null,null,'no-alternative',false],
 ['A','a','conflicting-reading',true]
];
for(const [p,a,status,review] of cases){
 const r=f(p,a),norm=s=>typeof s==='string'?s.normalize('NFC').replace(/\s+/g,' ').trim():'';
 assert.equal(r.text,norm(p));assert.equal(r.status,status);assert.equal(r.review,review);assert.equal(r.consensusVotes,0);assert.equal(r.alternative,review?norm(a):null);
}
console.log('PASS '+cases.length+' review-only guard cases; no primary replacement or additional consensus votes');
