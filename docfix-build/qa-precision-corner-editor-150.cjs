'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const code=fs.readFileSync(path.join(__dirname,'app/card-precision-editor.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'app/index.html'),'utf8');
const win={};vm.runInNewContext(code,{window:win,Math});
const ui=win.DocFixPrecisionEditor;
assert.ok(ui&&ui.version==='1.9.50-candidate');
const points=[{x:.15,y:.20},{x:.85,y:.20},{x:.85,y:.80},{x:.15,y:.80}];
const ok=q=>q.every(p=>p.x>.001&&p.x<.999&&p.y>.001&&p.y<.999)
 &&q[0].x<q[1].x&&q[3].x<q[2].x&&q[0].y<q[3].y&&q[1].y<q[2].y;
for(const [w,h] of [[1600,1200],[2040,1530],[820,615]]){
 const right=ui.nudge(points,0,1,0,w,h,1,ok);
 const up=ui.nudge(points,0,0,-1,w,h,1,ok);
 const downTen=ui.nudge(points,2,0,1,w,h,10,ok);
 assert.ok(Math.abs((right[0].x-points[0].x)*w-1)<1e-7,'horizontal nudge 1 SOURCE pixel');
 assert.ok(Math.abs((up[0].y-points[0].y)*h+1)<1e-7,'vertical nudge 1 SOURCE pixel');
 assert.ok(Math.abs((downTen[2].y-points[2].y)*h-10)<1e-7,'shift nudge 10 SOURCE pixels');
 assert.deepEqual(points,[{x:.15,y:.20},{x:.85,y:.20},{x:.85,y:.80},{x:.15,y:.80}],'initial quad is immutable');
}
assert.equal(ui.nudge(points,-1,1,0,1600,1200,1,ok),null,'invalid index rejected');
assert.equal(ui.nudge(points,0,1,0,0,1200,1,ok),null,'invalid image rejected');
const rejected=ui.nudge(points,0,1,0,1600,1200,1600,ok);
assert.equal(rejected,null,'invalid corner geometry must not be applied');
const r={left:13,top:26,width:500,height:400};
const p=ui.screenToImage(263,226,r,1600,1200);
assert.equal(p.x,800);assert.equal(p.y,600);
let drawn=[],paint=[];
const canvas={width:240,height:240,getContext:()=>({
 save:()=>paint.push('save'),restore:()=>paint.push('restore'),
 fillRect:(...a)=>paint.push(['fill',...a]),
 drawImage:(...a)=>drawn.push(a),
 beginPath:()=>{},moveTo:()=>{},lineTo:()=>{},stroke:()=>{},
 set fillStyle(v){},set strokeStyle(v){},set lineWidth(v){},set imageSmoothingEnabled(v){assert.equal(v,false);}
})};
assert.equal(ui.drawZoom(canvas,{width:1600,height:1200},{x:.5,y:.5},{span:48}),true);
assert.equal(drawn.length,1);
const [src,sx,sy,sw,sh,dx,dy,dw,dh]=drawn[0];
assert.equal(sx,776);assert.equal(sy,576);assert.equal(sw,48);assert.equal(sh,48);
assert.ok(Math.abs(dx+(800-sx)*dw/sw-canvas.width/2)<1e-8,'selected source pixel centered');
assert.ok(Math.abs(dy+(600-sy)*dh/sh-canvas.height/2)<1e-8);
// Separate explicit snap test: four real plastic edges must win over
// barcode stripes printed inside the material. No personal photos in CI.
const WW=900,HH=650,rgba=new Uint8ClampedArray(WW*HH*4);
for(let y=0;y<HH;y++)for(let x=0;x<WW;x++){
 let rgb=[142,138,136];
 if(x>=100&&x<=794&&y>=105&&y<=540){
  rgb=[180,214,221];
  if(x>=175&&x<715&&y>=443&&y<486&&x%8<4)rgb=[29,44,53];
  if(x>=180&&x<720&&y>=498&&y<524&&x%16<11)rgb=[52,64,73];
 }
 const k=(y*WW+x)*4;rgba[k]=rgb[0];rgba[k+1]=rgb[1];rgba[k+2]=rgb[2];rgba[k+3]=255;
}
const initial=[[94,99],[801,99],[801,547],[94,547]].map(([x,y])=>({x:x/WW,y:y/HH}));
const snap=ui.snapRGBA(rgba,WW,HH,initial);
assert.ok(snap?.quad,'four physical edges on neutral table should yield a proposal');
assert.equal(snap.physicallyVerified,false,'edge suggestion is not PDF confirmation');
assert.ok(snap.matchedSides>=3,'sufficient distributed edge support');
const edgePx=snap.quad.map(p=>({x:p.x*WW,y:p.y*HH}));
console.log('SNAP QA GEOMETRY',JSON.stringify({edgePx,matchedSides:snap.matchedSides}));
assert.ok(edgePx[0].x>95&&edgePx[0].x<110&&edgePx[0].y>100&&edgePx[0].y<118);
assert.ok(edgePx[2].x>785&&edgePx[2].x<800&&edgePx[2].y>527&&edgePx[2].y<547,
 'third MRZ stripe and all physical plastic preserved');
