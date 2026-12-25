// tests/localize.test.mjs
//
//   node --test "tests/*.test.mjs"
//
// tools/localize.mjs: prevod izabranog naslova, opisa i titlova na es/pt/hi koji rade Claude agenti (od 11. dec
// 2026). Alat priprema zadatke, proverava nacrte i upisuje localize/. Najvažnije: provera brojeva (smer
// original → prevod, po vrednosti), isti titlovi i vremena, ništa se ne upisuje dok ijedan deo pada, i da
// zadaci nose samo javna polja.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  PROMPT_VERSION, WORK_DIR, parseSrt, buildSrt, numberValues, missingNumbers, chapterTimes, glossaryErrors,
  textErrors, cueErrors, textTask, cuesTask, textDraftErrors, cueDraftErrors, prepareLocalize, checkLocalize,
  importLocalize, loadSource, isFresh, parseArgs,
  PACK_WORK_DIR, preparePack, checkPack, importPack, pickTitle, isPackFresh,
} from '../tools/localize.mjs';
import { buildDescription, descriptionBytesFor, localizeMetaErrors, localizeSourceHash, YT_LANGS, YT_LIMITS } from '../tools/contract.mjs';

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

// yt-publish dodaje hashtagove i prevodu, pa ga meri prema 5.000 bajtova; --import mora da meri isto, inače kaže
// OK za opis koji otpremanje odbije (pregled grane, 11. dec 2026).
test('textErrors i textTask: opis se meri sa hashtagovima originala, kao u yt-publish', () => {
  const hashtags = ['#history', '#myth'];
  const room = descriptionBytesFor(hashtags);
  assert.equal(room, YT_LIMITS.descriptionBytes - Buffer.byteLength('\n\n#history #myth'));
  const en = { title: 'T', description: 'Intro.', hashtags };
  const fits = { title: 'T', description: `Intro.${'x'.repeat(room - 'Intro.'.length)}` };
  assert.deepEqual(textErrors(en, fits, {}, 'es'), []);
  assert.equal(Buffer.byteLength(buildDescription(fits.description, hashtags)), YT_LIMITS.descriptionBytes);
  const over = { ...fits, description: `${fits.description}x` };
  assert.match(textErrors(en, over, {}, 'es').join('\n'), /opis sa hashtagovima ima 5001 bajtova/);
  assert.match(textTask({ title: 'T', description: 'D', hashtags }, PATHS), new RegExp(`Description: at most ${room} bytes`));
});

test('loadSource: hashtagovi iz publish.md idu uz izvor (greek-gods-compilation)', () => {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'episodes', 'greek-gods-compilation');
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'localize', 'meta.json'), 'utf8'));
  const src = loadSource(dir, meta.title_n);
  assert.ok(src.hashtags.length > 0);
  // Današnji hindi opis kompilacije (4.740 B) staje i sa hashtagovima.
  assert.deepEqual(textErrors(src, meta.langs.hi, {}, 'hi').filter((e) => /bajtova/.test(e)), []);
});

// ------------------------------------------------------------------ privremena epizoda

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

const PATHS = { dirRel: 'episodes/emu-war', titleN: 1 };
const textDraft = (over = {}) => ({
  model: 'claude-opus-5-5',
  glossary: G,
  ...Object.fromEntries(YT_LANGS.map((l) => [l, { title: TR[l].title, description: TR[l].description }])),
  ...over,
});
const cueDraft = (l, over = {}) => ({
  cues: TR[l].cues.map((t, i) => ({ i: i + 1, text: t })),
  back: { title: 'The Emu War of 1932', description: 'In 1932, Australia sent soldiers.' },
  ...over,
});
const work = (dir) => path.join(dir, WORK_DIR);
const put = (dir, name, obj) => fs.writeFileSync(path.join(work(dir), name), JSON.stringify(obj));

// ------------------------------------------------------------------ zadaci za agente

test('textTask: cifre 0–9 i za hindi, brazilski portugalski, rečnik, putanja text.json i komanda provere', () => {
  const t = textTask({ title: 'The Emu War of 1932', description: 'D' }, PATHS);
  assert.match(t, /digits 0-9/i);
  assert.match(t, /Brazilian Portuguese/);
  assert.match(t, /glossary/i);
  assert.match(t, /Olympic Games/, 'pravilo o imenu, iz greške ओलंपिक (10. dec 2026)');
  assert.match(t, /tirar a sorte grande/, 'pravilo o idiomu, iz greške u pt opisu');
  assert.match(t, /episodes\/emu-war\/\.cache\/localize\/text\.json/);
  assert.match(t, /node tools\/localize\.mjs episodes\/emu-war --title 1 --check text/);
  assert.match(t, /The Emu War of 1932/);
});

