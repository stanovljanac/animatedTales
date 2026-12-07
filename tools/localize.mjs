// tools/localize.mjs
//
// Prevod izabranog naslova, opisa i titlova epizode na španski, brazilski portugalski i hindi (es/pt/hi),
// kroz **besplatan Gemini API ključ** iz AI Studija (projekat bez billinga). Faza 5, 6. dec 2026.
//
//   node tools/localize.mjs episodes/<slug> --title N [--force]
//   node tools/localize.mjs --check-key
//
// Pet zahteva po epizodi: (1) naslov N + ceo opis → tri jezika + rečnik imena; (2–4) titlovi po jeziku
// kao niz {i, text} uz rečnik — vremena se ne šalju, vraćaju se iz originala; (5) povratni prevod
// naslova i opisa na engleski, za oko vlasnika. Svaki odgovor prolazi čiste provere (ispod); kad padne,
// ide **jedan** popravni zahtev sa spiskom grešaka, a kad ni on ne prođe, ništa se ne upisuje.
//
// Provere (BLOCKING za alat): isti broj i indeksi titlova, bez praznih; granice YouTube-a (contract.mjs);
// iste m:ss linije chaptera u opisu; rečnik dosledan; **brojevi** — smer original → prevod: svaki broj
// zapisan ciframa u originalu mora postojati u prevodu istog teksta, poredi se vrednost (9,860 = 9.860 =
// 9 860; devanagari cifre se svode na 0–9). Brojevi rečima se ne proveravaju, a višak cifara nije greška
// („twenty thousand" sme da postane „20.000"). Naše skripte ključne brojke i godine pišu ciframa.
// Smisao svake rečenice se NE proverava: bez prevoda gledaoci dobijaju YouTube-ov automatski prevod koji
// niko ne proverava.
//
// Šta Gemini dobija: samo izabrani naslov, opis (bez hashtagova) i tekst titlova epizode koja se
// objavljuje — sve to ionako postaje javno. Besplatan nivo: Google sme da koristi ulaz i izlaz za razvoj
// proizvoda, pa se nikad ne šalju ključevi, analitika, komentari, research ni skripte (schemas.md §7.3/5).
//
// Izlaz: episodes/<slug>/localize/meta.json + subtitles.<lang>.srt (komituju se). Ključ: promenljiva
// GEMINI_API_KEY ili %LOCALAPPDATA%\AnimatedTales\gemini-api-key.txt. Model: config.json → gemini.model.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { YT_LANGS, localizeMetaErrors, localizeSourceHash, safeLine, ytTextErrors } from './contract.mjs';
import { nameRe, parseChapters, parseDescription, parseTitles, wrapLines } from './publish.mjs';
import { APP_DIR } from './yt-stats.mjs';

export const GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta/';
/** Verzija promptova ispod. Beleži se u meta.json; promena ne obara stare prevode. */
export const PROMPT_VERSION = 1;
export const GEMINI_KEY_ENV = 'GEMINI_API_KEY';
export const GEMINI_KEY_FILE = path.join(APP_DIR, 'gemini-api-key.txt');

/** YouTube `pt` je opšti portugalski (`pt-PT` je zaseban, i18nLanguages.list 7. dec 2026) → brazilski. */
export const LANG_NAMES = { es: 'Spanish', pt: 'Brazilian Portuguese', hi: 'Hindi' };

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ------------------------------------------------------------------ provere

/** Vrednosti brojeva zapisanih ciframa: bez separatora hiljada, devanagari → 0–9, bez vodećih nula. */
export function numberValues(text) {
  const t = String(text).replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966));
  // indijsko grupisanje (1,00,000) · hiljade sa , . razmakom ili uskim razmakom · običan niz cifara
  const re = /\d{1,3}(?:,\d{2})+,\d{3}(?!\d)|\d{1,3}(?:[,.   ]\d{3})+(?!\d)|\d+/g;
  return (t.match(re) ?? []).map((m) => m.replace(/\D/g, '').replace(/^0+(?=\d)/, ''));
}

/** Brojevi iz originala kojih nema u prevodu (skup vrednosti; višak u prevodu nije greška). */
export function missingNumbers(orig, tr) {
  const have = new Set(numberValues(tr));
  return [...new Set(numberValues(orig))].filter((n) => !have.has(n));
}

