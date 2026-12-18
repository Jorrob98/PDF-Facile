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

// New evidence from the saved 36-fixture benchmark: matching high-confidence
// labels without values must be flagged, not treated as independent proof.
const more=[
 ['ACQUI','ACQUI','incomplete-field',true,null],
 ['CODICE','CODICE','incomplete-field',true,null],
 ['CODICE FISCALE:','CODICE FISCALE:','incomplete-field',true,null],
 ['PATENTE','', 'incomplete-field',true,null],
 ['LIBRETTO','LIBRETTO','incomplete-field',true,null],
 ['DATA','DATA','incomplete-field',true,null],
 ['NOME: ESEMPIO','NOME: ESEMPIO','same-reading',false,null],
 ['TARGA: ZZ000ZZ','TARGA: ZZ000ZZ','same-reading',false,null],
 ['CODICE','CODICE FISCALE: ESEMPIO','conflicting-reading',true,'CODICE FISCALE: ESEMPIO'],
 ['AB','AB','same-reading',false,null]
];
const fs=require('node:fs'),path=require('node:path');
const browser={};new Function('window',fs.readFileSync(path.join(__dirname,'..','app','ocr-local-review.js'),'utf8'))(browser);
const appGuard=browser.DocFixLocalBackgroundReview.reviewLocalCandidate;
for(const [p,a,status,review,alternative] of more){
 const r=f(p,a);assert.equal(r.status,status);assert.equal(r.review,review);assert.equal(r.alternative,alternative);assert.equal(r.consensusVotes,0);assert.equal(r.text,p);assert.deepEqual(appGuard(p,a),r);
}
for(const [p,a] of cases)assert.deepEqual(appGuard(p,a),f(p,a));
console.log('PASS '+more.length+' incomplete-field cases and browser/lab parity');
