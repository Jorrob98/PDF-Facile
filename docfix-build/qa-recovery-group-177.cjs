'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'app',f),'utf8');
const clip=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i);return s.slice(i,j);};
const html=read('index.html'),cv=read('docfix-opencv-geometry.js');
const validQuad=new Function(clip(html,'function validQuad(','function downsample(')+';return validQuad;')();
const overlap=new Function('const area=q=>Math.abs(q.reduce((s,p,i)=>s+p.x*q[(i+1)%q.length].y-p.y*q[(i+1)%q.length].x,0))/2;'+clip(cv,'function overlap(','function consensus(')+';return overlap;')();
const window={DocFixScanner:{validQuad,resize:c=>c},DocFixOpenCV:{overlap}};
for(const name of ['card-quad-audit.js','card-pair-proof.js','docfix-vision-supervisor.js','docfix-landscape-orientation.js'])new Function('window',read(name))(window);
const recoverCode=clip(html,'function verifyRecoveredGroup(','async function makeImageEntriesPrimary(');
const pad=clip(html,'function expandQuadSafe(','// Preserve the bottom MRZ');
const verify=new Function('window',pad+recoverCode+';return verifyRecoveredGroup;')(window);
const W=880,H=1000,quad=(x,y,w,h)=>[{x:x/W,y:y/H},{x:(x+w)/W,y:y/H},{x:(x+w)/W,y:(y+h)/H},{x:x/W,y:(y+h)/H}];
const rects=[[220,45,280,420],[245,535,280,420]];
function fixture(rectangles){
 const pixels=new Uint8ClampedArray(W*H*4);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const v=rectangles.some(([l,t,w,h])=>x>=l&&x<l+w&&y>=t&&y<t+h)?220:55;
  const i=(y*W+x)*4;pixels[i]=pixels[i+1]=pixels[i+2]=v;pixels[i+3]=255;
 }
 return {width:W,height:H,getContext:()=>({getImageData:()=>({data:pixels})})};
}
const original=fixture(rects),group=rects.map(r=>({quad:quad(...r),agreement:true,independent:true,matchedSides:4}));
const approved=verify(original,group);
assert.equal(approved.length,2);assert.ok(approved.every(c=>c.physicallyVerified));
assert.equal(verify(fixture(rects.slice(0,1)),group),null);
assert.equal(verify(original,[group[0],{...group[1],independent:false}]),null);
assert.equal(verify(original,[group[0],group[0]]),null);
assert.equal(verify(original,[group[0],{...group[1],quad:quad(260,540,240,390)}]),null);
const originalAudit=window.DocFixQuadAudit;
window.DocFixQuadAudit={inspectRGBA:()=>({verified:true,quad:group[0].quad,support:{sidesOk:4,coverage:[.9,.9,.9,.8],strength:50,areaChange:1}})};
assert.equal(verify(original,group),null);window.DocFixQuadAudit=originalAudit;
const old=()=>({kind:'raster',original,processed:{width:600,height:400},cropVerified:false,sourceQuad:group[0].quad});
async function recover({prior=[old()],texture=group,refined=group,fail=false,alias=false,portrait=false}={}){
 const owned=[];let calls=0;
 const ctx={...window,DocFixScanner:{...window.DocFixScanner,process(){calls++;if(fail&&calls===2)throw Error('test');if(alias)return prior[0].processed;const c={width:280,height:420};owned.push(c);return c;}},
  DocFixOpenCV:{overlap,detectTextureGroups:async()=>texture,detect:async()=>group},
  DocFixVisionSupervisor:{...window.DocFixVisionSupervisor,proposeGroup:async()=>refined},
  DocFixPortraitPairRetry:{detect:()=>portrait?group:null},
  DocFixGroup2:{recognizeMRZOrientation:()=>({trustworthy:true,angle:90})}};
 const make=new Function('window','makeImageEntriesPrimary','documentMode','cropMode','nearlyBlankCandidate','rotate','qualityAudit',
  pad+recoverCode+';return makeImageEntriesBase;')(ctx,async()=>prior,()=> 'auto',()=> 'smart',()=>false,
  c=>{const r={width:c.height,height:c.width};owned.push(r);return r;},()=>({review:false,issues:[],metrics:{}}));
 return {result:await make({name:'fixture.jpg'},1),owned,prior,calls};
}
(async()=>{
 const good=await recover();assert.equal(good.result.length,2);assert.ok(good.result.every(e=>e.cropVerified&&!e.manualPending&&!e.orientationReview&&!e.review));assert.equal(good.prior[0].processed.width,1);assert.equal(good.owned.filter(c=>c.width>1).length,2);
 const same=await recover({prior:[old(),{...old(),sourceQuad:group[1].quad}]});assert.equal(same.result.length,2);assert.ok(same.result.every(e=>e.cropVerified));
 const missing=await recover({texture:[],portrait:true});assert.equal(missing.result.length,2);assert.ok(missing.result.every(e=>e.cropVerified));
 const weak=await recover({refined:null});assert.equal(weak.result.length,2);assert.ok(weak.result.every(e=>e.manualPending&&!e.cropVerified));
 const kept=await recover({prior:[{...old(),cropVerified:true}]});assert.equal(kept.result,kept.prior);assert.equal(kept.calls,0);assert.equal(kept.prior[0].processed.width,600);
 for(const opts of [{fail:true},{alias:true}]){
  const failed=await recover(opts);assert.equal(failed.result,failed.prior);assert.equal(failed.prior[0].processed.width,600);assert.ok(failed.owned.every(c=>c.width===1));
 }
 assert.equal(original.width,W);assert.equal(original.height,H);
 const orient=window.DocFixLandscapeOrientation;
 const page={kind:'raster',processed:{width:640,height:400},sourceQuad:group[0].quad,cropVerified:true,textureRecovery:true,visionGroupAgreement:true,orientationReview:true,review:true,manualPending:false,geometryReview:false,qualityReview:false};
 assert.equal(orient.apply(page,{angle:0},c=>c),true);assert.equal(page.review,false);
 const blocked={...page,ocrOrientationState:null,orientationReview:true,review:true,qualityReview:true};assert.equal(orient.apply(blocked,{angle:0},c=>c),true);assert.equal(blocked.review,true);
 const orientCode=clip(html,'async function retireTimedOutOsd(','/* V49.1:');
 for(const [degrees,confidence,expected] of [[90,20,270],[180,20,180],[0,20,0],[null,20,null],['',20,null],[45,20,null],[90,14,null],[90,Infinity,null]]){
  const input={width:2000,height:1200},small={width:1350,height:810};
  const run=new Function('window','osdWorker','deadline','Date',
   'let tesseractPromise=null,osdCooldownUntil=0;'+orientCode+';return inferTextOrientation;')(
    {DocFixScanner:{resize:()=>small}},async()=>({detect:async()=>({data:{orientation_degrees:degrees,orientation_confidence:confidence}})}),async p=>p,Date);
  const r=await run(input);assert.equal(r.trustworthy,expected!==null);if(expected!==null)assert.equal(r.angle,expected);
  assert.equal(small.width,1);assert.equal(input.width,2000);
 }
 console.log('PASS synthetic source-pixel perimeter audit; recovery, same-count replacement, missed texture pair, weak evidence, existing verified crop, failure/alias rollback, orientation and cleanup');
})().catch(error=>{console.error(error);process.exitCode=1;});
