// tests/scene.test.mjs
//
//   node --test "tests/*.test.mjs"
//
// Čist deo `tools/scene.mjs` (spec `docs/superpowers/specs/2026-12-20-scene-i-naracija.md` §3, §5):
// traženje reči, ponovljen i nepostojeći `cue`, kraj pokreta pre reza, `start` naspram `cue`,
// rečnik vrsta, mediji i licence, crteži epizode i slova ugljem. Bez Chrome-a: crtač je u
// `scene-render.test.mjs`.
//
// Folder epizode u testovima ima razmak u imenu (`at scene …`), kao pravi repo (`F:\AI\Animated Tales`):
// putanja koja se ne kodira pukne tek u Chrome-u, pa se hvata ovde.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkScenes, loadStrokes, main, resolveScene, scenePayload } from '../tools/scene.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** Reči od teksta, jedna na svakih 0,4 s od `start`. */
const W = (text, start) => text.split(/\s+/).map((word, i) => ({ word, start: Math.round((start + 0.4 * i) * 1000) / 1000 }));
const SHOT = { shot_id: '07', t_in: 100, t_out: 108, use_in: 0, use_len: 8, use_out: 8, render_mode: 'scene', scene: 's1' };

function tmpEpisode(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at scene '));
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return dir;
}

const words = W('the writing on the wall says the sixteenth day before the first of november', 100.2);
const board = (over) => ({ schema_version: 1, media: {}, scenes: { s1: { kind: 'board', ...over } } });
const res = (doc, opts = {}) => resolveScene(doc, 's1', SHOT, { words, fps: 24, dir: '.', strokes: loadStrokes(), ...opts });

test('resolveScene: cue, start, pod-radnje, to_cue i kamera 0.3 s pre reči', () => {
  const { scene, problems } = res(board({
    items: [{ id: 'wall', type: 'card', at: [0.5, 0.3], cue: 'The writing', write: 'XVI K NOV', write_cue: 'sixteenth day' },
      { id: 'st', type: 'stamp', at: [0.5, 0.6], text: '17', start: 0 }],
    camera: [{ cue: 'The writing', to: 'wall' }],
  }));
  assert.deepEqual(problems, []);
  const w = scene.items[0];
  assert.equal(w.t, 0.2); assert.equal(w.dur, 0.45);
  assert.equal(Number(w.write_t.toFixed(2)), 3.0); assert.equal(w.write_dur, 1.1);
  assert.equal(w.write_glyphs.length, 7);
  assert.deepEqual([scene.items[1].t, scene.items[1].dur], [0, 0]);
  assert.equal(scene.camera[0].t, 0); // 0.2 − 0.3 se seče na 0
  assert.equal(scene.frames, 192);
});

test('resolveScene: cue koji fali, koji se ponavlja, i zapis bez ili sa oba cue/start', () => {
  const { problems } = res(board({ items: [
    { id: 'a', type: 'stamp', at: [0, 0], text: 'x', cue: 'october' },
    { id: 'b', type: 'stamp', at: [0, 0], text: 'x', cue: 'the' },
    { id: 'c', type: 'stamp', at: [0, 0], text: 'x' },
    { id: 'd', type: 'stamp', at: [0, 0], text: 'x', cue: 'wall', start: 0 },
  ] }));
  assert.match(problems[0], /^scena s1, items\[0\]: .*"october".*nije u naraciji/);
  assert.match(problems[1], /^scena s1, items\[1\]: .*"the" se javlja 4 puta/);
  assert.match(problems[2], /^scena s1, items\[2\]: treba tačno jedno od cue i start/);
  assert.match(problems[3], /^scena s1, items\[3\]: treba tačno jedno od cue i start/);
});

test('resolveScene: poslednja reč kao cue pređe granicu od 0.25 s i poruka nosi obe brojke', () => {
  const ws = [...W('a b c d e f g h', 100.0), { word: 'end', start: 107.6 }]; // 7.6 + 0.45 = 8.05 > 8 − 0.25
  const { problems } = resolveScene(board({ items: [{ id: 'a', type: 'stamp', at: [0, 0], text: 'x', cue: 'end' }] }),
    's1', SHOT, { words: ws, fps: 24, dir: '.', strokes: loadStrokes() });
  assert.match(problems[0], /pokret se završava na 8\.05s, a rez je na 8s — treba bar 0\.25s ranije/);
});

