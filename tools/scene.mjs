// tools/scene.mjs
//
// Scena preko slika: tabla sa dokazima, Vox objašnjenje i satelitska mapa, nacrtane iz
// `scenes.json` u klip `shots/scene-<id>.mp4` koji montaža ubaci kao nem klip tačne dužine.
// Dizajn: `docs/superpowers/specs/2026-12-20-scene-i-naracija.md` (faza 1), ugovor: schemas.md §3.3.3 i §10.
//
//   node tools/scene.mjs episodes/<slug> --check            # bez Chrome-a: reči, vremena, slike, licence
//   node tools/scene.mjs episodes/<slug> [--only id,id]     # crta shots/scene-<id>.mp4
//
// Zašto postoji (21. dec 2026): dokumentarac samo od slika treba da bude življi nego berlin-wall, a
// scena objašnjava ono što jedna slika ne može (zašto je datum pogrešan, kuda je flota skrenula).
// Scena se piše kao podatak, „šta se pojavi i na koju reč"; sekunde računa ovaj alat.
//
// Pet odluka:
//
//   1. **Reč pokreće pokret.** Svaki element nosi `cue`, reči iz naracije te scene, i vreme se računa
//      istom funkcijom kao natpisi u `fx.json` (`cueTime`). Ručno upisana sekunda bi se razišla sa
//      glasom čim se naracija ponovo poravna. Svako polje `<x>_cue` (`write_cue`, `text_cue`…) je
//      pod-radnja istog elementa i računa se isto.
//   2. **`cue` postoji tačno jednom** u naraciji shota; prvo od dva poklapanja je tiha greška, pa alat
//      staje i traži duži `cue` (spec §3.2 pravilo 3, ista provera kao u `fx.mjs`).
//   3. **Poslednji pokret se završava bar 0,25 s pre reza** (`END_GAP`). Izmereno na tri epizode: od
//      početka poslednje reči do sledeće rečenice u 90% slučajeva ima bar 0,78 s, pa ulazak od 0,45 s
//      staje i kad je `cue` poslednja reč. Kad ne stane, poruka nosi obe brojke da se zna koliko fali.
//   4. **Zatvoren rečnik vrsta** (`KIND_SPEC`). Nepoznata kolekcija, ključ ili `type` je greška pre
//      rendera, a ne element koji se tiho ne nacrta. Jedan rekurzivan obilazak rešava sve vrste.
//   5. **Zastarela scena se hvata u montaži** (spec §3.4): klip mora imati tačno onoliko frejmova
//      koliko shot i ne sme biti stariji od `scenes.json` ni `timing.json`. Ovaj alat zato samo
//      crta; promenjena slika ili crtež bez izmene `scenes.json` traže ručni `--only <id>` (faza 2).

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { ENCODE } from './assemble.mjs';
import { CDP, Page, findChrome, sleep } from './cdp.mjs';
import { EPS, LIMITS, SLUG, isScene, loadStoryboard, round3, sceneSource } from './contract.mjs';
import { ffmpegPath } from './ffmpeg.mjs';
import { cueTime, tokenTimes } from './fx.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export const SCENES_FILE = 'scenes.json';
export const STROKES_FILE = path.join(HERE, 'scenes', 'strokes.json');
export const SCENE_KINDS = ['board', 'vox', 'map'];

/**
 * Trajanje radnje kad zapis ne zada `dur` (sekunde). Ulazak 0,45 s je plafon iz spec §3.2; ostalo
 * je izmereno na probama (`episodes/pompeii/proba/`). Pod-radnja bez svog trajanja dobija ulazak.
 */
export const ACTION_DUR = {
  enter: 0.45, text: 0.45, write: 1.1, crumble: 1.2, circle: 0.7, strike: 0.5, marker: 0.45, string: 0.8,
  route: 1.2, ash: 4.0, tint: 0.4, move: 0.7, off: 0.3, camera: 1.0, word: 0.35,
};

/** Kamera kreće 0,3 s pre reči, da stigne dok se element spušta (spec §3.2). */
export const CAMERA_LEAD = 0.3;
/** Poslednji pokret se završava bar ovoliko pre reza (spec §3.2 pravilo 4). */
export const END_GAP = 0.25;

/** Ugalj: razmak između reči i između slova, u jedinicama `strokes.json` (visina slova 100). */
const WRITE_SPACE = 40;
const WRITE_TRACK = 10;

const timed = (required, optional = [], extra = {}) => ({ timed: true, required, optional, ...extra });

/**
 * Rečnik vrsta (schemas.md §10). `timed: true` znači tačno jedno od `cue` i `start`; `'words'` je
 * citat, čije reči nose vreme; `false` je sloj bez vremena. `action` bira podrazumevano trajanje
 * (`'type'` = po polju `type`). `open` prima bilo koji ključ (crtež epizode), a svaki `<x>_cue` se rešava.
 */
