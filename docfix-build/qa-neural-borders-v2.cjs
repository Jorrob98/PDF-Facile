'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const code=fs.readFileSync(path.join(__dirname,'app','docfix-neural-edges.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'app','index.html'),'utf8');
const win={};vm.runInNewContext(code,{window:win,Math,Float32Array,Set,console});
const ai=win.DocFixNeuralEdges;
assert.equal(ai.version,'bordi-v2-offline-1.9.60');
const card=[{x:.1,y:.2},{x:.9,y:.2},{x:.9,y:.71},{x:.1,y:.71}];
assert.ok(ai.validQuad(card));
const portraitCard=[{x:.2,y:.25},{x:.8,y:.25},{x:.8,y:.54},{x:.2,y:.54}];
assert.equal(ai.validQuad(portraitCard,'card'),false,'normalized aspect ratio is misleading in portrait photos');
assert.equal(ai.validQuad(portraitCard,'card',900,1200),true,'real pixel dimensions recover ID1 ratio');
assert.equal(ai.acceptProposal(portraitCard,portraitCard,{sourceWidth:900,sourceHeight:1200}),true,
 'portrait 2-up / 3-up photos must allow the physical ID1 perimeter');
assert.ok(ai.acceptProposal(null,card));
assert.ok(ai.acceptProposal(card,card));
assert.equal(ai.validQuad([{x:.1,y:.2},{x:.9,y:.71},{x:.9,y:.2},{x:.1,y:.71}]),false);
assert.equal(ai.acceptProposal(card,[{x:.22,y:.3},{x:.50,y:.3},{x:.50,y:.45},{x:.22,y:.45}]),false,
 'a printed face or small inner box cannot replace physical border');
const adjacent=[{x:.51,y:.2},{x:.96,y:.2},{x:.96,y:.49},{x:.51,y:.49}];
assert.equal(ai.acceptProposal(card,adjacent),false,'adjacent document must not steal the quad');
const crop=ai.roiOf({width:1200,height:900},card);
assert.ok(crop.w>900&&crop.h>459,'ROI expands beyond rough quad');
const points=[[14,20],[113,20],[113,91],[14,91]];
const heatmap=new Float32Array(4*128*128);
for(let c=0;c<4;c++){const [x,y]=points[c];heatmap[c*128*128+y*128+x]=.91;}
const found=ai.decodeHeatmap(heatmap,1280,720);
assert.ok(found&&found.quad.length===4,'heatmap yields four corners');
assert.ok(found.confidence>=.90);
assert.ok(found.quad[0].x<found.quad[1].x&&found.quad[0].y<found.quad[3].y);
heatmap[3*128*128+91*128+14]=.05;
assert.equal(ai.decodeHeatmap(heatmap,1280,720),null,'missing fourth corner rejected');
const supervisor=fs.readFileSync(path.join(__dirname,'app','docfix-vision-supervisor.js'),'utf8');
assert.ok(html.includes('await window.DocFixVisionSupervisor?.propose?.(original,'),'renderer must invoke vision supervisor');
assert.ok(supervisor.includes('await window.DocFixNeuralEdges?.propose?.(source,rough||null,{format})'),'vision supervisor must invoke local neural model');
assert.ok(html.includes('const norm=await photoNormalize(original)'),'single photo must await inference');
assert.ok(html.includes('manualPending=multiSafe&&!physicalVerified'),'uncertain pair cannot export');
assert.ok(html.includes('review=true;previewOnly=true;'),'uncertain single photo is review only');
assert.ok(code.includes('physicallyVerified:false'),'ML never self-certifies physical outline');
assert.ok(code.includes("BASE='./vendor/docfix-ml/'"),'all runtime files are local');
assert.ok(code.includes('new URL(BASE,window.location.href).href'),
 'WASM import path must be absolute; relative path duplicates vendor directory');
assert.ok(!/https?:\/\//i.test(code.replace(/^\/\*[\s\S]*?\*\//,'').replace(/\/\/[^\n]*/g,'')),
 'no public URL in runtime');
console.log('PASS: local ONNX heatmap, 4-corner safety, 2-card ROI, no CDN and manual confirmation');

