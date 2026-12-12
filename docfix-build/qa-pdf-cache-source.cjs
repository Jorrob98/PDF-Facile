'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'app/index.html'),'utf8');
const start=src.indexOf('    const doc=await lib.PDFDocument.create(),loaded=new Map(),remaining=new Map();');
const end=src.indexOf('    if(doc.getPageCount()!==entries.length)',start);
assert.ok(start>=0&&end>start);
const run=new Function('lib','entries','jpegBytes','window','progress','wait','return (async()=>{'+src.slice(start,end)+';return {loaded:loaded.size,remaining:remaining.size};})()');
async function check(entries,expected,expectedLoads){
 const calls=[],order=[],progresses=[];
 const lib={degrees:x=>x,PDFDocument:{load:async(key)=>{calls.push(key);return {key};},create:async()=>({
 copyPages:async(source,pages)=>[{id:source.key.id+':'+pages[0],getRotation:()=>({angle:0}),setRotation(){}}],
 addPage(page){if(Array.isArray(page)){order.push('raster');return {drawImage(){}};}order.push(page.id);return page;},
 embedJpg:async()=>({width:10,height:20})
 })}};
 const out=await run(lib,entries,async()=>new Uint8Array(1),{DocFixGroup5:{layout:()=>({pageW:10,pageH:20,x:0,y:0,w:10,h:20})}},(i,n)=>progresses.push([i,n]),async()=>{});
 assert.deepEqual(order,expected);assert.equal(calls.length,expectedLoads);assert.equal(out.loaded,0);assert.equal(out.remaining,0);assert.equal(progresses.length,entries.length);
}
const bytes=id=>Object.assign(new Uint8Array([1,2,3]),{id});
const a=bytes('A'),b=bytes('B'),c=bytes('C');
const v=(sourceBytes,sourcePageIndex,sourceIndex=1)=>({kind:'vector',sourceBytes,sourcePageIndex,sourceIndex,rotation:0});
async function main(){
 await check([v(a,0),v(b,0),v(a,1),v(c,0)],['A:0','B:0','A:1','C:0'],3);
 await check([v(a,1,1),v(a,0,9),{kind:'raster',processed:{}},v(b,2,1)],['A:1','A:0','raster','B:2'],2);
 await check([v(a,0),v(a,0)],['A:0','A:0'],1);
 await check([],[],0);
 await assert.rejects(()=>check([v(null,0)],[],0),/Sorgente PDF non valida/);
 await assert.rejects(()=>check([v(a,-1)],[],0),/Sorgente PDF non valida/);
 assert.ok(src.includes('if(left===0){remaining.delete(key);loaded.delete(key);}'));
 console.log('PASS source identity, mixed order, repeated pages, cache release and invalid-source rejection');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