const empty=new Uint8ClampedArray(WW*HH*4);
for(let i=0;i<empty.length;i+=4){empty[i]=142;empty[i+1]=138;empty[i+2]=136;empty[i+3]=255;}
assert.equal(ui.snapRGBA(empty,WW,HH,initial),null,'blank table must never create a card');
assert.ok(html.includes("id=\"edit-edge-snap\""),'border snap is only an explicit user action');
assert.ok(html.includes("window.DocFixPrecisionEditor?.snap?.(editSource,editQuad)"));
assert.ok(html.includes("window.DocFixScanner.resize(editSource,2200)"),'editor must use high-resolution preview');
assert.ok(!html.includes("img.src=thumb(editSource)"),'650px editor old bug is removed');
assert.ok(html.includes('id="edit-zoom"')&&html.includes('id="edit-zoom-info"'));
assert.ok(html.includes("window.DocFixPrecisionEditor?.nudge?.("));
assert.ok(html.includes("ev.shiftKey?10:1"),'Shift arrow moves 10 source pixels');
assert.ok(html.includes("min-height:0;"),'no image/corner-overlay letterboxing');
assert.ok(html.includes("entries.some(e=>e.manualPending===true)"),'unconfirmed crops cannot export');
// The actual final commit is delegated to the manual edit module.
assert.ok(html.includes("window.DocFixManualEdit?.commit(e,editSource,editRotation,editQuad,mode,"));
assert.ok(html.includes("crop:(c,q)=>window.DocFixScanner.process(c,{crop:true,quad:q,rotation:0"));
const manual=fs.readFileSync(path.join(__dirname,'app/docfix-manual-edit.js'),'utf8');
assert.ok(manual.includes('function commit('));
console.log('PASS: precise editor 1/10 original-pixel moves at 820/1600/2040, centered pixel zoom, source-first perspective, keyboard, no unsafe export');

 {
 const quad=[{x:.15,y:.20},{x:.85,y:.23},{x:.83,y:.52},{x:.14,y:.50}];
 const before=JSON.stringify(quad);
 let count=0;
 // Includes the dimensions of the two supplied photos, but entirely
 // fabricated geometry. No personal pixels or coordinates.
 for(const [w,h] of [[1152,2048],[1740,2048],[2048,1152],[820,615]])
 for(let side=0;side<4;side++)for(const px of [-10,-1,1,10]){
  const moved=ui.nudgeSide(quad,side,px,w,h,()=>true);assert.ok(moved);
  const a=quad[side],b=quad[(side+1)%4],dx=(b.x-a.x)*w,dy=(b.y-a.y)*h;
  const normal=[dy/Math.hypot(dx,dy),-dx/Math.hypot(dx,dy)];
  for(let i=0;i<4;i++){
   const shift=[(moved[i].x-quad[i].x)*w,(moved[i].y-quad[i].y)*h],selected=i===side||i===(side+1)%4;
   assert.ok(Math.abs(shift[0]-(selected?px*normal[0]:0))<1e-8);
   assert.ok(Math.abs(shift[1]-(selected?px*normal[1]:0))<1e-8);
  }
  assert.equal(JSON.stringify(quad),before);count++;
 }
 const near=[{x:.1,y:.1},{x:.9,y:.1},{x:.9,y:.995},{x:.1,y:.995}];
 assert.equal(ui.nudgeSide(near,2,10,1152,2048,()=>true),null);
 assert.equal(ui.nudgeSide(quad,2,-200,1152,2048,()=>false),null);
 assert.equal(ui.nudgeSide(quad,4,1,1152,2048,()=>true),null);
 assert.equal(ui.nudgeSide(quad,2,NaN,1152,2048,()=>true),null);
 assert.equal(ui.nudgeSide(quad,2,1000,1152,2048,()=>true),null);
 assert.equal(ui.nudgeSide(quad.slice().reverse(),2,1,1152,2048,()=>true),null);
 assert.equal(ui.nudgeSide(quad,2,1,0,2048,()=>true),null);
 assert.equal(ui.nudgeSide(quad,2,1,1152,2048,null),null);
 const a=html.indexOf('function precisionMoveSide('),b=html.indexOf('for(const [id,pixels]',a);
 const state={quad:quad.map(p=>({...p})),source:{width:1152,height:2048},pending:true,verified:false};
 const controls={'editor':{hidden:false},'edit-side':{value:'2'},'edit-side-status':{},'corners':{querySelectorAll:()=>quad.map(()=>({style:{}}))}};
 const factory=new Function('window','$','state','drawFrame','let editIndex=0,editQuad=state.quad,editSource=state.source,editCorner=0;\n'+html.slice(a,b)+'\nreturn {move:precisionMoveSide,quad:()=>editQuad};');
 const api=factory({DocFixPrecisionEditor:ui,DocFixScanner:{validQuad:()=>true}},id=>controls[id],state,()=>{});
 assert.equal(api.move(10),true);assert.ok(api.quad()[2].y>quad[2].y);assert.equal(state.pending,true);assert.equal(state.verified,false);
 controls.editor.hidden=true;assert.equal(api.move(10),false);
 console.log('PASS '+count+' source-pixel side moves, 8 invalid-input/frame vetoes and actual draft-only editor handler');
 }

 {
 // Real pixel rasters with fabricated geometry, including a weak lower
 // edge and an adjacent card. No personal image or coordinates.
 const w=1600,h=1200,box=(l,t,r,b)=>[{x:l/w,y:t/h},{x:r/w,y:t/h},{x:r/w,y:b/h},{x:l/w,y:b/h}];
 const q=box(180,120,980,590),truth=box(180,120,980,625),other=box(180,790,980,1290).map(p=>({...p,y:Math.min(.98,p.y)}));
 const source={width:w,height:h},hint={type:'cie',side:'retro'};
 const make=(mode)=>{
  const made=[],calls=[];
  const scan={validQuad:q=>Array.isArray(q)&&q.length===4&&q.every(p=>p.x>0&&p.x<1&&p.y>0&&p.y<1),
   resize:(s,n)=>{
    const sw=n,sh=Math.round(n*h/w),data=new Uint8ClampedArray(sw*sh*4);
    for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){
     const px=x*w/sw,py=y*h/sh,inside=px>=180&&px<=980&&py>=120&&py<=625;
     const color=inside?[190,220,230]:[100,100,100],i=(y*sw+x)*4;
     data.set(mode==='weak'?[140,140,140,255]:[...color,255],i);
    }
    const c={width:sw,height:sh,getContext:()=>({getImageData:()=>({data})})};made.push(c);return c;
   }};
  const audit={inspectCanvas(c,r){calls.push(r);
   if(r===q)return {verified:mode==='already'};
   if(mode==='no-proof'||mode==='rim')return {verified:false,reviewOnly:true};
   return {verified:true,quad:truth,confidence:.93,support:{sidesOk:4,coverage:[.9,.9,.9,.9],strength:45,areaChange:1}};
  }};
  return {scan,audit,made,calls};
 };
 let f=make('good'),r=ui.cieBottomProposal(source,q,[other],hint,f.scan,f.audit);
 assert.ok(r?.needsReview&&r.physicallyVerified===false);assert.equal(r.method,'cie-bottom-reference-agreement');
 assert.ok(f.made.every(c=>c.width===1&&c.height===1));
 for(const mode of ['weak','already','no-proof','rim']){f=make(mode);assert.equal(ui.cieBottomProposal(source,q,[other],hint,f.scan,f.audit),null);assert.ok(f.made.every(c=>c.width===1&&c.height===1));}
 f=make('good');
 for(const profile of [{type:'cf',side:'retro'},{type:'cie',side:'fronte'},{type:'id-td1',side:'retro'},null])assert.equal(ui.cieBottomProposal(source,q,[other],profile,f.scan,f.audit),null);
 assert.equal(ui.cieBottomProposal(source,q,[],hint,f.scan,f.audit),null);
 assert.equal(ui.cieBottomProposal(source,q,[box(180,635,980,1100)],hint,f.scan,f.audit),null);
 assert.equal(ui.cieBottomProposal(source,truth,[other],hint,f.scan,f.audit),null);
 assert.equal(source.width,w);
 assert.ok(html.includes('hidden=!cieBottomContext()'));assert.ok(html.includes('e.manualPending!==true||e.cropVerified===true'));
 console.log('PASS selective CI draft: one positive, 11 negative cases, independent pixel snap and scratch release');
 }

 {
 // Actual source-pixel algorithms; synthetic rasters and resize adapter.
 const host={};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'app/card-quad-audit.js'),'utf8'),{window:host,Math});
 const w=1600,h=1200,box=(l,t,r,b)=>[{x:l/w,y:t/h},{x:r/w,y:t/h},{x:r/w,y:b/h},{x:l/w,y:b/h}];
 const source={width:w,height:h},q=box(180,120,980,580),truth=box(180,120,980,625),other=box(180,790,980,1170);
 const hint={type:'cie',side:'retro'};
 function trial(mode,rough=q,peer=other,profile=hint){
  const made=[],scan={validQuad:q=>Array.isArray(q)&&q.length===4&&q.every(p=>p.x>0&&p.x<1&&p.y>0&&p.y<1),
   resize:(s,n)=>{
    const sw=n,sh=Math.round(n*h/w),data=new Uint8ClampedArray(sw*sh*4);
    for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){
     const px=x*w/sw,py=y*h/sh,inside=px>=180&&px<=980&&py>=120&&py<=(['fake-step','fake-stripe','no-border'].includes(mode)?690:625);
     let color=inside?[190,220,230]:[100,100,100];
     if(mode==='weak'&&py>570&&px>=180&&px<=980)color=[105,105,105];
     if(inside&&mode==='inner-line'&&py>575&&py<585)color=[30,30,30];
     if(inside&&mode==='fake-step'&&py>625)color=[105,105,105];
     if(inside&&mode==='fake-stripe'&&py>618&&py<632)color=[30,30,30];
     data.set([...color,255],(y*sw+x)*4);
    }
    const c={width:sw,height:sh,getContext:()=>({getImageData:()=>({data})})};made.push(c);return c;
   }};
  const result=ui.cieBottomProposal(source,rough,[peer],profile,scan,host.DocFixQuadAudit);
  assert.ok(made.every(c=>c.width===1&&c.height===1));
  assert.equal(source.width,w);
  return result;
 }
 const rect=a=>[Math.min(...a.map(p=>p.x)),Math.min(...a.map(p=>p.y)),Math.max(...a.map(p=>p.x)),Math.max(...a.map(p=>p.y))];
 const area=a=>Math.max(0,a[2]-a[0])*Math.max(0,a[3]-a[1]);
 const coverage=a=>{const t=rect(truth),u=rect(a),overlap=Math.max(0,Math.min(t[2],u[2])-Math.max(t[0],u[0]))*Math.max(0,Math.min(t[3],u[3])-Math.max(t[1],u[1]));return {coverage:100*overlap/area(t),residual:100*(area(u)-overlap)/area(u)};};
 const before=coverage(q),after=[];
 for(const mode of ['strong','inner-line']){
  const r=trial(mode);assert.ok(r?.needsReview&&r.physicallyVerified===false,mode+' missing');
  const metrics=coverage(r.quad);assert.ok(metrics.coverage>=99&&metrics.residual<=1&&metrics.coverage>before.coverage+5,mode+' inaccurate');after.push(metrics);
 }
 const negatives=[trial('weak'),trial('fake-step'),trial('fake-stripe'),trial('no-border'),trial('strong',truth),trial('strong',q,box(180,635,980,1100)),trial('strong',q,other,{type:'cf',side:'retro'}),trial('strong',q,other,{type:'cie',side:'fronte'})];
 assert.ok(negatives.every(x=>x===null),'false proposal on negative raster');
 console.log('PASS actual pixel audits and snap: '+JSON.stringify({before,after,proposals:2,negativeCases:negatives.length,falsePositiveProposals:negatives.filter(Boolean).length,manualOnly:true}));
 }
