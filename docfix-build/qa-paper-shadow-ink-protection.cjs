'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'app/index.html'),'utf8');
const clip=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i);return src.slice(i,j)};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const correct=new Function('clamp',clip('function paperShadowRGBA(','function paperShadowCopy(')+';return paperShadowRGBA;')(clamp);
const model={variation:65,target:220,ambient:220,sample:()=>155};
const w=120,h=80;let cases=0;
for(const rgb of [[125,125,125],[135,135,135],[140,140,140],[164,150,152],[150,164,152],[150,152,164],[167,149,154],[148,160,169],[161,149,149]]){
 const d=new Uint8ClampedArray(w*h*4);for(let k=0;k<d.length;k+=4)d.set([155,155,155,255],k);
 for(let y=20;y<50;y++)for(let x=30;x<50;x++)d.set([...rgb,255],(y*w+x)*4);
 const original=d.slice();assert.equal(correct(d,w,h,model),true);assert.equal(d[0],171);
 for(let y=20;y<50;y++)for(let x=30;x<50;x++){const k=(y*w+x)*4;assert.deepEqual(d.slice(k,k+4),original.slice(k,k+4));}
 for(let k=0;k<d.length;k+=4){assert.equal(d[k+3],original[k+3]);assert.ok(d[k]>=original[k]&&d[k]-original[k]<=18);}
 cases++;
}
console.log('PASS '+cases+' broad faint ink and low-chroma stamp cases');
