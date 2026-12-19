const fs=require('fs'),path=require('path');
const root=__dirname,nm=path.join(root,'node_modules'),v=path.join(root,'app','vendor');
const mkdir=p=>fs.mkdirSync(p,{recursive:true});
const copy=(src,dst)=>{if(!fs.existsSync(src))throw new Error('Manca: '+src);mkdir(path.dirname(dst));fs.copyFileSync(src,dst);console.log(path.relative(root,src),'->',path.relative(root,dst));};
const find=(dir,name)=>{if(!fs.existsSync(dir))return null;for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isFile()&&e.name===name)return p;if(e.isDirectory()){const q=find(p,name);if(q)return q;}}return null;};
copy(path.join(nm,'pdfjs-dist','build','pdf.min.mjs'),path.join(v,'pdfjs','pdf.min.mjs'));
copy(path.join(nm,'pdfjs-dist','build','pdf.worker.min.mjs'),path.join(v,'pdfjs','pdf.worker.min.mjs'));
copy(path.join(nm,'pdf-lib','dist','pdf-lib.min.js'),path.join(v,'pdf-lib','pdf-lib.min.js'));
copy(path.join(nm,'tesseract.js','dist','tesseract.min.js'),path.join(v,'tesseract','tesseract.min.js'));
copy(path.join(nm,'tesseract.js','dist','worker.min.js'),path.join(v,'tesseract','worker.min.js'));
const core=path.join(nm,'tesseract.js-core');let cores=0;
for(const f of fs.readdirSync(core))if(/^tesseract-core.*\.wasm\.js$/.test(f)){copy(path.join(core,f),path.join(v,'tesseract-core',f));cores++;}
if(cores<4)throw new Error('Core Tesseract incompleti: '+cores);
const eng=find(path.join(nm,'@tesseract.js-data','eng'),'eng.traineddata.gz');
if(!eng)throw new Error('eng.traineddata.gz non trovato');
copy(eng,path.join(v,'tessdata','eng.traineddata.gz'));
const ita=find(path.join(nm,'@tesseract.js-data','ita'),'ita.traineddata.gz');
if(!ita)throw new Error('ita.traineddata.gz non trovato');
copy(ita,path.join(v,'tessdata','ita.traineddata.gz'));

/* Local DocAligner model and local ONNX Runtime: ZERO CDN fetch at runtime. */
const ort=path.join(nm,'onnxruntime-web','dist'),ml=path.join(v,'docfix-ml');
// The runtime uses the WASM CPU provider exclusively. The slim distribution
// passed Windows parity (50466352038); preserve all non-JSEP WASM variants.
copy(path.join(ort,'ort.wasm.min.js'),path.join(ml,'ort.min.js'));
let wasmCount=0;
for(const name of fs.readdirSync(ort)){
  if(/^ort-wasm.*\.(?:wasm|mjs)$/.test(name)&&!/\.jsep\./.test(name)){
    copy(path.join(ort,name),path.join(ml,name));wasmCount++;
  }
}
if(wasmCount<1||!fs.existsSync(path.join(ml,'ort-wasm-simd-threaded.wasm')))throw new Error('ONNX Runtime CPU WASM assente');
// Clean only the obsolete generated JSEP files from earlier vendor builds.
for(const name of fs.readdirSync(ml)){
  if(/^ort-wasm.*\.jsep\.(?:wasm|mjs)$/.test(name))fs.unlinkSync(path.join(ml,name));
}
copy(path.join(nm,'quadscan','models','lcnet100_h_e_bifpn_256_fp32.onnx'),
 path.join(ml,'lcnet100_h_e_bifpn_256_fp32.onnx'));
copy(path.join(nm,'quadscan','licenses','DocAligner-LICENSE.txt'),
 path.join(ml,'DocAligner-LICENSE.txt'));
console.log('Vendor locale pronto: OCR italiano + inglese + DocAligner AI offline (nessun CDN).');


