'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const app=path.join(__dirname,'..','app'),cv=fs.readFileSync(path.join(app,'docfix-opencv-geometry.js'),'utf8'),vs=fs.readFileSync(path.join(app,'docfix-vision-supervisor.js'),'utf8');
const clip=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert.ok(i>=0&&j>i);return s.slice(i,j)};
const eligible=new Function(clip(cv,'function rotatedRegionEligible(','function textureGroups(')+';return rotatedRegionEligible;')();
let n=0;
for(const angle of [0,15,25,35,45]){const a=angle*Math.PI/180,w=112,h=70,b={width:w*Math.cos(a)+h*Math.sin(a),height:w*Math.sin(a)+h*Math.cos(a)};assert.equal(eligible(b,{size:{width:w,height:h}},w*h*.9,640,384),true);n++;}
for(const x of [{w:100,h:100,m:9000,bw:120,bh:120},{w:120,h:30,m:3000,bw:130,bh:80},{w:100,h:60,m:1000,bw:120,bh:120},{w:100,h:60,m:7000,bw:120,bh:120},{w:100,h:60,m:5000,bw:190,bh:160},{w:NaN,h:60,m:5000,bw:120,bh:120}]){assert.equal(eligible({width:x.bw,height:x.bh},{size:{width:x.w,height:x.h}},x.m,640,384),false);n++;}
const geom=new Function(clip(cv,'const area=q=>','const cross=')+clip(cv,'function overlap(','function consensus(')+';return {area,overlap};')();
const pure=new Function('window',clip(vs,'const area=q=>','function cyclicAlign(')+clip(vs,'function provisionalDenseGroup(','// Independent source-pixel diagnostic')+';return provisionalDenseGroup;')({DocFixOpenCV:{overlap:geom.overlap}});
function fixture(n,cy0=330){
 const contours=Array.from({length:n},(_,i)=>{const a=(i%2?45:-45)*Math.PI/180,cx=450+(i%2)*900,cy=cy0+Math.floor(i/2)*585;return {quad:[[-240,-150],[240,-150],[240,150],[-240,150]].map(([x,y])=>({x:(cx+x*Math.cos(a)-y*Math.sin(a))/1800,y:(cy+x*Math.sin(a)+y*Math.cos(a))/3000})),methods:['gradient','luminance']};});
 const regions=contours.map(({quad:q})=>{const l=Math.min(...q.map(p=>p.x))-.006,r=Math.max(...q.map(p=>p.x))+.006,t=Math.min(...q.map(p=>p.y))-.004,b=Math.max(...q.map(p=>p.y))+.004;return {quad:[{x:l,y:t},{x:r,y:t},{x:r,y:b},{x:l,y:b}],methods:['independent-regions','consensus']};});
 return {contours,regions};
}
for(const count of [4,6,10]){
 const {contours,regions}=fixture(count),out=pure(contours,regions,1800,3000);assert.equal(out?.length,count);assert.ok(out.every(x=>x.denseReviewOnly&&!x.physicallyVerified&&!x.agreement));n++;
}
const near=fixture(4,300);assert.equal(pure(near.contours,near.regions,1800,3000),null);n++;
console.log('PASS '+n+' rotated eligibility and review-only matching cases');

 // Photo-residual groups must match an independent ink family; repeated
 // thresholds alone, overlaps and frame-touching regions cannot authorize.
 const pair=new Function(clip(cv,'const area=q=>','const cross=')+clip(cv,'function overlap(','function consensus(')+clip(cv,'function photoPairRegions(','function textureGroups(')+clip(cv,'function agreeTextureGroups(','async function detectTextureGroups(')+';return photoPairRegions;')();
 const box=(l,t,r,b)=>[{x:l,y:t},{x:r,y:t},{x:r,y:b},{x:l,y:b}];
 const a=[box(.12,.12,.87,.40),box(.12,.48,.87,.76)],b=[box(.13,.13,.86,.39),box(.13,.49,.86,.75)];
 const ink={family:'ink',boxes:a},res={family:'photo-residual',boxes:b};
 const result=pair([ink,res]);
 assert.equal(result.length,2);assert.ok(result.every(x=>x.needsReview&&!x.physicallyVerified));
 for(const invalid of [[res,res],[ink,ink],[ink,{...res,boxes:[b[0]]}],[ink,{...res,boxes:[b[0],b[0]]}],[ink,{...res,boxes:[b[0],b[1],box(.2,.8,.7,.95)]}],[{...ink,boxes:[box(0,.12,.87,.40),a[1]]},{...res,boxes:[box(0,.13,.86,.39),b[1]]}]])assert.equal(pair(invalid).length,0);
 console.log('PASS photo residual region consensus: two families required, duplicate and frame vetoes, review gate retained');