// Build selection is tested with a small virtual filesystem; no npm files
// or source documents are modified. A Windows build checks actual binaries.
const vendor=fs.readFileSync(path.join(__dirname,'prepare-vendor.js'),'utf8');
const va=vendor.indexOf("const ort=path.join(nm,'onnxruntime-web','dist')"),vb=vendor.indexOf("copy(path.join(nm,'quadscan','models'",va);
assert.ok(va>=0&&vb>va);
const snippet=vendor.slice(va,vb);
const files=['ort.wasm.min.js','ort.min.js','ort-wasm-simd-threaded.wasm','ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.jsep.wasm','ort-wasm-simd-threaded.jsep.mjs'];
for(const stale of [false,true]){
 const copied=[],deleted=[],out=new Set(stale?['ort-wasm-simd-threaded.jsep.wasm','ort-wasm-simd-threaded.jsep.mjs','custom.txt']:['custom.txt']);
 const p={join:(...a)=>a.join('/')};
 const fake={readdirSync:d=>d.endsWith('/dist')?files:[...out],existsSync:f=>out.has(f.split('/').pop()),unlinkSync:f=>{const n=f.split('/').pop();deleted.push(n);out.delete(n);}};
 const copy=(a,b)=>{copied.push([a,b]);out.add(b.split('/').pop());};
 new Function('fs','path','nm','v','copy',snippet)(fake,p,'node_modules','app/vendor',copy);
 assert.ok(copied.some(([a,b])=>a.endsWith('/ort.wasm.min.js')&&b.endsWith('/ort.min.js')));
 assert.ok(copied.every(([a])=>!a.includes('.jsep.')));
 assert.ok(out.has('custom.txt'));
 assert.ok([...out].every(x=>!x.includes('.jsep.')));
 assert.equal(deleted.length,stale?2:0);
}
console.log('PASS 2 CPU-only vendor cases: clean build and stale generated JSEP cleanup');

// Exercise the exact production resource lifecycle with synthetic tensors.
// Aliases, missing outputs, runtime rejection and decoder errors must not leak.
async function testResources(){
 const begin=code.indexOf(' async function withHeatmap('),end=code.indexOf(' async function infer(',begin);
 assert.ok(begin>=0&&end>begin);
 for(const mode of ['ok','alias','missing','run-failure','decode-failure','dispose-failure']){
  let made=[],disposed=[];
  const make=(data,fail=false)=>({data,dispose(){disposed.push(this);if(fail)throw Error('dispose failed');this.data=null;}});
  const window={ort:{Tensor:class{constructor(type,data,shape){const t=make(data);made.push(t);return t;}}}};
  const withHeatmap=new Function('window','INPUT',code.slice(begin,end)+';return withHeatmap;')(window,256);
  const engine={inputNames:['x'],outputNames:['y'],async run({x}){
   if(mode==='run-failure')throw Error('run failed');
   if(mode==='alias')return {y:x,extra:x};
   if(mode==='missing')return {};
   const y=make([42],mode==='dispose-failure'),extra=make([7]);made.push(y,extra);return {y,extra};
  }};
  let result,failed=false;try{result=await withHeatmap(engine,[42],data=>{if(mode==='decode-failure')throw Error('decode failed');return data?.[0]??null;});}catch{failed=true;}
  assert.equal(failed,['run-failure','decode-failure'].includes(mode));
  if(!failed)assert.equal(result,mode==='missing'?null:42);
  assert.equal(disposed.length,made.length);assert.equal(new Set(disposed).size,made.length);
 }
 console.log('PASS 6 ONNX tensor ownership cases, including alias and failures');
}
testResources().catch(e=>{console.error(e);process.exitCode=1;});

 // The three copied vendor packages are build inputs, not runtime imports.
 const pkg=JSON.parse(fs.readFileSync(path.join(__dirname,'package.json'),'utf8'));
 for(const [name,version] of [['onnxruntime-web','1.20.1'],['quadscan','1.0.0'],['@techstark/opencv-js','4.12.0-release.1']]){
  assert.equal(pkg.devDependencies[name],version);
  assert.ok(!pkg.dependencies?.[name]);
 }
 assert.ok(pkg.build.files.includes('app/**/*'));
 console.log('PASS vendor packaging manifest: three local engines remain pinned build dependencies');

 // Exact source guard and production vendor integration. Real binary parity
 // is checked in Windows on the installed, pinned Italian package.
 const ia=vendor.indexOf('function prepareItalianModel('),ib=vendor.indexOf('const italianModel=',ia);
 assert.ok(ia>=0&&ib>ia);
 const patch=new Function('require','Buffer',vendor.slice(ia,ib)+';return prepareItalianModel;')(require,Buffer);
 assert.throws(()=>patch(Buffer.from('not the pinned model')),/Modello OCR italiano cambiato/);
 assert.ok(vendor.includes('fs.writeFileSync(itaDestination,italianModel.bytes)'));
 assert.ok(vendor.includes('originalSha256:italianModel.originalSha'));
 assert.ok(!vendor.includes("copy(ita,path.join(v,'tessdata','ita.traineddata.gz'))"));
 console.log('PASS pinned Italian model guard and provenance inventory');

 // A prior cached Italian archive must not hide the corrected packaged asset.
 for(const s of [html,fs.readFileSync(path.join(__dirname,'app','ocr-max.js'),'utf8'),fs.readFileSync(path.join(__dirname,'main.js'),'utf8')]){
  assert.ok(/createWorker\(\['ita','eng'\],1,\{[\s\S]{0,240}cachePath:'docfix-ita-config-v1(?:-lstm)?'/.test(s));
 }
 console.log('PASS three Italian OCR worker cache namespaces');
