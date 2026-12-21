/* DocFix 1.9.67 — local OpenCV candidate detector.
 * OpenCV WASM is bundled at build time. Never uses CDN or remote APIs.
 * Candidates are review-only. Keep original pixels and existing export gates.
 */
(()=>{'use strict';
 const BASE='./vendor/opencv/opencv.js',MAX_SIDE=1000;
 let loader=null;
 const area=q=>Math.abs(q.reduce((s,p,i)=>s+p.x*q[(i+1)%q.length].y-p.y*q[(i+1)%q.length].x,0))/2;
 const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
 const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
 function ordered(points){
  if(points.length!==4||points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)))return null;
  const c=points.reduce((s,p)=>({x:s.x+p.x/4,y:s.y+p.y/4}),{x:0,y:0});
  let q=points.slice().sort((a,b)=>Math.atan2(a.y-c.y,a.x-c.x)-Math.atan2(b.y-c.y,b.x-c.x));
  const n=q.reduce((best,p,i)=>p.x+p.y<q[best].x+q[best].y?i:best,0);
  q=q.slice(n).concat(q.slice(0,n));
  return q.every((p,i)=>cross(p,q[(i+1)%4],q[(i+2)%4])>1e-8)?q:null;
 }
 function overlap(a,b){
  // Convex polygon intersection; bounding boxes alone confuse touching cards.
  let p=a.slice();
  for(let i=0;i<4;i++){
   const x=b[i],y=b[(i+1)%4],out=[];
   const side=z=>(y.x-x.x)*(z.y-x.y)-(y.y-x.y)*(z.x-x.x);
   for(let j=0;j<p.length;j++){
    const u=p[j],v=p[(j+1)%p.length],su=side(u),sv=side(v);
    if(su>=-1e-9)out.push(u);
    if((su>=0)!==(sv>=0)&&Math.abs(su-sv)>1e-12){
     const t=su/(su-sv);out.push({x:u.x+(v.x-u.x)*t,y:u.y+(v.y-u.y)*t});
    }
   }
   p=out;if(!p.length)return {iou:0,contain:0};
  }
  const i=area(p),aa=area(a),bb=area(b);
  return {iou:i/Math.max(1e-9,aa+bb-i),contain:i/Math.max(1e-9,Math.min(aa,bb))};
 }
 function consensus(candidates){
  const groups=[];
  if(!Array.isArray(candidates)||candidates.length>320)return [];
  for(const item of candidates.slice().sort((a,b)=>b.score-a.score)){
   const same=groups.find(g=>overlap(g.best.quad,item.quad).iou>=.88&&
    Math.max(...item.quad.map((p,i)=>dist(p,g.best.quad[i])))<.045);
   if(same){same.families.add(item.family);continue;}
   groups.push({best:item,families:new Set([item.family])});
  }
  const accepted=groups.filter(g=>g.families.size>=2).map(g=>({...g.best,methods:[...g.families]}));
  // An inner portrait, barcode or printed rectangle is not a second card.
  // Remove only candidates actually contained by a larger consensus outline.
  const outer=accepted.filter(a=>!accepted.some(b=>a!==b&&area(b.quad)>area(a.quad)*1.25&&overlap(a.quad,b.quad).contain>.97));
  if(!outer.length||outer.length>10)return [];
  for(let i=0;i<outer.length;i++)for(let j=i+1;j<outer.length;j++)
   if(overlap(outer[i].quad,outer[j].quad).contain>.025)return [];
  // A strong unmatched conflicting contour means uncertain count: preserve source.
  if(groups.some(g=>g.families.size<2&&area(g.best.quad)>(outer.length>8?.035:.06)&&
   !outer.some(o=>overlap(o.quad,g.best.quad).contain>.90)))return [];
  return outer.sort((a,b)=>{
   const center=q=>q.reduce((s,p)=>({x:s.x+p.x/4,y:s.y+p.y/4}),{x:0,y:0});
   const x=center(a.quad),y=center(b.quad);
   return Math.abs(x.y-y.y)>.12?x.y-y.y:x.x-y.x;
  });
 }
 function ready(){
  if(window.cv?.Mat&&window.cv?.findContours)return Promise.resolve({cv:window.cv});
  if(loader)return loader;
  loader=new Promise((resolve,reject)=>{
   let finished=false,timer=null,poll=null;
   const done=(err,api)=>{
    if(finished)return;finished=true;clearTimeout(timer);clearInterval(poll);
    if(err){loader=null;reject(err);}else resolve({cv:api});
   };
   const check=()=>{if(window.cv?.Mat&&window.cv?.findContours)done(null,window.cv);};
   const existing=document.getElementById('docfix-opencv-runtime');
   const s=existing||document.createElement('script');
   s.id='docfix-opencv-runtime';s.src=BASE;s.async=true;
   s.onload=()=>{
    check();
    if(typeof window.cv?.then==='function')window.cv.then(api=>{
     if(api?.Mat&&api?.findContours){window.cv=api;done(null,api);}
    },e=>done(e));
   };
   s.onerror=()=>{s.remove();done(Error('OpenCV locale non disponibile'));};
   timer=setTimeout(()=>done(Error('OpenCV locale: avvio non conclusivo')),12000);
   poll=setInterval(check,60);
   if(!existing)document.head.appendChild(s);else check();
  });
  return loader;
 }
 function inspect(cv,source){
  if(!source||source.width<220||source.height<220)return [];
  const scale=Math.min(1,MAX_SIDE/Math.max(source.width,source.height)),w=Math.round(source.width*scale),h=Math.round(source.height*scale);
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const g=c.getContext('2d',{alpha:false,willReadFrequently:true});g.drawImage(source,0,0,w,h);
  const owned=[],keep=m=>{owned.push(m);return m;};
  try{
   const rgba=keep(cv.matFromImageData(g.getImageData(0,0,w,h))),gray=keep(new cv.Mat()),blur=keep(new cv.Mat()),mask=keep(new cv.Mat());
   const lab=keep(new cv.Mat()),rgb=keep(new cv.Mat()),channels=keep(new cv.MatVector());
   const kernel=keep(cv.getStructuringElement(cv.MORPH_RECT,new cv.Size(3,3)));
   cv.cvtColor(rgba,gray,cv.COLOR_RGBA2GRAY);
   cv.GaussianBlur(gray,blur,new cv.Size(5,5),0);
   const candidates=[];let nearFrameCard=false;
   function collect(input,family){
    const contours=new cv.MatVector(),hierarchy=new cv.Mat();
    try{
     cv.findContours(input,contours,hierarchy,cv.RETR_LIST,cv.CHAIN_APPROX_SIMPLE);
     for(let i=0;i<contours.size();i++){
      const contour=contours.get(i),approx=new cv.Mat();
      try{
       if(candidates.length>=320)break;
       const a=Math.abs(cv.contourArea(contour));if(a<w*h*.035||a>w*h*.89)continue;
       const length=cv.arcLength(contour,true);
       for(const epsilon of [.012,.022,.035]){
        cv.approxPolyDP(contour,approx,length*epsilon,true);
        if(approx.rows!==4||!cv.isContourConvex(approx))continue;
        const pts=[];for(let j=0;j<4;j++)pts.push({x:approx.data32S[2*j]/w,y:approx.data32S[2*j+1]/h});
        const q=ordered(pts);
        if(!q)continue;
        const lens=q.map((p,j)=>Math.hypot((p.x-q[(j+1)%4].x)*w,(p.y-q[(j+1)%4].y)*h));
        const shape=Math.max((lens[0]+lens[2])/(lens[1]+lens[3]),(lens[1]+lens[3])/(lens[0]+lens[2]));
        if(shape<1.34||shape>1.98||Math.min(...lens)<65||area(q)*w*h/a<.85||area(q)*w*h/a>1.18)continue;
        // A plausible second card near the frame must not silently disappear.
        // Do not change the existing 1.2% exterior sampling guard.
        if(q.some(p=>p.x<.012||p.x>.988||p.y<.012||p.y>.988)){
         if(a/(w*h)>=.095&&q.filter(p=>p.x<.012||p.x>.988||p.y<.012||p.y>.988).length<=2)
          nearFrameCard=true;
         continue;
        }
        // Audit a bounded region around the candidate. A single physical card
        // in a group can be smaller than the global audit's 9.5% area limit.
        // The audit still uses its unchanged geometry and contrast thresholds,
        // now in the local ROI rather than the entire group photograph.
        let audit;
        const x0=Math.max(0,Math.floor(Math.min(...q.map(p=>p.x*w)))-24);
        const y0=Math.max(0,Math.floor(Math.min(...q.map(p=>p.y*h)))-24);
        const x1=Math.min(w,Math.ceil(Math.max(...q.map(p=>p.x*w)))+24);
        const y1=Math.min(h,Math.ceil(Math.max(...q.map(p=>p.y*h)))+24);
        const rw=x1-x0,rh=y1-y0;
        if(rw<90||rh<90)continue;
        if(area(q)<.095){
         const region=g.getImageData(x0,y0,rw,rh);
         const local=q.map(p=>({x:(p.x*w-x0)/rw,y:(p.y*h-y0)/rh}));
         audit=window.DocFixQuadAudit?.inspectRGBA?.(region.data,rw,rh,local,{format:'card'});
         if(audit?.quad)audit={...audit,quad:audit.quad.map(p=>({x:(p.x*rw+x0)/w,y:(p.y*rh+y0)/h}))};
        }else audit=window.DocFixQuadAudit?.inspectRGBA?.(rgba.data,w,h,q,{format:'card'});
        if(!audit?.verified||audit.support?.sidesOk!==4)continue;
        // The contour remains the candidate; audit is independent evidence
        // and must agree closely. It never grants PDF approval here.
        if(Math.max(...audit.quad.map((p,j)=>dist(p,q[j])))>.035)continue;
        candidates.push({quad:q,family,score:audit.score||0,confidence:.72});
        break;
       }
      }finally{approx.delete();contour.delete();}
     }
    }finally{contours.delete();hierarchy.delete();}
   }
   cv.Canny(blur,mask,40,120);cv.morphologyEx(mask,mask,cv.MORPH_CLOSE,kernel);collect(mask,'gradient');
   cv.threshold(blur,mask,0,255,cv.THRESH_BINARY|cv.THRESH_OTSU);collect(mask,'luminance');
   cv.bitwise_not(mask,mask);collect(mask,'luminance');
   cv.cvtColor(rgba,rgb,cv.COLOR_RGBA2RGB);cv.cvtColor(rgb,lab,cv.COLOR_RGB2Lab);cv.split(lab,channels);
   for(let i=1;i<=2;i++){
    const ch=channels.get(i);
    try{cv.GaussianBlur(ch,blur,new cv.Size(5,5),0);cv.Canny(blur,mask,12,35);
     cv.morphologyEx(mask,mask,cv.MORPH_CLOSE,kernel);collect(mask,'chromatic');}finally{ch.delete();}
   }
   // Retry with illumination-adaptive threshold only if the independent
   // global methods could not establish a coherent group. Retain the same
   // independent physical audit; never count repeated thresholds as families.
   if(!nearFrameCard&&!consensus(candidates).length){
    cv.GaussianBlur(gray,blur,new cv.Size(5,5),0);
    cv.adaptiveThreshold(blur,mask,255,cv.ADAPTIVE_THRESH_GAUSSIAN_C,cv.THRESH_BINARY,31,5);
    cv.morphologyEx(mask,mask,cv.MORPH_CLOSE,kernel);
    collect(mask,'luminance');
    cv.bitwise_not(mask,mask);collect(mask,'luminance');
   }
   if(nearFrameCard)return [];
   return consensus(candidates).map(x=>({...x,physicallyVerified:false,needsReview:true,method:'OpenCV locale / consenso '+x.methods.join('+')}));
  }finally{for(const m of owned.reverse()){try{m.delete();}catch{}}c.width=c.height=1;}
 }
 async function detect(source){try{const {cv}=await ready();return inspect(cv,source);}catch(e){console.warn('DocFix OpenCV: '+String(e?.message||e));return [];}}
 // Independent texture and local ink masks. Their agreement locates regions,
 // never proves the physical card borders or authorizes a PDF crop.
 // Estimate a smoothly varying backdrop independently from opposite strips.
 // A pale card may be indistinguishable from the global background colour.
 function backdropSignals(lab,w,h){
  const signals=[];
  for(const axis of [0,1]){
   const n=axis===0?h:w,cross=axis===0?w:h,margin=Math.max(4,Math.round(cross*.06));
   const left=new Float32Array(n*3),right=new Float32Array(n*3),stripA=new Array(margin),stripB=new Array(margin);
   const pixel=(i,j,k)=>lab[((axis===0?i:j)*w+(axis===0?j:i))*3+k];
   for(let i=0;i<n;i++)for(let k=0;k<3;k++){
    const a=stripA,b=stripB;for(let j=0;j<margin;j++){a[j]=pixel(i,j,k);b[j]=pixel(i,cross-1-j,k);}
    a.sort((x,y)=>x-y);b.sort((x,y)=>x-y);left[i*3+k]=(a[(margin-1)>>1]+a[margin>>1])/2;right[i*3+k]=(b[(margin-1)>>1]+b[margin>>1])/2;
   }
   const weights=Array.from({length:25},(_,i)=>Math.exp(-((i-12)**2)/(2*4.1**2))),sum=weights.reduce((a,b)=>a+b,0);
   function smooth(input){const out=new Float32Array(input.length);for(let i=0;i<n;i++)for(let k=0;k<3;k++){let v=0;for(let j=0;j<25;j++)v+=weights[j]*input[Math.max(0,Math.min(n-1,i+j-12))*3+k];out[i*3+k]=v/sum;}return out;}
   const a=smooth(left),b=smooth(right),signal=new Float32Array(w*h);
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=axis===0?y:x,t=(axis===0?x:y)/Math.max(1,cross-1),k=(y*w+x)*3;
    const j=i*3;
    signal[y*w+x]=Math.hypot(
     lab[k]-a[j]-(b[j]-a[j])*t,
     lab[k+1]-a[j+1]-(b[j+1]-a[j+1])*t,
     lab[k+2]-a[j+2]-(b[j+2]-a[j+2])*t);
   }
   signals.push(signal);
  }
  return signals;
 }
 function paleForegroundSignals(gray,w,h){
  const n=w*h;
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<120||h<120||n>640*640||gray?.length!==n)return null;
  const strips=[[],[],[],[]],mx=Math.max(2,Math.round(w*.04)),my=Math.max(2,Math.round(h*.04));
  for(let y=0;y<h;y+=2)for(let x=0;x<w;x+=2){
   const v=gray[y*w+x];if(x<mx)strips[0].push(v);if(x>=w-mx)strips[1].push(v);
   if(y<my)strips[2].push(v);if(y>=h-my)strips[3].push(v);
  }
  const med=a=>{a.sort((x,y)=>x-y);return a[a.length>>1]};
  const limits=strips.map(med),floor=Math.max(...limits);
  // A near-white or ambiguous frame is not suitable for this rescue.
  if(!Number.isFinite(floor)||floor>180)return null;
  const raw=new Uint8Array(n),relative=new Uint8Array(n);
  let occupied=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const k=y*w+x,v=gray[k],bx=limits[0]+(limits[1]-limits[0])*x/(w-1),by=limits[2]+(limits[3]-limits[2])*y/(h-1);
   raw[k]=v;
   relative[k]=Math.max(0,Math.round(v-Math.max(bx,by)));
   if(v>floor+35)occupied++;
  }
  if(occupied<n*.075||occupied>n*.60)return null;
  return {raw,relative,threshold:Math.max(135,floor+35)};
 }
 function rotatedRegionEligible(b,o,m,w,h){
  const rw=o?.size?.width,rh=o?.size?.height;
  if(![b?.width,b?.height,rw,rh,m,w,h].every(Number.isFinite)||Math.min(rw,rh,b.width,b.height)<35||w<=0||h<=0)return false;
  const shape=Math.max(rw,rh)/Math.min(rw,rh),a=rw*rh/(w*h),fill=m/(rw*rh),envelope=rw*rh/(b.width*b.height);
  return shape>=1.30&&shape<=2.05&&a>=.019&&a<=.30&&fill>=.48&&fill<=1.05&&envelope>=.44&&envelope<=1.02;
 }
 // A two-card photo may have very weak outer edges but coherent local
 // dark strokes. Only accept independent ink and illumination-residual
 // regions; these are protected location hypotheses, never crop proof.
 function photoPairRegions(groups){
  if(!Array.isArray(groups))return [];
  const eligible=groups.filter(g=>['ink','photo-residual'].includes(g?.family)&&Array.isArray(g.boxes)&&g.boxes.length===2);
  if(!eligible.some(g=>g.family==='ink')||!eligible.some(g=>g.family==='photo-residual'))return [];
  const out=agreeTextureGroups(eligible,.012);
  if(out.length!==2||out.some(r=>r.quad.some(p=>p.x<=.006||p.y<=.006||p.x>=.994||p.y>=.994)))return [];
  return out.map(r=>({...r,method:'regioni foto: contrasto locale + inchiostro',needsReview:true,physicallyVerified:false}));
 }
 function textureGroups(cv,source){
  const scale=Math.min(1,640/Math.max(source.width,source.height)),w=Math.round(source.width*scale),h=Math.round(source.height*scale);
  if(Math.min(w,h)<120)return [];
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const g=c.getContext('2d',{alpha:false,willReadFrequently:true});g.drawImage(source,0,0,w,h);
  const owned=[],keep=m=>{owned.push(m);return m;};
  const rect=(x,y,bw,bh)=>[{x:x/w,y:y/h},{x:(x+bw)/w,y:y/h},{x:(x+bw)/w,y:(y+bh)/h},{x:x/w,y:(y+bh)/h}];
  try{
   const rgba=keep(cv.matFromImageData(g.getImageData(0,0,w,h))),gray=keep(new cv.Mat()),blur=keep(new cv.Mat());
   cv.cvtColor(rgba,gray,cv.COLOR_RGBA2GRAY);cv.GaussianBlur(gray,blur,new cv.Size(3,3),0);
   const dx=keep(new cv.Mat()),dy=keep(new cv.Mat()),bh=keep(new cv.Mat());
   cv.Sobel(blur,dx,cv.CV_32F,1,0);cv.Sobel(blur,dy,cv.CV_32F,0,1);
   const blackKernel=keep(cv.getStructuringElement(cv.MORPH_RECT,new cv.Size(15,15)));
   cv.morphologyEx(gray,bh,cv.MORPH_BLACKHAT,blackKernel);
   const gradient=new Float32Array(w*h),gx=dx.data32F,gy=dy.data32F;for(let i=0;i<gradient.length;i++)gradient[i]=Math.abs(gx[i])+Math.abs(gy[i]);
   const ink=new Uint8Array(bh.data),mask=keep(new cv.Mat(h,w,cv.CV_8UC1)),dilate=keep(cv.getStructuringElement(cv.MORPH_RECT,new cv.Size(3,3)));
   const groups=[];
   function collectGroups(inputs,fractions,open,rotated=false){
   for(const [family,signal,threshold] of inputs){
    for(const fraction of fractions){
     const data=mask.data;for(let i=0;i<signal.length;i++)data[i]=signal[i]>threshold?255:0;
     const n=Math.max(3,Math.round(Math.min(w,h)*fraction)),kernel=cv.getStructuringElement(cv.MORPH_RECT,new cv.Size(n,n));
     const contours=new cv.MatVector(),hierarchy=new cv.Mat();
     try{
      cv.morphologyEx(mask,mask,cv.MORPH_CLOSE,kernel);if(open)cv.morphologyEx(mask,mask,cv.MORPH_OPEN,dilate);else cv.dilate(mask,mask,dilate);
      cv.findContours(mask,contours,hierarchy,cv.RETR_EXTERNAL,cv.CHAIN_APPROX_SIMPLE);
      const boxes=[];
      for(let j=0;j<contours.size();j++){
       const contour=contours.get(j);
       try{
        const b=cv.boundingRect(contour),a=b.width*b.height/(w*h),r=Math.max(b.width,b.height)/Math.min(b.width,b.height);
        const mass=cv.contourArea(contour);
        if(rotated){
         if(typeof cv.minAreaRect==='function'&&rotatedRegionEligible(b,cv.minAreaRect(contour),mass,w,h))boxes.push(rect(b.x,b.y,b.width,b.height));
        }else if(a>.025&&a<.65&&r>1.25&&r<2.1&&Math.min(b.width,b.height)>35&&mass/(b.width*b.height)>.4)boxes.push(rect(b.x,b.y,b.width,b.height));
       }finally{contour.delete();}
      }
      if(boxes.length>=2&&boxes.length<=10){const areas=boxes.map(area);if(Math.max(...areas)/Math.min(...areas)<2.6)groups.push({family,boxes});}
     }finally{kernel.delete();contours.delete();hierarchy.delete();}
    }
   }
   }
   collectGroups([['texture',gradient,35],['texture',gradient,65],['ink',ink,12],['ink',ink,22]],[.025,.04,.055],false);
   const first=agreeTextureGroups(groups);if(first.length)return first;
   const inkGroups=groups.filter(g=>g.family==='ink'&&g.boxes.length===2);
   // Third attempt, only when independent texture/ink failed. Compare
   // different boundary-strip predictions and local ink, not threshold votes.
   groups.length=0;
   const rgb=keep(new cv.Mat()),lab=keep(new cv.Mat());cv.cvtColor(rgba,rgb,cv.COLOR_RGBA2RGB);cv.cvtColor(rgb,lab,cv.COLOR_RGB2Lab);
   const [horizontal,vertical]=backdropSignals(new Uint8Array(lab.data),w,h);
   collectGroups([['bg-horizontal',horizontal,15],['bg-horizontal',horizontal,23],['bg-vertical',vertical,15],['bg-vertical',vertical,23],['ink',ink,12],['ink',ink,22]],[.018,.03,.045,.06],true);
   const second=agreeTextureGroups(groups);if(second.length)return second;
   // Oriented retry only when the existing detectors abstain.
   groups.length=0;
   collectGroups([['bg-horizontal',horizontal,15],['bg-horizontal',horizontal,23],['bg-vertical',vertical,15],['bg-vertical',vertical,23],['ink',ink,12],['ink',ink,22]],[.018,.03,.045],true,true);
   const tilted=agreeTextureGroups(groups,.003);
   if(tilted.length>=4)return tilted;
   // Bounded photo retry only after the existing independent paths abstain.
   // Broad Gaussian background minus original gray isolates dark local
   // contours even on beige paper and across gradual illumination changes.
   if(inkGroups.length){
    groups.length=0;
    const background=keep(new cv.Mat());cv.GaussianBlur(gray,background,new cv.Size(0,0),9.6);
    const residual=new Float32Array(w*h);
    for(let i=0;i<residual.length;i++)residual[i]=Math.max(0,background.data[i]-gray.data[i]);
    const close=keep(cv.getStructuringElement(cv.MORPH_RECT,new cv.Size(15,13))),open=keep(cv.getStructuringElement(cv.MORPH_RECT,new cv.Size(7,7)));
    for(const threshold of [8,10,12]){
     const contours=new cv.MatVector(),hierarchy=new cv.Mat();
     try{
      for(let i=0;i<residual.length;i++)mask.data[i]=residual[i]>threshold?255:0;
      cv.morphologyEx(mask,mask,cv.MORPH_CLOSE,close);cv.morphologyEx(mask,mask,cv.MORPH_OPEN,open);
      cv.findContours(mask,contours,hierarchy,cv.RETR_EXTERNAL,cv.CHAIN_APPROX_SIMPLE);
      const boxes=[];
      for(let j=0;j<contours.size();j++){
       const z=contours.get(j);
       try{
        const b=cv.boundingRect(z),a=b.width*b.height/(w*h),r=Math.max(b.width,b.height)/Math.min(b.width,b.height);
        if(a>.025&&a<.65&&r>1.25&&r<2.1&&Math.min(b.width,b.height)>35&&cv.contourArea(z)/(b.width*b.height)>.4)boxes.push(rect(b.x,b.y,b.width,b.height));
       }finally{z.delete();}
      }
      if(boxes.length===2){const areas=boxes.map(area);if(Math.max(...areas)/Math.min(...areas)<2.6)groups.push({family:'photo-residual',boxes});}
      // A third plausible card is a veto, not an item to discard.
      else if(boxes.length>2){groups.length=0;break;}
     }finally{contours.delete();hierarchy.delete();}
    }
    const pair=photoPairRegions([...inkGroups,...groups]);
    if(pair.length)return pair;
   }
   // Last rescue: foreground luminance and positive backdrop residual.
   // Their agreement is a location hypothesis, not a physical edge proof.
   const pale=paleForegroundSignals(gray.data,w,h);
   if(!pale)return [];
   groups.length=0;
   collectGroups([['pale-global',pale.raw,pale.threshold],['pale-global',pale.raw,pale.threshold+18],['pale-relative',pale.relative,35],['pale-relative',pale.relative,50]],[.018,.03],true,true);
   const rescue=agreeTextureGroups(groups,.003);
   return rescue.length>=4?rescue:[];
  }finally{for(const m of owned.reverse())try{m.delete();}catch{}c.width=c.height=1;}
 }
 function agreeTextureGroups(groups,padding=.012){
  const results=[];
  for(const a of groups)for(const b of groups){
   if(a.family===b.family||a.boxes.length!==b.boxes.length)continue;
   const matches=a.boxes.map(x=>b.boxes.map((y,j)=>({j,iou:overlap(x,y).iou})).sort((u,v)=>v.iou-u.iou)[0]);
   if(matches.some(m=>m.iou<.64)||new Set(matches.map(m=>m.j)).size!==a.boxes.length)continue;
   const boxes=a.boxes.map((x,i)=>{
    const y=b.boxes[matches[i].j],all=[...x,...y];
    const l=Math.max(0,Math.min(...all.map(p=>p.x))-padding),r=Math.min(1,Math.max(...all.map(p=>p.x))+padding);
    const t=Math.max(0,Math.min(...all.map(p=>p.y))-padding),d=Math.min(1,Math.max(...all.map(p=>p.y))+padding);
    return [{x:l,y:t},{x:r,y:t},{x:r,y:d},{x:l,y:d}];
   });
   if(boxes.some((q,i)=>boxes.some((p,j)=>i!==j&&overlap(p,q).contain>.04)))continue;
   results.push({boxes,score:matches.reduce((n,m)=>n+m.iou,0)/matches.length});
  }
  if(!results.length||new Set(results.map(r=>r.boxes.length)).size!==1)return [];
  const best=results.sort((a,b)=>b.score-a.score)[0];
  if(results.some(r=>best.boxes.some(x=>!r.boxes.some(y=>overlap(x,y).iou>.60))))return [];
  return best.boxes.sort((a,b)=>Math.abs(a[0].y-b[0].y)>.12?a[0].y-b[0].y:a[0].x-b[0].x)
   .map(quad=>({quad,needsReview:true,physicallyVerified:false,methods:['independent-regions','consensus'],method:'regioni indipendenti',confidence:.65}));
 }
 async function detectTextureGroups(source){try{const {cv}=await ready();return textureGroups(cv,source);}catch(e){console.warn('DocFix gruppi trama:',String(e?.message||e));return [];}}
 async function selfTest(){const {cv}=await ready();const m=cv.Mat.ones(2,2,cv.CV_8UC1);try{return m.rows===2&&m.cols===2;}finally{m.delete();}}
 window.DocFixOpenCV=Object.freeze({detect,inspect,consensus,overlap,selfTest,detectTextureGroups,agreeTextureGroups,version:'1.9.67-local-candidate'});
})();