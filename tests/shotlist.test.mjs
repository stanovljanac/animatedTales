// tests/shotlist.test.mjs
//
//   node --test tests/
//
// Verifikacija iz docs/plan/C08-render-i-shotlist.md za `tools/shotlist.mjs`: `--only`
// filtriranje i grupisanje linkovanih shotova. Uz njih i provera koja se ne vidi u planu
// ali je jedini razlog zašto ovaj alat postoji — prompt izlazi doslovno, neprelomljen.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CEILING, DAILY, MONTHLY, clipGenLen, creditLines, creditPlan, genCost,
  imageFile, main, parseArgs, renderBoard, renderShotlist, resolveOnly, shiftLine,
} from '../tools/shotlist.mjs';
import { loadStoryboard } from '../tools/contract.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(HERE, 'fixtures');
const GOOD = path.join(FIX, 'good-episode');
const LINKED = path.join(FIX, 'linked-episode');

const load = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'storyboard.json'), 'utf8'));

const shotHeads = (out) => out.split('\n').filter((l) => l.startsWith('shot '));

/**
 * Indeks reda na kojem `block` stoji u `lines` kao neprekinut niz redova, ili -1.
 * Ne sme se tražiti po prvom redu prompta: dva shota dele istu `STYLE:` liniju, pa bi
 * `indexOf` uporedio pogrešan shot i test bi lagao u oba smera.
 */
function blockAt(lines, block) {
  const want = block.split('\n');
  for (let i = 0; i <= lines.length - want.length; i += 1) {
    if (want.every((l, j) => lines[i + j] === l)) return i;
  }
  return -1;
}

const ids = (sb) => sb.beats.flatMap((b) => b.shots).map((s) => s.shot_id);
const only = (sb, list) => renderShotlist(sb, { only: resolveOnly(ids(sb), list) });

// ---------------------------------------------------------------- --only

test('shotlist: bez --only izlaze svi shotovi', () => {
  const sb = load(GOOD);
  assert.equal(shotHeads(renderShotlist(sb)).length, 3);
});

test('shotlist: --only 1,3 daje tačno dve stavke', () => {
  const sb = load(GOOD);
  const heads = shotHeads(only(sb, ['1', '3']));
  assert.equal(heads.length, 2);
  assert.ok(heads[0].startsWith('shot 01 '));
  assert.ok(heads[1].startsWith('shot 03 '));
});

test('shotlist: --only prima i `01` i `1`, sa istim izlazom', () => {
  const sb = load(GOOD);
  assert.equal(only(sb, ['01', '03']), only(sb, ['1', '3']));
});

test('shotlist: --only zadržava redosled generisanja, ne redosled argumenata', () => {
  const sb = load(GOOD);
  assert.deepEqual(shotHeads(only(sb, ['3', '1'])).map((l) => l.slice(5, 7)), ['01', '03']);
});

test('shotlist: --only sa nepostojećim shotom pada i kaže koji postoje', () => {
  const sb = load(GOOD);
  assert.throws(() => only(sb, ['1', '9']), (err) => {
    assert.match(err.message, /shot ne postoji: 9/);
    assert.match(err.message, /postoje: 01, 02, 03/);
    return true;
  });
});

test('shotlist: --only broji zaglavlje po prikazanim, ne po svim shotovima', () => {
  const sb = load(GOOD);
  assert.ok(only(sb, ['1', '3']).split('\n')[0].includes('2 shota od 3 (--only)'));
  assert.ok(only(sb, ['1']).split('\n')[0].includes('1 shot od 3 (--only)'));
});

test('resolveOnly: nenumerički shot_id se razrešava doslovno', () => {
  assert.deepEqual([...resolveOnly(['01', '2b'], ['2b', '1'])], ['2b', '01']);
  assert.throws(() => resolveOnly(['01'], ['2b']), /shot ne postoji: 2b/);
});

// ---------------------------------------------------------------- grupisanje lanaca