export const KIND_SPEC = {
  common: {
    captions: timed(['text'], [], { action: 'enter' }),
  },
  board: {
    items: timed(['id', 'type', 'at'],
      ['w', 'rotate', 'paper', 'title', 'text', 'text_cue', 'caption', 'write', 'write_cue', 'crumble_cue'],
      { action: 'enter', types: ['card', 'stamp'], enums: { paper: ['paper', 'plaster', 'note'] } }),
    strings: timed(['from', 'to'], [], { action: 'string' }),
    marks: timed(['type', 'on'], [], { action: 'type', types: ['strike', 'circle'] }),
    camera: timed(['to'], ['zoom', 'dur'], { action: 'camera', camera: true }),
  },
  vox: {
    pages: timed(['lines'], [], {
      action: 'enter',
      children: { lines: timed(['text'], ['size', 'marker_cue', 'strike_cue'], { action: 'enter', enums: { size: ['big', 'normal'] } }) },
    }),
    figures: timed(['id', 'src', 'at', 'h'], ['flip', 'tint_cue', 'off_cue', 'moves'], {
      action: 'enter',
      children: { moves: timed(['to'], ['dur'], { action: 'move' }) },
    }),
    tags: timed(['text', 'at'], ['style', 'size', 'rotate', 'off_cue'],
      { action: 'enter', enums: { style: ['cream', 'red'], size: ['big', 'normal'] } }),
    circles: timed(['at', 'rx', 'ry'], ['off_cue'], { action: 'circle' }),
    drawings: timed(['name'], [], { action: 'enter', open: true }),
  },
  map: {
    layers: { timed: false, required: ['src', 'bounds'], optional: ['flat_sea'] },
    camera: timed(['center', 'width'], ['dur'], { action: 'camera', camera: true }),
    labels: timed(['text', 'at'], ['offset', 'size'], { action: 'enter' }),
    routes: timed(['points'], ['to_cue', 'dur', 'ship', 'dashed'], { action: 'route' }),
    arrows: timed(['from', 'to'], ['dur'], { action: 'route' }),
    ash: timed(['vent', 'toward'], ['dur'], { action: 'ash' }),
    quotes: { timed: 'words', required: ['text', 'at'], optional: [], action: 'word' },
    callouts: timed(['text', 'at'], ['sub'], { action: 'enter' }),
  },
};

/** Polja koja su par ili četvorka brojeva; pogrešan oblik bi pukao tek u Chrome-u, usred rendera. */
const NUMBERS = { at: 2, center: 2, vent: 2, toward: 2, offset: 2, bounds: 4 };

const fmt = (t) => Number(t).toFixed(3).replace(/\.?0+$/, '');
const slash = (p) => String(p).replace(/\\/g, '/');
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clone = (v) => JSON.parse(JSON.stringify(v));

export const collectionsOf = (kind) => ({ ...KIND_SPEC.common, ...KIND_SPEC[kind] });

// ---------------------------------------------------------------- ulaz

/**
 * `scenes.json` epizode. Nema fajla → `null` (montaža i `--check` tada traže scenu koje nema i to
 * kažu imenom shota); loš JSON ili druga verzija sheme → izuzetak.
 * @param {string} dir folder epizode
 * @returns {object|null}
 */
