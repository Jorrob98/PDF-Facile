'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'app/ocr-max.js'),'utf8');
const clip=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i);return src.slice(i,j);};
const plan=new Function(clip('function cfValid(','function localScore(')+clip('function pairHints(',' function decorate(entries){')+';return planMixedPairOrder;')();
function photo(count,index=1){
 const original={width:2000,height:1800};
 return Array.from({length:count},(_,i)=>{
 const x=.04+(i%2)*.48,y=.04+Math.floor(i/2)*.30,id='XX12345'+Math.floor(i/2)+'7';
 return {kind:'raster',original,processed:{width:800,height:500},sourceIndex:index,splitCount:count,splitSlot:i,
 cardRecoveryAnchor:[{x,y},{x:x+.42,y},{x:x+.42,y:y+.25},{x,y:y+.25}],
 cropVerified:true,ocrState:'ready',ocrResult:{confidence:.97,documentHint:{type:'cie',side:i%2?'retro':'fronte'},pairingEvidence:id,structuredFields:[{name:'Numero documento',value:id}]}};
 });
}
function permutations(a){if(a.length===1)return [a];return a.flatMap((v,i)=>permutations(a.filter((_,j)=>j!==i)).map(p=>[v,...p]));}
for(const count of [4,6]){
 const group=photo(count);
 for(const p of permutations(group)){
  const r=plan(p);assert.ok(r);assert.equal(r.pairs,count/2);assert.equal(new Set(r.order).size,count);
  const out=r.order.map(i=>p[i]);for(let i=0;i<count;i+=2){assert.equal(out[i].ocrResult.documentHint.side,'fronte');assert.equal(out[i+1].ocrResult.documentHint.side,'retro');assert.equal(out[i].ocrResult.pairingEvidence,out[i+1].ocrResult.pairingEvidence);}
 }
 const bad=(replacement)=>assert.equal(plan(group.map((e,i)=>i===0?{...e,...replacement}:e)),null);
 for(const replacement of [{manualPending:true},{cropVerified:false},{orientationReview:true},{geometryReview:true},{ocrState:'working'},{splitSlot:1},{cardRecoveryAnchor:group[1].cardRecoveryAnchor},{original:{}},{sourceIndex:2},{processed:group[1].processed},{pairGroup:2},{manualSplitPair:true},{contactGroup:true},{ocrResult:{...group[0].ocrResult,pairingEvidence:'OTHER'}}])bad(replacement);
 assert.equal(plan(group.slice(1)),null);assert.equal(plan([group[0],{kind:'vector'},...group.slice(1)]),null);
 assert.equal(plan([...group,{...group[0]}]),null);
 const pdf={kind:'vector'},other=photo(4,2).reverse(),input=[...group.slice().reverse(),pdf,...other];
 const result=plan(input);assert.equal(result.order[count],count);assert.equal(result.pairs,count/2+2);
 assert.ok(result.order.slice(0,count).every(i=>i<count));assert.ok(result.order.slice(count+1).every(i=>i>count));
}
console.log('PASS complete-photo pairing, all 744 permutations, partial and duplicate anchor rejection, PDF/source boundaries');

 // Exactly two complete 2-card photographs: front/front and rear/rear.
 // Test values are fabricated and are not copied from personal documents.
 const cfBase='TSTXXX90A01Z999',odd=[1,0,5,7,9,13,15,17,19,21,2,4,18,20,11,3,6,8,12,14,16,10,22,25,24,23];
 const cf=cfBase+String.fromCharCode(65+[...cfBase].reduce((n,c,i)=>n+(i%2?(c>='0'&&c<='9'?+c:c.charCodeAt(0)-65):odd[c>='0'&&c<='9'?+c:c.charCodeAt(0)-65]),0)%26);
 const cross=(side,index)=>photo(2,index).map((e,i)=>({...e,ocrResult:{confidence:.97,photoPairEvidence:{type:i===0?'cie':'cf',side,id:i===0?'ZZ12345ZZ':cf}}}));
 const front=cross('fronte',10),back=cross('retro',11),all=[...back,...front];
 for(const p of permutations(all)){
  const r=plan(p);assert.ok(r);assert.equal(r.pairs,2);assert.deepEqual(r.order.map(i=>p[i]),[front[0],back[0],front[1],back[1]]);
 }
 for(const change of [{manualPending:true},{cropVerified:false},{geometryReview:true},{orientationReview:true},{splitSlot:1},{contactGroup:true},{pairGroup:2},{ocrState:'working'},{pageProtected:true},{ocrResult:{confidence:.89,photoPairEvidence:all[0].ocrResult.photoPairEvidence}},{ocrResult:{confidence:.97,photoPairEvidence:{type:'cie',side:'retro',id:'ZZ54321ZZ'}}},{original:front[0].original},{cardRecoveryAnchor:all[1].cardRecoveryAnchor}]){
  assert.equal(plan(all.map((e,i)=>i===0?{...e,...change}:e)),null);
 }
 assert.equal(plan(all.slice(1)),null);assert.equal(plan([...all,{kind:'vector'}]),null);
 const evidence=new Function(clip('function cfValid(','function localScore(')+clip('function classifyDocument(','function labeledFields(')+clip('function photoPairEvidence(',' function completeTwoPhotoPairSet(')+';return photoPairEvidence;')();
 const title='CARTA DI IDENTITA\nCOGNOME ESEMPIO\nNOME PROVA\nZZ12345ZZ',p=(text,name='natural',confidence=95)=>({text,name,confidence});
 assert.deepEqual(evidence([p(title),p(title,'contrast')]),{type:'cie',side:'fronte',id:'ZZ12345ZZ'});
 assert.equal(evidence([p(title),p(title)]),null);
 assert.equal(evidence([p(title),p(title,'contrast',84)]),null);
 assert.equal(evidence([p(title),p(title,'contrast'),p(title.replace('ZZ12345ZZ','ZZ54321ZZ'),'bw',40)]),null);
 const ts='TESSERA SANITARIA\nCODICE FISCALE '+cf;
 assert.deepEqual(evidence([p(ts),p(ts,'contrast')]),{type:'cf',side:'fronte',id:cf});
 const check=s=>String([...s].reduce((n,c,i)=>n+(c==='<'?0:/\d/.test(c)?+c:c.charCodeAt(0)-55)*[7,3,1][i%3],0)%10);
 const id='ZZ12345ZZ',birth='900101',expiry='301231',a='C<ITA'+id+check(id)+'<'.repeat(15),b=birth+check(birth)+'M'+expiry+check(expiry)+'ITA'+'<'.repeat(11);
 const mrz=a+'\n'+b+check(a.slice(5)+b.slice(0,7)+b.slice(8,15)+b.slice(18,29))+'\n'+'ESEMPIO<<PROVA'.padEnd(30,'<');
 assert.deepEqual(evidence([p(mrz),p(mrz,'contrast')]),{type:'cie',side:'retro',id});
 assert.equal(evidence([p(mrz),p(mrz.replace('C<ITA','I<ITA'),'contrast')]),null);
 console.log('PASS 24 cross-photo permutations, 15 boundary/identity vetoes and 7 exact identifier consensus scenarios');

 // Ordinary makeImageEntries two-up results carry the confirmed sourceQuad
 // rather than the texture recovery anchor. Preserve all prior identity and
 // manual confirmation requirements, including a convex source perimeter.
 const imports=all.map(e=>{const x={...e,twoUp:true,sourceQuad:e.cardRecoveryAnchor};delete x.cardRecoveryAnchor;return x;});
 for(const p of permutations(imports)){
  const r=plan(p);assert.ok(r);assert.deepEqual(r.order.map(i=>p[i].ocrResult.photoPairEvidence.type+':'+p[i].ocrResult.photoPairEvidence.side),['cie:fronte','cie:retro','cf:fronte','cf:retro']);
 }
 for(const change of [{sourceQuad:undefined},{sourceQuad:imports[1].sourceQuad},{sourceQuad:imports[0].sourceQuad.slice().reverse()},{manualPending:true},{cropVerified:false},{orientationReview:true},{geometryReview:true},{manualSplitPair:true},{contactGroup:true},{threeUp:true}]){
  assert.equal(plan(imports.map((e,i)=>i===0?{...e,...change}:e)),null);
 }
 console.log('PASS 24 normal two-up import permutations and 10 provenance/manual vetoes');

 assert.equal(evidence([p(mrz),p(mrz.replace('ESEMPIO<<PROVA','ESEMPIO<<FROVA'),'contrast')]),null);
 assert.equal(evidence([p(mrz),p(mrz.replace('M301231','F301231'),'contrast',40)]),null);
 assert.equal(evidence([p(mrz),p(mrz,' natural ')]),null);
 console.log('PASS 3 exact MRZ and independent-name vetoes in cross-photo evidence');
