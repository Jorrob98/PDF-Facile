'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync('app/index.html','utf8'),css=fs.readFileSync('app/docfix-compact-results.css','utf8');
assert.ok(html.includes('href="./docfix-compact-results.css"'));
assert.ok(css.includes('repeat(4,minmax(0,1fr))')&&css.includes('repeat(3,minmax(0,1fr))')&&css.includes('repeat(2,minmax(0,1fr))'));
assert.ok(css.includes('.action-bar{position:static!important'));
assert.ok(!css.includes('.editor-dialog')&&!css.includes('.editor-frame'));
for(const line of css.split('\n').filter(l=>l.includes('{')))assert.ok(line.includes('body.has-document #workspace'),'scope results only');
console.log('PASS: compact results stylesheet linked, scoped, adaptive; editor not styled');

// Professional compact presentation: keep warnings distinguishable and
// keyboard focus visible, without modifying rendering or editor geometry.
assert.ok(css.includes('.page-card.needs-check{border-color:#d6a64a'));
assert.ok(css.includes('.tag.warning{background:#fff0d2!important;color:#794707'));
assert.ok(css.includes('button:focus-visible{outline:2px solid #087f92'));
assert.ok(css.includes('.action-bar .download:disabled{opacity:.65'));
assert.ok(css.includes('object-fit:contain!important'));
console.log('PASS: review contrast, focus visibility, disabled state and uncropped thumbnail rules');
