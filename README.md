# Answerable

A worksheet photo becomes a form you can answer with a screen reader and the keyboard.

Answerable turns a scanned or photographed worksheet into a form that a screen reader can read and a keyboard can answer. It is a static site. The text reader (Tesseract.js) runs in the browser, nothing is uploaded, there is no paid API, and after one visit it works with the network off.

Live demo: https://answerable-accessed.vercel.app (checked at desktop width and 320 px, scan sample reads and builds all 8 questions)

I built it solo for AccessED Hacks, in the "Interact" door.

## The barrier

A teacher hands out a worksheet as a scan or a phone photo. For a learner who uses a screen reader, that file is a picture: no text, no headings, nowhere to type. Today that learner waits for a person to read it out and type for them.

## Before and after, on synthetic samples

Two made-up worksheets (a flatbed scan and a harder phone photo of "The Water Cycle", 8 questions) live in `samples/`. Numbers below come from `tests/e2e.mjs` (output in `tests/out/results.json`), run on one Windows PC in headless Chromium.

| | Image alone | Answerable |
|---|---|---|
| Text a screen reader can read | 0 characters, no alt text | the full worksheet |
| Headings to jump between | 0 | 5 (title, word bank, 3 parts) |
| Form controls | 0 | 18, all with labels |
| Questions reachable | 0 of 8 | 8 of 8 |

Keyboard only, no mouse: 4 Tab presses to reach the sample button, then 117 key presses to answer all 8 questions (101 of them typed characters), 11 tab stops, then Enter downloads the answers. The exported file contained every answer.

Reading time on this PC: 1.8 s for the scan, 1.4 s for the photo. The first scan downloads the text reader, 7,207,745 bytes. The page itself is 88,895 bytes on first load, measured on 29 Nov (59,296 on 27 Oct; the start screen thumbnail, the logo and the larger parser for real worksheets added the rest), so typing or pasting text needs no OCR download.

## What it can and cannot do

Misreads happen, so step 2 shows the text and lets you fix it. Results on the two samples:

- Structure: all 8 questions, the 3 parts, the word bank, 4 options for questions 4 and 5, and the two arrow labels were found on both images.
- Question types: scan 7 of 8 types exact, photo 6 of 8. The misses are blanks the OCR dropped, which fall back to a plain "Your answer" box, so all 8 stayed answerable.
- Noise from ruled lines: 3 lines removed on the scan, 4 on the photo, and the page lists what it removed.
- Pictures: it cannot read them. A question that mentions a diagram gets a visible warning, and a helper can add `[Figure: description]` under it.
- Real worksheets: I also scored the parser on 8 openly licensed worksheets from the U.S. Census Bureau, the National Weather Service, the National Archives, the UK Standards and Testing Agency and Illustrative Mathematics (sources and licences in `tests/fixtures/real/SOURCES.md`). I used their text layer, so this tests the parser and the cleanup, not the OCR. Before this work 26 of 79 questions got the right kind of field with the right options or parts; after it, 76 of 79. Two sheets were held out while I changed the parser: on those it went from 15 of 21 to 16 of 21. Looking at those misses showed three more layouts, which I then fixed, so they are no longer a blind test. `node tests/score-real.mjs` prints the table.

Limits I know about: English only; tables to fill in, and checkbox options printed close together, still come out as one plain answer box; handwriting is not read; 8 real sheets plus 2 samples is still a small test set, and a photo adds OCR errors on top of the parser's; the OCR files are only cached for offline use after the first scan on that device; my only screen reader test is one scripted NVDA run with Edge (no JAWS, no VoiceOver, no NVDA with Firefox); no learner and no screen reader user has tried it.

## Accessibility testing, honestly

