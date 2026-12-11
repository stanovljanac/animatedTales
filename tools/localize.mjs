// tools/localize.mjs
//
// Prevod izabranog naslova, opisa i titlova epizode na španski, brazilski portugalski i hindi (es/pt/hi).
// Prevode Claude agenti u Claude Code-u, a ovaj alat priprema zadatke, proverava prevode i upisuje ih.
//
//   node tools/localize.mjs episodes/<slug> --title N --prepare [--force]   zadaci u .cache/localize/
//   node tools/localize.mjs episodes/<slug> --title N --check [text|es|pt|hi]   provera nacrta, bez upisa
//   node tools/localize.mjs episodes/<slug> --title N --import               provera svega + upis u localize/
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
  YT_LANGS, YT_LIMITS, buildDescription, descriptionBytesFor, localizeMetaErrors, localizeSourceHash, ytTextErrors,
} from './contract.mjs';
import { nameRe, parseChapters, parseDescription, parseHashtags, parseTitles, wrapLines } from './publish.mjs';

/**
 * Verzija zadataka ispod. Beleži se u meta.json; promena ne obara stare prevode.
 * 1 = Gemini (7. dec 2026), 2 = Claude agenti (11. dec 2026).
 */
export const PROMPT_VERSION = 2;
/** Nacrti i zadaci, relativno prema folderu epizode. `.cache/` je u .gitignore. */
export const WORK_DIR = path.join('.cache', 'localize');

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

/** Zadatak za glavnog agenta: rečnik imena + naslov i opis na tri jezika → text.json. */
export function textTask({ title, description, hashtags = [] }, { dirRel, titleN }) {
  const d = posix(dirRel);
  return `# Task: translate the title and description (Animated Tales, es/pt/hi)

You translate the YouTube title and description of one video from the English history and mythology channel "Animated Tales" into Spanish (es), Brazilian Portuguese (pt) and Hindi (hi), so that viewers find it by searching in their own language.

Rules:
- Translate faithfully. Do not add facts, claims, emojis or hashtags. Do not drop sentences.
- Keep the channel name "Animated Tales" in English.
${NUMBERS_RULE}
- The description ends with a "Chapters:" block. Keep the line "Chapters:" and every timestamp (m:ss) exactly as written, in the same order; translate only the chapter titles.
- Title: at most ${YT_LIMITS.title} characters. Description: at most ${descriptionBytesFor(hashtags)} bytes in UTF-8 (Hindi takes 3 bytes per letter; the channel's hashtags are added after it, up to YouTube's ${YT_LIMITS.descriptionBytes}); the English description is kept short enough for that, so translate every sentence rather than shorten. Never use the characters < or >.
${NAME_RULE}
${IDIOM_RULE}
- Glossary: every proper name in the title and description (people, gods, places, peoples, named events), with its usual form in each language. Wherever the English text has a glossary name, the translation must contain the glossary form exactly as written, accents included. The subtitle translators get this glossary, so it decides the names for the whole video.

Input:
${fence({ title, description })}

Write the answer as JSON to \`${d}/.cache/localize/text.json\`, in this shape:
${fence({ model: '<your model id>', glossary: { '<English name>': { es: '…', pt: '…', hi: '…' } }, es: { title: '…', description: '…' }, pt: { title: '…', description: '…' }, hi: { title: '…', description: '…' } })}

Then run \`node tools/localize.mjs ${d} --title ${titleN} --check text\` and fix the file until it prints OK.
`;
}

/** Zadatak za subagenta jednog jezika: titlovi sa gotovim rečnikom + povratni prevod tuđeg naslova i opisa. */
export function cuesTask(lang, { cues, translated, glossary }, { dirRel, titleN }) {
  const d = posix(dirRel);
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
${fence({ cues: cues.map((c) => ({ i: c.i, text: c.text })) })}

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
  return { publishText, srt, title: t.title, description, hashtags: parseHashtags(publishText), cues };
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
  const bad = DRAFT_PARTS.filter((p) => parts[p] === null || parts[p].length);
  if (bad.length) {
    const lines = bad.map((p) => (parts[p] === null ? `${draftFile(p)}: ne postoji` : `${draftFile(p)}:\n    - ${parts[p].join('\n    - ')}`));
    throw new Error(`prevod nije kompletan, ništa nije upisano:\n  ${lines.join('\n  ')}`);
  }
  const r = buildLocalize({ src, titleN, text: drafts.text, cueDrafts: Object.fromEntries(YT_LANGS.map((l) => [l, drafts[l]])) });
  writeLocalize(dir, r);
  return r;
}

// ------------------------------------------------------------------ CLI

export const USAGE = `node tools/localize.mjs episodes/<slug> --title N --prepare [--force]
                    zadaci u episodes/<slug>/.cache/localize/ (task-text.md, pa task-es/pt/hi.md)
node tools/localize.mjs episodes/<slug> --title N --check [text|es|pt|hi]
                    provera nacrta (text.json, cues.<lang>.json), bez upisa
node tools/localize.mjs episodes/<slug> --title N --import
                    sve provere + upis u episodes/<slug>/localize/   (docs/TECH.md §5.11)`;

export function parseArgs(argv) {
  const a = { dir: null, titleN: null, mode: null, part: null, force: false, help: false, error: null };
  const setMode = (m) => { if (a.mode && a.mode !== m) a.error = 'zadaj tačno jedno: --prepare, --check ili --import'; else a.mode = m; };
  for (let i = 0; i < argv.length && !a.error; i++) {
    const x = argv[i];
    if (x === '--title') {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n < 1) { a.error = '--title traži broj naslova iz publish.md (1–5)'; break; }
      a.titleN = n;
    } else if (x === '--prepare') setMode('prepare');
    else if (x === '--import') setMode('import');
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
    else if (!a.titleN) a.error = '--title N: koji naslov iz publish.md ide na YouTube (prevodi se samo on)';
    else if (!a.mode) a.error = 'zadaj --prepare, --check ili --import';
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
  const workRel = `${rel}/${posix(WORK_DIR)}`;

  if (args.mode === 'prepare') {
    const r = prepareLocalize(dir, args.titleN, { force: args.force, dirRel: rel });
    if (r.status === 'fresh') {
      console.log(`prevod je svež (isti publish.md, subtitles.srt i naslov ${args.titleN}) — --force za novi prevod`);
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

  const { parts } = checkLocalize(dir, args.titleN);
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