test('resolveScene: nepoznata vrsta, kolekcija, tip i referenca; slovo bez poteza; dužina izvan 3–30 s', () => {
  const p = (over, shot = SHOT) => resolveScene(board(over), 's1', shot, { words, fps: 24, dir: '.', strokes: loadStrokes() }).problems.join('\n');
  assert.match(resolveScene({ schema_version: 1, media: {}, scenes: { s1: { kind: 'slide' } } }, 's1', SHOT, { words, fps: 24, dir: '.', strokes: loadStrokes() }).problems[0], /vrsta "slide"/);
  assert.match(p({ figures: [] }), /kolekcija "figures" ne postoji u vrsti board/);
  assert.match(p({ items: [{ id: 'a', type: 'photo', at: [0, 0], start: 0 }] }), /type "photo"/);
  assert.match(p({ items: [{ id: 'a', type: 'stamp', at: [0, 0], text: 'x', start: 0 }], strings: [{ from: 'a', to: 'zz', start: 0 }] }), /"zz"/);
  assert.match(p({ items: [{ id: 'a', type: 'card', at: [0, 0], text: 'x', start: 0 }], marks: [{ type: 'strike', on: 'a.date', start: 0 }] }), /"a\.date"/);
  assert.match(p({ items: [{ id: 'a', type: 'card', at: [0, 0], write: 'XQ', write_cue: 'wall', start: 0 }] }), /slovo "Q"/);
  assert.match(p({ items: [] }, { ...SHOT, use_len: 31, use_out: 31, t_out: 131 }), /traje 31s, a scena mora 3–30s/);
});

test('resolveScene: raspon {ime|tekst} je meta oznake, a nepoznat ključ je greška', () => {
  const ok = res(board({ items: [{ id: 'l', type: 'card', at: [0, 0], start: 0, text: 'On the {date|24th of August}' }],
    marks: [{ type: 'strike', on: 'l.date', cue: 'wall' }] }));
  assert.deepEqual(ok.problems, []);
  assert.equal(ok.scene.items[0].text_plain, 'On the 24th of August');
  assert.match(res(board({ items: [{ id: 'l', type: 'card', at: [0, 0], start: 0, colour: 'red' }] })).problems[0],
    /^scena s1, items\[0\]: nepoznat ključ "colour"/);
});

test('resolveScene: citat dobija vreme svake reči, a citat sa cue je greška', () => {
  const doc = { schema_version: 1, media: {}, scenes: { s1: { kind: 'map', quotes: [{ text: 'the sixteenth day', at: [0.1, 0.2] }] } } };
  const { scene } = resolveScene(doc, 's1', SHOT, { words, fps: 24, dir: '.', strokes: loadStrokes() });
  assert.equal(scene.quotes[0].word_t.length, 3);
  doc.scenes.s1.quotes[0].cue = 'wall';
  assert.match(resolveScene(doc, 's1', SHOT, { words, fps: 24, dir: '.', strokes: loadStrokes() }).problems[0], /citat nema cue ni start/);
});

test('resolveScene: crtica u citatu ima vreme prethodne reči, a poslednja reč svoje', () => {
  // Review faze 1, 22. dec 2026: `word_t` je bio kraći od reči na ekranu, pa poslednja reč nije izašla.
  const doc = { schema_version: 1, media: {}, scenes: { s1: { kind: 'map', quotes: [{ text: 'the sixteenth — day', at: [0.1, 0.2] }] } } };
  const { scene, problems } = resolveScene(doc, 's1', SHOT, { words, fps: 24, dir: '.', strokes: loadStrokes() });
  assert.deepEqual(problems, []);
  assert.deepEqual(scene.quotes[0].word_t, [2.6, 3, 3, 3.4]);
  assert.equal(scene.quotes[0].dur, 1.15);
});

test('resolveScene: kamera table ide na id, all ili tačku [x, y] sa udelima 0–1', () => {
  // pompeii date-1, 23. dec 2026: grupa kartica na levoj polovini, kadar na tačku umesto na celu tablu.
  const cam = (to) => res(board({ items: [{ id: 'a', type: 'stamp', at: [0.3, 0.5], text: 'x', start: 0 }],
    camera: [{ start: 0, to, zoom: 1.25 }] })).problems.join('\n');
  assert.equal(cam('a'), '');
  assert.equal(cam('all'), '');
  assert.equal(cam([0.33, 0.52]), '');
  assert.match(cam([0.3, 1.4]), /camera\[0\]: to \[0\.3,1\.4\] nije tačka table/);
  assert.match(cam([0.3]), /nije tačka table/);
  assert.match(cam('nema'), /to "nema" nije id stavke, all ni tačka/);
});

test('resolveScene: oznaka na pečatu ide na ceo pečat, njegov tekst ili raspon, ne na naslov ni ugalj', () => {
  const stamp = (on, extra = {}) => res(board({ items: [{ id: 's', type: 'stamp', at: [0.5, 0.5], start: 0, text: '= {day|17} OCTOBER', ...extra }],
    marks: [{ type: 'circle', on, cue: 'wall' }] })).problems;
  assert.deepEqual(stamp('s'), []);
  assert.deepEqual(stamp('s.text'), []);
  assert.deepEqual(stamp('s.day'), []);
  assert.match(stamp('s.title', { title: 'X' }).join('\n'), /pečat s nema title/);
  assert.match(stamp('s.write', { write: 'XVI' }).join('\n'), /pečat s nema write/);
});