export function loadScenes(dir) {
  const file = path.join(dir, SCENES_FILE);
  if (!fs.existsSync(file)) return null;
  let doc;
  try {
    doc = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch (err) {
    throw new Error(`${SCENES_FILE} nije ispravan JSON: ${err.message}`);
  }
  if (doc?.schema_version !== 1) throw new Error(`${SCENES_FILE}: schema_version mora biti 1 (ima ${doc?.schema_version})`);
  if (!isObj(doc.scenes)) throw new Error(`${SCENES_FILE}: scenes mora da bude objekat { "<ime>": { "kind": … } }`);
  if (doc.media !== undefined && !isObj(doc.media)) throw new Error(`${SCENES_FILE}: media mora da bude objekat`);
  return doc;
}

/** Tabela poteza za rukopis ugljem (`tools/scenes/strokes.json`). */
export function loadStrokes(file = STROKES_FILE) {
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { unit: doc.unit, glyphs: doc.glyphs };
}

/**
 * Raspon `{ime|tekst}` u tekstu kartice: crta se kao običan tekst, a ime je meta za oznaku
 * (`"on": "letter.date"` precrta baš te reči).
 * @returns {{plain: string, spans: {name: string, from: number, to: number}[]}}
 */
export function parseSpans(text) {
  const spans = [];
  let plain = '';
  let last = 0;
  for (const m of String(text).matchAll(/\{([a-z0-9-]+)\|([^{}]*)\}/g)) {
    plain += text.slice(last, m.index);
    spans.push({ name: m[1], from: plain.length, to: plain.length + m[2].length });
    plain += m[2];
    last = m.index + m[0].length;
  }
  plain += String(text).slice(last);
  return { plain, spans };
}

// ---------------------------------------------------------------- rešavanje vremena

/**
 * Jedan zapis kolekcije: oblik, vreme glavne radnje, pod-radnje, deca. Problemi idu u `ctx.problems`
 * sa mestom; vraća se kopija sa upisanim vremenima.
 */
function resolveRecord(rec, spec, where, ctx) {
  const { problems } = ctx;
  if (!isObj(rec)) {
    problems.push(`${where}: zapis mora da bude objekat`);
    return rec;
  }
  const out = clone(rec);
  const children = Object.keys(spec.children ?? {});

  for (const k of spec.required) if (rec[k] === undefined) problems.push(`${where}: nedostaje ${k}`);
  const allowed = new Set([...spec.required, ...spec.optional, ...children, ...(spec.timed === true ? ['cue', 'start'] : [])]);
  const rejected = new Set();
  if (!spec.open) {
    for (const k of Object.keys(rec)) {
      if (allowed.has(k)) continue;
      rejected.add(k);
      if (spec.timed === 'words' && (k === 'cue' || k === 'start')) problems.push(`${where}: citat nema cue ni start — reči nose vreme`);
      else if (spec.timed === false && (k === 'cue' || k === 'start')) problems.push(`${where}: ${k} — ova kolekcija nema vreme`);
      else problems.push(`${where}: nepoznat ključ "${k}"`);
    }
  }
  if (spec.types && rec.type !== undefined && !spec.types.includes(rec.type)) {
    problems.push(`${where}: type "${rec.type}" nije jedan od ${spec.types.join(', ')}`);
  }
  for (const [k, vals] of Object.entries(spec.enums ?? {})) {
    if (rec[k] !== undefined && !vals.includes(rec[k])) problems.push(`${where}: ${k} "${rec[k]}" nije jedan od ${vals.join(', ')}`);
  }
  for (const [k, n] of Object.entries(NUMBERS)) {
    if (rec[k] === undefined || !allowed.has(k)) continue;
    if (!Array.isArray(rec[k]) || rec[k].length !== n || !rec[k].every(Number.isFinite)) {
      problems.push(`${where}: ${k} mora da bude ${n} broja`);
    }
  }
  if (rec.points !== undefined && (!Array.isArray(rec.points) || rec.points.length < 2
    || !rec.points.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)))) {
    problems.push(`${where}: points mora da bude bar dve tačke [lon, lat]`);
  }
  if (rec.dur !== undefined && !(Number.isFinite(rec.dur) && rec.dur > 0)) problems.push(`${where}: dur mora da bude pozitivan broj`);

  const timeOf = (cue) => {
    try {
      return round3(cueTime(ctx.shot, ctx.words, cue));
    } catch (err) {
      problems.push(`${where}: ${err.message}`);
      return null;
    }
  };
  const end = (t, what = '') => {
    if (t > ctx.len - END_GAP + EPS) {
      problems.push(`${where}${what}: pokret se završava na ${fmt(round3(t))}s, a rez je na ${fmt(ctx.len)}s — ` +
        `treba bar ${END_GAP}s ranije; skrati dur ili uzmi raniju reč`);
    }
  };

  // Glavna radnja.
  if (spec.timed === true) {
    const hasCue = rec.cue !== undefined;
    const hasStart = rec.start !== undefined;
    if (hasCue === hasStart) {
      problems.push(`${where}: treba tačno jedno od cue i start (ima ${hasCue ? 'oba' : 'nijedno'})`);
    } else {
      let t = null;
      if (hasCue) t = timeOf(rec.cue);
      else if (Number.isFinite(rec.start) && rec.start >= 0) t = rec.start;
      else problems.push(`${where}: start mora da bude broj ≥ 0 (ima ${JSON.stringify(rec.start)})`);
      if (t !== null) {
        if (spec.camera && hasCue) t = Math.max(0, round3(t - CAMERA_LEAD));
        const action = spec.action === 'type' ? rec.type : spec.action;
        // `start: 0` bez `dur` već stoji od prvog frejma (spec §3.2); sa `dur` se animira od nule.
        let dur = rec.dur ?? (hasStart && rec.start === 0 ? 0 : (ACTION_DUR[action] ?? ACTION_DUR.enter));
        if (rec.to_cue !== undefined && !rejected.has('to_cue')) {
          const to = timeOf(rec.to_cue);
          if (to !== null) {
            out.to_t = to;
            if (rec.dur !== undefined) problems.push(`${where}: to_cue i dur zajedno — kraj zadaje jedno od njih`);
            else if (to <= t + EPS) problems.push(`${where}: to_cue "${rec.to_cue}" (${fmt(to)}s) nije posle početka (${fmt(t)}s)`);
            else dur = round3(to - t);
          }
        }
        out.t = round3(t);
        out.dur = round3(dur);
        end(out.t + out.dur);
      }
    }
  }

  // Citat: svaka reč na ekran kad je izgovorena.
  if (spec.timed === 'words' && typeof rec.text === 'string') {
    try {
      out.word_t = tokenTimes(ctx.shot, ctx.words, rec.text).map(round3); // jedno vreme po reči na ekranu, i za crticu
      out.t = out.word_t[0];
      out.dur = round3(out.word_t.at(-1) + ACTION_DUR.word - out.t);
      end(out.word_t.at(-1) + ACTION_DUR.word, ' (poslednja reč citata)');
    } catch (err) {
      problems.push(`${where}: ${err.message}`);
    }
  }

  // Pod-radnje: `<x>_cue` → `<x>_t` i `<x>_dur`.
  for (const k of Object.keys(rec)) {
    if (!k.endsWith('_cue') || k === 'to_cue' || rejected.has(k)) continue;
    const x = k.slice(0, -4);
    const t = timeOf(rec[k]);
    if (t === null) continue;
    out[`${x}_t`] = t;
    out[`${x}_dur`] = round3(rec[`${x}_dur`] ?? ACTION_DUR[x] ?? ACTION_DUR.enter);
    end(t + out[`${x}_dur`], ` (${k})`);
  }

  // Ugalj: potezi slova, redom kojim se pišu.
  if (rec.write !== undefined && !rejected.has('write')) {
    if (typeof rec.write !== 'string' || !rec.write.trim()) {
      problems.push(`${where}: write mora da bude tekst`);
    } else {
      let x = 0;
      const glyphs = [];
      for (const char of [...rec.write]) {
        if (char === ' ') { x += WRITE_SPACE; continue; }
        const g = ctx.strokes.glyphs[char];
        if (!g) {
          problems.push(`${where}: slovo "${char}" nema poteze u tools/scenes/strokes.json (ima: ${Object.keys(ctx.strokes.glyphs).join(' ')})`);
          continue;
        }
        glyphs.push({ char, x, w: g.w, strokes: g.strokes });
        x += g.w + WRITE_TRACK;
      }
      out.write_glyphs = glyphs;
      out.write_w = Math.max(0, x - WRITE_TRACK);
    }
  }

  if (typeof rec.text === 'string' && spec.timed !== 'words') {
    const { plain, spans } = parseSpans(rec.text);
    out.text_plain = plain;
    out.text_spans = spans;
  }

  for (const c of children) {
    if (rec[c] === undefined) continue;
    if (!Array.isArray(rec[c])) { problems.push(`${where}: ${c} mora da bude niz`); continue; }
    out[c] = rec[c].map((r, j) => resolveRecord(r, spec.children[c], `${where}.${c}[${j}]`, ctx));
  }
  return out;
}

