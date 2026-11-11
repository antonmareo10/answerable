import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanOcr } from '../js/clean.js';
import { parseWorksheet, questionsOf } from '../js/parse.js';

// Ground truth comes from the synthetic source page (samples/source/water-cycle.html).
const EXPECTED = ['blank', 'blank', 'blank', 'choice', 'choice', 'truefalse', 'long', 'multi'];
const read = (n) => readFileSync(new URL('./fixtures/' + n, import.meta.url), 'utf8');

for (const name of ['water-cycle-scan', 'water-cycle-photo']) {
  test(`${name}: cleanup and parse`, () => {
    const { text, removed } = cleanOcr(read(name + '.ocr.txt'));
    const ws = parseWorksheet(text);
    const qs = questionsOf(ws);
    assert.equal(ws.title, 'The Water Cycle');
    assert.equal(ws.bank.length, 5);
    assert.deepEqual(ws.sections.map((s) => s.heading), ['Part A: Fill in the blanks', 'Part B: Choose one answer', 'Part C: Explain']);
    assert.deepEqual(qs.map((q) => q.num), [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.equal(qs[3].options.length, 4);
    assert.equal(qs[4].options.length, 4);
    assert.deepEqual(qs[7].parts, ['Arrow 1', 'Arrow 2']);
    assert.ok(qs[7].needsPicture, 'diagram question must be flagged');
    assert.ok(removed.length >= 2, 'noise lines removed');
    assert.ok(!/Sips|SO re|ese ee/.test(text), 'ruled-line noise gone');
    // The scan loses the blank on Q2 and the photo loses blanks on Q1 and Q2,
    // so those fall back to a short answer field, which still works as a text box.
    const wrongKinds = qs.filter((q, i) => q.kind !== EXPECTED[i] && !(i < 2 && q.kind === 'short'));
    assert.deepEqual(wrongKinds.map((q) => q.num), []);
  });
}

test('figure line removes the picture warning', () => {
  const ws = parseWorksheet('T\nPart A: x\n1. Look at the diagram. Name it.\n[Figure: a sun over a lake]');
  assert.equal(ws.warnings.length, 0);
  assert.equal(questionsOf(ws)[0].figure, 'a sun over a lake');
});

test('question number jump is reported', () => {
  const ws = parseWorksheet('T\n1. a\n3. b');
  assert.ok(ws.warnings.some((w) => /jump from 1 to 3/.test(w)));
});

test('real sentences are not dropped as noise', () => {
  const { removed } = cleanOcr('The Water Cycle\n1. It is a big sun.\n2. Is it up?');
  assert.deepEqual(removed, []);
});

// Layouts seen on real worksheets (see tests/fixtures/real). Short made-up text, one pattern each.
const parse = (t) => questionsOf(parseWorksheet(t));

test('numbering styles: 1) (1) Q1 Question 1 Problem 1 and a bare number in sequence', () => {
  const qs = parse('T\n1) What is ice?\n(2) What is steam?\nQ3. What is rain?\nQuestion 4: What is snow?\nProblem 5\nWhat is hail?\n6 Name a gas that we breathe.');
  assert.deepEqual(qs.map((q) => q.num), [1, 2, 3, 4, 5, 6]);
  assert.equal(qs[4].text, 'What is hail?');
});

test('option styles: a. (a) A) bullets, and options on one line', () => {
  const qs = parse('T\n1. Pick one:\na. red\nb. blue\n2. Pick one:\n(a) red\n(b) blue\n(c) green\n3. Which is a mammal? A) Shark B) Whale C) Trout\n4. Pick one:\n• up\n• down');
  assert.deepEqual(qs.map((q) => [q.kind, q.options.length]), [['choice', 2], ['choice', 3], ['choice', 3], ['choice', 2]]);
  assert.equal(qs[2].text, 'Which is a mammal?');
  assert.equal(qs[2].options[1].text, 'Whale');
});

test('lettered items that ask something are sub-parts, not options', () => {
  const [q] = parse('T\n1. Use the table to answer the following questions.\na. What is the largest value?\nb. Explain how you found it.');
  assert.equal(q.kind, 'multi');
  assert.equal(q.parts.length, 2);
});

test('"Tick one" and "Select all" turn plain lines into radios and checkboxes', () => {
  const qs = parse('T\n1. Which word is a verb?\nTick one.\nrun\nblue\nhappy\n2. Select all the even numbers.\nA. 2\nB. 3\nC. 4');
  assert.equal(qs[0].kind, 'choice');
  assert.deepEqual(qs[0].options.map((o) => [o.text, o.marked]), [['run', false], ['blue', false], ['happy', false]]);
  assert.equal(qs[1].kind, 'checkbox');
});

test('matching rows become one field per item, with the other column as choices', () => {
  const [q] = parse('T\n1. Draw a line to match each word to its meaning.\nWord\tMeaning\nhuge\tvery small\ntiny\tvery big');
  assert.equal(q.kind, 'multi');
  assert.deepEqual(q.parts, ['huge', 'tiny']);
  assert.match(q.text, /Choices: very small, very big\./);
});

test('true/false forms: (TRUE, FALSE), T or F, a heading, and a blank before the number', () => {
  const qs = parse('T\n1. Ice floats. (TRUE, FALSE)\n2. Fish fly. T or F\nPart B: True or False\n____ 1. The Sun is a star.');
  assert.deepEqual(qs.map((q) => q.kind), ['truefalse', 'truefalse', 'truefalse']);
  assert.equal(qs[2].text, 'The Sun is a star.');
});

test('numbering that restarts in each part gets unique ids and no jump warning', () => {
  const ws = parseWorksheet('T\nPart 1 - Look\n1. What do you see?\n2. What is it?\nPart 2 - Think\n1. Why is it there?');
  assert.deepEqual(questionsOf(ws).map((q) => q.id), ['q1', 'q2', 'q1-2']);
  assert.equal(ws.sections[1].heading, 'Part 2: Think');
  assert.equal(ws.warnings.length, 0);
});

test('a sheet without numbers still gets a question for each line that asks', () => {
  const ws = parseWorksheet('Looking at a source\nMeet the source.\nWho made it?\nWhen was it made? What clues tell\nyou that?');
  assert.deepEqual(questionsOf(ws).map((q) => q.text), ['Who made it?', 'When was it made? What clues tell you that?']);
  assert.ok(ws.warnings.some((w) => /no question numbers/.test(w)));
});

test('cleanup drops page furniture and keeps a wrapped blank and short options after a cue', () => {
  const { text, removed } = cleanOcr('Quiz\n1. I live in the state of ______. Its capital is\n_________.\n2. Which is a colour? Tick one.\nred\nsix\nPage 2 of 4\nwww.example.gov/schools\n3. Name a river.   2 marks');
  const qs = parse(text);
  assert.equal(qs[0].blanks, 2);
  assert.equal(qs[1].options.length, 2);
  assert.equal(qs[2].text, 'Name a river.');
  assert.deepEqual(removed, ['Page 2 of 4', 'www.example.gov/schools']);
});

test('real worksheets: every question keeps a usable answer control', async () => {
  const { scoreAll } = await import('./score-real.mjs');
  const all = scoreAll();
  for (const r of Object.values(all)) {
    for (const x of r.rows.filter((row) => row.found)) {
      const q = x.g;
      if (q.kind === 'choice' || q.kind === 'checkbox') assert.ok(q.options.length >= 2);
      if (q.kind === 'multi') assert.ok(q.parts.length >= 1);
    }
  }
  // Regression floor at the numbers this branch reached (tests/fixtures/real/SOURCES.md).
  const total = Object.values(all).reduce((a, r) => ({ full: a.full + r.fullyRight, extra: a.extra + r.spurious }), { full: 0, extra: 0 });
  assert.ok(total.full >= 76, `fully right ${total.full} of 79`);
  assert.equal(total.extra, 0);
});

test('bullets that list what to include stay in the question and keep the answer box', () => {
  const [q] = parse('T\n1. Write about your weekend. Include:\n• the place\n• the food');
  assert.equal(q.kind, 'long');
  assert.match(q.text, /the place; the food$/);
});
