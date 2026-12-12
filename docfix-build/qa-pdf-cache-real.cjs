'use strict';
// Integration test using the already declared pdf-lib and pdfjs-dist
// dependencies, not a mock. No external input, network, or personal data.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const lib=require('pdf-lib');
const html=fs.readFileSync(path.join(__dirname,'app/index.html'),'utf8');
const start=html.indexOf('    const doc=await lib.PDFDocument.create(),loaded=new Map(),remaining=new Map();');
const end=html.indexOf('    if(doc.getPageCount()!==entries.length)',start);
assert.ok(start>=0&&end>start,'Expected production export loop');
const run=new Function('lib','entries','jpegBytes','window','progress','wait','return (async()=>{'+html.slice(start,end)+';return {bytes:await doc.save({useObjectStreams:true}),loaded:loaded.size,remaining:remaining.size};})()');
async function input(id){
 const doc=await lib.PDFDocument.create();
 for(let i=0;i<3;i++){
  const page=doc.addPage([300+10*i,400+10*i]);
  page.drawText(id+' PAGE '+i,{x:40,y:200,size:16});
 }
 return await doc.save();
}
const entry=(sourceBytes,sourcePageIndex,rotation=0,vectorCrop=null)=>({kind:'vector',sourceBytes,sourcePageIndex,sourceIndex:1,rotation,vectorCrop});
async function main(){
 const engine=await import('pdfjs-dist/legacy/build/pdf.mjs');
 const a=await input('SOURCE A'),b=await input('SOURCE B');
 // Deliberately use the same sourceIndex for both imported byte buffers.
 // Interleave pages, repeat a selected page and apply orientation/crop.
 const entries=[entry(a,0),entry(b,2,90),entry(a,1,0,{x0:.05,y0:.05,x1:.95,y1:.95}),entry(b,0),entry(a,0)];
 const out=await run(lib,entries,async()=>{throw Error('Unexpected raster fallback');},{},()=>{},async()=>{});
 assert.equal(out.loaded,0);assert.equal(out.remaining,0);
 const reopened=await lib.PDFDocument.load(out.bytes,{ignoreEncryption:false});
 assert.equal(reopened.getPageCount(),5);
 assert.equal(reopened.getPage(1).getRotation().angle,90);
 const crop=reopened.getPage(2).getCropBox();
 assert.ok(Math.abs(crop.x-15.5)<.01&&Math.abs(crop.width-279)<.01);
 const task=engine.getDocument({data:out.bytes.slice(),useSystemFonts:true,disableFontFace:true});
 let pdf;
 try{
  pdf=await task.promise;assert.equal(pdf.numPages,entries.length);
  const expected=['SOURCE A PAGE 0','SOURCE B PAGE 2','SOURCE A PAGE 1','SOURCE B PAGE 0','SOURCE A PAGE 0'];
  for(let i=0;i<expected.length;i++){
   const page=await pdf.getPage(i+1),text=(await page.getTextContent()).items.map(v=>v.str||'').join(' ').replace(/\s+/g,' ').trim();
   assert.equal(text,expected[i],'Page text identity/order');
   page.cleanup();
  }
 }finally{await task.destroy();}
 console.log('PASS actual PDF serialization, source isolation, page text, selection, rotation and crop');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
