'use strict';
const {app,BrowserWindow,Menu,shell,session,dialog,ipcMain,safeStorage}=require('electron');
const http=require('http'),https=require('https'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {spawn}=require('child_process');
const {registerOcrHandlers}=require('./ocr-cloud-main');
const {registerRecovery,createVault}=require('./app/recovery-main.cjs');

let server=null, mainWindow=null, logFile=null, quitting=false, pendingSecondInstance=false, updateReceiptStatus=null;
const SELF_TEST=process.argv.includes('--self-test');
const root=path.join(__dirname,'app');
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.wasm':'application/wasm','.onnx':'application/octet-stream','.gz':'application/gzip','.pdf':'application/pdf'};

registerRecovery({app,ipcMain,safeStorage,authorize:event=>{
 try{
  return !!mainWindow&&!mainWindow.isDestroyed()&&event.sender===mainWindow.webContents&&
   event.senderFrame===mainWindow.webContents.mainFrame&&server?.listening&&
   new URL(event.senderFrame.url).origin==='http://127.0.0.1:'+server.address().port;
 }catch{return false;}
}});
function initLog(){
  try{
    const dir=path.join(app.getPath('userData'),'logs');
    fs.mkdirSync(dir,{recursive:true});
    logFile=path.join(dir,'docfix.log');
    if(fs.existsSync(logFile)&&fs.statSync(logFile).size>1024*1024)fs.renameSync(logFile,logFile+'.old');
    log('START','DocFix Desktop 1.9.34',process.platform,process.arch,SELF_TEST?'SELF_TEST':'NORMAL');
  }catch(e){console.error(e);}
}
function log(...parts){
  const line='['+new Date().toISOString()+'] '+parts.map(v=>v instanceof Error?(v.stack||v.message):String(v)).join(' ')+'\n';
  try{if(logFile)fs.appendFileSync(logFile,line);}catch{}
  console.log(line.trim());
}
function requiredStartupFiles(){
  return ['index.html','docfix-visual-card.js','docfix-texture-card.js','docfix-card-deskew.js','docfix-fine-deskew.js','group1-safe-crop.js','card-physical-edges.js','card-onepass.js','card-texture-crop.js','card-stacked-blue-pair.js','card-guided-split.js','card-precision-editor.js','card-auto-quad-consensus.js','docfix-pwa-refresh.css','docfix-ui-refresh.js','docfix-qa-review.js','docfix-wood-single.js','docfix-wood-physical-edges.js','docfix-opencv-geometry.js','recovery-main.cjs','docfix-mark.svg','card-threeup.js','card-threeup-polish.js','card-licence-guard.js','group2-orientation.js','group3-quality.js','group5-export.js','stability.js','ocr-max.js'];
}
function requiredEngineFiles(){
  return [
    'vendor/pdfjs/pdf.min.mjs','vendor/pdfjs/pdf.worker.min.mjs','vendor/pdf-lib/pdf-lib.min.js',
    'vendor/tesseract/tesseract.min.js','vendor/tesseract/worker.min.js','vendor/tessdata/eng.traineddata.gz','vendor/tessdata/ita.traineddata.gz',
    'docfix-neural-edges.js','docfix-vision-supervisor.js','docfix-card-finish.js','docfix-landscape-orientation.js','vendor/opencv/opencv.js','vendor/docfix-ml/ort.min.js','vendor/docfix-ml/lcnet100_h_e_bifpn_256_fp32.onnx'
  ];
}
function validateStartupBundle(){
  const missing=requiredStartupFiles().filter(rel=>!fs.existsSync(path.join(root,...rel.split('/'))));
  if(missing.length)throw new Error('Componenti base DocFix mancanti: '+missing.join(', '));
  log('STARTUP_BUNDLE_OK');
}
function validateEngineBundle({throwOnError=true}={}){
  const missing=requiredEngineFiles().filter(rel=>!fs.existsSync(path.join(root,...rel.split('/'))));
  const coreDir=path.join(root,'vendor','tesseract-core');
  let cores=[];
  try{cores=fs.readdirSync(coreDir).filter(f=>/^tesseract-core.*\.wasm\.js$/.test(f));}catch{}
  if(cores.length<4)missing.push('vendor/tesseract-core (core WASM)');
  if(missing.length){
    const err=new Error('Componenti PDF/OCR mancanti: '+missing.join(', '));
    log('ENGINE_BUNDLE_FAIL',err.message);
    if(throwOnError)throw err;
    return false;
  }
  log('ENGINE_BUNDLE_OK','cores='+cores.length);
  return true;
}
function validateBundle(){validateStartupBundle();validateEngineBundle({throwOnError:true});}
function startLocalServer(){
  if(server?.listening)return Promise.resolve(server.address().port);
  return new Promise((resolve,reject)=>{
    server=http.createServer((req,res)=>{
      try{
        let pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
        if(pathname==='/'||pathname==='')pathname='/index.html';
        const base=path.resolve(root),requested=path.resolve(root,'.'+pathname);
        if(!(requested===base||requested.startsWith(base+path.sep))){res.writeHead(403);return res.end('Forbidden');}
        fs.stat(requested,(err,st)=>{
          if(err||!st.isFile()){res.writeHead(404);return res.end('Not found');}
          res.setHeader('Content-Type',mime[path.extname(requested).toLowerCase()]||'application/octet-stream');
          const rel=path.relative(base,requested).split(path.sep).join('/');
          res.setHeader('Cache-Control','no-cache, no-store, must-revalidate');
          res.setHeader('Pragma','no-cache');
          res.setHeader('Cross-Origin-Opener-Policy','same-origin');
          res.setHeader('X-Content-Type-Options','nosniff');
          fs.createReadStream(requested).on('error',e=>{log('READ_ERROR',e);if(!res.headersSent)res.writeHead(500);res.end();}).pipe(res);
        });
      }catch(e){log('SERVER_ERROR',e);res.writeHead(500);res.end('DocFix startup error');}
    });
    const listen=(port)=>{
      server.once('error',err=>{
        if(err?.code==='EADDRINUSE'&&port!==0){
          log('SERVER_PORT_BUSY',port,'fallback=ephemeral');
          try{server.close();}catch{}
          server.removeAllListeners('error');
          server.listen(0,'127.0.0.1',()=>{const p=server.address().port;log('SERVER_READY',p);resolve(p);});
        }else reject(err);
      });
      server.listen(port,'127.0.0.1',()=>{const p=server.address().port;log('SERVER_READY',p);resolve(p);});
    };
    listen(18654);
  });
}
function applyOfflinePolicy(port){
  session.defaultSession.setPermissionRequestHandler((_wc,_permission,cb)=>cb(false));
  session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(details,cb)=>{
    try{
      const u=new URL(details.url);
      const local=u.hostname==='127.0.0.1'&&String(u.port)===String(port);
      if(!local)log('NETWORK_BLOCKED',u.hostname,u.pathname);
      cb({cancel:!local});
    }catch{cb({cancel:true});}
  });
}
async function createWindow({show=true,selfTest=false}={}){
  const launchStarted=Date.now();
  if(selfTest)validateBundle(); else validateStartupBundle();
  const port=await startLocalServer();
  applyOfflinePolicy(port);
  const win=new BrowserWindow({
    title:'DocFix Desktop',width:1320,height:920,minWidth:960,minHeight:680,center:true,show:false,
    backgroundColor:'#edf3f5',icon:path.join(__dirname,'build','icon.png'),autoHideMenuBar:true,
    webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,devTools:!app.isPackaged,preload:path.join(__dirname,'preload.js')}
  });
  if(!selfTest)mainWindow=win;
  Menu.setApplicationMenu(null);
  let windowShown=false;
  const showWindow=(reason)=>{
    if(!show||windowShown||win.isDestroyed())return;
    windowShown=true;
    try{win.show();win.focus();}catch{}
    log('WINDOW_SHOWN',reason,(Date.now()-launchStarted)+'ms');
  };
  if(show){
    win.once('ready-to-show',()=>showWindow('ready-to-show'));
    win.webContents.once('dom-ready',()=>showWindow('dom-ready'));
    setTimeout(()=>showWindow('startup-fallback'),300);
  }
  win.webContents.on('console-message',(_e,level,message)=>{if(level>=2)log('RENDERER',level,message);});
  win.webContents.on('render-process-gone',(_e,details)=>log('RENDER_GONE',JSON.stringify(details)));
  win.webContents.setWindowOpenHandler(({url})=>{if(/^https?:\/\//i.test(url)&&!selfTest)shell.openExternal(url);return {action:'deny'};});
  win.webContents.on('will-navigate',(e,url)=>{if(!url.startsWith('http://127.0.0.1:'+port+'/')){log('NAV_BLOCKED',url);e.preventDefault();}});
  await win.loadURL('http://127.0.0.1:'+port+'/index.html');
  log('WINDOW_LOADED',(Date.now()-launchStarted)+'ms');
  if(show)showWindow('load-complete');
  if(!selfTest){
    setTimeout(()=>{try{validateEngineBundle({throwOnError:false});}catch(e){log('ENGINE_BACKGROUND_CHECK_FAIL',e)}},700);
    win.on('unresponsive',async()=>{
      log('WINDOW_UNRESPONSIVE');
      const {response}=await dialog.showMessageBox(win,{type:'warning',title:'DocFix non risponde',message:'DocFix sta impiegando troppo tempo.',detail:'Puoi ricaricare il programma senza cancellare i file originali sul PC.',buttons:['Ricarica DocFix','Chiudi'],defaultId:0,cancelId:1});
      if(response===0)win.reload(); else win.close();
    });
  }
  if(!selfTest&&pendingSecondInstance){pendingSecondInstance=false;showWindow('pending-second-instance');try{win.focus();win.moveTop?.();}catch{}}
  return {win,port};
}
async function runSelfTest(){
  let win;
  try{
    const created=await createWindow({show:false,selfTest:true});win=created.win;
    const result=await win.webContents.executeJavaScript(`
      (async()=>{
        const out={};
        out.ui=!!document.querySelector('#dropzone')&&!!document.querySelector('#download')&&!!document.querySelector('#picker');
        out.modules=!!window.DocFixGroup1&&!!window.DocFixGroup2&&!!window.DocFixGroup3&&!!window.DocFixGroup5&&!!window.DocFixStability&&!!window.DocFixPhysicalEdges&&!!window.DocFixOnePass&&!!window.DocFixRealCrop&&!!window.DocFixThreeUp&&!!window.DocFixThreeUpPolish&&!!window.DocFixLicenceGuard&&!!window.DocFixVisualCard;
        const c=document.createElement('canvas');c.width=800;c.height=500;
        const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.fillStyle='#111';g.font='40px Arial';g.fillText('DOCFIX SELF TEST 123',70,180);g.strokeRect(40,40,720,420);
        const jpg=await window.DocFixGroup3.encodeJPEG(c,'high');
        out.jpeg=jpg.byteLength>1000;
        const blob=await window.DocFixGroup5.create([{processed:c,source:'selftest.png'}],{encodeJPEG:(canvas)=>window.DocFixGroup3.encodeJPEG(canvas,'high')});
        window.DocFixGroup5.validate(blob,1);
        const pdfBytes=new Uint8Array(await blob.arrayBuffer());
        out.pdf=blob.size>1000&&new TextDecoder().decode(pdfBytes.slice(0,5))==='%PDF-';
        const pdfjs=await import('./vendor/pdfjs/pdf.min.mjs');
        pdfjs.GlobalWorkerOptions.workerSrc='./vendor/pdfjs/pdf.worker.min.mjs';
        const doc=await pdfjs.getDocument({data:pdfBytes}).promise;
        out.pdfjs=doc.numPages===1;await doc.destroy();
        out.pdfVisual=await window.DocFixPDFVisualQA.verifyRasterVisual(blob,[{processed:c}],'document');
        const wrong=document.createElement('canvas');wrong.width=c.width;wrong.height=c.height;
        const wg=wrong.getContext('2d');wg.fillStyle='#132e54';wg.fillRect(0,0,wrong.width,wrong.height);
        try{await window.DocFixPDFVisualQA.verifyRasterVisual(blob,[{processed:wrong}],'document');out.pdfVisualWrongRejected=false;}
        catch(error){out.pdfVisualWrongRejected=String(error?.message||error).includes('verifica visiva non superata');}
        wrong.width=wrong.height=1;
        const a4=await window.DocFixGroup5.create([{processed:c,source:'selftest.png'}],{mode:'a4',encodeJPEG:(canvas)=>window.DocFixGroup3.encodeJPEG(canvas,'high')});
        out.pdfVisualA4=await window.DocFixPDFVisualQA.verifyRasterVisual(a4,[{processed:c}],'a4');

        if(!window.PDFLib){await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='./vendor/pdf-lib/pdf-lib.min.js';s.onload=resolve;s.onerror=reject;document.head.appendChild(s);});}
        out.pdflib=!!window.PDFLib?.PDFDocument;
        const abs=p=>new URL(p,location.href).toString();
        // The UI loads Tesseract lazily: a fresh Electron self-test must
        // explicitly initialize the local offline vendor before using it.
        if(!window.Tesseract){await new Promise((resolve,reject)=>{
          const script=document.createElement('script');
          script.src='./vendor/tesseract/tesseract.min.js';
          script.onload=resolve;script.onerror=()=>reject(new Error('Tesseract locale assente'));
          document.head.appendChild(script);
        });}
        const worker=await window.Tesseract.createWorker(['ita','eng'],1,{legacyCore:true,legacyLang:true,workerPath:abs('./vendor/tesseract/worker.min.js'),corePath:abs('./vendor/tesseract-core/'),langPath:abs('./vendor/tessdata'),gzip:true});
        const ocr=await worker.recognize(c);await worker.terminate();
        out.ocr=typeof ocr?.data?.text==='string'&&ocr.data.text.length>0;
        // A real-world-shaped synthetic office image: one full ID-1 card
        // must yield a provisional visual outline without pretending that
        // its physical edges were certified.
        const visual=document.createElement('canvas');visual.width=420;visual.height=314;
        const vg=visual.getContext('2d',{willReadFrequently:true});
        vg.fillStyle='#cac6c0';vg.fillRect(0,0,420,314);
        vg.fillStyle='#424246';vg.fillRect(0,60,420,10);
        vg.fillStyle='#aeb5bb';vg.fillRect(50,84,315,197);
        vg.fillStyle='#b1d5e7';vg.fillRect(50,84,315,197);
        for(let yy=112;yy<260;yy+=14)for(let xx=86;xx<349;xx+=13){
         vg.fillStyle='#434c59';vg.fillRect(xx,yy,7,10);
        }
        for(let yy=115;yy<236;yy+=5)for(let xx=68;xx<132;xx+=6){
         vg.fillStyle=((xx+yy)%3===0)?'#668597':'#829ba8';
         vg.fillRect(xx,yy,5,4);
        }
        const visualCandidate=window.DocFixVisualCard?.detect?.(visual);
        out.visualCardCandidate=!!visualCandidate?.quad&&visualCandidate.needsReview===true
         &&visualCandidate.physicallyVerified===false
         &&visualCandidate.quad[0].x<.22&&visualCandidate.quad[2].x>.77;
        out.cardDeskewBridge=typeof window.DocFixCardDeskew?.refine==='function';
        out.fineDeskewBridge=typeof window.DocFixFineDeskew?.refine==='function';
        out.textureCardBridge=typeof window.DocFixTextureCard?.detect==='function'&&typeof window.DocFixTextureCard?.analyzeRGBA==='function';
        out.stackedBluePairBridge=typeof window.DocFixStackedBluePair?.detect==='function'&&typeof window.DocFixStackedBluePair?.analyzeRGBA==='function';
        out.guidedSplitBridge=typeof window.DocFixGuidedSplit?.propose==='function'
          &&window.DocFixGuidedSplit.propose({width:260,height:460})?.requiresConfirmation===2;
        out.pwaVisual=!!window.DocFixPWAVisual&&
          !!document.querySelector('#docfix-pwa-refresh-styles')&&
          !!document.querySelector('.brand .logo img[src="./docfix-mark.svg"]')&&
          !!document.querySelector('.pages')&&
          !!document.querySelector('#download')&&
          !!document.querySelector('#edit-apply');
        out.qaDownload=typeof window.DocFixQAReport?.buildReport==='function'&&
          typeof window.DocFixQAData?.snapshot==='function'&&
          !!document.querySelector('#workspace .advanced-options #qa-review-download')&&
          !document.querySelector('#workspace .review-row + #qa-review-panel');
        out.singleCardWood=typeof window.DocFixWoodSingle?.detect==='function';
        out.woodFourEdges=typeof window.DocFixWoodPhysicalEdges?.refine==='function';
        // Actual WASM execution, independent of the pure-JS consensus fixtures.
        out.opencvOffline=await window.DocFixOpenCV?.selfTest?.()===true;
        const cvFixture=(background,count,{nearFrame=false}={})=>{
         const frame=document.createElement('canvas');frame.width=760;frame.height=nearFrame?820:880;
         const p=frame.getContext('2d');p.fillStyle=background;p.fillRect(0,0,760,820);
         const yy=count===2?[100,480]:[300];
         for(const y of yy){
          p.fillStyle='#ded9d3';p.fillRect(110,y,540,336);
          p.fillStyle='#3d414c';p.fillRect(155,y+45,140,170);
          p.fillStyle='#555966';for(let k=0;k<6;k++)p.fillRect(330,y+48+k*35,255,8);
         }
         return frame;
        };
        const cvOne=await window.DocFixOpenCV.detect(cvFixture('#555961',1));
        const cvTwo=await window.DocFixOpenCV.detect(cvFixture('#234b79',2));
        const cvNear=await window.DocFixOpenCV.detect(cvFixture('#234b79',2,{nearFrame:true}));
        out.opencvNearFrameSafe=cvNear.length===0;
        {
         const f=window.DocFixCardFinish;
         const yes={angle:270,text:'CARTA DI IDENTITA REPUBBLICA ITALIANA COGNOME DATE OF BIRTH NATIONALITY',confidence:80},no={angle:90,text:'random words',confidence:90};
         const e={kind:'raster',manualPending:true,orientationReview:true,processed:{width:758,height:1367},original:{width:857,height:1449},sourceQuad:[{x:.12,y:.015},{x:.98,y:.049},{x:.975,y:.943},{x:.09,y:.959}]};
         out.cardFinishLogic=f.decide([yes,no])?.angle===270&&!f.decide([yes,{...yes,angle:90}])&&!f.decide([yes,{...no,angle:0}])&&!f.decide([{...yes,confidence:20},no])&&f.eligible(e)&&f.canExpand(e)&&!f.canExpand({...e,twoUp:true})&&!f.eligible({...e,manualPending:false})&&!f.eligible({...e,pageProtected:true})&&!f.eligible({...e,singleNearFrameProtected:true});
         const upright=document.createElement('canvas');upright.width=1000;upright.height=620;
         const cg=upright.getContext('2d');cg.fillStyle='#e6eceb';cg.fillRect(0,0,1000,620);cg.fillStyle='#15233d';cg.font='bold 43px Arial';cg.fillText('REPUBBLICA ITALIANA',55,90);cg.fillText('CARTA DI IDENTITA',55,155);cg.font='34px Arial';cg.fillText('COGNOME / SURNAME',55,245);cg.fillText('DATE OF BIRTH',55,310);cg.fillText('NATIONALITY',55,375);cg.fillText('DATE OF EXPIRY',55,440);cg.fillText('FISCAL CODE',55,505);
         const portrait=window.DocFixGroup2.rotateCanvas(upright,90);
         const decision=await window.DocFixDesktopDiagnostics.probeCardFinish(portrait);
         out.cardFinishNativeOCR=decision?.angle===270&&decision.cie===true;

         const landscape=window.DocFixLandscapeOrientation;
         const yes180={angle:180,text:'CARTA DI IDENTITA REPUBBLICA ITALIANA COGNOME DATE OF BIRTH NATIONALITY',confidence:82},no0={angle:0,text:'random words',confidence:92};
         const pass=(mode,a=yes180,b=no0)=>({mode,readings:[a,b]});
         const passes=[pass('natural'),pass('contrast')];
         const upside=window.DocFixGroup2.rotateCanvas(upright,180);
         const sourceQuad=[{x:.05,y:.05},{x:.95,y:.05},{x:.95,y:.95},{x:.05,y:.95}];
         const entry={kind:'raster',processed:upside,sourceQuad,cropVerified:false,manualPending:true,geometryReview:true,qualityReview:true,review:true,orientationReview:true,rotation:0};
         out.landscapeLogic=landscape.decide(passes)?.angle===180&&!landscape.decide([pass('natural')])&&!landscape.decide([pass('natural'),pass('contrast',{...yes180,angle:0},{...no0,angle:180})])&&!landscape.decide([pass('header')])&&!landscape.decide([pass('natural'),pass('natural')])&&landscape.eligible(entry)&&!landscape.eligible({...entry,pageProtected:true});
         const batch=await window.DocFixDesktopDiagnostics.probeLandscapeBatch([upside,upright]);
         const [upsideDecision,uprightDecision]=batch.decisions;
         console.warn('DOCFIX_LANDSCAPE_QA_MS '+Math.round(batch.elapsedMs)+' WORKER_STARTS '+batch.starts);
         out.landscapeBatchReuse=batch.starts===1&&batch.decisions.length===2;
         out.landscapeBatchPerformance=Number.isFinite(batch.elapsedMs)&&batch.elapsedMs<=12000;
         out.landscapeNativeOCR=upsideDecision?.angle===180&&uprightDecision?.angle===0;
         out.landscapeUnchangedSafety=landscape.apply(entry,upsideDecision,window.DocFixGroup2.rotateCanvas)&&entry.sourceQuad===sourceQuad&&entry.cropVerified===false&&entry.manualPending===true&&entry.geometryReview===true&&entry.qualityReview===true&&entry.review===true&&entry.rotation===180&&entry.processed.width===upright.width&&entry.processed.height===upright.height;
         if(entry.processed!==upside)entry.processed.width=entry.processed.height=1;
         upside.width=upside.height=1;
         portrait.width=portrait.height=upright.width=upright.height=1;
        }
        {
         const rect=(x,y,w,h)=>({quad:[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}]});
         const a=rect(.05,.1,.4,.25),b=rect(.55,.1,.4,.25),c=rect(.05,.5,.4,.25),d=rect(.3,.1,.4,.25),edge=rect(0,.1,.4,.25);
         const match=(a,b)=>window.DocFixVisionSupervisor.matchGroups(a,b,1000,1000);
         out.visionGroupV2=!!match([a,b],[b,a])&&!!match([a,b,c],[c,a,b])&&!match([a,b],[a])&&!match([a,b],[a,a])&&!match([a,d],[a,d])&&!match([edge,b],[edge,b])&&!match([a,b],[a,c]);
        }
        {
         const q=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
         const a=q(.15,.25,.65,.36),b=q(.151,.25,.65,.36);
         const evidence=quad=>({verified:true,quad,support:{sidesOk:4,coverage:[.91,.92,.89,.92],strength:65}});
         const choose=window.DocFixVisionSupervisor.choose;
         const accepted=choose(a,b,evidence(a),evidence(b),1000,1000);
         out.visionSupervisor=!!accepted&&accepted.needsReview===true&&accepted.physicallyVerified===false&&
          !choose(a,b,null,evidence(b),1000,1000)&&!choose(a,q(.4,.1,.2,.1),evidence(a),evidence(b),1000,1000)&&
          !choose(a,b,evidence(a),evidence(q(.18,.25,.65,.36)),1000,1000)&&!choose(q(0,.2,.7,.4),b,evidence(a),evidence(b),1000,1000);
        }
        {
         // Anonymous synthetic geometry, no personal document pixels.
         const make=left=>{
          const c=document.createElement('canvas');c.width=900;c.height=1600;
          const g=c.getContext('2d');g.fillStyle='#775b49';g.fillRect(0,0,900,1600);
          const x=left?5:38;g.fillStyle='#c1d5df';g.fillRect(x,600,860,540);
          g.fillStyle='#4b4d50';for(let j=0;j<3;j++)g.fillRect(x+40,960+j*40,770,8);
          g.fillStyle='#ddd';g.fillRect(0,1410,900,190);return c;
         };
         const one=[];
         for(const left of [true,false]){
          const c=make(left),p=window.DocFixWoodSingle.detectNearFrame(c);
          const blob=await new Promise(r=>c.toBlob(r,'image/png'));
          const rows=await window.DocFixDesktopDiagnostics.makeImageEntries(new File([blob],'fixture.png',{type:'image/png'}),1,1,{documentMode:'auto'});
          one.push(!!p&&rows.length===1&&rows[0].manualPending===true&&rows[0].cropVerified===false&&rows[0].singleNearFrameProtected===true&&rows[0].rotation===0);
         }
         out.permitNearFrame=one.every(Boolean);
         const two=document.createElement('canvas');two.width=700;two.height=900;const g=two.getContext('2d');
         g.fillStyle='#614332';g.fillRect(0,0,700,900);
         for(const x of [70,380]){g.fillStyle='#b9d1db';g.fillRect(x,220,250,410);g.fillStyle='#343942';for(let j=0;j<5;j++)g.fillRect(x+35,285+j*40,180,8);}
         out.permitRealSidewaysPair=window.DocFixSidewaysPair.detect(two)?.cards?.length===2;
         const o=window.DocFixOCRMax,id='Z12345678';
         const digit=[...id].reduce((n,c,i)=>n+(c>='0'&&c<='9'?Number(c):c.charCodeAt(0)-55)*[7,3,1][i%3],0)%10;
         const line='CRITA'+id+digit+'<'.repeat(15),bad='CRITA'+id+((digit+1)%10)+'<'.repeat(15);
         const text=[line,'8001014M3012310ITA'+'<'.repeat(11)+'0',('TEST<<FIXTURE'+'<'.repeat(30)).slice(0,30)].join('\\n');
         const front=o.permitEvidence('PERMESSO DI SOGGIORNO RESIDENCE PERMIT',.75),back=o.permitEvidence(text,.75);
         out.permitMrzThreeRows=front?.side==='fronte'&&back?.side==='retro'&&o.permitMrzLine(line)===id&&o.permitMrzLine(bad)===null&&o.permitEvidence(line,.95)===null;
         const entry=(h,num)=>({manualPending:true,ocrResult:{documentHint:h,permitIdentifier:num,confidence:.85}});
         out.permitExactAssociation=o.pairHints([entry(front,id),entry(back,id)]).size===2&&o.pairHints([entry(front,id),entry(back,'Z87654321')]).size===0&&o.pairHints([entry(front,id),entry(front,id),entry(back,id)]).size===0;
        }
        {
         const result=[];
         for(const count of [0,1,2,3]){
          const c=document.createElement('canvas');c.width=640;c.height=880;const g=c.getContext('2d');g.fillStyle='#eee';g.fillRect(0,0,c.width,c.height);
          for(let i=0;i<count;i++){
           const x=count===3&&i===2?365:85,y=count===3&&i===2?330:(count===1?290:120+i*320),w=count===3?220:460,h=count===3?140:285;
           g.fillStyle='#e2e4e6';g.fillRect(x,y,w,h);g.fillStyle='#444';g.fillRect(x+w*.08,y+h*.12,w*.23,h*.65);
           for(let j=0;j<7;j++)g.fillRect(x+w*.36,y+h*.1+j*h*.11,w*.56,h*.025);
          }
          const groups=await window.DocFixOpenCV.detectTextureGroups(c);
          result.push(groups.length===(count<2?0:count)&&groups.every(g=>g.needsReview&&!g.physicallyVerified));
          c.width=c.height=1;
         }
         out.regionConsensus=result.every(Boolean);
        }
        {
         const truncated=new File([new Uint8Array([255,216,255,224,0,16,1,2,3])],'truncated-fixture.jpg',{type:'image/jpeg'});
         try{await window.DocFixDesktopDiagnostics.makeImageEntries(truncated,99,1,{documentMode:'auto'});out.incompleteJpegRejected=false;}
         catch(error){out.incompleteJpegRejected=String(error?.message||error).includes('JPEG incompleto');}
         const paper=document.createElement('canvas');paper.width=600;paper.height=840;
         const ink=paper.getContext('2d');ink.fillStyle='#fafafa';ink.fillRect(0,0,600,840);
         ink.fillStyle='#444';ink.fillRect(165,300,270,130);
         out.a4SolidBlockRejected=window.DocFixPageGuard.detect(paper).page===false;
         ink.fillStyle='#fafafa';ink.fillRect(0,0,600,840);ink.fillStyle='#444';
         for(let y=126;y<680;y+=34)ink.fillRect(75,y,400,4);
         out.a4TextPagePreserved=window.DocFixPageGuard.detect(paper).page===true;
        }
        {
        // A mobile UI full-screen image is one source page, even when
        // repeated text boxes resemble card-shaped contours.
        const screen=document.createElement('canvas');screen.width=600;screen.height=1300;
        const sg=screen.getContext('2d');sg.fillStyle='#fff';sg.fillRect(0,0,600,1300);
        sg.fillStyle='#222';sg.fillRect(24,15,68,16);sg.fillRect(516,15,50,16);
        sg.fillStyle='#54738a';sg.fillRect(0,90,600,370);
        for(let y=520;y<1180;y+=100){sg.strokeStyle='#e2e8eb';sg.lineWidth=2;sg.strokeRect(22,y,556,48);sg.fillStyle='#54575b';sg.fillRect(35,y+18,200,7);}
        const sf=await new Promise(resolve=>screen.toBlob(resolve,'image/jpeg',.91));
        const se=await window.DocFixDesktopDiagnostics.makeImageEntries(new File([sf],'qa-screen.jpg',{type:'image/jpeg'}),42,1,{documentMode:'auto'});
        out.screenshotGuard=se.length===1&&se[0].screenshotProtected===true&&se[0].processed===se[0].original;
        out.screenshotNotPhoto=window.DocFixDesktopDiagnostics.probableMobileScreenshot(cvFixture('#234b79',2))===false;
        // A tall real-photo-like canvas with non-white margins also must not
        // be classified as a screenshot just by its proportions.
        const tall=document.createElement('canvas');tall.width=600;tall.height=1300;
        const tg0=tall.getContext('2d');tg0.fillStyle='#af7d4e';tg0.fillRect(0,0,600,1300);tg0.fillStyle='#c9dcdf';tg0.fillRect(75,380,450,280);
        out.screenshotTallPhotoSafe=window.DocFixDesktopDiagnostics.probableMobileScreenshot(tall)===false;
        }

        out.opencvSingle=cvOne.length===1&&cvOne[0].needsReview===true;
        out.opencvPair=cvTwo.length===2&&cvTwo.every(x=>x.needsReview===true&&x.physicallyVerified===false);
        console.warn('DOCFIX_OPENCV_QA '+JSON.stringify({single:cvOne.length,pair:cvTwo.length,nearFrame:cvNear.length}));

        out.precisionEditorBridge=typeof window.DocFixPrecisionEditor?.nudge==='function'
          &&typeof window.DocFixPrecisionEditor?.drawZoom==='function';
        const nativePoints=[{x:.1,y:.1},{x:.9,y:.1},{x:.9,y:.9},{x:.1,y:.9}];
        const moved=window.DocFixPrecisionEditor?.nudge?.(nativePoints,0,1,0,1600,1200,1);
        out.precisionPixelStep=!!moved&&Math.abs((moved[0].x-nativePoints[0].x)*1600-1)<1e-8;
        out.autoQuadConsensusBridge=typeof window.DocFixAutoQuadConsensus?.refine==='function'&&typeof window.DocFixAutoQuadConsensus?.shape==='function';
        // Validate bundled ONNX inference in real Electron, not only file sizes.
        const onnxHealth=await window.DocFixNeuralEdges?.selfTest?.();
        out.neuralOfflineInference=!!onnxHealth?.ok&&onnxHealth.offline===true;
        if(!out.neuralOfflineInference)console.warn('DOCFIX_OFFLINE_ML_TEST_FAILED',onnxHealth);
        out.precisionControls=!!document.getElementById('edit-zoom')&&
          !!document.getElementById('edit-edge-snap')&&
          !!document.getElementById('edit-nudge-left')&&
          !!document.getElementById('edit-nudge-right')&&
          !!document.getElementById('edit-nudge-up')&&
          !!document.getElementById('edit-nudge-down')&&
          getComputedStyle(document.querySelector('.editor-frame')).minHeight==='0px';
        const deskewFixture=document.createElement('canvas');
        deskewFixture.width=680;deskewFixture.height=480;
        const dg=deskewFixture.getContext('2d',{willReadFrequently:true});
        dg.fillStyle='#daccbe';dg.fillRect(0,0,680,480);
        dg.translate(340,240);dg.rotate(3*Math.PI/180);
        dg.fillStyle='#add6df';dg.fillRect(-210,-132.5,420,265);
        dg.fillStyle='#4f6877';dg.fillRect(-100,-56,160,13);
        const deskewApprox=[
         {x:124/680,y:91/480},{x:556/680,y:91/480},
         {x:556/680,y:389/480},{x:124/680,y:389/480}
        ];
        const fittedDeskew=window.DocFixCardDeskew?.refine?.(deskewFixture,deskewApprox);
        out.cardDeskewFitted=!!fittedDeskew?.quad&&fittedDeskew.needsReview===true
         &&fittedDeskew.physicallyVerified===false&&Math.abs(fittedDeskew.angleDeg)>1.8;
        out.localFetch=(await fetch('./index.html',{cache:'no-store'})).ok;
        out.updaterBridge=!!window.DocFixUpdater;
        out.ocrBridge=!!window.DocFixOCRCloud;
        out.updaterVersion=window.DocFixUpdater?(await window.DocFixUpdater.currentVersion())==='1.9.34':false;
        out.updaterButton=!!document.querySelector('#docfix-update-button');
        out.updaterManualCheckVisible=document.querySelector('#docfix-update-button')?.hidden===false;
        // Manual update check intentionally stays available when no release exists.
        out.ocrModule=/^\\d+\\.\\d+\\.\\d+$/.test(window.DocFixOCRMax?.version||'')&&typeof window.DocFixOCRMax?.analyzeEntry==='function';
        const cloudTest=window.DocFixOCRCloud?.selfTest?await window.DocFixOCRCloud.selfTest():null;
        out.ocrCloudLogic=!!cloudTest&&cloudTest.identity===true&&cloudTest.structured===true&&cloudTest.agreement===true;
        const mc=document.createElement('canvas');mc.width=900;mc.height=1200;const mg=mc.getContext('2d');mg.fillStyle='#b7895f';mg.fillRect(0,0,mc.width,mc.height);
        for(const y of [230,620]){mg.fillStyle='#d9eef0';mg.fillRect(130,y,640,360);mg.fillStyle='#1b6380';mg.fillRect(130,y,640,80);mg.fillStyle='#fff';mg.fillRect(170,y+120,560,70);mg.fillStyle='#111';for(let x=190;x<700;x+=12)mg.fillRect(x,y+135,5,40);mg.fillStyle='#222';mg.font='32px Arial';mg.fillText('DOCFIX TEST',190,y+250);}
        const multi=window.DocFixDesktopDiagnostics?.multiCardCandidates(mc)||[];
        out.multiCard=multi.length===2&&multi.every(x=>x.status==='found');
        // Privacy-safe synthetic texture regression: no customer documents are
        // included in the repository or GitHub Actions artifacts.
        const tex=document.createElement('canvas');tex.width=600;tex.height=800;
        const tx=tex.getContext('2d'),gtex=tx.createLinearGradient(0,0,600,800);
        gtex.addColorStop(0,'rgb(138,120,139)');gtex.addColorStop(1,'rgb(132,131,155)');
        tx.fillStyle=gtex;tx.fillRect(0,0,600,800);
        tx.fillStyle='rgb(200,230,232)';tx.fillRect(90,100,400,260);
        tx.fillStyle='rgb(28,89,139)';tx.fillRect(90,100,400,35);
        tx.fillStyle='#f7f7f7';tx.fillRect(115,210,349,18);
        tx.fillStyle='rgb(215,205,212)';tx.fillRect(95,450,401,257);
        tx.fillStyle='#604f65';for(let z=0;z<5;z++)tx.fillRect(130,530+z*29,325,3);
        const textureTest=window.DocFixRealCrop?.detect?.(tex)||{cards:[]};
        out.textureTwoCards=textureTest.cards?.length===2
          &&textureTest.cards[0].quad[0].x>.10&&textureTest.cards[0].quad[0].x<.18
          &&textureTest.cards[0].quad[0].y>.09&&textureTest.cards[0].quad[0].y<.16
          &&textureTest.cards[1].quad[0].y>.52&&textureTest.cards[1].quad[0].y<.61;

        // Three-up geometry and portrait-to-landscape output, fully synthetic.
        // No personal photo is bundled with DocFix.
        const tr=document.createElement('canvas');tr.width=600;tr.height=338;
        const tctx=tr.getContext('2d');tctx.fillStyle='rgb(184,181,190)';tctx.fillRect(0,0,600,338);
        for(const [x0,y0,x1,y1,color] of [
         [202,12,378,118,'rgb(39,104,157)'],
         [100,170,272,275,'rgb(195,153,176)'],
         [302,167,477,277,'rgb(135,191,206)']
        ]){
         tctx.fillStyle=color;tctx.fillRect(x0,y0,x1-x0,y1-y0);
         tctx.fillStyle='#26374b';tctx.fillRect(x0+12,y0+25,x1-x0-22,7);
         tctx.fillRect(x0+20,y1-23,x1-x0-32,5);
        }
        const sideways=document.createElement('canvas');sideways.width=338;sideways.height=600;
        const sg3=sideways.getContext('2d');sg3.translate(338,0);sg3.rotate(Math.PI/2);sg3.drawImage(tr,0,0);
        const originalWidth=sideways.width,originalHeight=sideways.height;
        const threeResult=window.DocFixThreeUp?.detect?.(sideways)||{cards:[]};
        out.threeCardsFromOne=threeResult.cards?.length===3&&threeResult.verified===true;
        out.threeCardsOriginalSafe=sideways.width===originalWidth&&sideways.height===originalHeight;
        out.threeCardsOrientCorrect=threeResult.orientation==='left'&&threeResult.cards?.length===3
         &&threeResult.cards.every(c=>{
           const p=c.quad,wide=Math.hypot((p[1].x-p[0].x)*338,(p[1].y-p[0].y)*600),
            high=Math.hypot((p[3].x-p[0].x)*338,(p[3].y-p[0].y)*600);
           return wide/high>1.35&&wide/high<1.9;
         });
        out.sixCardGate=typeof window.DocFixDesktopDiagnostics?.threeByTwoState==='function';
        out.threeCardPolish=typeof window.DocFixThreeUpPolish?.refine==='function';
        // Synthetic pink licence with intentionally truncated right-side quad.
        // A detector must move the physical right edge BEFORE cropping the source.
        const lc=document.createElement('canvas');lc.width=1000;lc.height=600;
        const lg=lc.getContext('2d',{willReadFrequently:true});
        lg.fillStyle='rgb(170,170,175)';lg.fillRect(0,0,1000,600);
        lg.fillStyle='rgb(187,124,143)';lg.fillRect(240,145,431,270);
        const beforePixel=Array.from(lg.getImageData(300,200,1,1).data);
        const baseLicenceQuad=[{x:.240,y:.245},{x:.633,y:.245},{x:.633,y:.692},{x:.240,y:.692}];
        const checked=window.DocFixLicenceGuard?.polishQuad?.(baseLicenceQuad,lg.getImageData(0,0,1000,600).data,1000,600);
        out.licencePhysicalBorderRecovered=!!checked?.verified&&checked.quad[1].x>.66&&checked.quad[2].x>.66
          &&checked.quad[0].x<.242&&checked.quad[3].x<.242;
        const triples={verified:true,materialVerified:true,orientation:'none',cards:[
          {kind:'cf',quad:baseLicenceQuad},
          {kind:'licence',quad:baseLicenceQuad},
          {kind:'identity',quad:baseLicenceQuad}]};
        const guarded=window.DocFixLicenceGuard?.protect?.(lc,triples);
        out.licenceOtherCardsUntouched=guarded?.cards?.[0]===triples.cards[0]
          &&guarded?.cards?.[2]===triples.cards[2];
        out.licenceSourceNeverChanged=lc.width===1000&&lc.height===600
          &&beforePixel.every((v,k)=>lg.getImageData(300,200,1,1).data[k]===v);
        out.sixCardGrouping=typeof window.DocFixDesktopDiagnostics?.regroupSixCards==='function';
        // Regression: verify actual ordering of 3x2 cards, plus an exposure case
        // where fixed-brightness front/back labels are both wrong.
        const fixture=(id,sourceIndex,type,photoSide,dark)=>({
          id,sourceIndex,docType:type,photoSide,cfDarkness:dark,materialVerified:true,threeUp:true,splitCount:3
        });
        const fake=[
          fixture(1,11,'identity','retro',.66),
          fixture(2,11,'licence','retro',.66),
          fixture(3,11,'cf','retro',.66),
          fixture(4,22,'cf','fronte',.42),
          fixture(5,22,'licence','fronte',.42),
          fixture(6,22,'identity','fronte',.42)
        ];
        const plan=window.DocFixDesktopDiagnostics?.planSixCardOrder?.(fake);
        out.sixCardActualOrder=!!plan?.ok&&plan.ordered.map(e=>e.id).join(',')==='4,3,5,2,6,1';
        const badLabels=fake.map(e=>({...e,photoSide:'fronte'}));
        const fallback=window.DocFixDesktopDiagnostics?.planSixCardOrder?.(badLabels);
        out.sixCardDarknessRecovery=!!fallback?.ok&&fallback.ordered.map(e=>e.id).join(',')==='4,3,5,2,6,1';
        const uncertain=badLabels.map(e=>({...e,cfDarkness:.50,photoSide:'indefinito'}));
        out.sixCardUncertainSafe=window.DocFixDesktopDiagnostics?.planSixCardOrder?.(uncertain)?.ok===false;
        const opposite=fake.map(e=>({...e,photoSide:e.photoSide==='fronte'?'retro':'fronte'}));
        out.sixCardConflictWarns=window.DocFixDesktopDiagnostics?.planSixCardOrder?.(opposite)?.ok===false;

        // Version-stamped real output and licence-only post-correction are mandatory.
        out.licenceSafeStraightener=typeof window.DocFixDesktopDiagnostics?.straightenLicenceWithoutCutting==='function';
        const syntheticSix=Array.from({length:6},(_,i)=>({threeUp:true,source:'source-'+(i<3?'one':'two')+'.jpg'}));
        out.sixPageUniqueExport=window.DocFixGroup5?.filename?.(syntheticSix)==='DocFix-1.9.34-6-tessere.pdf';
        // Real regression for a previous silent-corruption bug: resize() can
        // return the original canvas; analysis cleanup must never erase it.
        const mini=document.createElement('canvas');mini.width=310;mini.height=190;
        const mctx=mini.getContext('2d');mctx.fillStyle='#9a9a9a';mctx.fillRect(0,0,310,190);
        mctx.fillStyle='#1a66a6';mctx.fillRect(20,16,270,158);
        mctx.fillStyle='#ffffff';mctx.fillRect(35,48,230,12);mctx.fillRect(35,86,230,12);
        const beforeMiniPixel=Array.from(mctx.getImageData(44,53,1,1).data);
        window.DocFixDesktopDiagnostics?.estimateFineDeskew?.(mini);
        const preservedDeskew=mini.width===310&&mini.height===190
          &&beforeMiniPixel.every((v,k)=>mctx.getImageData(44,53,1,1).data[k]===v);
        window.DocFixDesktopDiagnostics?.multiCropHealthy?.(mini);
        const preservedQuality=mini.width===310&&mini.height===190;
        window.DocFixPhysicalEdges?.detect?.(mini);
        const preservedBorders=mini.width===310&&mini.height===190;
        out.smallCanvasSafe=preservedDeskew&&preservedQuality&&preservedBorders;
        out.invalidCanvasRejected=window.DocFixDesktopDiagnostics?.multiCropHealthy?.(null)===false;



        // Both cards must be detected independently on the same untouched scan.
        const sourceFirst=multi.length===2?multi.map(c=>window.DocFixDesktopDiagnostics?.detectOriginalCard?.(mc,c.quad)):[],
              sourceCenter=r=>r?.quad?.reduce((sum,p)=>sum+p.y,0)/4;
        out.onePassTwoCards=sourceFirst.length===2&&sourceFirst.every(r=>r?.verified)
          &&sourceCenter(sourceFirst[0])<.52&&sourceCenter(sourceFirst[1])>.49
          &&sourceCenter(sourceFirst[1])-sourceCenter(sourceFirst[0])>.24;
        const safeCrops=multi.map(x=>window.DocFixDesktopDiagnostics?.safeMultiCropPreview?.(mc,x)).filter(Boolean);
        out.multiCardSafe=safeCrops.length===2&&safeCrops.every(c=>window.DocFixDesktopDiagnostics?.multiCropHealthy?.(c));
        for(const c of safeCrops){try{c.width=c.height=1}catch{}}
        const edge=document.createElement('canvas');edge.width=900;edge.height=1300;const eg=edge.getContext('2d');
        eg.fillStyle='#777983';eg.fillRect(0,0,edge.width,edge.height);
        eg.fillStyle='#1b6ea9';eg.fillRect(0,0,880,505);
        eg.fillStyle='#eef4f8';for(let y=80;y<480;y+=65)eg.fillRect(25,y,820,22);
        eg.fillStyle='#0a1d2a';for(let x=80;x<820;x+=55)eg.fillRect(x,25,18,440);
        eg.fillStyle='#ead4df';eg.fillRect(35,720,865,580);
        eg.fillStyle='#faf6f8';for(let y=780;y<1260;y+=72)eg.fillRect(65,y,790,24);
        eg.fillStyle='#29343a';for(let x=95;x<850;x+=63)eg.fillRect(x,755,16,500);
        const stacked=window.DocFixDesktopDiagnostics?.stackedCardCandidatesByGap?.(edge)||[];
        out.stackedEdgeCards=stacked.length===2&&stacked[0].box.y<.05&&stacked[1].box.y>.45;
        if(!out.stackedEdgeCards)console.warn('STACKED_EDGE_DIAG '+JSON.stringify(stacked.map(x=>({box:x.box,method:x.method}))));
        const pairTest=window.DocFixDesktopDiagnostics?.pairedFourCards?.([
          {id:'f1-top',sourceIndex:101,splitSlot:0,splitCount:2,batchSize:1,twoUp:true},
          {id:'f1-bottom',sourceIndex:101,splitSlot:1,splitCount:2,batchSize:1,twoUp:true},
          {id:'f2-top',sourceIndex:202,splitSlot:0,splitCount:2,batchSize:1,twoUp:true},
          {id:'f2-bottom',sourceIndex:202,splitSlot:1,splitCount:2,batchSize:1,twoUp:true}
        ])||[];
        out.fourCardPairOrder=pairTest.map(x=>x.id).join('|')==='f1-top|f2-top|f1-bottom|f2-bottom';
        const safeMulti=window.DocFixDesktopDiagnostics?.safeRefineMultiQuad?.(edge,[{x:0,y:0},{x:1,y:0},{x:1,y:.39},{x:0,y:.39}])||[];
        const safeArea=safeMulti.length===4?window.DocFixScanner.area(safeMulti):0;
        out.multiRefineSafe=safeMulti.length===4&&safeArea>.30&&safeArea<.46;
        const recovery=document.createElement('canvas');recovery.width=900;recovery.height=1300;const rg=recovery.getContext('2d');
        rg.fillStyle='#8b8e91';rg.fillRect(0,0,900,1300);
        rg.fillStyle='#5f86a0';rg.fillRect(18,18,864,500);rg.fillStyle='#d8e6ec';
        for(let y=70;y<480;y+=58)rg.fillRect(45,y,810,18);
        rg.fillStyle='#b39aa3';rg.fillRect(28,760,850,520);rg.fillStyle='#f1e6ea';
        for(let y=815;y<1240;y+=61)rg.fillRect(55,y,790,20);
        const recovered=window.DocFixDesktopDiagnostics?.stackedCardCandidatesRecovery?.(recovery)||[];
        out.stackedRecovery=recovered.length===2;
        out.twoByTwoGate=typeof window.DocFixDesktopDiagnostics?.twoByTwoState==='function';
        const meta=window.DocFixDesktopDiagnostics?.twoByTwoCandidateMeta;
        out.onePlusOneRecovery=typeof meta==='function'&&meta([1,1],true,true)===false&&meta([1,1],false,true)===false&&meta([2,1],false,false)===false&&meta([2,2],false,false)===true; // Neither A4 nor a false 2+1 split may trigger synthetic fourth page
        const border=document.createElement('canvas');border.width=1000;border.height=700;const bg=border.getContext('2d');
        bg.fillStyle='#8b8b8b';bg.fillRect(0,0,1000,700);
        bg.fillStyle='#d6eaf3';bg.fillRect(150,150,700,440);
        bg.fillStyle='#0c5e86';bg.fillRect(150,150,700,85);
        bg.fillStyle='#fff';for(let y=280;y<540;y+=52)bg.fillRect(195,y,610,18);
        bg.fillStyle='#111';for(let x=210;x<790;x+=16)bg.fillRect(x,500,6,50);
        const tightened=window.DocFixDesktopDiagnostics?.tightenSeparatedCardCanvas?.(border);
        const tightRatio=tightened?.canvas?Math.max(tightened.canvas.width,tightened.canvas.height)/Math.max(1,Math.min(tightened.canvas.width,tightened.canvas.height)):0;
        out.tightSeparatedCard=!!tightened?.tightened&&tightened.canvas.width<930&&tightened.canvas.height<650&&tightRatio>1.40&&tightRatio<1.84;
        const cf=document.createElement('canvas');cf.width=1050;cf.height=720;const cg=cf.getContext('2d');
        cg.fillStyle='#8d8b8c';cg.fillRect(0,0,1050,720);
        cg.fillStyle='#cce8f2';cg.fillRect(150,155,750,472);
        cg.fillStyle='#0879ae';cg.fillRect(150,155,750,94);
        cg.fillStyle='#fff';for(let y=300;y<530;y+=48)cg.fillRect(205,y,620,18);
        cg.fillStyle='#111';for(let x=220;x<820;x+=14)cg.fillRect(x,520,5,62);
        const cfTight=window.DocFixDesktopDiagnostics?.tightenSeparatedCardCanvas?.(cf,{cardKind:'cf'});
        const cfr=cfTight?.canvas?Math.max(cfTight.canvas.width,cfTight.canvas.height)/Math.max(1,Math.min(cfTight.canvas.width,cfTight.canvas.height)):0;
        out.cfPhysicalCrop=!!cfTight?.tightened&&cfTight.canvas.width<960&&cfTight.canvas.height<665&&cfr>1.45&&cfr<1.76;
        // Source-first regression: the projected quad must be in original coordinates
        // and the crop must be made directly from the original canvas, just once.
        const oneQ=[{x:.05,y:.09},{x:.96,y:.09},{x:.96,y:.96},{x:.05,y:.96}];
        const one=window.DocFixDesktopDiagnostics?.detectOriginalCard?.(cf,oneQ);
        out.onePassPhysicalOriginal=!!one?.verified&&one.quad[0].x>.07&&one.quad[0].y>.07
          &&one.quad[2].x<.95&&one.quad[2].y<.98;
        const empty=document.createElement('canvas');empty.width=800;empty.height=520;
        empty.getContext('2d').fillRect(0,0,800,520);
        const eq=[{x:.02,y:.02},{x:.98,y:.02},{x:.98,y:.98},{x:.02,y:.98}];
        out.onePassBlankRejected=window.DocFixDesktopDiagnostics?.detectOriginalCard?.(empty,eq)===null;
        const physicalEdge=window.DocFixPhysicalEdges?.detect?.(cf);
        out.physicalBorderCrop=!!physicalEdge&&physicalEdge.quad[0].x>.08&&physicalEdge.quad[0].y>.10&&physicalEdge.quad[2].x<.95&&physicalEdge.quad[2].y<.95;
        const flat=document.createElement('canvas');flat.width=560;flat.height=380;const fl=flat.getContext('2d');fl.fillStyle='#aeb1b7';fl.fillRect(0,0,560,380);fl.fillStyle='#242a31';for(const y of [80,150,230,300])fl.fillRect(80,y,400,10);
        out.physicalNoFalseCrop=window.DocFixPhysicalEdges?.detect?.(flat)===null;
        const base=document.createElement('canvas');base.width=900;base.height=560;const sg=base.getContext('2d');
        sg.fillStyle='#d9edf5';sg.fillRect(0,0,900,560);sg.fillStyle='#0d6f9a';sg.fillRect(0,0,900,90);
        sg.fillStyle='#111';for(let y=150;y<500;y+=50)sg.fillRect(80,y,730,8);
        const skew=window.DocFixDesktopDiagnostics?.fineDeskewCard?(()=>{const c=document.createElement('canvas'),a=2.5*Math.PI/180,cs=Math.abs(Math.cos(a)),sn=Math.abs(Math.sin(a));c.width=Math.ceil(base.width*cs+base.height*sn);c.height=Math.ceil(base.height*cs+base.width*sn);const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.translate(c.width/2,c.height/2);g.rotate(a);g.drawImage(base,-base.width/2,-base.height/2);return c})():null;
        const est=skew?window.DocFixDesktopDiagnostics?.estimateFineDeskew?.(skew):null;
        out.fineDeskew=!!est&&est.applied===true&&Math.abs(est.angle-2.5)<.9;
        const estCf=skew?window.DocFixDesktopDiagnostics?.estimateFineDeskew?.(skew,{cardKind:'cf'}):null;
        const straightCf=window.DocFixDesktopDiagnostics?.estimateFineDeskew?.(base,{cardKind:'cf'});
        out.cfFineDeskew=!!estCf&&estCf.applied===true&&Math.abs(estCf.angle-2.5)<.8&&!!straightCf&&straightCf.applied===false;
        const tilt=document.createElement('canvas');tilt.width=560;tilt.height=380;
        const tg=tilt.getContext('2d');tg.fillStyle='#b0b1b7';tg.fillRect(0,0,560,380);tg.translate(280,180);tg.rotate(2.5*Math.PI/180);tg.fillStyle='#c0ddeb';tg.fillRect(-215,-135,430,270);tg.fillStyle='#19659a';tg.fillRect(-180,-65,360,23);tg.fillStyle='#222';for(const y of [0,34,68,104])tg.fillRect(-180,y,345,8);
        const tiltedEdges=window.DocFixPhysicalEdges?.detect?.(tilt);
        out.physicalLineDeskew=!!tiltedEdges&&Math.abs(tiltedEdges.angle-2.5)<1&&tiltedEdges.area>.40&&tiltedEdges.area<.75;
        const verifiedDeskew=skew?window.DocFixDesktopDiagnostics?.fineDeskewCard?.(skew,{cardKind:'cf'}):null;
        const verifiedResidual=verifiedDeskew?.canvas?window.DocFixDesktopDiagnostics?.estimateFineDeskew?.(verifiedDeskew.canvas,{cardKind:'cf'}):null;
        out.deskewResidualVerified=!!verifiedDeskew?.applied&&verifiedDeskew.verified===true&&verifiedDeskew.residual<=.5&&(!verifiedResidual?.applied||Math.abs(verifiedResidual.angle)<=.5);
        out.diagnosticsCoverage=['tightenSeparatedCardCanvas','estimateFineDeskew','fineDeskewCard','twoByTwoCandidateMeta','detectPhysicalLines','detectOriginalCard','detectTextureCards','detectThreeCards','threeByTwoState','polishThreeCards','protectLicence','regroupSixCards','planSixCardOrder','straightenLicenceWithoutCutting'].every(k=>typeof window.DocFixDesktopDiagnostics?.[k]==='function');
        const orderTest=window.DocFixDesktopDiagnostics?.orderedIncoming?.([
          new File(['b'],'WhatsApp Image 2026-11-05 at 15.10.11.jpeg',{type:'image/jpeg',lastModified:2}),
          new File(['a'],'WhatsApp Image 2026-11-05 at 15.10.10.jpeg',{type:'image/jpeg',lastModified:1})
        ])||[];
        out.inputOrder=orderTest.length===2&&/15\.10\.11\.jpeg$/i.test(orderTest[0].name)&&/15\.10\.10\.jpeg$/i.test(orderTest[1].name);
        out.reverseFileOrder=typeof window.DocFixDesktopDiagnostics?.reverseFileOrder==='function';
        const fc=document.createElement('canvas');fc.width=1000;fc.height=700;const fg=fc.getContext('2d');
        fg.fillStyle='#b98861';fg.fillRect(0,0,fc.width,fc.height);
        const actual=[{x:.16,y:.20},{x:.84,y:.16},{x:.87,y:.74},{x:.13,y:.78}];
        fg.beginPath();fg.moveTo(actual[0].x*1000,actual[0].y*700);for(let i=1;i<4;i++)fg.lineTo(actual[i].x*1000,actual[i].y*700);fg.closePath();fg.fillStyle='#dceff1';fg.fill();fg.strokeStyle='#49747e';fg.lineWidth=3;fg.stroke();
        fg.fillStyle='#1b6580';fg.fillRect(220,210,560,70);fg.fillStyle='#fff';fg.fillRect(240,310,520,80);fg.fillStyle='#222';fg.font='30px Arial';fg.fillText('DOCFIX BORDI TEST',260,365);
        const approx=[{x:.148,y:.188},{x:.852,y:.148},{x:.882,y:.752},{x:.118,y:.792}];
        const fine=window.DocFixGroup1?.refineQuad?.(fc,approx);
        const err=q=>q.reduce((sum,p,i)=>sum+Math.hypot((p.x-actual[i].x)*1000,(p.y-actual[i].y)*700),0)/4;
        out.fineCrop=!!fine?.refined&&err(fine.quad)<err(approx)*.72;
        const low=document.createElement('canvas');low.width=220;low.height=130;const lowCtx=low.getContext('2d');lowCtx.fillStyle='#fff';lowCtx.fillRect(0,0,220,130);lowCtx.fillStyle='#111';lowCtx.font='18px Arial';lowCtx.fillText('DOCFIX QUALITA',18,65);
        const qa=window.DocFixDesktopDiagnostics?.qualityAudit?.(low);
        out.qualityAudit=!!qa?.review&&qa.issues.includes('Risoluzione bassa');
        out.smartFilename=window.DocFixGroup5.filename([{source:'pratica-cliente.pdf'},{source:'pratica-cliente.pdf'}])==='pratica-cliente-docfix.pdf';
        try{await fetch('https://example.com/docfix-network-test',{cache:'no-store'});out.externalBlocked=false;}catch{out.externalBlocked=true;}
        return out;
      })()
    `,true);
    if(process.platform==='win32'){
     const dir=await fs.promises.mkdtemp(path.join(require('node:os').tmpdir(),'docfix-recovery-native-'));
     const options={available:()=>safeStorage.isEncryptionAvailable(),seal:x=>safeStorage.encryptString(x),unseal:x=>safeStorage.decryptString(x)};
     try{
      const payload=Buffer.from('DOCFIX synthetic encrypted recovery');
      const v=createVault(dir,options),id=await v.store(payload);
      await v.commit([{hash:id,name:'fixture.pdf',size:payload.length,type:'application/pdf',lastModified:1,mode:'page'}]);
      const reopen=createVault(dir,options),draft=await reopen.list();
      result.recoveryNative=draft.items.length===1&&Buffer.from(await reopen.read(id)).equals(payload);
     }finally{await fs.promises.rm(dir,{recursive:true,force:true});}
    }
    const failed=Object.entries(result).filter(([,v])=>v!==true);
    log('SELF_TEST_RESULT',JSON.stringify(result));
    if(failed.length)throw new Error('Self-test fallito: '+failed.map(([k])=>k).join(', '));
    process.exitCode=0;
  }catch(e){
    log('SELF_TEST_FAIL',e);
    process.exitCode=2;
  }finally{
    try{win?.destroy();}catch{}
    try{server?.close();}catch{}
    setTimeout(()=>app.quit(),100);
  }
}

const UPDATE_API='https://api.github.com/repos/Jorrob98/PDF-Facile/releases/latest';
function updateReceiptPath(){return path.join(app.getPath('userData'),'updates','install-receipt.json');}
function writeUpdateReceipt(version){
 const file=updateReceiptPath();fs.mkdirSync(path.dirname(file),{recursive:true});
 fs.writeFileSync(file,JSON.stringify({target:version,created:Date.now()}),'utf8');
}
function clearUpdateReceipt(){try{fs.unlinkSync(updateReceiptPath())}catch{}}
function inspectUpdateReceipt(){
 if(SELF_TEST)return null;
 const file=updateReceiptPath();if(!fs.existsSync(file))return null;
 try{
  const state=JSON.parse(fs.readFileSync(file,'utf8')),target=String(state.target||''),
   current=app.getVersion(),age=Date.now()-Number(state.created||0);
  if(!/^\d+\.\d+\.\d+$/.test(target)){clearUpdateReceipt();return null}
  if(current===target||isNewerVersion(current,target)){
   log('UPDATE_INSTALL_CONFIRMED',target,'running='+current);
   clearUpdateReceipt();return {status:'confirmed',current,target};
  }
  if(age>120000){
   log('UPDATE_INSTALL_NOT_CONFIRMED',target,'running='+current,'age_ms='+age);
   clearUpdateReceipt();return {status:'unconfirmed',current,target};
  }
  log('UPDATE_INSTALL_PENDING',target,'running='+current);
  return {status:'pending',current,target};
 }catch(e){log('UPDATE_RECEIPT_INVALID',e);clearUpdateReceipt();return null;}
}


function versionParts(v){return String(v||'0').replace(/^v/i,'').split('.').map(x=>parseInt(x,10)||0).slice(0,3)}
function isNewerVersion(candidate,current){
  const a=versionParts(candidate),b=versionParts(current);
  for(let i=0;i<3;i++){if((a[i]||0)>(b[i]||0))return true;if((a[i]||0)<(b[i]||0))return false}
  return false;
}
function httpsBuffer(url,headers={},redirects=0,onProgress=null,totalHint=0){
  return new Promise((resolve,reject)=>{
    if(redirects>6)return reject(new Error('Troppi reindirizzamenti durante il download'));
    const req=https.get(url,{headers:{'User-Agent':'DocFix-Desktop-Updater/1.9.34','Accept':'application/vnd.github+json',...headers}},res=>{
      const code=res.statusCode||0;
      if(code>=300&&code<400&&res.headers.location){res.resume();return resolve(httpsBuffer(new URL(res.headers.location,url).toString(),headers,redirects+1,onProgress,totalHint));}
      if(code!==200){res.resume();return reject(new Error('Server aggiornamenti non disponibile ('+code+')'));}
      const chunks=[];let total=0;
      const headerTotal=Number(res.headers['content-length'])||0,expected=headerTotal||Number(totalHint)||0;
      res.on('data',c=>{
        chunks.push(c);total+=c.length;
        if(onProgress)try{onProgress(total,expected)}catch{}
        if(total>220*1024*1024){req.destroy(new Error('Aggiornamento troppo grande'));}
      });
      res.on('end',()=>resolve(Buffer.concat(chunks)));
    });
    req.setTimeout(25000,()=>req.destroy(new Error('Timeout connessione aggiornamenti')));
    req.on('error',reject);
  });
}
// One update flow, one button: the latest numbered GitHub release.
// No user-visible stable/beta/preview channel. The same /releases/latest
// endpoint works with previously installed DocFix versions.
// Each update requires a complete release, size and SHA-256 verification,
// and a post-restart version receipt. Preserve the rollback mechanism.
async function getLatestUpdate(){
  const data=JSON.parse((await httpsBuffer(UPDATE_API)).toString('utf8'));
  if(!data||data.draft||data.prerelease||!/^v\d+\.\d+\.\d+$/.test(String(data.tag_name||'')))
    throw new Error('Versione aggiornamento non disponibile');
  const version=String(data.tag_name).slice(1),short=version.split('.').slice(0,2).join('.');
  const exeName='DocFix_Aggiornamento_'+short+'.exe';
  const shaName='DocFix_Aggiornamento_'+short+'.sha256';
  const exe=(data.assets||[]).find(a=>a.name===exeName);
  const sha=(data.assets||[]).find(a=>a.name===shaName);
  if(!exe||!sha||!Number(exe.size))throw new Error('File aggiornamento incompleti: installazione annullata');
  return {version,short,exeName,shaName,exeUrl:exe.browser_download_url,
    shaUrl:sha.browser_download_url,size:Number(exe.size),
    notes:String(data.body||'')};
}
async function checkForUpdates(){
  const current=app.getVersion(),latest=await getLatestUpdate();
  return {current,latest:latest.version,available:isNewerVersion(latest.version,current),notes:latest.notes};
}
// IPC boundary: only structured-cloneable primitive fields can cross
// Electron's process boundary. Keep progress and response data serializable.
function cloneSafeUpdateResult(r){
 return {ok:r?.ok===true,available:r?.available===true,
  current:String(r?.current||''),latest:String(r?.latest||''),
  notes:String(r?.notes||''),error:String(r?.error||''),
  launching:r?.launching===true};
}
function sendUpdateProgress(sender,data){
 try{
  if(!sender||sender.isDestroyed())return;
  sender.send('docfix:update:progress',{
   phase:String(data?.phase||''),percent:Number(data?.percent)||0,
   message:String(data?.message||''),downloaded:Number(data?.downloaded)||0,
   total:Number(data?.total)||0,speed:Number(data?.speed)||0,
   etaSeconds:Number.isFinite(data?.etaSeconds)?Number(data.etaSeconds):null
  });
 }catch(error){log('UPDATE_PROGRESS_IPC_FAIL',String(error?.message||error))}
}
async function downloadVerifiedUpdate(sender){
  sendUpdateProgress(sender,{phase:'preparing',percent:2,message:'Preparo aggiornamento…'});
  const latest=await getLatestUpdate();
  const current=app.getVersion();
  if(!latest)return {available:false,current,latest:current};
  if(!isNewerVersion(latest.version,current))return {available:false,current,latest:latest.version};
  sendUpdateProgress(sender,{phase:'metadata',percent:5,message:'Pacchetto trovato · preparo il download',total:latest.size||0});
  log('UPDATE_DOWNLOAD_START',current,'->',latest.version);
  const started=Date.now();
  const [exe,shaRaw]=await Promise.all([
    httpsBuffer(latest.exeUrl,{'Accept':'application/octet-stream'},0,(received,total)=>{
      const known=total||latest.size||0,raw=known?Math.min(1,received/known):0;
      const elapsed=Math.max(.25,(Date.now()-started)/1000),speed=received/elapsed,eta=known&&speed>1024?Math.max(0,(known-received)/speed):null;
      sendUpdateProgress(sender,{phase:'download',percent:Math.max(6,Math.min(88,Math.round(6+raw*82))),message:'Scarico aggiornamento',downloaded:received,total:known,speed,etaSeconds:eta});
    },latest.size),
    httpsBuffer(latest.shaUrl,{'Accept':'text/plain'})
  ]);
  sendUpdateProgress(sender,{phase:'verify',percent:92,message:'Verifico integrità SHA-256…',downloaded:exe.length,total:latest.size||exe.length});
  if(latest.size&&exe.length!==latest.size)throw new Error('Dimensione aggiornamento non valida');
  const expected=(shaRaw.toString('utf8').match(/[a-fA-F0-9]{64}/)||[])[0]?.toLowerCase();
  if(!expected)throw new Error('Firma SHA-256 aggiornamento mancante');
  const actual=crypto.createHash('sha256').update(exe).digest('hex');
  if(actual!==expected)throw new Error('Verifica SHA-256 aggiornamento fallita');
  sendUpdateProgress(sender,{phase:'save',percent:96,message:'Pacchetto verificato · preparo installazione…',downloaded:exe.length,total:exe.length,etaSeconds:4});
  const dir=path.join(app.getPath('userData'),'updates');fs.mkdirSync(dir,{recursive:true});
  const updater=path.join(dir,latest.exeName);fs.writeFileSync(updater,exe);
  log('UPDATE_VERIFIED',latest.version,actual,exe.length);
  return {available:true,current,latest:latest.version,updater};
}
function launchVerifiedUpdater(updater){
  // Quit only after Windows confirms that the verified updater process spawned.
  return new Promise((resolve,reject)=>{
    const child=spawn(updater,['/S'],{
      detached:true,
      windowsHide:false,
      stdio:'ignore',
      cwd:path.dirname(updater)
    });
    let settled=false;
    child.once('error',err=>{
      if(settled)return;settled=true;log('UPDATE_LAUNCH_ERROR',err);reject(err);
    });
    child.once('spawn',()=>{
      if(settled)return;settled=true;child.unref();
      log('UPDATE_DIRECT_LAUNCHED',updater,'pid='+String(child.pid||0));
      setTimeout(()=>app.quit(),1200);
      resolve(true);
    });
  });
}

ipcMain.handle('docfix:update:version',()=>app.getVersion());
ipcMain.handle('docfix:update:last-result',()=>updateReceiptStatus);
ipcMain.handle('docfix:update:check',async()=>{
 try{return cloneSafeUpdateResult({ok:true,...await checkForUpdates()});}
 catch(error){
  log('UPDATE_CHECK_FAIL',error);
  return cloneSafeUpdateResult({ok:false,error:String(error?.message||error)});
 }
});
ipcMain.handle('docfix:update:install',async(event)=>{
 let stage='download';
 try{
  const r=await downloadVerifiedUpdate(event.sender);
  if(!r.available)return cloneSafeUpdateResult({ok:true,...r});
  sendUpdateProgress(event.sender,{phase:'install',percent:98,message:'Applico aggiornamento…'});
  writeUpdateReceipt(r.latest);
  stage='launch';
  try{await launchVerifiedUpdater(r.updater)}catch(error){clearUpdateReceipt();throw error;}
  sendUpdateProgress(event.sender,{phase:'restart',percent:99,
   message:'Installer avviato · versione da verificare al prossimo avvio'});
  // Never send file handles, processes, Buffers or platform objects to UI.
  return cloneSafeUpdateResult({ok:true,current:r.current,latest:r.latest,
   available:true,launching:true});
 }catch(error){
  const message=stage+': '+String(error?.message||error);
  sendUpdateProgress(event.sender,{phase:'error',percent:0,message});
  log('UPDATE_INSTALL_FAIL',stage,error);
  return cloneSafeUpdateResult({ok:false,error:message});
 }
});

function fatalStartup(err){
  log('FATAL_STARTUP',err);
  try{dialog.showErrorBox('DocFix non può avviarsi','Si è verificato un problema nei componenti del programma. Reinstalla DocFix.\n\nDettaglio: '+(err?.message||err));}catch{}
  app.exit(1);
}

process.on('uncaughtException',e=>{log('UNCAUGHT',e);if(!quitting&&!SELF_TEST)dialog.showErrorBox('Errore DocFix','Si è verificato un errore inatteso. Puoi riaprire DocFix; i documenti originali non vengono modificati.');});
process.on('unhandledRejection',e=>log('UNHANDLED_REJECTION',e));

const gotLock=app.requestSingleInstanceLock();
if(!gotLock){app.quit();}else{
  app.on('second-instance',()=>{
    if(mainWindow&&!mainWindow.isDestroyed()){
      if(mainWindow.isMinimized())mainWindow.restore();
      mainWindow.show();mainWindow.focus();mainWindow.moveTop?.();
      log('SECOND_INSTANCE_FOCUSED');
    }else{
      pendingSecondInstance=true;
      log('SECOND_INSTANCE_PENDING');
    }
  });
  app.whenReady().then(async()=>{
    app.setAppUserModelId?.('it.jorrob.docfix');
    initLog();
    updateReceiptStatus=inspectUpdateReceipt();
    registerOcrHandlers({ipcMain,app,log});
    try{if(SELF_TEST)await runSelfTest();else await createWindow({show:true,selfTest:false});}
    catch(e){fatalStartup(e);}
  });
}
app.on('before-quit',()=>{quitting=true;});
app.on('window-all-closed',()=>{try{server?.close();}catch{} if(process.platform!=='darwin'||SELF_TEST)app.quit();});
