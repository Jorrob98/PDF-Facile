'use strict';
const assert=require('node:assert/strict');
const api=require('./app/recovery-pdf-plan.js');
const quad=[{x:.1,y:.1},{x:.9,y:.1},{x:.9,y:.9},{x:.1,y:.9}];
const d={version:1,mode:'crop',width:800,height:1200,rotation:90,quad};
const sparse=new Array(2);sparse[0]=quad;
assert.throws(()=>api.validate({version:3,kind:'cards',count:2,width:800,height:1200,anchors:sparse,pages:[{index:0,rank:0}]}));
for(let n=0;n<10000;n++){
 const original={width:800,height:1200},previous={width:500,height:300},other={width:400,height:300},otherPreview={width:300,height:200};
 const first={original,processed:previous},second={original:other,processed:otherPreview};
 const plan=[{entry:first,edit:d},{entry:second,edit:null}];
 const helpers={rotate:()=>({width:1200,height:800}),rotatedQuad:q=>q,validQuad:()=>true,crop:()=>other,quality:()=>({review:false,issues:[]})};
 assert.equal(api.stage(plan,helpers),null);
 assert.equal(api.stage(plan,{...helpers,rotate:()=>previous}),null);
 let scratch;
 assert.equal(api.stage(plan,{...helpers,crop:()=>scratch={width:0,height:300}}),null);
 assert.equal(scratch.height,1);
 assert.equal(api.stage(plan,{...helpers,crop:()=>({width:700,height:440}),quality:()=>({review:false})}),null);
 assert.equal(first.processed,previous);assert.equal(second.processed,otherPreview);
 assert.equal(original.width,800);assert.equal(original.height,1200);
 assert.equal(previous.width,500);assert.equal(previous.height,300);
 assert.equal(other.width,400);assert.equal(other.height,300);
 assert.equal(otherPreview.width,300);assert.equal(otherPreview.height,200);
 const recovered=api.stage(plan,{...helpers,crop:()=>({width:700,height:440})});
 assert.equal(recovered.length,2);assert.equal(recovered[0].manualPending,true);
 assert.equal(recovered[0].cropVerified,false);assert.equal(recovered[0].original,original);
 assert.equal(recovered[1],second);
}
console.log('PASS 10000 simulated recovery ownership cycles, alias rejection, invalid canvas and quality rejection, sparse anchors, originals preserved');