/** Reference unutar scene: id stavke, raspon, kamera, medij. */
function checkRefs(scene, doc, at, problems) {
  const media = doc?.media ?? {};
  const walkSrc = (list, name) => (list ?? []).forEach((r, i) => {
    if (isObj(r) && typeof r.src === 'string' && !media[r.src]) problems.push(`${at}, ${name}[${i}]: src "${r.src}" nije u media`);
  });
  for (const key of ['figures', 'layers']) walkSrc(scene[key], key);
  for (const [i, d] of (scene.drawings ?? []).entries()) {
    if (isObj(d) && typeof d.name === 'string' && !SLUG.test(d.name)) problems.push(`${at}, drawings[${i}]: name "${d.name}" nije ime fajla (mala slova, cifre, crtica)`);
  }

  const unique = (list, name) => {
    const seen = new Set();
    for (const [i, r] of (list ?? []).entries()) {
      if (!isObj(r) || r.id === undefined) continue;
      if (seen.has(r.id)) problems.push(`${at}, ${name}[${i}]: id "${r.id}" se ponavlja`);
      seen.add(r.id);
    }
  };
  unique(scene.items, 'items');
  unique(scene.figures, 'figures');

  if (scene.kind !== 'board') return;
  const items = new Map((scene.items ?? []).filter(isObj).map((r) => [r.id, r]));
  const ids = [...items.keys()].join(', ') || '—';
  for (const [i, s] of (scene.strings ?? []).entries()) {
    for (const k of ['from', 'to']) {
      if (isObj(s) && s[k] !== undefined && !items.has(s[k])) problems.push(`${at}, strings[${i}]: ${k} "${s[k]}" nije id stavke (ima: ${ids})`);
    }
  }
  for (const [i, m] of (scene.marks ?? []).entries()) {
    if (!isObj(m) || typeof m.on !== 'string') continue;
    const [id, part] = m.on.split('.');
    const item = items.get(id);
    // Pečat crta samo svoj tekst: naslov i ugalj na njemu se ne vide, pa ni oznaka na njima (review faze 1, 22. dec 2026).
    const stamp = item?.type === 'stamp';
    const parts = stamp ? ['text'] : ['title', 'text', 'write'];
    const ok = item && (part === undefined
      || (parts.includes(part) && item[part] !== undefined)
      || (item.text_spans ?? []).some((sp) => sp.name === part));
    if (!ok) {
      problems.push(`${at}, marks[${i}]: on "${m.on}" ne pokazuje ni na šta — ` +
        (!item ? `nema stavke ${id} (ima: ${ids})`
          : stamp ? `pečat ${id} nema ${part} (cela stavka, text ili raspon {ime|…} iz teksta)`
            : `stavka ${id} nema ${part} (title, text, write ili raspon {ime|…} iz teksta)`));
    }
  }
  // Tačka table `[x, y]` (udeli kadra) je kadar na grupu kartica: kamera na `all` ostavlja pola table prazno
  // dok je na njoj samo jedna grupa, a na stavku uokviruje samo nju (pompeii date-1, 23. dec 2026).
  const isPoint = (v) => Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && n >= 0 && n <= 1);
  for (const [i, c] of (scene.camera ?? []).entries()) {
    if (!isObj(c) || c.to === undefined || c.to === 'all' || isPoint(c.to)) continue;
    if (Array.isArray(c.to)) problems.push(`${at}, camera[${i}]: to ${JSON.stringify(c.to)} nije tačka table [x, y] sa udelima 0–1`);
    else if (!items.has(c.to)) problems.push(`${at}, camera[${i}]: to "${c.to}" nije id stavke, all ni tačka [x, y] (ima: ${ids})`);
  }
}

