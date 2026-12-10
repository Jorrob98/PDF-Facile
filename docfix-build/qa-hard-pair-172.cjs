'use strict';
const assert=require('node:assert/strict');
const api=require('./app/docfix-portrait-pair-retry.js'),w=600,h=800;
function fixture(rects,delta,noise){
 const d=new Uint8Array(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  let v=228-Math.floor(x/130)-Math.floor(y/130)+((x*17+y*19)%3-1)*noise;
  for(const [l,t,b,k] of rects)if(x>=l&&x<l+b&&y>=t&&y<t+k)v-=delta;
  const i=(y*w+x)*4;d[i]=d[i+1]=d[i+2]=v;d[i+3]=255;
 }
 return d;
}
const tuning=[
 ['N04',[[40,57,180,285],[348,403,180,285]],45,0,2,true],
 ['N05',[[185,75,180,285],[190,370,180,285]],50,0,2,true]
];
const independent=[
 ['H01',[[65,65,167,264],[335,418,174,276]],52,1,2,true],
 ['H02',[[199,59,172,270],[215,342,172,270]],75,2,2,true],
 ['H03',[[196,64,178,280],[200,344,178,280]],70,0,0,false],
 ['H04',[[200,65,180,285],[210,330,180,285]],45,1,0,false],
 ['H05',[[1,65,180,285],[195,405,180,285]],45,0,0,false],
 ['H06',[[50,75,180,285],[350,420,135,210]],55,0,0,false],
 ['H07',[[235,50,175,275],[230,410,178,278]],32,2,2,false],
 ['H08',[[50,80,170,270],[350,424,170,270],[250,350,55,80]],40,0,2,true]
];
for(const set of [tuning,independent])for(const [id,rects,delta,noise,expected,provisional] of set){
 const r=api.detectRGBA(fixture(rects,delta,noise),w,h);
 assert.equal(r?.length??0,expected,id);
 if(!r)continue;
 assert.ok(r.every(p=>p.fitted===!provisional),id+' verification gate');
 assert.ok(r[0].quad[2].y<r[1].quad[0].y,id+' non-overlap');
 for(let i=0;i<2;i++){
  const [x,y,b,k]=rects[i],corners=[[x,y],[x+b,y],[x+b,y+k],[x,y+k]];
  assert.ok(r[i].quad.every((p,j)=>Math.hypot(p.x*w-corners[j][0],p.y*h-corners[j][1])<=10),id+' corner bound');
  assert.ok(r[i].support.length===4&&r[i].support.every(v=>v>=.73),id+' four sides');
 }
}
console.log('PASS hard pairs: two tuning cases, eight independent synthetic cases; close/displaced proposals stay unverified');
