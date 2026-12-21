(()=>{
'use strict';
// Experimental OCR-copy only; never use for document rendering or export.
// Local closing estimates paper illumination, then a small box smooth limits
// abrupt background steps. Two byte planes are reused for all six passes.
function localBackgroundRGBA(d,w,h){
 if(!d||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<128||h<128||w*h>6000000||d.length!==w*h*4)return null;
 const n=w*h,a=new Uint8Array(n),b=new Uint8Array(n),q=new Int32Array(Math.max(w,h));
 let lo=255,hi=0;
 for(let k=0;k<n;k++){
  const i=k*4,r=d[i],g=d[i+1],b0=d[i+2];
  if(d[i+3]!==255||Math.max(r,g,b0)-Math.min(r,g,b0)>20)return null;
  const v=Math.round(.299*r+.587*g+.114*b0);a[k]=v;lo=Math.min(lo,v);hi=Math.max(hi,v);
 }
 if(hi-lo<7)return null;
 function extrema(src,dst,vertical,radius,max){
  const length=vertical?h:w,lines=vertical?w:h,step=vertical?w:1;
  for(let l=0;l<lines;l++){
   const base=vertical?l:l*w;let front=0,tail=0,right=-1;
   for(let p=0;p<length;p++){
    const end=Math.min(length-1,p+radius),start=Math.max(0,p-radius);
    while(front<tail&&q[front]<start)front++;
    while(right<end){right++;const v=src[base+right*step];while(front<tail&&(max?src[base+q[tail-1]*step]<=v:src[base+q[tail-1]*step]>=v))tail--;q[tail++]=right;}
    dst[base+p*step]=src[base+q[front]*step];
   }
  }
 }
 function box(src,dst,vertical,radius){
  const length=vertical?h:w,lines=vertical?w:h,step=vertical?w:1;
  for(let l=0;l<lines;l++){
   const base=vertical?l:l*w;let sum=0,left=0,right=-1;
   for(let p=0;p<length;p++){
    const end=Math.min(length-1,p+radius),start=Math.max(0,p-radius);
    while(right<end)sum+=src[base+(++right)*step];
    while(left<start)sum-=src[base+(left++)*step];
    dst[base+p*step]=Math.round(sum/(right-left+1));
   }
  }
 }
 extrema(a,b,false,12,true);extrema(b,a,true,12,true);
 extrema(a,b,false,12,false);extrema(b,a,true,12,false);
 box(a,b,false,4);box(b,a,true,4);
 let evidence=0;
 for(let k=0;k<n;k++){
  const i=k*4,v=Math.round(.299*d[i]+.587*d[i+1]+.114*d[i+2]);
  const delta=a[k]-v-6;if(delta>0)evidence++;
 }
 if(evidence<32||evidence>n*.35)return null;
 for(let k=0;k<n;k++){
  const i=k*4,v=Math.round(.299*d[i]+.587*d[i+1]+.114*d[i+2]);
  const delta=Math.max(0,a[k]-v-6),out=Math.max(0,250-5*delta);
  d[i]=d[i+1]=d[i+2]=out;
 }
 return {evidence,scratchBytes:a.byteLength+b.byteLength+q.byteLength};
}

'use strict';
// A transformed image is another reading of the SAME image, not independent
// corroboration. Never use it to replace a primary reading or add a consensus vote.
function reviewLocalCandidate(primary,alternative){
 const norm=s=>typeof s==='string'?s.normalize('NFC').replace(/\s+/g,' ').trim():'';
 const p=norm(primary),a=norm(alternative);
 // Agreement is not validation: two OCR passes can return only a heading.
 // Flag only an entire reading that consists of a known field label or a
 // distinctive truncated prefix. Never infer a missing value.
 const labels=['VENDITORE','ACQUIRENTE','CODICE FISCALE','COGNOME','NOME','DATA','TARGA','TELAIO','PATENTE','LIBRETTO','DOCUMENTO UNICO','RAGIONE SOCIALE','NUMERO DOCUMENTO','CARTA DI IDENTITÀ','SCADENZA','LUOGO DI NASCITA'];
 const heading=p.toUpperCase().replace(/\s*[:.]\s*$/,'');
 const labelOnly=heading.length>=4&&(labels.includes(heading)||(heading.length>=5&&labels.filter(x=>x.startsWith(heading)).length===1));
 if(labelOnly&&(!a||a===p))return {text:p,alternative:null,review:true,status:'incomplete-field',consensusVotes:0};
 if(!a)return {text:p,alternative:null,review:false,status:'no-alternative',consensusVotes:0};
 if(a===p)return {text:p,alternative:null,review:false,status:'same-reading',consensusVotes:0};
 return {text:p,alternative:a,review:true,status:p?'conflicting-reading':'unverified-recovery',consensusVotes:0};
}


// Colour-photo exposure alternative, only for the existing manual OCR review.
// Small fixed tile buffers; no image reconstruction, no source/export writes.
function photoLightRGBA(d,w,h){
 if(!d||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<128||h<128||w*h>6000000||d.length!==w*h*4)return null;
 const nx=11,ny=7,levels=new Float32Array(nx*ny),smooth=new Float32Array(nx*ny),hist=new Uint32Array(256);
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),lum=i=>.299*d[i]+.587*d[i+1]+.114*d[i+2];
 let colored=0,sampled=0;
 for(let y=0;y<h;y+=5)for(let x=0;x<w;x+=5){const i=(y*w+x)*4;if(d[i+3]!==255)return null;sampled++;if(Math.max(d[i],d[i+1],d[i+2])-Math.min(d[i],d[i+1],d[i+2])>20)colored++;}
 if(colored<sampled*.05)return null;
 for(let ty=0;ty<ny;ty++)for(let tx=0;tx<nx;tx++){
  hist.fill(0);let n=0;
  for(let y=Math.floor(ty*h/ny);y<Math.floor((ty+1)*h/ny);y+=3)for(let x=Math.floor(tx*w/nx);x<Math.floor((tx+1)*w/nx);x+=3){hist[Math.round(lum((y*w+x)*4))]++;n++;}
  let c=0,b=0;for(;b<255;b++){c+=hist[b];if(c>=n*.85)break;}levels[ty*nx+tx]=b;
 }
 const sorted=Array.from(levels).sort((a,b)=>a-b),target=sorted[Math.floor((sorted.length-1)*.8)];
 if(target<120||target-sorted[Math.floor(sorted.length*.2)]<18)return null;
 for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
  let sum=0,weight=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const k=(dx===0?2:1)*(dy===0?2:1);sum+=levels[clamp(y+dy,0,ny-1)*nx+clamp(x+dx,0,nx-1)]*k;weight+=k;}smooth[y*nx+x]=sum/weight;
 }
 let changed=0,maxAdd=0;
 for(let y=0;y<h;y++){
  const fy=clamp((y+.5)*ny/h-.5,0,ny-1),y0=Math.floor(fy),y1=Math.min(ny-1,y0+1),dy=fy-y0;
  for(let x=0;x<w;x++){
   const i=(y*w+x)*4;if(d[i+3]!==255)continue;
   const fx=clamp((x+.5)*nx/w-.5,0,nx-1),x0=Math.floor(fx),x1=Math.min(nx-1,x0+1),dx=fx-x0;
   const a=smooth[y0*nx+x0]*(1-dx)+smooth[y0*nx+x1]*dx,b=smooth[y1*nx+x0]*(1-dx)+smooth[y1*nx+x1]*dx;
   const l=lum(i),gain=clamp(target/Math.max(80,a*(1-dy)+b*dy),1,1.22),strength=clamp((l-35)/100,0,1);
   const add=Math.min(32,255-Math.max(d[i],d[i+1],d[i+2]),Math.round(l*(gain-1)*strength));
   if(add>0){d[i]+=add;d[i+1]+=add;d[i+2]+=add;changed++;maxAdd=Math.max(maxAdd,add);}
  }
 }
 return changed?{changed,maxAdd}:null;
}
window.DocFixLocalBackgroundReview=Object.freeze({localBackgroundRGBA,photoLightRGBA,reviewLocalCandidate});
})();