// Bilo je 4.500 uz proveru od 5.000: dozvoljen engleski opis (1.800 B) daje oko 4.860 B na hindiju, pa je uputstvo
// teralo prevodioca da skraćuje, suprotno „Do not drop sentences" (pregled grane, 11. dec 2026).
test('textTask: granica opisa u uputstvu je ista kao u proveri (YT_LIMITS)', () => {
  const t = textTask({ title: 'T', description: 'D' }, PATHS);
  assert.match(t, new RegExp(`Description: at most ${YT_LIMITS.descriptionBytes} bytes`));
  assert.match(t, new RegExp(`Title: at most ${YT_LIMITS.title} characters`));
  assert.doesNotMatch(t, /4500/);
});

test('cuesTask: imena iz rečnika za taj jezik, bez vremena titlova, povratni prevod bez engleskog originala', () => {
  const cues = parseSrt(SRT);
  const t = cuesTask('hi', { cues, translated: { title: TR.hi.title, description: TR.hi.description }, glossary: G }, PATHS);
  assert.match(t, /Hindi \(hi\)/);
  assert.match(t, /एमु युद्ध/);
  assert.doesNotMatch(t, /Guerra del Emú/, 'samo imena tog jezika');
  assert.doesNotMatch(t, /-->/, 'vremena titlova se ne šalju');
  assert.match(t, /"i": 3/);
  assert.match(t, /1932 का एमु युद्ध/, 'naslov koji se vraća na engleski');
  assert.doesNotMatch(t, /The Emu War of 1932/, 'povratni prevod ne vidi engleski original');
  assert.match(t, /cues\.hi\.json/);
  assert.match(t, /--title 1 --check hi/);
});

// ------------------------------------------------------------------ provere nacrta

test('textDraftErrors: ispravan nacrt prolazi; bez modela, rupa u rečniku i izgubljen broj padaju', () => {
  const en = { title: 'The Emu War of 1932', description: 'In 1932, Australia sent soldiers. The Emu War lasted six days.\n\nChapters:\n0:00 Start\n0:24 Birds' };
  assert.deepEqual(textDraftErrors(en, textDraft()), []);
  assert.match(textDraftErrors(en, textDraft({ model: '' })).join('\n'), /model/);
  assert.match(textDraftErrors(en, textDraft({ glossary: { 'Emu War': { es: 'Guerra del Emú', pt: 'Guerra dos Emus' } } })).join('\n'), /Emu War.*hi/);
  assert.match(textDraftErrors(en, textDraft({ es: { title: 'La Guerra del Emú', description: TR.es.description } })).join('\n'), /es: naslov: fali broj 1932/);
  assert.match(textDraftErrors(en, textDraft({ pt: undefined })).join('\n'), /pt: nema \{title, description\}/);
  assert.match(textDraftErrors(en, []).join('\n'), /koren/);
});

test('cueDraftErrors: titlovi kao cueErrors, plus obavezan povratni prevod', () => {
  const cues = parseSrt(SRT);
  assert.deepEqual(cueDraftErrors(cues, cueDraft('es'), G, 'es'), []);
  assert.match(cueDraftErrors(cues, cueDraft('es', { back: undefined }), G, 'es').join('\n'), /back/);
  assert.match(cueDraftErrors(cues, cueDraft('es', { cues: [{ i: 1, text: 'a' }] }), G, 'es').join('\n'), /3.*1/);
});

// ------------------------------------------------------------------ ceo tok nad privremenom epizodom

