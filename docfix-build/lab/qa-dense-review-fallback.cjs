'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const app=path.join(__dirname,'..','app'),html=fs.readFileSync(path.join(app,'index.html'),'utf8'),vs=fs.readFileSync(path.join(app,'docfix-vision-supervisor.js'),'utf8'),cv=fs.readFileSync(path.join(app,'docfix-opencv-geometry.js'),'utf8');
const clip=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert.ok(i>=0&&j>i);return s.slice(i,j)};
const geom=new Function(clip(cv,'const area=q=>','const cross=')+clip(cv,'function overlap(','function consensus(')+';return {area,overlap};')();
const window={DocFixOpenCV:{overlap:geom.overlap}};
const pure=new Function('window',clip(vs,'const area=q=>','function cyclicAlign(')+clip(vs,'function provisionalDenseGroup(','async function proposeGroup(')+';return provisionalDenseGroup;')(window);
const rect=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
const quads=Array.from({length:10},(_,i)=>rect(.05+(i%2)*.5,.04+Math.floor(i/2)*.19,.40,.13));
const copy=q=>q.map(p=>({...p}));
function fixture(n){
 const contours=quads.slice(0,n).map(q=>({quad:copy(q),methods:['gradient','luminance']}));
 const regions=quads.slice(0,n).map(q=>({quad:rect(q[0].x-.008,q[0].y-.006,.416,.142),methods:['independent-regions','consensus']}));
 return {contours,regions};
}
let cases=0;
for(let n=4;n<=10;n++){
 const f=fixture(n),r=pure(f.contours.slice().reverse(),f.regions,1000,1900);
 assert.equal(r.length,n);assert.ok(r.every((x,i)=>x.denseReviewOnly&&!x.physicallyVerified&&!x.agreement&&geom.overlap(x.quad,f.contours[i].quad).iou>.96));cases++;
}
for(const type of ['tooFew','tooMany','countMismatch','oneFamily','fakeFamily','fakeRegion','overlap','duplicate','missingMatch','invalidQuad','nearFrame','sparse']){
 const f=fixture(type==='tooFew'?3:6);
 if(type==='tooMany'){while(f.regions.length<11)f.regions.push(f.regions[0]);f.contours=f.regions.slice();}
 if(type==='countMismatch')f.contours.pop();
 if(type==='oneFamily')f.contours[0].methods=['gradient','gradient'];
 if(type==='fakeFamily')f.contours[0].methods=['gradient','unknown'];
 if(type==='fakeRegion')f.regions[0].methods=['consensus'];
 if(type==='overlap')f.regions[1].quad=copy(f.regions[0].quad);
 if(type==='duplicate')f.contours[1].quad=copy(f.contours[0].quad);
 if(type==='missingMatch')f.contours[0].quad=rect(.20,.20,.18,.10);
 if(type==='invalidQuad')f.contours[0].quad[0].x=NaN;
 if(type==='nearFrame')f.regions[0].quad[0].x=0;
 if(type==='sparse')delete f.regions[1];
 assert.equal(pure(f.contours,f.regions,1000,1900),null,type);cases++;
}
async function integrated(opts={}){
 const f=fixture(10),proposed=pure(f.contours,f.regions,1000,1900),original={width:1000,height:1900},old={width:400,height:250};
 const entries=[{kind:'raster',original,processed:old,sourceQuad:quads[0],cropVerified:!!opts.verified,contactGroup:!!opts.contact}];
 let newCrops=[],called=null;
 const scan={area:geom.area,validQuad:q=>Array.isArray(q)&&q.length===4,process(){const c={width:400,height:250};newCrops.push(c);if(opts.failure&&newCrops.length===5)throw Error('crop failure');return c}};
 const win={DocFixScanner:scan,DocFixOpenCV:{detectTextureGroups:async()=>f.regions,overlap:geom.overlap},DocFixVisionSupervisor:{proposeGroup:async(o,g,settings)=>{called=settings.allowDenseProvisional;return proposed},matchGroups:()=>null},DocFixGroup2:{recognizeMRZOrientation:()=>null}};
 const deps={window:win,makeImageEntriesPrimary:async()=>entries,documentMode:()=> 'cards',cropMode:()=> 'smart',verifyRecoveredGroup:()=>null,nearlyBlankCandidate:()=>false,rotate:c=>c,qualityAudit:()=>({review:false,issues:[],metrics:{}}),console:{warn(){}}};
 const make=new Function(...Object.keys(deps),clip(html,'function planVerifiedGroupExtension(','async function makeImageEntriesPrimary(')+';return makeImageEntriesBase;')(...Object.values(deps));
 const out=await make({name:'test.png'},0);
 if(opts.verified||opts.contact||opts.failure){assert.equal(out,entries);assert.equal(old.width,400);assert.equal(called,!opts.verified&&!opts.contact);assert.ok(newCrops.slice(0,opts.failure?4:0).every(c=>c.width===1));}
 else{assert.equal(called,true);assert.equal(out.length,10);assert.ok(out.every(e=>e.original===original&&e.cropVerified===false&&e.manualPending===true&&e.geometryReview===true&&e.review===true&&e.splitCount===10));assert.equal(old.width,1);}
}
async function run(){for(const opts of [{},{verified:true},{contact:true},{failure:true}]){await integrated(opts);cases++;}console.log('PASS '+cases+' dense review-only matching, mandatory approval and rollback cases');}
run().catch(e=>{console.error(e);process.exitCode=1});