/* OpenCV WebAssembly packaged locally; no CDN at runtime. */
const cvRoot=path.join(nm,'@techstark','opencv-js');
copy(path.join(cvRoot,'dist','opencv.js'),path.join(v,'opencv','opencv.js'));
for(const f of fs.readdirSync(path.join(cvRoot,'dist'))){if(/\.wasm$/.test(f))copy(path.join(cvRoot,'dist',f),path.join(v,'opencv',f));}
const cvLicense=['LICENSE','LICENSE.txt','LICENSE.md'].map(f=>path.join(cvRoot,f)).find(f=>fs.existsSync(f));
if(cvLicense)copy(cvLicense,path.join(v,'opencv','LICENSE.txt'));
if(fs.statSync(path.join(v,'opencv','opencv.js')).size<1000000)throw Error('OpenCV.js locale incompleto');


/* Include exact upstream notices, not an invented blanket software license.
   The report distinguishes declared package license from texts actually
   distributed with the installed runtime. No network request is made here. */
const crypto=require('node:crypto'),noticeRoot=path.join(v,'third-party-notices');
mkdir(noticeRoot);
const runtimePackages=['pdfjs-dist','pdf-lib','tesseract.js','tesseract.js-core',
 '@tesseract.js-data/eng','@tesseract.js-data/ita','onnxruntime-web','quadscan','@techstark/opencv-js'];
const noticeName=/^(?:licen[cs]es?|notice|copying|copyright|third[-_ ]?party(?:[-_ ]?(?:notices?|licen[cs]es?))?)(?:\.[a-z0-9]+)?$/i;
const inventory=[];
for(const pkg of runtimePackages){
 const base=path.join(nm,pkg),meta=JSON.parse(fs.readFileSync(path.join(base,'package.json'),'utf8'));
 const target=path.join(noticeRoot,pkg.replace(/^@/,'').replace(/\//g,'--'));
 const notices=[];
 function collect(dir,depth=0){
  if(!fs.existsSync(dir)||depth>2)return;
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
   const src=path.join(dir,entry.name);
   if(entry.isSymbolicLink())continue;
   if(entry.isDirectory()&&(depth>0||noticeName.test(entry.name))){collect(src,depth+1);continue;}
   if(!entry.isFile()||(!noticeName.test(entry.name)&&depth===0))continue;
   const relative=path.relative(base,src);
   const dest=path.join(target,relative);
   copy(src,dest);
   notices.push({path:path.relative(noticeRoot,dest).split(path.sep).join('/'),sha256:crypto.createHash('sha256').update(fs.readFileSync(src)).digest('hex')});
  }
 }
 collect(base);
 inventory.push({package:pkg,version:meta.version,declaredLicense:meta.license||meta.licenses||null,notices,
  status:notices.length?'upstream-notices-copied':'notice-text-not-found-in-package'});
}
const model=path.join(ml,'lcnet100_h_e_bifpn_256_fp32.onnx');
const modelLicense=path.join(ml,'DocAligner-LICENSE.txt');
inventory.push({component:'DocAligner model',sha256:crypto.createHash('sha256').update(fs.readFileSync(model)).digest('hex'),
 licenseFile:'../docfix-ml/DocAligner-LICENSE.txt',licenseSha256:crypto.createHash('sha256').update(fs.readFileSync(modelLicense)).digest('hex'),
 status:'upstream-model-license-text-copied'});
fs.writeFileSync(path.join(noticeRoot,'inventory.json'),JSON.stringify({
  scope:'Direct bundled engines and model; not a legal compatibility opinion or complete transitive dependency audit',
  components:inventory
},null,2));
console.log('DOCFIX_NOTICE_INVENTORY',JSON.stringify(inventory.map(x=>({package:x.package||x.component,version:x.version,declaredLicense:x.declaredLicense,status:x.status}))));
