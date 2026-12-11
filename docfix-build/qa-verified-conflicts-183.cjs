'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'app/ocr-max.js'),'utf8');
const clip=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i);return src.slice(i,j);};
const f=new Function(clip('function cfValid(','function signals(')+clip('function resolveVerifiedFields(','async function analyzeEntry(')+';return {cfValid,validatedTD1,resolveVerifiedFields};')();
const valid=s=>Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ',c=>s+c).find(f.cfValid);
const cf=valid('TSTXXX90A01Z999'),other=valid('TSTXXX91A01Z999');assert.ok(cf&&other&&cf!==other);
const check=s=>String([...s].reduce((n,c,i)=>n+(c==='<'?0:/\d/.test(c)?Number(c):c.charCodeAt(0)-55)*[7,3,1][i%3],0)%10);
function mrz(n){
 const a='I<ITA'+n+check(n)+'<'.repeat(15),pre='900101'+check('900101')+'M301231'+check('301231')+'ITA'+'<'.repeat(11);
 return [a,pre+check(a.slice(5)+pre.slice(0,7)+pre.slice(8,15)+pre.slice(18,29)),'TEST<<ESEMPIO'.padEnd(30,'<')].join('\n');
}
const m=mrz('XX1234567'),alt=mrz('YY7654321');
const fields=[{name:'Codice fiscale (controllo formale)',value:cf,source:'cf-checksum'},{name:'Codice fiscale (controllo formale)',value:cf,source:'cf-consensus'},{name:'Numero documento (MRZ verificata)',value:'XX1234567',source:'mrz-check-digits'},{name:'Codice fiscale',value:cf,source:'ocr-label'}];
const run=(texts,zone=null)=>{const errors=[];const out=f.resolveVerifiedFields(fields,texts.map(text=>({text})),errors,zone);return {out,errors};};
assert.deepEqual(run([cf+'\n'+m,cf+'\n'+m]),{out:fields,errors:[]});
const c=run([cf+'\n'+m,other+'\n'+m]);assert.deepEqual(c.out,fields.slice(2));assert.equal(c.errors.length,1);
const d=run([cf+'\n'+m,cf+'\n'+alt]);assert.deepEqual(d.out,[fields[0],fields[1],fields[3]]);assert.equal(d.errors.length,1);
const both=run([cf+'\n'+m,other+'\n'+alt]);assert.deepEqual(both.out,[fields[3]]);assert.equal(both.errors.length,2);
assert.deepEqual(run([cf+'\n'+m],f.validatedTD1(alt)).out,[fields[0],fields[1],fields[3]]);
assert.deepEqual(run([cf+'\n'+m],f.validatedTD1(m)).out,fields);
assert.equal(fields.length,4);assert.ok(src.includes('result.structuredFields=resolveVerifiedFields('));
console.log('PASS checksum-valid OCR conflicts retain raw fields and remove verified labels');