/** m:ss (h:mm:ss) oznake chaptera u opisu, redom. */
export const chapterTimes = (desc) => parseChapters(String(desc)).map((c) => c.raw.split(/\s+/)[0]);

/** Ime iz rečnika koje stoji u originalu mora da stoji u prevodu u obliku iz rečnika. */
export function glossaryErrors(en, tr, glossary, lang) {
  const errs = [];
  const low = String(tr).toLowerCase();
  for (const [name, forms] of Object.entries(glossary ?? {})) {
    const form = forms?.[lang];
    if (!form || !nameRe(name).test(String(en))) continue;
    if (!low.includes(form.toLowerCase())) errs.push(`ime „${name}" mora biti „${form}"`);
  }
  return errs;
}

/** Naslov i opis jednog jezika prema originalu. */
export function textErrors(en, tr, glossary, lang) {
  const errs = ytTextErrors({ title: tr?.title, description: tr?.description ?? '' });
  if (typeof tr?.description !== 'string' || !tr.description.trim()) errs.push('opis je prazan');
  const a = chapterTimes(en.description);
  const b = chapterTimes(tr?.description ?? '');
  if (a.join(' ') !== b.join(' ')) errs.push(`opis: m:ss linije chaptera se ne poklapaju (original ${a.join(' ')}; prevod ${b.join(' ') || '—'})`);
  for (const n of missingNumbers(en.title, tr?.title ?? '')) errs.push(`naslov: fali broj ${n}`);
  for (const n of missingNumbers(en.description, tr?.description ?? '')) errs.push(`opis: fali broj ${n}`);
  for (const e of glossaryErrors(en.title, tr?.title ?? '', glossary, lang)) errs.push(`naslov: ${e}`);
  for (const e of glossaryErrors(en.description, tr?.description ?? '', glossary, lang)) errs.push(`opis: ${e}`);
  return errs;
}

/** Titlovi jednog jezika prema originalu: isti broj i indeksi, bez praznih, brojevi, rečnik. */
export function cueErrors(orig, tr, glossary, lang) {
  if (!Array.isArray(tr) || tr.length !== orig.length) {
    return [`original ima ${orig.length} titlova, prevod ${Array.isArray(tr) ? tr.length : 0}`];
  }
  const errs = [];
  orig.forEach((o, k) => {
    const t = tr[k];
    if (t?.i !== o.i) { errs.push(`indeks ${t?.i} na mestu ${k + 1} (očekivan ${o.i})`); return; }
    if (typeof t.text !== 'string' || !t.text.trim()) { errs.push(`titl ${o.i}: prazan tekst`); return; }
    if (/[<>]/.test(t.text)) errs.push(`titl ${o.i}: sadrži < ili >`);
    for (const n of missingNumbers(o.text, t.text)) errs.push(`titl ${o.i}: fali broj ${n}`);
    for (const e of glossaryErrors(o.text, t.text, glossary, lang)) errs.push(`titl ${o.i}: ${e}`);
  });
  return errs;
}

// ------------------------------------------------------------------ SRT

/** SRT → [{ i, time, text }]; vreme ostaje doslovno, tekst u jednom redu. */
export function parseSrt(text) {
  return String(text).replace(/^﻿/, '').replace(/\r\n/g, '\n').split(/\n[ \t]*\n/)
    .map((b) => b.trim().split('\n'))
    .filter((l) => l.length >= 2 && /^\d+$/.test(l[0].trim()) && l[1].includes('-->'))
    .map((l) => ({ i: Number(l[0].trim()), time: l[1].trim(), text: l.slice(2).join(' ').replace(/\s+/g, ' ').trim() }));
}

