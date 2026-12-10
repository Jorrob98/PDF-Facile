'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'app',f),'utf8');
const src=read('ocr-max.js');
const start=src.indexOf('function permitMrzLine('),end=src.indexOf('function labeledFields(',start);
assert.ok(start>0&&end>start);
const classify=new Function(src.slice(start,end)+';return classifyDocument;')();
const fixtures=[
 ['CARTA DI IDENTITÀ\nCOGNOME ROSSI\nNOME MARIO',.95,'cie','fronte'],
 ['PATENTE DI GUIDA\n4A 4B',.92,'licence','fronte'],
 ['10 11 12 AM A1 A2 B1 BE C1',.92,'licence','retro'],
 ['TESSERA SANITARIA\nCODICE FISCALE',.90,'cf','fronte'],
 ['TESSERA EUROPEA DI ASSICURAZIONE MALATTIA',.90,'cf','retro'],
 ['CODICE FISCALE',.99,null,null],
 ['PATENTE DI GUIDA\nCARTA DI IDENTITÀ',.98,null,null],
 ['TESSERA SANITARIA\nCODICE FISCALE',.3,null,null],
 ['PASSAPORTO\nPASSAPORTO NUMERO\nCOGNOME\nNOME',.95,'passport','pagina dati'],
 ['DOCUMENTO UNICO DI CIRCOLAZIONE\nTARGA\nPROPRIETA VEICOLO',.90,'du',null],
 ['CARTA DI CIRCOLAZIONE\nTARGA\nTELAIO',.90,'registration',null],
 ['VISURA ORDINARIA\nREGISTRO DELLE IMPRESE\nREA',.91,'company-register',null],
 ['CERTIFICATO DI CONFORMITÀ\nOMOLOGAZIONE\nTELAIO',.95,'coc',null],
 ['Si allega carta di circolazione',.95,null,null],
 ['CARTA DI CIRCOLAZIONE\nTARGA\nTELAIO\nPATENTE DI GUIDA',.95,null,null],
 ['DOCUMENTO UNICO DI CIRCOLAZIONE\nTARGA\nVEICOLO',.4,null,null]
];
for(const [text,confidence,type,side] of fixtures){
 const r=classify(text,confidence);
 assert.equal(r.type,type);assert.equal(r.side,side);
}
const readStart=src.indexOf('async function analyzeEntry('),readEnd=src.indexOf('function enqueue(',readStart);
assert.ok(readStart>=0&&readEnd>readStart);
const automatic=src.slice(readStart,readEnd);
assert.ok(automatic.includes('localMultiPass(entry.processed,current)'),'automatic OCR must use local engine');
assert.ok(!/DocFixOCRCloud\s*\.|canvasBase64\s*\(|\bfetch\s*\(/.test(automatic),'automatic OCR must not serialize or transmit images');
assert.ok(!/DocFixOCRCloud\s*\.\s*recognize\s*\(/.test(src),'renderer must not call cloud OCR');
const html=read('index.html');
assert.ok(html.includes('sourcePageIndex:i-1'),'distinct PDF page identity');
assert.ok(html.includes('const sourceKey=e.original;'),'deduplicate only same original canvas');
assert.ok(html.includes('reloaded.getPageCount()!==entries.length'),'verify actual serialized vector page count');
const edges=read('docfix-wood-physical-edges.js');
assert.ok(edges.includes('contourSeed(rgba,w,h,rough)')&&edges.includes('orientedRetry:true'));
assert.ok(edges.includes('retry?.physicallyVerified===true'),'retry may never bypass final safety gate');
assert.ok(edges.includes('cornersSupported&&continuousSides&&visibleMaterialAtCorners&&orientationAgreement'),'all physical gates retained');
assert.ok(read('group5-export.js').includes('await verifyRaster(blob,entries.length)'));
console.log('PASS: 16 local OCR semantic fixtures, offline settings, PDF and geometric retry source contracts');
