// tests/fx.test.mjs — efekti preko still kadra: vreme iz naracije, slojevi, greške, putanje.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  FX_KINDS, MAX_UNDERLINES, assTime, attachFx, cueTime, cutLine, easeDrop, filterPath, fxHash, loadFont, loadFx,
  polyLength, renderShotFx, textWidth, tokenTimes, writeFx,
} from '../tools/fx.mjs';

const SHOT = { shot_id: '01', t_in: 10, t_out: 15 };
const WORDS = [
  { word: 'before', start: 9.2 }, { word: 'On', start: 9.99 }, { word: 'November', start: 10.9 },
  { word: '9,', start: 11.2 }, { word: '1989,', start: 12 }, { word: 'Jäger', start: 13 }, { word: 'after', start: 15 },
];
const OPT = { words: WORDS, fps: 24, frames: 120 };
const dialogues = (ass) => ass.split('\n').filter((l) => l.startsWith('Dialogue:'));
const startOf = (line) => line.split(',')[1];

test('cueTime: vreme je od početka shota, interpunkcija i veličina slova ne smetaju', () => {
  assert.equal(Number(cueTime(SHOT, WORDS, 'november 9').toFixed(3)), 0.9);
  assert.equal(cueTime(SHOT, WORDS, '1989'), 2);
  assert.equal(cueTime(SHOT, WORDS, 'JÄGER'), 3);
});

test('cueTime: reč na samom početku shota ne daje negativno vreme', () => {
  assert.equal(cueTime(SHOT, WORDS, 'On'), 0);
});

test('cueTime: reč van shota i pogrešna reč su greška koja citira naraciju', () => {
  assert.throws(() => cueTime(SHOT, WORDS, 'before'), /shot 01.*"before".*On November/);
  assert.throws(() => cueTime(SHOT, WORDS, 'after'), /nije u naraciji/);
  assert.throws(() => cueTime(SHOT, WORDS, 'November 1989'), /nije u naraciji/);
});

test('cueTime: cue koji se u shotu javlja dvaput je greška, duži cue prolazi', () => {
  const words = [{ word: 'the', start: 10.1 }, { word: 'date', start: 10.4 }, { word: 'the', start: 11 }, { word: 'date,', start: 11.3 }];
  assert.throws(() => cueTime(SHOT, words, 'the date'), /shot 01: cue "the date" se javlja 2 puta/);
  assert.equal(Number(cueTime(SHOT, words, 'date the').toFixed(3)), 0.4);
});

test('assTime: pola frejma ranije, nikad ispod nule', () => {
  assert.equal(assTime(0, 24), '0:00:00.00');
  assert.equal(assTime(24, 24), '0:00:00.98');
  assert.equal(assTime(24 * 61, 24), '0:01:00.98');
});

test('easeDrop: kreće od nule, pređe cilj i vrati se tačno na njega', () => {
  assert.equal(easeDrop(0), 0);
  assert.ok(Math.max(...[0.7, 0.8, 0.9].map(easeDrop)) > 1);
  assert.ok(Math.abs(easeDrop(1) - 1) < 1e-9);
});

test('fontovi: tri fonta se čitaju, a imena likova imaju sva slova', () => {
  for (const k of ['bold', 'text', 'type']) {
    const f = loadFont(k);
    for (const ch of 'ÄäÖöÜüßÉ0123456789') assert.ok(f.has(ch), `${k}: nema ${ch}`);
    assert.ok(f.ascent > 0.5 && f.descent > 0.1);
  }
  // Courier je jednake širine: na tome stoji podvlačenje kucanog teksta.
  const t = loadFont('type');
  assert.equal(textWidth(t, 'iii', 50), textWidth(t, 'WWW', 50));
});

test('cutLine: početni deo ima traženu dužinu', () => {
  const pts = [[0, 0], [100, 0], [100, 100]];
  assert.equal(polyLength(pts), 200);
  assert.equal(polyLength(cutLine(pts, 150)), 150);
  assert.deepEqual(cutLine(pts, 150).at(-1), [100, 50]);
});

