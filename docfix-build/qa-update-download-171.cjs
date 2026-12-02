'use strict';
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict'),http=require('node:http'),crypto=require('node:crypto');
const {readSmall,streamVerified,LIMIT}=require('./app/update-download.cjs');
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'docfix-download-171-'));
 const body=crypto.randomBytes(4*1024*1024),sha=crypto.createHash('sha256').update(body).digest('hex'),dest=path.join(dir,'update.exe');
 const server=http.createServer((req,res)=>{
  switch(req.url){
   case '/redirect':res.writeHead(302,{Location:'/good'});res.end();break;
   case '/good':res.writeHead(200,{'Content-Length':body.length});res.end(body);break;
   case '/chunked':res.writeHead(200);res.write(body.subarray(0,100));res.end(body.subarray(100));break;
   case '/short':res.writeHead(200,{'Content-Length':body.length});res.write(body.subarray(0,128));setTimeout(()=>res.destroy(),10);break;
   case '/wronglength':res.writeHead(200,{'Content-Length':12});res.end('wrong length');break;
   case '/over':res.writeHead(200);res.write(body);res.end('extra');break;
   case '/downgrade':res.writeHead(302,{Location:'http://example.invalid/'});res.end();break;
   case '/loop':res.writeHead(302,{Location:'/loop'});res.end();break;
   case '/small':res.writeHead(200,{'Content-Length':2});res.end('OK');break;
   case '/huge':res.writeHead(200,{'Content-Length':body.length});res.end(body);break;
   default:res.writeHead(404);res.end();
  }
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 // Actual HTTP streams on loopback, transport injected only for test; URL
 // scheme policy, integrity, disk pipeline and cleanup are the real module.
 const request=(u,o,cb)=>http.get({host:'127.0.0.1',port:server.address().port,path:u.pathname,headers:o.headers,signal:o.signal},cb);
 const opts={destination:dest,size:body.length,expected:sha,request};const url=p=>'https://fixture.invalid'+p;
 try{
  let progress=[];
  const r=await streamVerified({...opts,url:url('/redirect'),onProgress:(n,t)=>progress.push([n,t])});
  assert.equal(r.sha256,sha);assert.equal(r.size,body.length);assert.deepEqual(await fs.readFile(dest),body);assert.equal(progress.at(-1)[0],body.length);
  await streamVerified({...opts,url:url('/chunked')});
  for(const p of ['/short','/wronglength','/over','/downgrade','/loop','/missing']){
   await assert.rejects(streamVerified({...opts,url:url(p)}));assert.deepEqual(await fs.readFile(dest),body);assert.deepEqual(await fs.readdir(dir),['update.exe']);
  }
  await assert.rejects(streamVerified({...opts,url:url('/good'),expected:'0'.repeat(64)}),/SHA-256/);
  await assert.rejects(streamVerified({...opts,url:url('/good'),size:LIMIT+1}),/non validi/);
  assert.deepEqual(await fs.readFile(dest),body);assert.deepEqual(await fs.readdir(dir),['update.exe']);
  assert.equal((await readSmall(url('/small'),{},request)).toString(),'OK');
  await assert.rejects(readSmall(url('/huge'),{},request));await assert.rejects(readSmall(url('/short'),{},request));
  console.log('PASS: redirect, chunked, interrupted, oversize, wrong length/hash, HTTPS-only, redirect limit, metadata cap, progress, previous file preservation and temp cleanup');
 }finally{await new Promise(resolve=>server.close(resolve));await fs.rm(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
