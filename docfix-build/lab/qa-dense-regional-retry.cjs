'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const app=path.join(__dirname,'..','app'),vs=fs.readFileSync(path.join(app,'docfix-vision-supervisor.js'),'utf8'),cv=fs.readFileSync(path.join(app,'docfix-opencv-geometry.js'),'utf8');
const clip=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert.ok(i>=0&&j>i);return s.slice(i,j)};
const geom=new Function(clip(cv,'const area=q=>','const cross=')+clip(cv,'function overlap(','function consensus(')+';return {area,overlap};')();
const W=1800,H=3000;
function rect(x,y,w,h){return [{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];}
async function run(opts={}){
 const n=opts.n||6,quads=Array.from({length:n},(_,i)=>rect(.07+(i%2)*.5,.04+Math.floor(i/2)*.19,.28,.10));
 const regions=quads.map(q=>({quad:rect(q[0].x-.012,q[0].y-.007,.304,.114),methods:['independent-regions','consensus']}));
 const contours=quads.map(quad=>({quad,methods:['gradient','luminance']})),source={width:W,height:H},scratch=[];
 let calls=0;
 const document={createElement(){const c={width:1,height:1,getContext:()=>({drawImage(o,x,y,w,h){c.roi={x,y,w,h};}})};scratch.push(c);return c;}};
 const window={DocFixNeuralEdges:{orderPoints:q=>q,propose:async()=>null},DocFixOpenCV:{overlap:geom.overlap,detect:async c=>{
   if(c===source)return opts.global==='conflict'?[{...contours[0],quad:rect(.7,.82,.22,.11)}]:opts.global==='one'?[contours[0]]:opts.global==='two'?contours.slice(0,2):[];
   const i=calls++;if(opts.missing===i)return [];
   if(opts.duplicate===i)return [contours[0],contours[0]];
   const {x,y,w,h}=c.roi;
   return [{quad:quads[i].map(p=>({x:(p.x*W-x)/w,y:(p.y*H-y)/h})),methods:opts.weak===i?['gradient','gradient']:['gradient','luminance']}];
 }}};
 new Function('window','document',vs)(window,document);
 const out=await window.DocFixVisionSupervisor.proposeGroup(source,regions,{allowDenseProvisional:!opts.disabled});
 assert.ok(scratch.every(c=>c.width===1&&c.height===1));
 if(opts.fail){assert.equal(out,null);return;}
 assert.equal(out?.length,n);assert.ok(out.every((c,i)=>c.denseReviewOnly&&!c.agreement&&!c.physicallyVerified&&geom.overlap(c.quad,quads[i]).iou>.96));assert.equal(calls,n);
}
(async()=>{let n=0;for(const opts of [{n:4},{n:6},{n:10},{global:'one'},{global:'conflict',fail:true},{global:'two',fail:true},{missing:3,fail:true},{duplicate:2,fail:true},{weak:2,fail:true},{disabled:true,fail:true}]){await run(opts);n++;}console.log('PASS '+n+' dense regional fallback, unmatched global contour and abstention cases');})().catch(e=>{console.error(e);process.exitCode=1;});
