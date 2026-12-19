'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'app',f),'utf8');
const src=read('docfix-vision-supervisor.js'),cv=read('docfix-opencv-geometry.js');
const start=cv.indexOf('function overlap('),end=cv.indexOf('function consensus(',start);
assert.ok(start>=0&&end>start);
const overlap=new Function('const area=q=>Math.abs(q.reduce((s,p,i)=>s+p.x*q[(i+1)%q.length].y-p.y*q[(i+1)%q.length].x,0))/2;'+cv.slice(start,end)+';return overlap;')();
const window={DocFixOpenCV:{overlap}};
new Function('window',src)(window);
const api=window.DocFixVisionSupervisor;
const quad=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
const audit=(quad,strength=40,coverage=[.9,.9,.9,.9])=>({verified:true,quad,support:{sidesOk:4,coverage,strength}});
for(let i=0;i<1000;i++){
 const q=quad(.1+(i%10)*.001,.15,.65,.4);
 const b=q.map(p=>({x:p.x+.0003,y:p.y+.0003}));
 for(let offset=0;offset<4;offset++){
  const result=api.choose(q,q,audit(q),audit(b.slice(offset).concat(b.slice(0,offset)),41),1200,900);
  assert.ok(result?.agreement&&result.needsReview&&!result.physicallyVerified);
  assert.ok(result.quad[0].x<result.quad[1].x&&result.quad[0].y<result.quad[3].y);
 }
 for(const invalid of [audit(q,Infinity),audit(q,40,[.9,.9,.9,1.1]),audit(q,40,Array(4)),audit(q.slice().reverse()),audit([q[0],q[2],q[1],q[3]]),audit(quad(.12,.17,.65,.4))])
  assert.equal(api.choose(q,q,audit(q),invalid,1200,900),null);
 assert.equal(api.compatible(q,q,NaN,900),false);
 assert.equal(api.matchGroups(Array(2),Array(2),1200,900),null);
 const a={quad:quad(.1,.1,.3,.2)},c={quad:quad(.1,.6,.3,.2)};
 const matched=api.matchGroups([a,c],[c,a],1200,900);
 assert.equal(matched[0].region,a);assert.equal(matched[1].region,c);
 assert.equal(api.matchGroups([a,a],[c,a],1200,900),null);
}
console.log('PASS supervisor: 4000 rotated corner-order cases, 6000 invalid/conflicting audit cases, 1000 group matching cycles; review gate retained');

const q=quad(.1,.15,.65,.4),b=q.map(p=>({x:p.x+.0003,y:p.y+.0003}));
const first={quad:quad(.1,.1,.3,.2)},second={quad:quad(.1,.6,.3,.2)};
const original=window.DocFixOpenCV.overlap;
const invalid=[undefined,null,{}, {iou:NaN,contain:0},{iou:1,contain:NaN},{iou:1,contain:-.1},{iou:1.2,contain:1},{iou:.95,contain:.2},{iou:Infinity,contain:1},{iou:1,contain:Infinity},{iou:0,contain:1.1}];
for(const value of invalid){
 window.DocFixOpenCV.overlap=(a,z)=>a===b||z===b?value:original(a,z);
 assert.equal(api.choose(q,q,audit(q),audit(b),1200,900),null);
 window.DocFixOpenCV.overlap=()=>value;
 assert.equal(api.compatible(q,q,1200,900),false);
 assert.equal(api.matchGroups([first,second],[second,first],1200,900),null);
}
window.DocFixOpenCV.overlap=()=>{throw Error('geometry unavailable')};
assert.equal(api.compatible(q,q,1200,900),false);
assert.equal(api.matchGroups([first,second],[second,first],1200,900),null);
delete window.DocFixOpenCV.overlap;
assert.equal(api.compatible(q,q,1200,900),false);
assert.equal(api.matchGroups([first,second],[second,first],1200,900),null);
window.DocFixOpenCV.overlap=original;
assert.ok(api.choose(q,q,audit(q),audit(b),1200,900)?.agreement);
console.log('PASS 38 overlap fail-closed checks including missing, invalid, inconsistent and throwing geometry');

 // Both low-overlap and high-containment consumers must reject unknown data.
 const extract=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i);return src.slice(i,j);};
 const probe=new Function('window',extract(' const invalidOverlap=',' const dist=')+';return polygon;')(window);
 window.DocFixOpenCV.overlap=()=>({iou:NaN,contain:1});
 const unknown=probe(q,b);
 assert.equal(unknown.iou,0);assert.ok(Number.isNaN(unknown.contain));
 assert.equal(unknown.contain<=.025,false);
 assert.equal(unknown.contain>=.95,false);
 assert.equal(!(unknown.contain<=.025),true);
 assert.ok(src.includes('i!==j&&!(polygon(x.quad,y.quad).contain<=.025)'));
 window.DocFixOpenCV.overlap=original;
 console.log('PASS 6 unknown-containment checks, including positive containment consumers');
