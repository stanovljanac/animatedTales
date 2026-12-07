// tests/localize.test.mjs
//
//   node --test "tests/*.test.mjs"
//
// tools/localize.mjs: prevod izabranog naslova, opisa i titlova na es/pt/hi kroz besplatan Gemini API
// ključ. Lažni `fetch`, bez mreže. Najvažnije: provera brojeva (smer original → prevod, po vrednosti),
// isti titlovi i vremena, i da Gemini dobija samo javna polja.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  GEMINI_API, PROMPT_VERSION, parseSrt, buildSrt, numberValues, missingNumbers, chapterTimes, glossaryErrors,
  textErrors, cueErrors, titlePrompt, cuesPrompt, backPrompt, gemini, runLocalize, writeLocalize, loadSource, isFresh,
  parseArgs,
} from '../tools/localize.mjs';
import { localizeMetaErrors, localizeSourceHash, YT_LANGS } from '../tools/contract.mjs';

// ------------------------------------------------------------------ brojevi

test('numberValues: separatori hiljada se skidaju, devanagari cifre postaju 0–9, indijsko grupisanje', () => {
  assert.deepEqual(numberValues('9,860 rounds in 1932'), ['9860', '1932']);
  assert.deepEqual(numberValues('9.860 balas en 1932'), ['9860', '1932']);
  assert.deepEqual(numberValues('9 860 e 9 860'), ['9860', '9860']);
  assert.deepEqual(numberValues('१९३२ में'), ['1932']);
  assert.deepEqual(numberValues('1,00,000 एमु'), ['100000']);
  assert.deepEqual(numberValues('no digits here'), []);
});

test('missingNumbers: 9,860 → 9.860 prolazi; izgubljen 1932 pada; „twenty thousand" → „20.000" prolazi; १९३२ prolazi', () => {
  assert.deepEqual(missingNumbers('Meredith claimed 986 emus with 9,860 rounds.', 'Meredith afirmó 986 emúes con 9.860 balas.'), []);
  assert.deepEqual(missingNumbers('In 1932, farmers were in trouble.', 'En aquel año, los granjeros tenían problemas.'), ['1932']);
  assert.deepEqual(missingNumbers('as many as twenty thousand emus', 'hasta 20.000 emúes'), []);
  assert.deepEqual(missingNumbers('In 1932, farmers', '१९३२ में, किसान'), []);
  assert.deepEqual(missingNumbers('986 and 986', '986'), [], 'poredi se skup vrednosti, ne broj ponavljanja');
});

test('chapterTimes: m:ss linije opisa, redom', () => {
  assert.deepEqual(chapterTimes('Intro\n\nChapters:\n0:00 Start\n1:13 Ambush\n10:02 End'), ['0:00', '1:13', '10:02']);
});

test('glossaryErrors: ime iz rečnika u originalu traži svoj prevod u prevodu tog teksta', () => {
  const g = { 'Emu War': { es: 'Guerra del Emú', pt: 'Guerra dos Emus', hi: 'एमु युद्ध' } };
  assert.deepEqual(glossaryErrors('The Emu War began', 'Comenzó la Guerra del Emú', g, 'es'), []);
  assert.match(glossaryErrors('The Emu War began', 'Comenzó la guerra de los emús', g, 'es').join('\n'), /Emu War.*Guerra del Emú/);
  assert.deepEqual(glossaryErrors('No names here', 'Sin nombres', g, 'es'), []);
});

// ------------------------------------------------------------------ SRT

const SRT = `1
00:00:00,000 --> 00:00:04,140
Australia sent soldiers with
machine guns to defeat a bird.

2
00:00:05,060 --> 00:00:06,300
The birds won.

3
00:00:07,280 --> 00:00:11,580
In 1932, farmers in Western
Australia were in trouble.
`;

test('parseSrt: indeks, vreme doslovno, tekst u jednom redu', () => {
  const c = parseSrt(SRT);
  assert.equal(c.length, 3);
  assert.deepEqual(c[0], { i: 1, time: '00:00:00,000 --> 00:00:04,140', text: 'Australia sent soldiers with machine guns to defeat a bird.' });
  assert.equal(parseSrt(SRT.replace(/\n/g, '\r\n')).length, 3);
});

test('buildSrt: ista vremena i indeksi, novi tekst prelomljen na 42 znaka', () => {
  const c = parseSrt(SRT);
  const out = buildSrt(c, ['Australia envió soldados con ametralladoras para derrotar a un ave.', 'Las aves ganaron.', 'En 1932, los granjeros de Australia Occidental tenían problemas.']);
  const back = parseSrt(out);
  assert.deepEqual(back.map((x) => [x.i, x.time]), c.map((x) => [x.i, x.time]));
  for (const line of out.split('\n')) assert.ok(line.length <= 42 || /-->/.test(line), line);
  assert.throws(() => buildSrt(c, ['a', 'b']), /3/);
});