/** Tekst titla u redove do 42 znaka: jedan, dva ujednačena, ili više kad je prevod duži od dva reda. */
function wrapCue(text, max = 42) {
  if (text.length <= max) return [text];
  const two = wrapLines(text, max);
  if (two.every((l) => l.length <= max)) return two;
  const lines = [];
  let cur = '';
  for (const w of text.split(' ')) {
    if (cur && `${cur} ${w}`.length > max) { lines.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Isti indeksi i vremena kao original, nov tekst. */
export function buildSrt(cues, texts) {
  if (texts.length !== cues.length) throw new Error(`očekivano ${cues.length} tekstova titlova, dobijeno ${texts.length}`);
  return cues.map((c, k) => `${c.i}\n${c.time}\n${wrapCue(String(texts[k]).replace(/\s+/g, ' ').trim()).join('\n')}\n`).join('\n');
}

// ------------------------------------------------------------------ promptovi

const NUMBERS_RULE = '- Write every number with the digits 0-9, also in Hindi: never Devanagari digits, never number words, never Roman numerals. '
  + 'Keep every number that the English text writes with digits.';

export function titlePrompt({ title, description }) {
  return `TASK: TITLE_DESCRIPTION
You translate the YouTube title and description of one video from the English history and mythology channel "Animated Tales" into Spanish (es), Brazilian Portuguese (pt) and Hindi (hi), so that viewers find it by searching in their own language.

Rules:
- Translate faithfully. Do not add facts, claims, emojis or hashtags. Do not drop sentences.
- Keep the channel name "Animated Tales" in English.
${NUMBERS_RULE}
- The description ends with a "Chapters:" block. Keep the line "Chapters:" and every timestamp (m:ss) exactly as written, in the same order; translate only the chapter titles.
- Title: at most 100 characters. Description: at most 4500 bytes in UTF-8. Never use the characters < or >.
- Build a glossary of every proper name in the title and description (people, gods, places, peoples, named events): its usual form in each language. Use exactly these forms in your translations.

INPUT (JSON):
${JSON.stringify({ title, description })}

Answer with JSON only, in this shape:
{"glossary": {"<English name>": {"es": "...", "pt": "...", "hi": "..."}}, "es": {"title": "...", "description": "..."}, "pt": {"title": "...", "description": "..."}, "hi": {"title": "...", "description": "..."}}`;
}

export function cuesPrompt(lang, cues, glossary) {
  const names = Object.fromEntries(Object.entries(glossary ?? {}).map(([k, v]) => [k, v?.[lang]]).filter(([, v]) => v));
  return `TASK: SUBTITLES ${lang}
You translate the English subtitles of one video from the history and mythology channel "Animated Tales" into ${LANG_NAMES[lang]} (${lang}).

Rules:
- One output item per input item, with the same "i", in the same order. Never merge, split, drop or add items.
- Items are consecutive fragments of spoken sentences. Translate so that they read naturally one after another, but keep each item's meaning inside that item.
${NUMBERS_RULE} Keep each such number in the same item.
- Use exactly these forms of names: ${JSON.stringify(names)}
- Keep items short: a subtitle is read in a few seconds. Never use the characters < or >.

INPUT (JSON):
${JSON.stringify({ cues: cues.map((c) => ({ i: c.i, text: c.text })) })}

Answer with JSON only, in this shape:
{"cues": [{"i": 1, "text": "..."}]}`;
}

export function backPrompt(langs) {
  return `TASK: BACK_TRANSLATION
Translate each of these titles and descriptions back into English, literally, so that an English speaker can check what they say. Do not improve, shorten or correct them.

INPUT (JSON):
${JSON.stringify(langs)}

Answer with JSON only, with the same keys:
{"<lang>": {"title": "...", "description": "..."}}`;
}

/** Popravni zahtev: isti zadatak + prethodni odgovor + spisak grešaka (srpski, uz legendu na engleskom). */
export function fixPrompt(prompt, previous, errors) {
  return `${prompt}

TASK: FIX
Your previous answer (below) broke the rules listed after it. The list is in Serbian: "fali broj N" = the number N is missing from that item; "m:ss linije" = the chapter timestamps differ; "ime X mora biti Y" = use the glossary form Y; "titl N" = subtitle item N; "naslov" = title; "opis" = description; "prazan" = empty. Return the complete corrected JSON in the same shape, changing only what is needed.

PREVIOUS ANSWER:
${JSON.stringify(previous)}

ERRORS:
${errors.map((e) => `- ${e}`).join('\n')}`;
}

// ------------------------------------------------------------------ Gemini

function geminiError(status, body, model) {
  const st = body?.error?.status ?? '';
  const msg = body?.error?.message ?? '';
  if (status === 429 || st === 'RESOURCE_EXHAUSTED') return 'Gemini: kvota besplatnog nivoa je potrošena (po minutu ili po danu) — sačekaj i pokreni ponovo';
  if (/API key/i.test(msg) || st === 'UNAUTHENTICATED') return 'Gemini: ključ nije ispravan — napravi ga ponovo u AI Studiju (docs/TECH.md §5.11)';
  if (status === 403 || st === 'PERMISSION_DENIED') return 'Gemini: ključ nema pristup Gemini API-ju — proveri projekat ključa u AI Studiju';
  if (status === 404 || st === 'NOT_FOUND') return `Gemini: model „${model}" ne postoji — node tools/localize.mjs --check-key ispisuje dostupne`;
  return `Gemini: HTTP ${status}${st ? ` (${st})` : ''} — ${msg || 'nepoznata greška'}`;
}

/** Jedan zahtev generateContent sa JSON odgovorom. Ključ u zaglavlju, nikad u URL-u. */
export async function gemini(prompt, { model, key, fetch: f = fetch }) {
  const res = await f(`${GEMINI_API}models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
    }),
    signal: AbortSignal.timeout(180_000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(geminiError(res.status, body, model));
  const cand = body.candidates?.[0];
  const text = (cand?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('');
  if (!text) {
    const why = cand?.finishReason ?? body.promptFeedback?.blockReason ?? 'bez razloga';
    throw new Error(`Gemini nije vratio tekst (${why})`);
  }
  try {
    return JSON.parse(text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ''));
  } catch {
    throw new Error('Gemini nije vratio ispravan JSON — pokreni ponovo');
  }
}

// ------------------------------------------------------------------ tok

/** Ulaz prevoda iz fajlova epizode: izabrani naslov, opis sa chapterima (bez hashtagova), titlovi. */
export function loadSource(dir, titleN) {
  const pub = path.join(dir, 'publish.md');
  const sub = path.join(dir, 'subtitles.srt');
  if (!fs.existsSync(pub)) throw new Error(`publish.md ne postoji u ${dir}`);
  if (!fs.existsSync(sub)) throw new Error(`subtitles.srt ne postoji — pokreni node tools/publish.mjs ${dir}`);
  const publishText = fs.readFileSync(pub, 'utf8');
  const srt = fs.readFileSync(sub, 'utf8');
  const titles = parseTitles(publishText.replace(/\r\n/g, '\n'));
  const t = titles.find((x) => x.n === titleN);
  if (!t) throw new Error(`naslov ${titleN} ne postoji u publish.md (TITLE OPTIONS ima ${titles.length})`);
  const description = parseDescription(publishText);
  if (!description) throw new Error('publish.md nema DESCRIPTION');
  const cues = parseSrt(srt);
  if (!cues.length) throw new Error('subtitles.srt nema titlova');
  return { publishText, srt, title: t.title, description, cues };
}

/** Prevod je svež kad je otisak izvora isti i svi fajlovi postoje. */
export function isFresh(dir, meta, titleN) {
  if (!meta) return false;
  let s;
  try { s = loadSource(dir, titleN); } catch { return false; }
  return meta.title_n === titleN
    && meta.source_hash === localizeSourceHash({ publishText: s.publishText, srt: s.srt, titleN })
    && YT_LANGS.every((l) => fs.existsSync(path.join(dir, 'localize', `subtitles.${l}.srt`)));
}

const shapeErrors = (out, keys) => keys.flatMap((l) => (out?.[l] && typeof out[l].title === 'string' && typeof out[l].description === 'string'
  ? [] : [`${l}: nema {title, description}`]));

/**
 * Pet zahteva (+ najviše po jedan popravni) → { meta, srts }. Ne piše na disk.
 * @param {{dir: string, titleN: number, model: string, key: string, fetch?: Function, log?: Function}} o
 */
export async function runLocalize({ dir, titleN, model, key, fetch: f = fetch, log = () => {} }) {
  const src = loadSource(dir, titleN);
  const en = { title: src.title, description: src.description };
  const ask = async (label, prompt, validate) => {
    log(`  Gemini: ${label}`);
    const out = await gemini(prompt, { model, key, fetch: f });
    const errs = validate(out);
    if (!errs.length) return out;
    log(`  Gemini: ${label} — ${errs.length} grešaka, popravni zahtev`);
    const fixed = await gemini(fixPrompt(prompt, out, errs), { model, key, fetch: f });
    const errs2 = validate(fixed);
    if (errs2.length) throw new Error(`prevod (${label}) ne prolazi proveru ni posle popravke — ništa nije upisano:\n  - ${errs2.join('\n  - ')}`);
    return fixed;
  };

  const meta1 = await ask('naslov i opis', titlePrompt(en), (out) => {
    const errs = shapeErrors(out, YT_LANGS);
    if (out?.glossary === null || typeof out?.glossary !== 'object' || Array.isArray(out.glossary)) errs.push('glossary nije objekat');
    else for (const [name, tr] of Object.entries(out.glossary)) for (const l of YT_LANGS) if (typeof tr?.[l] !== 'string' || !tr[l].trim()) errs.push(`glossary „${name}": nema ${l}`);
    if (errs.length) return errs;
    return YT_LANGS.flatMap((l) => textErrors(en, out[l], out.glossary, l).map((e) => `${l}: ${e}`));
  });
  const glossary = meta1.glossary;

  const cueTexts = {};
  for (const l of YT_LANGS) {
    const out = await ask(`titlovi ${l}`, cuesPrompt(l, src.cues, glossary), (o) => cueErrors(src.cues, o?.cues, glossary, l).map((e) => `${l}: ${e}`));
    cueTexts[l] = out.cues.map((c) => c.text);
  }

  const back = await ask('povratni prevod', backPrompt(Object.fromEntries(YT_LANGS.map((l) => [l, { title: meta1[l].title, description: meta1[l].description }]))),
    (o) => shapeErrors(o, YT_LANGS));

  const meta = {
    source_hash: localizeSourceHash({ publishText: src.publishText, srt: src.srt, titleN }),
    title_n: titleN,
    title_en: src.title,
    model,
    prompt_version: PROMPT_VERSION,
    glossary,
    langs: Object.fromEntries(YT_LANGS.map((l) => [l, {
      title: meta1[l].title,
      description: meta1[l].description,
      cues: src.cues.length,
      back: { title: back[l].title, description: back[l].description },
    }])),
  };
  return { meta, srts: Object.fromEntries(YT_LANGS.map((l) => [l, buildSrt(src.cues, cueTexts[l])])) };
}

/** Upis u episodes/<slug>/localize/ posle provere ugovora. */
export function writeLocalize(dir, { meta, srts }) {
  const errs = localizeMetaErrors(meta);
  if (errs.length) throw new Error(`localize/meta.json ne prolazi ugovor:\n  - ${errs.join('\n  - ')}`);
  const out = path.join(dir, 'localize');
  fs.mkdirSync(out, { recursive: true });
  for (const l of YT_LANGS) fs.writeFileSync(path.join(out, `subtitles.${l}.srt`), srts[l]);
  fs.writeFileSync(path.join(out, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
}

// ------------------------------------------------------------------ CLI

export const USAGE = `node tools/localize.mjs episodes/<slug> --title N [--force]
                    naslov N iz publish.md + opis + subtitles.srt -> es/pt/hi u episodes/<slug>/localize/
node tools/localize.mjs --check-key
                    proba ključa i modela (bez generisanja)
Ključ: ${GEMINI_KEY_ENV} ili ${GEMINI_KEY_FILE}   Model: config.json -> gemini.model   (docs/TECH.md §5.11)`;

export const GEMINI_KEY_HELP = `Nema Gemini API ključa. Napravi ga (besplatno, ~3 minuta):
  1. https://aistudio.google.com/apikey → Create API key, u projektu BEZ billinga
     (billing na projektu gasi besplatan nivo i prevod počinje da se naplaćuje)
  2. Sačuvaj ključ u ${GEMINI_KEY_FILE}
     (ili promenljiva okruženja ${GEMINI_KEY_ENV})
Gemini dobija samo naslov, opis i titlove epizode koja se objavljuje. Detaljnije: docs/TECH.md §5.11`;

export function parseArgs(argv) {
  const a = { dir: null, titleN: null, checkKey: false, force: false, help: false, error: null };
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i];
    if (x === '--title') {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n < 1) { a.error = '--title traži broj naslova iz publish.md (1–5)'; break; }
      a.titleN = n;
    } else if (x === '--check-key') a.checkKey = true;
    else if (x === '--force') a.force = true;
    else if (x === '--help' || x === '-h') a.help = true;
    else if (!x.startsWith('--') && !a.dir) a.dir = x;
    else { a.error = `nepoznat argument: ${x}`; break; }
  }
  if (!a.error && !a.help && !a.checkKey) {
    if (!a.dir) a.error = 'zadaj folder epizode (episodes/<slug>)';
    else if (!a.titleN) a.error = '--title N: koji naslov iz publish.md ide na YouTube (prevodi se samo on)';
  }
  return a;
}

export function loadGeminiKey({ env = process.env, file = GEMINI_KEY_FILE } = {}) {
  const fromEnv = env[GEMINI_KEY_ENV]?.trim();
  if (fromEnv) return fromEnv;
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').replace(/^﻿/, '').trim() || null;
  return null;
}

async function checkKey(model, key) {
  const get = (u) => fetch(u, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(20_000) });
  const res = await get(`${GEMINI_API}models/${model}`);
  const body = await res.json().catch(() => ({}));
  if (res.ok) {
    console.log(`ključ radi: ${model} (${safeLine(body.displayName ?? '')}), ulaz do ${body.inputTokenLimit ?? '?'} tokena`);
    console.log('Podsetnik: projekat ključa mora biti bez billinga — tada je prevod besplatan (i Google sme da koristi ulaz).');
    return 0;
  }
  console.error(geminiError(res.status, body, model));
  if (res.status === 404) {
    const list = await (await get(`${GEMINI_API}models?pageSize=200`)).json().catch(() => ({}));
    const names = (list.models ?? []).filter((m) => (m.supportedGenerationMethods ?? []).includes('generateContent'))
      .map((m) => String(m.name).replace(/^models\//, '')).filter((n) => /flash/.test(n));
    console.error(`dostupni flash modeli: ${names.map((n) => safeLine(n, 60)).join(', ') || '—'} → upiši jedan u config.json gemini.model`);
  }
  return 1;
}

async function main(argv) {
  const args = parseArgs(argv);
  if (args.help) { console.log(USAGE); return 0; }
  if (args.error) { console.error(`${args.error}\n\n${USAGE}`); return 2; }
  const config = JSON.parse(fs.readFileSync(path.join(HERE, 'config.json'), 'utf8'));
  const model = config.gemini?.model;
  if (!model) { console.error('config.json nema gemini.model'); return 1; }
  const key = loadGeminiKey();
  if (!key) { console.error(GEMINI_KEY_HELP); return 1; }
  if (args.checkKey) return checkKey(model, key);

  const dir = path.resolve(args.dir);
  const metaFile = path.join(dir, 'localize', 'meta.json');
  const old = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')) : null;
  if (!args.force && isFresh(dir, old, args.titleN)) {
    console.log(`prevod je svež (isti publish.md, subtitles.srt i naslov ${args.titleN}) — --force za ponovni prevod`);
    return 0;
  }
  if (old && old.title_n !== args.titleN) console.log(`stari prevod je za naslov ${old.title_n}; prevodi se naslov ${args.titleN}`);
  const r = await runLocalize({ dir, titleN: args.titleN, model, key, log: (x) => console.log(x) });
  writeLocalize(dir, r);
  console.log(`\nlocalize/ · ${model} · prompt v${PROMPT_VERSION} · ${Object.keys(r.meta.glossary).length} imena u rečniku`);
  for (const l of YT_LANGS) {
    console.log(`  ${l}: ${safeLine(r.meta.langs[l].title)}\n      ↩ ${safeLine(r.meta.langs[l].back.title)}`);
  }
  console.log('Povratni prevod opisa je u localize/meta.json (langs.<jezik>.back) — pročitaj ga pre uploada.');
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (err) => {
    console.error(err.message ?? String(err));
    process.exitCode = 1;
  });
}
