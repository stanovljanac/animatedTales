// tests/scene-render.test.mjs
//
//   node --test "tests/*.test.mjs"
//
// Crtač scena (spec `docs/superpowers/specs/2026-12-20-scene-i-naracija.md` §5 „Crtanje", §8): Chrome bez
// prozora, stranica `tools/scenes/page.html` kao čista funkcija vremena, ffmpeg na kraju. Testovi mere
// **dnevnik frejma** (`AT.log`): šta je na ekranu i koliko je odmaklo. Dnevnik ne zna da li je nešto zaista
// nacrtano, pa svaka vrsta ima i proveru piksela (`countPixels`, review faze 1, 22. dec 2026). Izgled se i
// dalje gleda na frejmu iz gotovog klipa.
//
// Bez Chrome-a se Chrome testovi preskaču; test pucanja rendera ide i bez njega (lažna stranica).
// Folder epizode ima razmak u imenu, kao pravi repo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { findChrome } from '../tools/cdp.mjs';
import { ffmpegPath, run } from '../tools/ffmpeg.mjs';
import {
  frameHash, loadInPage, loadStrokes, renderScene, resolveScene, sceneEncodeArgs, scenePayload, stateAt, withChrome,
} from '../tools/scene.mjs';

const noChrome = (() => { try { findChrome(); return false; } catch { return 'Chrome nije nađen'; } })();
let noBinary = false;
try { ffmpegPath(); } catch { noBinary = 'ffmpeg nije nađen u ovom okruženju'; }

const W = (text, start) => text.split(/\s+/).map((word, i) => ({ word, start: Math.round((start + 0.4 * i) * 1000) / 1000 }));
const SHOT = { shot_id: '07', t_in: 100, t_out: 105, use_in: 0, use_len: 5, use_out: 5, render_mode: 'scene', scene: 's1' };
const words = W('one two three four five six seven eight', 100.2);

function tmpEpisode(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at scene '));
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return dir;
}

const payloadOf = (doc, dir) => {
  const { scene, problems } = resolveScene(doc, 's1', SHOT, { words, fps: 24, dir, strokes: loadStrokes() });
  assert.deepEqual(problems, []);
  return scenePayload({ shot: SHOT, scene, doc }, { dir, fps: 24 });
};

// ---------------------------------------------------------------- Task 8: stranica, pečat, kamera, potpis

const stampDoc = { schema_version: 1, media: {}, scenes: { s1: { kind: 'board',
  items: [{ id: 'st', type: 'stamp', at: [0.5, 0.5], text: '= 17 OCTOBER', cue: 'three' }],
  camera: [{ start: 0, to: 'all' }, { cue: 'five', to: 'st' }],
  captions: [{ text: 'Charcoal on a wall (redrawn)', cue: 'three' }] } } };

test('sceneEncodeArgs: ograničen opseg bt709, tačan broj frejmova, bez zvuka', () => {
  const a = sceneEncodeArgs({ fps: 24, frames: 120, out: 'x.mp4' });
  assert.ok(a.includes('scale=out_color_matrix=bt709:out_range=tv,format=yuv420p'));
  assert.deepEqual(a.slice(a.indexOf('-frames:v'), a.indexOf('-frames:v') + 2), ['-frames:v', '120']);
  assert.ok(a.includes('-an'));
  assert.equal(a[a.indexOf('-color_range') + 1], 'tv');
});

test('board: pečat se ne vidi pre reči, posle ulaska je ceo; kamera stiže na pečat', { skip: noChrome }, async () => {
  const dir = tmpEpisode({});
  await withChrome(async (page) => {
    await loadInPage(page, payloadOf(stampDoc, dir));
    const p = (log, id) => log.find((e) => e.id === id)?.p ?? 0;
    assert.equal(p(await stateAt(page, 0.5), 'st'), 0);
    const tCue = 1.0; // "three" = 100.2 + 2·0.4 − 100
    assert.equal(p(await stateAt(page, tCue + 0.45), 'st'), 1);
    // "five" = 1.8 → kamera kreće na 1.5 i traje 1.0; zum pečata je na plafonu 1.8 (dnevnik ne nosi drift)
    const cam = (await stateAt(page, 2.5)).find((e) => e.id === 'camera');
    assert.ok(cam.zoom >= 1.75, `zum ${cam.zoom}`);
  });
});