test('renderShotFx: oznake na slici idu u image, natpisi u screen', () => {
  const line = renderShotFx([{ kind: 'line', points: [[0, 0.5], [1, 0.5]], start: 0 }], SHOT, OPT);
  assert.ok(line.image && line.screen === null);
  const date = renderShotFx([{ kind: 'date', year: '1989', cue: '1989' }], SHOT, OPT);
  assert.ok(date.screen && date.image === null);
  assert.ok(Object.values(FX_KINDS).every((v) => v === 'image' || v === 'screen'));
});

test('renderShotFx: prvi red efekta počinje na izgovorenoj reči', () => {
  const { image } = renderShotFx([{ kind: 'line', points: [[0, 0.5], [1, 0.5]], cue: '1989' }], SHOT, OPT);
  assert.equal(startOf(dialogues(image)[0]), assTime(48, 24));
});

test('renderShotFx: isti ulaz daje isti tekst', () => {
  const list = [{ kind: 'circle', at: [0.5, 0.5], rx: 0.05, ry: 0.05, start: 0 }, { kind: 'name', text: 'HARALD JÄGER', sub: 'officer', cue: 'Jäger' }];
  assert.deepEqual(renderShotFx(list, SHOT, OPT), renderShotFx(list, SHOT, OPT));
});

test('renderShotFx: brojač stane na cilju, a hiljade imaju zarez', () => {
  const { screen } = renderShotFx([{ kind: 'count', from: 0, to: 2700, start: 0, dur: 0.5 }], SHOT, OPT);
  assert.match(dialogues(screen).at(-1), /2,700$/);
});

test('renderShotFx: greške imenuju shot i efekat', () => {
  const bad = (fx) => () => renderShotFx([fx], SHOT, OPT);
  assert.throws(bad({ kind: 'zoom', start: 0 }), /shot 01, efekat 1: nepoznata vrsta "zoom"/);
  assert.throws(bad({ kind: 'line', points: [[0, 0], [1, 1]] }), /tačno jedno od "cue".*i "start"/);
  assert.throws(bad({ kind: 'line', points: [[0, 0], [1, 1]], cue: 'On', start: 0 }), /tačno jedno/);
  assert.throws(bad({ kind: 'name', start: 0 }), /nedostaje text/);
  assert.throws(bad({ kind: 'name', text: 'X', start: 4.95 }), /na samom kraju shota/);
  assert.throws(bad({ kind: 'name', text: 'X', start: 0, pos: 'center' }), /nepoznat pos "center"/);
});

test('geo: ime oblasti se čita iz mape; nepoznato ime i mapa su greška', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at-fx-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'map'));
  fs.writeFileSync(path.join(dir, 'map', '15.geo.json'), JSON.stringify({
    areas: { Mitte: { center: [0.4, 0.5], rings: [[[0.3, 0.4], [0.5, 0.4], [0.5, 0.6]]] } },
    lines: { border: [[[0, 0], [1, 1]]] }, points: {},
  }));
  const go = (fx) => renderShotFx([{ start: 0, ...fx }], SHOT, { ...OPT, dir });
  assert.ok(go({ kind: 'area', geo: '15#Mitte' }).image);
  assert.ok(go({ kind: 'label', geo: '15#Mitte', text: 'MITTE' }).image);
  assert.ok(go({ kind: 'line', geo: '15#border' }).image);
  assert.throws(() => go({ kind: 'area', geo: '15#Pankow' }), /nema "Pankow" u mapi 15/);
  assert.throws(() => go({ kind: 'area', geo: '99#Mitte' }), /nema 99\.geo\.json/);
});

