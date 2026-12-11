'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const api=require('./app/docfix-manual-edit.js');
const rect=(x,y,w=.3,h=.22)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
const expand=(q,p)=>{const x=q.reduce((n,v)=>n+v.x,0)/4,y=q.reduce((n,v)=>n+v.y,0)/4;return q.map(v=>({x:x+(v.x-x)*(1+2*p),y:y+(v.y-y)*(1+2*p)}));};
const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
function group(n=4){
 const original={width:2000,height:1500};
 return Array.from({length:n},(_,i)=>{
 const q=rect(.07+(i%2)*.49,.045+Math.floor(i/2)*.33);
 return {kind:'raster',original,sourceIndex:1,splitCount:n,splitSlot:i,sourceQuad:q,cardRecoveryAnchor:q.map(p=>({...p})),manualPending:true};
 });
}
const g=group(),e=g[0],base=JSON.stringify(e.sourceQuad);
let suggestion=api.reviewSuggestion(e,g,storage);
assert.ok(suggestion);assert.equal(suggestion.learned,false);
assert.equal(api.recordPadding(suggestion,suggestion.quad,storage),false);
assert.equal(api.recordPadding(suggestion,expand(e.sourceQuad,-.01),storage),false);
assert.equal(api.recordPadding(suggestion,expand(e.sourceQuad,.06),storage),false);
for(let i=0;i<3;i++){const fresh=group(),p=api.reviewSuggestion(fresh[0],fresh,storage);assert.equal(p.learned,false);assert.equal(api.recordPadding(p,expand(p.base,.02),storage),true);}
suggestion=api.reviewSuggestion(e,g,storage);assert.equal(suggestion.learned,true);assert.deepEqual(suggestion.quad,expand(e.sourceQuad,.02));
assert.equal(api.recordPadding(suggestion,suggestion.quad,storage),false);
assert.equal(JSON.stringify(e.sourceQuad),base);assert.equal(e.manualPending,true);
assert.deepEqual([...data.values()].map(JSON.parse),[[.02,.02,.02]]);
assert.equal(api.reviewSuggestion(e,g.slice(0,3),storage),null);
assert.equal(api.reviewSuggestion(e,[e,{...g[1],original:{}},g[2],g[3]],storage),null);
assert.equal(api.reviewSuggestion(e,[e,{...g[1],splitSlot:0},g[2],g[3]],storage),null);
assert.equal(api.reviewSuggestion(e,[e,{...g[1],sourceQuad:null},g[2],g[3]],storage),null);
const tight=group();tight[1].sourceQuad=rect(.372,.045);tight[1].cardRecoveryAnchor=tight[1].sourceQuad;
assert.equal(api.reviewSuggestion(tight[0],tight,storage).learned,false);
assert.equal(api.reviewSuggestion(e,g,{getItem(){throw Error('disabled')}}).learned,false);
api.resetPadding(storage);assert.equal(data.size,0);assert.equal(api.reviewSuggestion(e,g,storage).learned,false);
for(const n of [3,5,6]){const a=group(n);assert.ok(api.reviewSuggestion(a[0],a,storage));}
const html=fs.readFileSync(path.join(__dirname,'app/index.html'),'utf8');
assert.ok(html.includes('editQuad=rotatedQuad(suggestion.quad,editRotation)'));
assert.ok(html.indexOf('if(!ok){alert(')<html.indexOf('if(learningSuggestion)window.DocFixManualEdit?.recordPadding'));
assert.ok(html.includes('edit-reset-learning'));
console.log('PASS review-only learned margins, complete groups, privacy, neighbour/partial guards, reset and confirmed edit integration');
