# DocFix 1.9.67 — strict private real-document QA, 1 December 2026

**Release blocked.** No release or installer distributed.

## Actual private input
User-provided archive contained 92 images plus nested ZIP with identical SHA-256 multiset. Both archives CRC-valid. 90 distinct image contents (two duplicate pairs), 91 strict-decodable images and one JPEG without end-of-image marker. Number-only local samples, no filenames, photo pixels, OCR text, or personal identifiers uploaded to GitHub.

## Three full runs on the 92 photos
Tested actual shipped makeImageEntries geometry and Group5 raster exporter + PDF.js visual verification in isolated Chromium. Application scripts and OpenCV loaded locally in memory; PDF.js module and worker resource URLs adapted to blob URLs. All network requests blocked. This is not a full native Electron, OCR, neural inference, batch queue, updater, or Windows 10/11 certification. For entries requiring confirmation the test exports one full source rather than provisional crops. No real user PDFs published.

Reference count: visually annotated 87 comparable intact photographs; four uncertain count cases and damaged JPEG excluded from count comparison. Initial 65/87 exact counts, 21 undercounts, 1 overcount; final 71/87 exact counts, 16 undercounts, 0 overcounts. Initial 11 false A4 classifications; final 0. Final 91/91 generated safe raster PDFs independently visually verified; the one incomplete JPEG explicitly rejected before decode. Final 117 proposed pages, 43 photographs with manual crop locks, 12 pages marked geometrically confirmed, 4 photographs without review warnings. Correct count and engine approval are not proof of correct crop or orientation. Final mean normalization ~1024 ms in isolated parallel harness; not native CPU/RAM benchmark. 

## Changes
- document-page-guard.js blob 159134d4cdd563b04beaeefcb6be06a6fcc5ff6f: ignore unsampled rows when counting ink bands; require distributed thin lines, exclude broad dark blocks. All ten original detector fixture assertions passed locally.
- index.html blob 20578e7316544b4e613cb95bf49aff29583df24e: JPEG end marker check, preserve original if a provisional multi-crop is nearly blank, prefer independent provisional projections over unverified two-card hypothesis on pale paper-like source, lock geometrically uncertain altered crops. Exact locally tested Git blob hashes match committed source.
- Fixed duplicate local variables in screenshot packaged regression; added synthetic truncated JPEG and A4 continuous-block versus text-line assertions; new Windows run triggered by commit 9109c60d5a479ce3145a35e32b32be3039222683, result not yet verified.

## Synthetic stress
First repeat of 100,000 scenes https://github.com/Jorrob98/PDF-Facile/actions/runs/46683809598: 18,521 auto approvals; zero unsafe approvals, zero coverage failures, zero false singles and exceptions. Strict safety gate passed, autonomy gate (>20,780) failed, so overall workflow failed. Additional repeat 46684908401 not completed when checked. No weakened thresholds.

Remaining blockers: 16 real undercounts in comparable photos; independently verify correct outlines and orientation; improve real multi-document segmentation and OCR/readability; complete native UI crash recovery, performance, Windows 10/11 and in-app update/restart tests. No release before these are qualified.
