'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.join(__dirname,'app',f),'utf8'),html=read('index.html'),ocr=read('ocr-max.js');
const clip=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i);return s.slice(i,j);};
const stripe=new Function(clip(ocr,'function scannerStripeRGBA(','function directionalRescue(')+';return scannerStripeRGBA;')();
const W=320,H=256;
function fixture(){
 const data=new Uint8ClampedArray(W*H*4);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const ink=x%24>=9&&x%24<12&&y%21>=5&&y%21<11;
  const v=ink?43:y>=90&&y<92?180:220,i=(y*W+x)*4;
  data.set([v,v,v,255],i);
 }
 return {width:W,height:H,data};
}
const code=clip(html,'function stripePdfEligible(','window.DocFixPDFVisualQA=Object.freeze');
async function run(pages,opts={},fail=false,filter=stripe){
 const copies=[],encoded=[],qa=[];
 const doc={createElement(){
  const c={width:0,height:0,data:null,getContext(){return {
   drawImage(src){c.data=src.data.slice();},
   getImageData(){return {data:c.data.slice()};},
   putImageData(img){c.data=img.data.slice();}
  };}};copies.push(c);return c;
 }};
 const win={DocFixOCRMax:{scannerStripeRGBA:filter},DocFixGroup5:{create:async(p,{encodeJPEG})=>{
  for(const e of p)await encodeJPEG(e.processed);
  return 'pdf';
 }}};
 const api=new Function('window','document','exportLayout','jpegBytes','progress','wait','verifyRasterVisual',
 code+';return {exportRasterOffline,stripePdfEligible};')(
  win,doc,()=> 'document',async c=>{encoded.push({c,data:c.data.slice()});if(fail)throw Error('JPEG fixture failure');return new Uint8Array(2);},()=>{},async()=>{},async(b,p,m)=>qa.push({b,p,m}));
 let result,error;
 try{result=await api.exportRasterOffline(pages,opts);}catch(e){error=e;}
 return {result,error,copies,encoded,qa,eligible:api.stripePdfEligible};
}
const page=c=>({kind:'raster',pageProtected:true,processed:c});
(async()=>{
 const c=fixture(),before=c.data.slice(),p=page(c),ok=await run([p],{stripe:true});
 assert.equal(ok.result,'pdf');assert.equal(ok.copies.length,1);assert.equal(ok.copies[0].width,1);assert.equal(ok.copies[0].height,1);
 assert.equal(ok.qa[0].p[0].processed,c);assert.deepEqual(c.data,before);
 const changed=ok.encoded[0].data;assert.ok(changed.some((v,i)=>v>before[i]));
 for(let i=0;i<changed.length;i++){assert.ok(changed[i]>=before[i]&&changed[i]-before[i]<=18);if(before[i]<105||i%4===3)assert.equal(changed[i],before[i]);}
 for(const e of [{...p,kind:'vector'},{...p,pageProtected:false},{...p,screenshotProtected:true},{...p,cropped:true},{...p,manualPending:true},{...p,geometryReview:true}]){
  const r=await run([e],{stripe:true});assert.equal(r.copies.length,0);assert.equal(r.encoded[0].c,c);
 }
 for(const [pages,opts] of [[[p],{}],[[p,{kind:'vector',processed:fixture()}],{stripe:true}],[[p,{...p,pageProtected:false}],{stripe:true}]]){
  const r=await run(pages,opts);assert.equal(r.copies.length,0);
 }
 const clean=fixture();clean.data.fill(220);for(let i=3;i<clean.data.length;i+=4)clean.data[i]=255;
 const unchanged=await run([page(clean)],{stripe:true});assert.equal(unchanged.encoded[0].c,clean);assert.equal(unchanged.copies[0].width,1);
 const failed=await run([p],{stripe:true},true);assert.ok(failed.error);assert.equal(failed.copies[0].width,1);assert.deepEqual(c.data,before);assert.equal(failed.qa.length,0);
 const thrown=await run([p],{stripe:true},false,()=>{throw Error('filter fixture');});assert.ok(thrown.error);assert.equal(thrown.copies[0].width,1);assert.deepEqual(c.data,before);
 const huge={...p,processed:{width:4000,height:3000}};assert.equal(ok.eligible(huge),false);
 const retry=clip(html,"   if($('pdf-quality').value==='stripe'){","   else blob=await exportRasterOffline(entries,{enhance:");
 let calls=[],notes=[],progressed=0;
 const exec=new Function('$','entries','exportRasterOffline','console','note','progress','return (async()=>{let blob;'+retry+'return blob;})()');
 const result=await exec(()=>({value:'stripe'}),[p],async(p,opt)=>{calls.push(opt);if(opt?.stripe)throw Error('fixture validation failure');return 'plain';},{warn(){}},s=>notes.push(s),()=>progressed++);
 assert.equal(result,'plain');assert.deepEqual(calls,[{stripe:true},undefined]);assert.equal(notes.length,1);assert.equal(progressed,1);
 console.log('PASS optional stripe PDF export: bounded pixel changes, full-page eligibility, original visual reference, scratch cleanup and plain fallback');
})().catch(error=>{console.error(error);process.exitCode=1;});
