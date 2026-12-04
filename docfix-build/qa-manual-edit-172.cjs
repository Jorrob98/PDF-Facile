'use strict';
const assert=require('node:assert/strict'),api=require('./app/docfix-manual-edit.js');
const original={width:800,height:500},source={width:500,height:800},previous={width:400,height:250},quad=[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];
const entry=()=>({original,processed:previous,rotation:0,manualPending:true,cropVerified:false,geometryReview:true,review:true});
const h={validQuad:()=>true,rotatedQuad:q=>q,crop:()=>({width:400,height:700}),quality:()=>({review:false,issues:[]})};
let e=entry(),scratch;
assert.equal(api.commit(e,source,90,quad,'crop',{...h,crop:()=>scratch={width:400,height:700},quality:()=>{throw Error('bad quality');}}),false);
assert.deepEqual(e,entry());assert.equal(scratch.width,1);assert.equal(previous.width,400);assert.equal(source.width,500);assert.equal(original.width,800);
assert.equal(api.commit(e,source,90,quad,'crop',{...h,crop:()=>({width:0,height:0})}),false);assert.deepEqual(e,entry());
assert.equal(api.commit(e,source,90,quad,'crop',{...h,validQuad:()=>false}),false);assert.deepEqual(e,entry());
assert.equal(api.commit(e,source,90,quad,'crop',h),true);assert.equal(e.cropVerified,true);assert.equal(e.manualPending,false);assert.equal(e.userOrientationConfirmed,true);
e=entry();e.manualSplitPair=true;assert.equal(api.commit(e,source,90,quad,'full',h),false);assert.equal(e.processed,previous);
e=entry();assert.equal(api.commit(e,source,90,quad,'full',h),true);assert.equal(e.processed,source);assert.equal(e.cropped,false);
for(let n=0;n<10000;n++){const e=entry();assert.equal(api.commit(e,source,90,quad,'crop',{...h,quality:()=>{throw Error('simulated')}}),false);assert.equal(e.processed,previous);assert.equal(e.manualPending,true);}
console.log('PASS manual editor: atomic application, invalid geometry and quality failure, 10000 simulated failure cycles');
