// Turns raw OCR output into plain text a person can read and fix by hand.
// Pure functions, no DOM, so they run in the browser and in the Node tests.
import { QUESTION_START, ITEM_START, PART_START, LIST_CUE } from './parse.js';

const OTHER_STRUCTURAL = /^(Word bank\b|Bank of terms\b|Name:|\[(Figure|Picture|Image|Diagram)\b)/i;
const LABEL_LINE = /^[A-Z][\w ()'/-]{0,30}?\d*:\s*(____)?$/;
const BLANKS_ONLY = /^(?:____\s*)+[.?!,;:)]*$/;

export function isStructural(line) {
  return QUESTION_START.test(line) || ITEM_START.test(line) || PART_START.test(line) || OTHER_STRUCTURAL.test(line)
    || (LABEL_LINE.test(line) && line.split(/\s+/).length <= 4);
}

// Page furniture: page numbers, web addresses, print time stamps, barcodes, "2 marks".
function isFurniture(t) {
  const words = t.split(/\s+/).length;
  if (/\bpage\s+\d+(\s+of\s+\d+)?\b/i.test(t) && words <= 8) return true;
  if (/(https?:\/\/|www\.|\b[\w-]+\.(gov|com|org|edu|net)\b)/i.test(t) && words <= 8) return true;
  if (/\b\d{1,2}:\d{2}\s?(AM|PM)\b/i.test(t) && /\b(19|20)\d\d\b/.test(t) && words <= 12) return true; // print time stamp
  if (/^\(?\[?\d+\s*marks?\]?\)?$/i.test(t)) return true;
  return t.split(/\s+/).every((w) => /^(?=.*\d)(?=.*[A-Za-z])[A-Za-z0-9]{6,}$/.test(w));
}

// Lines produced by ruled answer lines, diagram edges or handwriting-like texture.
export function looksLikeNoise(line) {
  const t = line.trim();
  if (!t) return true;
  if (isStructural(t)) return false;
  if (isFurniture(t)) return true;
  if (/[.?!]$/.test(t) && /[A-Za-z]{4,}/.test(t)) return false;
  const squeezed = t.replace(/\s+/g, '');
  const letters = (squeezed.match(/[A-Za-z]/g) || []).length;
  if (letters / squeezed.length < 0.5) return true;
  const tokens = t.split(/\s+/);
  const short = tokens.filter((w) => w.replace(/[^A-Za-z]/g, '').length <= 3).length;
  const hasRealWord = tokens.some((w) => w.replace(/[^A-Za-z]/g, '').length >= 5);
  return !hasRealWord && short / tokens.length >= 0.6;
}

function tidyLine(line) {
  let l = line.replace(/\t/g, '    ').replace(/\s+$/, '');
  // Stray marks before a label ("|    Arrow 1:"); a number before a sentence is a question number, so it stays.
  for (let i = 0; i < 3; i++) l = l.replace(/^(?:[^\w\s]{1,2}|[A-Za-z0-9])\s{3,}(?=\S)/, (m, at, s) => (/^[A-Za-z0-9]/.test(m) && !/:\s*(?:_+\s*)?$/.test(s.slice(m.length)) ? m : ''));
  l = l.replace(/\s{6,}[^\s]{1,2}$/, ' ____'); // blank followed by a stray mark
  l = l.replace(/(:)\s{6,}(?=\S)/g, '$1 ____ '); // "Name:      Date:"
  l = l.replace(/(?:_\s?){2,}_?/g, '____'); // underscores of any length
  l = l.replace(/\s+\(?\[?\d+\s*marks?\]?\)?$/i, ''); // "1 mark" printed beside an answer
  l = l.replace(/^\s+/, '').replace(/ {4,}/g, '\t').replace(/ {2,3}/g, ' ').trim(); // a wide gap is a column: keep it as a tab
  if (/^Name:/i.test(l)) l = 'Name: ____ Date: ____';
  return l;
}

const opensOn = (l) => QUESTION_START.test(l) && !/(?:[.?!:]|____)$/.test(l);

export function cleanOcr(raw) {
  const removed = [];
  const kept = [];
  const listed = new Set(); // lines kept as unmarked options
  let listing = false; // after "Tick one", "match each" and the like, short plain words are the options
  for (const line of String(raw).replace(/\r/g, '').split('\n')) {
    if (!line.trim()) continue;
    const l = tidyLine(line);
    if (!l) continue;
    if (QUESTION_START.test(l) || PART_START.test(l) || ITEM_START.test(l)) listing = false;
    if (LIST_CUE.test(l)) listing = true;
    // "____." finishing a question that wrapped is part of it, not a ruled answer line.
    if (BLANKS_ONLY.test(l) && kept.length && opensOn(kept[kept.length - 1])) kept.push(l);
    else if (listing && !isFurniture(l) && /^[A-Za-z][A-Za-z'’ \t-]*[.!?]?$/.test(l)) { kept.push(l); listed.add(kept.length - 1); }
    else if (looksLikeNoise(l)) removed.push(l);
    else kept.push(l);
  }
  // A running header or footer repeats on every page; questions and options do not.
  const key = (l) => l.toLowerCase().replace(/\s+/g, ' ');
  const counts = new Map();
  for (const l of kept) counts.set(key(l), (counts.get(key(l)) || 0) + 1);
  const unique = kept.filter((l, i) => {
    const repeated = i > 0 && !listed.has(i) && counts.get(key(l)) > 1 && !isStructural(l) && /^[^a-z]/.test(l) && !/[.?!:]$/.test(l) && l.split(/\s+/).length >= 3;
    if (repeated) removed.push(l);
    return !repeated;
  });
  // Join wrapped question lines ("... This is" + "called ____").
  const out = [];
  let open = false;
  for (const l of unique) {
    if (open && !isStructural(l) && out.length) {
      out[out.length - 1] += ' ' + l;
      open = !/(?:[.?!]|____)$/.test(l);
      continue;
    }
    out.push(l);
    open = opensOn(l);
  }
  return { text: out.join('\n'), removed };
}
