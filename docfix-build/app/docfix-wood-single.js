/* DocFix 1.9.63: one actual ID-1 card on a warm wooden desk => ONE
 * source-backed page. Intentionally conservative: no split, no auto-approval.
 * Calibrated from original 2-image CIE front/back test; no user photos stored. */
(()=>{'use strict';
 const size=360,clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
 const warm=(r,g,b)=>{
  const high=Math.max(r,g,b),low=Math.min(r,g,b);
  return high>85&&r>g*1.28&&g>b+8&&r-b>48&&(high-low)/Math.max(1,high)>.53;
 };
 const neutral=(r,g,b)=>{
  const high=Math.max(r,g,b),low=Math.min(r,g,b);
  return high>55&&(high-low)/Math.max(1,high)<.53;
 };
 function segments(indices,minGap=5){
  const out=[];if(!indices.length)return out;
  let a=indices[0],b=a;
  for(let i=1;i<indices.length;i++){
   const v=indices[i];if(v-b>minGap){out.push([a,b]);a=v;}b=v;
  }
  out.push([a,b]);return out;
 }
 function detectAttempt(source,shadowAware=false){
  if(!source||source.width<280||source.height<280)return null;
  const w=Math.max(140,Math.round(source.width*size/Math.max(source.width,source.height)));
  const h=Math.max(140,Math.round(source.height*size/Math.max(source.width,source.height)));
  const c=document.createElement('canvas');c.width=w;c.height=h;
  try{
   const g=c.getContext('2d',{alpha:false,willReadFrequently:true});
   if(!g)return null;
   g.drawImage(source,0,0,source.width,source.height,0,0,w,h);
   const d=g.getImageData(0,0,w,h).data;
   // The outer 2% margins must repeatedly show the same warm, highly
   // saturated desk. Otherwise do not replace other document detectors.
   const samples=[];
   const ys=[.07,.18,.79,.92],xs=[.04,.96];
   for(const fy of ys)for(const fx of xs){
    const px=clamp(Math.round(fx*w),0,w-1),py=clamp(Math.round(fy*h),0,h-1);
    const k=(py*w+px)*4;const rr=d[k],gg=d[k+1],bb=d[k+2],hi=Math.max(rr,gg,bb);
    // Same wood chromaticity at a lower exposure. No assumption that a
    // dark or gray border is a warm desk.
    samples.push(warm(rr,gg,bb)||(shadowAware&&hi>24&&rr>gg*1.35&&gg>bb*1.3&&
     (hi-Math.min(rr,gg,bb))/hi>.55));
   }
   const confirmedWarm=samples.filter(Boolean).length;
   if(confirmedWarm<7)return null;
   const rowCount=new Uint32Array(h),colCount=new Uint32Array(w);
   const mask=new Uint8Array(w*h);
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x,k=i*4;
    const rr=d[k],gg=d[k+1],bb=d[k+2],hi=Math.max(rr,gg,bb),lo=Math.min(rr,gg,bb);
    if(!(neutral(rr,gg,bb)||(shadowAware&&hi>30&&(hi-lo)/hi<.40)))continue;
    mask[i]=1;rowCount[y]++;colCount[x]++;
   }
   const rows=[];
   for(let y=0;y<h;y++)if(rowCount[y]>=w*.16)rows.push(y);
   if(rows.length<h*.12)return null;
   const bands=segments(rows,Math.max(3,Math.round(h*.015)));
   // Two separate printed/plastic bands means more than one object.
   const substantial=bands.filter(([a,b])=>b-a>h*.10);
   if(substantial.length!==1)return null;
   const [y0,y1]=substantial[0];
   if(y1-y0<h*.13||y0<h*.03||y1>h*.97)return null;
   const countX=new Uint32Array(w);
   for(let y=y0;y<=y1;y++)for(let x=0;x<w;x++)countX[x]+=mask[y*w+x];
   const cols=[];
   for(let x=0;x<w;x++)if(countX[x]>=(y1-y0+1)*.15)cols.push(x);
   if(cols.length<w*.25)return null;
   const groups=segments(cols,Math.max(3,Math.round(w*.018)));
   const validGroups=groups.filter(([a,b])=>b-a>w*.12);
   if(validGroups.length!==1)return null;
   const [x0,x1]=validGroups[0];
   if(x1-x0<w*.38||x0<w*.02||x1>w*.98)return null;
   const width=(x1-x0+1)*source.width/w,height=(y1-y0+1)*source.height/h;
   const ratio=width/Math.max(1,height),coverage=(x1-x0+1)*(y1-y0+1)/(w*h);
   if(ratio<1.35||ratio>1.90||coverage<.065||coverage>.70)return null;
   let filled=0;
   for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)filled+=mask[y*w+x];
   const density=filled/((y1-y0+1)*(x1-x0+1));
   if(density<.67)return null;
   const extendX=Math.max(2,Math.round(w*.009)),extendY=Math.max(2,Math.round(h*.009));
   const a=clamp((x0-extendX)/w,.001,.999),b=clamp((x1+extendX)/w,.001,.999);
   const t=clamp((y0-extendY)/h,.001,.999),bottom=clamp((y1+extendY)/h,.001,.999);
   const quad=[{x:a,y:t},{x:b,y:t},{x:b,y:bottom},{x:a,y:bottom}];
   return {quad,strongSingle:true,cardCount:1,confidence:Math.min(.91,.77+density*.13),
    method:shadowAware?'warm-desk-shadow-proposal':'warm-desk-material-single-ID1',review:true,physicallyVerified:false,
    diagnostic:{width,height,ratio,coverage,density,confirmedWarm}};
  }catch(error){
   console.warn('DocFix: prova tessera singola su legno non disponibile',error);
   return null;
  }finally{c.width=1;c.height=1;}
 }
 // A low-exposure proposal still requires independent physical validation.
 function detect(source){return detectAttempt(source,false)||detectAttempt(source,true);}
 // A wide, continuous cool/neutral plastic region against a warm tabletop.
 // Only handle the narrow case that the original singleton detector rejects
 // near a lateral image edge. A frame-touching outline is NEVER auto-certified.
 function detectNearFrame(source){
  if(!source||source.width<320||source.height/source.width<1.25||source.height/source.width>2.45)return null;
  const scale=Math.min(1,1000/Math.max(source.width,source.height)),w=Math.round(source.width*scale),h=Math.round(source.height*scale);
  const c=document.createElement('canvas');c.width=w;c.height=h;
  try{
   const g=c.getContext('2d',{alpha:false,willReadFrequently:true});g.drawImage(source,0,0,w,h);
   const d=g.getImageData(0,0,w,h).data,mask=new Uint8Array(w*h),rows=new Uint32Array(h);
   let warm=new Uint32Array(h);
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const k=(y*w+x)*4,r=d[k],v=d[k+1],b=d[k+2];
    if(r-v<=8&&r-b<=10&&v>65&&b>65){mask[y*w+x]=1;rows[y]++;}
    if(r-v>=10&&r-b>=12&&r>45)warm[y]++;
   }
   const bands=[];let start=-1;
   for(let y=0;y<=h;y++){
    if(y<h&&rows[y]>=w*.62){if(start<0)start=y;}
    else if(start>=0){bands.push([start,y-1]);start=-1;}
   }
   const interior=bands.filter(([a,b])=>b-a>h*.10&&a>h*.03&&b<h*.94);
   if(interior.length!==1)return null;
   const [y0,y1]=interior[0],bh=y1-y0+1;
   if(bh<h*.20||bh>h*.53)return null;
   // Any second substantial region other than the frame-connected floor is
   // ambiguous. Require a clear, warm strip on both sides of the card band.
   if(bands.some(([a,b])=>b-a>h*.07&&a!==y0&&b<h*.98))return null;
   const strip=Math.round(Math.min(bh*.16,h*.045));
   if(y0<strip*2||y1+strip*2>=h)return null;
   const warmStrip=(a,b)=>{let n=0;for(let y=a;y<b;y++)n+=warm[y];return n/((b-a)*w);};
   if(warmStrip(y0-strip*2,y0-strip)<.76||warmStrip(y1+strip,y1+strip*2)<.76)return null;
   const median=a=>{const s=a.slice().sort((x,y)=>x-y);return s[Math.floor(s.length/2)];};
   const scan=(fixed,vertical,start,end,step)=>{
    for(let i=start;step>0?i<=end:i>=end;i+=step){
     let n=0;
     for(let k=0;k<5;k++){
      const p=i+step*k;if(p<0||p>=(vertical?h:w))break;
      n+=mask[vertical?p*w+fixed:fixed*w+p];
     }
     if(n>=4)return i;
    }return null;
   };
   const left=[],right=[],top=[],bottom=[];
   for(let j=0;j<35;j++){
    const y=Math.round(y0+bh*(.14+.72*j/34));
    const l=scan(y,false,0,w-1,1),r=scan(y,false,w-1,0,-1);
    if(l!==null&&r!==null&&r-l>w*.72){left.push({t:y,v:l});right.push({t:y,v:r});}
   }
   if(left.length<30)return null;
   const l=median(left.map(p=>p.v)),r=median(right.map(p=>p.v));
   if(r-l<w*.82||Math.min(l,w-1-r)>w*.026)return null;
   if((r-l)/bh<1.43||(r-l)/bh>1.82)return null;
   // A real seam must not run through the central half of the proposed card.
   // Test material continuity across columns; text and portrait are allowed.
   let gaps=0;
   for(let x=Math.round(l+(r-l)*.23);x<r-(r-l)*.23;x++){
    let n=0;for(let y=Math.round(y0+bh*.10);y<=y1-bh*.10;y++)n+=mask[y*w+x];
    if(n<bh*.48){if(++gaps>=Math.max(3,Math.round(w*.012)))return null;}else gaps=0;
   }
   for(let j=0;j<41;j++){
    const x=Math.round(l+(r-l)*(.10+.80*j/40));
    const t=scan(x,true,Math.max(0,y0-strip),Math.min(h-1,y0+Math.round(bh*.10)),1),b=scan(x,true,Math.min(h-1,y1+strip),Math.max(0,y1-Math.round(bh*.10)),-1);
    if(t!==null&&b!==null){top.push({t:x,v:t});bottom.push({t:x,v:b});}
   }
   // Theil-Sen initial fit with independent inlier support, then least squares.
   const fit=(pts,min)=>{
    if(pts.length<min)return null;
    const slopes=[];for(let i=0;i<pts.length;i++)for(let j=i+1;j<pts.length;j++)if(pts[j].t-pts[i].t>15)slopes.push((pts[j].v-pts[i].v)/(pts[j].t-pts[i].t));
    if(!slopes.length)return null;
    let a=median(slopes),b=median(pts.map(p=>p.v-a*p.t));
    const good=pts.filter(p=>Math.abs(p.v-a*p.t-b)<=2.7);
    if(good.length<min||good.length/pts.length<.80||Math.abs(a)>.12)return null;
    const mt=good.reduce((s,p)=>s+p.t,0)/good.length,mv=good.reduce((s,p)=>s+p.v,0)/good.length;
    a=good.reduce((s,p)=>s+(p.t-mt)*(p.v-mv),0)/Math.max(1,good.reduce((s,p)=>s+(p.t-mt)**2,0));b=mv-a*mt;
    if(Math.abs(a)>.12)return null;return {a,b};
   };
   const t=fit(top,33),b=fit(bottom,33),ll=fit(left,28),rr=fit(right,28);
   if(!t||!b||!ll||!rr)return null;
   const edgeMargin=1.5;t.b-=edgeMargin;b.b+=edgeMargin;ll.b-=edgeMargin;rr.b+=edgeMargin;
   const intersect=(horizontal,vertical)=>{const x=(vertical.a*horizontal.b+vertical.b)/(1-vertical.a*horizontal.a);return {x,y:horizontal.a*x+horizontal.b};};
   const pixels=[intersect(t,ll),intersect(t,rr),intersect(b,rr),intersect(b,ll)];
   if(pixels.some(p=>p.x< -w*.035||p.x>w*1.035||p.y<0||p.y>h))return null;
   const quad=pixels.map(p=>({x:clamp(p.x/w,0,1),y:clamp(p.y/h,0,1)}));
   const frameContact=pixels.some(p=>p.x<=1||p.x>=w-2);
   return {quad,strongSingle:true,cardCount:1,confidence:.82,method:'near-frame-continuous-plastic',physicallyVerified:false,review:true,frameContact};
  }catch(error){return null;}finally{c.width=c.height=1;}
 }
 window.DocFixWoodSingle=Object.freeze({detect,detectNearFrame,version:'1.9.67-shadow-proposal'});
})();
