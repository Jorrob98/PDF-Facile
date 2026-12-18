'use strict';
// Node implementation of the common SHA-256 integrity contract; not a signature verifier.
const crypto = require('node:crypto');
function canonicalSHA256(value) {
 if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) throw Error('SHA-256 non valido');
 return value.toLowerCase();
}
function digestBytes(value) {
 if (!Buffer.isBuffer(value)) throw Error('Dati da verificare non validi');
 return crypto.createHash('sha256').update(value).digest('hex');
}
module.exports = {canonicalSHA256, digestBytes};
