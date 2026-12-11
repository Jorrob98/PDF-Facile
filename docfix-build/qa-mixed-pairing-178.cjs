'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.join(__dirname,'app',f),'utf8'),src=read('ocr-max.js'),html=read('index.html');
const clip=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i);return s.slice(i,j);};
const plan=new Function(clip(src,'function cfValid(','function localScore(')+clip(src,'function pairHints(',' function decorate(entries){')+';return planMixedPairOrder;')();
const E=(id,side,type='cie')=>({kind:'raster',splitCount:1,cropVerified:true,ocrState:'ready',ocrResult:{confidence:.97,documentHint:{type,side},pairingEvidence:id,structuredFields:[{name:'Numero documento',value:id}]}});
const af=E('XX1234567','fronte'),ar=E('XX1234567','retro'),bf=E('YY2345678','fronte','licence'),br=E('YY2345678','retro','licence');
const pdf={kind:'vector',sourcePageIndex:0},page={kind:'raster',pageProtected:true},unknown={kind:'raster'};
const input=[ar,af,pdf,br,bf,page];const r=plan(input);
assert.deepEqual(r.order,[1,0,2,4,3,5]);assert.equal(r.pairs,2);assert.equal(r.changed,true);
assert.deepEqual(input,[ar,af,pdf,br,bf,page]);
assert.equal(plan([ar,pdf,af]),null);
assert.equal(plan([ar,page,af]),null);
assert.equal(plan([ar,unknown,af]),null);
assert.equal(plan([ar,{...af,splitCount:4}]),null);
assert.equal(plan([ar,{...af,contactGroup:true}]),null);
assert.equal(plan([ar,af,{...af}]),null);
assert.deepEqual(plan([ar,af,pdf,br,unknown,bf]).order,[1,0,2,3,4,5]);
assert.deepEqual(plan([af,ar,pdf]).order,[0,1,2]);
const host=clip(html,'function autoPairVerifiedCards(){','window.DocFixOcrHost=Object.freeze');
function invoke(manuallyOrdered){
 let entries=input.slice(),saved=0;
 const run=new Function('entries','manuallyOrdered','window','$','repaint','checkpointManualOrder','status',
 'let busy=false,processing=false,exporting=false,emergencyExporting=false,pending=[],failedSources=[],restoringPdfPlan=false,lastPdfSize=4;'+host+';return {changed:autoPairVerifiedCards(),entries};');
 const out=run(entries,manuallyOrdered,{DocFixOCRMax:{planMixedPairOrder:plan}},()=>({hidden:true}),()=>{},()=>{saved++},()=>{});
 return {...out,saved};
}
assert.deepEqual(invoke(false).entries,[af,ar,pdf,bf,br,page]);
assert.equal(invoke(false).saved,1);assert.deepEqual(invoke(true).entries,input);assert.equal(invoke(true).saved,0);
console.log('PASS mixed OCR pairing preserves fixed page positions, does not cross boundaries, does not change manual or uncertain groups');
