'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync('app/index.html','utf8'),css=fs.readFileSync('app/docfix-compact-results.css','utf8');
assert.ok(html.includes('href="./docfix-compact-results.css"'));
assert.ok(css.includes('repeat(4,minmax(0,1fr))')&&css.includes('repeat(3,minmax(0,1fr))')&&css.includes('repeat(2,minmax(0,1fr))'));
assert.ok(css.includes('.action-bar{position:static!important'));
assert.ok(!css.includes('.editor-dialog')&&!css.includes('.editor-frame'));
for(const line of css.split('\n').filter(l=>l.includes('{')))assert.ok(line.includes('body.has-document #workspace'),'scope results only');
console.log('PASS: compact results stylesheet linked, scoped, adaptive; editor not styled');
