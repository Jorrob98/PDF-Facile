/* Conservative retry for two separated portrait ID-1 cards on one photo.
 * Two edge thresholds must agree. Never certifies a crop or invents a page. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.DocFixPortraitPairRetry=api;})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const median=a=>{const s=a.slice().sort((x,y)=>x-y);return s[Math.floor(s.length/2)]||0;};
 function detectRGBA(d,w,h){
  if(!d||!Number.isInteger(w)||!Number.isInteger(h)||w<180||h<240||w*h>1600000||h/w<1.12||h/w>2.6||d.length!==w*h*4)return null;
  const n=w*h,edges=new Uint16Array(n),distance=(a,b)=>{a*=4;b*=4;return Math.hypot(d[a]-d[b],d[a+1]-d[b+1],d[a+2]-d[b+2]);};
  for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){const i=y*w+x;edges[i]=Math.round(Math.max(distance(i-2,i+2),distance(i-2*w,i+2*w)));}
  const radius=Math.max(2,Math.round(h*.00375));
  function components(threshold,radiusOverride=radius,wide=false){
   const radius=radiusOverride;
   const horiz=new Uint8Array(n),mask=new Uint8Array(n),queue=new Int32Array(n);
   for(let y=0;y<h;y++){let hits=0;const offset=y*w;for(let x=-radius;x<w;x++){if(x+radius<w&&edges[offset+x+radius]>=threshold)hits++;if(x-radius-1>=0&&edges[offset+x-radius-1]>=threshold)hits--;if(x>=0)horiz[offset+x]=Number(hits>0);}}
   for(let x=0;x<w;x++){let hits=0;for(let y=-radius;y<h;y++){if(y+radius<h&&horiz[(y+radius)*w+x])hits++;if(y-radius-1>=0&&horiz[(y-radius-1)*w+x])hits--;if(y>=0)mask[y*w+x]=Number(hits>0);}}
   const boxes=[];
   for(let i=0;i<n;i++){if(!mask[i])continue;let head=0,tail=1;queue[0]=i;mask[i]=0;let x0=w,x1=0,y0=h,y1=0;
    while(head<tail){const k=queue[head++],x=k%w,y=(k/w)|0;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);if(x>0&&mask[k-1]){mask[k-1]=0;queue[tail++]=k-1;}if(x<w-1&&mask[k+1]){mask[k+1]=0;queue[tail++]=k+1;}if(y>0&&mask[k-w]){mask[k-w]=0;queue[tail++]=k-w;}if(y<h-1&&mask[k+w]){mask[k+w]=0;queue[tail++]=k+w;}}
    const bw=x1-x0+1,bh=y1-y0+1,area=bw*bh/n;
    if(area<.025||tail<bw*bh*(wide ? .045 : .14))continue;
    // Ignore only a narrow camera/paper edge running almost the whole frame.
    if(bh>h*.9&&bw<w*.07)continue;
    boxes.push({x0,x1,y0,y1,bw,bh,area});
   }
   if(boxes.length!==2)return null;
   boxes.sort((a,b)=>a.y0-b.y0);
   if(boxes.some(b=>b.x0<radius+2||b.y0<radius+2||b.x1>w-radius-3||b.y1>h-radius-3||b.area<.045||b.area>.28||b.bh/b.bw<1.32||b.bh/b.bw>1.92))return null;
   const [a,b]=boxes,gap=b.y0-a.y1;
   if(gap<(wide?1:h*.009)||gap>h*.22||Math.abs((a.x0+a.x1)-(b.x0+b.x1))>w*(wide?1.22:.24)||Math.max(a.area,b.area)/Math.min(a.area,b.area)>1.65)return null;
   return boxes;
  }
  const agree=(a,b)=>a&&b&&!a.some((x,i)=>['x0','x1','y0','y1'].some(k=>Math.abs(x[k]-b[i][k])>Math.min(x.bw,x.bh)*.055));
  let a=components(24),b=components(30),lowContrast=false,hardPair=false;
  if(!agree(a,b)){
   // Second, sensitive proposal only. No replacement of approved crops.
   a=components(12);b=components(16);lowContrast=true;
   if(!agree(a,b)){
    // A narrower dilation separates close, laterally offset cards.
    // Only concordant four-sided proposals can be returned, never certified.
    a=components(24,1,true);b=components(30,1,true);hardPair=true;lowContrast=false;
    if(!agree(a,b))return null;
   }
  }
  function fit(box,side,threshold=18){
   const vertical=side===0||side===2,low=side===0||side===1;
   const t0=vertical?box.y0:box.x0,t1=vertical?box.y1:box.x1;
   const edge=vertical?(low?box.x0:box.x1):(low?box.y0:box.y1);
   const search=Math.max(5,Math.round(Math.min(box.bw,box.bh)*.14)),pts=[];
   for(let j=0;j<41;j++){const t=Math.round(t0+(t1-t0)*(.12+.76*j/40));let found=null;
    for(let k=0;k<=search;k++){const s=edge+(low?k:-k);if(s<3||s>=(vertical?w:h)-3)continue;const i=vertical?t*w+s:s*w+t;
     const v=vertical?distance(i-2,i+2):distance(i-2*w,i+2*w);if(v>=threshold){found=s;break;}}
    if(found!==null)pts.push([t,found]);
   }
   if(pts.length<26)return null;
   const slopes=[];for(let i=0;i<pts.length;i++)for(let j=i+1;j<pts.length;j++)if(pts[j][0]-pts[i][0]>=(t1-t0)*.20)slopes.push((pts[j][1]-pts[i][1])/(pts[j][0]-pts[i][0]));
   const slope=median(slopes),offset=median(pts.map(p=>p[1]-slope*p[0]));if(Math.abs(slope)>.16)return null;
   const inliers=pts.filter(p=>Math.abs(p[1]-slope*p[0]-offset)<=2.8);
   if(inliers.length<26||[0,1,2].some(k=>inliers.filter(p=>Math.min(2,Math.floor(3*(p[0]-t0)/(t1-t0)))===k).length<5))return null;
   // Keep a small outward guard for rounded corners and resampling.
   return {slope,offset:offset+(low?-2:2),support:inliers.length/41};
  }
  function corners(box){
   const sides=[0,1,2,3].map(i=>fit(box,i)||fit(box,i,10));
   const measured=sides.filter(Boolean).length;if(measured<3)return null;
   if(measured===3){
    const missing=sides.findIndex(s=>!s),opp=sides[(missing+2)%4];if(!opp)return null;
    sides[missing]={slope:opp.slope,offset:missing===0?box.x0:missing===1?box.y0:missing===2?box.x1:box.y1,support:0};
    // Enclose every edge pixel in the agreed region; inferred line is never evidence.
    for(let i=0;i<4;i++){const side=sides[i],vertical=i===0||i===2,low=i===0||i===1;let bound=low?Infinity:-Infinity;
     for(let y=box.y0;y<=box.y1;y++)for(let x=box.x0;x<=box.x1;x++)if(edges[y*w+x]>=24){const v=vertical?x-side.slope*y:y-side.slope*x;bound=low?Math.min(bound,v):Math.max(bound,v);}
     if(!Number.isFinite(bound))return null;side.offset=low?Math.min(side.offset,bound-3):Math.max(side.offset,bound+3);
     if(i===missing)side.offset=bound+(low?-4:4);
    }
   }
   const [l,t,r,b]=sides;
   const cross=(v,h)=>{const y=(h.slope*v.offset+h.offset)/(1-h.slope*v.slope);return {x:v.slope*y+v.offset,y};};
   const q=[cross(l,t),cross(r,t),cross(r,b),cross(l,b)];
   if(q.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<2||p.y<2||p.x>w-2||p.y>h-2))return null;
   const width=(Math.hypot(q[0].x-q[1].x,q[0].y-q[1].y)+Math.hypot(q[2].x-q[3].x,q[2].y-q[3].y))/2,height=(Math.hypot(q[0].x-q[3].x,q[0].y-q[3].y)+Math.hypot(q[1].x-q[2].x,q[1].y-q[2].y))/2;
   if(height/width<1.35||height/width>1.85||width<box.bw*.83||height<box.bh*.88)return null;
   return {quad:q.map(p=>({x:p.x/w,y:p.y/h})),support:sides.map(s=>s.support),fitted:measured===4};
  }
  const proposals=a.map(box=>{const fitResult=corners(box);return {quad:fitResult?.quad||[{x:box.x0/w,y:box.y0/h},{x:(box.x1+1)/w,y:box.y0/h},{x:(box.x1+1)/w,y:(box.y1+1)/h},{x:box.x0/w,y:(box.y1+1)/h}],fitted:fitResult?.fitted===true&&!lowContrast&&!hardPair,support:fitResult?.support||[],bounds:box,lowContrast};});
  if((lowContrast||hardPair)&&proposals.some(p=>p.support.length!==4||p.support.some(v=>v<.73)))return null;
  if(hardPair){
   const [upper,lower]=proposals.map(p=>bounds(p.quad));
   if(!upper||!lower||upper.y1>=lower.y0)return null;
  }
  return proposals;
 }
 function detect(original){const scan=globalThis.DocFixScanner;if(!scan?.resize||!original?.width||!original?.height)return null;let sample;
  try{sample=scan.resize(original,800);const d=sample.getContext('2d',{willReadFrequently:true}).getImageData(0,0,sample.width,sample.height).data;return detectRGBA(d,sample.width,sample.height);}catch{return null;}finally{if(sample&&sample!==original)sample.width=sample.height=1;}}
 function bounds(q){if(!Array.isArray(q)||q.length!==4||q.some(p=>!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)))return null;return {x0:Math.min(...q.map(p=>p.x)),x1:Math.max(...q.map(p=>p.x)),y0:Math.min(...q.map(p=>p.y)),y1:Math.max(...q.map(p=>p.y))};}
 const area=b=>b?(b.x1-b.x0)*(b.y1-b.y0):0;
 function overlap(a,b){return a&&b?Math.max(0,Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0))*Math.max(0,Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0)):0;}
 function match(previous,candidates){
  if(!Array.isArray(previous)||previous.length!==2||!Array.isArray(candidates)||candidates.length!==2)return null;
  const old=previous.map(e=>bounds(e.sourceQuad));if(old.some(b=>!b||area(b)<=0))return null;
  const matches=[candidates,candidates.slice().reverse()].filter(pair=>pair.every((c,i)=>{const b=bounds(c.quad);return area(b)>0&&area(b)<=area(old[i])*1.12&&overlap(b,old[i])/area(b)>=.80;})&&pair.some((c,i)=>area(bounds(c.quad))<area(old[i])*.82));
  return matches.length===1?matches[0]:null;
 }
 return Object.freeze({detectRGBA,detect,match});
});
