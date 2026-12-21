'use strict';
module.exports=async function groupWindowsQA(){
 const check=(v,m)=>{if(!v)throw Error(m)};
 const api=window.__DocFixEhicQA;check(api?.fiscalBarcodeReview,'Missing barcode hook');
 const cfBase='TSTXXX90A01Z999',odd=[1,0,5,7,9,13,15,17,19,21,2,4,18,20,11,3,6,8,12,14,16,10,22,25,24,23];
 const encode=s=>s+String.fromCharCode(65+[...s].reduce((n,c,i)=>n+(i%2?(c>='0'&&c<='9'?+c:c.charCodeAt(0)-65):odd[c>='0'&&c<='9'?+c:c.charCodeAt(0)-65]),0)%26);
 const expected=encode(cfBase),other=encode('TSTXXX90A02Z999');
 const c=document.createElement('canvas');c.width=1400;c.height=880;
 const g=c.getContext('2d',{alpha:false,willReadFrequently:true});
 const symbols='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ*',patterns=[52,289,97,352,49,304,112,37,292,100,265,73,328,25,280,88,13,268,76,28,259,67,322,19,274,82,7,262,70,22,385,193,448,145,400,208,148];
 const render=()=>{
  const bg=g.createLinearGradient(0,0,1400,880);bg.addColorStop(0,'#a5bacd');bg.addColorStop(1,'#e1e9f1');g.fillStyle=bg;g.fillRect(0,0,1400,880);
  g.fillStyle='#192e42';g.font='34px Arial';g.fillText('FACSIMILE - TESSERA EUROPEA DI ASSICURAZIONE MALATTIA',32,70);
  g.fillStyle='#ebebeb';g.fillRect(170,300,920,130);
  let x=220;g.fillStyle='#414141';
  for(const s of '*'+expected+'*'){const bits=patterns[symbols.indexOf(s)];for(let i=0;i<9;i++){const n=bits&(1<<(8-i))?9:3;if(i%2===0)g.fillRect(x,316,n,95);x+=n;}x+=3;}
 };
 render();
 const hash=async()=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',g.getImageData(0,0,c.width,c.height).data))).join(',');
 const before=await hash(),t=performance.now(),hint={type:'cf',side:'retro'};
 try{
  const result=api.fiscalBarcodeReview(c,hint,[],[],()=>true),elapsedMs=Math.round(performance.now()-t);
  check(result?.method==='code39'&&result.reviewOnly===true&&result.value===expected&&result.rows>=3,'Actual barcode decode failed');
  check(!api.fiscalBarcodeReview(c,hint,[{text:other}],[],()=>true),'Contradictory OCR accepted');
  // CIE and generic TD1 profiles have distinct gates. Synthetic values only.
  const ci=api.fiscalBarcodeReview(c,{type:'cie',side:'retro'},[],[],()=>true);
  check(ci?.reviewOnly===true&&ci.value===expected,'Explicit CIE rear not decoded');
  check(!api.fiscalBarcodeReview(c,{type:'cie',side:'fronte'},[],[],()=>true),'CIE front accepted');
  const digit=s=>String([...s].reduce((n,k,i)=>n+(k==='<'?0:/\d/.test(k)?+k:k.charCodeAt(0)-55)*[7,3,1][i%3],0)%10);
  const mrz=id=>{
   const birth='900101',expiry='301231',a='C<ITA'+id+digit(id)+'<'.repeat(15),b=birth+digit(birth)+'M'+expiry+digit(expiry)+'ITA'+'<'.repeat(11);
   return a+'\n'+b+digit(a.slice(5)+b.slice(0,7)+b.slice(8,15)+b.slice(18,29))+'\n'+'FACSIMILE<<PROVA'.padEnd(30,'<');
  };
  const m=mrz('ZZ12345ZZ'),n=mrz('ZZ54321ZZ'),p=(text,name='natural',confidence=95)=>({text,name,confidence});
  const generic={type:'id-td1',side:'retro'};
  const r=api.fiscalBarcodeReview(c,generic,[p(m),p(m,'contrast')],[],()=>true);
  check(r?.reviewOnly===true&&r.value===expected,'Verified reciprocal C< profile not decoded');
  check(!api.fiscalBarcodeReview(c,generic,[p(m)],[],()=>true),'Single MRZ pass accepted');
  check(!api.fiscalBarcodeReview(c,generic,[p(m),p(n,'contrast',40)],[],()=>true),'Conflicting MRZ accepted');
  check(!api.fiscalBarcodeReview(c,{type:'licence',side:'retro'},[p(m),p(m,'contrast')],[],()=>true),'Unrelated document accepted');
  check(!api.fiscalBarcodeReview(c,hint,[],[{source:'cf-checksum'}],()=>true),'Existing verified result overridden');
  check(await hash()===before,'Source pixels changed');
  return {scope:'actual Electron canvas Code39 read with entirely fabricated fiscal code',correct:true,reviewOnly:true,rows:result.rows,elapsedMs,conflictVeto:true,cieProfile:true,reciprocalTd1Profile:true,profileVeto:true,existingFieldVeto:true,originalPixelsUnchanged:true};
 }finally{c.width=c.height=1;}
};