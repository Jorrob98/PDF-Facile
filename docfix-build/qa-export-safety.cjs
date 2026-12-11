'use strict';
// DocFix offline workflow regression. Synthetic canvases; no user data.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'app/index.html'),'utf8');
const begin=src.indexOf('async function normalizeKnownCard('),end=src.indexOf('// Never let an earlier 2-up success hide',begin);
assert.ok(begin>0&&end>begin,'multi-card normalization source is present');
const mock={
 DocFixScanner:{
  validQuad:q=>Array.isArray(q)&&q.length===4,
  area:q=>.24,
  process:()=>({width:840,height:540})
 },
 DocFixOnePass:{detect:()=>null},
 DocFixBlueCardOrientation:{decide:()=>null},
 DocFixGroup2:{recognizeMRZOrientation:()=>({trustworthy:false,angle:0})}
};
const quad=[{x:.12,y:.18},{x:.82,y:.18},{x:.82,y:.65},{x:.12,y:.65}];
const factory=new Function('window','cropMode','rotate','expandQuadSafe','fineDeskewCard','qualityAudit',
 'textLines','inferTextOrientation','console',src.slice(begin,end)+';return normalizeKnownCard;');
const normalize=factory(mock,()=> 'smart',c=>c,q=>q,()=>({applied:false,verified:true}),
 ()=>({review:false,issues:[],metrics:{}}),()=>({vertical:false}),
 async()=>({trustworthy:false,angle:0}),console);
module.exports=(async()=>{
 const original={width:1200,height:1600};
 const unverified=await normalize(original,quad,'prova',.89,{multiSafe:true,cardKind:'generic',sourceVerified:false});
 assert.equal(unverified.cropVerified,false,'unverified synthetic crop is not physically proven');
 assert.equal(unverified.manualPending,true,'unverified synthetic crop requires review before PDF export');
 const verified=await normalize(original,quad,'prova',.89,{multiSafe:true,cardKind:'generic',sourceVerified:true});
 assert.equal(verified.cropVerified,true,'validated quad retains auto-crop');
 assert.equal(verified.manualPending,false,'physically verified crop must not require manual work');
 // Exercise the current renderer handlers and the real atomic editor
 // module rather than matching obsolete inline assignment strings.
 const manual=require('./app/docfix-manual-edit.js');
 const start=src.indexOf('function commitEditor(mode,next=false){'),end=src.indexOf('function sameSelectedFile',start);
 assert.ok(start>=0&&end>start,'current editor handlers present');
 function editFixture(mode,fail=false,split=false,next=false){
  const original={width:1200,height:1600},previous={width:840,height:540};
  const entry={kind:'raster',original,processed:previous,rotation:0,manualPending:true,cropVerified:false,geometryReview:true,review:true,manualSplitPair:split};
  const source={width:1600,height:1200},scratch={width:840,height:540};
  const buttons={},alerts=[],events=[],opened=[];let saves=0,closes=0,repaints=0;
  const second={original:{width:1200,height:1600},processed:{width:840,height:540},manualPending:true};
  const pages=[entry,second];
  const nextCrop=new Function(src.slice(src.indexOf('function nextPendingCrop('),src.indexOf('function openCorrection('))+';return nextPendingCrop;')();
  const win={DocFixManualEdit:manual,DocFixScanner:{validQuad:mock.DocFixScanner.validQuad,process:()=>scratch}};
  const run=new Function('window','editIndex','busy','exporting','emergencyExporting','entries','editSource','editRotation','editQuad','rotatedQuad','qualityAudit','lastPdfSize','saveManualRecovery','closeCorrection','repaint','document','CustomEvent','alert','$','nextPendingCrop','openCorrection',
    src.slice(start,end)+';return commitEditor;')(win,0,false,false,false,pages,source,90,quad,q=>q,()=>{if(fail)throw Error('quality failure');return {review:false,issues:[]}},null,()=>{saves++},()=>{closes++},()=>{repaints++},{dispatchEvent:e=>events.push(e)},function(name,options){this.name=name;this.detail=options.detail},m=>alerts.push(m),id=>buttons[id]||(buttons[id]={}),nextCrop,i=>opened.push(i));
  assert.equal(typeof run,'function');
  buttons[next?'edit-next':mode==='crop'?'edit-apply':'edit-full'].onclick();
  if(fail||split&&mode==='full'){
   assert.equal(entry.manualPending,true);assert.equal(entry.processed,previous);assert.equal(saves,0);assert.equal(closes,0);assert.equal(alerts.length,1);
   if(fail&&mode==='crop')assert.equal(scratch.width,1);
  }else{
   assert.equal(entry.manualPending,false);assert.equal(entry.cropped,mode==='crop');assert.equal(entry.processed,mode==='crop'?scratch:source);assert.equal(entry.rotation,90);
   assert.equal(entry.sourceQuad,mode==='crop'?quad:null);assert.equal(saves,1);assert.equal(closes,1);assert.equal(repaints,1);assert.equal(events.length,1);
  }
  assert.equal(original.width,1200);assert.equal(previous.width,840);
  assert.deepEqual(opened,next&&!fail?[1]:[]);assert.equal(second.manualPending,true);assert.equal(second.processed.width,840);
 }
 editFixture('full');editFixture('crop');editFixture('crop',true);editFixture('full',true);editFixture('full',false,true);editFixture('crop',false,false,true);editFixture('crop',true,false,true);
 const eStart=src.indexOf('async function exportPdf(){'),eEnd=src.indexOf('// Emergency save is deliberately independent',eStart);
 const emergencyStart=src.indexOf('async function saveAvailablePages(){');
 const emergencyEnd=src.indexOf("$('download-ready').onclick",emergencyStart);
 assert.ok(eStart>=0&&eEnd>eStart&&emergencyEnd>emergencyStart);
 const statusMessages=[];
 const exportPdf=new Function('busy','exporting','emergencyExporting','pending','entries','status',
  src.slice(eStart,eEnd)+';return exportPdf;')(
   false,false,false,[],[{manualPending:true}],m=>statusMessages.push(m));
 await exportPdf();
 const saveAvailablePages=new Function('exporting','emergencyExporting','entries','status',
  src.slice(emergencyStart,emergencyEnd)+';return saveAvailablePages;')(
  false,false,[{manualPending:true}],m=>statusMessages.push(m));
 await saveAvailablePages();
 assert.equal(statusMessages.length,2,'both PDF export routes must fail closed on unconfirmed crop');
 assert.ok(statusMessages.every(m=>m.includes('bordi')),'user gets actionable correction instruction');
 console.log('DocFix export safety PASS: provisional pairs blocked, verified pairs free, both export routes fail closed');
})();
