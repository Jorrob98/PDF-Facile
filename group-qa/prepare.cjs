'use strict';
const fs=require('node:fs'),path=require('node:path');
const app=path.join(__dirname,'..','docfix-build'),main=path.join(app,'main.js'),html=fs.readFileSync(path.join(app,'app','index.html'),'utf8');
const clip=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+1);if(i<0||j<=i)throw Error('Missing source anchor '+a);return html.slice(i,j)};
const old=fs.readFileSync(path.join(__dirname,'baseline-opencv.js'),'utf8');
const src=fs.readFileSync(main,'utf8'),start=src.indexOf('async function runSelfTest(){'),end=src.indexOf("\nconst UPDATE_API=",start);
if(start<0||end<=start)throw Error('Self-test anchor missing');
const moduleBox={exports:null};new Function('module',fs.readFileSync(path.join(__dirname,'group-test.cjs'),'utf8'))(moduleBox);
// Inject the QA function inside the actual private editor closure, in the
// disposable Windows checkout only. Never expose a hook in release sources.
const marker=' window.DocFixQAData=Object.freeze({snapshot:()=>entries.map(e=>({';
if(html.split(marker).length!==2)throw Error('Private editor injection anchor missing or ambiguous');
const ocrPath=path.join(app,'app','ocr-max.js'),ocr=fs.readFileSync(ocrPath,'utf8');
const mark='window.DocFixOCRMax=Object.freeze(';
if(ocr.split(mark).length!==2)throw Error('OCR private hook ambiguous');
const patchedOcr=ocr.replace(mark,'window.__DocFixActualOCRQA=Object.freeze({worker,releaseWorkerNow,localMultiPass,codedFieldConsensus,codedZoneTarget,reviewCodedIdentifier});\n'+mark);
new Function(patchedOcr);fs.writeFileSync(ocrPath,patchedOcr);
const extract=(a,b)=>{const i=ocr.indexOf(a),j=ocr.indexOf(b,i);if(i<0||j<=i)throw Error('Missing OCR extraction anchor '+a);return ocr.slice(i,j);};
const validators=extract('function cfValid(','function signals(')+extract('function codedFieldConsensus(','function td1Fields(')+extract('function codedIdentifierZones(','async function recognizeOne(');
const hook=' window.__DocFixOCRQA=(()=>{'+validators+';return {cfValid,fiscalCandidates,validatedTD1,codedFieldConsensus,codedIdentifierZones,codedZoneTarget,reviewCodedIdentifier};})();\n';
const patched=html.replace(marker,hook+' window.__DocFixWindowsEditorQA='+moduleBox.exports.toString()+';\n'+marker);
const index=patched.indexOf(marker),scriptStart=patched.lastIndexOf('<script>',index)+8,scriptEnd=patched.indexOf('</script>',index);
if(scriptStart<8||scriptEnd<index)throw Error('Invalid editor script boundary');
new Function(patched.slice(scriptStart,scriptEnd));
fs.writeFileSync(path.join(app,'app','index.html'),patched);
const expression="window.__DocFixWindowsEditorQA";
const replacement="async function runSelfTest(){let win;try{win=(await createWindow({show:false,selfTest:true})).win;const result=await win.webContents.executeJavaScript("+JSON.stringify(expression)+"+'('+JSON.stringify(process.argv.includes('--docfix-ocr-mode=lstm')?'lstm':'legacy')+')',true);log('WINDOWS_AB_RESULT',JSON.stringify(result));log('WINDOWS_PROCESS_METRICS',JSON.stringify(app.getAppMetrics().map(m=>({type:m.type,memory:m.memory,cpu:m.cpu}))));app.exit(0);}catch(e){log('WINDOWS_AB_FAIL',e);app.exit(2);}finally{try{win?.destroy()}catch{}try{server?.close()}catch{}}}\n";
const candidate=src.slice(0,start)+replacement+src.slice(end);new Function(candidate);fs.writeFileSync(main,candidate);
