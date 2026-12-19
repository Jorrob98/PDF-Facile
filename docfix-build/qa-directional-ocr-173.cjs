'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'app/ocr-max.js'),'utf8');
const start=src.indexOf('function directionalLightRGBA('),end=src.indexOf('function directionalRescue(',start);
assert.ok(start>=0&&end>start);
const correct=new Function(src.slice(start,end)+';return directionalLightRGBA;')();
const w=320,h=256;
function fixture(mode,start,end,gain){
 const d=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  let v=(x%19<3&&y%16<6)?45:220;
  const affected=mode==='row'||mode==='bright'?y>=start&&y<end:mode==='col'?x>=start&&x<end:mode==='patch'?y>=start&&y<end&&x<w/2:false;
  v*=affected?gain:1;const i=(y*w+x)*4;d[i]=d[i+1]=d[i+2]=v;d[i+3]=255;
 }
 return d;
}
for(const [mode,start,end,gain,axis,x,y] of [
 ['row',80,144,.62,'rows',155,112],['col',96,144,.72,'columns',120,110],
 ['row',32,80,.72,'rows',155,55],['col',176,240,.57,'columns',200,110]
]){
 const d=fixture(mode,start,end,gain),before=d.slice(),i=(y*w+x)*4;
 const r=correct(d,w,h);assert.equal(r?.axis,axis);
 assert.ok(d[i]>before[i]);assert.ok(Math.abs(220-d[i])<Math.abs(220-before[i]));
 assert.ok(d[(y*w+x)*4+3]===255);assert.ok(d[0]<=before[0]+1);
}
for(const [mode,start,end,gain] of [['none',0,0,1],['patch',80,144,.6],['bright',80,144,1.3],['bright',160,208,1.4]]){
 const d=fixture(mode,start,end,gain),before=d.slice();
 assert.equal(correct(d,w,h),null);assert.deepEqual(d,before);
}
assert.equal(correct(new Uint8Array(4),1,1),null);
console.log('PASS directional OCR: four synthetic dark bands, four abstention cases, no glare reconstruction');

 // Exhaustive decision parity against the previous three-pass algorithm.
 // Canvas/read doubles deliberately supply identical evidence per pass.
 async function orientationParity(){
  const source=fs.readFileSync(path.join(__dirname,'app/docfix-landscape-orientation.js'),'utf8');
  const win={},document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},translate(){},rotate(){},drawImage(){}})})};
  new Function('window','document',source)(win,document);
  const api=win.DocFixLandscapeOrientation,variants=[
   {text:'',confidence:0},
   {text:'CARTA DI IDENTITA COGNOME',confidence:90},
   {text:'CARTA DI IDENTITA COGNOME DATA DI NASCITA',confidence:90},
   {text:'PATENTE DI GUIDA COGNOME DATA DI NASCITA',confidence:85}
  ];
  let cases=0,oldReads=0,newReads=0;
  for(let n=0;n<4096;n++){
   const readings=Array.from({length:6},(_,i)=>variants[(n>>(i*2))&3]);
   const passes=['natural','contrast','header'].map((mode,i)=>({mode,readings:[{angle:0,...readings[i*2]},{angle:180,...readings[i*2+1]}]}));
   const early=api.decide(passes.slice(0,2)),expected=early||api.decide(passes);
   let count=0;const actual=await api.probe({width:640,height:400},async()=>readings[count++]);
   assert.deepEqual(actual,expected,'decision parity case '+n);
   assert.ok(count<=(early?4:6));oldReads+=early?4:6;newReads+=count;cases++;
  }
  assert.ok(newReads<oldReads);
  console.log('PASS '+cases+' orientation parity cases; simulated OCR reads '+oldReads+' -> '+newReads);
 }
 orientationParity().catch(e=>{console.error(e);process.exitCode=1;});