test('prepare: prvo samo task-text.md; posle ispravnog text.json i zadaci po jeziku; zadaci ne nose skriptu, research ni hashtagove', () => {
  const dir = episode();
  const r1 = prepareLocalize(dir, 1, { dirRel: 'episodes/x' });
  assert.equal(r1.status, 'text');
  assert.ok(fs.existsSync(path.join(work(dir), 'task-text.md')));
  assert.ok(!fs.existsSync(path.join(work(dir), 'task-es.md')));

  put(dir, 'text.json', textDraft({ hi: { title: 'एमु युद्ध', description: TR.hi.description } }));
  const r2 = prepareLocalize(dir, 1, { dirRel: 'episodes/x' });
  assert.equal(r2.status, 'text', 'hindi naslov bez 1932 ne pušta zadatke za titlove');
  assert.match(r2.textErrors.join('\n'), /hi: naslov: fali broj 1932/);

  put(dir, 'text.json', textDraft());
  const r3 = prepareLocalize(dir, 1, { dirRel: 'episodes/x' });
  assert.equal(r3.status, 'cues');
  const all = fs.readdirSync(work(dir)).filter((f) => f.endsWith('.md')).map((f) => fs.readFileSync(path.join(work(dir), f), 'utf8')).join('\n');
  assert.equal(fs.readdirSync(work(dir)).filter((f) => /^task-/.test(f)).length, 4);
  assert.doesNotMatch(all, /SECRET-(SCRIPT|RESEARCH)-MARKER/);
  assert.doesNotMatch(all, /#AnimatedTales/, 'hashtagovi se ne prevode');
  assert.doesNotMatch(all, /Second Title/, 'samo izabrani naslov');
});

test('check: fajl koji ne postoji je null, ispravan [], greške po delu; titlovi čekaju ispravan text.json', () => {
  const dir = episode();
  assert.throws(() => checkLocalize(dir, 1), /--prepare/);
  prepareLocalize(dir, 1);
  put(dir, 'cues.es.json', cueDraft('es'));
  let { parts } = checkLocalize(dir, 1);
  assert.equal(parts.text, null);
  assert.match(parts.es.join('\n'), /prvo text\.json/);
  put(dir, 'text.json', textDraft());
  fs.writeFileSync(path.join(work(dir), 'cues.pt.json'), '{"cues": [');
  put(dir, 'cues.hi.json', cueDraft('hi', { cues: cueDraft('hi').cues.map((c) => (c.i === 3 ? { ...c, text: 'किसान मुसीबत में थे।' } : c)) }));
  ({ parts } = checkLocalize(dir, 1));
  assert.deepEqual(parts.text, []);
  assert.deepEqual(parts.es, []);
  assert.match(parts.pt.join('\n'), /nije ispravan JSON/);
  assert.match(parts.hi.join('\n'), /titl 3: fali broj 1932/);
});

test('import: kad fali ili padne ijedan deo, ništa se ne upisuje', () => {
  const dir = episode();
  prepareLocalize(dir, 1);
  put(dir, 'text.json', textDraft());
  put(dir, 'cues.es.json', cueDraft('es'));
  put(dir, 'cues.pt.json', cueDraft('pt'));
  assert.throws(() => importLocalize(dir, 1), /ništa nije upisano[\s\S]*cues\.hi\.json: ne postoji/);
  assert.ok(!fs.existsSync(path.join(dir, 'localize')));
});

test('import: meta.json po ugovoru (model iz text.json, povratni prevod od subagenta), titlovi sa istim vremenima; posle toga svež', () => {
  const dir = episode();
  prepareLocalize(dir, 1);
  put(dir, 'text.json', textDraft());
  for (const l of YT_LANGS) put(dir, `cues.${l}.json`, cueDraft(l, { back: { title: `back ${l}`, description: 'd' } }));
  const r = importLocalize(dir, 1);
  assert.deepEqual(localizeMetaErrors(r.meta), []);
  assert.equal(r.meta.model, 'claude-opus-5-5');
  assert.equal(r.meta.prompt_version, PROMPT_VERSION);
  assert.equal(r.meta.title_en, 'The Emu War of 1932');
  assert.equal(r.meta.source_hash, localizeSourceHash({ publishText: PUBLISH, srt: SRT, titleN: 1 }));
  assert.equal(r.meta.langs.pt.back.title, 'back pt');
  assert.equal(r.meta.langs.hi.cues, 3);
  for (const l of YT_LANGS) {
    const srt = fs.readFileSync(path.join(dir, 'localize', `subtitles.${l}.srt`), 'utf8');
    assert.deepEqual(parseSrt(srt).map((c) => c.time), parseSrt(SRT).map((c) => c.time), l);
  }
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'localize', 'meta.json'), 'utf8'));
  assert.equal(isFresh(dir, meta, 1), true);
  assert.equal(isFresh(dir, meta, 2), false, 'drugi naslov');
  assert.equal(prepareLocalize(dir, 1).status, 'fresh');
  assert.equal(prepareLocalize(dir, 1, { force: true }).status, 'cues', '--force: novi zadaci, nacrti ostaju jer je izvor isti');
  fs.appendFileSync(path.join(dir, 'subtitles.srt'), '\n');
  assert.equal(isFresh(dir, meta, 1), false, 'promenjeni titlovi');
});

