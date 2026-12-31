// tools/factcheck.mjs
//
// Strukturna provera research → skripta pre snimanja narracije (skil `at-script`, korak 4).
//
//   node tools/factcheck.mjs episodes/<slug> [--no-write]
//
// Zašto postoji: do 2026-12-06 nijedan alat nije poredio skriptu sa research-om ni sa izvorima,
// pa je vlasnik hvatao činjenične greške okom — a posle snimanja je skripta zamrznuta (pravilo 1),
// pa je svaka kasna ispravka novi ElevenLabs render i novi `align`.
//
// Šta meri: **vezu**, ne smisao. Element skripte (broj, datum, ime usred rečenice, navod) mora
// da stoji u `script_says` neke stavke iz `claims.json`; citat stavke mora da stoji doslovno u
// sačuvanom tekstu izvora; izvor mora stvarno biti pročitan (`status: full` + postojeći `cache`).
// Zato **BLOCKING 0 nije potvrda tačnosti** — tačan citat prepričan pogrešno („claimed" postane
// „killed") prolazi ovaj alat; to hvata korak 5 skila. Izveštaj to piše u prvom pasusu.
//
// Šta NE vidi (granica je i u SKILL.md, doslovno): ime na početku rečenice, ime malim slovom,
// naziv događaja kao opšta imenica („the mutiny"), i smisao.
//
// Predanje (TRADITION) se ne dokazuje (vlasnik, 2026-12-06): mit i legenda postoje samo kao
// prepričavanje, pa za njih nema A3 i sme sažetak umesto V5 — vidi schemas.md §6.4 tačka 7.
//
// Outro je izuzet od V1/V4/A4: to je formula kanala (schemas.md 5.10), a ime kanala usred
// rečenice bi bilo lažan V1 u svakoj epizodi. Outro i dalje meri V6 (30–42 reči).
//
// Exit code je funkcija isključivo BLOCKING nalaza (AGENTS §6); ADVISORY nikad.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseScript } from './align.mjs';
import { findBannedAudioTags } from './audio-tags.mjs';
import { EPISODE_FORMATS, SCRIPT_LIMITS, claimsErrors, countWords, isSplitMark, narrationParts, plural } from './contract.mjs';

export const CHECKS = ['V1', 'V2', 'V3', 'V4', 'V5', 'V6'];
export const ADVISORY = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6'];

const slash = (p) => p.split(path.sep).join('/');

// ---------------------------------------------------------------- poređenje teksta

/**
 * Kanonski oblik rečenice: tipografski navodnici, crtice i razmaci svedeni na ASCII, tri tačke
 * kao `...`. Čuva veličinu slova — V1 prepoznaje ime po velikom slovu.
 */
