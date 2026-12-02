'use strict';
const assert=require('node:assert/strict');
const api=require('./app/recovery-edit.js');
const item={id:1,file:{name:'fixture.jpg',type:'image/jpeg'}};
const quad=[{x:.05,y:.1},{x:.95,y:.1},{x:.95,y:.9},{x:.05,y:.9}];
const edit={version:1,mode:'crop',width:800,height:1200,rotation:90,quad};
const fixture=()=>({kind:'raster',sourceIndex:1,original:{width:800,height:1200},processed:{width:500,height:300},cropVerified:true});
const sparse=Array(4);sparse[0]=quad[0];assert.equal(api.validQuad(sparse),false);assert.equal(api.validQuad(Array(4)),false);
let count=0;
const cycles=Number(process.env.DOCFIX_FAILURE_CYCLES||10000),start=performance.now();
for(let i=0;i<cycles;i++){
 const e=fixture(),original=e.original,previous=e.processed,source={width:1200,height:800},result={width:700,height:440};
 const helpers={rotate:()=>source,rotatedQuad:q=>q,validQuad:api.validQuad,crop:()=>result,quality:()=>({review:false,issues:[],metrics:{}})};
 switch(i%5){
 case 0: assert.throws(()=>api.restore(item,[e],edit,{...helpers,quality:()=>{throw Error('injected quality failure')}}));assert.equal(result.width,1);assert.equal(source.width,1);break;
 case 1: assert.equal(api.restore(item,[e],edit,{...helpers,validQuad:()=>false}),false);assert.equal(source.width,1);break;
 case 2: result.height=0;assert.equal(api.restore(item,[e],edit,helpers),false);assert.equal(result.width,1);assert.equal(source.width,1);break;
 case 3: assert.throws(()=>api.restore(item,[e],edit,{...helpers,quality:()=>{throw Error('injected quality failure')},crop:()=>previous}));assert.equal(source.width,1);break;
 case 4: assert.equal(api.restore(item,[e],{...edit,mode:'full',quad:null},{...helpers,quality:(c,q)=>{assert.equal(q,null);return {review:false}}}),true);assert.equal(e.processed,source);assert.equal(source.width,1200);assert.equal(previous.width,1);assert.equal(e.manualPending,true);break;
 }
 assert.equal(original.width,800);assert.equal(original.height,1200);
 if(i%5!==4){assert.equal(e.processed,previous);assert.equal(previous.width,500);assert.equal(previous.height,300);assert.equal(e.cropVerified,true);}
 count++;
}
console.log(JSON.stringify({pass:true,cycles:count,elapsedMs:Math.round(performance.now()-start),rssMiB:Math.round(process.memoryUsage().rss/1048576),scope:'synthetic recovery failure and ownership only'}));
