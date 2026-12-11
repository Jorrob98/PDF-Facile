'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.join(__dirname,'app',f),'utf8');
const clip=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i);return s.slice(i,j);};
const html=read('index.html'),cv=read('docfix-opencv-geometry.js'),manual=require('./app/docfix-manual-edit.js');
const overlap=new Function('const area=q=>Math.abs(q.reduce((s,p,i)=>s+p.x*q[(i+1)%q.length].y-p.y*q[(i+1)%q.length].x,0))/2;'+clip(cv,'function overlap(','function consensus(')+';return overlap;')();
const validQuad=new Function(clip(html,'function validQuad(','function downsample(')+';return validQuad;')();
const W=2000,H=1600,rects=[[80,100,800,500],[1120,100,800,500],[80,950,800,500],[1120,950,800,500]];
const quad=(x,y,w,h)=>[{x:x/W,y:y/H},{x:(x+w)/W,y:y/H},{x:(x+w)/W,y:(y+h)/H},{x:x/W,y:(y+h)/H}];
const group=rects.map(r=>({quad:quad(...r),agreement:true,independent:true,matchedSides:4}));
const storage={getItem:()=>JSON.stringify([.02,.021,.022])};
const verified=group.map(x=>({...x,physicallyVerified:true}));
const expanded=manual.verifiedPadding(verified,storage);
assert.ok(expanded!==verified);assert.ok(expanded.every(x=>x.learnedPadding===.015));
assert.equal(manual.verifiedPadding(group,storage),group);
assert.equal(manual.verifiedPadding(verified,{getItem:()=>JSON.stringify([.004,.02,.034])}),verified);
assert.equal(manual.verifiedPadding(verified,{getItem:()=>JSON.stringify([.02,.02])}),verified);
const tight=[...verified.slice(0,3),{...verified[3],quad:quad(884,950,800,500)}];
assert.equal(manual.verifiedPadding(tight,storage),tight);
const edge=[{...verified[0],quad:quad(0,100,800,500)},...verified.slice(1)];
assert.equal(manual.verifiedPadding(edge,storage),edge);
function fixture(size,contrast){
 const w=size,h=Math.round(size*H/W),d=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const inside=rects.some(([l,t,r,b])=>x*W/w>=l&&x*W/w<l+r&&y*H/h>=t&&y*H/h<t+b);
  const v=inside?125+contrast:125,i=(y*w+x)*4;d[i]=d[i+1]=d[i+2]=v;d[i+3]=255;
 }
 return {width:w,height:h,getContext:()=>({getImageData:()=>({data:d})})};
}
function run({first=0,second=30,learn=true,small=false,regions=group}={}){
 const sizes=[],owned=[],original={width:small?1300:W,height:small?1040:H};
 const window={DocFixScanner:{validQuad,resize(c,size){sizes.push(size);const sample=fixture(size,size===1100?first:second);owned.push(sample);return sample;}},DocFixOpenCV:{overlap},DocFixManualEdit:manual,localStorage:learn?storage:null};
 for(const p of ['card-quad-audit.js','card-pair-proof.js','docfix-vision-supervisor.js'])new Function('window',read(p))(window);
 const verify=new Function('window',clip(html,'function expandQuadSafe(','// Preserve the bottom MRZ')+clip(html,'function verifyRecoveredGroup(','async function makeImageEntriesBase(')+';return verifyRecoveredGroup;')(window);
 const result=verify(original,regions);
 assert.ok(owned.every(c=>c.width===1&&c.height===1));
 assert.equal(original.width,small?1300:W);
 return {result,sizes};
}
const good=run();assert.deepEqual(good.sizes,[1100,1800]);assert.equal(good.result.length,4);assert.ok(good.result.every(x=>x.learnedPadding===.015&&x.physicallyVerified));
const plain=run({learn:false});assert.equal(plain.result.length,4);assert.ok(plain.result.every(x=>!x.learnedPadding));
const fast=run({first:30});assert.deepEqual(fast.sizes,[1100]);assert.equal(fast.result.length,4);
const failed=run({second:7});assert.equal(failed.result,null);assert.deepEqual(failed.sizes,[1100,1800]);
const small=run({small:true});assert.equal(small.result,null);assert.deepEqual(small.sizes,[1100]);
const invalid=run({regions:[{...group[0],independent:false},...group.slice(1)]});assert.equal(invalid.result,null);assert.deepEqual(invalid.sizes,[]);
console.log('PASS physical audit at two resolutions, bounded outward learning, missing evidence rejection, no overlapping cards and scratch disposal');
