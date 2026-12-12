'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const hash=b=>crypto.createHash('sha1').update(Buffer.from('blob '+b.length+'\0')).update(b).digest('hex');
function exactSource(expected,actual){
 if(expected.equals(actual))return 'exact';
 // Only allow reversible checkout EOL conversion, never other content edits.
 const lf=b=>Buffer.from(b.toString('latin1').replace(/\r\n/g,'\n'),'latin1');
 if(!lf(expected).equals(lf(actual)))throw Error('Non-EOL source difference');
 return 'eol';
}
assert.equal(exactSource(Buffer.from('a\nb\n'),Buffer.from('a\r\nb\r\n')),'eol');
assert.equal(exactSource(Buffer.from('a\nb'),Buffer.from('a\nb')),'exact');
assert.throws(()=>exactSource(Buffer.from('a\nb'),Buffer.from('a\nc')));
assert.throws(()=>exactSource(Buffer.from('a\nb'),Buffer.from('a\nb\n')));
if(process.argv.includes('--selftest')){console.log('PASS exact source guard');process.exit(0);}
const git=(...args)=>cp.execFileSync('git',args,{cwd:__dirname,encoding:null,maxBuffer:32*1024*1024});
const root=git('rev-parse','--show-toplevel').toString().trim();
const tracked=cp.execFileSync('git',['ls-files','-z','--','docfix-build/app','docfix-build/QA_171_RELIABILITY.json'],{cwd:root}).toString().split('\0').filter(f=>/\.(?:js|cjs|html|css|json)$/.test(f));
if(!tracked.length)throw Error('No tracked source files');
let repaired=0;
for(const f of tracked){
 const blob=git('show','HEAD:'+f),file=path.join(root,f),actual=fs.readFileSync(file);
 let result;
 try{result=exactSource(blob,actual);}catch(e){throw Error(f+': '+e.message+'; HEAD '+hash(blob)+' worktree '+hash(actual));}
 if(result==='eol'){fs.writeFileSync(file,blob);repaired++;}
 if(!fs.readFileSync(file).equals(blob))throw Error('Exact bytes not restored: '+f);
}
console.log('Source bytes checked: '+tracked.length+'; EOL conversions restored: '+repaired);
