'use strict';
// Validate the existing public release channel before requesting executable bytes.
const ORIGIN='https://github.com/Jorrob98/PDF-Facile/releases/download/';
const HEX=/^[a-f0-9]{64}$/i;
function parseRelease(data,limit){
 if(!data||data.draft!==false||data.prerelease!==false||!/^v\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(data.tag_name||'')||!Array.isArray(data.assets))throw Error('Versione aggiornamento non disponibile');
 const version=data.tag_name.slice(1),short=version.split('.').slice(0,2).join('.');
 const exeName='DocFix_Aggiornamento_'+short+'.exe',shaName='DocFix_Aggiornamento_'+short+'.sha256';
 const asset=(name,max)=>{
  const matches=data.assets.filter(a=>a&&a.name===name);
  if(matches.length!==1)throw Error('File aggiornamento mancanti o duplicati: '+name);
  const a=matches[0];
  if(a.state!=='uploaded'||!Number.isSafeInteger(a.size)||a.size<1||a.size>max||a.browser_download_url!==ORIGIN+data.tag_name+'/'+name)throw Error('Metadati aggiornamento non validi: '+name);
  if(a.digest!=null&&!/^sha256:[a-f0-9]{64}$/i.test(a.digest))throw Error('Digest GitHub non valido: '+name);
  return a;
 };
 const exe=asset(exeName,limit),sha=asset(shaName,4096);
 return {version,short,exeName,shaName,exeUrl:exe.browser_download_url,shaUrl:sha.browser_download_url,size:exe.size,shaSize:sha.size,digest:exe.digest?.slice(7).toLowerCase()||null,shaDigest:sha.digest?.slice(7).toLowerCase()||null,notes:String(data.body||'')};
}
function parseChecksum(raw,latest){
 const crypto=require('node:crypto');
 if(!Buffer.isBuffer(raw)||raw.length!==latest.shaSize||raw.length>4096)throw Error('Dimensione checksum aggiornamento non valida');
 if(latest.shaDigest&&crypto.createHash('sha256').update(raw).digest('hex')!==latest.shaDigest)throw Error('Digest del file checksum non valido');
 const fields=raw.toString('utf8').trim().split(/\s+/);
 if(fields.length!==2||!HEX.test(fields[0])||fields[1].replace(/^\*/,'')!==latest.exeName)throw Error('Checksum aggiornamento non valido o riferito a un altro file');
 const expected=fields[0].toLowerCase();
 if(latest.digest&&expected!==latest.digest)throw Error('Digest del pacchetto aggiornamento discordante');
 return expected;
}
module.exports={parseRelease,parseChecksum};
