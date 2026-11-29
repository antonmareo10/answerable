// Cross-engine check: the same core task in Firefox (Gecko) and WebKit, next to the Chromium run in e2e.mjs.
// Headless browsers driven by Playwright. This is NOT a screen reader test, and Playwright's WebKit build
// on Windows is the Safari engine, not Safari itself.
// Usage: node tests/engines.mjs [base URL]   (no URL = local server). ENGINES=firefox,webkit by default.
import { firefox, webkit, chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { zoomProbe } from './zoom-probe.mjs';

const PORT = '4197';
const LIVE = process.argv[2];
const BASE = LIVE || `http://localhost:${PORT}/`;
mkdirSync('tests/out', { recursive: true });
const server = LIVE ? null : spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const axeSrc = readFileSync('node_modules/axe-core/axe.min.js', 'utf8');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const ENGINES = { firefox, webkit, chromium };
const wanted = (process.env.ENGINES || 'firefox,webkit').split(',');
const out = { date: new Date().toISOString(), base: BASE, engines: {} };
let failed = 0;

async function axe(page) {
  await page.evaluate(axeSrc);
  const r = await page.evaluate((tags) => window.axe.run(document, { runOnly: { type: 'tag', values: tags } }), TAGS);
  return r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target.join(' ')) }));
}

const READY = () => /Worksheet ready|could not read/.test(document.getElementById('status').textContent);

