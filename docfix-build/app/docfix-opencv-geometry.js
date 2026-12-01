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
  if(!outer.length||outer.length>4)return [];
  for(let i=0;i<outer.length;i++)for(let j=i+1;j<outer.length;j++)
   if(overlap(outer[i].quad,outer[j].quad).contain>.025)return [];
  // A strong unmatched conflicting contour means uncertain count: preserve source.
  if(groups.some(g=>g.families.size<2&&area(g.best.quad)>.06&&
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
 async function selfTest(){const {cv}=await ready();const m=cv.Mat.ones(2,2,cv.CV_8UC1);try{return m.rows===2&&m.cols===2;}finally{m.delete();}}
 window.DocFixOpenCV=Object.freeze({detect,inspect,consensus,overlap,selfTest,version:'1.9.67-local-candidate'});
})();