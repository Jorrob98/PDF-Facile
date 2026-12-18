'use strict';
// A transformed image is another reading of the SAME image, not independent
// corroboration. Never use it to replace a primary reading or add a consensus vote.
function reviewLocalCandidate(primary,alternative){
 const norm=s=>typeof s==='string'?s.normalize('NFC').replace(/\s+/g,' ').trim():'';
 const p=norm(primary),a=norm(alternative);
 if(!a)return {text:p,alternative:null,review:false,status:'no-alternative',consensusVotes:0};
 if(a===p)return {text:p,alternative:null,review:false,status:'same-reading',consensusVotes:0};
 return {text:p,alternative:a,review:true,status:p?'conflicting-reading':'unverified-recovery',consensusVotes:0};
}
module.exports={reviewLocalCandidate};