test('shotlist: linkovani shotovi izlaze pod jednim zaglavljem lanca, pre oba shota', () => {
  const out = renderShotlist(load(GOOD));
  const lines = out.split('\n');
  const chain = lines.findIndex((l) => l.startsWith('LANAC B01'));
  const s01 = lines.findIndex((l) => l.startsWith('shot 01 '));
  const s02 = lines.findIndex((l) => l.startsWith('shot 02 '));
  assert.ok(chain >= 0, 'nema zaglavlja lanca');
  assert.ok(chain < s01 && s01 < s02, 'zaglavlje lanca ne stoji pre oba shota');
  assert.equal(lines.filter((l) => l.startsWith('LANAC B01')).length, 1);
});

test('shotlist: zaglavlje lanca kaže da shotovi dele lokaciju i svetlo', () => {
  const out = renderShotlist(load(GOOD));
  assert.ok(out.includes('spajaju se dissolve-om'));
  assert.ok(out.includes('istom lokacijom i istim svetlom'));
});

test('shotlist: samostalan shot nema zaglavlje lanca', () => {
  const out = renderShotlist(load(GOOD));
  const lines = out.split('\n');
  const s03 = lines.findIndex((l) => l.startsWith('shot 03 '));
  assert.ok(lines[s03].includes('samostalan, tvrd rez'));
  assert.ok(!lines.slice(s03).some((l) => l.startsWith('LANAC')));
});

test('shotlist: lanac od tri shota nosi A/B/C i broj u lancu', () => {
  const out = renderShotlist(load(LINKED));
  assert.ok(out.includes('LANAC B01 — 3 shota (01, 02, 03), spajaju se dissolve-om.'));
  for (const [id, letter] of [['01', 'A'], ['02', 'B'], ['03', 'C']]) {
    assert.ok(shotHeads(out).some((l) => l.startsWith(`shot ${id} `) && l.includes(`${letter} od 3`)),
      `shot ${id} nije označen kao ${letter} od 3`);
  }
});

test('shotlist: --only iz lanca zadržava naznaku lanca i kaže šta je sakriveno', () => {
  const sb = load(LINKED);
  const out = only(sb, ['2']);
  assert.equal(shotHeads(out).length, 1);
  assert.ok(out.includes('LANAC B01 — 3 shota (01, 02, 03)'), 'lanac je nestao iz zaglavlja');
  assert.ok(out.includes('(--only prikazuje 02)'));
  assert.ok(out.includes('B od 3'), 'izgubljeno mesto shota u lancu');
});

// ---------------------------------------------------------------- promptovi

test('shotlist: promptovi izlaze doslovno, red po red, bez ukrasa', () => {
  const sb = load(GOOD);
  const out = renderShotlist(sb);
  const lines = out.split('\n');
  for (const b of sb.beats) {
    for (const s of b.shots) {
      for (const p of [s.image_prompt, s.animation_prompt]) {
        assert.ok(blockAt(lines, p) >= 0,
          `prompt shota ${s.shot_id} nije izašao kao neprekinut blok redova`);
      }
    }
  }
});

test('shotlist: nigde nema markdown ograde oko prompta', () => {
  assert.ok(!renderShotlist(load(GOOD)).includes('```'));
});

test('shotlist: prompt sa dugim redom se ne prelama', () => {
  const sb = load(GOOD);
  const long = `SUBJECT: ${'x'.repeat(400)}`;
  sb.beats[0].shots[0].image_prompt += `\n${long}`;
  assert.ok(renderShotlist(sb).split('\n').includes(long));
});

test('shotlist: broj reči uz prompt poštuje srpsku gramatiku broja', () => {
  const out = renderShotlist(load(GOOD));
  assert.ok(/IMAGE PROMPT \(151 reč\)/.test(out), 'broj reči image prompta nije 151 reč');
  assert.ok(/ANIMATION PROMPT \(98 reči\)/.test(out), 'broj reči animation prompta nije 98 reči');
});