/**
 * Rešava jednu scenu za njen shot: proverava oblik po `KIND_SPEC`, pretvara svaki `cue` u sekunde
 * od početka shota i meri kraj svakog pokreta. Kad ima problema, `scene` je `null`.
 * @param {object} doc `scenes.json`
 * @param {string} id ime scene
 * @param {{shot_id: string, t_in: number, t_out: number, use_len: number}} shot
 * @param {{words: object[], fps: number, dir?: string, strokes?: object}} opts
 * @returns {{scene: object|null, problems: string[]}}
 */
export function resolveScene(doc, id, shot, { words, fps, strokes = loadStrokes() } = {}) {
  const at = `scena ${id}`;
  const src = doc?.scenes?.[id];
  if (!isObj(src)) return { scene: null, problems: [`${at}: ne postoji u ${SCENES_FILE}`] };
  if (!SCENE_KINDS.includes(src.kind)) {
    return { scene: null, problems: [`${at}: vrsta "${src.kind}" nije jedna od ${SCENE_KINDS.join(', ')}`] };
  }

  const problems = [];
  const len = shot.use_len;
  const { min, max } = LIMITS.sceneUseLen;
  if (len < min - EPS || len > max + EPS) {
    problems.push(`${at}: traje ${fmt(len)}s, a scena mora ${min}–${max}s — pregrupiši rečenice u beat mapi`);
  }

  const specs = collectionsOf(src.kind);
  const scene = { id, kind: src.kind, len, frames: Math.round(len * fps) };
  const ctx = { shot, words, problems, len, strokes };
  for (const [key, value] of Object.entries(src)) {
    if (key === 'kind') continue;
    if (!specs[key]) {
      problems.push(`${at}: kolekcija "${key}" ne postoji u vrsti ${src.kind} (ima: ${Object.keys(specs).join(', ')})`);
      continue;
    }
    if (!Array.isArray(value)) { problems.push(`${at}: ${key} mora da bude niz`); continue; }
    scene[key] = value.map((rec, i) => resolveRecord(rec, specs[key], `${at}, ${key}[${i}]`, ctx));
  }
  checkRefs(scene, doc, at, problems);
  return { scene: problems.length ? null : scene, problems };
}

// ---------------------------------------------------------------- epizoda

