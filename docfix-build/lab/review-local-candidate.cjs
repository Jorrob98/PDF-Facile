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
module.exports={reviewLocalCandidate};