// ---------------------------------------------------------------- čeklista

test('shotlist: po shotu izlaze tri koraka — slika, klip sa ingredientom, snimanje klipa', () => {
  const sb = load(GOOD);
  const out = renderShotlist(sb);
  assert.ok(out.includes('  [ ] 1. image prompt -> slika; sačuvaj je kao images/shot01.jpeg'));
  assert.ok(out.includes('  [ ] 2. animation prompt -> klip; ingredient: images/shot01.jpeg'));
  assert.ok(out.includes('  [ ] 3. sačuvaj klip kao shots/part01.mp4 (traje bar 6.5s)'));
});

test('shotlist: shot bez ingredienta to kaže, a sliku i dalje čuva po konvenciji', () => {
  const sb = load(GOOD);
  const s = sb.beats[1].shots[0];
  assert.equal(s.ingredient_image, null);
  const out = renderShotlist(sb);
  assert.ok(out.includes('  [ ] 1. image prompt -> slika; sačuvaj je kao images/shot03.jpeg'));
  assert.ok(out.includes('ingredient: nema (ingredient_image: null), generiši bez ulazne slike'));
});

test('imageFile: prati `ingredient_image`, pa tek onda konvenciju invarijante 13', () => {
  assert.equal(imageFile({ shot_id: '07', ingredient_image: 'images/shot07.jpeg' }), 'images/shot07.jpeg');
  assert.equal(imageFile({ shot_id: '07', ingredient_image: null }), 'images/shot07.jpeg');
  assert.equal(imageFile({ shot_id: '07', ingredient_image: 'images/alt.jpeg' }), 'images/alt.jpeg');
});

test('shotlist: izlaz je deterministički', () => {
  const sb = load(GOOD);
  assert.equal(renderShotlist(sb), renderShotlist(load(GOOD)));
});

// ---------------------------------------------------------------- CLI

test('parseArgs: --only u oba oblika, ponovljeno se sabira', () => {
  assert.deepEqual(parseArgs(['x', '--only', '7,12']).only, ['7', '12']);
  assert.deepEqual(parseArgs(['x', '--only=7, 12']).only, ['7', '12']);
  assert.deepEqual(parseArgs(['x', '--only', '7', '--only', '12']).only, ['7', '12']);
  assert.equal(parseArgs(['x']).only, null);
});

test('parseArgs: prazan ili nedostajući --only pada', () => {
  assert.throws(() => parseArgs(['x', '--only']), /--only traži spisak/);
  assert.throws(() => parseArgs(['x', '--only', ' , ']), /prazan spisak/);
  assert.throws(() => parseArgs(['x', '--kobajagi']), /nepoznata opcija/);
  assert.throws(() => parseArgs([]), /nedostaje folder epizode/);
});

test('CLI: piše na stdout i ne dira folder epizode', () => {
  const before = fs.readdirSync(GOOD).sort();
  const write = process.stdout.write;
  let out = '';
  process.stdout.write = (chunk) => { out += chunk; return true; };
  try {
    assert.equal(main([GOOD, '--only', '1,3']), 0);
  } finally {
    process.stdout.write = write;
  }
  assert.equal(shotHeads(out).length, 2);
  assert.deepEqual(fs.readdirSync(GOOD).sort(), before);
});

test('CLI: nepostojeći folder pada sa jasnom porukom', () => {
  assert.throws(() => main([path.join(os.tmpdir(), 'at-nema-ovoga')]), /folder epizode ne postoji/);
});

// ---------------------------------------------------------------- Flow krediti

test('krediti: cena je zbir cena po dužini generisanja, ne broj klipova', () => {
  // Omni 1.2 Flash: 3 kr/s do 10s, 6 kr/s iznad. Isti broj klipova, različita cena.
  assert.equal(creditPlan([6, 6, 6]).total, 54);
  assert.equal(creditPlan([10, 10, 10]).total, 90);
  assert.equal(creditPlan([15, 15, 15]).total, 180);
  assert.equal(creditPlan([3, 8, 12]).total, 9 + 24 + 42);
  assert.equal(creditPlan([6, 6, 6]).seconds, 18);
});

