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
const m=mrz();assert.deepEqual(f.validatedTD1(m),{number:'XX1234567',birth:'900101',expiry:'301231',issuer:'ITA',documentCode:'I<',lineKey:m});
for(const p of [5,14,31,37,39,45,60]){const v=m.split('');v[p]=v[p]==='0'?'1':'0';assert.equal(f.validatedTD1(v.join('')),null);}
assert.equal(f.validatedTD1(mrz('XX1234567','901331')),null);
assert.equal(f.validatedTD1(m+'\n'+mrz('YY7654321')),null);
assert.ok(f.validatedFields(m,{type:'id-td1'}).some(x=>x.value==='XX1234567'));
assert.ok(!f.validatedFields(m,{type:'du'}).some(x=>x.source==='mrz-check-digits'));
assert.deepEqual(f.businessFields('VENDITORE: ESEMPIO A\nACQUIRENTE: ESEMPIO B\nDENOMINAZIONE COMMERCIALE: TEST AUTO').map(x=>[x.name,x.value]),[['Venditore','ESEMPIO A'],['Acquirente','ESEMPIO B'],['Denominazione commerciale','TEST AUTO']]);
assert.deepEqual(f.businessFields('VENDITORE: ESEMPIO A\nVENDITORE: ESEMPIO B'),[]);
assert.deepEqual(f.businessFields('ESEMPIO A\nESEMPIO B'),[]);
assert.ok(src.includes('validatedFields(final.text,result.documentHint)'));
console.log('PASS 128 omocodia variants, checksum rejection, strict TD1 and explicit role extraction');

const coded=new Function(clip('function codedFieldConsensus(','function td1Fields(')+';return codedFieldConsensus;')();
const p=(name,text,confidence=95)=>({name,text,confidence}),lic={type:'licence',side:'fronte'},du={type:'du'};
const license='1. ESEMPIO\n2. PROVA\n4a. 29.02.2024\n4b. 28.02.2034\n5. ZZ0000000';
const vehicle='(A) ZZ123ZZ\n(B) 01/03/2020\n(E) ZZZ00000000000001';
const pair=(text,other=text)=>[p('natural',text),p('contrast',other)];
const get=(rows,h,errors=[])=>coded(rows,h,errors).map(f=>[f.name,f.value,f.source]);
assert.equal(get(pair(license),lic).length,5);
assert.equal(get(pair(vehicle),du).length,3);
assert.equal(get(pair(vehicle),{type:'registration'}).length,3);
for(const hint of [{type:'cie'},{type:'cf'},{type:'licence',side:'retro'},{type:'licence',side:null},{type:null}])assert.deepEqual(get(pair(license),hint),[]);
assert.deepEqual(get([p('natural',license)],lic),[]);
assert.deepEqual(get([p('natural',license),p('natural',license)],lic),[]);
assert.deepEqual(get([p('natural',license),p('contrast',license,79)],lic),[]);
assert.deepEqual(get(pair('4a. 29.02.2023\n4b. 31.04.2034\n4d. ZZ0000000\n5. NESSUNNUMERO'),lic),[]);
assert.deepEqual(get(pair('(E) ZZZ0000000000000I\n(A) 1234567\n(B) 31.11.2020'),du),[]);
const errors=[];const conflict=get([...pair(vehicle),p('bw','(A) ZZ999ZZ',40)],du,errors);
assert.equal(conflict.length,2);assert.equal(errors.length,1);
assert.deepEqual(get(pair('1. ESEMPIO\n1. PROVA'),lic),[]);
assert.deepEqual(get(pair('NOTE (A) ZZ123ZZ\n(A.1) ZZ123ZZ\n(E) ZZZ00000000000001 EXTRA'),du),[]);
assert.equal(get(pair('4a. 29-02-2024','4A: 29/02/2024'),lic)[0][1],'29/02/2024');
assert.ok(src.includes('codedFieldConsensus(local.results,result.documentHint,errors)'));
console.log('PASS 17 harmonised-field scenarios: strict document profile, two-pass agreement, date validity and conflict veto');

