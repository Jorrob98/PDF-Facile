'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'app/index.html'),'utf8');
const i=src.indexOf('async function normalizeRaster('),j=src.indexOf('function quadBounds(',i);assert.ok(i>=0&&j>i);
const factory=new Function('preserveFullA4Page','photoNormalize','qualityAudit','window','rotate','portraitCieTurn','inferTextOrientation','textLines',src.slice(i,j)+';return normalizeRaster;');
async function scenario(opts={}){
 const original={width:1600,height:1000},crop={width:1400,height:850},owned=[crop];
 let n=0;
 const rotate=(c,angle)=>{if(!angle)return c;const out={width:c.height,height:c.width};owned.push(out);return out;};
 const fn=factory(()=>opts.full?{processed:original}:null,async()=>({processed:opts.alias?original:crop,previewOnly:!!opts.preview,cardLikely:true,how:'fixture',review:false,overPaper:!!opts.overPaper,physicallyVerified:true}),
 ()=>{if(opts.fail)throw Error('fixture audit');return {review:false,issues:[],metrics:{}};},
 {DocFixGroup2:{recognizeMRZOrientation:()=>{n++;return opts.restore?{trustworthy:n===1,angle:180}:{trustworthy:!!opts.mrz,angle:90};}},DocFixLicenceFinish:{isLicenceMaterial:()=>!!opts.licence,correct:()=>{const out={width:900,height:600};owned.push(out);return {applied:true,verified:true,canvas:out,angle:1};}}},
 rotate,()=>opts.visual?90:0,async()=>({trustworthy:true,angle:90}),()=>({vertical:false}));
 let result,error;try{result=await fn(original);}catch(e){error=e;}
 return {original,crop,owned,result,error};
}
(async()=>{
 for(const opts of [{},{mrz:true},{restore:true},{licence:true},{visual:true,overPaper:true},{preview:true},{alias:true},{fail:true}]){
  const r=await scenario(opts);assert.equal(r.original.width,1600);assert.equal(r.original.height,1000);assert.equal(!!r.error,!!opts.fail);
  if(r.result)assert.ok(r.result.processed.width>1&&r.result.processed.height>1);
  if(!opts.alias)for(const c of r.owned)if(c!==r.result?.processed){assert.equal(c.width,1);assert.equal(c.height,1);}
 }
 const full=await scenario({full:true});assert.equal(full.result.processed,full.original);
 console.log('PASS normalization ownership: MRZ/OSD, original fallback, licence finish, provisional preview and failure');
})().catch(error=>{console.error(error);process.exitCode=1;});