test('krediti: klip od 15s košta koliko dva od 10s', () => {
  assert.equal(creditPlan([15]).total, creditPlan([10, 10]).total);
  assert.equal(genCost(15), 60);
});

test('krediti: klipovi preko 10s se broje odvojeno', () => {
  const r = creditPlan([8, 11, 15, 10]);
  assert.equal(r.longClips, 2);
  assert.equal(r.longTotal, 36 + 60);
  assert.equal(creditPlan([8, 10]).longClips, 0);
});

test('krediti: mesečni plafon je 30 dnevnih + 1.000 mesečnih (Google AI Pro)', () => {
  assert.equal(MONTHLY, 1000);
  assert.equal(CEILING, 30 * DAILY + 1000);
  assert.equal(creditPlan(new Array(40).fill(15)).overCeiling, 40 * 60 > CEILING);
  assert.equal(creditPlan([8, 8]).overCeiling, false);
});

test('krediti: dani se računaju samo od dnevnih kredita', () => {
  // 30 klipova od 6s = 540 kr; 540 / 50 = 10.8 -> jedanaest dana, zaokruženo naviše.
  assert.equal(creditPlan(new Array(30).fill(6)).total, 540);
  assert.equal(creditPlan(new Array(30).fill(6)).days, 11);
});

test('krediti: nula klipova ne košta ništa i ne probija plafon', () => {
  const r = creditPlan([]);
  assert.equal(r.total, 0);
  assert.equal(r.days, 0);
  assert.equal(r.overCeiling, false);
});

test('krediti: hiljade se pišu tačkom, kako se čitaju', () => {
  const out = creditLines(new Array(30).fill(15)).join('\n');
  assert.ok(out.includes('1.800 cr'), out);
  assert.ok(out.includes('1.000 cr/mesec'), out);
  assert.ok(!out.includes('1800'), 'neformatiran broj je procurio u izlaz');
});

test('krediti: preko plafona se kaže umesto broja dana', () => {
  const over = creditLines(new Array(50).fill(15)).find((l) => l.includes('Omni 1.2 Flash'));
  assert.ok(over.includes('preko mesečnog plafona'), over);
  assert.ok(!over.includes('dana po'), over);
});

test('krediti: zaglavlje nosi cenovnik i kaže da sekunda iznad 10s košta duplo', () => {
  const out = creditLines([6, 12]).join('\n');
  assert.ok(out.includes('Omni 1.2 Flash  18s generisanja = 60 cr'), out);
  assert.ok(out.includes('3 cr/s do 10s, 6 cr/s iznad'), out);
  assert.ok(out.includes('3s = 9 · 6s = 18 · 10s = 30 · 15s = 60'), out);
  assert.ok(out.includes('Preko 10s: 1 klip, 42 cr'), out);
  assert.ok(!out.includes('Veo'), 'Veo tierovi se ne koriste');
});

test('krediti: bez klipova preko 10s nema reda o dugim klipovima', () => {
  assert.ok(!creditLines([3, 6, 10]).join('\n').includes('Preko 10s'));
});

test('clipGenLen: gen_len iz shota, a bez njega najmanja dužina koja pokriva use_len', () => {
  assert.equal(clipGenLen({ gen_len: 7, use_len: 4.2 }), 7);
  assert.equal(clipGenLen({ gen_len: null, use_len: 4.62 }), 5);
  assert.equal(clipGenLen({ use_len: 12.3 }), 13);
  assert.equal(clipGenLen({ gen_len: null, use_len: 15.4 }), 16, 'preko 15s ostaje račun, T4 je taj koji pada');
});