test('checkScenes: nema scenes.json, scena koje nema, ista scena u dva shota, nekorišćena scena', () => {
  const sb = (shots) => ({ fps: 24, beats: [{ beat_id: 'B01', shots }] });
  const dir = tmpEpisode({});
  assert.match(checkScenes(dir, { storyboard: sb([SHOT]), words, doc: null, strokes: loadStrokes() }).problems[0],
    /nema scenes\.json, a shot 07 traži scenu s1/);
  const doc = board({ items: [] }); doc.scenes.extra = { kind: 'board', items: [] };
  const two = checkScenes(dir, { storyboard: sb([SHOT, { ...SHOT, shot_id: '09' }]), words, doc, strokes: loadStrokes() });
  assert.match(two.problems.join('\n'), /scena s1 je u dva shota \(07, 09\)/);
  assert.match(two.notes.join('\n'), /scena extra nije ni u jednom shotu/);
  assert.match(checkScenes(dir, { storyboard: sb([{ ...SHOT, scene: 'nema' }]), words, doc, strokes: loadStrokes() }).problems.join('\n'),
    /shot 07 traži scenu nema, a nje nema u scenes\.json/);
});

test('checkScenes: mediji i crteži', () => {
  const dir = tmpEpisode({ 'scenes/media/a.png': 'x', 'scenes/media/b.jpg': 'x' });
  const doc = { schema_version: 1, scenes: { s1: { kind: 'vox', figures: [], drawings: [{ name: 'pumice', start: 0 }] } }, media: {
    a: { file: 'scenes/media/a.png', origin: 'flow', key: 'green' },
    b: { file: 'scenes/media/b.jpg', url: 'http://x', license: 'CC BY 4.0', credit: 'EOX' },
    c: { file: 'scenes/media/c.jpg', origin: 'flow' },
    d: { file: 'scenes/media/a.png', origin: 'flow', key: 'blue' },
  } };
  const p = checkScenes(dir, { storyboard: { fps: 24, beats: [{ shots: [SHOT] }] }, words, doc, strokes: loadStrokes() }).problems.join('\n');
  assert.doesNotMatch(p, /medij a/);
  assert.match(p, /medij b: url mora da počne sa https:\/\//);
  assert.match(p, /medij c: nema fajla scenes\/media\/c\.jpg/);
  assert.match(p, /medij d: key "blue"/);
  assert.match(p, /crtež pumice: nema fajla scenes\/pumice\.js/);
});

test('scenePayload: URL-ovi su file:// i kodiraju razmak', () => {
  const dir = tmpEpisode({ 'scenes/media/a.png': 'x', 'scenes/pumice.js': '' });
  const doc = { schema_version: 1, media: { a: { file: 'scenes/media/a.png', origin: 'flow' } },
    scenes: { s1: { kind: 'vox', figures: [{ id: 'f', src: 'a', at: [0.7, 0.5], h: 0.6, start: 0 }], drawings: [{ name: 'pumice', start: 0 }] } } };
  const { scene } = resolveScene(doc, 's1', SHOT, { words, fps: 24, dir, strokes: loadStrokes() });
  const pl = scenePayload({ shot: SHOT, scene, doc }, { dir, fps: 24 });
  assert.match(pl.media.a.url, /^file:\/\/.*at%20scene%20.*\/scenes\/media\/a\.png$/);
  assert.match(pl.drawings.pumice, /^file:\/\/.*\/scenes\/pumice\.js$/);
  assert.equal(pl.frames, 192);
});

test('main --check: 0 kad je čisto, 1 sa problemima', async () => {
  const fixture = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', 'scene-episode', 'storyboard.json'), 'utf8'));
  const shot = { ...fixture.beats[1].shots[0], shot_id: '01', beat_id: 'B01', t_in: 100, t_out: 108, use_len: 8, use_out: 8, scene: 's1',
    source_file: 'shots/scene-s1.mp4' };
  const sb = { ...fixture, narration_duration: 8, beats: [{ ...fixture.beats[1], beat_id: 'B01', start: 100, end: 108, dur: 8, shots: [shot] }] };
  const scenes = (cue) => JSON.stringify(board({ items: [{ id: 'st', type: 'stamp', at: [0.5, 0.5], text: '17', cue }] }));
  const dir = tmpEpisode({ 'storyboard.json': JSON.stringify(sb), 'timing.json': JSON.stringify({ words }), 'scenes.json': scenes('wall') });
  const quiet = { log: () => {} };
  assert.equal(await main([dir, '--check'], quiet), 0);
  fs.writeFileSync(path.join(dir, 'scenes.json'), scenes('october'));
  assert.equal(await main([dir, '--check'], quiet), 1);
});
