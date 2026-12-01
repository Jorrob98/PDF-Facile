# DocFix 1.9.67 — operational QA cycle, 1 December 2026

**Release remains blocked.** Stable channel untouched. No installer/update distributed.

## Actual private 92-image test
Used user-supplied original archive locally. Previous reference: 92 inputs, 90 distinct SHA-256 contents, one incomplete JPEG, four uncertain count labels. Same 87 comparable intact photographs. Three complete network-blocked Chromium passes using actual bundled OpenCV and app's makeImageEntries, Group5 raster exporter and PDF.js verification. In-memory resource URL adaptations for isolated browser; not full native OCR, neural or queue/IPC tests.

- Previous final count: 71/87 correct, 16 undercounts, zero overcounts.
- Ink/gradient consensus only: 75/87 correct; 4 recovered, 91/91 PDF verification, incomplete JPEG rejected.
- Adaptive background and ink consensus plus full-card internal frame protection: 77/87 correct, 10 undercounts, zero overcounts in comparison sample. Six recovered inputs, two extra groups of two and three extra groups of three plus another group of two (9 added candidate pages in total). 126 proposed pages on 91 valid photos; 46 photos require manual crop confirmation; 12 pages marked geometrically confirmed; just 4/91 photos have no review warning. Correct document count does not prove perfect crop/orientation. One tight card photo with an incorrect EU emblem-only OpenCV proposal now preserves the entire original. Visual comparison on four anonymized thumbnail contact sheets found remaining margins, missed cards and uncertain rotations. No certification of every corner or field.
- 91/91 conservative raster PDFs reopen and independently render/compare correctly, one truncated JPEG explicitly rejected before decode. Where crops are pending the harness exports the full original, not the proposals.
- Latest real pass: mean geometry normalization 1379.8 ms, median 1344 ms, max 3514 ms; total elapsed 152.68 seconds including setup/export. Adaptive pass prior to internal-frame guard: mean 1278.3 ms, median 1277 ms; sampled browser/Python process tree during final 104.7s of that run, 253 samples, peak summed proportional set size (PSS) 624.5 MiB, summed RSS 976.4 MiB (shared memory can be counted multiple times), observed process lifetime CPU time 174.28s. This is a local isolated browser benchmark, not native Windows resource certification or full OCR performance.
- Actual source tested: OpenCV Git blob 8f275d95cee391b485c5ff5e87d4ee0f5691a2cd; index.html Git blob 48c37023cfab8aabf44aa42f6d3a4bb7bdfc1c4f (same content after normalizing a harmless line wrap in object properties). Prior physical module used in those real runs; subsequent subpixel variant not yet requalified on all real images.
- 6 logical region matching tests and 4 actual OpenCV WASM synthetic fixtures (blank/single/pair/triple) passed. Every recovery proposal stays review-only. No personal photo, filename, OCR text, or identifiers uploaded to GitHub.

## Synthetic geometry precision
Previous repeat 100k https://github.com/Jorrob98/PDF-Facile/actions/runs/46684908401: 18,521 auto, 0 unsafe, 0 coverage failures, 0 false singles, 0 exceptions, autonomy gate (>20,780) failed.
New subpixel interpolation is only a second pass after the original photometric fit fails. Original raw transition sharpness, independent border proof, residual, margin and accuracy gates retained. Local exact replay of all three original unsafe cases still rejected. Reproducible 2,000-scene subset (first 500 scenes of shards 0,1,2,3, same seeds as previous 100k): old 375 auto, new 534 auto; both 0 unsafe, coverage failures, false singles, exceptions. Not proof for all 100k. Actual candidate blob 6ad7f41706a7ec4e8e703cd97bc9c42bf4ed4b3f. Full repeat queued https://github.com/Jorrob98/PDF-Facile/actions/runs/46697003096.

## Windows/update
Previous actual packaged Windows build+silent installation passed https://github.com/Jorrob98/PDF-Facile/actions/runs/46693598622. New Windows package test with region consensus fixtures and native incremental NSIS fixture (old candidate version-stamped 1.9.66, actual 1.9.67 asar replacement, prior backup hash, restart and receipt verification) running https://github.com/Jorrob98/PDF-Facile/actions/runs/46696972202. It tests install/restart, not historical installed production binary or actual in-app network download. Must not claim result before log proof.

## Remaining
10 undercounts, independent full-resolution edge and rotation validation, reduction of manual warnings, OCR/illumination/readability end-to-end accuracy, full 100k safety AND autonomy pass, exact Windows 10 and 11 compatibility, native update download from application and restart, end-to-end resource test on real office PC. No release before gates pass.
