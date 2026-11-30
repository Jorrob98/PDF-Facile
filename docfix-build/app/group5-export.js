/* DocFix Gruppo 5: photographic PDF generator, offline and without page clipping.
   Bounded image sizes come from Group 3. Binary output uses exact byte offsets.
   Does not modify canvas pixels; only JPEG encoding is lossy. */
(()=>{'use strict';
 const MAX_PAGES=40, MAX_PDF_BYTES=180*1024*1024;
 const encoder=new TextEncoder();
 const number=n=>Number.isFinite(n)?Number(n.toFixed(4)):0;
 function layout(width,height,mode='document'){
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1)throw Error('Dimensioni della pagina non valide');
  if(mode==='a4'){
   const landscape=width>height;
   const pw=landscape?841.89:595.28,ph=landscape?595.28:841.89;
   const m=34.02,s=Math.min((pw-2*m)/width,(ph-2*m)/height);
   const w=number(width*s),h=number(height*s);
   return {pageW:pw,pageH:ph,x:number((pw-w)/2),y:number((ph-h)/2),w,h};
  }
  const s=Math.min(1,841.89/Math.max(width,height));
  const w=number(width*s),h=number(height*s);
  return {pageW:w,pageH:h,x:0,y:0,w,h};
 }
 function validJpeg(data){return data.length>128&&data[0]===255&&data[1]===216&&data[data.length-2]===255&&data[data.length-1]===217}
 // A JPEG can have the correct SOI/EOI bytes and still contain no image.
 // Validate actual image header structure and dimensions before inserting it in PDF.
 function jpegInfo(data){
  if(!validJpeg(data))return null;
  let pos=2,width=0,height=0,sos=false;
  while(pos+3<data.length){
   if(data[pos++]!==255)return null;
   while(pos<data.length&&data[pos]===255)pos++;
   if(pos>=data.length)return null;
   const marker=data[pos++];
   if(marker===0xD9)break;
   if(marker===0xD8||(marker>=0xD0&&marker<=0xD7)||marker===0x01)continue;
   if(pos+2>data.length)return null;
   const len=(data[pos]<<8)|data[pos+1];
   if(len<2||pos+len>data.length)return null;
   if(([0xC0,0xC1,0xC2,0xC3,0xC5,0xC6,0xC7,0xC9,0xCA,0xCB,0xCD,0xCE,0xCF]).includes(marker)){
    if(len<8)return null;
    height=(data[pos+3]<<8)|data[pos+4];
    width=(data[pos+5]<<8)|data[pos+6];
    if(width<1||height<1)return null;
   }
   if(marker===0xDA){sos=true;break}
   pos+=len;
  }
  return width&&height&&sos?{width,height}:null;
 }
 async function create(entries,{encodeJPEG,mode='document',onProgress=()=>{},yieldFn=async()=>{}}={}){
  if(!Array.isArray(entries)||!entries.length||entries.length>MAX_PAGES)throw Error('Numero di pagine PDF non valido');
  if(typeof encodeJPEG!=='function')throw Error('Codificatore JPEG mancante');
  const parts=[],offsets=[],ids=entries.map((_,i)=>3+i*3);let cursor=0;
  const push=data=>{parts.push(data);cursor+=data.length;if(cursor>MAX_PDF_BYTES)throw Error('PDF troppo grande per questo dispositivo. Seleziona «PDF più leggero» oppure dividi la pratica.');};
  const str=s=>push(encoder.encode(s));
  const obj=(n,body)=>{offsets[n]=cursor;str(`${n} 0 obj\n${body}\nendobj\n`)};
  const stream=(n,head,data)=>{offsets[n]=cursor;str(`${n} 0 obj\n${head}\nstream\n`);push(data);str('\nendstream\nendobj\n')};
  str('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');
  obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
  obj(2,`<< /Type /Pages /Kids [${ids.map(n=>`${n} 0 R`).join(' ')}] /Count ${ids.length} >>`);
  for(let i=0;i<entries.length;i++){
   const c=entries[i]?.processed;
   if(!c?.width||!c?.height||c.width<32||c.height<32)throw Error(`Pagina ${i+1} non valida: ricontrolla la foto originale.`);
   const data=new Uint8Array(await encodeJPEG(c));
   const jpeg=jpegInfo(data);
   if(!jpeg||jpeg.width!==c.width||jpeg.height!==c.height)
    throw Error(`Pagina ${i+1}: JPEG incompleto o dimensioni non corrispondenti; il PDF non è stato scaricato.`);
   const n=ids[i],b=layout(c.width,c.height,mode);
   obj(n,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${b.pageW} ${b.pageH}] /Resources << /XObject << /Im${i} ${n+1} 0 R >> >> /Contents ${n+2} 0 R >>`);
   stream(n+1,`<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${data.length} >>`,data);
   const cmd=encoder.encode(`q ${b.w} 0 0 ${b.h} ${b.x} ${b.y} cm /Im${i} Do Q`);
   stream(n+2,`<< /Length ${cmd.length} >>`,cmd);
   onProgress(i+1,entries.length);
   if(i%2===0)await yieldFn();
  }
  const xref=cursor,total=3+entries.length*3;
  str(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for(let i=1;i<total;i++)str(`${String(offsets[i]).padStart(10,'0')} 00000 n \n`);
  str(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const blob=new Blob(parts,{type:'application/pdf'});
  await verifyRaster(blob,entries.length);
  return blob;
 }
 // Reread the bytes rather than trusting MIME and size. Bounded slices
 // avoid duplicating a potentially very large PDF in RAM.
 async function verifyRaster(blob,pages){
  validate(blob,pages);
  if(pages>MAX_PAGES||blob.size>MAX_PDF_BYTES)throw Error('Dimensione PDF fuori limite');
  const read=async(a,b)=>{
   if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<0||b<a||b>blob.size||b-a>16384)
    throw Error('Struttura PDF non valida');
   return String.fromCharCode(...new Uint8Array(await blob.slice(a,b).arrayBuffer()));
  };
  if(!(await read(0,8)).startsWith('%PDF-1.4'))throw Error('Intestazione PDF non valida');
  const tail=await read(Math.max(0,blob.size-16384),blob.size);
  const end=tail.match(/startxref\n(\d+)\n%%EOF\n$/);
  if(!end)throw Error('Chiusura PDF incompleta');
  const xref=Number(end[1]),total=3+pages*3;
  const table=(await read(xref,blob.size)).split('\n');
  if(table[0]!=='xref'||table[1]!=='0 '+total||table[2]!=='0000000000 65535 f ')
   throw Error('Indice PDF non valido');
  const offsets=[0];
  for(let i=1;i<total;i++){
   const line=table[2+i],m=line?.match(/^(\d{10}) 00000 n $/);
   if(!m)throw Error('Riferimento PDF mancante');
   const p=Number(m[1]);
   if(p<=offsets[i-1]||p>=xref)throw Error('Riferimento PDF fuori posizione');
   offsets.push(p);
   if(!(await read(p,Math.min(p+32,xref))).startsWith(i+' 0 obj\n'))
    throw Error('Oggetto PDF mancante');
  }
  const root=await read(offsets[1],offsets[2]);
  const pageTree=await read(offsets[2],offsets[3]);
  const ids=Array.from({length:pages},(_,i)=>3+3*i);
  if(!root.includes('/Type /Catalog /Pages 2 0 R')||
   !pageTree.includes('/Kids ['+ids.map(i=>i+' 0 R').join(' ')+'] /Count '+pages+' >>'))
   throw Error('Numero di pagine PDF non corrispondente');
  for(const id of ids){
   const page=await read(offsets[id],offsets[id+1]);
   const image=await read(offsets[id+1],Math.min(offsets[id+1]+512,offsets[id+2]));
   const head=image.slice(0,image.indexOf('\nstream\n'));
   const m=head.match(/\/Length (\d+) >>$/);
   const length=Number(m?.[1]),begin=offsets[id+1]+head.length+8;
   if(!page.includes('/Type /Page /Parent 2 0 R')||
      !page.includes('/Contents '+(id+2)+' 0 R')||
      !head.includes('/Subtype /Image')||!Number.isSafeInteger(length)||length<128||
      begin+length+18!==offsets[id+2])
    throw Error('Pagina o immagine PDF incompleta');
   const first=await read(begin,begin+2),last=await read(begin+length-2,begin+length);
   if(first.charCodeAt(0)!==255||first.charCodeAt(1)!==216||
      last.charCodeAt(0)!==255||last.charCodeAt(1)!==217||
      await read(begin+length,offsets[id+2])!=='\nendstream\nendobj\n')
    throw Error('Immagine PDF troncata');
   const command=await read(offsets[id+2],id+3<total?offsets[id+3]:xref);
   if(!command.includes(' Do Q\nendstream\nendobj\n'))throw Error('Contenuto pagina PDF mancante');
  }
  return blob;
 }
 function validate(blob,pages){if(!(blob instanceof Blob)||blob.size<250||blob.type!=='application/pdf'||!Number.isInteger(pages)||pages<1)throw Error('PDF non valido: esportazione interrotta');return blob}
 function filename(entries){
  // A version-stamped filename makes it impossible to confuse a newly
  // generated 6-card PDF with an older Downloads copy.
  if((entries||[]).length===6&&(entries||[]).every(e=>e.threeUp))return 'DocFix-1.9.34-6-tessere.pdf';
  const sources=[...new Set((entries||[]).map(e=>String(e?.source||'').trim()).filter(Boolean))];
  if(sources.length!==1)return 'documenti-docfix.pdf';
  const raw=sources[0].replace(/\.[^.]+$/,'').normalize('NFKC').replace(/[\\/:*?"<>|\x00-\x1F\x7F]/g,' ').replace(/\s+/g,' ').trim().replace(/^[.\s-]+/,'').slice(0,72)||'documento';
  return `${raw}-docfix.pdf`;
 }
 window.DocFixGroup5=Object.freeze({create,layout,validate,verifyRaster,filename,jpegInfo,version:'5.3-raster-structure-validation'});
})();