test('attachFx: skuplja sve greške, a kasniji shot van uzorka preskače', () => {
  const units = [{ id: '01', mode: 'still', frames: 120 }, { id: '02', mode: 'clip', frames: 120 }];
  const shots = [SHOT, { shot_id: '02', t_in: 15, t_out: 20 }];
  const name = { kind: 'name', text: 'X', start: 0 };
  const doc = { shots: { '01': [name], '02': [name], '40': [name], '99': [name] } };
  const r = attachFx(units, doc, { dir: '.', shots, allIds: ['01', '02', '40'], fps: 24, words: WORDS });
  assert.equal(r.count, 1);
  assert.ok(units[0].fx.screen);
  assert.equal(r.problems.length, 2);
  assert.match(r.problems.join('\n'), /shot 02 nije still kadar/);
  assert.match(r.problems.join('\n'), /shot 99 ne postoji/);
});

test('loadFx: bez fajla null, pogrešan oblik pada', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at-fx-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(loadFx(dir), null);
  fs.writeFileSync(path.join(dir, 'fx.json'), '{"shots":{}}');
  assert.throws(() => loadFx(dir), /schema_version/);
});

test('writeFx i fxHash: samo sloj koji postoji ide na disk, izmena menja otisak', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at-fx-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const files = writeFx({ image: 'a', screen: null }, dir, '01');
  assert.equal(files.screen, null);
  assert.equal(fs.readFileSync(files.image, 'utf8'), 'a');
  assert.notEqual(fxHash({ image: 'a', screen: null }), fxHash({ image: null, screen: 'a' }));
});

test('filterPath: dvotačka diska i razmak prežive parser filtera', () => {
  assert.equal(filterPath('F:\\AI\\Animated Tales\\a.ass'), "'F\\:/AI/Animated Tales/a.ass'");
});

// ---------------------------------------------------------------- prava linija i podvlačenje (13. dec 2026)

/** Sve tačke crteža iz reda, u pikselima 1920×1080 (`\\p4` = osmine piksela). */
const vertices = (line) => {
  const n = line.split('\\p4}')[1].match(/-?\d+/g).map((v) => Number(v) / 8);
  return Array.from({ length: n.length / 2 }, (_, i) => [n[i * 2], n[i * 2 + 1]]);
};
const RED = /\\c&H1F29C8&/;
const shapes = (ass) => dialogues(ass).filter((l) => l.includes('\\p4}') && RED.test(l));
const spanY = (v) => [Math.min(...v.map((p) => p[1])), Math.max(...v.map((p) => p[1]))];

test('line: dve tačke daju savršeno pravu liniju stalne debljine, bez podrhtavanja', () => {
  const { image } = renderShotFx([{ kind: 'line', points: [[0.1, 0.5], [0.9, 0.5]], width: 10, start: 0 }], SHOT, OPT);
  const v = vertices(dialogues(image).at(-1));
  // Ivica po odsečcima od 100 px: kod krzave linije gornja ivica šeta, kod prave je svuda 535.
  for (let x = 200; x < 1700; x += 100) {
    assert.deepEqual(spanY(v.filter((p) => p[0] >= x && p[0] < x + 100)), [535, 545], `x=${x}`);
  }
});

test('line: kosa linija u perspektivi se samo ravnomerno širi', () => {
  const { image } = renderShotFx([{ kind: 'line', points: [[0.5, 0.1], [0.5, 0.9]], width: [4, 16], start: 0 }], SHOT, OPT);
  const v = vertices(dialogues(image).at(-1));
  for (const [x, y] of v) {
    const half = 2 + 6 * ((y - 108) / 864);
    assert.ok(Math.abs(x - 960) <= half + 0.2, `(${x}, ${y}) izlazi iz klina`);
  }
});

