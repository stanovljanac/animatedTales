// tools/localize.mjs
//
// Prevod izabranog naslova, opisa i titlova epizode na španski, brazilski portugalski i hindi (es/pt/hi).
// Prevode Claude agenti u Claude Code-u, a ovaj alat priprema zadatke, proverava prevode i upisuje ih.
//
//   node tools/localize.mjs episodes/<slug> --title N --prepare [--force]   zadaci u .cache/localize/
//   node tools/localize.mjs episodes/<slug> --title N --check [text|es|pt|hi]   provera nacrta, bez upisa
//   node tools/localize.mjs episodes/<slug> --title N --import               provera svega + upis u localize/
//
// Uz publish paket, pre izbora naslova (25. dec 2026): opis i titlovi ne zavise od naslova, pa se prevode odmah,
// zajedno sa svim naslovima iz TITLE OPTIONS. Posle izbora nema novog prevoda, samo `--pick`:
//
//   node tools/localize.mjs episodes/<slug> --title all --prepare|--check [deo]|--import   → localize/pack.json
//   node tools/localize.mjs episodes/<slug> --title N --pick      pack.json → localize/meta.json (čita ga yt-publish)
//
// Povod: la-navidad je postala javna bez prevoda, jer je prevod čekao izbor naslova koji niko nije zapisao.
//
// Zašto agenti, a ne API (odluka vlasnika, 11. dec 2026): do tada je prevodio besplatan Gemini ključ. Na
// greek-gods-compilation je prošao tek iz šestog pokušaja posle 14 neuspelih: besplatan nivo često vraća
// HTTP 503 jer prednost imaju plaćeni korisnici, ponekad neispravan JSON, a rečnik imena mu odluta od
// sopstvenog prevoda. Ključ je obrisan, Gemini se više ne koristi. Prevod na pretplati ne košta novac,
// troši samo limit.
//
// Tok (TECH §5.11):
//   1. --prepare      → .cache/localize/task-text.md: glavni agent piše text.json (rečnik imena + naslov
//                       i opis na tri jezika). Rečnik pravi jedan agent, da sva tri jezika imaju ista imena.
//   2. --prepare      → kad text.json prođe proveru: task-es.md, task-pt.md, task-hi.md, po jedan za
//                       subagenta. Subagent prevodi titlove sa gotovim rečnikom i radi **povratni prevod**
//                       naslova i opisa svog jezika. Povratni prevod tako radi neko ko nije prevodio, pa
//                       je nezavisna provera smisla za vlasnika.
//   3. --check <deo>  → subagent sam proveri svoj cues.<lang>.json pre nego što javi da je gotov.
//   4. --import       → sve provere nad svim nacrtima; upis tek kad sve prođe. Pad jednog jezika traži
//                       ponavljanje samo tog jezika.
//
// Provere (BLOCKING za alat): isti broj i indeksi titlova, bez praznih; granice YouTube-a (contract.mjs);
// iste m:ss linije chaptera u opisu; rečnik dosledan; **brojevi** — smer original → prevod: svaki broj
// zapisan ciframa u originalu mora postojati u prevodu istog teksta, poredi se vrednost (9,860 = 9.860 =
// 9 860; devanagari cifre se svode na 0–9). Brojevi rečima se ne proveravaju, a višak cifara nije greška
// („twenty thousand" sme da postane „20.000"). Naše skripte ključne brojke i godine pišu ciframa.
// Smisao rečenice alat ne proverava: za to je povratni prevod, koji čita agent pa vlasnik.
//
// Zadaci nose samo izabrani naslov, opis (bez hashtagova) i tekst titlova: prevodiocu ne trebaju skripta
// ni research, a tekst titlova već nosi sve što se kaže. Vremena titlova se ne šalju; vraćaju se iz originala.
//
// Izlaz: episodes/<slug>/localize/meta.json + subtitles.<lang>.srt (komituju se). Nacrti u
// episodes/<slug>/.cache/localize/ se ne komituju.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  YT_LANGS, YT_LIMITS, buildDescription, descriptionBytesFor, localizeContentHash, localizeMetaErrors, localizePackErrors,
  localizeSourceHash, ytTextErrors,
} from './contract.mjs';
import { nameRe, parseChapters, parseDescription, parseHashtags, parseTitles, wrapLines } from './publish.mjs';

/**
 * Verzija zadataka ispod. Beleži se u meta.json; promena ne obara stare prevode.
 * 1 = Gemini (7. dec 2026), 2 = Claude agenti (11. dec 2026).
 */
export const PROMPT_VERSION = 2;
/** Verzija zadataka za sve naslove odjednom (`--title all`, 25. dec 2026). */
export const PACK_PROMPT_VERSION = 3;
/** Nacrti i zadaci, relativno prema folderu epizode. `.cache/` je u .gitignore. */
export const WORK_DIR = path.join('.cache', 'localize');
/** Zaseban folder za `--title all`, da `--title N --prepare` ne obriše nacrte svih naslova. */
export const PACK_WORK_DIR = path.join('.cache', 'localize-all');