/** Licenca i fajl svakog medija (spec §4.1, §6 „Istorijska tačnost važi i za natpise"). */
function mediaProblems(dir, media) {
  const out = [];
  const known = new Set(['file', 'url', 'license', 'credit', 'on_screen', 'origin', 'key']);
  for (const [id, m] of Object.entries(media ?? {})) {
    const w = `medij ${id}`;
    if (!isObj(m)) { out.push(`${w}: zapis mora da bude objekat`); continue; }
    for (const k of Object.keys(m)) if (!known.has(k)) out.push(`${w}: nepoznat ključ "${k}"`);
    if (typeof m.file !== 'string' || !m.file) out.push(`${w}: nema polja file`);
    else if (m.file.includes('\\') || path.isAbsolute(m.file)) out.push(`${w}: file "${m.file}" mora da bude relativna putanja sa /`);
    else if (!fs.existsSync(path.join(dir, m.file))) out.push(`${w}: nema fajla ${m.file}`);
    if (m.origin !== undefined && m.origin !== 'flow') out.push(`${w}: origin "${m.origin}" — jedina vrednost je flow`);
    if (m.origin !== 'flow') {
      // Tuđa slika nosi izvor, licencu i potpis; naša (Flow) ih nema i to kaže `origin`.
      if (typeof m.url !== 'string' || !m.url) out.push(`${w}: treba origin "flow" (naša slika) ili url, license i credit`);
      else {
        if (!/^https:\/\/\S+$/.test(m.url)) out.push(`${w}: url mora da počne sa https:// (ima "${m.url}")`);
        for (const k of ['license', 'credit']) if (typeof m[k] !== 'string' || !m[k].trim()) out.push(`${w}: nema ${k}`);
      }
    }
    if (m.key !== undefined && m.key !== 'green') out.push(`${w}: key "${m.key}" — podržana je samo ravna zelena pozadina (green)`);
    if (m.on_screen === true && !(typeof m.credit === 'string' && m.credit.trim())) out.push(`${w}: on_screen bez credit — potpis nema šta da ispiše`);
  }
  return out;
}

/**
 * Sve što `--check` meri nad epizodom: svaka scena iz storyboard-a postoji i rešava se, nijedna nije u
 * dva shota, mediji imaju fajl i licencu, crteži epizode postoje. Scena koja nije ni u jednom shotu je
 * beleška, ne problem: sme da čeka plan kadrova.
 * @returns {{problems: string[], notes: string[], resolved: Map<string, {shot: object, scene: object}>}}
 */
export function checkScenes(dir, { storyboard, words, doc, strokes = loadStrokes() }) {
  const problems = [];
  const notes = [];
  const resolved = new Map();
  const shots = storyboard.beats.flatMap((b) => b.shots).filter(isScene);

  if (!doc) {
    for (const s of shots) problems.push(`nema ${SCENES_FILE}, a shot ${s.shot_id} traži scenu ${s.scene}`);
    return { problems, notes, resolved };
  }

  const byScene = new Map();
  for (const s of shots) byScene.set(s.scene, [...(byScene.get(s.scene) ?? []), s]);
  for (const [id, list] of byScene) {
    if (list.length > 1) {
      problems.push(`scena ${id} je u ${list.length === 2 ? 'dva' : list.length} shota (${list.map((s) => s.shot_id).join(', ')}) — ` +
        'jedna scena je jedan klip; nastavak je nova scena sa ponovljenim elementima (start: 0)');
    }
    const shot = list[0];
    if (!isObj(doc.scenes[id])) {
      problems.push(`shot ${shot.shot_id} traži scenu ${id}, a nje nema u ${SCENES_FILE}`);
      continue;
    }
    const r = resolveScene(doc, id, shot, { words, fps: storyboard.fps, strokes });
    problems.push(...r.problems);
    for (const d of doc.scenes[id].drawings ?? []) {
      if (!isObj(d) || typeof d.name !== 'string' || !SLUG.test(d.name)) continue;
      const rel = `scenes/${d.name}.js`;
      if (!fs.existsSync(path.join(dir, rel))) problems.push(`crtež ${d.name}: nema fajla ${rel}`);
    }
    if (r.scene) resolved.set(id, { shot, scene: r.scene });
  }
  for (const id of Object.keys(doc.scenes)) if (!byScene.has(id)) notes.push(`scena ${id} nije ni u jednom shotu`);
  problems.push(...mediaProblems(dir, doc.media));
  return { problems, notes, resolved };
}

/**
 * Ulaz stranice (`tools/scenes/page.html`): rešena scena plus `file://` adrese medija i crteža. Adresa
 * ide kroz `pathToFileURL`, jer je repo u folderu sa razmakom. Mediji su samo oni koje scena koristi,
 * pa potpis izvora na ekranu ne nosi tuđu sliku.
 * @returns {{id: string, kind: string, fps: number, frames: number, len: number, scene: object,
 *   media: Object<string, {url: string, key: string|null, credit: string|null, on_screen: boolean}>,
 *   drawings: Object<string, string>}}
 */
export function scenePayload({ scene, doc }, { dir, fps }) {
  const used = new Set();
  const walk = (v) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (isObj(v)) for (const [k, x] of Object.entries(v)) (k === 'src' && typeof x === 'string' ? used.add(x) : walk(x));
  };
  walk(scene);
  const media = {};
  for (const id of used) {
    const m = doc.media?.[id];
    if (!m) continue;
    media[id] = { url: pathToFileURL(path.resolve(dir, m.file)).href, key: m.key ?? null, credit: m.credit ?? null, on_screen: m.on_screen === true };
  }
  const drawings = {};
  for (const d of scene.drawings ?? []) drawings[d.name] = pathToFileURL(path.resolve(dir, 'scenes', `${d.name}.js`)).href;
  return { id: scene.id, kind: scene.kind, fps, frames: scene.frames, len: scene.len, scene, media, drawings };
}

