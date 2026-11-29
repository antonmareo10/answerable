// Check for people who zoom in a lot: 320 x 256 px is what a 1280 x 1024 screen shows at 400 %. While the page
// reads a picture, and when it finishes, the message must be on screen next to where the person is, not only
// in the status box at the top of the page. "Whole" allows 1 px for rounding.
// Used by e2e.mjs (Chromium) and engines.mjs (Firefox, WebKit).
const READY = () => /Worksheet ready|could not read/.test(document.getElementById('status').textContent);
const look = (page) => page.evaluate(() => {
  const vh = window.innerHeight;
  const box = (el) => { const b = el.getBoundingClientRect(); return { shown: b.height > 0, whole: b.height > 0 && b.top >= -1 && b.bottom <= vh + 1, part: b.height > 0 && b.bottom > 0 && b.top < vh }; };
  const copies = ['status', 'echo-load', 'echo-sheet'].map((id) => document.getElementById(id));
  const a = document.activeElement;
  return {
    text: copies[0].textContent,
    message_whole: copies.some((el) => el.textContent && box(el).whole),
    message_part: copies.some((el) => el.textContent && box(el).part),
    focus_part: !!a && a !== document.body && box(a).part,
    busy: !/Worksheet ready|could not read/.test(copies[0].textContent),
  };
});

export async function zoomProbe(browser, base, { width, height, sample = 'sample-photo', contextOptions = {} }) {
  const ctx = await browser.newContext({ viewport: { width, height }, ...contextOptions });
  const page = await ctx.newPage();
  await page.goto(base, { waitUntil: 'networkidle' });
  for (let i = 0; i < 12 && (await page.evaluate(() => document.activeElement.id)) !== sample; i++) await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  const r = { viewport: `${width}x${height}`, sample, checks_while_reading: 0, message_whole_on_screen: 0, message_partly_on_screen: 0, focused_button_on_screen: 0 };
  for (let i = 0; i < 1200; i++) {
    const s = await look(page);
    if (!s.busy) break;
    if (/^Reading|^Preparing/.test(s.text)) {
      r.checks_while_reading++;
      if (s.message_whole) r.message_whole_on_screen++;
      if (s.message_part) r.message_partly_on_screen++;
      if (s.focus_part) r.focused_button_on_screen++;
    }
    await page.waitForTimeout(150);
  }
  await page.waitForFunction(READY, null, { timeout: 180000 });
  await page.waitForTimeout(300);
  let s = await look(page);
  r.after_reading = { message_whole_on_screen: s.message_whole, message_partly_on_screen: s.message_part, focus: await page.evaluate(() => document.activeElement.id) };
  await page.focus('#build');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  s = await look(page);
  r.after_update = { message_whole_on_screen: s.message_whole, message_partly_on_screen: s.message_part, focus: await page.evaluate(() => document.activeElement.id) };
  await ctx.close();
  r.ok = r.checks_while_reading > 0 && r.message_whole_on_screen === r.checks_while_reading && r.focused_button_on_screen === r.checks_while_reading
    && r.after_reading.message_whole_on_screen && r.after_update.message_whole_on_screen;
  return r;
}
