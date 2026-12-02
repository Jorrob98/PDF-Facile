'use strict';
const assert=require('node:assert/strict');
const {orderSources}=require('./app/recovery-order.js');
const a={id:1,file:{name:'same.jpg'}},b={id:2,file:{name:'same.jpg'}},c={id:3,file:{name:'x.pdf'}},sources=[a,b,c];
const pages=ids=>ids.map(sourceIndex=>({sourceIndex}));
assert.deepEqual(orderSources(sources,pages([3,1,2])),[c,a,b]);assert.deepEqual(sources,[a,b,c]);
assert.deepEqual(orderSources(sources,pages([2,3,1])),[b,c,a]);
for(const [s,p] of [[sources,pages([1,1,3])],[sources,pages([1,2])],[sources,pages([1,2,4])],[[a,a,c],pages([1,2,3])],[sources,[{sourceIndex:1},null,{sourceIndex:3}]],[sources,Array(3)],[[a,b,c,null],pages([1,2,3,4])]])assert.equal(orderSources(s,p),null);
let count=0;
function permutations(xs){if(!xs.length)return [[]];return xs.flatMap((x,i)=>permutations(xs.filter((_,j)=>i!==j)).map(p=>[x,...p]));}
const six=Array.from({length:6},(_,i)=>({id:i+1}));
for(const permutation of permutations(six)){const ordered=orderSources(six,pages(permutation.map(x=>x.id)));assert.deepEqual(ordered,permutation);count++;}
console.log(JSON.stringify({pass:true,permutations:count,scope:'single-page source mapping; multi-page order not inferred'}));