// ---------------------------------------------------------------- crtanje (Chrome + ffmpeg)

export const PAGE_FILE = path.join(HERE, 'scenes', 'page.html');

/** Port i putanja koje Chrome upiše u profil kad sam izabere port (`--remote-debugging-port=0`). */
async function activePort(profile, chrome, timeout = 20_000) {
  const file = path.join(profile, 'DevToolsActivePort');
  const deadline = Date.now() + timeout;
  for (;;) {
    if (chrome.exitCode !== null) throw new Error(`Chrome se ugasio pre nego što se javio (exit ${chrome.exitCode})`);
    if (fs.existsSync(file)) {
      const [port, wsPath] = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      if (port && wsPath) return { port: Number(port), wsPath };
    }
    if (Date.now() > deadline) throw new Error(`Chrome se nije javio za ${timeout / 1000}s (nema ${slash(file)})`);
    await sleep(100);
  }
}

const exited = (child, ms) => new Promise((resolve) => {
  if (child.exitCode !== null || child.signalCode !== null) { resolve(true); return; }
  const timer = setTimeout(() => resolve(false), ms);
  child.once('exit', () => { clearTimeout(timer); resolve(true); });
});

/**
 * Chrome bez prozora, sa privremenim profilom i portom koji sam izabere; sve se gasi u `finally`, i
 * kad render pukne (AGENTS pravilo 31). Ne dira Flow profil ni port 9333.
 * @template T
 * @param {(page: Page) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function withChrome(fn) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'at-scene-'));
  const chrome = spawn(findChrome(), [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--hide-scrollbars',
    '--allow-file-access-from-files', '--no-first-run', '--no-default-browser-check', '--window-size=1920,1080',
    '--force-device-scale-factor=1', 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  let cdp = null;
  try {
    const { port, wsPath } = await activePort(profile, chrome);
    cdp = await CDP.connect(`ws://127.0.0.1:${port}${wsPath}`);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const page = new Page(cdp, sessionId, targetId);
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
    return await fn(page);
  } finally {
    if (cdp) {
      await cdp.send('Browser.close').catch(() => {});
      cdp.close();
    }
    if (!(await exited(chrome, 5000))) {
      chrome.kill();
      await exited(chrome, 3000);
    }
    for (let i = 0; i < 10; i += 1) {
      try { fs.rmSync(profile, { recursive: true, force: true }); break; } catch { await sleep(300); }
    }
  }
}

/** Otvara stranicu scene i čeka da učita fontove, medije i crteže. */
export async function loadInPage(page, payload) {
  await page.navigate(pathToFileURL(PAGE_FILE).href);
  await page.evaluate(`window.loadScene(${JSON.stringify(payload)})`);
}

/** Dnevnik frejma u trenutku `t` (s od početka scene). */
export const stateAt = (page, t) => page.evaluate(`window.renderAt(${Number(t)})`);

/** Otisak piksela frejma u trenutku `t`. */
export const frameHash = (page, t) => page.evaluate(`(window.renderAt(${Number(t)}), AT.hash())`);

/**
 * ffmpeg za scenu: JPEG frejmovi sa stdin-a, `yuv420p` u ograničenom opsegu sa bt709 oznakama (probe
 * su izašle u punom opsegu, `yuvj420p` — ista greška koju je montaža već imala, schemas.md §5.13),
 * tačan broj frejmova, bez zvuka. crf i preset iz `ENCODE` montaže.
 */
export function sceneEncodeArgs({ fps, frames, out }) {
  return ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-i', '-',
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
    '-c:v', 'libx264', '-preset', String(ENCODE.preset), '-crf', String(ENCODE.crf), '-pix_fmt', String(ENCODE.pix),
    '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-frames:v', String(frames), '-an', out];
}

/**
 * Crta sve frejmove scene u `out`. Piše u `<out>.part.mp4` i preimenuje tek na uspehu: klip pravog
 * imena a pogrešne dužine bi montaža prihvatila. Na grešci ubija ffmpeg, briše `.part` i baca dalje.
 * Od `payload` čita samo `fps` i `frames`; od stranice samo `evaluate` i `Page.captureScreenshot`.
 */
