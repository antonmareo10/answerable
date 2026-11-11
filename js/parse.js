// Parses the editable plain-text worksheet into a model the page can render as a real form.
// Understands the layouts printed worksheets use: "Part A" / "Part 1" / "Section 2" headings;
// questions numbered "1." "1)" "(1)" "Q1" "Question 1" "Problem 1", or a bare "1 " that continues the numbering;
// options or sub-parts marked "A." "a)" "(a)" "(i)" or bullets, one per line or several on one line;
// unmarked options after "Tick one" / "Check one or more"; rows to fill after "match each" or "in each row";
// "____" blanks, "Word bank: a, b, c", "Label:" lines and "[Figure: description]" for pictures.
// A tab (or 3+ spaces, kept from a wide gap on the page) separates columns. Anything it cannot place
// stays in the question text, so every question keeps at least a plain answer box.

const PART = /^(Part|Section)\s+([A-Z]|\d{1,2}|[IVX]{1,4})\b\s*[:.\-–—]?\s*(.*)$/i;
const NUMBERED = /^(?:____\s*)?(?:(\d{1,2})[.)]\s+|\((\d{1,2})\)\s+|(?:Q|Question|Problem|Exercise)\s*\.?\s*(\d{1,2})\b\s*[.):\-–]?\s*)(.*)$/i;
const BARE_NUMBER = /^(\d{1,2})\s+([A-Z(“"'].*)$/;
const ITEM = /^(?:\(([a-hA-H]|[ivx]{1,4})\)|([a-hA-H]|[ivx]{1,4})[.):])\s+(.*)$/;
const BULLET = /^[•●○◦▪■□☐❑◯*–-]\s+(.*)$/;
const BANK = /^(?:Word bank|Bank of terms|Word box|Words to use)\s*:\s*(.*)$/i;
const FIGURE = /^\[(?:Figure|Picture|Image|Diagram)\s*:\s*(.*?)\]?$/i;
const SUBLABEL = /^([A-Z][\w ()'/-]{0,30}?):\s*(?:____)?$/;
const LONG_START = /^(describe|explain|why|discuss|write|how|give|compare|outline|suggest|evaluate)\b/i;
const NEEDS_PICTURE = /\b(diagram|figure|picture|graph|chart|map|image|photo)\b/i;
const TRUE_FALSE = /\btrue\s*(?:or|\/|,|-|and)\s*false\b|\(\s*T\s*[/,]?\s*F\s*\)|\bT\s+or\s+F\b/i;
// Cues in the question that say how the lines after it are answered.
const PICK_MANY = /\b(?:(?:select|check|tick|circle|choose|mark|shade)\s+(?:all|every|two|three|one or more)\b|all that apply)/i;
const PICK_ONE = /\b(?:tick|check|circle|choose|select|mark|shade)\s+one\b/i;
const ROWS = /\b(?:in|for) each (?:row|box|line|sentence)\b|\bdraw (?:a )?lines? to\b|\bmatch (?:each|the)\b/i;
const MATCHING = /\bdraw (?:a )?lines? to\b|\bmatch (?:each|the)\b/i;
const SUBQ_START = /^(what|why|how|which|who|when|where|explain|describe|write|list|find|show|use|compare|calculate|give|draw|fill|complete|estimate|identify|predict|label|choose|decide|according)\b/i;
const TASK = /^(write|explain|describe|draw|create|design|make|compare|discuss|summari[sz]e|list|plan|research)\b/i;
const ASKS_TO_PICK = /\?\s*$|\b(?:which|choose|circle|select|pick|tick|underline)\b/i;
const FOLLOWING_QS = /\b(?:following|these) (?:questions|prompts)\b|\beach of the following\b/i;

// Shared with the OCR cleanup so it knows which lines start something new.
export const QUESTION_START = new RegExp(`${NUMBERED.source}|^\\d{1,2}\\s+[A-Z][a-z]+\\s+\\S+\\s+\\S+`, 'i');
export const ITEM_START = new RegExp(`${ITEM.source}|${BULLET.source}`);
export const PART_START = PART;
export const LIST_CUE = new RegExp(`${PICK_MANY.source}|${PICK_ONE.source}|${ROWS.source}`, 'i');

const flat = (s) => s.replace(/\s+/g, ' ').trim();
const isHeaderRow = (cells) => cells.length >= 2 && cells.length <= 5 && cells.every((c) => /^[A-Z][\w-]*(?: [A-Z][\w-]*)?$/.test(c));

// Splits "a. Oxygen b. Carbon c. Nitrogen" (alone, or after a question) into a stem and options.
function splitInline(line) {
  const re = /(^|\s)\(?([a-hA-H])[.)]\s+/g;
  const seq = [];
  let m;
  while ((m = re.exec(line))) {
    const k = { at: m.index + m[1].length, letter: m[2], end: re.lastIndex };
    const want = seq.length ? String.fromCharCode(seq[seq.length - 1].letter.charCodeAt(0) + 1) : null;
    if (!seq.length && /[aA]/.test(k.letter)) seq.push(k);
    else if (seq.length && k.letter === want) seq.push(k);
  }
  if (seq.length < 2) return null;
  return {
    stem: line.slice(0, seq[0].at).trim(),
    items: seq.map((k, i) => ({ letter: k.letter, text: flat(line.slice(k.end, i + 1 < seq.length ? seq[i + 1].at : undefined)) })),
  };
}

function matchQuestion(line, expectNext) {
  let m = line.match(NUMBERED);
  // "____ 1. The Sun is a star.": the answer goes in the blank before the number.
  if (m) return { num: Number(m[1] || m[2] || m[3]), text: (/^____/.test(line) ? '____ ' : '') + (m[4] || ''), worded: !!m[3] };
  m = line.match(BARE_NUMBER);
  // A bare "3 Tick the..." only counts when it continues the numbering and reads like a sentence.
  if (m && expectNext(Number(m[1])) && m[2].split(/\s+/).length >= 3) return { num: Number(m[1]), text: m[2] };
  return null;
}

// Two questions side by side ("1. 3 + 4 = ____ <gap> 2. 5 + 6 = ____") become two lines.
function splitColumns(lines) {
  const out = [];
  for (const line of lines) {
    const cells = line.split('\t').map((c) => c.trim()).filter(Boolean);
    if (cells.length > 1 && cells.slice(1).some((c) => NUMBERED.test(c))) {
      let cur = '';
      for (const c of cells) {
        if (cur && NUMBERED.test(c)) { out.push(cur); cur = c; } else cur = cur ? `${cur}\t${c}` : c;
      }
      if (cur) out.push(cur);
    } else out.push(line);
  }
  return out;
}

// For a sheet with no question numbers: each sentence group that asks something becomes a question.
function numberUnnumbered(lines) {
  const merged = [];
  for (const line of lines) {
    const prev = merged[merged.length - 1];
    if (prev && !/[.?!:;)"”]$/.test(prev) && /^[a-z(]/.test(line)) merged[merged.length - 1] = `${prev} ${line}`;
    else merged.push(line);
  }
  let n = 0;
  return merged.map((l, i) => (i > 0 && /\?/.test(l) && !BANK.test(l) && !FIGURE.test(l) ? `${++n}. ${l}` : l));
}

function parseLines(lines) {
  const ws = { title: '', subtitle: '', hasName: false, intro: [], bank: null, sections: [], warnings: [] };
  let section = { heading: null, items: [] };
  let q = null;
  let last = 0;
  const flush = () => { if (q) { section.items.push(finish(q, section)); q = null; } };
  // A part with no numbered question but a task ("Part 3: ... Write a news article ...") is one long answer.
  const closeSection = () => {
    const notes = section.items.filter((i) => i.kind === 'note');
    if (section.heading && notes.length && !section.items.some((i) => i.num) && TASK.test(notes[0].text)) {
      section.items = [finish({ num: 1, text: notes.map((n) => n.text).join(' '), options: [], parts: [], items: [], figure: '', mode: null }, section)];
    }
    if (section.heading || section.items.length) ws.sections.push(section);
  };
  const expectNext = (n) => n === last + 1 || (n === 1 && last === 0);

  for (const line of lines) {
    let m;
    let qm;
    if (!ws.title && !ws.sections.length && !section.items.length && !q && !matchQuestion(line, expectNext)) { ws.title = flat(line); continue; }
    if ((m = line.match(PART))) {
      flush();
      closeSection();
      const rest = flat(m[3]);
      section = { heading: `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2].toUpperCase()}${rest ? ': ' + rest : ''}`, items: [] };
      last = 0;
    } else if (q && q.worded && (m = line.match(/^(\d{1,2})[.)]\s+(.*)$/)) && Number(m[1]) === q.sub + 1) {
      // "Problem 2" followed by "1." and "2.": numbered sub-parts of that problem.
      q.sub += 1;
      q.items.push({ letter: m[1], text: flat(m[2]), marked: true });
    } else if ((qm = matchQuestion(line, expectNext))) {
      flush();
      q = { num: qm.num, text: '', options: [], parts: [], items: [], figure: '', mode: null, worded: qm.worded, sub: 0 };
      last = qm.num;
      addText(q, qm.text);
    } else if (q && (m = line.match(ITEM))) {
      const inline = splitInline(line);
      if (inline && !inline.stem) inline.items.forEach((it) => q.items.push({ ...it, marked: true }));
      else q.items.push({ letter: m[1] || m[2], text: flat(m[3]), marked: true });
    } else if (q && (m = line.match(BULLET))) {
      q.items.push({ letter: '', text: flat(m[1]), marked: false });
    } else if ((m = line.match(FIGURE))) {
      if (q) q.figure = m[1]; else section.items.push({ kind: 'figure', text: m[1] });
    } else if (/^Name\s*:/i.test(line)) {
      ws.hasName = true;
    } else if ((m = line.match(BANK))) {
      ws.bank = m[1].split(/[,;\t]/).map((w) => w.trim()).filter(Boolean);
    } else if (q && !q.mode && !q.items.length && (m = flat(line).match(SUBLABEL)) && flat(line).split(' ').length <= 4) {
      q.parts.push(m[1].trim());
    } else if (q) {
      addLine(q, line);
    } else if (!section.heading && !section.items.length && !ws.subtitle && !ws.intro.length) {
      ws.subtitle = flat(line);
    } else if (!section.heading && !section.items.length) {
      ws.intro.push(flat(line));
    } else {
      section.items.push({ kind: 'note', text: flat(line) });
    }
  }
  flush();
  closeSection();
  return ws;
}

// Question text. A cue in it ("Tick one", "Check one or more", "match each") sets how later lines are read.
function addText(q, text) {
  const inline = splitInline(text);
  if (inline && inline.stem) {
    q.text = q.text ? `${q.text} ${flat(inline.stem)}` : flat(inline.stem);
    inline.items.forEach((it) => q.items.push({ ...it, marked: true }));
  } else {
    q.text = q.text ? `${q.text} ${flat(text)}` : flat(text);
  }
  if (!q.mode) {
    if (ROWS.test(q.text)) q.mode = 'rows';
    else if (PICK_MANY.test(q.text)) q.mode = 'many';
    else if (PICK_ONE.test(q.text)) q.mode = 'one';
  }
}

function addLine(q, line) {
  const text = flat(line);
  const lastItem = q.items[q.items.length - 1];
  if (!q.mode) {
    if (lastItem && lastItem.marked) lastItem.text += ' ' + text; // a wrapped option or sub-part
    else addText(q, line);
    return;
  }
  // After a cue, each line is a thing to choose or a row to fill in; columns split on wide gaps.
  const cells = line.split('\t').map(flat).filter(Boolean);
  if (q.mode === 'rows') {
    if (!q.items.length && !q.header && /^(use|write|draw|tick|circle|join|you (can|may|will|should))\b/i.test(text) && cells.length === 1) { q.text += ' ' + text; return; }
    if (!q.items.length && !q.header && isHeaderRow(cells.length > 1 ? cells : text.split(' '))) { q.header = cells.length > 1 ? cells : text.split(' '); return; }
    if (lastItem && /^[a-z]/.test(text) && cells.length === 1) { lastItem.text += ' ' + text; return; }
    const matching = MATCHING.test(q.text) && cells.length > 1;
    q.items.push({ letter: '', text: matching ? cells[0] : text, marked: false, rest: matching ? cells.slice(1) : [] });
    return;
  }
  if (/____/.test(text)) { q.text += ' ' + text; return; } // a sentence to complete, not an option
  for (const c of cells.length > 1 ? cells : [text]) q.items.push({ letter: '', text: c, marked: false });
}

function looksLikeSubparts(q, items) {
  if (/\bwhich of the following\b/i.test(q.text)) return false;
  if (FOLLOWING_QS.test(q.text)) return true;
  const asks = items.filter((i) => /\?/.test(i.text) || SUBQ_START.test(i.text) || /____/.test(i.text)).length;
  return asks * 2 >= items.length;
}

const partLabel = (i) => (i.marked ? `${i.letter}. ${i.text}` : i.text);

function finish(q, section) {
  const items = q.items;
  const isTF = items.length === 2 && /^t(rue)?\.?$/i.test(items[0].text) && /^f(alse)?\.?$/i.test(items[1].text);
  let options = [];
  let parts = [...q.parts];
  // "Author:" followed by "Position:" lines: the question line is the first label.
  if (parts.length && /:$/.test(q.text) && q.text.split(' ').length <= 8) parts.unshift(q.text.replace(/:$/, '').trim());
  if (q.mode === 'rows' && items.length) {
    parts = parts.concat(items.map((i) => i.text));
    // Matching: the right-hand column is what to choose from. A grid ("tick one box in each row"): its column heads are.
    const right = items.flatMap((i) => i.rest || []);
    const choices = right.length ? right : (q.header || []).slice(1);
    if (choices.length) q.text += ` Choices: ${[...new Set(choices)].join(', ')}.`;
  } else if (items.length >= 2 && !isTF && !q.mode && items.every((i) => !i.marked) && !ASKS_TO_PICK.test(q.text) && !looksLikeSubparts(q, items)) {
    q.text += ' ' + items.map((i) => i.text).join('; '); // bullets that list information, not answers
  } else if (items.length >= 2 && !isTF) {
    if (q.mode === 'many' || q.mode === 'one' || !looksLikeSubparts(q, items)) {
      options = items.map((i, n) => ({ letter: i.marked ? i.letter : String.fromCharCode(65 + n), text: i.text, marked: i.marked }));
    } else {
      parts = parts.concat(items.map(partLabel));
    }
  } else if (items.length === 1) {
    if (looksLikeSubparts(q, items)) parts.push(partLabel(items[0]));
    else q.text += ' ' + partLabel(items[0]);
  }
  const blanks = (q.text.match(/____/g) || []).length;
  let kind;
  if (options.length >= 2) kind = q.mode === 'many' ? 'checkbox' : 'choice';
  else if (isTF || TRUE_FALSE.test(q.text) || (TRUE_FALSE.test(section.heading || '') && !parts.length)) {
    kind = 'truefalse';
    q.text = q.text.replace(/^____ /, '');
  }
  else if (parts.length) kind = 'multi';
  else if (blanks) kind = 'blank';
  else if (LONG_START.test(q.text) || /explain|write|describe/i.test(section.heading || '')) kind = 'long';
  else kind = 'short';
  return {
    num: q.num, text: q.text, options, parts, figure: q.figure,
    kind, blanks, needsPicture: NEEDS_PICTURE.test(q.text) && !q.figure,
  };
}

export function parseWorksheet(text) {
  const lines = splitColumns(String(text).replace(/\r/g, '').split('\n')
    .map((l) => l.replace(/\t/g, '   ').replace(/ {3,}/g, '\t').replace(/[  ]+/g, ' ').trim())
    .filter(Boolean));
  let ws = parseLines(lines);
  let unnumbered = false;
  if (!questionsOf(ws).length) {
    const again = parseLines(numberUnnumbered(lines));
    if (questionsOf(again).length) { ws = again; unnumbered = true; }
  }

  const qs = questionsOf(ws);
  const seen = new Map();
  for (const x of qs) {
    const n = (seen.get(x.num) || 0) + 1;
    seen.set(x.num, n);
    x.id = n === 1 ? `q${x.num}` : `q${x.num}-${n}`; // numbering can restart in each part
  }
  for (const x of qs) {
    if (x.needsPicture) ws.warnings.push(`Question ${x.num} refers to a picture. I cannot read pictures. Add a line like [Figure: what it shows] under the question.`);
  }
  if (unnumbered) ws.warnings.push('This sheet has no question numbers, so I made a question from each line that asks something. Check that none are missing.');
  if (!qs.length) ws.warnings.push('I found no numbered questions. Check that each question starts with a number and a full stop, like "1. ".');
  let prev = null;
  for (const s of ws.sections) {
    for (const x of s.items.filter((i) => i.num)) {
      const restart = x.num === 1 && prev && prev.section !== s;
      if (prev && x.num !== prev.num + 1 && !restart) ws.warnings.push(`Question numbers jump from ${prev.num} to ${x.num}. A question may be missing or misnumbered.`);
      prev = { num: x.num, section: s };
    }
  }
  return ws;
}

export function questionsOf(ws) {
  return ws.sections.flatMap((s) => s.items.filter((i) => i.num));
}