for (const name of wanted) {
  const r = { ok: false };
  out.engines[name] = r;
  let browser;
  try {
    browser = await ENGINES[name].launch();
    r.version = browser.version();
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.evaluate(() => {
      window.__said = [];
      new MutationObserver(() => window.__said.push(document.getElementById('status').textContent.trim()))
        .observe(document.getElementById('status'), { childList: true, characterData: true, subtree: true });
    });
    r.axe_start = await axe(page);

    // Keyboard only from here: Tab to the sample button, Enter, wait for the reading.
    let keys = 0;
    const press = async (k) => { keys++; await page.keyboard.press(k); };
    const active = () => page.evaluate(() => { const a = document.activeElement; return { id: a.id, type: a.type || '', name: a.name || '' }; });
    for (let i = 0; i < 12 && (await active()).id !== 'sample-photo'; i++) await press('Tab');
    assert.equal((await active()).id, 'sample-photo', 'sample button reachable by Tab');
    const t0 = Date.now();
    await press('Enter');
    await page.waitForFunction(READY, null, { timeout: 180000 });
    r.read_ms = Date.now() - t0;
    r.status = await page.textContent('#status');
    r.announcements = await page.evaluate(() => [...new Set(window.__said)]);
    r.focus_after_reading = (await active()).id;
    Object.assign(r, await page.evaluate(() => {
      const w = document.getElementById('worksheet');
      const c = [...w.querySelectorAll('input, textarea')];
      return { questions: w.querySelectorAll('fieldset.question').length, controls: c.length, unlabelled: c.filter((x) => !(x.labels && x.labels.length)).length, headings: w.querySelectorAll('h3, h4').length };
    }));
    assert.equal(r.questions, 8, 'eight questions');
    assert.equal(r.unlabelled, 0, 'every control labelled');
    assert.ok(r.announcements.length <= 10, 'live region stays quiet');
    r.axe_worksheet = await axe(page);
    const sheet = await page.locator('#worksheet').ariaSnapshot();
    r.aria = { named_groups: (sheet.match(/- '?group "/g) || []).length, textboxes: (sheet.match(/- textbox/g) || []).length, radios: (sheet.match(/- radio/g) || []).length };
    writeFileSync(`tests/out/aria-worksheet-${name}.txt`, sheet);

    // Answer everything with the keyboard and download.
    await page.focus('#build');
    await press('Enter');
    assert.equal((await active()).id, 'ws-title', 'focus moves to the worksheet title');
    const start = keys;
    const fill = { q4: 1, q5: 2 };
    const texts = { 'ws-name': 'Sam Example', 'ws-date': '2026-10-27', 'q1-a': 'evaporation', 'q2-a': 'condensation', 'q3-b1': 'precipitation', 'q7-a': 'More rain in autumn.', 'q8-p1': 'evaporation', 'q8-p2': 'precipitation' };
    let stops = 0;
    for (let i = 0; i < 80; i++) {
      await press('Tab');
      const a = await active();
      if (a.id === 'dl-answers') break;
      stops++;
      if (a.type === 'radio') {
        if (a.name === 'q6') await press('Space');
        else for (let d = 0; d < fill[a.name]; d++) await press('ArrowDown');
      } else if (texts[a.id]) { keys += texts[a.id].length; await page.keyboard.type(texts[a.id]); }
      else assert.fail('unexpected stop: ' + JSON.stringify(a));
    }
    assert.equal((await active()).id, 'dl-answers', 'download button reachable by Tab');
    r.keys_to_answer = keys - start;
    r.stops = stops;
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), press('Enter')]);
    const path = `tests/out/my-answers-${name}.txt`;
    await dl.saveAs(path);
    const answers = readFileSync(path, 'utf8');
    for (const must of ['Answer: evaporation', 'Answer: B. Oceans', 'Answer: C. The Sun', 'Answer: True', 'More rain in autumn.', 'Arrow 1: evaporation; Arrow 2: precipitation']) assert.ok(answers.includes(must), 'answers file has: ' + must);
    r.export_ok = true;
    r.focus_outline = await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return `${s.outlineStyle} ${s.outlineWidth}`; });

    // Walk back with quick Shift+Tab presses, several times: the status box must never cover the focused
    // control. On 29 Nov this caught Firefox leaving a control under the then-sticky box in some walks,
    // so a hit is re-measured after 600 ms and only counted if it is still there.
    let covered = 0;
    r.covered_stops = [];
    const WALKS = Number(process.env.WALKS || 6);
    const overlap = () => page.evaluate(() => {
      const a = document.activeElement;
      if (!a || a === document.body) return null;
      const b = a.getBoundingClientRect();
      const s = document.getElementById('status').getBoundingClientRect();
      const px = Math.min(b.bottom, s.bottom) - Math.max(b.top, s.top);
      return px > 0 && Math.min(b.right, s.right) - Math.max(b.left, s.left) > 0 ? { id: a.id || a.tagName, hidden_px: Math.round(px), of_px: Math.round(b.height) } : null;
    });
    for (let w = 0; w < WALKS; w++) {
      await page.focus('#dl-answers');
      for (let i = 0; i < 20; i++) {
        await page.keyboard.press('Shift+Tab');
        if (!(await overlap())) continue;
        await page.waitForTimeout(600);
        const hit = await overlap();
        if (hit) { covered++; r.covered_stops.push({ walk: w, stop: i, ...hit }); }
      }
    }
    r.backward_walks = WALKS;
    r.backward_stops_covered = covered;
    assert.equal(covered, 0, 'status box covers a focused control');
    r.axe_answered = await axe(page);
    await ctx.close();

    // 320 px
    const small = await browser.newContext({ viewport: { width: 320, height: 640 } });
    const sp = await small.newPage();
    await sp.goto(BASE, { waitUntil: 'networkidle' });
    await sp.click('#sample-scan');
    await sp.waitForFunction(READY, null, { timeout: 180000 });
    r.width_320 = await sp.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth, questions: document.querySelectorAll('#worksheet fieldset.question').length }));
    assert.ok(r.width_320.scrollWidth <= r.width_320.clientWidth, 'no sideways scroll at 320 px');
    r.axe_320 = await axe(sp);
    await small.close();

    // 400 % zoom (320 x 256 px): the progress and the result are on screen, not only in the status box
    r.zoom_400 = [];
    for (const sample of ['sample-photo', 'sample-scan']) {
      const z = await zoomProbe(browser, BASE, { width: 320, height: 256, sample });
      r.zoom_400.push(z);
      assert.ok(z.ok, 'message off screen at 320 x 256: ' + JSON.stringify(z));
    }

    r.js_errors = errors;
    const violations = [...r.axe_start, ...r.axe_worksheet, ...r.axe_answered, ...r.axe_320];
    assert.equal(violations.length, 0, 'axe violations: ' + JSON.stringify(violations));
    assert.equal(errors.length, 0, 'page errors: ' + errors.join(' | '));
    r.ok = true;
  } catch (e) {
    r.error = String((e && e.message) || e).slice(0, 1500);
    failed++;
  } finally {
    if (browser) await browser.close();
  }
}
if (server) server.kill();
writeFileSync(`tests/out/engines${LIVE ? '-live' : ''}.json`, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
if (failed) process.exitCode = 1;