/** YouTube `pt` je opšti portugalski (`pt-PT` je zaseban, i18nLanguages.list 7. dec 2026) → brazilski. */
export const LANG_NAMES = { es: 'Spanish', pt: 'Brazilian Portuguese', hi: 'Hindi' };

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

/**
 * Naslov i opis jednog jezika prema originalu. Opis se meri sa hashtagovima originala (`en.hashtags`), tačno kako ga
 * `yt-publish` šalje, da `--import` i otpremanje kažu isto (pregled grane, 11. dec 2026).
 */
export function textErrors(en, tr, glossary, lang) {
  const tags = en.hashtags ?? [];
  const errs = ytTextErrors({ title: tr?.title, description: buildDescription(tr?.description ?? '', tags) })
    .map((e) => (tags.length ? e.replace(/^opis ima/, 'opis sa hashtagovima ima') : e));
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

// ------------------------------------------------------------------ zadaci za agente

const NUMBERS_RULE = '- Write every number with the digits 0-9, also in Hindi: never Devanagari digits, never number words, never Roman numerals. '
  + 'Keep every number that the English text writes with digits.';

// Dve greške Gemini prevoda greek-gods-compilation (10. dec 2026) postale su pravila: hindi „ओलंपिक"
// (Olimpijske igre) za planinu Olimp i pt „tirar a sorte grande" (dobiti glavni zgoditak) za „vući kocku".
const NAME_RULE = '- A proper name is translated as that name, never as a similar common word (Olympus is a mountain, not the Olympic Games).';
const IDIOM_RULE = '- Prefer plain wording to idioms: an idiom can mean something else (Portuguese "tirar a sorte grande" means "to win the jackpot", not "to draw lots").';

const fence = (obj) => `\`\`\`json\n${JSON.stringify(obj, null, 1)}\n\`\`\``;
const posix = (p) => String(p).replace(/\\/g, '/');

/** Pravila prevoda naslova i opisa, ista za jedan naslov i za sve. */
const textRules = (hashtags) => `Rules:
- Translate faithfully. Do not add facts, claims, emojis or hashtags. Do not drop sentences.
- Keep the channel name "Animated Tales" in English.
${NUMBERS_RULE}
- The description ends with a "Chapters:" block. Keep the line "Chapters:" and every timestamp (m:ss) exactly as written, in the same order; translate only the chapter titles.
- Title: at most ${YT_LIMITS.title} characters. Description: at most ${descriptionBytesFor(hashtags)} bytes in UTF-8 (Hindi takes 3 bytes per letter; the channel's hashtags are added after it, up to YouTube's ${YT_LIMITS.descriptionBytes}); the English description is kept short enough for that, so translate every sentence rather than shorten. Never use the characters < or >.
${NAME_RULE}
${IDIOM_RULE}
- Glossary: every proper name in the title and description (people, gods, places, peoples, named events), with its usual form in each language. Wherever the English text has a glossary name, the translation must contain the glossary form exactly as written, accents included. The subtitle translators get this glossary, so it decides the names for the whole video.`;

/** Zadatak za glavnog agenta: rečnik imena + naslov i opis na tri jezika → text.json. */
export function textTask({ title, description, hashtags = [] }, { dirRel, titleN }) {
  const d = posix(dirRel);
  return `# Task: translate the title and description (Animated Tales, es/pt/hi)

You translate the YouTube title and description of one video from the English history and mythology channel "Animated Tales" into Spanish (es), Brazilian Portuguese (pt) and Hindi (hi), so that viewers find it by searching in their own language.

${textRules(hashtags)}

Input:
${fence({ title, description })}

Write the answer as JSON to \`${d}/.cache/localize/text.json\`, in this shape:
${fence({ model: '<your model id>', glossary: { '<English name>': { es: '…', pt: '…', hi: '…' } }, es: { title: '…', description: '…' }, pt: { title: '…', description: '…' }, hi: { title: '…', description: '…' } })}

Then run \`node tools/localize.mjs ${d} --title ${titleN} --check text\` and fix the file until it prints OK.
`;
}

/** Prvi deo zadatka subagenta (titlovi), isti za jedan naslov i za sve. */
function cuesPart(lang, cues, glossary) {
  const name = LANG_NAMES[lang];
  const names = Object.fromEntries(Object.entries(glossary ?? {}).map(([k, v]) => [k, v?.[lang]]).filter(([, v]) => v));
  return `# Task: subtitles in ${name} (${lang}) and a back-translation (Animated Tales)

## Part 1: subtitles

You translate the English subtitles of one video from the history and mythology channel "Animated Tales" into ${name} (${lang}).

Rules:
- One output item per input item, with the same "i", in the same order. Never merge, split, drop or add items.
- Items are consecutive fragments of spoken sentences. Translate so that they read naturally one after another, but keep each item's meaning inside that item.
${NUMBERS_RULE} Keep each such number in the same item.
- Use exactly these forms of names, accents included: ${JSON.stringify(names)}
${NAME_RULE}
${IDIOM_RULE}
- Keep items short: a subtitle is read in a few seconds. Never use the characters < or >.

Input (${cues.length} items):
${fence({ cues: cues.map((c) => ({ i: c.i, text: c.text })) })}`;
}

/** Zadatak za subagenta jednog jezika: titlovi sa gotovim rečnikom + povratni prevod tuđeg naslova i opisa. */
export function cuesTask(lang, { cues, translated, glossary }, { dirRel, titleN }) {
  const d = posix(dirRel);
  const name = LANG_NAMES[lang];
  return `${cuesPart(lang, cues, glossary)}

## Part 2: back-translation

Another translator wrote the ${name} title and description below. Translate them back into English, literally, so that an English speaker can check what they say. Do not improve, shorten or correct them: if the ${name} text says something odd, the back-translation must show it.

Input:
${fence(translated)}

## Answer

Write one JSON file, \`${d}/.cache/localize/cues.${lang}.json\`, in this shape:
${fence({ cues: [{ i: cues[0]?.i ?? 1, text: '…' }], back: { title: '…', description: '…' } })}

Then run \`node tools/localize.mjs ${d} --title ${titleN} --check ${lang}\` and fix the file until it prints OK. Reply only with the last check result and anything in the ${name} title or description that the back-translation shows to be wrong. Do not paste the translation into your reply.
`;
}

// ------------------------------------------------------------------ provere nacrta

const isText = (x) => typeof x === 'string' && x.trim() !== '';

/** text.json: model, rečnik za sva tri jezika, naslov i opis po jeziku (textErrors). */
export function textDraftErrors(en, draft) {
  if (!draft || typeof draft !== 'object' || Array.isArray(draft)) return ['text.json: koren nije objekat'];
  const errs = [];
  if (!isText(draft.model)) errs.push('model: upiši id modela koji je preveo');
  const g = draft.glossary;
  if (!g || typeof g !== 'object' || Array.isArray(g)) errs.push('glossary nije objekat');
  else for (const [n, tr] of Object.entries(g)) for (const l of YT_LANGS) if (!isText(tr?.[l])) errs.push(`glossary „${n}": nema ${l}`);
  for (const l of YT_LANGS) {
    const x = draft[l];
    if (!x || typeof x.title !== 'string' || typeof x.description !== 'string') { errs.push(`${l}: nema {title, description}`); continue; }
    for (const e of textErrors(en, x, g, l)) errs.push(`${l}: ${e}`);
  }
  return errs;
}

/** cues.<lang>.json: titlovi (cueErrors) + povratni prevod naslova i opisa. */
export function cueDraftErrors(cues, draft, glossary, lang) {
  if (!draft || typeof draft !== 'object' || Array.isArray(draft)) return [`cues.${lang}.json: koren nije objekat`];
  const errs = cueErrors(cues, draft.cues, glossary, lang);
  if (!isText(draft.back?.title) || !isText(draft.back?.description)) errs.push('back: nema povratnog prevoda {title, description}');
  return errs;
}

// ------------------------------------------------------------------ tok

/** Ulaz prevoda iz fajlova epizode: svi naslovi, opis sa chapterima (bez hashtagova), titlovi. */
export function loadAll(dir) {
  const pub = path.join(dir, 'publish.md');
  const sub = path.join(dir, 'subtitles.srt');
  if (!fs.existsSync(pub)) throw new Error(`publish.md ne postoji u ${dir}`);
  if (!fs.existsSync(sub)) throw new Error(`subtitles.srt ne postoji — pokreni node tools/publish.mjs ${dir}`);
  const publishText = fs.readFileSync(pub, 'utf8');
  const srt = fs.readFileSync(sub, 'utf8');
  const titles = parseTitles(publishText.replace(/\r\n/g, '\n'));
  const description = parseDescription(publishText);
  if (!description) throw new Error('publish.md nema DESCRIPTION');
  const cues = parseSrt(srt);
  if (!cues.length) throw new Error('subtitles.srt nema titlova');
  return { publishText, srt, titles, description, hashtags: parseHashtags(publishText), cues };
}

/** Isto, sa jednim izabranim naslovom. */
export function loadSource(dir, titleN) {
  const { titles, ...src } = loadAll(dir);
  const t = titles.find((x) => x.n === titleN);
  if (!t) throw new Error(`naslov ${titleN} ne postoji u publish.md (TITLE OPTIONS ima ${titles.length})`);
  return { ...src, title: t.title };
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

const DRAFT_PARTS = ['text', ...YT_LANGS];
const draftFile = (part) => (part === 'text' ? 'text.json' : `cues.${part}.json`);

/** JSON nacrt sa diska: null kad ne postoji, { error } kad nije ispravan JSON. */
function readDraft(file) {
  if (!fs.existsSync(file)) return null;
  try { return { data: JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')) }; } catch (e) { return { error: e.message }; }
}

/** Nacrti → { meta, srts }. Ne piše na disk; nacrti moraju da prođu provere pre poziva. */
export function buildLocalize({ src, titleN, text, cueDrafts }) {
  const meta = {
    source_hash: localizeSourceHash({ publishText: src.publishText, srt: src.srt, titleN }),
    title_n: titleN,
    title_en: src.title,
    model: text.model.trim(),
    prompt_version: PROMPT_VERSION,
    glossary: text.glossary,
    langs: Object.fromEntries(YT_LANGS.map((l) => [l, {
      title: text[l].title,
      description: text[l].description,
      cues: src.cues.length,
      back: { title: cueDrafts[l].back.title, description: cueDrafts[l].back.description },
    }])),
  };
  return { meta, srts: Object.fromEntries(YT_LANGS.map((l) => [l, buildSrt(src.cues, cueDrafts[l].cues.map((c) => c.text))])) };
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

/**
 * Zadaci u .cache/localize/. Prvi put samo task-text.md; kad text.json prođe proveru, i task-<lang>.md
 * sa gotovim rečnikom. Promena izvora (publish.md, subtitles.srt, naslov) briše stare nacrte, jer su
 * prevod nečeg drugog.
 * @returns {{ status: 'fresh'|'text'|'cues', cleared: boolean, textErrors: string[]|null, work: string }}
 */
export function prepareLocalize(dir, titleN, { force = false, dirRel = dir } = {}) {
  const src = loadSource(dir, titleN);
  const work = path.join(dir, WORK_DIR);
  const metaFile = path.join(dir, 'localize', 'meta.json');
  const meta = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')) : null;
  if (!force && isFresh(dir, meta, titleN)) return { status: 'fresh', cleared: false, textErrors: null, work };

  const source = { source_hash: localizeSourceHash({ publishText: src.publishText, srt: src.srt, titleN }), title_n: titleN, title_en: src.title };
  fs.mkdirSync(work, { recursive: true });
  const old = readDraft(path.join(work, 'source.json'))?.data;
  let cleared = false;
  if (old && (old.source_hash !== source.source_hash || old.title_n !== titleN)) {
    for (const f of fs.readdirSync(work)) if (/^(text\.json|cues\.\w+\.json|task-[\w-]+\.md)$/.test(f)) fs.rmSync(path.join(work, f));
    cleared = true;
  }
  fs.writeFileSync(path.join(work, 'source.json'), `${JSON.stringify(source, null, 2)}\n`);
  const opts = { dirRel, titleN };
  fs.writeFileSync(path.join(work, 'task-text.md'), textTask(src, opts));

  const t = readDraft(path.join(work, 'text.json'));
  if (!t) return { status: 'text', cleared, textErrors: null, work };
  const tErrs = t.error ? [`text.json nije ispravan JSON: ${t.error}`] : textDraftErrors(src, t.data);
  if (tErrs.length) return { status: 'text', cleared, textErrors: tErrs, work };
  for (const l of YT_LANGS) {
    const translated = { title: t.data[l].title, description: t.data[l].description };
    fs.writeFileSync(path.join(work, `task-${l}.md`), cuesTask(l, { cues: src.cues, translated, glossary: t.data.glossary }, opts));
  }
  return { status: 'cues', cleared, textErrors: [], work };
}

/**
 * Provera nacrta prema trenutnom izvoru. Za svaki deo: null = fajl ne postoji, [] = prolazi, inače greške.
 * Titlovi se proveravaju tek uz ispravan text.json, jer rečnik dolazi odande.
 */
export function checkLocalize(dir, titleN) {
  const src = loadSource(dir, titleN);
  const work = path.join(dir, WORK_DIR);
  const source = readDraft(path.join(work, 'source.json'))?.data;
  if (!source) throw new Error('nema zadataka — prvo --prepare');
  if (source.title_n !== titleN) throw new Error(`zadaci su za naslov ${source.title_n} — pokreni --prepare za naslov ${titleN}`);
  if (source.source_hash !== localizeSourceHash({ publishText: src.publishText, srt: src.srt, titleN })) {
    throw new Error('publish.md ili subtitles.srt su menjani posle --prepare — pokreni --prepare ponovo (stari nacrti se brišu)');
  }
  const parts = {};
  const drafts = {};
  for (const p of DRAFT_PARTS) {
    const d = readDraft(path.join(work, draftFile(p)));
    if (d === null) parts[p] = null;
    else if (d.error) parts[p] = [`${draftFile(p)} nije ispravan JSON: ${d.error}`];
    else drafts[p] = d.data;
  }
  if ('text' in drafts) parts.text = textDraftErrors(src, drafts.text);
  const glossaryOk = Array.isArray(parts.text) && parts.text.length === 0;
  for (const l of YT_LANGS) {
    if (!(l in drafts)) continue;
    parts[l] = glossaryOk ? cueDraftErrors(src.cues, drafts[l], drafts.text.glossary, l) : ['prvo text.json mora da prođe proveru (rečnik imena dolazi odande)'];
  }
  return { src, parts, drafts };
}

/** Sve provere nad svim nacrtima, pa upis u localize/. Kad ijedan deo fali ili padne, ništa se ne upisuje. */
export function importLocalize(dir, titleN) {
  const { src, parts, drafts } = checkLocalize(dir, titleN);
  assertComplete(parts);
  const r = buildLocalize({ src, titleN, text: drafts.text, cueDrafts: Object.fromEntries(YT_LANGS.map((l) => [l, drafts[l]])) });
  writeLocalize(dir, r);
  return r;
}

// ------------------------------------------------------------------ svi naslovi uz publish paket (--title all)

const isMap = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const titlesMap = (titles) => Object.fromEntries(titles.map((t) => [t.n, t.title]));

/** Zadatak za glavnog agenta: rečnik + svi naslovi + opis → text.json. */
export function packTextTask({ titles, description, hashtags = [] }, { dirRel }) {
  const d = posix(dirRel);
  const some = Object.fromEntries(titles.map((t) => [t.n, '…']));
  return `# Task: translate all title options and the description (Animated Tales, es/pt/hi)

You translate the YouTube title options and the description of one video from the English history and mythology channel "Animated Tales" into Spanish (es), Brazilian Portuguese (pt) and Hindi (hi), so that viewers find it by searching in their own language. The owner later picks one title, so every title must stand on its own.

${textRules(hashtags)}

Input:
${fence({ titles_en: titlesMap(titles), description })}

Write the answer as JSON to \`${d}/${posix(PACK_WORK_DIR)}/text.json\`, in this shape ("titles_en" is copied from the input unchanged; it records which English title was translated):
${fence({ model: '<your model id>', glossary: { '<English name>': { es: '…', pt: '…', hi: '…' } }, titles_en: titlesMap(titles), ...Object.fromEntries(YT_LANGS.map((l) => [l, { titles: some, description: '…' }])) })}

Then run \`node tools/localize.mjs ${d} --title all --check text\` and fix the file until it prints OK.
`;
}

/** Zadatak za subagenta jednog jezika: titlovi + povratni prevod svih naslova i opisa. */
export function packCuesTask(lang, { cues, titles, description, glossary }, { dirRel }) {
  const d = posix(dirRel);
  const name = LANG_NAMES[lang];
  const back = Object.fromEntries(Object.entries(titles).map(([n, t]) => [n, { of: t, back: '…' }]));
  return `${cuesPart(lang, cues, glossary)}

## Part 2: back-translation

Another translator wrote the ${name} titles and description below. Translate them back into English, literally, so that an English speaker can check what they say. Do not improve, shorten or correct them: if the ${name} text says something odd, the back-translation must show it.

Input:
${fence({ titles, description })}

## Answer

Write one JSON file, \`${d}/${posix(PACK_WORK_DIR)}/cues.${lang}.json\`, in this shape ("of" is the ${name} title, copied unchanged; "back" is your English):
${fence({ cues: [{ i: cues[0]?.i ?? 1, text: '…' }], back: { titles: back, description: '…' } })}

Then run \`node tools/localize.mjs ${d} --title all --check ${lang}\` and fix the file until it prints OK. Reply only with the last check result and anything in the ${name} titles or description that the back-translation shows to be wrong. Do not paste the translation into your reply.
`;
}

/** text.json za sve naslove: svaki naslov i opis kroz iste provere kao kod jednog naslova (textErrors). */
export function packTextErrors(src, draft) {
  if (!isMap(draft)) return ['text.json: koren nije objekat'];
  const errs = [];
  if (!isText(draft.model)) errs.push('model: upiši id modela koji je preveo');
  if (!isMap(draft.glossary)) errs.push('glossary nije objekat');
  else for (const [n, tr] of Object.entries(draft.glossary)) for (const l of YT_LANGS) if (!isText(tr?.[l])) errs.push(`glossary „${n}": nema ${l}`);
  // Engleski naslov stoji uz prevod: kad vlasnik izmeni naslov u publish.md, pada samo on, ostalo važi.
  for (const t of src.titles) {
    if (draft.titles_en?.[t.n] !== t.title) errs.push(`titles_en.${t.n}: nije naslov iz publish.md („${t.title}") — prevedi taj naslov ponovo`);
  }
  for (const l of YT_LANGS) {
    const x = draft[l];
    if (!isMap(x?.titles) || typeof x.description !== 'string') { errs.push(`${l}: nema {titles, description}`); continue; }
    for (const t of src.titles) {
      const en = { title: t.title, description: src.description, hashtags: src.hashtags };
      for (const e of textErrors(en, { title: x.titles[t.n], description: x.description }, draft.glossary, l)) {
        errs.push(`${l}: ${e.replace(/^naslov/, `naslov ${t.n}`)}`);
      }
    }
  }
  return [...new Set(errs)]; // greške opisa se inače ponove za svaki naslov
}

/** cues.<lang>.json za sve naslove; `of` hvata povratni prevod naslova koji je u međuvremenu ispravljen. */
export function packCueErrors(src, draft, text, lang) {
  if (!isMap(draft)) return [`cues.${lang}.json: koren nije objekat`];
  const errs = cueErrors(src.cues, draft.cues, text.glossary, lang);
  for (const t of src.titles) {
    const b = draft.back?.titles?.[t.n];
    if (!isText(b?.back)) errs.push(`back.titles.${t.n}: nema povratnog prevoda {of, back}`);
    else if (b.of !== text[lang].titles[t.n]) errs.push(`back.titles.${t.n}: povratni prevod je za drugi tekst naslova — prevedi ga ponovo`);
  }
  if (!isText(draft.back?.description)) errs.push('back.description: nema povratnog prevoda opisa');
  return errs;
}

const packFile = (dir) => path.join(dir, 'localize', 'pack.json');
const srtsExist = (dir) => YT_LANGS.every((l) => fs.existsSync(path.join(dir, 'localize', `subtitles.${l}.srt`)));

/** Paket je svež kad su opis, titlovi i svi naslovi isti kao kad je preveden. */
export function isPackFresh(dir, pack) {
  if (!pack || localizePackErrors(pack).length) return false;
  let s;
  try { s = loadAll(dir); } catch { return false; }
  return pack.content_hash === localizeContentHash(s) && s.titles.every((t) => pack.titles_en[t.n] === t.title) && srtsExist(dir);
}

/** Kao prepareLocalize, za sve naslove. Nacrte briše samo promena opisa ili titlova, ne promena naslova. */
export function preparePack(dir, { force = false, dirRel = dir } = {}) {
  const src = loadAll(dir);
  if (!src.titles.length) throw new Error('publish.md nema TITLE OPTIONS');
  const work = path.join(dir, PACK_WORK_DIR);
  if (!force && isPackFresh(dir, readDraft(packFile(dir))?.data)) return { status: 'fresh', cleared: false, textErrors: null, work };
  const content_hash = localizeContentHash(src);
  fs.mkdirSync(work, { recursive: true });
  const old = readDraft(path.join(work, 'source.json'))?.data;
  let cleared = false;
  if (old && old.content_hash !== content_hash) {
    for (const f of fs.readdirSync(work)) if (/^(text\.json|cues\.\w+\.json|task-[\w-]+\.md)$/.test(f)) fs.rmSync(path.join(work, f));
    cleared = true;
  }
  fs.writeFileSync(path.join(work, 'source.json'), `${JSON.stringify({ content_hash }, null, 2)}\n`);
  fs.writeFileSync(path.join(work, 'task-text.md'), packTextTask(src, { dirRel }));
  const t = readDraft(path.join(work, 'text.json'));
  if (!t) return { status: 'text', cleared, textErrors: null, work };
  const errs = t.error ? [`text.json nije ispravan JSON: ${t.error}`] : packTextErrors(src, t.data);
  if (errs.length) return { status: 'text', cleared, textErrors: errs, work };
  for (const l of YT_LANGS) {
    const { titles, description } = t.data[l];
    fs.writeFileSync(path.join(work, `task-${l}.md`), packCuesTask(l, { cues: src.cues, titles, description, glossary: t.data.glossary }, { dirRel }));
  }
  return { status: 'cues', cleared, textErrors: [], work };
}

/** Kao checkLocalize, za sve naslove. */
export function checkPack(dir) {
  const src = loadAll(dir);
  const work = path.join(dir, PACK_WORK_DIR);
  const source = readDraft(path.join(work, 'source.json'))?.data;
  if (!source) throw new Error('nema zadataka — prvo --title all --prepare');
  if (source.content_hash !== localizeContentHash(src)) {
    throw new Error('opis ili subtitles.srt su menjani posle --prepare — pokreni --title all --prepare ponovo (stari nacrti se brišu)');
  }
  const parts = {};
  const drafts = {};
  for (const p of DRAFT_PARTS) {
    const d = readDraft(path.join(work, draftFile(p)));
    if (d === null) parts[p] = null;
    else if (d.error) parts[p] = [`${draftFile(p)} nije ispravan JSON: ${d.error}`];
    else drafts[p] = d.data;
  }
  if ('text' in drafts) parts.text = packTextErrors(src, drafts.text);
  const textOk = Array.isArray(parts.text) && parts.text.length === 0;
  for (const l of YT_LANGS) {
    if (l in drafts) parts[l] = textOk ? packCueErrors(src, drafts[l], drafts.text, l) : ['prvo text.json mora da prođe proveru (rečnik imena dolazi odande)'];
  }
  return { src, parts, drafts };
}

/** Greška kad ijedan deo fali ili pada: tada se ništa ne upisuje. */
function assertComplete(parts) {
  const bad = DRAFT_PARTS.filter((p) => parts[p] === null || parts[p].length);
  if (!bad.length) return;
  const lines = bad.map((p) => (parts[p] === null ? `${draftFile(p)}: ne postoji` : `${draftFile(p)}:\n    - ${parts[p].join('\n    - ')}`));
  throw new Error(`prevod nije kompletan, ništa nije upisano:\n  ${lines.join('\n  ')}`);
}

/** Svi nacrti → localize/pack.json + titlovi. meta.json nastaje tek izborom naslova (pickTitle). */
export function importPack(dir) {
  const { src, parts, drafts } = checkPack(dir);
  assertComplete(parts);
  const { text } = drafts;
  const pack = {
    content_hash: localizeContentHash(src),
    model: text.model.trim(),
    prompt_version: PACK_PROMPT_VERSION,
    glossary: text.glossary,
    titles_en: titlesMap(src.titles),
    langs: Object.fromEntries(YT_LANGS.map((l) => [l, {
      titles: Object.fromEntries(src.titles.map((t) => [t.n, { title: text[l].titles[t.n], back: drafts[l].back.titles[t.n].back }])),
      description: text[l].description,
      back_description: drafts[l].back.description,
      cues: src.cues.length,
    }])),
  };
  const errs = localizePackErrors(pack);
  if (errs.length) throw new Error(`localize/pack.json ne prolazi ugovor:\n  - ${errs.join('\n  - ')}`);
  fs.mkdirSync(path.join(dir, 'localize'), { recursive: true });
  for (const l of YT_LANGS) fs.writeFileSync(path.join(dir, 'localize', `subtitles.${l}.srt`), buildSrt(src.cues, drafts[l].cues.map((c) => c.text)));
  fs.writeFileSync(packFile(dir), `${JSON.stringify(pack, null, 2)}\n`);
  return pack;
}

/**
 * Izabrani naslov iz paketa → localize/meta.json, bez novog prevoda. Traži se po tekstu, ne po broju, pa
 * promena redosleda u TITLE OPTIONS ne smeta; izmenjen tekst naslova je greška.
 */
export function pickTitle(dir, titleN) {
  const src = loadSource(dir, titleN);
  const d = readDraft(packFile(dir));
  if (!d) throw new Error('nema localize/pack.json — prvo --title all --prepare');
  if (d.error) throw new Error(`localize/pack.json nije ispravan JSON: ${d.error}`);
  const pack = d.data;
  const errs = localizePackErrors(pack);
  if (errs.length) throw new Error(`localize/pack.json ne prolazi ugovor:\n  - ${errs.join('\n  - ')}`);
  if (pack.content_hash !== localizeContentHash(src)) throw new Error('opis ili subtitles.srt su menjani posle prevoda — ponovi --title all --prepare');
  if (!srtsExist(dir)) throw new Error('fale localize/subtitles.<lang>.srt — ponovi --title all --import');
  const k = Object.keys(pack.titles_en).find((n) => pack.titles_en[n] === src.title);
  if (!k) throw new Error(`naslov ${titleN} („${src.title}") nije preveden, tekst je menjan — --title all --prepare, prevedi samo taj naslov, pa --import i --pick`);
  // Ponovo: hashtagovi nisu u otisku, a troše bajtove opisa.
  const tErrs = YT_LANGS.flatMap((l) => textErrors(src, { title: pack.langs[l].titles[k].title, description: pack.langs[l].description }, pack.glossary, l).map((e) => `${l}: ${e}`));
  if (tErrs.length) throw new Error(`prevod ne prolazi proveru:\n  - ${tErrs.join('\n  - ')}`);
  const meta = {
    source_hash: localizeSourceHash({ publishText: src.publishText, srt: src.srt, titleN }),
    title_n: titleN,
    title_en: src.title,
    model: pack.model,
    prompt_version: pack.prompt_version,
    glossary: pack.glossary,
    langs: Object.fromEntries(YT_LANGS.map((l) => {
      const x = pack.langs[l];
      return [l, { title: x.titles[k].title, description: x.description, cues: x.cues, back: { title: x.titles[k].back, description: x.back_description } }];
    })),
  };
  const mErrs = localizeMetaErrors(meta);
  if (mErrs.length) throw new Error(`localize/meta.json ne prolazi ugovor:\n  - ${mErrs.join('\n  - ')}`);
  fs.writeFileSync(path.join(dir, 'localize', 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
  return meta;
}

// ------------------------------------------------------------------ CLI

export const USAGE = `node tools/localize.mjs episodes/<slug> --title N --prepare [--force]
                    zadaci u episodes/<slug>/.cache/localize/ (task-text.md, pa task-es/pt/hi.md)
node tools/localize.mjs episodes/<slug> --title N --check [text|es|pt|hi]
                    provera nacrta (text.json, cues.<lang>.json), bez upisa
node tools/localize.mjs episodes/<slug> --title N --import
                    sve provere + upis u episodes/<slug>/localize/   (docs/TECH.md §5.11)
node tools/localize.mjs episodes/<slug> --title all --prepare|--check [deo]|--import
                    uz publish paket: opis, titlovi i svi naslovi → localize/pack.json
node tools/localize.mjs episodes/<slug> --title N --pick
                    izabrani naslov iz pack.json → localize/meta.json, bez novog prevoda`;

export function parseArgs(argv) {
  const a = { dir: null, titleN: null, mode: null, part: null, force: false, help: false, error: null };
  const setMode = (m) => { if (a.mode && a.mode !== m) a.error = 'zadaj tačno jedno: --prepare, --check, --import ili --pick'; else a.mode = m; };
  for (let i = 0; i < argv.length && !a.error; i++) {
    const x = argv[i];
    if (x === '--title') {
      const v = argv[++i];
      if (v === 'all') { a.titleN = 'all'; continue; }
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1) { a.error = '--title traži broj naslova iz publish.md (1–5) ili all'; break; }
      a.titleN = n;
    } else if (x === '--prepare') setMode('prepare');
    else if (x === '--import') setMode('import');
    else if (x === '--pick') setMode('pick');
    else if (x === '--check') {
      setMode('check');
      if (DRAFT_PARTS.includes(argv[i + 1])) a.part = argv[++i];
    } else if (x === '--force') a.force = true;
    else if (x === '--help' || x === '-h') a.help = true;
    else if (!x.startsWith('--') && !a.dir) a.dir = x;
    else a.error = `nepoznat argument: ${x}`;
  }
  if (!a.error && !a.help) {
    if (!a.dir) a.error = 'zadaj folder epizode (episodes/<slug>)';
    else if (!a.titleN) a.error = '--title N: koji naslov iz publish.md ide na YouTube, ili --title all za sve (uz publish paket)';
    else if (!a.mode) a.error = 'zadaj --prepare, --check, --import ili --pick';
    else if (a.mode === 'pick' && a.titleN === 'all') a.error = '--pick traži broj izabranog naslova, ne all';
    else if (a.force && a.mode !== 'prepare') a.error = '--force ide samo uz --prepare';
  }
  return a;
}

function main(argv) {
  const args = parseArgs(argv);
  if (args.help) { console.log(USAGE); return 0; }
  if (args.error) { console.error(`${args.error}\n\n${USAGE}`); return 2; }
  const dir = path.resolve(args.dir);
  const rel = posix(path.relative(process.cwd(), dir) || '.');
  const all = args.titleN === 'all';
  const workRel = `${rel}/${posix(all ? PACK_WORK_DIR : WORK_DIR)}`;

  if (args.mode === 'pick') {
    const m = pickTitle(dir, args.titleN);
    console.log(`localize/meta.json · naslov ${m.title_n}: ${m.title_en}`);
    for (const l of YT_LANGS) console.log(`  ${l}: ${m.langs[l].title}\n      ↩ ${m.langs[l].back.title}`);
    return 0;
  }

  if (args.mode === 'prepare') {
    const opts = { force: args.force, dirRel: rel };
    const r = all ? preparePack(dir, opts) : prepareLocalize(dir, args.titleN, opts);
    if (r.status === 'fresh') {
      console.log(`prevod je svež (${all ? 'isti opis, subtitles.srt i svi naslovi' : `isti publish.md, subtitles.srt i naslov ${args.titleN}`}) — --force za novi prevod`);
      return 0;
    }
    if (r.cleared) console.log('izvor se promenio posle prošlog --prepare: stari nacrti su obrisani');
    if (r.status === 'text') {
      if (r.textErrors) console.log(`text.json ne prolazi proveru:\n  - ${r.textErrors.join('\n  - ')}`);
      console.log(`korak 1 (glavni agent): ${workRel}/task-text.md → text.json, pa ponovo --prepare`);
      return r.textErrors ? 1 : 0;
    }
    console.log(`text.json prolazi. korak 2 (tri subagenta, paralelno): ${YT_LANGS.map((l) => `${workRel}/task-${l}.md`).join(', ')}`);
    console.log(`  → cues.<lang>.json, svaki subagent proveri svoj fajl (--check <lang>); zatim --import`);
    return 0;
  }

  const { parts } = all ? checkPack(dir) : checkLocalize(dir, args.titleN);
  if (args.mode === 'check') {
    const show = args.part ? [args.part] : DRAFT_PARTS;
    let bad = 0;
    for (const p of show) {
      const e = parts[p];
      if (e === null) { console.log(`${draftFile(p)}: ne postoji`); if (args.part) bad++; continue; }
      if (!e.length) { console.log(`${draftFile(p)}: OK`); continue; }
      bad++;
      console.log(`${draftFile(p)}: ${e.length} grešaka\n  - ${e.join('\n  - ')}`);
    }
    return bad ? 1 : 0;
  }

  if (all) {
    const p = importPack(dir);
    console.log(`localize/pack.json · ${p.model} · zadaci v${p.prompt_version} · ${Object.keys(p.glossary).length} imena u rečniku`);
    for (const l of YT_LANGS) for (const [n, x] of Object.entries(p.langs[l].titles)) console.log(`  ${l} ${n}: ${x.title}\n        ↩ ${x.back}`);
    console.log('Pročitaj i langs.<jezik>.back_description. Kad vlasnik izabere naslov N: --title N --pick');
    return 0;
  }

  const r = importLocalize(dir, args.titleN);
  console.log(`localize/ · ${r.meta.model} · zadaci v${PROMPT_VERSION} · ${Object.keys(r.meta.glossary).length} imena u rečniku`);
  for (const l of YT_LANGS) console.log(`  ${l}: ${r.meta.langs[l].title}\n      ↩ ${r.meta.langs[l].back.title}`);
  console.log('Povratni prevod opisa je u localize/meta.json (langs.<jezik>.back) — pročitaj ga pre uploada.');
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (err) {
    console.error(err.message ?? String(err));
    process.exitCode = 1;
  }
}