test('shotlist: zaglavlje nosi budžet za onoliko klipova koliko ima shotova', () => {
  const out = renderShotlist(load(GOOD));
  assert.ok(out.includes('FLOW KREDITI — 3 klipa'), out.split('\n').slice(0, 8).join('\n'));
  // good-episode: gen_len 8 + 8 + 10 = 26s generisanja = 24 + 24 + 30
  assert.ok(out.includes('26s generisanja = 78 cr'), out.split('\n').slice(0, 8).join('\n'));
});

test('shotlist: --only spušta račun na regenerisane shotove', () => {
  const sb = load(GOOD);
  const one = only(sb, ['1']);
  assert.ok(one.includes('FLOW KREDITI — 1 klip;'), one.split('\n').slice(0, 8).join('\n'));
  assert.ok(one.includes('8s generisanja = 24 cr'), 'cena prvog klipa (8s) nije u izlazu');
});

test('shotlist: blok o kreditima stoji pre prvog shota, ne posle', () => {
  const lines = renderShotlist(load(GOOD)).split('\n');
  const credits = lines.findIndex((l) => l.startsWith('FLOW KREDITI'));
  const firstShot = lines.findIndex((l) => l.startsWith('shot '));
  assert.ok(credits !== -1 && firstShot !== -1);
  assert.ok(credits < firstShot, 'čeklista se čita odozgo — budžet mora da dođe pre posla');
});

// ---------------------------------------------------------------- still kadrovi (schemas.md §3.3.2)
//
// Ceo smisao still formata je da budžet epizode padne na nulu, pa je zaglavlje čekliste —
// jedini red koji čovek pred Flow-om zaista računa — mesto na kome se to mora videti.
// Slika u brojanju kredita ne sme da učestvuje ni kao nula: „45 klipova po 0" i „45 slika"
// nisu ista rečenica.

const STILL = path.join(FIX, 'still-episode');

test('krediti: slike stoje uz klipove u zaglavlju, ali ne ulaze u račun', () => {
  const out = creditLines([6], 5).join('\n');
  assert.ok(out.includes('1 klip + 5 slika'), out);
  assert.ok(out.includes('6s generisanja = 18 cr'), out);
  assert.ok(!out.includes('6 klipova'), out);
});

test('krediti: epizoda bez ijednog klipa dobija jedan red, ne račun', () => {
  const lines = creditLines([], 45);
  const out = lines.join('\n');
  assert.ok(out.includes('45 slika'), out);
  assert.ok(out.includes('0 kredita'), out);
  assert.ok(!out.includes('Omni'), 'nema klipa, nema modela koji se plaća');
});

test('shotlist: budžet broji samo klipove, i kad su shotovi mešani', () => {
  const out = renderShotlist(load(STILL));
  assert.ok(out.includes('FLOW KREDITI — 1 klip + 5 slika'), out.split('\n').slice(0, 8).join('\n'));
});

test('shotlist: still shot ima dva koraka i nijedan animation prompt', () => {
  const out = renderShotlist(load(STILL));
  const block = out.split(/^shot /m).find((b) => b.startsWith('01'));
  assert.ok(block.includes('IMAGE PROMPT'), block);
  assert.ok(!block.includes('ANIMATION PROMPT'), block);
  assert.ok(block.includes('[ ] 1.'), block);
  assert.ok(block.includes('[ ] 2. sačuvaj sliku kao shots/shot01.jpeg'), block);
  assert.ok(!block.includes('[ ] 3.'), block);
});

test('shotlist: zaglavlje still shota imenuje pokret — bez njega se slika ne razlikuje', () => {
  const out = renderShotlist(load(STILL));
  assert.match(out, /^shot 01 .*STILL \(push\)/m);
  assert.match(out, /^shot 05 .*STILL \(pan-right\)/m);
});

