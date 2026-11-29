# Contributions

The tool was made on 27 Oct 2026, with fixes on 31 Oct, a polish pass and a new logo on 5 Nov, the NVDA fixes on 6 Nov and the real-worksheet work on 11 Nov, all between 17 Oct and 20 Nov 2026, the build dates in the event rules. The submission deadline was later moved to 20 Dec; the one change made after 20 Nov is marked with its date in the table (29 Nov). There was no pre-existing code for this project. The idea, scope and claims are mine; I wrote the code with Claude Code (AI assistance) and reviewed it.

| What | Where | Commit |
|---|---|---|
| In-browser OCR wrapper, vendored Tesseract.js, local server, synthetic sample worksheets (scan and phone photo) | js/ocr.js, vendor/, scripts/, samples/ | 440b665 |
| OCR cleanup (noise lines, blanks, wrapped lines) and plain-text parser | js/clean.js, js/parse.js | 440b665 |
| Accessible form renderer, page, styles, service worker | js/render.js, js/app.js, index.html, css/, sw.js | 440b665 |
| Unit tests, browser tests (axe, keyboard walkthrough, 320 px, network off), contrast check | tests/ | 440b665 |
| Quieter status announcements, favicon, accessibility-tree test, spacing fix (31 Oct) | js/app.js, tests/a11y-tree.mjs | 05ea209, 6d9aca3 |
| Start screen with before/after, logo and app icons, fix for the status box hiding the focused control plus its test, font preload (5 Nov) | index.html, css/, js/app.js, icon*, tests/e2e.mjs | 75cf556 |
| New logo, a question mark whose dot is the answer line: header mark, favicon, app and apple-touch icons, service worker cache v4 (5 Nov) | index.html, css/, icon*, favicon-32.png, apple-touch-icon.png, manifest.webmanifest, sw.js | 6ef30ab |
| Hints and the missing-picture note tied to their fields, focus moves to the warnings when no question is found, after the NVDA runs (6 Nov) | index.html, js/render.js, js/app.js, sw.js | fbb8813, 65464ed |
| Parser layouts found on 8 openly licensed real worksheets, their fixtures, hand labels and scorer (11 Nov) | js/parse.js, tests/fixtures/real/, tests/score-real.mjs | 9dc769f to 7110704 |
| After 20 Nov, on 29 Nov: test in Firefox and WebKit; the status box no longer sticks to the top, because in Firefox it could cover part of the focused control; its messages are also shown next to where the person is working, for people who zoom in, with a test at 320 x 256 px; saved test runs and the NVDA speech log from 8 Nov added as evidence | tests/engines.mjs, tests/zoom-probe.mjs, tests/e2e.mjs, index.html, css/style.css, js/app.js, sw.js, docs/engines/, docs/nvda/ | 4b7f21d, and the commit after it (two more saved runs) |

Third-party code, all unmodified and in vendor/: Tesseract.js 7.0.0, tesseract.js-core, eng model (best_int), Atkinson Hyperlegible.
