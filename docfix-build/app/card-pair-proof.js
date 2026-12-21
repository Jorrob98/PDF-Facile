/* DocFix 1.9.32 — independent four-corner verification for two-card photos.
 * A detector saying "two rectangles" proves neither card is complete.
 * This gate runs ONLY in precision mode. Compatibility mode is untouched.
 * No original pixels, personal data, OCR output or filenames are persisted.
 */
(()=>{'use strict';
const distance=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);
const bbox=q=>({x0:Math.min(...q.map(p=>p.x)),x1:Math.max(...q.map(p=>p.x)),
 y0:Math.min(...q.map(p=>p.y)),y1:Math.max(...q.map(p=>p.y))});
const rectArea=b=>(b.x1-b.x0)*(b.y1-b.y0);
function geometry(source,candidates){
 const scan=window.DocFixScanner;
 if(!scan||!source?.width||!source?.height||
    !Array.isArray(candidates)||candidates.length!==2)return {ok:false,reason:'numero tessere incerto'};
 const boxes=[];
 for(const c of candidates){
  const q=c?.quad;
  if(!scan.validQuad(q))return {ok:false,reason:'angoli non validi'};
  const lengths=q.map((p,i)=>distance(
   {x:p.x*source.width,y:p.y*source.height},
   {x:q[(i+1)%4].x*source.width,y:q[(i+1)%4].y*source.height}));
  if(lengths.some(x=>!Number.isFinite(x)||x<28))return {ok:false,reason:'dimensioni minime'};
  const long=Math.max(lengths[0]+lengths[2],lengths[1]+lengths[3]);
  const short=Math.min(lengths[0]+lengths[2],lengths[1]+lengths[3]);
  if(long/Math.max(1,short)<1.32||long/Math.max(1,short)>2.05)
   return {ok:false,reason:'proporzioni non compatibili'};
  const b=bbox(q),a=rectArea(b);
  if(a<.022||a>.55)return {ok:false,reason:'area del documento sospetta'};
  boxes.push(b);
 }
 const i={x0:Math.max(boxes[0].x0,boxes[1].x0),x1:Math.min(boxes[0].x1,boxes[1].x1),
   y0:Math.max(boxes[0].y0,boxes[1].y0),y1:Math.min(boxes[0].y1,boxes[1].y1)};
 const overlap=Math.max(0,i.x1-i.x0)*Math.max(0,i.y1-i.y0);
 if(overlap/Math.max(.00001,Math.min(rectArea(boxes[0]),rectArea(boxes[1])))>.12)
  return {ok:false,reason:'rettangoli sovrapposti'};
 const areaRatio=Math.max(rectArea(boxes[0]),rectArea(boxes[1]))/
    Math.min(rectArea(boxes[0]),rectArea(boxes[1]));
 if(areaRatio>2.25)return {ok:false,reason:'dimensioni tra tessere incoerenti'};
 return {ok:true};
}
// Partial approval has stronger requirements than the established full-pair
// path. A provisional detector flag cannot count as proof.
function partialCards(original,candidates,result){
 if(result.filter(Boolean).length!==1)return null;
 const i=result.findIndex(Boolean),verified=result[i],before=bbox(candidates[i].quad),after=bbox(verified.quad);
 const ai=rectArea(before),bi=rectArea(after),other=bbox(candidates[1-i].quad),p=verified.pairAuditSupport;
 const intersection=(a,b)=>Math.max(0,Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0))*Math.max(0,Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0));
 if(!Number.isFinite(bi)||bi<ai*.82||bi>ai*1.20||intersection(before,after)/Math.max(ai,bi)<.80||
  intersection(after,other)>1e-8||p?.sidesOk!==4||!Array.isArray(p.coverage)||p.coverage.length!==4||
  Array.from(p.coverage).some(v=>!Number.isFinite(v)||v<.83||v>1)||!Number.isFinite(p.strength)||p.strength<32||
  !Number.isFinite(p.areaChange)||p.areaChange<.94||p.areaChange>1.10)return null;
 const cards=candidates.map((c,j)=>j===i?verified:{...c,physicallyVerified:false});
 if(!geometry(original,cards).ok)return null;
 return cards.map(c=>{const {pairAuditSupport,...out}=c;return out;});
}
function verify(original,candidates){
 const scan=window.DocFixScanner,audit=window.DocFixQuadAudit;
 const shape=geometry(original,candidates);
 if(!shape.ok)return {verified:false,reason:shape.reason};
 if(!audit?.inspectCanvas)return {verified:false,reason:'controllo bordi indisponibile'};
 let sample=null;
 try{
  sample=scan.resize(original,880);
  const result=candidates.map(c=>{
   const test=audit.inspectCanvas(sample,c.quad,{format:'card'});
   if(test?.verified===true&&test.support?.sidesOk===4&&scan.validQuad(test.quad))
    return {...c,quad:test.quad,physicallyVerified:true,
     confidence:Math.min(1,Math.max(c.confidence||0,test.confidence||0)),
     pairAuditSupport:test.support,method:'two-cards / 4 physical edges'};
   // Full-frame audit can miss a small card. Retry on a dedicated ROI at
   // higher effective resolution, but ONLY with four independent edges.
   // A colour match or an approximate location never counts as proof.
   const restored=window.DocFixOnePass?.detect?.(original,c.quad,
    {auditEnabled:true,format:'card'})||null;
   if(!restored?.physicallyVerified||restored.support?.sidesOk!==4||
      !scan.validQuad(restored.quad))return null;
   const before=bbox(c.quad),after=bbox(restored.quad);
   const ai=rectArea(before),bi=rectArea(after);
   const overlap=Math.max(0,Math.min(before.x1,after.x1)-Math.max(before.x0,after.x0))*
    Math.max(0,Math.min(before.y1,after.y1)-Math.max(before.y0,after.y0));
   const center={x:(after.x0+after.x1)/2,y:(after.y0+after.y1)/2};
   if(bi<ai*.13||bi>ai*1.5||overlap/Math.max(.00001,bi)<.80||
      center.x<before.x0-.025||center.x>before.x1+.025||
      center.y<before.y0-.025||center.y>before.y1+.025)return null;
   return {...c,quad:restored.quad,physicallyVerified:true,
    confidence:Math.min(1,Math.max(c.confidence||0,restored.confidence||0)),
    pairAuditSupport:restored.support,method:'two-cards / ROI with 4 physical edges'};
  });
  if(result.some(x=>!x)){
   const partial=partialCards(original,candidates,result);
   return {verified:false,...(partial?{partialCards:partial}:{}),reason:partial?'una tessera verificata, l’altra da controllare':'almeno una tessera senza quattro bordi confermati'};
  }
  const final=geometry(original,result);
  if(!final.ok)return {verified:false,reason:'bordi rifiniti non coerenti: '+final.reason};
  return {verified:true,cards:result.map(c=>{const {pairAuditSupport,...out}=c;return out;}),reason:'due perimetri fisici indipendenti'};
 }catch(err){
  console.warn('DocFix: verifica geometria coppia non applicata',err);
  return {verified:false,reason:'controllo geometrico non riuscito'};
 }finally{if(sample&&sample!==original)sample.width=sample.height=1;}
}
// Conservative recovery of already separated two-card previews.
// Two different source resolutions must agree. Neither segmentation,
// a printed-rim suggestion nor an inferred missing edge is proof.
function verifyProtected(original,candidates){
 const scan=window.DocFixScanner,audit=window.DocFixQuadAudit;
 if(!audit?.inspectCanvas||!geometry(original,candidates).ok||
    Math.max(original.width,original.height)<1350)return null;
 const scratch=new Set();
 const boundsIntersect=(a,b)=>Math.max(0,Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0))*Math.max(0,Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0));
 const strong=p=>p?.verified===true&&!p.reviewOnly&&!p.printedRim&&scan.validQuad(p.quad)&&p.support?.sidesOk===4&&
  Array.isArray(p.support.coverage)&&p.support.coverage.length===4&&Array.from(p.support.coverage).every(v=>Number.isFinite(v)&&v>=.83&&v<=1)&&
  Number.isFinite(p.support.strength)&&p.support.strength>=32&&Number.isFinite(p.support.areaChange)&&p.support.areaChange>=.94&&p.support.areaChange<=1.10&&
  Number.isFinite(p.confidence)&&p.confidence>=.90&&p.confidence<=1;
 const close=(a,b,tolerance)=>{
  const box=bbox(a),size=Math.min((box.x1-box.x0)*original.width,(box.y1-box.y0)*original.height);
  return size>0&&a.every((p,i)=>Math.hypot((p.x-b[i].x)*original.width,(p.y-b[i].y)*original.height)<=size*tolerance);
 };
 try{
  const first=scan.resize(original,880);
  if(!first||!first.width||!first.height)return null;
  if(first!==original)scratch.add(first);
  const a=candidates.map(c=>audit.inspectCanvas(first,c.quad,{format:'card'}));
  if(!a.some(strong))return null;
  const second=scan.resize(original,1400);
  if(!second||!second.width||!second.height||second===first||Math.max(second.width,second.height)<=Math.max(first.width,first.height)*1.25)return null;
  if(second!==original)scratch.add(second);
  const proposed=candidates.map((c,i)=>{
   if(!strong(a[i]))return null;
   const b=audit.inspectCanvas(second,c.quad,{format:'card'});
   if(!strong(b)||!close(c.quad,a[i].quad,.085)||!close(c.quad,b.quad,.085)||!close(a[i].quad,b.quad,.025))return null;
   if(boundsIntersect(bbox(b.quad),bbox(candidates[1-i].quad))>1e-8)return null;
   return {...c,quad:b.quad,physicallyVerified:true,confidence:Math.min(a[i].confidence,b.confidence),method:'two-cards / original two-scale audit'};
  });
  const result=candidates.map((c,i)=>proposed[i]||{...c,physicallyVerified:false});
  if(!proposed.some(Boolean)||!geometry(original,result).ok||boundsIntersect(bbox(result[0].quad),bbox(result[1].quad))>1e-8)return null;
  return result;
 }catch{return null;}
 finally{for(const c of scratch)c.width=c.height=1;}
}
window.DocFixPairProof=Object.freeze({verify,verifyProtected,geometry,version:'1.9.32'});
})();