test('shotlist: clip shot u istoj epizodi zadržava sva tri koraka', () => {
  const out = renderShotlist(load(STILL));
  const block = out.split(/^shot /m).find((b) => b.startsWith('06'));
  assert.ok(block.includes('ANIMATION PROMPT'), block);
  assert.ok(block.includes('[ ] 3. sačuvaj klip kao shots/part06.mp4'), block);
  assert.ok(!block.includes('STILL ('), block);
});

test('imageFile: na still shotu je slika sam izvor, ne ulaz u nešto drugo', () => {
  const sb = load(STILL);
  const [s1] = sb.beats[0].shots;
  assert.equal(imageFile(s1), 'shots/shot01.jpeg');
  const clip = sb.beats[1].shots.at(-1);
  assert.equal(imageFile(clip), 'images/shot06.jpeg');
});

// ---------------------------------------------------------------- --board (Flow tabla)
//
// Tabla je isti radni papir, ali se čita u tabu Google Docs-a sa posla, ne u terminalu.
// Otud tri zahteva koje obična čeklista nema: markdown zaglavlja (Docs ih pri nalepljivanju
// pretvara u prava zaglavlja, pa tab od 46 shotova dobija outline), nijedan red koji počinje
// sa `=` ili `-` (u Sheets-u bi to bila formula, a tabla mora da preživi i taj lepak), i dva
// datuma jedan pored drugog — tab zalepljen pre QA prolaza gura u Flow stari prompt i to se
// vidi samo ako oba vremena stoje u zaglavlju.

const NOW = new Date('2026-09-20T10:00:00Z');
const board = (sb, opts = {}) => renderBoard(sb, { now: NOW, ...opts });
const boardOnly = (sb, list) => board(sb, { only: resolveOnly(ids(sb), list) });

test('board: zaglavlje drži slug, vreme storyboarda i datum štampe', () => {
  const out = board(load(GOOD));
  assert.ok(out.startsWith('# good-episode — Flow tabla\n'), out.split('\n')[0]);
  assert.ok(out.includes('storyboard od 2026-09-05T00:00:00Z'), out);
  assert.ok(out.includes('tabla štampana 2026-09-20'), out);
});

test('board: nijedan red ne počinje sa = ili -', () => {
  for (const dir of [GOOD, LINKED, STILL]) {
    for (const line of board(load(dir)).split('\n')) {
      assert.ok(!/^[=-]/.test(line), `red bi u Sheets-u bio formula: ${line}`);
    }
  }
});

test('board: promptovi izlaze doslovno, red po red', () => {
  for (const dir of [GOOD, STILL]) {
    const sb = load(dir);
    const lines = board(sb).split('\n');
    for (const b of sb.beats) {
      for (const s of b.shots) {
        for (const p of [s.image_prompt, s.animation_prompt]) {
          if (p === null) continue;
          assert.ok(blockAt(lines, p) >= 0,
            `prompt shota ${s.shot_id} (${dir}) nije izašao kao neprekinut blok redova`);
        }
      }
    }
  }
});