test('underline: datum, ime i mesto dobijaju deblju vodoravnu crtu posle natpisa', () => {
  const plain = vertices(dialogues(renderShotFx([{ kind: 'line', points: [[0.1, 0.5], [0.9, 0.5]], start: 0 }], SHOT, OPT).image).at(-1));
  const usual = spanY(plain)[1] - spanY(plain)[0];
  for (const fx of [{ kind: 'date', top: 'NOVEMBER 9', year: '1989' }, { kind: 'name', text: 'JÄGER', sub: 'officer' }, { kind: 'place', text: 'BERLIN' }]) {
    const go = (o) => renderShotFx([{ ...fx, cue: 'On', ...o }], SHOT, OPT);
    const extra = shapes(go({ underline: true }).screen).filter((l) => !shapes(go({}).screen).includes(l));
    assert.ok(extra.length > 5, `${fx.kind}: crta se iscrtava kroz više frejmova`);
    const [y0, y1] = spanY(vertices(extra.at(-1)));
    assert.ok(y1 - y0 > usual * 1.5, `${fx.kind}: ${y1 - y0}px nije deblje od ${usual}px`);
    assert.ok(startOf(extra[0]) > assTime(8, 24), `${fx.kind}: crta kreće tek kad natpis stigne`);
  }
});

test('underline: `line_cue` pomera crtu na izgovorenu reč, a crta koja ne staje u shot je greška', () => {
  const go = (cue) => renderShotFx([{ kind: 'date', year: '1989', cue: 'On', underline: true, line_cue: cue }], SHOT, OPT);
  assert.equal(startOf(shapes(go('1989').screen)[0]), assTime(48, 24));
  assert.throws(() => renderShotFx([{ kind: 'date', year: '1989', start: 4.4, underline: true }], SHOT, OPT), /shot 01, efekat 1: podvlačenje/);
});

test('underline: vrsta koja ga ne ume je greška, a ne tiho preskočen zahtev', () => {
  assert.throws(() => renderShotFx([{ kind: 'count', from: 0, to: 5, start: 0, underline: true }], SHOT, OPT), /efekat 1 \(count\): "underline" umeju samo/);
});

test('attachFx: više od pet podvlačenja u epizodi zaustavlja montažu, i kad su van uzorka', () => {
  const name = { kind: 'name', text: 'X', start: 0, underline: true };
  const go = (n) => attachFx([{ id: '01', mode: 'still', frames: 120 }], { shots: { '01': [name], 40: Array(n - 1).fill(name) } },
    { dir: '.', shots: [SHOT], allIds: ['01', '40'], fps: 24, words: WORDS });
  assert.equal(MAX_UNDERLINES, 5);
  assert.deepEqual(go(5).problems, []);
  assert.match(go(6).problems.join('\n'), /6 podvlačenja.*najviše 5/);
});

// ---------------------------------------------------------------- citat, svetla i brojač u dva koraka (13. dec 2026)

test('quote: svaka reč se pojavi kad je izgovorena, a tekst nosi navodnike', () => {
  const { screen, image } = renderShotFx([{ kind: 'quote', text: 'On November 9, 1989' }], SHOT, OPT);
  assert.equal(image, null);
  const first = (w) => startOf(dialogues(screen).find((l) => l.endsWith(`}${w}`)));
  assert.equal(first('“On'), assTime(0, 24));
  assert.equal(first('November'), assTime(22, 24));
  assert.equal(first('9,'), assTime(29, 24));
  assert.equal(first('1989”'), assTime(48, 24));
});

test('tokenTimes: znak bez slova ide sa prethodnom rečju (prvi sa sledećom), poslednja reč nosi svoje vreme', () => {
  // Review faze 1, 22. dec 2026: crtica je bila „reč" bez vremena, pa je odnela vreme poslednje reči.
  assert.deepEqual(tokenTimes(SHOT, WORDS, 'November 9 — 1989').map((t) => Number(t.toFixed(3))), [0.9, 1.2, 1.2, 2]);
  assert.deepEqual(tokenTimes(SHOT, WORDS, '— November').map((t) => Number(t.toFixed(3))), [0.9, 0.9]);
});