test('board: isti trenutak daje isti frejm bez obzira na redosled', { skip: noChrome }, async () => {
  const dir = tmpEpisode({});
  await withChrome(async (page) => {
    await loadInPage(page, payloadOf(stampDoc, dir));
    const a = await frameHash(page, 1.3);
    await frameHash(page, 4.2);
    assert.equal(await frameHash(page, 1.3), a);
  });
});

test('renderScene: klip od 120 frejmova u yuv420p(tv, bt709), bez .part fajla', { skip: noChrome || noBinary }, async () => {
  const dir = tmpEpisode({});
  const out = path.join(dir, 'shots', 'scene-s1.mp4');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await withChrome(async (page) => { await loadInPage(page, payloadOf(stampDoc, dir)); await renderScene(payloadOf(stampDoc, dir), { page, out }); });
  const { stderr } = await run(['-hide_banner', '-i', out, '-map', '0:v:0', '-c', 'copy', '-f', 'null', '-'], { check: false });
  assert.match(stderr, /yuv420p\(tv, bt709/);
  assert.match(stderr, /frame=\s*120\b/);
  assert.ok(!fs.existsSync(path.join(dir, 'shots', 'scene-s1.part.mp4')));
});

test('renderScene: kad hvatanje frejma pukne na pola, ne ostaje ni klip ni .part', { skip: noBinary }, async () => {
  const dir = tmpEpisode({});
  const jpg = path.join(dir, 'f.jpg');
  await run(['-y', '-f', 'lavfi', '-i', 'color=c=black:s=1920x1080', '-frames:v', '1', jpg]);
  const data = fs.readFileSync(jpg).toString('base64');
  fs.rmSync(jpg);
  let n = 0;
  const page = { evaluate: async () => [], send: async (m) => {
    if (m !== 'Page.captureScreenshot') return {};
    n += 1; if (n > 4) throw new Error('pukao'); return { data };
  } };
  const out = path.join(dir, 'shots', 'scene-s1.mp4');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await assert.rejects(renderScene({ fps: 24, frames: 24 }, { page, out }), /pukao/);
  assert.deepEqual(fs.readdirSync(path.dirname(out)), []);
});

// ---------------------------------------------------------------- Task 9: kartice, ugalj, konac, oznake

const cardDoc = { schema_version: 1, media: {}, scenes: { s1: { kind: 'board',
  items: [
    { id: 'letter', type: 'card', paper: 'paper', at: [0.25, 0.3], start: 0, title: 'THE LETTER', text: 'On the {date|24th of August}' },
    { id: 'wall', type: 'card', paper: 'plaster', at: [0.6, 0.3], cue: 'two', write: 'XVI K NOV', write_cue: 'three', crumble_cue: 'six' },
    { id: 'verdict', type: 'card', paper: 'note', at: [0.75, 0.7], cue: 'four', title: 'PROBABLY', text: '24 OCTOBER', text_cue: 'five' } ],
  strings: [{ from: 'wall', to: 'verdict', cue: 'four' }],
  marks: [{ type: 'circle', on: 'verdict.text', cue: 'five' }, { type: 'strike', on: 'letter.date', cue: 'seven' }] } } };
// reči: one 0.2 · two 0.6 · three 1.0 · four 1.4 · five 1.8 · six 2.2 · seven 2.6

test('board: kartica, ispisivanje, krunjenje, konac i oznake idu redom reči', { skip: noChrome }, async () => {
  await withChrome(async (page) => {
    await loadInPage(page, payloadOf(cardDoc, tmpEpisode({})));
    const at = async (t) => Object.fromEntries((await stateAt(page, t)).map((e) => [`${e.id}/${e.what}`, e.p]));
    let s = await at(0.1);
    assert.equal(s['letter/enter'], 1);
    assert.equal(s['wall/enter'] ?? 0, 0);
    s = await at(1.0 + 0.55);           // pola ispisivanja (1.1 s)
    assert.ok(s['wall/write'] > 0.3 && s['wall/write'] < 0.7, String(s['wall/write']));
    assert.equal(s['verdict/text'] ?? 0, 0);
    s = await at(2.6 + 0.5);
    assert.equal(s['string:wall-verdict/draw'], 1);
    assert.equal(s['mark:verdict.text/circle'], 1);
    assert.equal(s['mark:letter.date/strike'], 1);
    assert.ok(s['wall/crumble'] > 0);
    assert.equal((await at(2.55))['mark:letter.date/strike'] ?? 0, 0);
  });
});

/**
 * Broj piksela platna u trenutku `t` koji zadovoljavaju `pred` (izraz nad `r`, `g`, `b`), u pravougaoniku
 * `[x, y, w, h]` (podrazumevano ceo kadar). Dnevnik kaže da je oznaka „gotova" i kad se ne nacrta;
 * piksel to hvata (review faze 1, 22. dec 2026).
 */
const countPixels = (page, t, pred, [x, y, w, h] = [0, 0, 1920, 1080]) => page.evaluate(`(() => {
  window.renderAt(${t});
  const d = document.getElementById('c').getContext('2d').getImageData(${Math.round(x)}, ${Math.round(y)}, ${Math.round(w)}, ${Math.round(h)}).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2]; if (${pred}) n += 1; }
  return n;
})()`);
const RED = 'r > 140 && g < 90 && b < 80';

test('board: oznaka na celu stavku, na ceo pečat i na tekst pečata se nacrta', { skip: noChrome }, async () => {
  // Review faze 1: `on: "<id>"` i oznaka na pečatu su prolazile proveru, a crtač ih je tiho preskakao.
  const doc = { schema_version: 1, media: {}, scenes: { s1: { kind: 'board',
    items: [
      { id: 'st', type: 'stamp', at: [0.35, 0.4], text: '= 17 OCTOBER', start: 0 },
      { id: 'note', type: 'card', paper: 'paper', at: [0.65, 0.6], start: 0, title: 'THE LETTER', text: 'On the 24th of August' } ],
    marks: [
      { type: 'circle', on: 'st', cue: 'two' },        // 0.6 → 1.3
      { type: 'strike', on: 'note', cue: 'four' },     // 1.4 → 1.9
      { type: 'circle', on: 'st.text', cue: 'six' } ] } } };  // 2.2 → 2.9
  await withChrome(async (page) => {
    await loadInPage(page, payloadOf(doc, tmpEpisode({})));
    const counts = [];
    for (const t of [0.5, 1.35, 1.95, 2.95]) counts.push(await countPixels(page, t, RED));
    for (let i = 1; i < counts.length; i += 1) assert.ok(counts[i] - counts[i - 1] > 1500, `crvenih piksela po koraku: ${counts.join(' → ')}`);
  });
});

test('board: kartica uža od potpisa se proširi, da potpis ne izađe sa papira', { skip: noChrome }, async () => {
  // pompeii date-2, 23. dec 2026: potpis presude je izlazio preko desne ivice kartice od 0.24.
  // Kartica 0.2 (384 px) u sredini; potpis od 60 znakova Courier 24 je ~860 px, pa papir mora da ide
  // bar ~430 px desno od centra. Traka 260–420 px desno od centra je bez ispravke tamna tabla.
  const caption = 'inferred from the charcoal on the wall, not written anywhere';
  const doc = { schema_version: 1, media: {}, scenes: { s1: { kind: 'board',
    items: [{ id: 'v', type: 'card', paper: 'note', w: 0.2, at: [0.5, 0.5], start: 0, title: 'PROBABLY', caption }] } } };
  await withChrome(async (page) => {
    await loadInPage(page, payloadOf(doc, tmpEpisode({})));
    const strip = [960 + 260, 540 - 4, 160, 8];
    const light = await countPixels(page, 0.5, 'r > 200 && g > 190 && b > 160', strip);
    assert.ok(light > 0.9 * 160 * 8, `papir u traci: ${light} od ${160 * 8}`);
  });
});

test('board: kamera na tačku [x, y] stiže tamo sa zadatim zumom', { skip: noChrome }, async () => {
  const doc = { schema_version: 1, media: {}, scenes: { s1: { kind: 'board',
    items: [{ id: 'a', type: 'stamp', at: [0.3, 0.5], text: 'x', start: 0 }],
    camera: [{ start: 0, to: 'all' }, { cue: 'two', to: [0.33, 0.52], zoom: 1.25 }] } } };
  await withChrome(async (page) => {
    await loadInPage(page, payloadOf(doc, tmpEpisode({})));
    const cam = (await stateAt(page, 2.0)).find((e) => e.id === 'camera'); // "two" 0.6 → kreće 0.3, traje 1.0
    assert.ok(Math.abs(cam.x - 0.33 * 1920) < 1 && Math.abs(cam.y - 0.52 * 1080) < 1, JSON.stringify(cam));
    assert.equal(cam.zoom, 1.25);
  });
});

test('board: konac sa pečata ka kartici ispod kreće sa donje ivice i ne seče tekst pečata', { skip: noChrome }, async () => {
  // pompeii date-2, 26. dec 2026: konac od „= 17 OCTOBER" ka presudi ispod njega. Sa gornje ivice bi prešao preko slova.
  const scene = (strings) => ({ schema_version: 1, media: {}, scenes: { s1: { kind: 'board',
    items: [
      { id: 'st', type: 'stamp', at: [0.5, 0.3], rotate: 0, text: '= 17 OCTOBER', start: 0 },
      { id: 'v', type: 'card', paper: 'note', at: [0.5, 0.75], rotate: 0, start: 0, title: 'PROBABLY', text: '24 OCTOBER' } ],
    strings } } });
  const count = [];
  await withChrome(async (page) => {
    for (const strings of [[], [{ from: 'st', to: 'v', start: 0.5 }]]) {
      await loadInPage(page, payloadOf(scene(strings), tmpEpisode({})));
      const red = (rect) => countPixels(page, 2.0, RED, rect);
      count.push({ stamp: await red([700, 270, 520, 108]), below: await red([900, 400, 120, 200]) });
    }
  });
  // Pečat ispod teksta je prazan; bez pravila konac bi na njemu dodao bar 4 px × ~100 px.
  assert.ok(Math.abs(count[1].stamp - count[0].stamp) < 60, JSON.stringify(count));
  assert.ok(count[1].below - count[0].below > 300, JSON.stringify(count));
});

// ---------------------------------------------------------------- Task 10: Vox

/** Zelena slika 200×200 sa crvenim kvadratom u sredini (50–150), kao figura sa Flow-a na zelenoj podlozi. */
async function makeGreenFigure(dir) {
  fs.mkdirSync(path.join(dir, 'scenes', 'media'), { recursive: true });
  await run(['-y', '-f', 'lavfi', '-i', 'color=c=0x00FF00:s=200x200', '-vf', 'drawbox=x=50:y=50:w=100:h=100:color=0xC8291F:t=fill',
    '-frames:v', '1', path.join(dir, 'scenes', 'media', 'fig.png')]);
}

test('vox: strane se menjaju na reč, figura ulazi, pocrveni i pomeri se, crtež epizode dobija svoje vreme', { skip: noChrome || noBinary }, async () => {
  const dir = tmpEpisode({ 'scenes/probe.js': "AT.drawings.probe = (g, t, item, api) => api.log('drawing:probe', 'run', api.progress(t, item.go_t, item.go_dur));" });
  await makeGreenFigure(dir);
  const doc = { schema_version: 1, media: { fig: { file: 'scenes/media/fig.png', origin: 'flow', key: 'green' } }, scenes: { s1: { kind: 'vox',
    pages: [{ start: 0, lines: [{ text: 'A MOTHER', start: 0, strike_cue: 'three' }] }, { cue: 'five', lines: [{ text: 'IT WAS A MAN.', cue: 'five', marker_cue: 'six' }] }],
    figures: [{ id: 'adult', src: 'fig', at: [0.7, 0.85], h: 0.6, cue: 'two', tint_cue: 'six', moves: [{ cue: 'seven', to: [0.6, 0.85] }] }],
    tags: [{ text: 'MOTHER?', at: [0.7, 0.1], cue: 'three', off_cue: 'five' }],
    drawings: [{ name: 'probe', start: 0, go_cue: 'four', go_dur: 1 }] } } };
  await withChrome(async (page) => {
    await loadInPage(page, payloadOf(doc, dir));
    const at = async (t) => Object.fromEntries((await stateAt(page, t)).map((e) => [`${e.id}/${e.what}`, e.p]));
    let s = await at(1.7);
    assert.equal(s['line:0.0/strike'], 1);
    assert.equal(s['page:1/show'] ?? 0, 0);
    assert.ok(s['drawing:probe/run'] > 0.2 && s['drawing:probe/run'] < 0.4);
    s = await at(3.4);
    assert.equal(s['page:0/show'] ?? 0, 0);
    assert.equal(s['line:1.0/marker'], 1);
    assert.equal(s['adult/tint'], 1);
    assert.equal(s['adult/move'], 1);
    assert.equal(s['tag:0/off'], 1);
    assert.equal(await page.evaluate("AT.alphaAt('fig', 5, 5)"), 0);
    assert.equal(await page.evaluate("AT.alphaAt('fig', 100, 100)"), 255);
  });
});

test('vox: figura posle ulaska miruje, bez trzaja', { skip: noChrome || noBinary }, async () => {
  // Vlasnik, 26. dec 2026: „ukini pomeranje figura i slika". Meri se leva ivica crvenog kvadrata bez zuma kadra.
  const dir = tmpEpisode({});
  await makeGreenFigure(dir);
  const doc = { schema_version: 1, media: { fig: { file: 'scenes/media/fig.png', origin: 'flow', key: 'green' } }, scenes: { s1: { kind: 'vox',
    figures: [{ id: 'adult', src: 'fig', at: [0.7, 0.9], h: 0.8, start: 0 }] } } };
  await withChrome(async (page) => {
    await loadInPage(page, payloadOf(doc, dir));
    const left = await page.evaluate(`[1, 1.09, 1.17, 1.25, 1.34, 1.42, 1.5].map((t) => {
      const z = window.renderAt(t).find((e) => e.id === 'camera').zoom;
      const d = document.getElementById('c').getContext('2d').getImageData(960, 640, 700, 1).data;
      let x = 0;
      while (x < 700 && !(d[4 * x] > 150 && d[4 * x + 1] < 90)) x += 1;
      return x / z;
    })`);
    assert.ok(left[0] > 0 && left[0] < 690, String(left));
    assert.ok(Math.max(...left) - Math.min(...left) <= 1.5, `leva ivica: ${left.join(' ')}`);
  });
});

test('vox: krug je mastilom, ne crven, da se vidi preko pocrvenele figure i crvenog polja', { skip: noChrome || noBinary }, async () => {
  // Vlasnik, 22. dec 2026 (frejm dna): crven krug preko pocrvenele figure se gubi. Proverava se piksel na sredini poteza.
  const dir = tmpEpisode({});
  await makeGreenFigure(dir);
  const doc = { schema_version: 1, media: { fig: { file: 'scenes/media/fig.png', origin: 'flow', key: 'green' } }, scenes: { s1: { kind: 'vox',
    figures: [{ id: 'adult', src: 'fig', at: [0.7, 0.9], h: 0.8, start: 0, tint_cue: 'two' }],
    circles: [{ at: [0.7, 0.5], rx: 0.08, ry: 0.2, cue: 'three' }] } } };
  await withChrome(async (page) => {
    await loadInPage(page, payloadOf(doc, dir));
    // Tačka poteza ide kroz zum kadra (oko sredine), koji dnevnik nosi kao `camera`.
    const rgb = await page.evaluate(`(() => {
      const z = window.renderAt(2.5).find((e) => e.id === 'camera').zoom;
      const [x, y] = AT.handCirclePoints(0.7 * AT.W, 0.5 * AT.H, 0.08 * AT.W, 0.2 * AT.H)[20];
      const [sx, sy] = [AT.W / 2 + (x - AT.W / 2) * z, AT.H / 2 + (y - AT.H / 2) * z];
      return Array.from(document.getElementById('c').getContext('2d').getImageData(Math.round(sx), Math.round(sy), 1, 1).data.slice(0, 3));
    })()`);
    // mastilo #2B2018 = (43, 32, 24); crvena #C8291F = (200, 41, 31); zrno pomera par jedinica
    assert.ok(rgb.every((v) => v < 90), `piksel poteza ${rgb}`);
  });
});

test('vox: kadar ne stoji mrtav — blagi zum od 1 do 1.02 do reza, kao tabla i mapa', { skip: noChrome }, async () => {
  const doc = { schema_version: 1, media: {}, scenes: { s1: { kind: 'vox', pages: [{ start: 0, lines: [{ text: 'A MOTHER', start: 0 }] }] } } };
  await withChrome(async (page) => {
    await loadInPage(page, payloadOf(doc, tmpEpisode({})));
    const zoom = async (t) => (await stateAt(page, t)).find((e) => e.id === 'camera')?.zoom;
    assert.equal(await zoom(0), 1);
    const mid = await zoom(2.5);
    const end = await zoom(4.95);
    assert.ok(mid > 1.005 && mid < end, `zum ${mid} → ${end}`);
    assert.ok(end > 1.018 && end <= 1.02, `zum na kraju ${end}`);
    // Zum se vidi: red teksta (krem na crvenom) na kraju je širi nego na početku.
    const CREAM = 'r > 200 && g > 190 && b > 160';
    const band = [0, 250, 800, 160]; // levo od pocepane ivice polja, da papir ne ulazi u broj
    assert.ok(await countPixels(page, 4.95, CREAM, band) > (await countPixels(page, 0.5, CREAM, band)) * 1.01);
  });
});

// ---------------------------------------------------------------- Task 11: satelitska mapa

/** Jednobojna slika 400×300 (umesto satelitskog isečka). */
async function makeImage(dir, rel, color) {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  await run(['-y', '-f', 'lavfi', '-i', `color=c=${color}:s=400x300`, '-frames:v', '1', path.join(dir, rel)]);
}

test('map: let kamere u logaritmu, oznaka na reč, ruta prava i redom, citat reč po reč', { skip: noChrome || noBinary }, async () => {
  const dir = tmpEpisode({});
  await makeImage(dir, 'scenes/media/sat.jpg', '0x0F1E38');
  const doc = { schema_version: 1,
    media: { sat: { file: 'scenes/media/sat.jpg', url: 'https://tiles.maps.eox.at/wms', license: 'CC BY 4.0', credit: 'Sentinel-2 cloudless by EOX', on_screen: true } },
    scenes: { s1: { kind: 'map',
      layers: [{ src: 'sat', bounds: [13.9, 40.6, 14.7, 40.94] }],
      camera: [{ start: 0, center: [14.3, 40.77], width: 20 }, { cue: 'two', center: [14.3, 40.77], width: 0.7, dur: 2 }],
      labels: [{ text: 'POMPEII', at: [14.485, 40.751], offset: [90, -10], cue: 'three' }],
      routes: [{ points: [[14.086, 40.787], [14.33, 40.778], [14.468, 40.704]], cue: 'four', to_cue: 'six', ship: true }],
      quotes: [{ text: 'seven eight', at: [0.08, 0.2] }] } } };
  await withChrome(async (page) => {
    await loadInPage(page, payloadOf(doc, dir));
    const cam = async (t) => (await stateAt(page, t)).find((e) => e.id === 'camera');
    const mid = await cam(0.3 + 1.0);   // pola leta: kamera kreće 0.3 s (= 0.6 − 0.3)
    assert.ok(Math.abs(mid.width - Math.sqrt(20 * 0.7)) < 0.5, `width ${mid.width}`);
    const at = async (t) => Object.fromEntries((await stateAt(page, t)).map((e) => [`${e.id}/${e.what}`, e.p]));
    assert.equal((await at(0.9))['label:0/enter'] ?? 0, 0);
    assert.equal((await at(1.0 + 0.45))['label:0/enter'], 1);
    const r = (await at(1.4 + 0.4))['route:0/draw'];
    assert.ok(r > 0.3 && r < 0.7, String(r));    // ruta traje do "six" (0.8 s)
    const q = await at(2.6 + 0.2);
    assert.ok(q['quote:0.0/word'] > 0);
    assert.equal(q['quote:0.1/word'] ?? 0, 0);
  });
});

test('map: crtica u citatu ulazi sa prethodnom rečju, a poslednja reč se nacrta', { skip: noChrome || noBinary }, async () => {
  // Review faze 1, 22. dec 2026: crtica je uzela vreme reči „eight", a „eight" nije dobila nijedno.
  const dir = tmpEpisode({});
  await makeImage(dir, 'scenes/media/sat.jpg', '0x0F1E38');
  const doc = { schema_version: 1, media: { sat: { file: 'scenes/media/sat.jpg', origin: 'flow' } },
    scenes: { s1: { kind: 'map', layers: [{ src: 'sat', bounds: [13.9, 40.6, 14.7, 40.94] }],
      camera: [{ start: 0, center: [14.3, 40.77], width: 0.9 }],
      quotes: [{ text: 'seven — eight', at: [0.08, 0.2] }] } } };
  await withChrome(async (page) => {
    await loadInPage(page, payloadOf(doc, dir));
    const at = async (t) => Object.fromEntries((await stateAt(page, t)).map((e) => [`${e.id}/${e.what}`, e.p]));
    assert.ok((await at(2.6 + 0.2))['quote:0.1/word'] > 0, 'crtica ulazi sa „seven"');
    // Pravougaonik reči „eight": posle „seven — " na traci citata (64 px, red 1.3).
    const box = await page.evaluate(`(() => {
      const x = 0.08 * AT.W + AT.measure('seven — ', { size: 64 });
      return [x, 0.2 * AT.H, AT.measure('eight', { size: 64 }), 64 * 1.3];
    })()`);
    const CREAM = 'r > 200 && g > 190 && b > 160';
    assert.equal(await countPixels(page, 2.9, CREAM, box), 0, 'pre svoje reči „eight" nije na ekranu');
    assert.ok(await countPixels(page, 3.5, CREAM, box) > 300, '„eight" je na ekranu posle svoje reči');
  });
});
