'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const app=path.join(__dirname,'..','app'),vs=fs.readFileSync(path.join(app,'docfix-vision-supervisor.js'),'utf8'),cv=fs.readFileSync(path.join(app,'docfix-opencv-geometry.js'),'utf8');
const clip=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert.ok(i>=0&&j>i);return s.slice(i,j)};
const geom=new Function(clip(cv,'const area=q=>','const cross=')+clip(cv,'function overlap(','function consensus(')+';return {area,overlap};')();
const window={DocFixOpenCV:{overlap:geom.overlap}};
const W=1800,H=3000;
function tilted(n,angle){const contours=Array.from({length:n},(_,i)=>{const a=(i%2?angle:-angle)*Math.PI/180,cx=450+(i%2)*900,cy=300+Math.floor(i/2)*600;return {quad:[[-240,-150],[240,-150],[240,150],[-240,150]].map(([x,y])=>({x:(cx+x*Math.cos(a)-y*Math.sin(a))/W,y:(cy+x*Math.sin(a)+y*Math.cos(a))/H})),methods:['gradient','luminance']};});return {contours,regions:contours.map(c=>{const q=c.quad,l=Math.min(...q.map(p=>p.x))-.006,r=Math.max(...q.map(p=>p.x))+.006,t=Math.min(...q.map(p=>p.y))-.004,b=Math.max(...q.map(p=>p.y))+.004;return {quad:[{x:l,y:t},{x:r,y:t},{x:r,y:b},{x:l,y:b}],methods:['independent-regions','consensus']};})};}
const pure=new Function('window',clip(vs,'const area=q=>','function cyclicAlign(')+clip(vs,'function provisionalDenseGroup(','// Independent source-pixel diagnostic')+';return provisionalDenseGroup;')(window);
let count=0;
for(const n of [4,6,10])for(const a of [15,25,30,35]){const f=tilted(n,a),out=pure(f.contours.slice().reverse(),f.regions,W,H);assert.equal(out?.length,n,'angle '+a);assert.ok(out.every((c,i)=>c.denseReviewOnly&&!c.agreement&&!c.physicallyVerified&&geom.overlap(c.quad,f.contours[i].quad).iou>.96));count++;}
for(const type of ['shift','oversized','duplicate','wrongShape','unmatched','overlap','45-degree-abstention']){const f=tilted(6,type==='45-degree-abstention'?45:25);
 if(type==='shift')f.regions[0].quad=f.regions[0].quad.map(p=>({x:p.x+.04,y:p.y}));
 if(type==='oversized')f.regions[0].quad=f.regions[0].quad.map(p=>({x:.25+(p.x-.25)*1.3,y:.1+(p.y-.1)*1.3}));
 if(type==='duplicate')f.contours[1].quad=f.contours[0].quad;
 if(type==='wrongShape')f.contours[0].quad=f.contours[0].quad.map(p=>({x:p.x,y:.1+(p.y-.1)*.45}));
 if(type==='unmatched')f.regions.pop();
 if(type==='overlap')f.regions[1].quad=f.regions[0].quad;
 assert.equal(pure(f.contours,f.regions,W,H),null,type);count++;}
console.log('PASS '+count+' tilted matching and ambiguous region rejection cases');