test('cueErrors: broj titlova, indeksi, prazan tekst, izgubljen broj', () => {
  const c = parseSrt(SRT);
  assert.deepEqual(cueErrors(c, [{ i: 1, text: 'a' }, { i: 2, text: 'b' }, { i: 3, text: 'En 1932, x' }], {}, 'es'), []);
  assert.match(cueErrors(c, [{ i: 1, text: 'a' }], {}, 'es').join('\n'), /3.*1/);
  assert.match(cueErrors(c, [{ i: 1, text: 'a' }, { i: 5, text: 'b' }, { i: 3, text: '1932' }], {}, 'es').join('\n'), /indeks/);
  assert.match(cueErrors(c, [{ i: 1, text: ' ' }, { i: 2, text: 'b' }, { i: 3, text: '1932' }], {}, 'es').join('\n'), /titl 1.*prazan/);
  assert.match(cueErrors(c, [{ i: 1, text: 'a' }, { i: 2, text: 'b' }, { i: 3, text: 'En aquel año' }], {}, 'es').join('\n'), /titl 3.*1932/);
});

test('textErrors: granice YouTube-a, iste m:ss linije, brojevi, rečnik', () => {
  const en = { title: 'The Emu War of 1932', description: 'Intro.\n\nChapters:\n0:00 Start\n0:24 Birds' };
  const ok = { title: 'La Guerra del Emú de 1932', description: 'Intro.\n\nChapters:\n0:00 Inicio\n0:24 Aves' };
  const g = { 'Emu War': { es: 'Guerra del Emú', pt: 'Guerra dos Emus', hi: 'एमु युद्ध' } };
  assert.deepEqual(textErrors(en, ok, g, 'es'), []);
  assert.match(textErrors(en, { ...ok, description: 'Intro.\n\nChapters:\n0:00 Inicio' }, g, 'es').join('\n'), /m:ss/);
  assert.match(textErrors(en, { ...ok, title: 'La Guerra del Emú' }, g, 'es').join('\n'), /naslov.*1932/);
  assert.match(textErrors(en, { ...ok, title: 'x'.repeat(101) + ' 1932 Guerra del Emú' }, g, 'es').join('\n'), /naslov ima/);
});

// ------------------------------------------------------------------ promptovi i Gemini

test('promptovi: cifre 0–9 i za hindi, rečnik, i šalju samo zadata polja', () => {
  const p1 = titlePrompt({ title: 'T 1932', description: 'D' });
  assert.match(p1, /^TASK: TITLE_DESCRIPTION/);
  assert.match(p1, /digits 0-9/i);
  assert.match(p1, /Brazilian Portuguese/);
  assert.match(p1, /glossary/i);
  const p2 = cuesPrompt('hi', [{ i: 1, text: 'In 1932' }], { Emu: { es: 'Emú', pt: 'Emu', hi: 'एमु' } });
  assert.match(p2, /^TASK: SUBTITLES hi/);
  assert.match(p2, /digits 0-9/i);
  assert.match(p2, /एमु/);
  assert.doesNotMatch(p2, /-->/, 'vremena titlova se ne šalju');
  assert.match(backPrompt({ es: { title: 'a', description: 'b' } }), /^TASK: BACK_TRANSLATION/);
});

test('gemini: POST generateContent, ključ u zaglavlju (ne u URL-u), JSON odgovor; greška kaže šta da se uradi', async () => {
  const calls = [];
  const f = async (url, opts) => {
    calls.push({ url: String(url), opts });
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"a":1}' }] }, finishReason: 'STOP' }] }) };
  };
  assert.deepEqual(await gemini('PROMPT', { model: 'gemini-x', key: 'AIzaK', fetch: f }), { a: 1 });
  assert.equal(calls[0].url, `${GEMINI_API}models/gemini-x:generateContent`);
  assert.equal(calls[0].opts.method, 'POST');
  assert.equal(calls[0].opts.headers['x-goog-api-key'], 'AIzaK');
  assert.doesNotMatch(calls[0].url, /AIzaK/);
  const body = JSON.parse(calls[0].opts.body);
  assert.equal(body.generationConfig.responseMimeType, 'application/json');
  assert.equal(body.contents[0].parts[0].text, 'PROMPT');

  const quota = async () => ({ ok: false, status: 429, json: async () => ({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'quota' } }) });
  await assert.rejects(gemini('P', { model: 'm', key: 'k', fetch: quota }), /kvota/);
  const blocked = async () => ({ ok: true, status: 200, json: async () => ({ candidates: [{ finishReason: 'SAFETY' }] }) });
  await assert.rejects(gemini('P', { model: 'm', key: 'k', fetch: blocked }), /SAFETY/);
});

