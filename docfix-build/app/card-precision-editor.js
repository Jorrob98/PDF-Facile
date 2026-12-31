/* DocFix 1.9.50: original-pixel precision editor helpers.
 * The selected corner is moved in ORIGINAL SOURCE pixels, not CSS pixels
 * or the compressed 650 px thumbnail. No photos or coordinates leave
 * the computer. Manual confirmation remains mandatory.
 */
(()=>{'use strict';
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 function nudge(q,index,dx,dy,sourceWidth,sourceHeight,step=1,validate=null){
  if(!Array.isArray(q)||q.length!==4||index<0||index>3||
     !Number.isFinite(sourceWidth)||!Number.isFinite(sourceHeight)||
     sourceWidth<1||sourceHeight<1||!Number.isFinite(dx)||!Number.isFinite(dy))
   return null;
  const moved=q.map(p=>({...p}));
  const point=moved[index];
  point.x=clamp(point.x+dx*step/sourceWidth,.001,.999);
  point.y=clamp(point.y+dy*step/sourceHeight,.001,.999);
  if(validate&&validate(moved)!==true)return null;
  return moved;
 }
 // Move both endpoints along the same physical normal in source pixels.
 // Reject the entire move rather than clamping one endpoint at the frame.
 // This only changes a draft quad and never approves a crop.
 function nudgeSide(q,index,pixels,w,h,validate){
  if(!Array.isArray(q)||q.length!==4||!Number.isInteger(index)||index<0||index>3||
     !Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<2||h<2||
     !Number.isFinite(pixels)||Math.abs(pixels)>Math.min(w,h)*.15||typeof validate!=='function'||
     Array.from(q).some(p=>!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<.001||p.x>.999||p.y<.001||p.y>.999))return null;
  const convex=a=>a.every((p,i)=>{
   const b=a[(i+1)%4],c=a[(i+2)%4];
   return ((b.x-p.x)*(c.y-b.y)-(b.y-p.y)*(c.x-b.x))*w*h>4;
  });
  if(!convex(q)||validate(q)!==true)return null;
  const j=(index+1)%4,a=q[index],b=q[j],dx=(b.x-a.x)*w,dy=(b.y-a.y)*h,len=Math.hypot(dx,dy);
  if(len<2)return null;
  const tx=dy/len*pixels/w,ty=-dx/len*pixels/h;
  const moved=q.map((p,i)=>i===index||i===j?{x:p.x+tx,y:p.y+ty}:{...p});
  if(moved.some(p=>p.x<.001||p.x>.999||p.y<.001||p.y>.999)||!convex(moved)||validate(moved)!==true)return null;
  return moved;
 }
 function screenToImage(eventX,eventY,rect,sourceWidth,sourceHeight){
  if(!rect||!(rect.width>0&&rect.height>0))return null;
  return {x:clamp((eventX-rect.left)/rect.width,0,1)*sourceWidth,
   y:clamp((eventY-rect.top)/rect.height,0,1)*sourceHeight};
 }
 function drawZoom(canvas,source,point,{span=60}={}){
  if(!canvas||!source||!(source.width>0&&source.height>0)||!point)return false;
  const ctx=canvas.getContext('2d',{alpha:false});
  if(!ctx)return false;
  const w=canvas.width,h=canvas.height;
  if(!w||!h)return false;
  const cx=clamp(Math.round(point.x*source.width),0,source.width-1);
  const cy=clamp(Math.round(point.y*source.height),0,source.height-1);
  const radius=Math.max(10,Math.floor(span/2));
  const sx=Math.max(0,cx-radius),sy=Math.max(0,cy-radius);
  const ex=Math.min(source.width,cx+radius),ey=Math.min(source.height,cy+radius);
  const drawW=Math.max(1,ex-sx),drawH=Math.max(1,ey-sy);
  const srcScale=Math.max(w/span,h/span);
  const destX=w/2-(cx-sx)*srcScale;
  const destY=h/2-(cy-sy)*srcScale;
  ctx.save();
  ctx.fillStyle='#e7ebef';ctx.fillRect(0,0,w,h);
  ctx.imageSmoothingEnabled=false;
  // Physical pixels are enlarged, not interpolated away.
  ctx.drawImage(source,sx,sy,drawW,drawH,
    destX,destY,
    drawW*srcScale,drawH*srcScale);
  ctx.strokeStyle='#fff';ctx.lineWidth=3;
  ctx.beginPath();ctx.moveTo(w/2,0);ctx.lineTo(w/2,h);
  ctx.moveTo(0,h/2);ctx.lineTo(w,h/2);ctx.stroke();
  ctx.strokeStyle='#06776d';ctx.lineWidth=1;
  ctx.beginPath();ctx.moveTo(w/2,0);ctx.lineTo(w/2,h);
  ctx.moveTo(0,h/2);ctx.lineTo(w,h/2);ctx.stroke();
  ctx.restore();
  return true;
 }
 function median(a){
  const b=a.slice().sort((x,y)=>x-y);
  return b[Math.floor(b.length/2)]||0;
 }
 // Compute offsets once and compare directly in the immutable RGBA buffer.
 function pixelIndex(w,h,x,y){
  const ix=clamp(Math.round(x),1,w-2),iy=clamp(Math.round(y),1,h-2);
  return (iy*w+ix)*4;
 }
 function deltaAt(d,a,b){return Math.hypot(d[a]-d[b],d[a+1]-d[b+1],d[a+2]-d[b+2]);}
 function deltaRef(d,a,b){return Math.hypot(d[a]-b[0],d[a+1]-b[1],d[a+2]-b[2]);}
 function intersection(a,b){
  const cross=(p,q)=>p.x*q.y-p.y*q.x;
  const ap={x:a.end.x-a.start.x,y:a.end.y-a.start.y};
  const bp={x:b.end.x-b.start.x,y:b.end.y-b.start.y};
  const den=cross(ap,bp);
  if(Math.abs(den)<.05)return null;
  const sep={x:b.start.x-a.start.x,y:b.start.y-a.start.y};
  const t=cross(sep,bp)/den;
  return {x:a.start.x+ap.x*t,y:a.start.y+ap.y*t};
 }
 // A suggested snap is conservative and NEVER a verified automatic crop.
 // It only searches within ~1.5% of the existing operator-selected edge,
 // and requires 3 coherent full-length material boundaries. Printed MRZ
 // stripes cannot become an outside edge far from the operator's placement.
 function snapRGBA(d,w,h,rough){
  if(!d||d.length<w*h*4||w<170||h<120||!Array.isArray(rough)||rough.length!==4)return null;
  const q=rough.map(p=>({x:p.x*w,y:p.y*h}));
  if(q.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)))return null;
  const center={x:q.reduce((a,p)=>a+p.x,0)/4,y:q.reduce((a,p)=>a+p.y,0)/4};
  const length=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const long=(length(q[0],q[1])+length(q[2],q[3]))/2;
  const minor=(length(q[1],q[2])+length(q[3],q[0]))/2;
  const originalRatio=long/Math.max(1,minor);
  if(originalRatio<1.29||originalRatio>1.97||minor<90)return null;
  const radius=clamp(minor*.017,5,21),samples=29;
  const sides=[],angleTrials=[-.03,-.015,0,.015,.03];
  for(let i=0;i<4;i++){
   const a=q[i],b=q[(i+1)%4],vx=b.x-a.x,vy=b.y-a.y,L=Math.hypot(vx,vy);
   if(L<65)return null;
   let nx=-vy/L,ny=vx/L;
   const midpoint={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
   if(nx*(center.x-midpoint.x)+ny*(center.y-midpoint.y)<0){nx=-nx;ny=-ny;}
   const base=Array.from({length:samples},(_,j)=>{
    const t=.14+.72*j/(samples-1);
    return {x:a.x+vx*t,y:a.y+vy*t,t};
   });
   const bg=base.map(p=>pixelIndex(w,h,p.x-nx*radius*2.5,p.y-ny*radius*2.5));
   const bgRef=[0,1,2].map(c=>median(bg.map(v=>d[v+c])));
   let best=null;
   for(let offset=-radius;offset<=radius;offset+=1.25){
    for(const tilt of angleTrials){
     const strengths=[],microStrengths=[],exterior=[];
     for(const p of base){
      const shift=offset+(p.t-.5)*L*tilt;
      const x=p.x+shift*nx,y=p.y+shift*ny;
      const inside=pixelIndex(w,h,x+nx*3.6,y+ny*3.6);
      const outside=pixelIndex(w,h,x-nx*3.6,y-ny*3.6);
      strengths.push(deltaAt(d,inside,outside));
      // Wide ±3.6px contrast finds the correct side but has a broad
      // plateau. The ±1px transition pins the TRUE plastic boundary,
      // instead of stopping 4–6 pixels before it.
      microStrengths.push(deltaAt(d,
       pixelIndex(w,h,x+nx*1.05,y+ny*1.05),
       pixelIndex(w,h,x-nx*1.05,y-ny*1.05)));
      exterior.push(deltaRef(d,outside,bgRef));
     }
     const contrast=median(strengths);
     const support=strengths.filter(v=>v>=18).length/samples;
     const exteriorDistance=median(exterior);
     const distribution=[0,1,2].map(k=>strengths.slice(Math.floor(k*samples/3),Math.floor((k+1)*samples/3))
      .filter(v=>v>=16).length/Math.max(1,Math.floor((k+1)*samples/3)-Math.floor(k*samples/3)));
     const immediate=median(microStrengths);
     const lowerImmediate=median(microStrengths.slice().sort((x,y)=>x-y).slice(0,Math.ceil(samples*.55)));
     const score=contrast*.19+immediate*.57+lowerImmediate*.24+
      support*4-.07*Math.abs(offset)-Math.abs(tilt)*7-exteriorDistance*.12;
     if(!best||score>best.score)best={score,offset,tilt,contrast,immediate,support,exteriorDistance,distribution};
    }
   }
   const supported=best&&best.contrast>=22&&best.support>=.65&&
    best.score>=13&&best.immediate>=11&&best.exteriorDistance<74&&best.distribution.filter(x=>x>.43).length>=2;
   if(!supported){sides.push({start:a,end:b,supported:false});continue;}
   const edgeStart={x:a.x+(best.offset-L*best.tilt/2)*nx,
    y:a.y+(best.offset-L*best.tilt/2)*ny};
   const edgeEnd={x:b.x+(best.offset+L*best.tilt/2)*nx,
    y:b.y+(best.offset+L*best.tilt/2)*ny};
   // A 1.5 source-pixel outward margin preserves rounded plastic corners.
   sides.push({start:{x:edgeStart.x-nx*1.5,y:edgeStart.y-ny*1.5},
    end:{x:edgeEnd.x-nx*1.5,y:edgeEnd.y-ny*1.5},supported:true,score:best.score});
  }
  const supported=sides.filter(x=>x.supported).length;
  // Never move a quadrilateral if multiple physical boundaries are missing.
  if(supported<3)return null;
  const quad=[];
  for(let i=0;i<4;i++){
   const p=intersection(sides[(i+3)%4],sides[i]);
   if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||
    p.x<2||p.x>w-3||p.y<2||p.y>h-3)return null;
   quad.push({x:p.x/w,y:p.y/h});
  }
  const area=q=>Math.abs(q.reduce((sum,p,i)=>sum+p.x*q[(i+1)%4].y-p.y*q[(i+1)%4].x,0))/2;
  const oldArea=area(q),newArea=area(quad.map(p=>({x:p.x*w,y:p.y*h})));
  const sourcePixels=quad.map(p=>({x:p.x*w,y:p.y*h}));
  const newLong=(length(sourcePixels[0],sourcePixels[1])+length(sourcePixels[2],sourcePixels[3]))/2;
  const newMinor=(length(sourcePixels[1],sourcePixels[2])+length(sourcePixels[3],sourcePixels[0]))/2;
  if(newArea/oldArea<.93||newArea/oldArea>1.09||
   newLong/Math.max(1,newMinor)<1.39||newLong/Math.max(1,newMinor)>1.89)return null;
  if(quad.some((p,i)=>Math.hypot(p.x*w-q[i].x,p.y*h-q[i].y)>radius*3.6))return null;
  return {quad,matchedSides:supported,needsReview:true,physicallyVerified:false,
   method:'bounded-source-edge-snap'};
 }
 function snap(source,rough){
  if(!source||!rough||!(source.width>0&&source.height>0))return null;
  try{
   const d=source.getContext('2d',{willReadFrequently:true})
    .getImageData(0,0,source.width,source.height).data;
   return snapRGBA(d,source.width,source.height,rough);
  }catch(e){console.warn('DocFix edge snap unavailable',e);return null;}
 }

 // Selective CI rear recovery: geometry and original pixels, not OCR text
 // as proof of the perimeter. All outputs remain uncommitted editor drafts.
 function cieBottomProposal(source,rough,neighbours,hint,scan,audit){
  if(hint?.type!=='cie'||hint.side!=='retro'||!source||!scan?.validQuad||!scan?.resize||!audit?.inspectCanvas||
     !Array.isArray(neighbours)||neighbours.length!==1||!scan.validQuad(rough)||!scan.validQuad(neighbours[0]))return null;
  const w=source.width,h=source.height;
  if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||Math.max(w,h)<1400||Math.min(w,h)<600||w*h>12000000)return null;
  const length=(a,b)=>Math.hypot((a.x-b.x)*w,(a.y-b.y)*h),shape=q=>{
   const long=(length(q[0],q[1])+length(q[2],q[3]))/2,short=(length(q[1],q[2])+length(q[3],q[0]))/2;
   return {long,short,ratio:long/short};
  };
  const b=shape(rough),target=85.60/53.98;
  if(!Number.isFinite(b.ratio)||b.short<120||b.ratio<1.64||b.ratio>1.82)return null;
  const close=(a,z,t)=>a.every((p,i)=>length(p,z[i])<=b.short*t);
  const bounds=q=>[Math.min(...q.map(p=>p.x*w)),Math.min(...q.map(p=>p.y*h)),Math.max(...q.map(p=>p.x*w)),Math.max(...q.map(p=>p.y*h))];
  const other=bounds(neighbours[0]),clear=q=>{
   const z=bounds(q),gap=b.short*.025;
   return z[2]+gap<other[0]||other[2]+gap<z[0]||z[3]+gap<other[1]||other[3]+gap<z[1];
  };
  const valid=q=>Array.isArray(q)&&q.length===4&&q.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>.003&&p.x<.997&&p.y>.003&&p.y<.997)&&scan.validQuad(q)&&clear(q);
  if(!valid(rough))return null;
  // No inferred shape or printed rim can establish a four-side boundary.
  const strong=r=>r?.verified===true&&!r.reviewOnly&&!r.printedRim&&valid(r.quad)&&r.support?.sidesOk===4&&
   Array.isArray(r.support.coverage)&&r.support.coverage.length===4&&Array.from(r.support.coverage).every(v=>Number.isFinite(v)&&v>=.83&&v<=1)&&
   r.support.strength>=32&&r.support.areaChange>=.94&&r.support.areaChange<=1.10&&r.confidence>=.90&&r.confidence<=1;
  const fits=q=>{
   if(!valid(q))return false;
   const s=shape(q),delta=(s.short-b.short)/b.short;
   return Math.abs(s.ratio-target)<=.035&&Math.abs(s.ratio-target)<Math.abs(b.ratio-target)*.5&&
     delta>=.025&&delta<=.105&&Math.abs(s.long/b.long-1)<=.025&&
     length(q[0],rough[0])<=b.short*.012&&length(q[1],rough[1])<=b.short*.012;
  };
  // Veto a boundary when either longitudinal side continues beyond it.
  // This catches low-contrast printed bands which mimic the table colour.
  // A missing measurable continuation is not proof of absence.
  function sideContinues(canvas,q){
   const sw=canvas.width,sh=canvas.height,g=canvas.getContext('2d',{willReadFrequently:true});
   const d=g.getImageData(0,0,sw,sh).data;
   for(const [top,bottom] of [[0,3],[1,2]]){
    const a={x:q[top].x*sw,y:q[top].y*sh},z={x:q[bottom].x*sw,y:q[bottom].y*sh};
    const dx=z.x-a.x,dy=z.y-a.y,len=Math.hypot(dx,dy),nx=-dy/len,ny=dx/len;
    if(len<65)return true;
    const values=[];
    for(let i=0;i<15;i++){
     const t=.035+.09*i/14,x=z.x+dx*t,y=z.y+dy*t;
     const dist=Math.max(2,Math.min(5,len*.009));
     const p=[Math.round(x+nx*dist),Math.round(y+ny*dist)],r=[Math.round(x-nx*dist),Math.round(y-ny*dist)];
     if([p,r].some(k=>k[0]<1||k[0]>=sw-1||k[1]<1||k[1]>=sh-1))return true;
     const u=(p[1]*sw+p[0])*4,v=(r[1]*sw+r[0])*4;
     if(d[u+3]!==255||d[v+3]!==255)return true;
     values.push([d[u]-d[v],d[u+1]-d[v+1],d[u+2]-d[v+2]]);
    }
    const mean=[0,1,2].map(k=>median(values.map(v=>v[k]))),m=Math.hypot(...mean);
    if(m>=5&&values.filter(v=>v.reduce((sum,c,i)=>sum+c*mean[i],0)/m>=4).length>=11)return true;
   }
   return false;
  }
  const scratch=new Set();
  try{
   const first=scan.resize(source,880);if(!first||!first.width||!first.height)return null;if(first!==source)scratch.add(first);
   const second=scan.resize(source,1400);if(!second||!second.width||!second.height||second===first)return null;if(second!==source)scratch.add(second);
   if(Math.max(second.width,second.height)<Math.max(first.width,first.height)*1.25)return null;
   // An already visible original perimeter vetoes any proposed extension.
   if(audit.inspectCanvas(first,rough,{format:'card'})?.verified===true||
      audit.inspectCanvas(second,rough,{format:'card'})?.verified===true)return null;
   const choices=[];
   for(const margin of [.02,.04,.06,.08,.10]){
    const q=nudgeSide(rough,2,b.short*margin,w,h,valid);if(!q||!fits(q))continue;
    const a=audit.inspectCanvas(first,q,{format:'card'}),z=audit.inspectCanvas(second,q,{format:'card'});
    if(!strong(a)||!strong(z)||!fits(a.quad)||!fits(z.quad)||!close(a.quad,z.quad,.012)||!close(q,z.quad,.023))continue;
    // The existing independent source-edge snap uses a different material
    // contrast score and must identify all four sides near the same result.
    const ref=snap(second,z.quad);
    if(ref?.matchedSides!==4||!fits(ref.quad)||!close(ref.quad,z.quad,.012)||sideContinues(first,z.quad)||sideContinues(second,z.quad))continue;
    choices.push({quad:z.quad,margin});
   }
   if(!choices.length||choices.some(c=>!close(c.quad,choices[0].quad,.012)))return null;
   const best=choices.reduce((a,c)=>Math.abs(shape(c.quad).ratio-target)<Math.abs(shape(a.quad).ratio-target)?c:a);
   return {quad:best.quad.map(p=>({...p})),margin:best.margin,needsReview:true,physicallyVerified:false,method:'cie-bottom-reference-agreement'};
  }catch{return null;}finally{for(const c of scratch)c.width=c.height=1;}
 }
 window.DocFixPrecisionEditor=Object.freeze({cieBottomProposal,nudge,nudgeSide,screenToImage,drawZoom,snapRGBA,snap,version:'1.9.50-candidate'});
})();