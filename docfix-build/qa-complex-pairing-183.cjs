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
