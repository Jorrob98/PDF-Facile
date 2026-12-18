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


window.DocFixLocalBackgroundReview=Object.freeze({localBackgroundRGBA,reviewLocalCandidate});
})();
