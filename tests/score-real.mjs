// Scores the parser against hand-labelled real worksheets (tests/fixtures/real).
// Pure Node, no browser: text -> cleanOcr -> parseWorksheet, the same path the app takes
// when the learner accepts the recognised text without editing it.
// Usage: node tests/score-real.mjs [--split dev|holdout] [--detail] [--json]
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { cleanOcr } from '../js/clean.js';
import { parseWorksheet, questionsOf } from '../js/parse.js';

const dir = new URL('./fixtures/real/', import.meta.url);
const { worksheets } = JSON.parse(readFileSync(new URL('expected.json', dir), 'utf8'));
const args = process.argv.slice(2);
const split = args.includes('--split') ? args[args.indexOf('--split') + 1] : null;
const detail = args.includes('--detail');

const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const key = (s) => norm(s).replace(/ /g, '').slice(0, 12);
// short and long are both one free-text box; a question with a single blank is also one box.
const cls = (kind, blanks) => (kind === 'short' || kind === 'long' || (kind === 'blank' && (blanks ?? 1) <= 1) ? 'text' : kind);

function sameOptions(got, want) {
  if (got.length !== want.length) return false;
  const left = want.map(key);
  return got.every((o) => {
    const k = key(o.text);
    const i = left.findIndex((w) => w && (k.startsWith(w) || w.startsWith(k)) && k.length > 0);
    if (i < 0) return false;
    left[i] = null;
    return true;
  });
}

export function scoreOne(text, expected) {
  const ws = parseWorksheet(cleanOcr(text).text);
  const qs = questionsOf(ws);
  const used = new Set();
  let cursor = 0;
  const rows = expected.map((e) => {
    const want = norm(e.q);
    const hit = (i) => !used.has(i) && norm(qs[i].text).includes(want);
    let idx = -1;
    for (let i = cursor; i < qs.length && idx < 0; i++) if (hit(i)) idx = i;
    for (let i = 0; i < qs.length && idx < 0; i++) if (hit(i)) idx = i;
    if (idx < 0) return { e, found: false, type: false, structure: false };
    used.add(idx);
    cursor = idx + 1;
    const g = qs[idx];
    const okTypes = [e.type, ...(e.accept || [])].map((t) => cls(t, t === e.type ? e.blanks : 1));
    const type = okTypes.includes(cls(g.kind, g.blanks));
    let structure = type;
    if (type && (e.type === 'choice' || e.type === 'checkbox')) structure = sameOptions(g.options, e.options);
    else if (type && e.type === 'multi') structure = g.parts.length === e.parts;
    else if (type && e.type === 'blank' && e.blanks > 1) structure = g.blanks === e.blanks;
    return { e, g, found: true, type, structure };
  });
  const spurious = qs.filter((_, i) => !used.has(i));
  return { rows, spurious };
}

function summarise(rows, spurious) {
  const n = rows.length;
  const c = (f) => rows.filter(f).length;
  const opt = rows.filter((r) => r.e.type === 'choice' || r.e.type === 'checkbox');
  const multi = rows.filter((r) => r.e.type === 'multi');
  return {
    expected: n,
    found: c((r) => r.found),
    spurious: spurious.length,
    typeRight: c((r) => r.type),
    optionsRight: opt.filter((r) => r.structure).length,
    optionQuestions: opt.length,
    partsRight: multi.filter((r) => r.structure).length,
    multiQuestions: multi.length,
    fullyRight: c((r) => r.structure),
  };
}

export function scoreAll(only = null) {
  const out = {};
  for (const [id, w] of Object.entries(worksheets)) {
    if (only && w.split !== only) continue;
    const text = readFileSync(new URL(id + '.txt', dir), 'utf8');
    const { rows, spurious } = scoreOne(text, w.questions);
    out[id] = { split: w.split, ...summarise(rows, spurious), rows, spuriousList: spurious };
  }
  return out;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
const results = isMain ? scoreAll(split) : {};

const pct = (a, b) => (b ? `${a}/${b} (${Math.round((100 * a) / b)}%)` : '-');
function table(ids, label) {
  const tot = { expected: 0, found: 0, spurious: 0, typeRight: 0, optionsRight: 0, optionQuestions: 0, partsRight: 0, multiQuestions: 0, fullyRight: 0 };
  console.log(`\n${label}`);
  console.log('worksheet'.padEnd(28), 'found'.padEnd(12), 'extra', 'type right'.padEnd(13), 'options right'.padEnd(13), 'parts right'.padEnd(12), 'fully right');
  for (const id of ids) {
    const r = results[id];
    for (const k of Object.keys(tot)) tot[k] += r[k];
    console.log(id.padEnd(28), pct(r.found, r.expected).padEnd(12), String(r.spurious).padEnd(5), pct(r.typeRight, r.expected).padEnd(13),
      pct(r.optionsRight, r.optionQuestions).padEnd(13), pct(r.partsRight, r.multiQuestions).padEnd(12), pct(r.fullyRight, r.expected));
  }
  console.log('TOTAL'.padEnd(28), pct(tot.found, tot.expected).padEnd(12), String(tot.spurious).padEnd(5), pct(tot.typeRight, tot.expected).padEnd(13),
    pct(tot.optionsRight, tot.optionQuestions).padEnd(13), pct(tot.partsRight, tot.multiQuestions).padEnd(12), pct(tot.fullyRight, tot.expected));
  return tot;
}

if (!isMain) {
  // imported by the unit tests: print nothing
} else if (args.includes('--json')) {
  console.log(JSON.stringify(Object.fromEntries(Object.entries(results).map(([k, v]) => [k, { ...v, rows: undefined, spuriousList: undefined }])), null, 2));
} else {
  for (const s of ['dev', 'holdout']) {
    const ids = Object.keys(results).filter((id) => results[id].split === s);
    if (ids.length) table(ids, s === 'dev' ? 'DEV (used while fixing)' : 'HOLD-OUT (not looked at while fixing)');
  }
  table(Object.keys(results), 'ALL');
  if (detail) {
    for (const [id, r] of Object.entries(results)) {
      console.log(`\n--- ${id}`);
      for (const x of r.rows) {
        if (x.structure) continue;
        const want = `${x.e.type}${x.e.options ? '/' + x.e.options.length : ''}${x.e.parts ? '/' + x.e.parts : ''}${x.e.blanks ? '/' + x.e.blanks : ''}`;
        const got = x.found ? `${x.g.kind}${x.g.options.length ? '/' + x.g.options.length : ''}${x.g.parts.length ? '/' + x.g.parts.length : ''}${x.g.kind === 'blank' ? '/' + x.g.blanks : ''}` : 'NOT FOUND';
        console.log(`  want ${want.padEnd(14)} got ${got.padEnd(14)} ${x.e.q}`);
      }
      for (const s of r.spuriousList) console.log(`  extra: ${s.kind} "${s.text.slice(0, 70)}"`);
    }
  }
}