// ------------------------------------------------------------------ ceo tok nad privremenom epizodom

const PUBLISH = `TITLE OPTIONS:
1. The Emu War of 1932 — a
2. Second Title — b

DESCRIPTION:
In 1932, Australia sent soldiers. The Emu War lasted six days.

Chapters:
0:00 Start
0:24 Birds

HASHTAGS:
#AnimatedTales #EmuWar
`;

function episode() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at-loc-'));
  fs.writeFileSync(path.join(dir, 'publish.md'), PUBLISH);
  fs.writeFileSync(path.join(dir, 'subtitles.srt'), SRT);
  fs.writeFileSync(path.join(dir, 'script.md'), 'SECRET-SCRIPT-MARKER');
  fs.writeFileSync(path.join(dir, 'research.md'), 'SECRET-RESEARCH-MARKER');
  return dir;
}

const G = { 'Emu War': { es: 'Guerra del Emú', pt: 'Guerra dos Emus', hi: 'एमु युद्ध' } };
const TR = {
  es: { title: 'La Guerra del Emú de 1932', description: 'En 1932, Australia envió soldados. La Guerra del Emú duró seis días.\n\nChapters:\n0:00 Inicio\n0:24 Aves',
    cues: ['Australia envió soldados con ametralladoras para derrotar a un ave.', 'Las aves ganaron.', 'En 1932, los granjeros de Australia Occidental tenían problemas.'] },
  pt: { title: 'A Guerra dos Emus de 1932', description: 'Em 1932, a Austrália enviou soldados. A Guerra dos Emus durou seis dias.\n\nChapters:\n0:00 Início\n0:24 Aves',
    cues: ['A Austrália enviou soldados com metralhadoras para derrotar uma ave.', 'As aves venceram.', 'Em 1932, os agricultores da Austrália Ocidental estavam em apuros.'] },
  hi: { title: '1932 का एमु युद्ध', description: '1932 में, ऑस्ट्रेलिया ने सैनिक भेजे। एमु युद्ध छह दिन चला।\n\nChapters:\n0:00 शुरुआत\n0:24 पक्षी',
    cues: ['ऑस्ट्रेलिया ने एक पक्षी को हराने के लिए मशीन गन के साथ सैनिक भेजे।', 'पक्षी जीत गए।', '1932 में, पश्चिमी ऑस्ट्रेलिया के किसान मुसीबत में थे।'] },
};

/** Lažan Gemini: odgovara po prvom redu prompta; `broken` vraća prvi put španske titlove bez 1932. */
function fakeGemini({ broken = false } = {}) {
  const prompts = [];
  let brokeOnce = false;
  const f = async (url, opts) => {
    const text = JSON.parse(opts.body).contents[0].parts[0].text;
    prompts.push(text);
    const head = text.split('\n')[0];
    let out;
    if (head === 'TASK: TITLE_DESCRIPTION') {
      out = { glossary: G, ...Object.fromEntries(YT_LANGS.map((l) => [l, { title: TR[l].title, description: TR[l].description }])) };
    } else if (head.startsWith('TASK: SUBTITLES')) {
      const l = head.split(' ')[2];
      let cues = TR[l].cues.map((t, i) => ({ i: i + 1, text: t }));
      if (broken && l === 'es' && !brokeOnce) { brokeOnce = true; cues = cues.map((c) => (c.i === 3 ? { ...c, text: 'En aquel año, los granjeros tenían problemas.' } : c)); }
      out = { cues };
    } else if (head === 'TASK: BACK_TRANSLATION') {
      out = Object.fromEntries(YT_LANGS.map((l) => [l, { title: 'The Emu War of 1932', description: 'In 1932, Australia sent soldiers.' }]));
    } else throw new Error(`nepoznat zadatak: ${head}`);
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] }, finishReason: 'STOP' }] }) };
  };
  f.prompts = prompts;
  return f;
}