const zoneCode=clip('function cfValid(','function td1Check(')+clip('function codedIdentifierZones(','async function recognizeOne(');
const zoneApi=new Function(zoneCode+';return {codedIdentifierZones,codedZoneTarget};')();
const header='level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext';
const row=(word,x,y,w,h,conf,text,line=1)=>[5,1,1,1,line,word,x,y,w,h,conf,text].join('\t');
const make=(label='(A)',value='2212377')=>[header,row(1,20,40,30,20,94,label),row(2,65,40,100,20,65,value)].join('\n');
const z=zoneApi.codedIdentifierZones(make(),500,200);
assert.equal(z.length,1);assert.equal(z[0].kind,'plate');
assert.equal(zoneApi.codedIdentifierZones(make('5.','ZZ0000000'),500,200)[0].kind,'licence');
for(const t of [make('A.1','2212377'),make('(A)','XX'),make().replace('\t94\t','\t79\t'),make()+ '\n'+row(3,170,40,20,20,90,'X'),make()+ '\n'+row(1,20,80,30,20,94,'(A)',2)+'\n'+row(2,65,80,100,20,65,'2212377',2),make()+ '\n'+row(1,64,61,30,10,90,'X',2),make().replace('65\t40','495\t40')])assert.deepEqual(zoneApi.codedIdentifierZones(t,500,200),[]);
const passes=[{name:'natural',confidence:91,codedZones:z},{name:'contrast',confidence:90,codedZones:z}];
assert.ok(zoneApi.codedZoneTarget(passes,du,[]));
assert.equal(zoneApi.codedZoneTarget(passes,lic,[]),null);
assert.equal(zoneApi.codedZoneTarget(passes,du,[{name:'Targa (A)'}]),null);
assert.equal(zoneApi.codedZoneTarget(passes.slice(0,1),du,[]),null);
assert.equal(zoneApi.codedZoneTarget([passes[0],{...passes[1],name:'natural'}],du,[]),null);
assert.equal(zoneApi.codedZoneTarget([passes[0],{...passes[1],codedZones:[{kind:'plate',rect:[.5,.5,.7,.7]}]}],du,[]),null);
assert.ok(src.includes('result.codedReview=await reviewCodedIdentifier'));
assert.ok(!src.includes('mergeDisplayFields(result.structuredFields,result.codedReview'));
console.log('PASS 17 coded identifier zone checks: explicit label, geometry agreement, bounds, duplicate and conflict rejection; review only');
async function zoneLifecycle(){
 const target=zoneApi.codedZoneTarget(passes,du,[]),source={width:500,height:200},made=[];
 const document={createElement:()=>{const c={width:0,height:0,getContext:()=>({fillRect(){},drawImage(){c.drawFilter=this.filter;}})};made.push(c);return c;}};
 const fn=new Function('document',zoneCode+';return reviewCodedIdentifier;')(document);
 for(const [a,b,ok] of [['ZZ123ZZ','ZZ123ZZ',true],['ZZ123ZZ','ZZ123ZY',false],['2212377','2212377',false],['ZZ123ZZ','',false]]){
  let count=0;const r=await fn(source,target,()=>true,async()=>({text:[a,b][count++],confidence:95}));
  assert.equal(!!r,ok);if(r)assert.equal(r.reviewOnly,true);
 }
 for(const [confidence,ok,low] of [[53,true,true],[79,true,true],[80,true,false],[49,false,false],[NaN,false,false]]){
  const calls=[];
  const r=await fn(source,target,()=>true,async(c,psm,alphabet)=>{calls.push({psm,alphabet});return {text:'ZZ123ZZ',confidence};});
  assert.equal(!!r,ok);
  if(r){assert.equal(r.reviewOnly,true);assert.equal(r.lowConfidence,low);assert.equal(r.confidence,confidence);assert.equal(calls.length,2);}
  assert.ok(calls.every(c=>c.psm==='7'&&c.alphabet==='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'));
 }
 console.log('PASS 5 low-confidence review checks; structured-field threshold unchanged');
 const licenceTarget={...target,kind:'licence',name:'Numero patente (5)'};
 for(const [second,conf,ok] of [['ZZ0000000',52,true],['220000000',52,false],['ZZ0000000',49,false],['ZZ0000000',NaN,false]]){
  const seen=[];
  const r=await fn(source,licenceTarget,()=>true,async(c,psm,alphabet)=>{seen.push({width:c.width,height:c.height,filter:c.drawFilter,psm,alphabet});return {text:seen.length===1?'ZZ0000000':second,confidence:seen.length===1?53:conf};});
  assert.equal(!!r,ok);if(r){assert.equal(r.reviewOnly,true);assert.equal(r.confidence,52);}
  assert.equal(seen.length,2);assert.equal(seen[0].filter,'none');assert.equal(seen[1].filter,'grayscale(1) contrast(1.12)');assert.ok(seen[1].width<seen[0].width);
 }
 const plateSeen=[];await fn(source,target,()=>true,async(c)=>{plateSeen.push([c.width,c.drawFilter]);return {text:'ZZ123ZZ',confidence:90};});
 assert.equal(plateSeen[0][0],plateSeen[1][0]);assert.equal(plateSeen[1][1],'grayscale(1) contrast(1.7)');
 console.log('PASS 5 licence-specific moderate contrast and unchanged plate scenarios');
 assert.ok(made.every(c=>c.width===1&&c.height===1));
 assert.equal(source.width,500);assert.equal(source.height,200);
 console.log('PASS 4 coded zone OCR review lifecycle cases and scratch cleanup');
}
zoneLifecycle().catch(e=>{console.error(e);process.exitCode=1;});