export function canon(s) {
  return String(s)
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟″«»]/g, '"')
    .replace(/[‐-―−]/g, '-')
    .replace(/…/g, '...')
    .replace(/[   ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Mala slova bez promene dužine (indeksi iz `canon` moraju da važe i posle). */
function lower(s) {
  const l = s.toLowerCase();
  return l.length === s.length ? l : s.replace(/[A-Z]/g, (c) => c.toLowerCase());
}

/**
 * Oblik za V2. Uz `canon` briše oznake referenci (`[12]`, `[a]`, `[citation needed]`): Wikipedia
 * ih umeće usred rečenice, pa bi doslovan citat bez njih inače pao.
 */
export function foldSource(s) {
  return lower(canon(String(s)
    .replace(/\[(?:\d+|[a-z]|note \d+|nb \d+|citation needed)\]/gi, '')))
    .replace(/ ([;,.:])/g, '$1');
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------------------------------------------------------------- V1: elementi rečenice

const NUM_WORDS = new Set(['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen',
  'nineteen', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety',
  'hundred', 'thousand', 'million', 'billion', 'dozen', 'dozens', 'hundreds', 'thousands',
  'millions', 'billions']);
// „first" nosi A4 (superlativ), „second" je i jedinica vremena — oba bi bila šum u V1.
const ORDINALS = new Set(['third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth',
  'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth',
  'seventeenth', 'eighteenth', 'nineteenth', 'twentieth', 'thirtieth', 'fortieth', 'fiftieth',
  'hundredth', 'thousandth']);
const MONTHS = new Set(['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December']);
const ERAS = new Set(['BC', 'BCE', 'AD', 'CE']);

const TOKEN = /\p{N}+(?:[.,]\p{N}+)*|[\p{L}\p{N}]+(?:['’.-][\p{L}\p{N}]+)*/gu;

/** Reč-broj: svi delovi („twenty-one") su brojevi; „one" sam ne nosi broj (No one, one of them). */
function numericWord(tok) {
  const parts = tok.toLowerCase().split('-');
  const ok = parts.every((p) => NUM_WORDS.has(p) || ORDINALS.has(p) || p === 'one');
  return { ok, strong: ok && parts.some((p) => NUM_WORDS.has(p) || ORDINALS.has(p)) };
}

/**
 * Elementi jedne rečenice koje skripta sme da izgovori samo uz stavku: broj (ciframa ili rečima),
 * datum (mesec, era, vek) i ime usred rečenice (veliko slovo, nije prva reč, nije „I").
 * @param {string} sentence kanonski oblik (`canon`)
 * @returns {Array<{kind: 'number'|'date'|'name', text: string, start: number, end: number,
 *   tokens: Array<{start: number, end: number}>}>}
 */
export function findElements(sentence) {
  const toks = [...sentence.matchAll(TOKEN)].map((m) => ({ text: m[0], start: m.index, end: m.index + m[0].length }));
  const gapIsSpace = (a, b) => /^\s+$/.test(sentence.slice(a.end, b.start));
  const out = [];
  const push = (kind, from, to) => out.push({
    kind, text: sentence.slice(toks[from].start, toks[to].end), start: toks[from].start, end: toks[to].end,
    tokens: toks.slice(from, to + 1).map(({ start, end }) => ({ start, end })),
  });

  for (let i = 0; i < toks.length; i++) {
    const t = toks[i].text;
    if (/^\p{N}/u.test(t)) { push('number', i, i); continue; }

    const nw = numericWord(t);
    if (nw.ok) {
      let j = i;
      let strong = nw.strong;
      for (;;) {
        const next = toks[j + 1];
        if (next && gapIsSpace(toks[j], next) && numericWord(next.text).ok) {
          j += 1; strong ||= numericWord(next.text).strong; continue;
        }
        const after = toks[j + 2];
        if (next && after && next.text.toLowerCase() === 'and' && gapIsSpace(toks[j], next)
          && gapIsSpace(next, after) && numericWord(after.text).ok) {
          j += 2; strong ||= numericWord(after.text).strong; continue;
        }
        break;
      }
      const cent = toks[j + 1];
      if (strong && cent && /^(century|millennium)$/i.test(cent.text) && gapIsSpace(toks[j], cent)) {
        push('date', i, j + 1); i = j + 1; continue;
      }
      if (strong) push('number', i, j);
      i = j;
      continue;
    }
    if (/^(century|millennium)$/i.test(t) && i > 0 && /^(first|second)$/i.test(toks[i - 1].text)
      && gapIsSpace(toks[i - 1], toks[i])) {
      // „First century" usred rečenice je već uzet kao ime — vek ga zamenjuje, ne duplira
      if (out.length && out.at(-1).start === toks[i - 1].start) out.pop();
      push('date', i - 1, i);
      continue;
    }
    if (MONTHS.has(t) || ERAS.has(t.replace(/\./g, ''))) { push('date', i, i); continue; }

    const isName = (k) => k > 0 && /^\p{Lu}/u.test(toks[k].text) && toks[k].text !== 'I'
      && !/^I['’]/.test(toks[k].text) && !MONTHS.has(toks[k].text) && !ERAS.has(toks[k].text.replace(/\./g, ''))
      && !numericWord(toks[k].text).ok;
    if (isName(i)) {
      let j = i;
      while (toks[j + 1] && gapIsSpace(toks[j], toks[j + 1]) && isName(j + 1)) j += 1;
      push('name', i, j);
      i = j;
    }
  }
  return out;
}

// ---------------------------------------------------------------- A6: zamenica bez imena

// Vlasnik, 2026-12-31: skripte deluju apstraktno jer piše „he", „it", „her enemies" tamo gde slušalac ne
// zna na koga se misli. Pisac zna, jer mu je research pred očima. Meri se samo ono što je jednoznačno:
// rečenica koja počinje zamenicom i nema nijedno ime. Uzrok i vezu između rečenica alat ne vidi.
const PRONOUN_START = /^"?(?:He|She|They|It|His|Her|Their|This|These|Those)\b/;
const VAGUE_RUN = 3;

/**
 * Mesta u telu skripte gde slušalac nema na koga da osloni zamenicu: prva rečenica pasusa
 * (`paragraph`) i tri ili više takvih rečenica zaredom (`run`, jedan nalaz po nizu).
 * @param {string} md
 * @returns {Array<{n: number, kind: 'paragraph'|'run', length: number, text: string}>} n = redni broj rečenice
 */
export function vagueSentences(md) {
  const text = String(md).replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/).filter((l) => !isSplitMark(l)).join('\n');
  const out = [];
  let n = 0;
  for (const block of text.split(/^## OUTRO/m)[0].split(/\n\s*\n/)) {
    if (!block.trim() || /^\s*#/.test(block)) continue;
    const list = parseScript(`## BODY\n\n${block.trim()}`).sentences.map((s) => canon(s.text));
    const vague = list.map((s) => PRONOUN_START.test(s) && !findElements(s).some((e) => e.kind === 'name'));
    for (let i = 0; i < list.length; i++) {
      if (!vague[i]) continue;
      let j = i;
      while (vague[j + 1]) j += 1;
      const length = j - i + 1;
      if (length >= VAGUE_RUN) out.push({ n: n + i + 1, kind: 'run', length, text: list[i] });
      else if (i === 0) out.push({ n: n + 1, kind: 'paragraph', length, text: list[0] });
      i = j;
    }
    n += list.length;
  }
  return out;
}

// ---------------------------------------------------------------- rečnici ADVISORY sloja

// A1: ograda u glasu za TRADITION / INTERPRETATION (channel-bible §3, 04-script.md l.62–69).
const HEDGES = ['according to', 'tradition', 'traditions', 'traditionally', 'legend', 'legends',
  'myth', 'myths', 'is said', 'are said', 'was said', 'were said', 'say', 'says', 'said', 'tell',
  'tells', 'told', 'by one count', 'by one account', 'one account', 'accounts', 'some say',
  'historians', 'scholars', 'historian', 'scholar', 'argues', 'argued', 'suggests', 'suggested',
  'calls', 'writes', 'wrote', 'disputed', 'debate', 'debated', 'perhaps', 'probably', 'possibly', 'may have',
  'might have', 'likely', 'reportedly', 'claimed', 'claims', 'claim', 'quoted', 'supposedly',
  'believed', 'believe', 'the story goes', 'we are told', 'no one knows', 'unclear', 'uncertain',
  'apparently', 'allegedly', 'estimate', 'estimates', 'estimated'];
// A2: raspon ili ograda kad se izvori razilaze u broju. „to" i „or" su namerno van spiska — stoje
// u skoro svakoj rečenici, pa bi A2 ućutao.
const RANGES = [...HEDGES, 'between', 'about', 'around', 'nearly', 'almost', 'roughly',
  'approximately', 'as many as', 'at least', 'up to', 'more than', 'fewer than', 'less than',
  'anywhere', 'range', 'disputed', 'reported'];
// A4: reči koje tvrde granicu sveta („prvi", „jedini") — la-navidad „first European settlement".
const SUPERLATIVES = ['first', 'only', 'largest', 'biggest', 'greatest', 'oldest', 'earliest',
  'longest', 'highest', 'richest', 'deadliest', 'bloodiest', 'never', 'unprecedented', 'unique'];

const wordsRe = (list) => new RegExp(`\\b(?:${list.map(escapeRe).join('|')})\\b`, 'gi');
const HEDGE_RE = wordsRe(HEDGES);
const RANGE_RE = wordsRe(RANGES);
const SUPER_RE = wordsRe(SUPERLATIVES);
const has = (re, s) => { re.lastIndex = 0; return re.test(s); };

// ---------------------------------------------------------------- jezgro

const inside = (a, b) => b.start <= a.start && b.end >= a.end;
const overlaps = (a, b) => a.start < b.end && b.start < a.end;
const sentenceTag = (n) => `rečenica ${String(n).padStart(2, '0')}`;
const snippet = (s, n = 70) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/**
 * Cela provera jedne epizode.
 * @param {string} dir folder epizode (`script.md`, `claims.json`, `.cache/sources/`)
 * @returns {{slug: string, findings: object[], signals: object[], stats: object, doc: object|null,
 *   sentences: object[], unread: object[], essential: object[]}}
 */
export function checkEpisode(dir) {
  const claimsFile = path.join(dir, 'claims.json');
  if (!fs.existsSync(claimsFile)) {
    throw new Error(`nema claims.json u ${slash(dir)} — pravi ga at-script, koraci 1–2 ` +
      '(node tools/sources.mjs fetch <url> --id S1 --kind <kind> <folder>)');
  }
  const findings = [];
  const signals = [];
  const blocking = (code, where, message) => findings.push({ code, where, message });
  const advise = (code, where, message) => signals.push({ code, where, message });
  const result = {
    slug: path.basename(path.resolve(dir)), findings, signals, doc: null, sentences: [],
    stats: { words: 0, script: false, wordLimit: SCRIPT_LIMITS.scriptWords, parts: [] }, unread: [], essential: [],
  };

  let doc = null;
  try {
    doc = JSON.parse(fs.readFileSync(claimsFile, 'utf8'));
  } catch (err) {
    blocking('V6', 'claims.json', `nije ispravan JSON: ${err.message}`);
  }
  if (doc) for (const e of claimsErrors(doc)) blocking('V6', 'claims.json', e);

  // ---- format epizode: samo plafon dužine ----
  const episodeFile = path.join(dir, 'episode.json');
  if (fs.existsSync(episodeFile)) {
    let format;
    try {
      format = JSON.parse(fs.readFileSync(episodeFile, 'utf8'))?.format;
    } catch (err) {
      blocking('V6', 'episode.json', `nije ispravan JSON: ${err.message}`);
    }
    if (format !== undefined && !EPISODE_FORMATS.includes(format)) {
      blocking('V6', 'episode.json', `format "${format}" van ${EPISODE_FORMATS.join('|')} (schemas.md 1.1)`);
    }
    if (format === 'documentary') result.stats.wordLimit = null; // bez granice (vlasnik, 2026-12-31)
  }

  // ---- skripta: oblik (V6) ----
  const scriptFile = path.join(dir, 'script.md');
  const md = fs.existsSync(scriptFile) ? fs.readFileSync(scriptFile, 'utf8') : null;
  let sentences = [];
  if (md !== null) {
    result.stats.script = true;
    const parsed = parseScript(md);
    let J = '';
    sentences = parsed.sentences.map((s, i) => {
      const c = canon(s.text);
      if (i) J += ' ';
      const start = J.length;
      J += c;
      return { ...s, n: i + 1, canon: c, start, end: J.length };
    });
    result.joined = J;
    for (const tag of findBannedAudioTags(md)) blocking('V6', 'script.md', `zabranjen audio tag ${tag} (04-script.md)`);
    const outro = sentences.filter((s) => s.section === 'outro');
    if (!outro.length) {
      blocking('V6', 'script.md', 'nema ## OUTRO sekcije (schemas.md 5.10)');
    } else {
      const n = outro.reduce((a, s) => a + countWords(s.text), 0);
      const { min, max } = SCRIPT_LIMITS.outroWords;
      if (n < min || n > max) blocking('V6', 'script.md', `outro ima ${n} reči, ugovor je ${min}–${max} (schemas.md 5.10)`);
    }
    result.stats.words = sentences.reduce((a, s) => a + countWords(s.text), 0);
    const limit = result.stats.wordLimit;
    if (limit !== null && result.stats.words > limit) {
      advise('A5', 'script.md', `${result.stats.words} reči (telo + outro) preko ~${limit} — ` +
        `procena 8 minuta; meri se trajanje snimka (pravilo 10)`);
    }
    for (const v of vagueSentences(md)) {
      advise('A6', sentenceTag(v.n), (v.kind === 'run'
        ? `${v.length} rečenice zaredom počinju zamenicom bez imena`
        : 'pasus počinje zamenicom bez imena') + ` — „${snippet(v.text)}“ (04-script.md, „Say who, what and why“)`);
    }
    result.stats.parts = narrationParts(md).map((p) => p.length);
    result.stats.parts.forEach((n, i) => {
      if (n > SCRIPT_LIMITS.partChars) {
        blocking('V6', 'script.md', `deo ${i + 1} ima ${n} znakova, a ElevenLabs prima ${SCRIPT_LIMITS.partChars} odjednom — ` +
          'podeli ga na granici pasusa redom NARRATION_SPLIT_MARK (pravilo 10)');
      }
    });
  }
  result.sentences = sentences;
  if (!doc || findings.some((f) => f.where === 'claims.json')) return result;
  result.doc = doc;

  // ---- izvori: šta je stvarno pročitano (V5 na nivou izvora) ----
  const sources = new Map(doc.sources.map((s) => [s.id, s]));
  const text = new Map();
  for (const s of doc.sources) {
    if (s.status !== 'full') continue;
    const file = path.join(dir, s.cache);
    if (!fs.existsSync(file)) {
      blocking('V5', s.id, `status full, a ${s.cache} ne postoji — izvor ne važi kao pročitan`);
      continue;
    }
    text.set(s.id, foldSource(fs.readFileSync(file, 'utf8')));
  }
  const read = (id) => text.has(id);

  // ---- V2: citat doslovno u tekstu izvora ----
  for (const c of doc.claims) {
    for (const sp of c.support) {
      if (read(sp.source) && !text.get(sp.source).includes(foldSource(sp.quote))) {
        blocking('V2', c.id, `citat iz ${sp.source} nije doslovno u ${sources.get(sp.source).cache}: „${snippet(sp.quote, 90)}“`);
      }
    }
  }

  // ---- veza skripta ↔ stavke ----
  const J = result.joined ?? '';
  const JL = lower(J);
  const says = [];
  const terms = [];
  for (const c of doc.claims) {
    for (const t of c.script_says) {
      const needle = lower(canon(t));
      let hit = false;
      for (let k = JL.indexOf(needle); needle && k !== -1; k = JL.indexOf(needle, k + 1)) {
        says.push({ start: k, end: k + needle.length, claim: c.id });
        hit = true;
      }
      if (md !== null && !hit) blocking('V3', c.id, `script_says „${snippet(t, 90)}“ nije u skripti`);
    }
  }
  for (const [term, id] of Object.entries(doc.terms)) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(canon(term))}(?![\\p{L}\\p{N}])`, 'gu');
    for (const m of J.matchAll(re)) terms.push({ start: m.index, end: m.index + m[0].length, claim: id });
  }
  const sentenceAt = (pos) => sentences.find((s) => pos >= s.start && pos < s.end) ?? sentences.at(-1);

  // navodi: parovi " u celoj skripti (navod sme da pređe granicu rečenice)
  const marks = [...J.matchAll(/"/g)].map((m) => m.index);
  const quotes = [];
  for (let i = 0; i + 1 < marks.length; i += 2) {
    const raw = { start: marks[i], end: marks[i + 1] + 1 };
    const inner = J.slice(marks[i] + 1, marks[i + 1]);
    const lead = inner.length - inner.trimStart().length;
    const body = inner.trim().replace(/[\s.,;:!?]+$/, '');
    quotes.push({ raw, span: { start: marks[i] + 1 + lead, end: marks[i] + 1 + lead + body.length }, text: body });
  }
  const body = sentences.filter((s) => s.section !== 'outro');
  const inBody = (pos) => body.some((s) => pos >= s.start && pos < s.end);
  if (marks.length % 2) {
    const s = sentenceAt(marks.at(-1));
    if (s.section !== 'outro') blocking('V4', sentenceTag(s.n), `neuparen navodnik — „${snippet(s.canon)}“`);
  }
  for (const q of quotes) {
    if (!inBody(q.raw.start) || !q.text) continue;
    if (!says.some((s) => inside(q.span, s))) {
      blocking('V4', sentenceTag(sentenceAt(q.raw.start).n), `navod bez stavke: „${snippet(q.text, 90)}“`);
    }
  }

  // ---- V1 ----
  for (const s of body) {
    const missing = [];
    for (const e of findElements(s.canon)) {
      const abs = { start: s.start + e.start, end: s.start + e.end };
      if (quotes.some((q) => overlaps(abs, q.raw))) continue; // navod meri V4
      const ok = e.kind === 'name'
        ? e.tokens.every((t) => {
          const span = { start: s.start + t.start, end: s.start + t.end };
          return says.some((x) => inside(span, x)) || terms.some((x) => inside(span, x));
        })
        : says.some((x) => inside(abs, x));
      if (!ok) missing.push(`„${e.text}“`);
    }
    if (missing.length) blocking('V1', sentenceTag(s.n), `bez stavke: ${missing.join(' · ')} — „${snippet(s.canon)}“`);
  }

  // ---- V5 na nivou stavke + ADVISORY ----
  const used = new Map(); // id -> rečenice u kojima se stavka javlja
  for (const x of [...says, ...terms]) {
    const s = sentenceAt(x.start);
    if (!used.has(x.claim)) used.set(x.claim, new Set());
    used.get(x.claim).add(s.n);
  }
  for (const c of doc.claims) {
    const readIds = [...new Set(c.support.map((sp) => sp.source).filter(read))];
    // E tabela je spisak za korak 5. Stavka koju je skripta trebalo da nosi ostaje u njoj i kad je
    // veza pukla (V3) ili izvor nije pročitan (V5): to su baš stavke koje recenzent mora da vidi
    // (acceptance test 2026-12-06: 986 -> 896 je izbacilo C05 iz tabele).
    if (c.weight === 'E' && (used.has(c.id) || c.script_says.length)) {
      result.essential.push({
        claim: c,
        read: readIds.map((id) => sources.get(id)),
        sentences: used.has(c.id) ? [...used.get(c.id)].sort((a, b) => a - b) : [],
      });
    }
    if (!used.has(c.id)) continue;
    if (!readIds.length) {
      const why = [...new Set(c.support.map((sp) => `${sp.source} ${sources.get(sp.source).status}`))].join(', ');
      // Predanje (mit, legenda, usmena priča) nema zvaničan zapis — živi u prepričavanju
      // (vlasnik, 2026-12-06). Zato mu je dovoljan i sažetak: dokaz da priča postoji u tom obliku,
      // ne da se desila. Nepročitan izvor (`not_read`) i dalje pada — to bi bila izmišljena priča.
      const summary = c.support.some((sp) => sources.get(sp.source).status === 'summary');
      if (c.category === 'TRADITION' && summary) {
        advise('A3', c.id, `predanje samo kroz sažetak (${why}) — dozvoljeno za TRADITION, ide u „Nije provereno“`);
      } else {
        blocking('V5', c.id, `skripta koristi stavku, a nijedan izvor nije pročitan (status full + cache): ${why}`);
      }
      continue;
    }
    const ownSays = says.filter((x) => x.claim === c.id).map((x) => sentenceAt(x.start));
    if (c.category !== 'RECORD') {
      for (const s of new Set(ownSays)) {
        if (!has(HEDGE_RE, s.canon)) {
          advise('A1', c.id, `${c.category} bez ograde u ${sentenceTag(s.n)} — „${snippet(s.canon)}“`);
        }
      }
    }
    if (c.variants.length) {
      for (const s of new Set(ownSays)) {
        if (!has(RANGE_RE, s.canon)) {
          const v = c.variants.map((x) => `${x.value} (${x.source})`).join(', ');
          advise('A2', c.id, `izvori se razilaze (${v}), a ${sentenceTag(s.n)} daje jedan broj bez raspona i ograde`);
        }
      }
    }
    // A3 meri oslonac samo za RECORD. Predanje se ne dokazuje drugim izvorom, a tumačenje je
    // po prirodi mišljenje jednog autora — za oba je jedan izvor normalan (vlasnik, 2026-12-06).
    if (c.weight === 'E' && c.category === 'RECORD') {
      const kinds = readIds.map((id) => `${id}, ${sources.get(id).kind}`);
      if (readIds.length === 1) advise('A3', c.id, `E stavka sa jednim pročitanim izvorom (${kinds[0]})`);
      else if (readIds.every((id) => sources.get(id).kind === 'tertiary')) {
        advise('A3', c.id, `E stavka samo na tertiary izvorima (${kinds.join('; ')})`);
      }
    }
  }
  for (const s of body) {
    const words = [...s.canon.matchAll(SUPER_RE)]
      .filter((m) => !quotes.some((q) => overlaps({ start: s.start + m.index, end: s.start + m.index + m[0].length }, q.raw)))
      .map((m) => m[0].toLowerCase());
    if (words.length) {
      advise('A4', sentenceTag(s.n), `superlativ „${[...new Set(words)].join('“, „')}“ — korak 5.2: izvor mora to da kaže izričito — „${snippet(s.canon)}“`);
    }
  }

  // ---- šta nije provereno (pravilo 34) ----
  for (const s of doc.sources) {
    if (read(s.id)) continue;
    const claims = doc.claims.filter((c) => c.support.some((sp) => sp.source === s.id)).map((c) => c.id);
    result.unread.push({ source: s, claims, usedClaims: claims.filter((id) => used.has(id)) });
  }

  const count = (k, v) => doc.claims.filter((c) => c[k] === v).length;
  Object.assign(result.stats, {
    claims: doc.claims.length,
    used: used.size,
    categories: { RECORD: count('category', 'RECORD'), TRADITION: count('category', 'TRADITION'), INTERPRETATION: count('category', 'INTERPRETATION') },
    sources: {
      full: doc.sources.filter((s) => read(s.id)).length,
      summary: doc.sources.filter((s) => s.status === 'summary').length,
      not_read: doc.sources.filter((s) => s.status === 'not_read').length,
      broken: doc.sources.filter((s) => s.status === 'full' && !read(s.id)).length,
    },
  });
  return result;
}

// ---------------------------------------------------------------- izveštaj

export const REPORT_HEADER =
  '<!-- DO-NOT-EDIT: generiše tools/factcheck.mjs iz script.md, claims.json i .cache/sources/ — ručne izmene se gube -->';

const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');

/** `factcheck-report.md`. Bez datuma i vremena: isti ulaz daje isti izveštaj. */
export function renderReport(r) {
  const L = [REPORT_HEADER, '', `# Factcheck — ${r.slug}`, ''];
  L.push('> **BLOCKING 0 nije potvrda istorijske tačnosti.** Znači samo da je veza skripta → stavka →',
    '> doslovan citat u sačuvanom tekstu izvora cela. Smisao (tvrdnja izvora predstavljena kao',
    '> činjenica, uzrok, ko i kada, šta je izostavljeno) proverava korak 5 skila `at-script`.', '');

  L.push('## Brojke', '');
  if (r.stats.script) {
    L.push(`- skripta: ${r.sentences.length} rečenica · ${r.stats.words} reči (telo + outro)` + (r.stats.wordLimit === null ? '' : ` / ~${r.stats.wordLimit}`));
    // samo kad je podeljena: izveštaji starih epizoda ostaju isti
    if (r.stats.parts.length > 1) L.push(`- delovi za ElevenLabs: ${r.stats.parts.join(' + ')} znakova / ${SCRIPT_LIMITS.partChars}`);
  } else {
    L.push('- skripta: **ne postoji** — provereni su samo citati (V2) i izvori (V5)');
  }
  if (r.doc) {
    const c = r.stats.categories;
    const s = r.stats.sources;
    L.push(`- stavke: ${r.stats.claims} (u skripti: ${r.stats.used}) · RECORD ${c.RECORD} · TRADITION ${c.TRADITION} · INTERPRETATION ${c.INTERPRETATION}`,
      `- izvori: pročitano (full + tekst) ${s.full} · summary ${s.summary} · not_read ${s.not_read}` +
      (s.broken ? ` · full bez teksta ${s.broken}` : ''));
  }
  L.push('');

  const list = (items) => (items.length ? items.map((f) => `- [${f.code}] ${f.where}: ${f.message}`) : ['- nema']);
  L.push(`## BLOCKING — ${r.findings.length}`, '', ...list(r.findings), '');
  L.push(`## ADVISORY — ${r.signals.length} (ne utiče na exit code; ulaz za korak 5)`, '', ...list(r.signals), '');

  if (r.doc) {
    L.push('## Nije provereno', '');
    if (!r.unread.length) L.push('- svi izvori iz registra su pročitani');
    for (const u of r.unread) {
      const st = u.source.status === 'full' ? 'full, ali bez teksta' : u.source.status;
      L.push(`- ${u.source.id} ${u.source.title} — ${st}` +
        (u.claims.length ? ` · stavke: ${u.claims.join(', ')}` : ' · nijedna stavka') +
        (u.usedClaims.length ? ` · **u skripti: ${u.usedClaims.join(', ')}**` : ''));
    }
    L.push('');

    L.push('## Stavke sa weight E u skripti — ulaz za korak 5', '',
      'Za svaku: otvori tekst izvora na mestu citata i zapiši presudu (ista · ispravljena · izbačena).', '',
      '| stavka | vrsta | pročitani izvori | rečenice | tvrdnja |', '|---|---|---|---|---|');
    for (const e of r.essential) {
      L.push(`| ${e.claim.id} | ${e.claim.category} | ${cell(e.read.map((s) => `${s.id} ${s.kind}`).join(', ') || '— (V5)')} | ` +
        `${e.sentences.length ? e.sentences.join(', ') : 'nije nađeno (V3)'} | ${cell(e.claim.text)} |`);
    }
    if (!r.essential.length) L.push('| — | — | — | — | nijedna E stavka nije u skripti |');
    L.push('');
  }
  return L.join('\n');
}

// ---------------------------------------------------------------- CLI

const USAGE = `node tools/factcheck.mjs <folder-epizode> [opcije]

  Strukturna provera skripte pre snimanja (skil at-script, korak 4). Piše
  <folder>/factcheck-report.md: BLOCKING (V1–V6, exit 1 ako ima ijedan nalaz)
  i ADVISORY (A1–A6, nikad ne menja exit code).

  BLOCKING 0 nije potvrda tačnosti — smisao proverava korak 5 skila.

  --no-write    ne piši factcheck-report.md, samo ispiši nalaze
  -h, --help    ovaj tekst`;

export function parseArgs(argv) {
  const out = { dir: null, write: true, help: false };
  for (const a of argv) {
    if (a === '--no-write') out.write = false;
    else if (a === '-h' || a === '--help') out.help = true;
    else if (a.startsWith('-')) throw new Error(`nepoznata opcija ${a}\n\n${USAGE}`);
    else if (out.dir === null) out.dir = a;
    else throw new Error(`višak argumenta ${a}\n\n${USAGE}`);
  }
  if (!out.help && !out.dir) throw new Error(`nedostaje folder epizode\n\n${USAGE}`);
  return out;
}

export async function main(argv) {
  const args = parseArgs(argv);
  if (args.help) {
    console.log(USAGE);
    return 0;
  }
  let dir = args.dir;
  if (!fs.existsSync(dir) && !dir.includes('/') && !dir.includes(path.sep)) dir = path.join('episodes', dir);
  if (!fs.existsSync(dir)) throw new Error(`folder epizode ne postoji: ${args.dir}`);

  const r = checkEpisode(dir);
  if (args.write) {
    const file = path.join(dir, 'factcheck-report.md');
    fs.writeFileSync(file, renderReport(r), 'utf8');
    console.log(`-> ${slash(file)}`);
  }
  for (const f of r.findings) console.log(`  [${f.code}] ${f.where}: ${f.message}`);
  console.log(`BLOCKING: ${r.findings.length} ${plural(r.findings.length, 'nalaz', 'nalaza', 'nalaza')}` +
    (r.findings.length ? ` (${[...new Set(r.findings.map((f) => f.code))].sort().join(' ')})` : '') +
    ' — strukturna provera, ne potvrda tačnosti');
  for (const s of r.signals) console.log(`  [${s.code}] ${s.where}: ${s.message}`);
  console.log(`ADVISORY: ${r.signals.length} ${plural(r.signals.length, 'signal', 'signala', 'signala')} — ne utiče na exit code`);
  return r.findings.length ? 1 : 0;
}

const invokedDirectly = process.argv[1]
  && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (invokedDirectly) {
  main(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(err.message);
      process.exit(1);
    });
}