test('board: svaki shot ima svoje markdown zaglavlje, i nijedno više', () => {
  const heads = board(load(GOOD)).split('\n').filter((l) => l.startsWith('## '));
  assert.equal(heads.length, 3);
  assert.match(heads[0], /^## shot 01 · beat B01 · /);
  assert.ok(heads[0].endsWith('6.5s'), heads[0]);
});

test('board: still zaglavlje imenuje pokret, isto kao u čeklisti', () => {
  assert.match(board(load(STILL)), /^## shot 01 · beat B01 · .*· STILL \(push\)$/m);
});

test('board: telo shota je isto kao u čeklisti — koraci se ne razilaze', () => {
  const out = board(load(STILL));
  assert.ok(out.includes('  [ ] 2. sačuvaj sliku kao shots/shot01.jpeg'), out);
  assert.ok(out.includes('  [ ] 3. sačuvaj klip kao shots/part06.mp4'), out);
  assert.ok(out.includes('POKRET: push — daje ga montaža, ne Flow.'), out);
});

test('board: kaže da se na poslu ne čuva ništa i gde se stalo', () => {
  const out = board(load(GOOD));
  assert.ok(out.includes('ostaje u Flow biblioteci'), out);
  assert.match(out, /^LAST DONE: /m);
});

test('board: lanac zadržava naznaku, bez linija koje Sheets čita kao formulu', () => {
  const out = board(load(LINKED));
  assert.ok(out.includes('LANAC B01 — 3 shota (01, 02, 03), spajaju se dissolve-om.'), out);
  assert.ok(out.includes('istom lokacijom i istim svetlom'), out);
});

test('board: --only komponuje i broji zaglavlje po prikazanim shotovima', () => {
  const out = boardOnly(load(LINKED), ['2']);
  assert.equal(out.split('\n').filter((l) => l.startsWith('## shot ')).length, 1);
  assert.ok(out.includes('1 shot od 3 (--only)'), out);
  assert.ok(out.includes('(--only prikazuje 02)'), out);
});

test('board: smena se meri dnevnim kreditima, ne satima', () => {
  const line = `Jedna smena = dnevnih ${DAILY} cr: 5 × 3s · 2 × 6s · 1 × 10s · 0 × 15s`;
  assert.ok(board(load(GOOD)).includes(line), shiftLine(3));
  assert.ok(board(load(STILL)).includes(line));
});

test('board: epizoda bez ijednog klipa ne meri smenu kreditima', () => {
  const sb = load(STILL);
  for (const b of sb.beats) b.shots = b.shots.filter((s) => s.render_mode === 'still');
  const out = board(sb);
  assert.ok(out.includes('nema dnevnog plafona koji bi je prekinuo'), out);
  assert.ok(!out.includes('Jedna smena = dnevnih'), out);
});

test('board: izlaz je deterministički', () => {
  assert.equal(board(load(GOOD)), board(load(GOOD)));
});

test('board: čeklista ostaje netaknuta — nijedno markdown zaglavlje ne curi u nju', () => {
  const out = renderShotlist(load(GOOD));
  assert.ok(out.startsWith('shotlist — good-episode ·'), out.split('\n')[0]);
  assert.ok(!out.includes('## shot '), 'markdown zaglavlje je procurilo u čeklistu');
  assert.ok(!out.includes('LAST DONE'), 'tabla je procurila u čeklistu');
});

test('parseArgs: --board je zastava, podrazumevano ugašena', () => {
  assert.equal(parseArgs(['x']).board, false);
  assert.equal(parseArgs(['x', '--board']).board, true);
  assert.equal(parseArgs(['x', '--board', '--only', '1']).board, true);
});

test('CLI: --board piše tablu na stdout', () => {
  const write = process.stdout.write;
  let out = '';
  process.stdout.write = (chunk) => { out += chunk; return true; };
  try {
    assert.equal(main([GOOD, '--board']), 0);
  } finally {
    process.stdout.write = write;
  }
  assert.ok(out.startsWith('# good-episode — Flow tabla\n'), out.split('\n')[0]);
});

// ---------------------------------------------------------------- scena (schemas.md §3.3.3)

const SCENE = path.join(FIX, 'scene-episode');

test('shotlist: scena se ne generiše u Flow-u i to piše u zaglavlju', () => {
  const out = renderShotlist(loadStoryboard(SCENE).storyboard);
  assert.doesNotMatch(out, /shot 03/);
  assert.match(out, /^scene se ne generišu u Flow-u \(1\): 03 proba — pravi ih tools\/scene\.mjs$/m);
});

test('Flow tabla: ni tabla ne nosi scenu, a red sa razlogom stoji i tu', () => {
  const out = renderBoard(loadStoryboard(SCENE).storyboard, { now: NOW });
  assert.doesNotMatch(out, /## shot 03/);
  assert.match(out, /^scene se ne generišu u Flow-u \(1\): 03 proba — pravi ih tools\/scene\.mjs$/m);
});
