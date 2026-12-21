/* DocFix 1.9.67 — offline vision supervisor V1.
 * Neural inference locates a candidate, never proves document identity/count.
 * Compare independently generated seeds on untouched source pixels.
 * No cloud, storage, OCR logging, automatic approval or page-count change.
 */
(()=>{'use strict';
 const area=q=>Math.abs(q.reduce((s,p,i)=>s+p.x*q[(i+1)%4].y-p.y*q[(i+1)%4].x,0))/2;
 const order=q=>window.DocFixNeuralEdges?.orderPoints?.(q)||null;
 // Unknown overlap is not zero overlap. Veto malformed, unavailable or
 // inconsistent measurements both for matching and for disjointness.
 const invalidOverlap=Object.freeze({iou:0,contain:NaN});
 function polygon(a,b){
  try{
   const p=window.DocFixOpenCV?.overlap?.(a,b),eps=1e-8;
   if(!Number.isFinite(p?.iou)||!Number.isFinite(p?.contain)||p.iou<0||p.contain<0||
      p.iou>1+eps||p.contain>1+eps||p.iou>p.contain+eps)return invalidOverlap;
   return {iou:Math.min(1,p.iou),contain:Math.min(1,p.contain)};
  }catch{return invalidOverlap;}
 }
 const dist=(a,b,w,h)=>Math.hypot((a.x-b.x)*w,(a.y-b.y)*h);
 const shortest=(q,w,h)=>Math.min(...q.map((p,i)=>dist(p,q[(i+1)%4],w,h)));
 function safe(q){
  if(!Array.isArray(q)||q.length!==4||!Array.from(q).every(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=.006&&p.x<=.994&&p.y>=.006&&p.y<=.994))return false;
  // Overlap requires a consistently wound convex quadrilateral.
  return q.every((p,i)=>{const a=q[(i+1)%4],b=q[(i+2)%4];return (a.x-p.x)*(b.y-a.y)-(a.y-p.y)*(b.x-a.x)>1e-7;});
 }
 const validSize=(w,h)=>Number.isFinite(w)&&Number.isFinite(h)&&w>=65&&h>=65;
 // A missing list, duplicate method or unrecognised family is not consensus.
 const contourEvidence=c=>safe(c?.quad)&&Array.isArray(c.methods)&&new Set(c.methods.filter(m=>['gradient','luminance','chromatic'].includes(m))).size>=2;
 function cyclicAlign(q,reference,w,h){
  let best=null,score=Infinity;
  for(let i=0;i<4;i++){const p=q.slice(i).concat(q.slice(0,i)),cost=p.reduce((s,z,j)=>s+dist(z,reference[j],w,h)**2,0);
   if(cost<score){best=p;score=cost;}}
  return best;
 }
 function compatible(a,b,w,h){
  if(!validSize(w,h)||!safe(a)||!safe(b)||shortest(a,w,h)<65||shortest(b,w,h)<65)return false;
  const ratio=area(b)/area(a);
  return ratio>=.78&&ratio<=1.26&&polygon(a,b).iou>=.76;
 }
 function strong(a){
  return (a?.verified===true||a?.reviewOnly===true&&a?.printedRim===true)&&safe(a.quad)&&a.support?.sidesOk===4&&
   Array.isArray(a.support.coverage)&&a.support.coverage.length===4&&
   Array.from(a.support.coverage).every(n=>Number.isFinite(n)&&n>=.74&&n<=1)&&Number.isFinite(a.support.strength)&&a.support.strength>=28;
 }
 // Pure decision: two independent seeds must converge to the same external
 // quadrilateral. Confidence is not an approval criterion.
 function choose(rough,neural,a,b,w,h){
  if(!compatible(rough,neural,w,h)||!strong(a)||!strong(b))return null;
  if(!compatible(rough,a.quad,w,h)||!compatible(neural,b.quad,w,h))return null;
  const short=Math.min(shortest(a.quad,w,h),shortest(b.quad,w,h));
  const tolerance=Math.max(2.5,Math.min(11,short*.018));
  const aligned=cyclicAlign(b.quad,a.quad,w,h);
  if(polygon(a.quad,aligned).iou<.91||
   Math.max(...a.quad.map((p,i)=>dist(p,aligned[i],w,h)))>tolerance)return null;
  const score=x=>Math.min(...x.support.coverage)*100+x.support.strength*.15;
  const selected=score(a)>=score(b)?a.quad:aligned;
  // Small outward pixel margin; never manufacture content beyond the frame.
  const c=selected.reduce((s,p)=>({x:s.x+p.x/4,y:s.y+p.y/4}),{x:0,y:0});
  const f=1+Math.min(.012,2/short);
  const q=selected.map(p=>({x:c.x+(p.x-c.x)*f,y:c.y+(p.y-c.y)*f}));
  if(!safe(q)||!compatible(rough,q,w,h)||!compatible(neural,q,w,h))return null;
  return {quad:q,matchedSides:4,independent:true,needsReview:true,physicallyVerified:false,
   localOnly:true,agreement:true,method:'vision-supervisor-neural+geometry+source-audit'};
 }
 function auditSeeds(source,rough,neural){
  const w=source.width,h=source.height,all=[...rough,...neural];
  const l=Math.min(...all.map(p=>p.x)),r=Math.max(...all.map(p=>p.x)),t=Math.min(...all.map(p=>p.y)),b=Math.max(...all.map(p=>p.y));
  const x0=Math.max(0,Math.floor((l-(r-l)*.18)*w)),x1=Math.min(w,Math.ceil((r+(r-l)*.18)*w)),
   y0=Math.max(0,Math.floor((t-(b-t)*.18)*h)),y1=Math.min(h,Math.ceil((b+(b-t)*.18)*h));
  const sw=x1-x0,sh=y1-y0,s=Math.min(1,1100/Math.max(sw,sh));
  if(Math.min(sw,sh)<65)return null;
  const c=document.createElement('canvas');c.width=Math.round(sw*s);c.height=Math.round(sh*s);
  try{
   const g=c.getContext('2d',{alpha:false,willReadFrequently:true});g.drawImage(source,x0,y0,sw,sh,0,0,c.width,c.height);
   const rgba=g.getImageData(0,0,c.width,c.height).data;
   const audit=q=>{
    const local=q.map(p=>({x:(p.x*w-x0)/sw,y:(p.y*h-y0)/sh}));
    const found=window.DocFixQuadAudit?.inspectRGBA?.(rgba,c.width,c.height,local,{format:'card',reviewPrintedRim:true});
    return (found?.verified===true||found?.reviewOnly===true&&found?.printedRim===true)?{...found,quad:found.quad.map(p=>({x:(p.x*sw+x0)/w,y:(p.y*sh+y0)/h}))}:null;
   };
   return choose(rough,neural,audit(rough),audit(neural),w,h);
  }finally{c.width=c.height=1;}
 }
 // Align the replacement to the legacy corner order, preserving the
 // document's existing rotation convention. Never reorder output pages.
 function align(q,reference,w,h){
  if(!reference)return q;
  let best=null,score=Infinity;
  for(const a of [q,q.slice().reverse()])for(let i=0;i<4;i++){
   const p=a.slice(i).concat(a.slice(0,i)),cost=p.reduce((s,z,j)=>s+dist(z,reference[j],w,h),0);
   if(cost<score){best=p;score=cost;}
  }
  return best;
 }
 async function propose(source,rough=null,{format='card',allowProvisionalFallback=false}={}){
  if(format!=='card'||!validSize(source?.width,source?.height))return null;
  try{
   const originalSeed=rough?order(rough):null;
   if(rough&&!safe(originalSeed)&&!allowProvisionalFallback)return null;
   // The single-quad model cannot prove how many documents are present.
   // Whole-frame inference is accepted only with one independent contour
   // consensus group; for multiple groups use a separate bounded ROI.
   let seed=originalSeed;
   // In a pre-existing, explicitly review-only preview path, retain the
   // original model suggestion when the new supervisor abstains. Never
   // promote it, and never let it authorize count changes or auto export.
   const n=await window.DocFixNeuralEdges?.propose?.(source,rough||null,{format});
   const fallback=()=>allowProvisionalFallback&&n?.quad&&window.DocFixNeuralEdges?.validQuad?.(n.quad,'card',source.width,source.height)
    ?{...n,independent:false,matchedSides:0,agreement:false,needsReview:true,physicallyVerified:false,
     method:'vision-neural-only-review'}:null;
   const neural=order(n?.quad);if(!safe(neural)||rough&&!safe(seed))return fallback();
   if(!seed){
    const group=await window.DocFixOpenCV?.detect?.(source);
    if(!Array.isArray(group)||group.length!==1||!contourEvidence(group[0]))return fallback();
    seed=order(group[0].quad);
   }
   if(!compatible(seed,neural,source.width,source.height))return fallback();
   const result=auditSeeds(source,seed,neural);
   if(!result)return fallback();
   return {...result,quad:align(result.quad,rough,source.width,source.height),
    confidence:Math.min(.75,Number(n.confidence)||.65)};
  }catch(error){return null;}
 }
 // V2: one-to-one matching of independent group proposals. A model
 // predicting one quadrilateral is run separately for each bounded ROI;
 // this is not a trained multi-instance segmentation model.
 function matchGroups(a,b,w,h){
  if(!validSize(w,h)||!Array.isArray(a)||!Array.isArray(b)||a.length!==b.length||a.length<2||a.length>10)return null;
  if(Array.from(a).some(x=>!safe(x?.quad))||Array.from(b).some(x=>!safe(x?.quad)))return null;
  const disjoint=g=>g.every((x,i)=>g.every((y,j)=>i===j||polygon(x.quad,y.quad).contain<=.025));
  if(!disjoint(a)||!disjoint(b))return null;
  const chosen=a.map(x=>b.map((y,i)=>({i,score:polygon(x.quad,y.quad).iou})).sort((u,v)=>v.score-u.score)[0]);
  if(chosen.some(x=>x.score<.68)||new Set(chosen.map(x=>x.i)).size!==a.length)return null;
  if(chosen.some((x,i)=>!compatible(a[i].quad,b[x.i].quad,w,h)))return null;
  return chosen.map((x,i)=>({geometry:a[i],region:b[x.i]}));
 }
 // Global contours may miss a pale card because they use image-wide
 // thresholds. A bounded source ROI has its own contrast and geometry.
 // No synthesized pixels, and no new page unless the existing region
 // detector already proposed it. Independent contour check is mandatory.
 async function regionalContour(source,region,reviewOnly=false){
  const q=region?.quad;if(!safe(q))return null;
  const w=source.width,h=source.height,l=Math.min(...q.map(p=>p.x)),r=Math.max(...q.map(p=>p.x)),t=Math.min(...q.map(p=>p.y)),b=Math.max(...q.map(p=>p.y));
  const x0=Math.max(0,Math.floor((l-(r-l)*.23)*w)),x1=Math.min(w,Math.ceil((r+(r-l)*.23)*w)),
   y0=Math.max(0,Math.floor((t-(b-t)*.23)*h)),y1=Math.min(h,Math.ceil((b+(b-t)*.23)*h));
  const sw=x1-x0,sh=y1-y0,s=Math.min(1,1000/Math.max(sw,sh));
  if(Math.min(sw,sh)<100)return null;
  const c=document.createElement('canvas');c.width=Math.round(sw*s);c.height=Math.round(sh*s);
  try{
   const g=c.getContext('2d',{alpha:false,willReadFrequently:true});g.drawImage(source,x0,y0,sw,sh,0,0,c.width,c.height);
   const candidates=await window.DocFixOpenCV?.detect?.(c)||[];
   if(!Array.isArray(candidates)||candidates.length!==1||!contourEvidence(candidates[0]))return null;
   const candidate={...candidates[0],quad:candidates[0].quad.map(p=>({x:(p.x*sw+x0)/w,y:(p.y*sh+y0)/h}))};
   return (compatible(q,candidate.quad,w,h)||reviewOnly&&safe(candidate.quad)&&polygon(q,candidate.quad).contain>=.95)?candidate:null;
  }finally{c.width=c.height=1;}
 }
 // A review-only fallback for four to ten documents. Two independently
 // located sets must cover every region, with no extras or overlaps.
 // OpenCV contours have already passed a source-pixel edge audit, but
 // absence of neural consensus MUST NOT grant automatic export approval.
 function provisionalDenseGroup(contours,regions,w,h){
  if(!validSize(w,h)||!Array.isArray(contours)||!Array.isArray(regions)||regions.length<4||regions.length>10||contours.length!==regions.length)return null;
  if(Array.from(contours).some(c=>!contourEvidence(c)||shortest(c.quad,w,h)<65))return null;
  if(Array.from(regions).some(r=>!safe(r?.quad)||!Array.isArray(r.methods)||!r.methods.includes('independent-regions')||!r.methods.includes('consensus')))return null;
  const disjoint=g=>g.every((a,i)=>g.every((b,j)=>i===j||polygon(a.quad,b.quad).contain<=.005));
  if(!disjoint(contours)||!disjoint(regions))return null;
  function bounds(q){const x=Math.min(...q.map(p=>p.x)),y=Math.min(...q.map(p=>p.y)),r=Math.max(...q.map(p=>p.x)),b=Math.max(...q.map(p=>p.y));return [{x,y},{x:r,y},{x:r,y:b},{x,y:b}];}
  function regionMatch(r,q){
   const p=polygon(r,q),ratio=area(q)/area(r);
   if(p.iou>=.70&&p.contain>=.95&&ratio>=.70&&ratio<=1.20)return true;
   // An axis-aligned region is only a location hypothesis, not a physical
   // quadrilateral. Require actual containment and a tight envelope.
   const env=bounds(q),ep=polygon(r,env),fill=area(q)/area(env);
   const lengths=q.map((p,i)=>dist(p,q[(i+1)%4],w,h));
   const shape=Math.max((lengths[0]+lengths[2])/(lengths[1]+lengths[3]),(lengths[1]+lengths[3])/(lengths[0]+lengths[2]));
   return shape>=1.34&&shape<=1.98&&fill>=.44&&fill<.90&&p.contain>=.97&&ep.iou>=.74&&ep.contain>=.95&&area(env)/area(r)>=.74&&area(env)/area(r)<=1.12&&polygon(r,bounds(r)).iou>=.995;
  }
  const used=new Set(),out=[];
  for(const r of regions){
   const matches=contours.map((c,i)=>({c,i})).filter(({c})=>regionMatch(r.quad,c.quad));
   if(matches.length!==1||used.has(matches[0].i))return null;
   used.add(matches[0].i);
   const c=matches[0].c;
   // Preserve the outer detector's complete perimeter plus a small
   // outward margin. Leave geometry and orientation for human review.
   const center=c.quad.reduce((s,p)=>({x:s.x+p.x/4,y:s.y+p.y/4}),{x:0,y:0});
   const q=c.quad.map(p=>({x:center.x+(p.x-center.x)*1.018,y:center.y+(p.y-center.y)*1.018}));
   if(!safe(q)||!regionMatch(r.quad,q))return null;
   out.push({quad:q,method:'dense-texture-contour-review',denseReviewOnly:true,agreement:false,independent:false,matchedSides:0,needsReview:true,physicallyVerified:false,confidence:.65});
  }
  return disjoint(out)?out:null;
 }
 // Independent source-pixel diagnostic. Never grants automatic export.
 function auditDenseReview(source,group){
  if(!validSize(source?.width,source?.height)||!Array.isArray(group)||group.length<4||group.length>10||Array.from(group).some(c=>!c?.denseReviewOnly||!safe(c.quad)))return null;
  const w=source.width,h=source.height,inspect=window.DocFixQuadAudit?.inspectRGBA;
  if(typeof inspect!=='function')return null;
  const proofs=[];
  for(const c of group){
   let scratch=null,proof=null;
   try{
    const q=c.quad,l=Math.min(...q.map(p=>p.x)),r=Math.max(...q.map(p=>p.x)),t=Math.min(...q.map(p=>p.y)),b=Math.max(...q.map(p=>p.y));
    const x0=Math.max(0,Math.floor((l-(r-l)*.18)*w)),x1=Math.min(w,Math.ceil((r+(r-l)*.18)*w)),y0=Math.max(0,Math.floor((t-(b-t)*.18)*h)),y1=Math.min(h,Math.ceil((b+(b-t)*.18)*h));
    const sw=x1-x0,sh=y1-y0,s=Math.min(1,1000/Math.max(sw,sh));
    if(Math.min(sw,sh)<100){proofs.push(null);continue;}
    scratch=document.createElement('canvas');scratch.width=Math.round(sw*s);scratch.height=Math.round(sh*s);
    const g=scratch.getContext('2d',{alpha:false,willReadFrequently:true});g.drawImage(source,x0,y0,sw,sh,0,0,scratch.width,scratch.height);
    const local=q.map(p=>({x:(p.x*w-x0)/sw,y:(p.y*h-y0)/sh}));
    const found=inspect(g.getImageData(0,0,scratch.width,scratch.height).data,scratch.width,scratch.height,local,{format:'card'}),p=found?.support;
    if(found?.verified===true&&p?.sidesOk===4&&Array.isArray(p.coverage)&&p.coverage.length===4&&Array.from(p.coverage).every(x=>Number.isFinite(x)&&x>=.83&&x<=1)&&Number.isFinite(p.strength)&&p.strength>=32&&Number.isFinite(p.areaChange)&&p.areaChange>=.94&&p.areaChange<=1.10&&safe(found.quad)){
     const mapped=found.quad.map(p=>({x:(p.x*sw+x0)/w,y:(p.y*sh+y0)/h}));
     if(compatible(q,mapped,w,h)&&mapped.every(z=>q.every((a,i)=>{const b=q[(i+1)%4];return (b.x-a.x)*(z.y-a.y)-(b.y-a.y)*(z.x-a.x)>=-1e-8;})))proof={sides:4,coverage:p.coverage.slice(),strength:p.strength};
    }
   }catch{}finally{if(scratch)scratch.width=scratch.height=1;}
   proofs.push(proof);
  }
  return proofs;
 }
 async function proposeGroup(source,regions,{allowDenseProvisional=false}={}){
  if(!validSize(source?.width,source?.height)||!Array.isArray(regions)||regions.length<2||regions.length>10||Array.from(regions).some(r=>!safe(r?.quad)))return null;
  try{
   // OpenCV independently observes outer contours, region engine uses
   // texture/ink and backdrop. Neither a count vote nor repeated thresholds
   // alone are sufficient. Require neural + source-pixel support per ROI.
   const contours=await window.DocFixOpenCV?.detect?.(source)||[];
   // Do not discard invalid global candidates and silently retry selected ROIs.
   if(!Array.isArray(contours)||Array.from(contours).some(c=>!contourEvidence(c)))return null;
   let provisional=allowDenseProvisional?provisionalDenseGroup(contours,regions,source.width,source.height):null;
   let pairs=matchGroups(contours,regions,source.width,source.height);
   if(!pairs){
    // If a valid global group is contradictory, do not cherry-pick ROIs.
    if(contours.length>=2)return provisional;
    const local=[];
    const denseRetry=allowDenseProvisional&&regions.length>=4;
    for(const region of regions){const c=await regionalContour(source,region,denseRetry);if(!c)return null;local.push(c);}
    // A lone global contour must be accounted for, never silently dropped.
    if(contours.length===1&&!local.some(c=>polygon(c.quad,contours[0].quad).iou>=.76))return null;
    if(denseRetry)provisional=provisionalDenseGroup(local,regions,source.width,source.height);
    pairs=matchGroups(local,regions,source.width,source.height);
   }
   if(!pairs)return provisional;
   const result=[];
   for(const p of pairs){
    const refined=await propose(source,p.geometry.quad,{format:'card'});
    if(!refined?.agreement||!compatible(p.region.quad,refined.quad,source.width,source.height))return provisional;
    result.push({...refined,quad:order(refined.quad),needsReview:true,physicallyVerified:false});
   }
   if(result.some((x,i)=>result.some((y,j)=>i!==j&&!(polygon(x.quad,y.quad).contain<=.025))))return provisional;
   return result.sort((a,b)=>Math.abs(a.quad[0].y-b.quad[0].y)>.12?a.quad[0].y-b.quad[0].y:a.quad[0].x-b.quad[0].x);
  }catch{return null;}
 }
 window.DocFixVisionSupervisor=Object.freeze({propose,choose,compatible,align,matchGroups,proposeGroup,auditDenseReview,version:'vision-v3-offline'});
})();
