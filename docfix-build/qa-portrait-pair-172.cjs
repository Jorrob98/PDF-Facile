'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {detectRGBA,match}=require('./app/docfix-portrait-pair-retry.js');
const w=600,h=800;
function fixture(count=2,variant=0){const d=new Uint8Array(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++){let k=(y*w+x)*4,v=215-((y/30)|0);d[k]=v;d[k+1]=v;d[k+2]=v;d[k+3]=255;}
 for(let j=0;j<count;j++){let y0=55+j*(count===3?240:335),x0=variant?90:285,ww=count===3?125:190,hh=count===3?200:300;for(let y=y0;y<y0+hh;y++)for(let x=x0;x<x0+ww;x++){let k=(y*w+x)*4,border=x-x0<4||x0+ww-x<4||y-y0<4||y0+hh-y<4,ink=(x-x0)%21<4&&y-y0>20&&y0+hh-y>20;d[k]=border?45:ink?35:130;d[k+1]=border?85:ink?35:175;d[k+2]=border?125:ink?35:205;}}
 return d;}
const rect=(x0,y0,x1,y1)=>[{x:x0,y:y0},{x:x1,y:y0},{x:x1,y:y1},{x:x0,y:y1}];
for(const variant of [0,1]){const result=detectRGBA(fixture(2,variant),w,h);assert.equal(result?.length,2);assert.ok(result.every(c=>c.fitted));const previous=[{sourceQuad:rect(.01,.01,.98,.49)},{sourceQuad:rect(.01,.49,.98,.97)}];assert.ok(match(previous,result));assert.deepEqual(match(previous.slice().reverse(),result),result.slice().reverse());assert.equal(match([previous[0],previous[0]],result),null);assert.equal(match(result.map(c=>({sourceQuad:c.quad})),result),null);}
for(const n of [0,1,3])assert.equal(detectRGBA(fixture(n),w,h),null);
assert.equal(detectRGBA(new Uint8Array(4),w,h),null);
if(process.argv[2]){const real=detectRGBA(fs.readFileSync(process.argv[2]),w,h);assert.equal(real?.length,2);assert.ok(real[0].bounds.y1<real[1].bounds.y0);console.log(JSON.stringify({privateReal:true,boxes:real.map(c=>({fitted:c.fitted,bounds:c.bounds}))}));}
console.log('PASS: two separated vertical card proposals, reverse association, no blank/single/triple false split, no unnecessary replacement');
// Actual renderer integration function with controlled canvas/audit doubles.
const source=fs.readFileSync(require('node:path').join(__dirname,'app/index.html'),'utf8');
const start=source.indexOf('function retryPortraitPair(results){'),end=source.indexOf('async function makeImageEntries(',start);
assert.ok(start>=0&&end>start);
const q1=rect(.44,.07,.78,.45),q2=rect(.45,.48,.79,.86),original={width:1200,height:1600};
let calls=0,mode='good';
const candidates=[{quad:q1,fitted:false},{quad:q2,fitted:true}];
const win={DocFixPortraitPairRetry:{detect:()=>candidates,match:()=>candidates},DocFixScanner:{validQuad:()=>true,resize:()=>({width:660,height:880}),process:()=>({width:390,height:620})},DocFixPairProof:{geometry:()=>({ok:true})},DocFixBlueCardOrientation:{decide:()=>({trustworthy:true,angle:0})},DocFixQuadAudit:{inspectCanvas:()=>{calls++;return {verified:mode!=='reject',quad:mode==='outside'?rect(.01,.01,.3,.3):q2,support:{sidesOk:4,coverage:[.8,.9,.9,.8],areaChange:.95}};}}};
const run=new Function('window','rotate','nearlyBlankCandidate','qualityAudit',source.slice(start,end)+';return retryPortraitPair;')(win,c=>({width:c.height,height:c.width}),()=>false,()=>({review:false,issues:[],metrics:{}}));
const entries=()=>[q1,q2].map(sourceQuad=>({kind:'raster',original,processed:{width:1164,height:744},sourceQuad,manualPending:true,cropVerified:false}));
let e=entries();assert.equal(run(e),true);assert.equal(calls,1);assert.equal(e[0].manualPending,true);assert.equal(e[0].cropVerified,false);assert.equal(e[1].manualPending,false);assert.equal(e[1].cropVerified,true);assert.equal(e[1].rotation,90);assert.equal(original.width,1200);
for(const v of ['reject','outside']){mode=v;e=entries();assert.equal(run(e),true);assert.ok(e.every(x=>x.manualPending&&!x.cropVerified));}
mode='good';candidates[1].lowContrast=true;e=entries();const beforeCalls=calls;assert.equal(run(e),true);assert.equal(calls,beforeCalls);assert.equal(e[1].manualPending,true);assert.equal(e[1].cropVerified,false);delete candidates[1].lowContrast;
e=entries();e[0].cropVerified=true;assert.equal(run(e),false);assert.equal(e[1].processed.width,1164);
console.log('PASS: independent physical audit, predicted-side rejection, outside-audit rejection and verified crop preservation');