test('quote: crtica u citatu ulazi sa prethodnom rečju, a poslednja reč se pojavi na svoju reč', () => {
  const { screen } = renderShotFx([{ kind: 'quote', text: 'November 9 — 1989' }], SHOT, OPT);
  const first = (w) => startOf(dialogues(screen).find((l) => l.endsWith(`}${w}`)));
  assert.equal(first('—'), assTime(29, 24));
  assert.equal(first('1989”'), assTime(48, 24));
});

test('quote: `marks: false` je bez navodnika, a `\\n` prelama red', () => {
  const { screen } = renderShotFx([{ kind: 'quote', text: 'NOVEMBER\n9', marks: false }], SHOT, OPT);
  assert.ok(!/[“”]/.test(screen));
  const y = (w) => Number(/\\pos\([\d.]+,([\d.]+)\)/.exec(dialogues(screen).filter((l) => l.endsWith(`}${w}`)).at(-1))[1]);
  assert.ok(y('9') > y('NOVEMBER') + 40);
});

test('quote: reči koje nisu izgovorene tim redom su greška, kao i `cue` uz citat', () => {
  assert.throws(() => renderShotFx([{ kind: 'quote', text: 'November 1989' }], SHOT, OPT), /shot 01, efekat 1.*"November 1989" nije u naraciji/);
  assert.throws(() => renderShotFx([{ kind: 'quote', text: 'November', cue: 'November' }], SHOT, OPT), /citat nema "cue" ni "start"/);
});

test('lights: `n` svetla ravnomerno po liniji sa mape; `only` i `except` zajedno daju sva', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at-fx-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'map'));
  fs.writeFileSync(path.join(dir, 'map', '43.geo.json'), JSON.stringify({ areas: {}, lines: { border: [[[0, 0.5], [1, 0.5]]] }, points: {} }));
  const base = { kind: 'lights', geo: '43#border', n: 5, start: 0 };
  const xs = (fx) => {
    const last = dialogues(renderShotFx([{ ...base, ...fx }], SHOT, { ...OPT, dir }).image);
    return [...new Set(last.map((l) => Math.round(vertices(l).reduce((s, p) => s + p[0], 0) / vertices(l).length)))].sort((a, b) => a - b);
  };
  assert.deepEqual(xs({}), [0, 480, 960, 1440, 1920]);
  assert.deepEqual(xs({ only: [1, 3] }), [480, 1440]);
  assert.deepEqual(xs({ except: [1, 3] }), [0, 960, 1920]);
  assert.throws(() => xs({ only: [5] }), /svetlo 5 ne postoji \(0–4\)/);
  assert.throws(() => xs({ only: [1], except: [2] }), /"only" i "except" ne idu zajedno/);
});

test('lights: `off_cue` gasi svetla jedno po jedno, a bez njega gore do kraja', () => {
  const at = [[0.1, 0.5], [0.5, 0.5], [0.9, 0.5]];
  const ends = (fx) => [...new Set(dialogues(renderShotFx([{ kind: 'lights', at, start: 0, ...fx }], SHOT, OPT).image).map((l) => l.split(',')[2]))].sort();
  const end = assTime(122, 24);
  assert.ok(ends({}).includes(end));
  const off = ends({ off_cue: '1989', off_dur: 0.5 });
  assert.ok(!off.includes(end), 'nijedno ne gori do kraja');
  assert.ok(off.at(-1) > assTime(60, 24) && off.at(-1) < assTime(75, 24), off.at(-1));
});

test('count: `to_cue` drži početni broj dok se druga reč ne izgovori', () => {
  const { screen } = renderShotFx([{ kind: 'count', from: 81, to: 12, cue: 'On', to_cue: '1989', dur: 0.5 }], SHOT, OPT);
  const value = (f) => dialogues(screen).filter((l) => startOf(l) <= assTime(f, 24) && l.split(',')[2] > assTime(f, 24)).map((l) => l.split('}').at(-1)).at(-1);
  assert.equal(value(40), '81');
  assert.equal(value(100), '12');
});
