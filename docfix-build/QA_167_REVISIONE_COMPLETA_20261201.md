# DocFix 1.9.67 — comprehensive review, 1 December 2026

**Release remains blocked.** No installer or public update has been published. Version stays 1.9.67 candidate.

## Confirmed
- Actual packaged Windows runner and silent installation passed at https://github.com/Jorrob98/PDF-Facile/actions/runs/46673752762. OpenCV results: single 1, pair 2, insufficient near-frame margin 0 (safe whole-group rejection). The old failing fixture had its second card only 4 px from the bottom. Keep the existing frame safety threshold; test both fully visible and near-frame cases separately.
- Six pure geometry consensus cases passed. Added per-card region audit and adaptive luminance retry; no automatic PDF approval by OpenCV proposals.
- Actual Windows native encrypted-vault test, original-byte recovery and silent installation passed at https://github.com/Jorrob98/PDF-Facile/actions/runs/46675004088 (source 74c3581399c4c19dad40bb3a69bb91c8c8230f0b). Regression tests covered ciphertext authentication, re-open, duplicate content, failed commit preserving last draft, expiry, no plaintext fallback. This does not certify the full UI recovery after a real process crash.
- Previous 10k specialized geometry benchmark passed at https://github.com/Jorrob98/PDF-Facile/actions/runs/46652137709, zero unsafe approvals.

## Additional source changes
- Encrypted local draft of original files (AES-GCM, key protected by native safeStorage; expiry checked at subsequent startup). Restore reprocesses originals, not manual edit history. Explicit restore/delete choice.
- Keep failed files in the practice for retry or explicit exclusion. Identify exact duplicate inputs by SHA-256 rather than filename/metadata; no inference-based deletion of different pages. Label incomplete PDF and preserve originals.
- Bounded image decoding, cleanup of image bitmaps and timers, no blank-file import.
- Additional illumination-normalized OCR-only rescue, low-confidence readability message, unique opposite-side pairing suggestions based on common exact identifier. Six logical pairing fixtures passed. No automatic document reordering on uncertain OCR; no fabricated pixels or restoration of genuinely burned-out detail.
- Independent PDF.js visual render of each raster page versus expected source placement and existing structural validation. Vector PDFs retain structural page-count/geometry reread, not the new raster visual comparison. Test normal, A4 and intentionally wrong expected page in packaged self-test.

## Running or blocked
- Independent 100,000-scene benchmark, new seeds, 20 x 5,000: https://github.com/Jorrob98/PDF-Facile/actions/runs/46674064153. Specialized three-module geometry benchmark, not full app; at report time no completed stress shard, regression job passed.
- Latest Windows candidate includes new OCR, decoding and PDF visual validation: https://github.com/Jorrob98/PDF-Facile/actions/runs/46675740990. No completed result at report time.
- Original 92-photo archive still has no downloadable backing file. An alternative private 31-image archive was recovered and CRC checked, but not tested through the new full pipeline in this cycle. No private photos uploaded.
- Full real-photo accuracy, RAM/CPU measurement, end-to-end UI crash recovery, exact Windows 10 and 11 compatibility and real in-app incremental update/restart are not certified. Do not equate hosted Windows runner smoke checks with those tests.
- No release before all gates pass.
