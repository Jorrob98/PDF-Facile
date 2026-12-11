'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'app/ocr-max.js'),'utf8');
const clip=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i);return src.slice(i,j);};
const f=new Function(clip('function cfValid(','function localScore(')+';return {cfValid,fiscalCandidates,signals,validatedTD1,businessFields,validatedFields};')();
const odd='BAFHJNPRTVCESULDGIMOQKWZYX';
const odds={0:1,1:0,2:5,3:7,4:9,5:13,6:15,7:17,8:19,9:21};
const oddLetters=[1,0,5,7,9,13,15,17,19,21,2,4,18,20,11,3,6,8,12,14,16,10,22,25,24,23];
function fiscal15(s){let sum=0;for(let i=0;i<15;i++){let c=s[i],n=Number(c),digit=/\d/.test(c);sum+=i%2?(digit?n:c.charCodeAt(0)-65):(digit?odds[c]:oddLetters[c.charCodeAt(0)-65]);}return s+String.fromCharCode(65+sum%26);}
const base='TSTXXX90A01Z999',map='LMNPQRSTUV',positions=[6,7,9,10,12,13,14];
for(let mask=0;mask<128;mask++){
 const c=base.split('');positions.forEach((p,i)=>{if(mask&(1<<i))c[p]=map[Number(c[p])];});
 const code=fiscal15(c.join(''));assert.ok(f.cfValid(code));assert.deepEqual(f.fiscalCandidates('CODICE FISCALE: '+code.slice(0,6)+' '+code.slice(6)),[code]);
 assert.deepEqual(f.signals(code).cfs,[code]);assert.equal(f.cfValid(code.slice(0,-1)+(code.endsWith('A')?'B':'A')),false);
}
assert.deepEqual(f.fiscalCandidates(base.slice(0,6)+' '+fiscal15(base).slice(6)),[]);
const check=s=>String([...s].reduce((n,c,i)=>n+(c==='<'?0:/\d/.test(c)?Number(c):c.charCodeAt(0)-55)*[7,3,1][i%3],0)%10);
function mrz(number='XX1234567',birth='900101',expiry='301231'){
 const a='I<ITA'+number+check(number)+'<'.repeat(15),pre=birth+check(birth)+'M'+expiry+check(expiry)+'ITA'+'<'.repeat(11);
 const b=pre+check(a.slice(5)+pre.slice(0,7)+pre.slice(8,15)+pre.slice(18,29));
 return [a,b,'TEST<<ESEMPIO'.padEnd(30,'<')].join('\n');
}
const m=mrz();assert.deepEqual(f.validatedTD1(m),{number:'XX1234567',birth:'900101',expiry:'301231',issuer:'ITA',documentCode:'I<'});
for(const p of [5,14,31,37,39,45,60]){const v=m.split('');v[p]=v[p]==='0'?'1':'0';assert.equal(f.validatedTD1(v.join('')),null);}
assert.equal(f.validatedTD1(mrz('XX1234567','901331')),null);
assert.equal(f.validatedTD1(m+'\n'+mrz('YY7654321')),null);
assert.ok(f.validatedFields(m,{type:'id-td1'}).some(x=>x.value==='XX1234567'));
assert.ok(!f.validatedFields(m,{type:'du'}).some(x=>x.source==='mrz-check-digits'));
assert.deepEqual(f.businessFields('VENDITORE: ESEMPIO A\nACQUIRENTE: ESEMPIO B\nDENOMINAZIONE COMMERCIALE: TEST AUTO').map(x=>[x.name,x.value]),[['Venditore','ESEMPIO A'],['Acquirente','ESEMPIO B'],['Denominazione commerciale','TEST AUTO']]);
assert.deepEqual(f.businessFields('VENDITORE: ESEMPIO A\nVENDITORE: ESEMPIO B'),[]);
assert.deepEqual(f.businessFields('ESEMPIO A\nESEMPIO B'),[]);
assert.ok(src.includes('validatedFields(final.text,entry.ocrResult.documentHint)'));
console.log('PASS 128 omocodia variants, checksum rejection, strict TD1 and explicit role extraction');