test('promena izvora posle --prepare: provera traži novi --prepare, a on briše stare nacrte', () => {
  const dir = episode();
  prepareLocalize(dir, 1);
  put(dir, 'text.json', textDraft());
  prepareLocalize(dir, 1);
  fs.writeFileSync(path.join(dir, 'publish.md'), PUBLISH.replace('six days', 'six long days'));
  assert.throws(() => checkLocalize(dir, 1), /--prepare ponovo/);
  const r = prepareLocalize(dir, 1);
  assert.equal(r.cleared, true);
  assert.equal(r.status, 'text');
  assert.ok(!fs.existsSync(path.join(work(dir), 'text.json')));
  assert.ok(!fs.existsSync(path.join(work(dir), 'task-es.md')));
});

test('loadSource: izabrani naslov, opis sa chapterima, titlovi; bez publish.md ili subtitles.srt je greška', () => {
  const dir = episode();
  const s = loadSource(dir, 2);
  assert.equal(s.title, 'Second Title');
  assert.match(s.description, /Chapters:\n0:00 Start/);
  assert.doesNotMatch(s.description, /#AnimatedTales/);
  assert.equal(s.cues.length, 3);
  assert.throws(() => loadSource(dir, 7), /naslov 7/);
  fs.rmSync(path.join(dir, 'subtitles.srt'));
  assert.throws(() => loadSource(dir, 1), /subtitles\.srt/);
});

test('parseArgs: epizoda, --title N i tačno jedan od --prepare/--check/--import; --force samo uz --prepare', () => {
  assert.deepEqual(parseArgs(['episodes/emu-war', '--title', '1', '--prepare']),
    { dir: 'episodes/emu-war', titleN: 1, mode: 'prepare', part: null, force: false, help: false, error: null });
  assert.equal(parseArgs(['episodes/emu-war', '--title', '1', '--check', 'hi']).part, 'hi');
  assert.equal(parseArgs(['episodes/emu-war', '--title', '1', '--check']).part, null);
  assert.equal(parseArgs(['episodes/emu-war', '--title', '2', '--prepare', '--force']).force, true);
  assert.match(parseArgs(['episodes/emu-war', '--title', '1']).error, /--prepare/);
  assert.match(parseArgs(['episodes/emu-war', '--prepare']).error, /--title/);
  assert.match(parseArgs(['episodes/emu-war', '--title', 'x', '--prepare']).error, /--title/);
  assert.match(parseArgs(['episodes/emu-war', '--title', '1', '--prepare', '--import']).error, /tačno jedno/);
  assert.match(parseArgs(['episodes/emu-war', '--title', '1', '--import', '--force']).error, /--force/);
  assert.match(parseArgs(['--check-key']).error, /nepoznat/, 'Gemini ključ više ne postoji');
});

// ------------------------------------------------------------------ svi naslovi uz publish paket (25. dec 2026)

const T2 = { es: 'Segundo título', pt: 'Segundo título', hi: 'दूसरा शीर्षक' };
const packWork = (dir) => path.join(dir, PACK_WORK_DIR);
const putPack = (dir, name, obj) => fs.writeFileSync(path.join(packWork(dir), name), JSON.stringify(obj));
const packText = (over = {}) => ({
  model: 'claude-opus-5-6',
  glossary: G,
  titles_en: { 1: 'The Emu War of 1932', 2: 'Second Title' },
  ...Object.fromEntries(YT_LANGS.map((l) => [l, { titles: { 1: TR[l].title, 2: T2[l] }, description: TR[l].description }])),
  ...over,
});
const packCues = (l) => ({
  cues: cueDraft(l).cues,
  back: { titles: { 1: { of: TR[l].title, back: `back 1 ${l}` }, 2: { of: T2[l], back: `back 2 ${l}` } }, description: 'back d' },
});
function packed() {
  const dir = episode();
  preparePack(dir);
  putPack(dir, 'text.json', packText());
  for (const l of YT_LANGS) putPack(dir, `cues.${l}.json`, packCues(l));
  importPack(dir);
  return dir;
}

test('paket: zadaci nose sve naslove; posle uvoza je svež, a meta.json nastaje tek izborom', () => {
  const dir = episode();
  assert.equal(preparePack(dir, { dirRel: 'episodes/x' }).status, 'text');
  const task = fs.readFileSync(path.join(packWork(dir), 'task-text.md'), 'utf8');
  assert.match(task, /The Emu War of 1932[\s\S]*Second Title/);
  assert.match(task, /localize-all\/text\.json/);
  assert.match(task, /--title all --check text/);
  assert.doesNotMatch(task, /#AnimatedTales|SECRET/);
  putPack(dir, 'text.json', packText());
  assert.equal(preparePack(dir, { dirRel: 'episodes/x' }).status, 'cues');
  const hi = fs.readFileSync(path.join(packWork(dir), 'task-hi.md'), 'utf8');
  assert.match(hi, /दूसरा शीर्षक/);
  assert.doesNotMatch(hi, /Second Title|The Emu War of 1932/, 'povratni prevod ne vidi engleski original');
  assert.throws(() => importPack(dir), /ništa nije upisano/);
  assert.ok(!fs.existsSync(path.join(dir, 'localize')));
  for (const l of YT_LANGS) putPack(dir, `cues.${l}.json`, packCues(l));
  assert.equal(isPackFresh(dir, importPack(dir)), true);
  assert.ok(!fs.existsSync(path.join(dir, 'localize', 'meta.json')));
  assert.equal(preparePack(dir).status, 'fresh');
});

test('pick: izabrani naslov daje meta.json po ugovoru, svež za yt-publish; drugi izbor bez novog prevoda', () => {
  const dir = packed();
  for (const n of [2, 1]) {
    const meta = pickTitle(dir, n);
    assert.deepEqual(localizeMetaErrors(meta), []);
    assert.equal(isFresh(dir, meta, n), true);
    assert.equal(meta.langs.es.title, n === 2 ? T2.es : TR.es.title);
    assert.equal(meta.langs.es.back.title, `back ${n} es`);
  }
});

test('pick: izmena pin komentara i redosleda naslova ne traži nov prevod; opis ili titlovi traže', () => {
  const dir = packed();
  const pub = path.join(dir, 'publish.md');
  fs.writeFileSync(pub, `${PUBLISH.replace('1. The Emu War of 1932 — a\n2. Second Title — b', '1. Second Title — b\n2. The Emu War of 1932 — a')}\nPINNED COMMENT:\nNew\n`);
  assert.equal(pickTitle(dir, 2).langs.pt.title, TR.pt.title);
  fs.writeFileSync(pub, PUBLISH.replace('six days', 'six long days'));
  assert.throws(() => pickTitle(dir, 1), /menjani posle prevoda/);
  fs.writeFileSync(pub, PUBLISH);
  fs.appendFileSync(path.join(dir, 'subtitles.srt'), '\n4\n00:00:12,000 --> 00:00:13,000\nMore.\n');
  assert.throws(() => pickTitle(dir, 1), /menjani posle prevoda/);
  assert.throws(() => pickTitle(episode(), 1), /pack\.json/);
});

// la-navidad: vlasnik je u Studiju dodao „- La Navidad" na naslov 1. Ostalo mora da ostane prevedeno.
test('izmenjen naslov: pick staje, nacrti ostaju, pada samo taj naslov i njegov povratni prevod', () => {
  const dir = packed();
  fs.writeFileSync(path.join(dir, 'publish.md'), PUBLISH.replace('2. Second Title', '2. Second Title - Extra'));
  assert.throws(() => pickTitle(dir, 2), /nije preveden/);
  assert.equal(pickTitle(dir, 1).title_n, 1);
  const r = preparePack(dir);
  assert.equal(r.cleared, false);
  assert.equal(r.textErrors.length, 1);
  assert.match(r.textErrors[0], /titles_en\.2/);
  const es = { titles: { 1: TR.es.title, 2: 'Segundo título - Extra' }, description: TR.es.description };
  putPack(dir, 'text.json', packText({ titles_en: { 1: 'The Emu War of 1932', 2: 'Second Title - Extra' }, es }));
  const { parts } = checkPack(dir);
  assert.deepEqual(parts.text, []);
  assert.match(parts.es.join('\n'), /^back\.titles\.2: povratni prevod je za drugi tekst/);
});

test('paket: greške nose broj naslova, a greška opisa se ne ponavlja po naslovu', () => {
  const dir = episode();
  preparePack(dir);
  putPack(dir, 'text.json', packText({ es: { titles: { 1: 'La Guerra del Emú', 2: 'x'.repeat(101) }, description: 'Guerra del Emú.\n\nChapters:\n0:00 A\n0:24 B' } }));
  const errs = checkPack(dir).parts.text;
  assert.ok(errs.includes('es: naslov 1: fali broj 1932'), errs.join('\n'));
  assert.match(errs.join('\n'), /es: naslov 2 ima 101/);
  assert.equal(errs.filter((e) => /es: opis: fali broj 1932/.test(e)).length, 1);
});

test('parseArgs: --title all i --pick', () => {
  assert.equal(parseArgs(['e', '--title', 'all', '--prepare']).titleN, 'all');
  assert.equal(parseArgs(['e', '--title', '3', '--pick']).mode, 'pick');
  assert.match(parseArgs(['e', '--title', 'all', '--pick']).error, /broj izabranog/);
  assert.match(parseArgs(['e', '--title', '3', '--pick', '--force']).error, /--force/);
});
