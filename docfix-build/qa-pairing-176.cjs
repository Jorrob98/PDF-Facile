'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'app',f),'utf8');
const src=read('ocr-max.js'),html=read('index.html');
const clip=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i);return s.slice(i,j);};
const {planVerifiedPairOrder:plan,pairingEvidence:evidence}=new Function(
 'const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));'+clip(src,'function cfValid(','function localScore(')+
 clip(src,'function pairHints(',' function decorate(entries){')+';return {planVerifiedPairOrder,pairingEvidence};')();
const hint={type:'licence',side:'fronte'};
const text=id=>'PATENTE DI GUIDA\nCOGNOME TEST\nNOME ESEMPIO\nNUMERO DOCUMENTO '+id;
const pass=(name,id,confidence=96)=>({name,text:text(id),confidence});
assert.equal(evidence([pass('natural','AA1234567'),pass('contrast','AA1234567')],hint),'AA1234567');
assert.equal(evidence([pass('natural','AA1234567')],hint),null);
assert.equal(evidence([pass('natural','AA1234567'),pass('natural','AA1234567')],hint),null);
assert.equal(evidence([pass('natural','AA1234567'),pass('contrast','AA1234567'),pass('bw','AA1234568')],hint),null);
assert.equal(evidence([pass('natural','AA1234567'),pass('contrast','AA1234567',70)],hint),null);
const E=(id,side,type='cie')=>({kind:'raster',cropVerified:true,ocrState:'ready',ocrResult:{confidence:.97,documentHint:{type,side},pairingEvidence:id,structuredFields:[{name:'Numero documento',value:id}]}});
const af=E('AA1234567','fronte'),ar=E('AA1234567','retro'),bf=E('BB2345678','fronte','licence'),br=E('BB2345678','retro','licence');
const disordered=[ar,bf,br,af];
assert.deepEqual(plan(disordered).order,[3,0,1,2]);
assert.deepEqual(disordered,[ar,bf,br,af]);
assert.equal(plan([af,ar,bf,br]).changed,false);
for(const list of [[af,ar,{...ar},bf],[af,{...ar,kind:'vector'}],[af,{...ar,geometryReview:true}],[af,{...ar,ocrState:'working'}],[af,br],[af,af],[{...af,pairLabel:'existing'},ar],[af,{...ar,ocrResult:{...ar.ocrResult,pairingEvidence:null}}],[af,{...ar,ocrResult:{...ar.ocrResult,pairingEvidence:'AA1234568'}}]])assert.equal(plan(list),null);
const host=clip(html,'function autoPairVerifiedCards(){','window.DocFixOcrHost=Object.freeze');
function invoke(overrides={}){
 const state={entries:disordered.slice(),manuallyOrdered:false,busy:false,processing:false,exporting:false,emergencyExporting:false,pending:[],failedSources:[],restoringPdfPlan:false,editorHidden:true,lastPdfSize:99,...overrides};
 let saved=0,repainted=0,message='';
 const fn=new Function('state','window','$','repaint','checkpointManualOrder','status',
 'let {entries,manuallyOrdered,busy,processing,exporting,emergencyExporting,pending,failedSources,restoringPdfPlan,lastPdfSize}=state;'+host+
 ';const changed=autoPairVerifiedCards();return {changed,entries,lastPdfSize};');
 const r=fn(state,{DocFixOCRMax:{planVerifiedPairOrder:overrides.plan||plan}},()=>({hidden:state.editorHidden}),()=>{repainted++;},()=>{saved++;},s=>{message=s;});
 return {...r,saved,repainted,message};
}
const good=invoke();assert.equal(good.changed,true);assert.deepEqual(good.entries,[af,ar,bf,br]);assert.equal(good.saved,1);assert.equal(good.repainted,1);assert.equal(good.lastPdfSize,null);
for(const guard of [{manuallyOrdered:true},{busy:true},{processing:true},{exporting:true},{emergencyExporting:true},{pending:[{}]},{failedSources:[{}]},{restoringPdfPlan:true},{editorHidden:false},{plan:()=>({changed:true,order:[0,0,1,2]})}]){
 const r=invoke(guard);assert.equal(r.changed,false);assert.deepEqual(r.entries,disordered);assert.equal(r.saved,0);
}
assert.ok(src.includes('host()?.onOcrComplete?.()'));
assert.ok(html.includes('onOcrComplete:autoPairVerifiedCards'));
assert.ok(clip(html,'async function exportPdf(){','// When borders have NOT').includes('autoPairVerifiedCards();'));
console.log('PASS actual OCR consensus, complete card ordering and application guards; original objects preserved');
