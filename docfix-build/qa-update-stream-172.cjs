'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),crypto=require('node:crypto'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {streamVerified}=require('./app/update-download.cjs');
const size=44845852,chunk=Buffer.alloc(64*1024,0xa5),hash=crypto.createHash('sha256');
for(let remaining=size;remaining>0;remaining-=chunk.length)hash.update(chunk.subarray(0,Math.min(remaining,chunk.length)));
const expected=hash.digest('hex');
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'docfix-stream-172-')),destination=path.join(dir,'update.exe');
 const server=http.createServer((req,res)=>{
  res.writeHead(200,{'Content-Length':size});
  if(req.url==='/interrupted'){res.write(chunk);setTimeout(()=>res.destroy(),10);return;}
  let remaining=size;
  function send(){while(remaining>0){const block=chunk.subarray(0,Math.min(remaining,chunk.length));remaining-=block.length;if(!res.write(block)){res.once('drain',send);return;}}res.end();}send();
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const request=(u,o,cb)=>http.get({host:'127.0.0.1',port:server.address().port,path:u.pathname,headers:o.headers,signal:o.signal},cb);
 const opts={destination,size,expected,request};const checksum=async()=>{const h=crypto.createHash('sha256');const file=await fs.open(destination,'r');try{for await(const bytes of file.createReadStream({autoClose:false}))h.update(bytes);}finally{await file.close();}return h.digest('hex');};
 try{
  await fs.writeFile(destination,'old verified placeholder');let progress=[];const start=performance.now();
  const r=await streamVerified({...opts,url:'https://fixture.invalid/good',onProgress:(n,t)=>progress.push([n,t])});
  const elapsedMs=Math.round(performance.now()-start);assert.equal(r.size,size);assert.equal(r.sha256,expected);assert.equal(await checksum(),expected);assert.deepEqual(progress.at(-1),[size,size]);assert.ok(progress.every((p,i)=>!i||p[0]>=progress[i-1][0]));
  await assert.rejects(streamVerified({...opts,url:'https://fixture.invalid/interrupted'}));assert.equal(await checksum(),expected);
  await assert.rejects(streamVerified({...opts,url:'https://fixture.invalid/good',expected:'0'.repeat(64)}),/SHA-256/);assert.equal(await checksum(),expected);
  assert.deepEqual(await fs.readdir(dir),['update.exe']);
  console.log(JSON.stringify({pass:true,size,elapsedMs,rssMiB:Math.round(process.memoryUsage().rss/1048576),progressEvents:progress.length,interruptionPreserved:true,wrongHashPreserved:true,temporaryFiles:0,scope:'synthetic loopback transfer; not a Windows installer or real GitHub HTTPS download'}));
 }finally{await new Promise(resolve=>server.close(resolve));await fs.rm(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