assert.deepEqual(zoneApi.codedIdentifierZones(make().split('\n').slice(1).join('\n'),500,200),z);
assert.deepEqual(zoneApi.codedIdentifierZones('\uFEFF'+make(),500,200),z);
const pageRow=[1,1,0,0,0,0,0,0,500,200,-1,''].join('\t');
assert.deepEqual(zoneApi.codedIdentifierZones(pageRow+'\n'+make().split('\n').slice(1).join('\n'),500,200),z);
assert.deepEqual(zoneApi.codedIdentifierZones('INVALID\n'+make().split('\n').slice(1).join('\n'),500,200),[]);
assert.deepEqual(zoneApi.codedIdentifierZones('5\t1\tBROKEN\n'+make().split('\n').slice(1).join('\n'),500,200),[]);
console.log('PASS 5 TSV header compatibility and malformed-input cases');

assert.ok(src.includes("tessedit_char_whitelist:alphabet"));
assert.ok(src.includes("withGeometry=false,alphabet=''"));
assert.ok(src.includes('BASSA CONFIDENZA'));
console.log('PASS whitelist reset and explicit low-confidence review presentation guards');

 // Checksum-valid but impossible dates, across all 128 omocodia permutations.
 for(const date of ['99B29','99B69','90D31','90D71','90A00','90A40','90A32','90A72']){
  for(let mask=0;mask<128;mask++){
   const c=('TSTXXX'+date+'Z999').split('');
   positions.forEach((p,i)=>{if(mask&(1<<i))c[p]=map[Number(c[p])];});
   const code=fiscal15(c.join(''));assert.equal(f.cfValid(code),false);
   assert.deepEqual(f.fiscalCandidates('CODICE FISCALE: '+code),[]);
  }
 }
 for(const date of ['00B29','00B69','96B29','96B69','90D30','90D70','90A01','90A41','90A31','90A71']){
  const code=fiscal15('TSTXXX'+date+'Z999');assert.equal(f.cfValid(code),true);
 }
 for(const date of ['990229','010229','900431','900200','901332']){
  assert.equal(f.validatedTD1(mrz('XX1234567',date)),null);
  assert.equal(f.validatedTD1(mrz('XX1234567','900101',date)),null);
 }
 for(const date of ['000229','960229','900430','900131'])assert.ok(f.validatedTD1(mrz('XX1234567',date)));
 console.log('PASS calendar checks: 1024 checksum-valid impossible CF omocodia variants, 10 valid CF dates and 14 TD1 dates');

