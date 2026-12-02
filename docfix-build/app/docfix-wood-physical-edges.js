/* DocFix 1.9.64 — four physical plastic edges on warm wooden backgrounds.
 * The *original* is sampled; all final pixels are warped once from the
 * untouched full-resolution photo. No external model, network or uploads.
 * A four-side matte yields precise corners; only a SECOND independent
 * gradient audit can allow the automatic PDF path. Otherwise review. */
(()=>{'use strict';
 const MAX_SIDE=1100;
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const median=values=>{
  if(!values?.length)return NaN;
  const sorted=values.slice().sort((a,b)=>a-b);
  return sorted[Math.floor(sorted.length/2)];
 };
 const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
 function neutral(r,g,b){
  const hi=Math.max(r,g,b),lo=Math.min(r,g,b);
  return hi>55&&(hi-lo)/Math.max(1,hi)<.53;
 }
 // A contour-derived seed is independent of the bounding rectangle. The
 // convex hull is reduced to four dominant vertices; it is only a seed,
 // never a certificate. Incomplete corners still fail the material gates.
 function contourSeed(data,w,h,rough){
  const minX=Math.max(1,Math.floor(Math.min(...rough.map(p=>p.x*w)))-5);
  const maxX=Math.min(w-2,Math.ceil(Math.max(...rough.map(p=>p.x*w)))+5);
  const minY=Math.max(1,Math.floor(Math.min(...rough.map(p=>p.y*h)))-5);
  const maxY=Math.min(h-2,Math.ceil(Math.max(...rough.map(p=>p.y*h)))+5);
  const points=[];
  for(let y=minY;y<=maxY;y++){
   let l=-1,r=-1;
   for(let x=minX;x<=maxX;x++){
    const k=(y*w+x)*4;
    if(!neutral(data[k],data[k+1],data[k+2]))continue;
    if(l<0)l=x;r=x;
   }
   if(l>=0&&r-l>8){points.push({x:l,y});points.push({x:r,y});}
  }
  if(points.length<80)return null;
  points.sort((a,b)=>a.x-b.x||a.y-b.y);
  const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
  const half=arr=>{const out=[];for(const p of arr){while(out.length>=2&&cross(out[out.length-2],out[out.length-1],p)<=0)out.pop();out.push(p);}return out;};
  let hull=half(points).slice(0,-1).concat(half(points.slice().reverse()).slice(0,-1));
  if(hull.length<4||hull.length>100)return null;
  const area=q=>Math.abs(q.reduce((s,p,i)=>s+p.x*q[(i+1)%q.length].y-p.y*q[(i+1)%q.length].x,0))/2;
  const original=area(hull);
  while(hull.length>4){
   let best=Infinity,at=-1;
   for(let i=0;i<hull.length;i++){const cost=Math.abs(cross(hull[(i+hull.length-1)%hull.length],hull[i],hull[(i+1)%hull.length]));if(cost<best){best=cost;at=i;}}
   hull.splice(at,1);
  }
  if(original<10000||area(hull)/original<.90)return null;
  const topLeft=hull.reduce((i,p,j)=>p.x+p.y<hull[i].x+hull[i].y?j:i,0);
  hull=hull.slice(topLeft).concat(hull.slice(0,topLeft));
  if(hull.some((p,i)=>cross(p,hull[(i+1)%4],hull[(i+2)%4])<400))return null;
  const ww=(dist(hull[0],hull[1])+dist(hull[2],hull[3]))/2;
  const hh=(dist(hull[0],hull[3])+dist(hull[1],hull[2]))/2;
  if(ww/hh<1.38||ww/hh>1.86)return null;
  return hull.map(p=>({x:p.x/w,y:p.y/h}));
 }
 function fitSide(points,extent,axis){
  if(points.length<18)return null;
  let inliers=points.slice();
  let a=0,b=median(points.map(p=>p.pos));
  for(let k=0;k<4;k++){
   const n=inliers.length;
   if(n<18)return null;
   const mx=inliers.reduce((s,p)=>s+p.t,0)/n;
   const my=inliers.reduce((s,p)=>s+p.pos,0)/n;
   let cov=0,variance=0;
   for(const p of inliers){cov+=(p.t-mx)*(p.pos-my);variance+=(p.t-mx)**2;}
   a=variance?cov/variance:0;b=my-a*mx;
   const residual=points.map(p=>p.pos-a*p.t-b);
   const centre=median(residual);
   const mad=median(residual.map(v=>Math.abs(v-centre)));
   const tol=clamp(2.5*Math.max(.7,mad),2.4,5.5);
   inliers=points.filter((p,i)=>Math.abs(residual[i]-centre)<=tol);
  }
  if(inliers.length<Math.max(18,points.length*.68))return null;
  const residuals=inliers.map(p=>Math.abs(p.pos-a*p.t-b));
  const error=median(residuals);
  const minT=Math.min(...inliers.map(p=>p.t)),maxT=Math.max(...inliers.map(p=>p.t));
  const span=maxT-minT;
  if(error>2.1||span<extent*.49||Math.abs(a)>(axis.oriented?.39:.17))return null;
  const min=axis.start+.14*axis.length,max=axis.start+.86*axis.length;
  const groups=[0,0,0];
  for(const p of inliers){
   const k=clamp(Math.floor((p.t-min)/Math.max(1,max-min)*3),0,2);
   groups[k]++;
  }
  if(groups.some(count=>count<Math.max(3,inliers.length*.12)))return null;
  return {a,b,count:inliers.length,total:points.length,error,span,groups,
   offsetError:Math.abs(b+a*(axis.start+axis.length*.5)-axis.rough)};
 }
 // x(y) on vertical sides and y(x) on horizontal sides.
 function intersect(v,h){
  const denominator=1-v.a*h.a;
  if(Math.abs(denominator)<.70)return null;
  const x=(v.a*h.b+v.b)/denominator;
  return {x,y:h.a*x+h.b};
 }
 // Independent photometric edge localisation. Estimate the 50% colour
 // transition along each normal, then fit a line and keep a small outer margin.
 // Reject if the four observed transitions do not support the result.
 function photometricQuad(data,w,h,corners,subpixel=false){
  const rgb=(x,y)=>{const a=Math.round(x),b=Math.round(y);if(a<0||b<0||a>=w||b>=h)return null;const k=(b*w+a)*4;return [data[k],data[k+1],data[k+2]];};
  const interpolated=(x,y)=>{const a=Math.floor(x),b=Math.floor(y),fx=x-a,fy=y-b;
   if(a<0||b<0||a>=w-1||b>=h-1)return null;
   const k=(b*w+a)*4,kk=k+w*4;
   return [0,1,2].map(j=>(data[k+j]*(1-fx)+data[k+4+j]*fx)*(1-fy)+(data[kk+j]*(1-fx)+data[kk+4+j]*fx)*fy);
  };
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const sub=(a,b)=>a.map((v,i)=>v-b[i]);
  const lines=[];
  for(let i=0;i<4;i++){
   const a=corners[i],b=corners[(i+1)%4],dx=b.x-a.x,dy=b.y-a.y,L=Math.hypot(dx,dy),nx=-dy/L,ny=dx/L;
   const points=[];
   for(let j=0;j<39;j++){
    const t=.09+.82*j/38,x=a.x+dx*t,y=a.y+dy*t;
    const sample=d=>rgb(x+nx*d,y+ny*d);
    const avg=ds=>{const vs=ds.map(sample);return vs.some(v=>!v)?null:[0,1,2].map(k=>vs.reduce((s,v)=>s+v[k],0)/vs.length);};
    const out=avg([-12,-10,-8]),inside=avg([8,10,12]);if(!out||!inside)continue;
    const axis=sub(inside,out),norm=dot(axis,axis);if(norm<900)continue;
    let last=null,best=null;
    for(let d=-7;d<=7;d++){
     const v=sample(d);if(!v){last=null;continue;}
     const f=dot(sub(v,out),axis)/norm;
     if(last&&last.f<=.5&&f>=.5&&f-last.f>.055){
      const pos=last.d+(.5-last.f)/(f-last.f);
      if(!best||f-last.f>best.s)best={pos,s:f-last.f};
     }
     last={f,d};
    }
    if(best){
     let pos=best.pos;
     // Retain original sharpness evidence; only estimate the 50% position
     // with interpolation of real neighbouring pixels, not invented edges.
     if(subpixel){
      let prev=null,found=null;
      for(let d=Math.max(-7,best.pos-1.6);d<=Math.min(7,best.pos+1.6)+1e-8;d+=.25){
       const v=interpolated(x+nx*d,y+ny*d);if(!v){prev=null;continue;}
       const f=dot(sub(v,out),axis)/norm;
       if(prev&&prev.f<=.5&&f>=.5&&f-prev.f>.015){const p=prev.d+(d-prev.d)*(.5-prev.f)/(f-prev.f);if(found===null||Math.abs(p-pos)<Math.abs(found-pos))found=p;}
       prev={d,f};
      }
      if(found===null)continue;pos=found;
     }
     points.push({t:t*L,pos,jump:best.s});
    }
   }
   if(points.length<34)return null;
   const fit=fitSide(points,L,{start:0,length:L,rough:0,oriented:true});
   if(!fit||fit.error>.9||fit.count<34)return null;
   const residuals=points.map(p=>p.pos-fit.a*p.t-fit.b);
   if(residuals.some(v=>Math.abs(v)>2.0))return null;
   // Broad/ambiguous transitions do not establish the true plastic edge.
   const jumps=points.map(p=>p.jump).sort((a,b)=>a-b);
   if(jumps[Math.floor(jumps.length/2)]<.40)return null;
   // Robust fitting can ignore real outward evidence and extrapolate a line
   // through the card at either endpoint. Cover that observed uncertainty;
   // if more than a narrow margin is required, retain the original instead.
   const outward=Math.max(0,-Math.min(...residuals));
   const margin=Math.max(.75,.55+outward+Math.abs(fit.a)*L*.09);
   if(margin>1.5)return null;
   lines.push({a:{x:a.x+nx*(fit.b-margin)+.5,y:a.y+ny*(fit.b-margin)+.5},
    b:{x:b.x+nx*(fit.a*L+fit.b-margin)+.5,y:b.y+ny*(fit.a*L+fit.b-margin)+.5}});
  }
  const q=lines.map((l,i)=>{const p=lines[(i+3)%4],u={x:p.b.x-p.a.x,y:p.b.y-p.a.y},v={x:l.b.x-l.a.x,y:l.b.y-l.a.y};const den=u.x*v.y-u.y*v.x;if(Math.abs(den)<1e-5)return null;const t=((l.a.x-p.a.x)*v.y-(l.a.y-p.a.y)*v.x)/den;return {x:p.a.x+t*u.x,y:p.a.y+t*u.y};});
  if(q.some((p,i)=>!p||p.x<3||p.x>w-3||p.y<3||p.y>h-3||dist(p,corners[i])>7))return null;
  return q.map(p=>({x:p.x/w,y:p.y/h}));
 }
 function inspectRGBA(rgba,w,h,rough,{allowAuto=true,source=null,orientedRetry=false}={}){
  if(!rgba||rgba.length<w*h*4||w<220||h<220||!Array.isArray(rough)||
    rough.length!==4||rough.some(p=>!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)))return null;
  const rx=rough.map(p=>p.x*w),ry=rough.map(p=>p.y*h);
  const x0=Math.min(...rx),x1=Math.max(...rx),y0=Math.min(...ry),y1=Math.max(...ry);
  const bw=x1-x0,bh=y1-y0;
  if(bw<140||bh<90||x0<1||y0<1||x1>w-1||y1>h-1)return null;
  const mask=new Uint8Array(w*h);
  for(let k=0,p=0;p<mask.length;p++,k+=4)
   mask[p]=neutral(rgba[k],rgba[k+1],rgba[k+2])?1:0;
  function colorAverage(vertical,x,y,side,near){
   let score=0,n=0;
   const s=near?1:3,e=near?2:9;
   for(let depth=s;depth<=e;depth+=near?1:2){
    for(let t=-1;t<=1;t++){
     const xx=vertical?x+side*depth:x+t;
     const yy=vertical?y+t:y+side*depth;
     if(xx<0||yy<0||xx>=w||yy>=h)continue;
     score+=mask[yy*w+xx];n++;
    }
   }
   return n?score/n:0;
  }
  const sided=[
   {name:'top',vertical:false,rough:y0,start:x0,length:bw,search:clamp(bh*.065,9,43),out:-1,in:1},
   {name:'right',vertical:true,rough:x1,start:y0,length:bh,search:clamp(bw*.060,9,43),out:1,in:-1},
   {name:'bottom',vertical:false,rough:y1,start:x0,length:bw,search:clamp(bh*.065,9,43),out:1,in:-1},
   {name:'left',vertical:true,rough:x0,start:y0,length:bh,search:clamp(bw*.060,9,43),out:-1,in:1}
  ];
  // Retry uses sloping seed lines instead of the bounding rectangle.
  // All material, corner and independent-audit gates remain.
  const seeded=orientedRetry?[
   [0,1],[1,2],[3,2],[0,3]
  ].map(([i,j])=>({x1:rx[i],y1:ry[i],x2:rx[j],y2:ry[j]})):null;
  if(seeded){
   for(const [i,side] of sided.entries()){
    const e=seeded[i],t0=side.vertical?e.y1:e.x1,t1=side.vertical?e.y2:e.x2;
    if(t1-t0<60)return null;
    side.start=t0;side.length=t1-t0;
   }
  }
  const fitted={};
  for(const [sideIndex,side] of sided.entries()){
   const samples=[];
   const begin=side.start+side.length*.14,end=side.start+side.length*.86;
   const stride=clamp(Math.round(side.length/105),2,7);
   for(let t=Math.round(begin);t<=end;t+=stride){
    let best=null;
    let expected=side.rough;
    if(seeded){
     const e=seeded[sideIndex];
     const t0=side.vertical?e.y1:e.x1,t1=side.vertical?e.y2:e.x2;
     const p0=side.vertical?e.x1:e.y1,p1=side.vertical?e.x2:e.y2;
     if(Math.abs(t1-t0)>20)expected=p0+(p1-p0)*(t-t0)/(t1-t0);
    }
    const start=Math.max(12,Math.floor(expected-side.search));
    const stop=Math.min((side.vertical?w:h)-13,Math.ceil(expected+side.search));
    for(let p=start;p<=stop;p++){
     const x=side.vertical?p:t,y=side.vertical?t:p;
     const outside=colorAverage(side.vertical,x,y,side.out,false);
     const inside=colorAverage(side.vertical,x,y,side.in,false);
     if(outside>.28||inside<.72)continue;
     const outerNear=colorAverage(side.vertical,x,y,side.out,true);
     const innerNear=colorAverage(side.vertical,x,y,side.in,true);
     const nearGradient=innerNear-outerNear;
     if(nearGradient<.30)continue;
     const score=nearGradient*.72+(inside-outside)*.28-
      Math.abs(p-expected)*.004;
     if(!best||score>best.score)
      best={pos:p,t,score,contrast:inside-outside,nearGradient};
    }
    if(best)samples.push(best);
   }
   const fit=fitSide(samples,side.length,{start:side.start,length:side.length,rough:side.rough,oriented:orientedRetry});
   if(!fit||samples.length<Math.max(18,(end-begin)/stride*.58))return null;
   fitted[side.name]=fit;
  }
  const intersections=[
   intersect(fitted.left,fitted.top),
   intersect(fitted.right,fitted.top),
   intersect(fitted.right,fitted.bottom),
   intersect(fitted.left,fitted.bottom)
  ];
  if(intersections.some(p=>!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||
    p.x<6||p.y<6||p.x>w-7||p.y>h-7))return null;
  // Subpixel outward safety bias keeps the rounded plastic rim while
  // avoiding a visible 1px strip of desk around a small document.
  const outwardBias=1.0;
  const corners=intersections.map((p,i)=>({
   x:p.x+(i===0||i===3?-outwardBias:outwardBias),
   y:p.y+(i<2?-outwardBias:outwardBias)
  }));
  const distances=corners.map((p,i)=>Math.hypot(p.x-rx[i],p.y-ry[i]));
  if(Math.max(...distances)>Math.min(bw,bh)*.105)return null;
  const width=(dist(corners[0],corners[1])+dist(corners[2],corners[3]))/2;
  const height=(dist(corners[0],corners[3])+dist(corners[1],corners[2]))/2;
  const ratio=width/Math.max(1,height);
  if(ratio<1.40||ratio>1.84)return null;
  const cross=corners.map((p,i)=>{
   const a=corners[(i+1)%4],b=corners[(i+2)%4];
   return (a.x-p.x)*(b.y-a.y)-(a.y-p.y)*(b.x-a.x);
  });
  if(cross.some(n=>n<600))return null;
  const pixelArea=q=>Math.abs(q.reduce((s,p,i)=>s+p.x*q[(i+1)%4].y-p.y*q[(i+1)%4].x,0))/2;
  const originalArea=orientedRetry?pixelArea(rx.map((x,i)=>({x,y:ry[i]}))):bw*bh;
  const newArea=orientedRetry?pixelArea(corners):width*height;
  if(newArea/originalArea<.78||newArea/originalArea>1.12)return null;
  let quad=corners.map(p=>({x:p.x/w,y:p.y/h}));
  // Check the short arms of EVERY physical corner. Side fitting samples
  // 14–86% of each side; without this guard an occluded/missing corner
  // can be extrapolated into a plausible rectangle and auto-approved.
  // Plastic ID cards have small rounded corners, so evaluate points at
  // 6.5/11.5/18% along each arm instead of the extreme corner pixel.
  const endpointVotes=[];
  function aroundNeutral(x,y){
   let count=0,total=0;
   for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
    const ix=Math.round(x)+dx,iy=Math.round(y)+dy;
    if(ix<0||iy<0||ix>=w||iy>=h)continue;
    count+=mask[iy*w+ix];total++;
   }
   return total?count/total:0;
  }
  for(let i=0;i<4;i++){
   const a=corners[i],b=corners[(i+1)%4];
   const vx=b.x-a.x,vy=b.y-a.y,L=Math.hypot(vx,vy);
   const nx=-vy/L,ny=vx/L;
   for(const end of [0,1]){
    let good=0;
    for(const p of [.065,.115,.18]){
     const t=end===0?p:1-p,x=a.x+vx*t,y=a.y+vy*t;
     const inside=aroundNeutral(x+nx*10,y+ny*10);
     const outside=aroundNeutral(x-nx*8,y-ny*8);
     if(inside>=.70&&outside<=.30)good++;
    }
    endpointVotes.push(good);
   }
  }
  const cornersSupported=endpointVotes.every(v=>v>=2);
  // Independent near-corner MATERIAL check. Side-line extrapolation can
  // reconstruct all 4 geometric corners even when the plastic itself is
  // missing in the corner. Test 3 diagonal positions inside each actual
  // corner; allow naturally rounded plastic but not a circular bite.
  // This is only an AUTO-approval gate, never a restriction on manual edit.
  const cornerMaterial=[];
  for(let i=0;i<4;i++){
   const current=corners[i],before=corners[(i+3)%4],after=corners[(i+1)%4];
   const lenA=Math.max(1,dist(current,before)),
         lenB=Math.max(1,dist(current,after));
   const unitA={x:(before.x-current.x)/lenA,y:(before.y-current.y)/lenA};
   const unitB={x:(after.x-current.x)/lenB,y:(after.y-current.y)/lenB};
   const diagonal=[];
   for(const d of [6,10,14]){
    const cx=current.x+(unitA.x+unitB.x)*d,
          cy=current.y+(unitA.y+unitB.y)*d;
    diagonal.push(aroundNeutral(cx,cy)>=.72);
   }
   cornerMaterial.push({supported:diagonal.filter(Boolean).length,
    first:diagonal[0],second:diagonal[1],third:diagonal[2]});
  }
  const visibleMaterialAtCorners=cornerMaterial.every(v=>v.supported>=2);
  // A four-line fit can hide large MISSING stretches: with 68% inliers
  // and an independent audit looking mostly at average edge contrast,
  // 45/50 simulated side occlusions had been AUTO-approved. Require
  // continuous physical edge evidence in 13 distributed checkpoints on
  // EVERY side, including its middle. A failed point permits a preview,
  // but it must never auto-approve the final PDF.
  const sideCoverage={};
  for(const side of sided){
   const model=fitted[side.name],votes=[];
   for(let j=0;j<13;j++){
    const t=side.start+side.length*(.07+.86*j/12);
    const p=model.a*t+model.b;
    // Uint8Array pixel masks must be accessed at INTEGER coordinates.
    // Subpixel indices would otherwise always read undefined.
    const x=Math.round(side.vertical?p:t),y=Math.round(side.vertical?t:p);
    const inside=colorAverage(side.vertical,x,y,side.in,false);
    const outside=colorAverage(side.vertical,x,y,side.out,false);
    // A fitted edge can be 3-4px away from the actual plastic while its
    // far-away colour samples still look correct. Check the IMMEDIATE
    // 1-2px neighbourhood of the proposed physical border, too.
    const nearInside=colorAverage(side.vertical,x,y,side.in,true);
    const nearOutside=colorAverage(side.vertical,x,y,side.out,true);
    votes.push(inside>=.69&&outside<=.30&&inside-outside>=.49&&
      nearInside>=.58&&nearOutside<=.42&&nearInside-nearOutside>=.28);
   }
   let misses=0,longestMiss=0;
   for(const good of votes){
    misses=good?0:misses+1;
    longestMiss=Math.max(longestMiss,misses);
   }
   const accepted=votes.filter(Boolean).length;
   sideCoverage[side.name]={supported:accepted,samples:votes.length,
    maxMissingRun:longestMiss,continuous:accepted>=11&&longestMiss<=1};
  }
  const continuousSides=Object.values(sideCoverage).every(s=>s.continuous);
  // Independently estimate physical card orientation using the pale
  // material mask's second moments. The short side-fit can occasionally
  // return a plausible but too-large AXIS-ALIGNED rectangle around a
  // tilted card. This must remain a manual proposal, not an auto export.
  let mN=0,mX=0,mY=0,mXX=0,mYY=0,mXY=0;
  for(let y=Math.max(0,Math.floor(y0));y<=Math.min(h-1,Math.ceil(y1));y+=3){
   for(let x=Math.max(0,Math.floor(x0));x<=Math.min(w-1,Math.ceil(x1));x+=3){
    if(!mask[y*w+x])continue;
    mN++;mX+=x;mY+=y;mXX+=x*x;mYY+=y*y;mXY+=x*y;
   }
  }
  let orientationAgreement=false,maskAngle=NaN,fitAngle=NaN,angleDelta=NaN;
  if(mN>=300){
   const vx=mXX/mN-(mX/mN)**2,
         vy=mYY/mN-(mY/mN)**2,
         cov=mXY/mN-mX*mY/(mN*mN);
   const spread=Math.hypot(vx-vy,2*cov);
   maskAngle=.5*Math.atan2(2*cov,vx-vy);
   const thetaTop=Math.atan2(corners[1].y-corners[0].y,
     corners[1].x-corners[0].x);
   const thetaBottom=Math.atan2(corners[2].y-corners[3].y,
     corners[2].x-corners[3].x);
   fitAngle=(thetaTop+thetaBottom)/2;
   angleDelta=Math.abs(Math.atan2(Math.sin(maskAngle-fitAngle),
     Math.cos(maskAngle-fitAngle)));
   orientationAgreement=spread/Math.max(1,vx+vy)>=.24&&angleDelta<=.022;
  }
  const minSupport=Math.min(...Object.values(fitted).map(s=>s.count/s.total));
  const maxError=Math.max(...Object.values(fitted).map(s=>s.error));
  const strong=minSupport>=.78&&maxError<=1.5&&cornersSupported&&continuousSides&&visibleMaterialAtCorners&&orientationAgreement;
  let independentlyVerified=false,auditSupport=null;
  // Strong photographic colour contrast locates edges but MUST NOT
  // auto-approve a PDF by itself. Use an independent gradient-based
  // four-edge audit on the untouched original pixels.
  if(strong&&allowAuto&&source&&window.DocFixQuadAudit?.inspectCanvas){
   try{
    const audit=window.DocFixQuadAudit.inspectCanvas(source,quad,{format:'card'});
    if(audit?.verified===true&&audit?.support?.sidesOk===4&&
       Array.isArray(audit.quad)&&audit.quad.length===4){
     const difference=Math.max(...audit.quad.map((p,i)=>Math.hypot(
      (p.x-quad[i].x)*w,(p.y-quad[i].y)*h)));
     independentlyVerified=difference<=Math.min(bw,bh)*.012;
     auditSupport=audit.support;
    }
   }catch(error){console.warn('DocFix: confronto fisico indipendente non conclusivo',error);}
  }
  if(independentlyVerified){
   const photo=photometricQuad(rgba,w,h,corners);
   if(photo)quad=photo;
   else{
    // The full 100k trial found two unsafe subpixel-only approvals.
    // Preserve this extra proposal for manual review, never authorize PDF.
    const preview=photometricQuad(rgba,w,h,corners,true);
    if(preview)quad=preview;
    independentlyVerified=false;
   }
  }
  return {quad,matchedSides:4,physicallyVerified:independentlyVerified,
   verified:independentlyVerified,needsReview:!independentlyVerified,
   confidence:independentlyVerified?.94:.77,
   method:independentlyVerified?'4 bordi legno + gradiente indipendente':
    '4 bordi plastica sul legno, attesa verifica indipendente',
   diagnostic:{sides:Object.fromEntries(Object.entries(fitted).map(([key,value])=>[key,{
    support:+(value.count/value.total).toFixed(3),error:+value.error.toFixed(2)}])),
    maxShiftPx:+Math.max(...distances).toFixed(2),ratio:+ratio.toFixed(3),
    minSupport:+minSupport.toFixed(3),maxError:+maxError.toFixed(2),
    cornerArms:endpointVotes,cornersSupported,cornerMaterial,visibleMaterialAtCorners,
    sideCoverage,continuousSides,
    orientationAgreement,maskAngle:Number.isFinite(maskAngle)?+maskAngle.toFixed(4):null,
    fitAngle:Number.isFinite(fitAngle)?+fitAngle.toFixed(4):null,
    angleDelta:Number.isFinite(angleDelta)?+angleDelta.toFixed(4):null,
    independentAudit:independentlyVerified,auditSupport}};
 }
 function refine(source,rough){
  if(!source||!Array.isArray(rough)||rough.length!==4||
    source.width<280||source.height<280)return null;
  const scale=Math.min(1,MAX_SIDE/Math.max(source.width,source.height));
  const w=Math.max(1,Math.round(source.width*scale)),
        h=Math.max(1,Math.round(source.height*scale));
  const c=document.createElement('canvas');c.width=w;c.height=h;
  try{
   const g=c.getContext('2d',{alpha:false,willReadFrequently:true});
   if(!g)return null;
   g.drawImage(source,0,0,source.width,source.height,0,0,w,h);
   const rgba=g.getImageData(0,0,w,h).data;
   const first=inspectRGBA(rgba,w,h,rough,{source});
   if(first?.physicallyVerified===true)return first;
   // Gradient detector proposes a perspective-aware seed. Never approve
   // on its evidence alone: rerun all guards on original pixels.
   let seed=null;
   try{
    const proposal=window.DocFixQuadAudit?.inspectRGBA?.(rgba,w,h,
      first?.quad||rough,{format:'card'});
    if(proposal?.verified===true&&proposal?.support?.sidesOk===4)
     seed=proposal.quad;
   }catch(error){console.warn('DocFix: second edge proposal unavailable',error);}
   const contour=contourSeed(rgba,w,h,rough);
   let preview=first;
   for(const candidate of [seed,contour]){
    if(!Array.isArray(candidate)||candidate.length!==4)continue;
    const retry=inspectRGBA(rgba,w,h,candidate,{source,orientedRetry:true});
    if(retry?.physicallyVerified===true){
     retry.method+=' · secondo passaggio orientato';
     retry.diagnostic.retry=true;
     return retry;
    }
    preview=preview||retry;
   }
   return preview;
  }catch(error){console.warn('DocFix: rifinitura quattro bordi sul legno non disponibile',error);return null;}
  finally{c.width=1;c.height=1;}
 }
 window.DocFixWoodPhysicalEdges=Object.freeze({refine,inspectRGBA,version:'1.9.67-two-pass-candidate'});
})();
