# DocFix 1.9.70 — landscape orientation candidate, 2 December 2026

**Candidate, not released.** Stable release v1.9.69 published 2026-12-02T14:44:49Z; Windows packaged OCR, real 1.9.68 updater/restart and rollback workflow 46905099704 passed.

## Implemented
- New bilingual 0/180-degree orientation module: requires at least two agreeing semantic readings of card contents, rejects conflicting orientation/type evidence, header alone cannot certify orientation.
- Separate local Italian+English worker initialized only for eligible landscape cards, bounded startup/recognition time, terminated in finally; unchanged existing portrait and permit paths.
- Applies a 180-degree pixel rotation only, keeps original, source quad, crop approval, manualPending, geometry, quality and existing review status unchanged. No altered OCR fields or reordered/deleted pages. No automatic crop approval or lowered thresholds.
- 12 pure JavaScript logic fixtures passed against the actual module. Added packaged Windows tests using actual import OCR helper on upright/inverted anonymous synthetic text and safety flags.
## Limited private real-image experiment
Four previously supplied real source photos (CIE front/back and residence permit front/back) manually cropped approximately for orientation-only trials. Native Tesseract with bundled Italian and English traineddata from previous offline artifact, 24 actual OCR calls (natural, contrast, header, opposite orientations). Evaluated matching decision-rule implementation locally on these outputs and swapped angle labels to simulate the same images inverted. Results: 4 correct decisions, 4 abstentions, 0 wrong across 8 paired upright/inverted cases. Initial TSV extraction misconfiguration corrected before counting. This is not a full pipeline, exact packaged WASM, or independent accuracy benchmark; the confidence calculation uses native TSV word means. No personal data or OCR text uploaded.
## Release gates outstanding
Full 96-image regression on final candidate, independent sample, actual Windows OCR performance and no unsafe geometry changes. Need background/margin improvement and 90% true automatic autonomy; neither is achieved by this orientation-only change. The new extra OCR may add import latency; measure before release. Windows candidate workflow does not publish. No deletion of old working releases.
