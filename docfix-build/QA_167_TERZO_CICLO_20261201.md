# DocFix 1.9.67 — third precision cycle, 1 December 2026

**Release blocked.** No public update or installer release. Version unchanged.

## 100,000-scene result
Actual first full run https://github.com/Jorrob98/PDF-Facile/actions/runs/46674064153 failed: 100,000 scenes, 32,362 automatic approvals, 3 unsafe approvals, 2 coverage failures, 88 approvals under .97 IoU, zero false single-document assignments, zero exceptions. Original .95 IoU and .995 coverage gate retained. Exact deterministic replay in local Node reproduced all 3:
- shard 7, grain, index 3180: IoU .986088, coverage .994654
- shard 8, blur, index 3507: IoU .947368, coverage 1
- shard 16, shadow, index 6676: IoU .987629, coverage .994784

Photometric patch commit 080519e1d9dad04fbb673343516e8ce4aae01bba: require coherent sharp transitions and bound the uncertainty from outward residuals and line extrapolation. Local replay of the exact 3 scenes using source blob 06dc6a68a1b1f4e55032cfbd5889321f0ac198dd: 3/3 now review-only, zero unsafe approvals on this targeted subset. This may reduce automatic approvals on blurred photos. Do not infer the full 100k gate passes. Full repeat run: https://github.com/Jorrob98/PDF-Facile/actions/runs/46684908401.

## Windows and PDF
Previous run failed because the isolated safe-original export harness omitted failedSources. Test harness fixed and partial original export now explicitly uses INCOMPLETO filename. Local test passed (blob 9bcaa696ed9d5f25b195606421974c2b1a7c4313). Actual packaged Windows self-test and silent installation passed on commit 31794c652361731982bfe3d172b9722d7eeb6468: https://github.com/Jorrob98/PDF-Facile/actions/runs/46683819581. Confirmed normal/A4 raster PDF visual checks and wrong-page rejection, OpenCV single/pair/near-frame checks, native recovery. Runner does not certify specific Windows 10 and Windows 11 installations or actual incremental updater restart.

## Private local 31-image screen capture regression
The original 92-photo document dataset is unavailable. The alternative 31 JPEG archive was CRC-valid but consists of portrait vehicle inspection app screenshots, not identification-document photos. Tested actual makeImageEntries and raster Group5/PDF.js visual QA on all 31 with a network-blocked Chromium harness (bundled JS loaded in memory, PDF.js resource URLs adapted to blob URLs, OpenCV loaded locally; no native Electron/IPC/OCR/model end-to-end certification). No personal image uploaded to repository.
- Before screenshot guard: 33 candidate pages for 31 inputs, false 3-card split in one screenshot, 31/31 conservative PDFs visual-verified, 0 exceptions, 829.9 ms average normalization.
- Screenshot guard commit f4b9cfd0752579b657fa351360c5513094e3760f: narrow digital UI evidence (portrait proportions, white top/footer, sparse header ink, flat white UI rows), preserve full source, review note and explicit card-mode override.
- After guard: 31/31 recognized as likely screenshots, 31 pages, zero false split, 31/31 raster visual verification, no exceptions, 26.4 ms average normalization. Same local harness; no real-document accuracy or general CPU/RAM inference. SHA of tested index.html 1651307c46da92245ceef72ef4869aa92361781d. Synthetic positive and negative screenshot tests added to Windows self-test; newest Windows workflow triggered for commit 9379b9ba86fe63cb9d5b37ff111cc93e995dc8c9. Await actual result before declaring newest package certified.

Remaining: repeated full 100k result, full real ID-photo dataset, process crash recovery UI, RAM/CPU measurement with actual workload, actual Windows 10/11 and update/restart verification. Stable channel untouched.