export async function renderScene(payload, { page, out }) {
  const part = `${out.replace(/\.mp4$/i, '')}.part.mp4`;
  const ff = spawn(ffmpegPath(), sceneEncodeArgs({ fps: payload.fps, frames: payload.frames, out: part }),
    { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
  let stderr = '';
  let spawnError = null;
  ff.stderr.setEncoding('utf8');
  ff.stderr.on('data', (d) => { stderr += d; });
  ff.on('error', (err) => { spawnError = err; });
  ff.stdin.on('error', () => {}); // EPIPE kad ffmpeg pukne: razlog se čita iz exit koda i stderr-a
  const closed = new Promise((resolve) => ff.on('close', (code) => resolve(code)));
  const failed = closed.then((code) => { throw new Error(`ffmpeg se ugasio usred scene (exit ${code}): ${stderr.trim().split('\n').slice(-3).join(' | ')}`); });
  failed.catch(() => {});

  try {
    for (let f = 0; f < payload.frames; f += 1) {
      await page.evaluate(`window.renderAt(${f / payload.fps}); new Promise((r) => requestAnimationFrame(() => r(true)))`);
      const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
      if (spawnError) throw new Error(`ffmpeg se ne može pokrenuti: ${spawnError.message}`);
      if (!ff.stdin.write(Buffer.from(data, 'base64'))) {
        await Promise.race([new Promise((r) => ff.stdin.once('drain', r)), failed]);
      }
    }
    ff.stdin.end();
    const code = await closed;
    if (code !== 0) throw new Error(`ffmpeg pao (exit ${code}): ${stderr.trim().split('\n').slice(-3).join(' | ')}`);
    fs.renameSync(part, out);
  } catch (err) {
    ff.kill();
    await closed;
    fs.rmSync(part, { force: true });
    throw err;
  }
}

// ---------------------------------------------------------------- CLI

const USAGE = `node tools/scene.mjs <folder-epizode> --check            # bez Chrome-a: reči, vremena, slike, licence
node tools/scene.mjs <folder-epizode> [--only id,id]       # crta shots/scene-<id>.mp4

Čita storyboard.json, timing.json i scenes.json (schemas.md §3.3.3, §10).`;

export function parseArgs(argv) {
  const a = { dir: null, check: false, only: null, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const x = argv[i];
    if (x === '--help' || x === '-h') a.help = true;
    else if (x === '--check') a.check = true;
    else if (x === '--only') {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error('--only traži imena scena: --only date-1,date-2');
      a.only = v.split(',').map((s) => s.trim()).filter(Boolean);
    } else if (x.startsWith('--')) throw new Error(`nepoznata opcija ${x}`);
    else if (a.dir === null) a.dir = x;
    else throw new Error(`višak argumenta ${x}`);
  }
  if (!a.help && a.dir === null) throw new Error('nedostaje folder epizode');
  return a;
}

/** Storyboard, reči iz `timing.json`, `scenes.json` i tabela poteza jedne epizode. */
export function loadEpisode(dirArg) {
  const { dir, storyboard } = loadStoryboard(dirArg);
  const tf = path.join(dir, 'timing.json');
  if (!fs.existsSync(tf)) throw new Error(`nema timing.json u ${slash(dir)} — scena traži reči iz align-a`);
  const words = JSON.parse(fs.readFileSync(tf, 'utf8')).words;
  if (!Array.isArray(words) || !words.length) throw new Error(`timing.json u ${slash(dir)} nema reči (words)`);
  return { dir, storyboard, words, doc: loadScenes(dir), strokes: loadStrokes() };
}

/**
 * @param {string[]} argv
 * @param {{log?: Function}} [io] `log` prima redove izlaza (testovi ga utišaju)
 * @returns {Promise<number>} exit code
 */
export async function main(argv, { log = console.log } = {}) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (err) {
    log(`greška: ${err.message}\n\n${USAGE}`);
    return 1;
  }
  if (args.help) { log(USAGE); return 0; }

  let ep;
  try {
    ep = loadEpisode(args.dir);
  } catch (err) {
    log(`greška: ${err.message}`);
    return 1;
  }
  const { problems, notes, resolved } = checkScenes(ep.dir, ep);
  const count = ep.storyboard.beats.flatMap((b) => b.shots).filter(isScene).length;
  for (const p of problems) log(`  ✗ ${p}`);
  for (const n of notes) log(`  · ${n}`);
  log(`scene: ${count}, problema ${problems.length}`);
  if (problems.length) return 1;
  if (args.check) return 0;

  const unknown = (args.only ?? []).filter((id) => !resolved.has(id));
  if (unknown.length) {
    log(`greška: --only ${unknown.join(', ')} — nema te scene ni u jednom shotu (ima: ${[...resolved.keys()].join(', ') || '—'})`);
    return 1;
  }
  const ids = args.only ?? [...resolved.keys()];
  if (!ids.length) return 0;
  fs.mkdirSync(path.join(ep.dir, 'shots'), { recursive: true });
  await withChrome(async (page) => {
    for (const id of ids) {
      const r = resolved.get(id);
      const payload = scenePayload({ shot: r.shot, scene: r.scene, doc: ep.doc }, { dir: ep.dir, fps: ep.storyboard.fps });
      const rel = sceneSource(id);
      await loadInPage(page, payload);
      await renderScene(payload, { page, out: path.join(ep.dir, rel) });
      log(`scena ${id} -> ${rel} (${payload.frames} frejmova, ${fmt(payload.len)}s)`);
    }
  });
  return 0;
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
