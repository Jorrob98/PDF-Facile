'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'app/ocr-max.js'),'utf8');
const extract=(s)=>{const a=s.indexOf("function businessFields("),b=s.indexOf("function validatedFields(",a);if(a<0||b<=a)throw Error("Missing OCR functions");return new Function(s.slice(a,b)+";return {businessFields,reconcileBusinessFields,geometricBusinessFields};")()};
const after=extract(src);
const header='level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext';
function make(rows){return header+'\n'+rows.map((r,i)=>[5,r.page??1,r.block??1,r.par??(i+1),1,1,r.x??50,r.y??(50+60*i),r.w??200,r.h??30,r.conf??95,r.text].join('\t')).join('\n');}
const text='VENDITORE:\n\nESEMPIO ALFA',rows=[{text:'VENDITORE:'},{text:'ESEMPIO ALFA'}];
let count=0;
const cases=[['positive',text,rows,1],['adjacent positive','VENDITORE:\nESEMPIO ALFA',rows,1],['different page',text,[rows[0],{...rows[1],page:2}],0],['different block',text,[rows[0],{...rows[1],block:2}],0],['far gap',text,[rows[0],{...rows[1],y:250}],0],['different column',text,[rows[0],{...rows[1],x:400}],0],['low confidence',text,[rows[0],{...rows[1],conf:79}],0],['parallel column',text,[...rows,{text:'ALTRA COLONNA',x:400,y:65}],0],['other text in between','VENDITORE:\nNOTA\nESEMPIO ALFA',rows,0],['page separator','VENDITORE:\n\f\nESEMPIO ALFA',rows,0],['mismatch text','VENDITORE:\n\nESEMPIO BETA',rows,0],['another label','VENDITORE:\n\nCODICE FISCALE',[rows[0],{text:'CODICE FISCALE'}],0],['duplicate pair',text+'\n'+text,rows,0],['out of image',text,[rows[0],{...rows[1],w:1000}],0],['overlapping rows',text,[rows[0],{...rows[1],y:60}],0],['tiny value',text,[rows[0],{...rows[1],h:10}],0],['not explicit','VENDITORE\n\nESEMPIO ALFA',[{text:'VENDITORE'},rows[1]],0]];
for(const [name,t,r,n] of cases){assert.equal(after.geometricBusinessFields(t,make(r),800,600).length,n,name);count++;}
for(const tsv of ['',header+'\n5\tbad','x'.repeat(1048577)]){assert.deepEqual(after.geometricBusinessFields(text,tsv,800,600),[]);count++;}
const pass={text,confidence:95,geometryRoles:after.geometricBusinessFields(text,make(rows),800,600)};
function reconcile(p){let errors=[];const out=after.reconcileBusinessFields([],p,errors);return {out,errors};}
assert.equal(reconcile([{...pass,name:'natural'}]).out.length,0);count++;
assert.equal(reconcile([{...pass,name:'natural'},{...pass,name:'natural'}]).out.length,0);count++;
assert.equal(reconcile([{...pass,name:'natural'},{...pass,name:'contrast',confidence:79}]).out.length,0);count++;
assert.equal(reconcile([{...pass,name:'natural'},{...pass,name:'contrast'}]).out.length,1);count++;
assert.equal(reconcile([{name:'natural',text:'VENDITORE:\nESEMPIO ALFA',confidence:95},{name:'contrast',text:'CEDENTE:\nESEMPIO ALFA',confidence:95}]).out.length,0);count++;
const conflict=reconcile([{...pass,name:'natural'},{name:'contrast',text:'VENDITORE: ESEMPIO BETA',confidence:55}]);assert.equal(conflict.out.length,0);assert.equal(conflict.errors.length,1);count++;

console.log('PASS '+count+' new geometry and consensus scenarios');

const raw=make(rows).split('\n').slice(1).join('\n'),page=[1,1,0,0,0,0,0,0,800,600,-1,''].join('\t');
for(const tsv of [raw,page+'\n'+raw,'\uFEFF'+make(rows),'\uFEFF'+page+'\n'+raw,(page+'\n'+raw).replace(/\n/g,'\r\n')]){
 assert.deepEqual(after.geometricBusinessFields(text,tsv,800,600),pass.geometryRoles);count++;
}
for(const tsv of ['NOT TSV\n'+raw,'5\t1\tBROKEN\n'+raw,page+'\n'+raw+'\n5\t1\tBROKEN']){
 assert.deepEqual(after.geometricBusinessFields(text,tsv,800,600),[]);count++;
}
for(const [name,t,r,n] of cases){
 assert.equal(after.geometricBusinessFields(t,page+'\n'+make(r).split('\n').slice(1).join('\n'),800,600).length,n,'native '+name);count++;
}
console.log('PASS 25 native TSV role checks including 17 existing positive and negative geometric scenarios');
