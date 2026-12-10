'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'ocr-cloud-main.js'),'utf8');
const handlers=new Map(),mod={exports:{}};
let networkCalls=0,configReads=0;
function mockRequire(name){
 if(name==='electron')return {safeStorage:{isEncryptionAvailable:()=>true}};
 if(name==='https')return {request(){networkCalls++;throw Error('Network forbidden');}};
 if(name==='fs')return {readFileSync(){configReads++;return JSON.stringify({google:{projectId:'legacy',apiKeyEnc:'dummy'},azure:{endpoint:'https://example.invalid',keyEnc:'dummy'}});}};
 if(name==='path')return path;
 throw Error('Unexpected dependency '+name);
}
new Function('require','module','exports',source)(mockRequire,mod,mod.exports);
mod.exports.registerOcrHandlers({ipcMain:{handle:(k,v)=>handlers.set(k,v)},app:{getPath:()=>'/fake'},log:()=>{}});
(async()=>{
 const recognize=handlers.get('docfix:ocr:recognize');
 assert.equal(typeof recognize,'function');
 const first=await recognize({}, {local:{text:'CARTA DI IDENTITA',confidence:.92},forceAzure:true,imageBase64:'dummy'});
 assert.equal(first.ok,true);assert.equal(first.best.provider,'tesseract');assert.equal(first.identityDocument,true);assert.equal(first.status.offlineOnly,true);
 const high=await recognize({}, {local:{text:'ABC',confidence:500},get imageBase64(){throw Error('image read');},get altImageBase64(){throw Error('alternate image read');}});
 assert.equal(high.ok,true);assert.equal(high.best.confidence,1);
 const empty=await recognize({}, {local:{text:'  ',confidence:.9},forceAzure:true});
 assert.equal(empty.ok,false);assert.equal(empty.candidates.length,0);
 const invalid=await recognize({}, {local:{text:'MARIO ROSSI',confidence:NaN}});
 assert.equal(invalid.best.confidence,0);
 const missing=await recognize({},null);assert.equal(missing.ok,false);
 assert.equal(networkCalls,0);assert.equal(configReads,0);
 console.log('PASS: offline-only OCR IPC, no network, legacy credentials not read');
})().catch(err=>{console.error(err);process.exitCode=1;});
