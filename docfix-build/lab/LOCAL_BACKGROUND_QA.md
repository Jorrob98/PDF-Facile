# DocFix OCR laboratory — local background normalization

Frozen application: 5b526e40c1db726dd83e99546209815c7b3d7c08. Previous lab: 9b0e86fe7a1515427f71074a482c715ca283b559.

This standalone module is NOT imported into the application or bundled in a release. No new application version. OCR-copy only. Test fixtures are synthetic, no customer information. Local Tesseract 5.5.0 ita+eng, PSM 11; Node 22.16.0. Original illuminationRescue fragments were checked for length and FNV-1a against both GitHub sources; a minimal canvas adapter was used for RGBA arrays at the original fixture dimensions. This is not the bundled Tesseract.js engine or full multipass OCR.

| Set | Current lab exact | Prototype exact | Current edit distance | Prototype edit distance |
|---|---:|---:|---:|---:|
| Development (24, 528 expected chars) | 12 | 17 | 262 | 105 |
| Separate test set (12, 246 expected chars) | 5 | 10 | 136 | 35 |
| Total | 17/36 | 27/36 | 398 | 140 |

15 improved, 20 equal, 1 worsened by character edit distance. Prototype tuning used the development set; the separate set uses different text, fonts, glare shape and seeds. No claim of production accuracy. PSM 6 preliminary: existing frozen filter and previous lab both 8/24 exact; error counts 289 and 290 respectively. PSM 11 frozen and previous lab both 12/24 exact and 262 errors. The previous lab filter thus does not show measured OCR improvement over the frozen candidate in this benchmark.

New standalone module: 21 Node tests passed (12 comparisons with a naive mathematical reference, 5 abstention fixtures, 4 malformed-input fixtures). Scratch space = 2*w*h + 4*max(w,h) bytes, excluding input and runtime overhead; 6,000,000 pixel limit. Do not equate this with total process memory or claim a reduction compared with the current rescue filter. No activation pending bundled-engine and representative real-document validation. Existing release and signing requirement unchanged.