const present=new Function(clip('function fieldChips(','function modal(')+';return fieldChips;')();
const empty=present({},[]);assert.ok(empty.includes('Nessun campo strutturato disponibile'));assert.ok(!empty.includes('ocr-raw-section'));
const display=present({plates:['ZZ123ZZ','ZZ123ZZ'],cfs:['<script>']},[{name:'Targa (A)',value:'ZZ999ZZ',source:'ocr-coded-consensus',confidence:.68}]);
assert.ok(display.includes('Campi estratti'));assert.ok(display.includes('<details class="ocr-raw-section">'));assert.ok(display.includes('NON verificate'));assert.ok(display.indexOf('ZZ999ZZ')<display.indexOf('<details'));assert.ok(display.indexOf('ZZ123ZZ')>display.indexOf('<details'));assert.equal(display.split('ZZ123ZZ').length,2);assert.ok(display.includes('&lt;script&gt;'));assert.ok(!display.includes('<script>'));assert.ok(src.includes('fieldChips(s,r.structuredFields)'));console.log('PASS OCR review presentation: distinct structured and raw values, escaped text, deduplication and empty state');

 // Explicit labels, isolated fiscal code geometry, formal calendar/checksum
 // and full-page conflicts. Never promote the reread to structured fields.
 const cf=fiscal15(base),otherCf=fiscal15('TSTXXX90A02Z999');
 const inline=[header,row(1,20,40,58,18,95,'CODICE'),row(2,82,40,58,18,95,'FISCALE'),row(3,155,40,220,18,63,cf)].join('\n');
 const below=[header,row(1,20,40,58,18,95,'CODICE'),row(2,82,40,58,18,95,'FISCALE'),row(1,20,66,220,18,63,cf,2)].join('\n');
 const fz=zoneApi.codedIdentifierZones(inline,500,200),bz=zoneApi.codedIdentifierZones(below,500,200);
 assert.equal(fz.length,1);assert.equal(fz[0].kind,'fiscal');assert.equal(bz[0].kind,'fiscal');
 for(const malformed of [inline.replace('FISCALE','ALTRO'),inline.replace('\t95\tCODICE','\t79\tCODICE'),inline.replace('\t155\t40','\t400\t40'),below+'\n'+row(2,25,90,220,18,70,otherCf,3)])assert.deepEqual(zoneApi.codedIdentifierZones(malformed,500,200),[]);
 const fh={type:'cf',side:'fronte'},fr=[{name:'natural',confidence:90,codedZones:fz,text:''},{name:'contrast',confidence:92,codedZones:fz,text:''}];
 const ft=zoneApi.codedZoneTarget(fr,fh,[]);assert.ok(ft);assert.equal(ft.kind,'fiscal');assert.equal(ft.name,'Codice fiscale');
 assert.equal(zoneApi.codedZoneTarget(fr,du,[]),null);
 assert.equal(zoneApi.codedZoneTarget(fr,fh,[{source:'cf-checksum'}]),null);
 assert.equal(zoneApi.codedZoneTarget([{...fr[0],text:cf},{...fr[1],text:otherCf}],fh,[]),null);
 assert.equal(zoneApi.codedZoneTarget([{...fr[0],name:' '},fr[1]],fh,[]),null);
 async function fiscalReread(){
  const made=[],source={width:500,height:200},doc={createElement(){const c={width:0,height:0,getContext:()=>({fillRect(){},drawImage(){}})};made.push(c);return c;}};
  const fn=new Function('document',zoneCode+';return reviewCodedIdentifier;')(doc);
  for(const [a,b,confidence,observed,ok] of [[cf,cf,80,[],true],[cf,cf,75,[],true],[cf,cf,74,[],false],[cf,otherCf,95,[],false],[cf,cf,95,[otherCf],false],['AAAAAAAAAAAAAAAA','AAAAAAAAAAAAAAAA',95,[],false]]){
   let count=0;const r=await fn(source,{...ft,observed},()=>true,async()=>({text:[a,b][count++],confidence}));
   assert.equal(!!r,ok);if(r){assert.equal(r.reviewOnly,true);assert.equal(r.value,cf);}
  }
  assert.ok(made.every(c=>c.width===1&&c.height===1));assert.equal(source.width,500);
  console.log('PASS fiscal targeted review: 2 label geometries, 4 malformed labels, 4 target vetoes and 6 double-read cases; no structured promotion');
 }
 fiscalReread().catch(e=>{console.error(e);process.exitCode=1;});

 // Two adjacent numbered EHIC columns: fabricated identifiers only.
 // Both exact printed labels must be present and the candidate must be
 // isolated below field 6, entirely to the left of field 7.
 const colLabels=[
  row(1,20,40,9,10,95,'6'),row(2,32,40,37,10,95,'NUMERO'),row(3,72,40,83,10,95,'IDENTIFICAZIONE'),row(4,158,40,60,10,95,'PERSONALE'),
  row(5,270,40,9,10,95,'7'),row(6,282,40,37,10,95,'NUMERO'),row(7,322,40,83,10,95,'IDENTIFICAZIONE'),row(8,408,40,72,10,95,'ISTITUZIONE')
 ];
 const colValue=row(1,23,56,215,18,65,cf,2),institution=row(2,272,56,170,18,95,'ENTE00001',2);
 const cols=[header,...colLabels,colValue,institution].join('\n'),cx=zoneApi.codedIdentifierZones(cols,500,200);
 assert.equal(cx.length,1);assert.equal(cx[0].kind,'fiscal');assert.ok(cx[0].rect[2]<.54);
 const separate=[header,...colLabels.slice(0,4),...colLabels.slice(4).map((s,i)=>{const a=s.split('\t');a[4]='3';a[5]=String(i+1);return a.join('\t');}),colValue,institution].join('\n');
 assert.deepEqual(zoneApi.codedIdentifierZones(separate,500,200),cx);
 for(const bad of [
  cols.replace('ISTITUZIONE','ALTRO'),
  cols.replace('\t95\tPERSONALE','\t79\tPERSONALE'),
  cols.replace('\t23\t56\t215','\t23\t56\t252'),
  cols.replace('\t23\t56\t215','\t23\t86\t215'),
  cols.replace(colValue,row(1,280,56,195,18,65,cf,2)),
  cols+'\n'+row(1,24,71,210,8,90,otherCf,4),
  cols.replace('\t7\t322','\t7\t260')
 ])assert.deepEqual(zoneApi.codedIdentifierZones(bad,500,200),[]);
 console.log('PASS 9 EHIC numbered column geometry scenarios: isolated left value and strict neighbouring-field vetoes');

 {
 const large=[25/1800,298/650,443/1800,361/650],small=[28/1800,304/650,440/1800,347/650];
 const pass=(name,rect,token=cf,layout='ehic-6',text=cf)=>({name,confidence:92,text,codedZones:[{kind:'fiscal',rect,layout,token}]});
 const samples=[pass('natural',large),pass('contrast',small)];
 const nested=zoneApi.codedZoneTarget(samples,{type:'cf',side:'retro'},[]);
 assert.ok(nested);assert.deepEqual(nested.rect,large);assert.deepEqual(nested.observed,[cf]);
 for(const alt of [
  pass('contrast',small,otherCf),pass('contrast',small,cf,'unknown'),
  pass('contrast',small,cf,'ehic-6',otherCf),
  pass('contrast',[.015,.48,.244,.51]),pass('contrast',[.04,.468,.269,.534]),
  pass('contrast',[.015,.51,.244,.575]),pass(' natural ',small)
 ])assert.equal(zoneApi.codedZoneTarget([samples[0],alt],{type:'cf',side:'retro'},[]),null);
 assert.equal(zoneApi.codedZoneTarget(samples,{type:'cf',side:'retro'},[{source:'cf-checksum'}]),null);
 assert.equal(zoneApi.codedZoneTarget(samples.map(p=>({...p,text:'',codedZones:p.codedZones.map(z=>({...z,token:'INVALID'}))})),{type:'cf',side:'retro'},[]),null);
 assert.equal(cx[0].layout,'ehic-6');assert.equal(cx[0].token,cf);
 console.log('PASS nested EHIC bounding boxes: exact token, two independent names, strict containment and unchanged validated-field veto');
 }

 {
 const filter=new Function(clip('function fiscalChannelRGBA(','async function reviewCodedIdentifier(')+';return fiscalChannelRGBA;')();
 const w=96,h=24,data=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4,v=x%12<3?30:110+Math.floor(x*100/w);
  data.set([v,Math.min(255,v+12),Math.min(255,v+20),255],i);
 }
 const original=data.slice();assert.equal(filter(data,w,h,2),true);
 assert.ok(data.some((v,i)=>v!==original[i]));assert.ok(data.every((v,i)=>i%4===3?v===255:i%4===0||v===data[i-i%4]));
 const invalid=original.slice();invalid[3]=0;const copy=invalid.slice();assert.equal(filter(invalid,w,h,1),false);assert.deepEqual(invalid,copy);
 assert.equal(filter(data,w,h,0),false);
 const target=zoneApi.codedZoneTarget([{
  name:'natural',confidence:92,text:cf,codedZones:cx
 },{name:'contrast',confidence:92,text:cf,codedZones:cx}],{type:'cf',side:'retro'},[]);
 assert.equal(target.layout,'ehic-6');
 async function channelLifecycle(){
  for(const mode of ['ordinary','recover','conflict','low-conflict','no-layout','second-low','cancel']){
   const source={width:500,height:200},made=[],reads=[];let active=true;
   const doc={createElement(){const c={width:0,height:0,getContext:()=>({fillRect(){},drawImage(){},getImageData(){const d=new Uint8ClampedArray(c.width*c.height*4);for(let i=0;i<d.length;i+=4)d.set([100,130,150,255],i);return {data:d};},putImageData(){}})};made.push(c);return c;}};
   const fn=new Function('document',zoneCode+';return reviewCodedIdentifier;')(doc);
   const r=await fn(source,{...target,...(mode==='no-layout'?{layout:undefined}:{})},()=>active,async()=>{
    reads.push(1);const i=reads.length;
    if(mode==='ordinary')return {text:cf,confidence:90};
    if(i===1&&mode==='conflict')return {text:otherCf,confidence:91};
    if(i===1&&mode==='low-conflict')return {text:otherCf,confidence:40};
    if(i<=2)return {text:'INVALID',confidence:55};
    if(mode==='cancel')active=false;
    return {text:cf,confidence:mode==='second-low'&&i===4?74:81};
   });
   assert.equal(!!r,mode==='ordinary'||mode==='recover');
   if(r){assert.equal(r.reviewOnly,true);assert.equal(r.value,cf);}
   assert.equal(reads.length,mode==='recover'||mode==='second-low'?4:mode==='cancel'?3:mode==='conflict'||mode==='low-conflict'?1:2);
   assert.ok(made.every(c=>c.width===1&&c.height===1));assert.equal(source.width,500);
  }
  console.log('PASS 7 isolated EHIC channel lifecycle cases: bounded fallback, no conflict override, cancellation and scratch release');
 }
 channelLifecycle().catch(e=>{console.error(e);process.exitCode=1;});
 }

 {
 // Exact variants of the printed Italian labels; no actual identity data.
 const mk=(l,r,{separate=false,conf=95}={})=>{
  const label=(words,start,ln,offset,step)=>words.map((word,i)=>row(i+1+offset,start+step*i,40,step-3,10,conf,word,ln));
  const left=label(l,20,1,0,44),right=label(r,270,separate?3:1,separate?0:l.length,36);
  return [header,...left,...right,colValue,institution].join('\n');
 };
 const left=['6','NUMERO','IDENTIFICAZIONE','PERSONALE'],right=['7','NUMERO','IDENTIFICAZIONE'];
 let count=0;
 for(const l of [left,['6','NUMERO','DI','IDENTIFICAZIONE','PERSONALE']])
 for(const prefix of [right,['7','NUMERO','DI','IDENTIFICAZIONE']])
 for(const tail of [['ISTITUZIONE'],["DELL'ISTITUZIONE"],["DELL’ISTITUZIONE"],["DELL'",'ISTITUZIONE']])
 for(const separate of [false,true]){
  const zones=zoneApi.codedIdentifierZones(mk(l,[...prefix,...tail],{separate}),500,200);
  assert.equal(zones.length,1);assert.equal(zones[0].layout,'ehic-6');assert.equal(zones[0].token,cf);count++;
 }
 for(const bad of [
  mk(left,[...right,'DELLISTITUZIONE']),
  mk(left,[...right,"DELL'ISTITUZIO"]),
  mk(left,[...right,"DELL'ISTITUZIONE"],{conf:79}),
  mk(left,['8','NUMERO','IDENTIFICAZIONE',"DELL'ISTITUZIONE"]),
  mk(left,[...right,"DELL'ISTITUZIONE",'EXTRA'])
 ])assert.deepEqual(zoneApi.codedIdentifierZones(bad,500,200),[]);
 console.log('PASS '+count+' exact EHIC label variants and 5 malformed/low-confidence vetoes');
 }

 {
 const decode=new Function(clip('function cfValid(','function td1Check(')+clip('function fiscalBarcodeRGBA(','function fiscalBarcodeReview(')+';return fiscalBarcodeRGBA;')();
 const w=1000,h=400;
 // Independent explicit Code 39 patterns for this fabricated CF.
 const symbols='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ*',patterns=[52,289,97,352,49,304,112,37,292,100,265,73,328,25,280,88,13,268,76,28,259,67,322,19,274,82,7,262,70,22,385,193,448,145,400,208,148];
 const render=(segments)=>{
  const d=new Uint8ClampedArray(w*h*4);for(let i=0;i<d.length;i+=4)d.set([230,230,230,255],i);
  for(const [text,top,bottom,left=100] of segments){
   let x=left;
   for(const c of '*'+text+'*'){
    const bits=patterns[symbols.indexOf(c)];
    for(let i=0;i<9;i++){
     const n=bits&(1<<(8-i))?6:2;
     if(i%2===0)for(let y=top;y<bottom;y++)for(let j=x;j<x+n&&j<w;j++)d.set([65,65,65,255],(y*w+j)*4);
     x+=n;
    }
    x+=2;
   }
  }
  return d;
 };
 const good=render([[cf,125,205]]),before=good.slice(),r=decode(good,w,h);
 assert.equal(r?.value,cf);assert.ok(r.rows>=3);assert.deepEqual(good,before);
 const invalid=cf.slice(0,-1)+(cf.endsWith('A')?'B':'A');
 for(const d of [render([]),render([[invalid,125,205]]),render([[cf,125,126]]),render([[cf,125,155],[otherCf,165,205]]),render([[cf,125,205,0]])])assert.equal(decode(d,w,h),null);
 const made=[],source={width:w,height:h};
 const review=new Function('makeCanvas',clip('function cfValid(','function signals(')+clip('function fiscalBarcodeRGBA(','async function reviewCodedIdentifier(')+';return fiscalBarcodeReview;')(()=>{const c={width:w,height:h,getContext:()=>({getImageData:()=>({data:good})})};made.push(c);return c;});
 const hint={type:'cf',side:'retro'};
 assert.equal(review(source,hint,[],[],()=>true)?.method,'code39');
 assert.equal(review(source,hint,[{text:otherCf}],[],()=>true),null);
 assert.equal(review(source,{type:'cie',side:'retro'},[],[],()=>true)?.value,cf);
 assert.equal(review(source,{type:'cie',side:'fronte'},[],[],()=>true),null);
 assert.equal(review(source,{type:'id-td1',side:'retro'},[],[],()=>true),null);
 const check=s=>String([...s].reduce((n,c,i)=>n+(c==='<'?0:/\d/.test(c)?+c:c.charCodeAt(0)-55)*[7,3,1][i%3],0)%10);
 const mrz=(id,code='C<')=>{
  const birth='900101',expiry='301231',a=code+'ITA'+id+check(id)+'<'.repeat(15),b=birth+check(birth)+'M'+expiry+check(expiry)+'ITA'+'<'.repeat(11);
  return a+'\n'+b+check(a.slice(5)+b.slice(0,7)+b.slice(8,15)+b.slice(18,29))+'\n'+'FACSIMILE<<PROVA'.padEnd(30,'<');
 };
 const x=mrz('ZZ12345ZZ'),y=mrz('ZZ54321ZZ'),p=(text,name='natural',confidence=95)=>({text,name,confidence});
 const generic={type:'id-td1',side:'retro'};
 assert.equal(review(source,generic,[p(x),p(x,'contrast')],[],()=>true)?.value,cf);
 for(const r of [[p(x)],[p(x),p(x,' natural ')],[p(x),p(x,'contrast',79)],[p(x),p(y,'contrast',40)],[p(mrz('ZZ12345ZZ','I<')),p(mrz('ZZ12345ZZ','I<'),'contrast')],[p(x+'\n'+y),p(x,'contrast')]])assert.equal(review(source,generic,r,[],()=>true),null);
 assert.equal(review(source,{type:'licence',side:'retro'},[p(x),p(x,'contrast')],[],()=>true),null);
 assert.equal(review(source,{type:'cie',side:'retro'},[{text:otherCf}],[],()=>true),null);
 console.log('PASS CIE rear barcode extension: explicit profile, two named checked C< records, eight profile/conflict vetoes');
 assert.equal(review(source,hint,[],[{source:'cf-checksum'}],()=>true),null);
 assert.equal(review(source,hint,[],[],()=>false),null);
 assert.ok(made.every(c=>c.width===1&&c.height===1));
 assert.equal(source.width,w);
 console.log('PASS Code 39 fiscal review: real raster decoder, checksum, quiet zone, spatial agreement, conflict and profile vetoes');
 }

 {
 const reconcile=new Function(clip('function cfValid(','function td1Check(')+clip('function reconcileFiscalReadings(','async function reviewCodedIdentifier(')+';return reconcileFiscalReadings;')();
 const create=()=>({structuredFields:[{name:'Codice fiscale (controllo formale)',source:'cf-checksum',value:cf},{name:'Codice fiscale',source:'label',value:cf},{name:'Nome',value:'FACSIMILE'}],pairingEvidence:cf,photoPairEvidence:{type:'cf',id:cf},errors:[]});
 const barcode=value=>({decoded:{value,rows:7},values:[value]});
 const proposal=value=>({name:'Codice fiscale',value,confidence:81,reviewOnly:true});
 let r=create();reconcile(r,[{text:cf}],new Set(),barcode(cf));assert.equal(r.fiscalCrossCheck,'agreement');assert.equal(r.structuredFields.length,3);assert.equal(r.codedReview,undefined);
 r=create();reconcile(r,[{text:cf}],new Set(),barcode(otherCf));assert.equal(r.fiscalCrossCheck,'conflict');assert.equal(r.structuredFields.length,1);assert.equal(r.pairingEvidence,null);assert.equal(r.photoPairEvidence,null);assert.equal(r.errors.length,1);
 r=create();r.structuredFields=[];r.codedReview=proposal(cf);reconcile(r,[],new Set([cf]),barcode(cf));assert.equal(r.codedReview.method,'ocr+code39');assert.equal(r.codedReview.confidence,81);assert.equal(r.codedReview.reviewOnly,true);
 r=create();r.codedReview=proposal(cf);reconcile(r,[],new Set([cf,otherCf]),barcode(cf));assert.equal(r.codedReview,null);assert.equal(r.pairingEvidence,null);
 r=create();r.structuredFields=[];r.pairingEvidence=null;r.photoPairEvidence=null;reconcile(r,[],new Set(),barcode(cf));assert.equal(r.codedReview.method,'code39');assert.equal(r.codedReview.reviewOnly,true);assert.equal(r.structuredFields.length,0);assert.equal(r.pairingEvidence,null);
 r=create();reconcile(r,[],new Set(),{decoded:null,values:[cf,otherCf]});assert.equal(r.fiscalCrossCheck,'conflict');
 r=create();reconcile(r,[],new Set([otherCf]),null);assert.equal(r.fiscalCrossCheck,'conflict');assert.equal(r.structuredFields.length,1);
 r=create();r.codedReview={name:'Targa (A)',value:'ZZ123ZZ',reviewOnly:true};reconcile(r,[],new Set(),barcode(otherCf));assert.equal(r.codedReview.name,'Targa (A)');
 r=create();reconcile(r,[],new Set(),null);assert.equal(r.fiscalCrossCheck,undefined);assert.equal(r.structuredFields.length,3);
 console.log('PASS 9 cross-modal fiscal checks: preserve agreement, reject conflict, retain unrelated fields, never promote barcode');
 }