- axe-core 4.11.0 (WCAG 2.0/2.1/2.2 A and AA plus best-practice rules): 0 violations on the start screen, the worksheet in light and dark mode, the answered worksheet, and at 320 px. It marked color-contrast as "needs review" on some nodes, so I computed the ratios myself (`tests/contrast.mjs`): the lowest pair is 5.33:1 (light input border), text is above 15:1.
- Keyboard walkthrough: automated with Playwright keyboard events (above). Visible focus outline is 3 px solid.
- Focus not obscured (WCAG 2.2, 2.4.11): the status box used to stick to the top of the screen. On 5 Nov I walked the worksheet backwards with Shift+Tab and found it hid the focused control (at 1440 px, 51 of the 53 px of the question 1 answer box). axe does not check this. I patched it with scroll padding and a script. On 29 Nov I ran the same walk in Firefox for the first time and the patch was not enough. It does not happen on every walk. In the run I saved from the live site before the fix (`docs/engines/firefox-146-live-before-fix-2026-11-29.json`), 12 quick walks back of 20 stops each left 3 stops partly under the box: a sample button with 10 of its 51 px hidden, each time. The box also grew to 133 of 640 px on a 320 px wide screen when it showed the "Worksheet ready" message (`docs/engines/status-box-height-live-before-fix-2026-11-29.json`, measured in Chromium). So the box no longer sticks: it scrolls with the page, and screen readers still get every message because it is a live region. After the change, on the local server: 0 covered stops in 40 walks in Firefox and 0 in 40 in WebKit (`docs/engines/firefox-webkit-local-after-fix-2026-11-29.json`), and `tests/e2e.mjs` and `tests/engines.mjs` keep checking it.
- What that change cost, and the fix for it (29 Nov): once the box scrolls away, someone who sees the screen but zooms in a lot could no longer see the reading progress or the "Worksheet ready" message. So the same words are now also shown where the person is working: under the button or file field that started the reading, then under the Step 2 heading, and just above the worksheet. These copies are hidden from screen readers, so each message is still read once. `tests/zoom-probe.mjs` checks it at 320 x 256 px, which is what a 1280 x 1024 screen shows at 400 % zoom: in Chromium, Firefox and WebKit the message was fully on screen in every check while reading, after reading and after "Update the worksheet", and the button that was pressed stayed on screen (`docs/engines/chromium-firefox-webkit-local-after-fix-2026-11-29.json`).
- 320 px width: no horizontal scroll (scrollWidth 320 = clientWidth 320). Screenshots in `docs/screenshots/`.
- Reduced motion: the page has no animation; a reduced-motion rule is also in the CSS.
- Lighthouse 13.6.0 on the live site, headless Chromium, 31 Oct 2026: 100 for performance, accessibility, best practices and SEO, on phone and on desktop (first and largest paint 1.0 s on the phone profile, 0.3 s on desktop; the report files are not committed, run `npx lighthouse` to reproduce). Again on 5 Nov for the updated start screen, run against the local server: 100 in all four on both profiles, layout shift 0 after preloading the two font files (it was 0.041).
- Accessibility tree (`tests/a11y-tree.mjs`): the roles, names and live-region announcements Chromium hands to screen readers. 8 named question groups, every control named, a main landmark, and about 6 announcements while reading instead of dozens. This is not a real screen reader.
- NVDA, one run: NVDA 2026.3 with Edge 156 on Windows 11, 8 Nov 2026. I drove it with scripted keystrokes and read NVDA's speech log afterwards; I am not a screen reader user. It announced the reading progress and "Worksheet ready: 8 questions, 18 answer controls, 1 thing to check", read each question as a group with its wording, the radio buttons as "B. Oceans, radio button, checked, 2 of 4", and the note about the picture that was not described on both Arrow fields. After a first, partial run on 6 Nov I tied the hints and the picture note to their fields, and this run confirmed NVDA reads them. The log is in `docs/nvda/` (only the entries for the test window; nothing else edited).
- Other browser engines (`tests/engines.mjs`, 29 Nov 2026): the same task in Firefox 146 and in WebKit 26.0, both headless and driven by Playwright on Windows. In each: the phone photo sample gave 8 questions and 18 labelled controls, the live region changed 6 times while reading, the whole sheet was answered with 117 key presses and the answers file was correct, axe-core found 0 violations on four screens, and there was no sideways scroll at 320 px. This is where the Firefox focus problem above showed up. It is not a screen reader test, and Playwright's WebKit is Safari's engine, not Safari on a Mac or an iPhone.
- Not done: JAWS, VoiceOver, NVDA with Firefox, and testing with learners or with anyone who uses a screen reader every day.

## Run it

```
npm install
npm start        # http://localhost:4173
npm test         # unit tests + browser tests (needs Playwright Chromium)
node tests/engines.mjs   # the same task in Firefox and WebKit (npx playwright-core install firefox webkit)
```

The site has no build step. `vendor/` is committed so it works from any static host.

## Credits and AI assistance

- Tesseract.js 7.0.0 and tesseract.js-core (Apache 2.0), English model from @tesseract.js-data/eng (best_int), Atkinson Hyperlegible font (SIL OFL), axe-core and playwright-core for tests. Licenses are in `vendor/`.
- Code written with Claude Code (AI assistance). I chose the idea, the scope and the claims, and reviewed the results.
- No pre-existing code was reused. The tool was built between 27 Oct and 11 Nov 2026; one accessibility fix and a cross-browser test were added on 29 Nov, after the deadline moved to 20 Dec (dates and commits in CONTRIBUTIONS.md). Both sample worksheets are synthetic and made by `scripts/make-samples.mjs`.

License: MIT.
