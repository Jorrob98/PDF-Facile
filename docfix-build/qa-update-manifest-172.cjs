'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const {parseRelease,parseChecksum}=require('./app/update-manifest.cjs');
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const body=Buffer.from('anonymous executable fixture'),hash=digest(body),exeName='DocFix_Aggiornamento_1.9.exe',shaName='DocFix_Aggiornamento_1.9.sha256',checksum=Buffer.from(hash+'  '+exeName+'\r\n');
const asset=(name,bytes)=>({name,state:'uploaded',size:bytes.length,browser_download_url:'https://github.com/Jorrob98/PDF-Facile/releases/download/v1.9.72/'+name,digest:'sha256:'+digest(bytes)});
const fixture=()=>({draft:false,prerelease:false,tag_name:'v1.9.72',assets:[asset(exeName,body),asset(shaName,checksum)]});
const limit=220*1024*1024;
let n=0;const good=parseRelease(fixture(),limit);assert.equal(parseChecksum(checksum,good),hash);n++;
const edits=[d=>d.draft=true,d=>d.prerelease=true,d=>delete d.draft,d=>d.tag_name='v1.9.72-extra',d=>d.assets.push(d.assets[0]),d=>d.assets.pop(),d=>d.assets[0].size=limit+1,d=>d.assets[0].size='30',d=>d.assets[0].state='new',d=>d.assets[0].browser_download_url='https://evil.invalid/'+exeName,d=>d.assets[0].browser_download_url=d.assets[0].browser_download_url.replace('v1.9.72','v1.9.71'),d=>d.assets[1].size=4097,d=>d.assets[0].digest='md5:bad'];
for(const edit of edits){const d=fixture();edit(d);assert.throws(()=>parseRelease(d,limit));n++;}
for(const b of [Buffer.from('0'.repeat(64)+'  '+exeName+'\r\n'),Buffer.from(hash+'  other.exe\r\n'),Buffer.from(hash+'  '+exeName+'\r\nextra'),Buffer.alloc(checksum.length),checksum.subarray(0,15)]){assert.throws(()=>parseChecksum(b,good));n++;}
const old=fixture();delete old.assets[0].digest;delete old.assets[1].digest;assert.equal(parseChecksum(checksum,parseRelease(old,limit)),hash);n++;
const wrong=fixture();wrong.assets[0].digest='sha256:'+'0'.repeat(64);assert.throws(()=>parseChecksum(checksum,parseRelease(wrong,limit)),/discordante/);n++;
const legacy=parseRelease(old,limit);const foreign=Buffer.from(hash+'  '+exeName.replace('1.9','2.0')+'\r\n');assert.throws(()=>parseChecksum(foreign,legacy),/altro file/);n++;
console.log(JSON.stringify({pass:true,cases:n,scope:'release metadata and SHA-256, not Authenticode or network'}));