test('runLocalize: pet zahteva, meta.json po ugovoru, titlovi sa istim vremenima; Gemini ne vidi skriptu ni research', async () => {
  const dir = episode();
  const f = fakeGemini();
  const r = await runLocalize({ dir, titleN: 1, model: 'gemini-x', key: 'k', fetch: f });
  assert.equal(f.prompts.length, 5);
  assert.deepEqual(localizeMetaErrors(r.meta), []);
  assert.equal(r.meta.title_n, 1);
  assert.equal(r.meta.title_en, 'The Emu War of 1932');
  assert.equal(r.meta.prompt_version, PROMPT_VERSION);
  assert.equal(r.meta.source_hash, localizeSourceHash({ publishText: PUBLISH, srt: SRT, titleN: 1 }));
  assert.equal(r.meta.langs.hi.cues, 3);
  assert.deepEqual(parseSrt(r.srts.es).map((c) => c.time), parseSrt(SRT).map((c) => c.time));
  const all = f.prompts.join('\n');
  assert.doesNotMatch(all, /SECRET-(SCRIPT|RESEARCH)-MARKER/);
  assert.doesNotMatch(all, /#AnimatedTales/, 'hashtagovi se ne prevode');
  assert.doesNotMatch(all, /Second Title/, 'samo izabrani naslov');
});

test('runLocalize: titlovi sa izgubljenim brojem dobijaju jedan popravni zahtev sa spiskom grešaka', async () => {
  const f = fakeGemini({ broken: true });
  const r = await runLocalize({ dir: episode(), titleN: 1, model: 'gemini-x', key: 'k', fetch: f });
  assert.equal(f.prompts.length, 6);
  assert.match(f.prompts.find((p) => /FIX/.test(p)), /1932/);
  assert.match(parseSrt(r.srts.es)[2].text, /1932/);
});

test('runLocalize: kad ni popravka ne prođe, ništa se ne vraća za upis', async () => {
  const always = fakeGemini();
  const f = async (url, opts) => {
    const res = await always(url, opts);
    const body = await res.json();
    const head = JSON.parse(opts.body).contents[0].parts[0].text.split('\n')[0];
    if (head === 'TASK: TITLE_DESCRIPTION') {
      const out = JSON.parse(body.candidates[0].content.parts[0].text);
      out.es.title = 'Sin año';
      body.candidates[0].content.parts[0].text = JSON.stringify(out);
    }
    return { ok: true, status: 200, json: async () => body };
  };
  await assert.rejects(runLocalize({ dir: episode(), titleN: 1, model: 'm', key: 'k', fetch: f }), /es.*naslov.*1932/);
});

test('runLocalize: nepostojeći broj naslova je greška pre ijednog zahteva', async () => {
  const f = fakeGemini();
  await assert.rejects(runLocalize({ dir: episode(), titleN: 7, model: 'm', key: 'k', fetch: f }), /naslov 7/);
  assert.equal(f.prompts.length, 0);
});

test('writeLocalize + isFresh: upis u localize/, isti izvor = svež; promena naslova ili titlova = zastareo', async () => {
  const dir = episode();
  const r = await runLocalize({ dir, titleN: 1, model: 'gemini-x', key: 'k', fetch: fakeGemini() });
  writeLocalize(dir, r);
  for (const l of YT_LANGS) assert.ok(fs.existsSync(path.join(dir, 'localize', `subtitles.${l}.srt`)), l);
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'localize', 'meta.json'), 'utf8'));
  assert.equal(isFresh(dir, meta, 1), true);
  assert.equal(isFresh(dir, meta, 2), false, 'drugi naslov');
  fs.appendFileSync(path.join(dir, 'subtitles.srt'), '\n');
  assert.equal(isFresh(dir, meta, 1), false, 'promenjeni titlovi');
});

test('loadSource: izabrani naslov, opis sa chapterima, titlovi; bez publish.md ili subtitles.srt je greška', () => {
  const dir = episode();
  const s = loadSource(dir, 2);
  assert.equal(s.title, 'Second Title');
  assert.match(s.description, /Chapters:\n0:00 Start/);
  assert.doesNotMatch(s.description, /#AnimatedTales/);
  assert.equal(s.cues.length, 3);
  fs.rmSync(path.join(dir, 'subtitles.srt'));
  assert.throws(() => loadSource(dir, 1), /subtitles\.srt/);
});

test('parseArgs: epizoda, --title N obavezan osim uz --check-key, --force', () => {
  assert.deepEqual(parseArgs(['episodes/emu-war', '--title', '1']), { dir: 'episodes/emu-war', titleN: 1, checkKey: false, force: false, help: false, error: null });
  assert.equal(parseArgs(['--check-key']).error, null);
  assert.match(parseArgs(['episodes/emu-war']).error, /--title/);
  assert.match(parseArgs(['episodes/emu-war', '--title', 'x']).error, /--title/);
  assert.equal(parseArgs(['episodes/emu-war', '--title', '2', '--force']).force, true);
});
