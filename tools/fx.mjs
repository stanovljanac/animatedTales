// tools/fx.mjs
//
// Efekti preko still kadra: godina koja pada, ime osobe, linija koja se crta, krug, pin, obojen
// okrug, brojač, kucan spisak. `fx.json` + `timing.json` -> ASS titlovi koje `assemble.mjs` peče u sliku.
//
// Zašto ASS, a ne još jedan alat za animaciju (berlin-wall, 2026-12-13): libass je već u ffmpeg-u
// koji montaža koristi, pa nema nove zavisnosti, a svaki frejm je izračunat ovde i uvek isti.
//
// Pet odluka:
//
//   1. **Vreme dolazi iz naracije, ne iz fajla.** Efekat nosi `cue`, reči iz naracije na kojima
//      počinje. Sekunde čita alat iz `timing.json`; ručno upisano vreme bi se razišlo sa glasom
//      čim se naracija ponovo poravna. Reči koje nisu u tom shotu su greška, ne tihi podrazumevani.
//   2. **Dva sloja.** `image` efekti (linija, krug, pin, okrug, natpis na mapi) su nacrtani na
//      slici i zumiraju se sa njom; `screen` efekti (datum, ime, brojač) stoje mirno na ekranu.
//      Linija koja ne prati zum klizi niz kadar i odmah izgleda zalepljena.
//   3. **Pokret se računa po frejmu.** ASS ume samo linearan `\move`; ovde je svaki frejm pokreta
//      svoj red, pa pad ima ubrzanje i mek doskok.
//   4. **Crveno je trag olovke**: linija, krug, pin, podvlačenje, sovjetski deo mape i broj koji ga
//      broji. Slova preko slike su krem. Crvena linija je motiv cele epizode i ne deli boju sa natpisima.
//   5. **Prava linija je prava.** Nema podrhtavanja ni šetnje debljine; rukom crtan je samo krug.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const FONTS_DIR = path.join(HERE, 'fonts');

/** Koordinatni sistem efekata; libass ga sam razvlači na platno veće rezolucije. */
export const PLAY_W = 1920;
export const PLAY_H = 1080;

export const FX_FILE = 'fx.json';

/**
 * Najviše podvučenih natpisa u jednoj epizodi (vlasnik, 13. dec 2026): podvlači se samo ono što je
 * najbitnije u celoj priči, a šesta crta bi značila da nijedna ne znači ništa.
 */
export const MAX_UNDERLINES = 5;

/** Vrsta efekta -> sloj. Zatvoren spisak: nepoznata vrsta je greška u `fx.json`. */
export const FX_KINDS = {
  date: 'screen', name: 'screen', place: 'screen', count: 'screen', quote: 'screen',
  line: 'image', circle: 'image', pin: 'image', area: 'image', label: 'image', typed: 'image', list: 'image', lights: 'image',
};

export const COLORS = { cream: 'F7EEDB', ink: '2B2018', red: 'C8291F', blue: '2C6291', black: '000000', lamp: 'FFF3C4', glow: 'F2A033' };

const FONTS = {
  bold: { file: 'BarlowCondensed-SemiBold.ttf', family: 'Barlow Condensed SemiBold' },
  text: { file: 'BarlowCondensed-Medium.ttf', family: 'Barlow Condensed Medium' },
  type: { file: 'CourierPrime-Bold.ttf', family: 'Courier Prime', bold: true },
};

// ---------------------------------------------------------------- font: širine slova

const fontCache = new Map();

/**
 * Širine i visine slova iz TTF-a. Treba za tri stvari koje ASS ne ume sam: cifre koje padaju
 * jedna po jedna, podvlačenje tačno ispod reči i slog kucan slovo po slovo.
 */
export function loadFont(key) {
  if (fontCache.has(key)) return fontCache.get(key);
  const b = fs.readFileSync(path.join(FONTS_DIR, FONTS[key].file));
  const tables = {};
  for (let i = 0; i < b.readUInt16BE(4); i += 1) {
    const o = 12 + i * 16;
    tables[b.toString('latin1', o, o + 4)] = b.readUInt32BE(o + 8);
  }
  const upem = b.readUInt16BE(tables.head + 18);
  const ascent = b.readUInt16BE(tables['OS/2'] + 74);
  const descent = b.readUInt16BE(tables['OS/2'] + 76);
  const nH = b.readUInt16BE(tables.hhea + 34);

  // cmap format 4 pokriva ceo BMP, a u ovim fontovima postoji uvek.
  let sub = null;
  for (let i = 0; i < b.readUInt16BE(tables.cmap + 2); i += 1) {
    const o = tables.cmap + b.readUInt32BE(tables.cmap + 4 + i * 8 + 4);
    if (b.readUInt16BE(o) === 4) sub = o;
  }
  if (sub === null) throw new Error(`${FONTS[key].file}: nema cmap format 4`);
  const segX2 = b.readUInt16BE(sub + 6);
  const glyph = (code) => {
    for (let i = 0; i < segX2; i += 2) {
      if (code > b.readUInt16BE(sub + 14 + i)) continue;
      const start = b.readUInt16BE(sub + 16 + segX2 + i);
      if (code < start) return 0;
      const delta = b.readUInt16BE(sub + 16 + segX2 * 2 + i);
      const ro = sub + 16 + segX2 * 3 + i;
      const range = b.readUInt16BE(ro);
      if (range === 0) return (code + delta) & 0xffff;
      const g = b.readUInt16BE(ro + range + (code - start) * 2);
      return g === 0 ? 0 : (g + delta) & 0xffff;
    }
    return 0;
  };
  const advance = (ch) => b.readUInt16BE(tables.hmtx + Math.min(glyph(ch.codePointAt(0)), nH - 1) * 4) / upem;
  const font = { key, ...FONTS[key], upem, ascent: ascent / upem, descent: descent / upem, advance, has: (ch) => glyph(ch.codePointAt(0)) !== 0 };
  fontCache.set(key, font);
  return font;
}

/** Širina teksta u pikselima za zadatu veličinu (`em`) i razmak među slovima. */
export function textWidth(font, text, em, spacing = 0) {
  const chars = [...text];
  return chars.reduce((s, c) => s + font.advance(c) * em + spacing, 0) - (chars.length ? spacing : 0);
}

// ---------------------------------------------------------------- vreme iz naracije

const normWord = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');

/**
 * Sekunda od početka shota na kojoj se izgovara `cue`. Više reči se traži kao niz.
 * @param {{shot_id: string, t_in: number, t_out: number}} shot
 * @param {{word: string, start: number}[]} words `timing.json.words`
 */
export function cueTime(shot, words, cue) {
  return cueTimes(shot, words, cue)[0];
}

/**
 * Sekunda svake reči iz `cue`, istim redom. Citat ih pušta na ekran jednu po jednu.
 *
 * `cue` mora da postoji **tačno jednom** u naraciji shota (21. dec 2026, spec scena §3.2 pravilo 3).
 * Prvo poklapanje od dva je tiha greška: efekat padne na reč koju autor nije mislio, a ništa ne
 * pukne. Rešenje je duži `cue`. Na berlin-wall je svih 149 `cue`-ova bilo jedinstveno, pa pravilo
 * ne lomi nijednu gotovu epizodu.
 */
export function cueTimes(shot, words, cue) {
  const inShot = words.filter((w) => w.start >= shot.t_in - 0.06 && w.start < shot.t_out - 0.02);
  const want = String(cue).split(/\s+/).map(normWord).filter(Boolean);
  const hits = [];
  for (let i = 0; i + want.length <= inShot.length; i += 1) {
    if (want.every((w, j) => normWord(inShot[i + j].word) === w)) hits.push(i);
  }
  if (hits.length > 1) {
    throw new Error(`shot ${shot.shot_id}: cue "${cue}" se javlja ${hits.length} puta u naraciji tog shota — produži cue da bude jedinstven`);
  }
  if (hits.length === 1) return want.map((_, j) => Math.max(0, inShot[hits[0] + j].start - shot.t_in));
  throw new Error(`shot ${shot.shot_id}: cue "${cue}" nije u naraciji tog shota ("${inShot.map((w) => w.word).join(' ')}")`);
}

/**
 * Sekunda svake reči teksta, istim redom kao `text.split(/\s+/)` (tako ga citat deli na ekranu).
 *
 * Znak bez slova i broja (crtica, tri tačke) nije izgovoren, pa ga `cueTimes` preskače; ovde ide sa
 * prethodnom rečju, a kad je prvi, sa sledećom. Bez toga je niz vremena kraći od reči na ekranu:
 * crtica uzme vreme sledeće reči, a poslednja reč ne dobije nijedno i nikad ne izađe (review faze 1
 * scena, 22. dec 2026).
 */
export function tokenTimes(shot, words, text) {
  const spoken = cueTimes(shot, words, text);
  let k = -1;
  return String(text).split(/\s+/).filter(Boolean).map((tok) => {
    if (normWord(tok)) k += 1;
    return spoken[Math.max(0, k)];
  });
}

// ---------------------------------------------------------------- krive

const clamp01 = (t) => Math.min(1, Math.max(0, t));
export const easeOut = (t) => 1 - (1 - clamp01(t)) ** 3;
export const easeInOut = (t) => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(t));
/** Pad: ubrzava, pređe cilj za malo i vrati se. */
export const easeDrop = (t) => {
  const x = clamp01(t);
  if (x < 0.62) return (x / 0.62) ** 2;
  const y = (x - 0.62) / 0.38;
  return 1 + 0.07 * Math.sin(Math.PI * y) * (1 - y * 0.35);
};

// ---------------------------------------------------------------- ASS osnove

const bgr = (hex) => `&H${hex.slice(4, 6)}${hex.slice(2, 4)}${hex.slice(0, 2)}&`;
const alphaTag = (opacity) => `&H${Math.round((1 - clamp01(opacity)) * 255).toString(16).toUpperCase().padStart(2, '0')}&`;
const r1 = (v) => Math.round(v * 10) / 10;
const escText = (s) => String(s).replace(/\\/g, '\\\\').replace(/\{/g, '\\{').replace(/\}/g, '\\}');

/** Vreme u ASS obliku, pola frejma ranije: zaokruživanje na stotinke tako nikad ne promaši frejm. */
export function assTime(frame, fps) {
  const t = Math.max(0, (frame - 0.5) / fps);
  const cs = Math.round(t * 100);
  const h = Math.floor(cs / 360000);
  const m = Math.floor(cs / 6000) % 60;
  const s = Math.floor(cs / 100) % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
}

/** Skuplja redove jednog sloja. `frames` je dužina shota; posle nje nema šta da se crta. */
export class Track {
  constructor(fps, frames) {
    this.fps = fps;
    this.frames = frames;
    this.lines = [];
  }

  /** Red od frejma `a` do `b` (bez `b`). Bez `b` traje do kraja shota. */
  put(layer, a, b, body) {
    const from = Math.max(0, Math.round(a));
    const to = Math.min(this.frames + 2, Math.round(b ?? this.frames + 2));
    if (to <= from) return;
    this.lines.push(`Dialogue: ${layer},${assTime(from, this.fps)},${assTime(to, this.fps)},D,,0,0,0,,${body}`);
  }

  /** `n` frejmova pokreta, pa poslednje stanje do `end`. `f(p)` dobija napredak 0…1. */
  move(layer, a, n, f, end = null) {
    const start = Math.round(a);
    for (let i = 0; i < n; i += 1) this.put(layer, start + i, start + i + 1, f((i + 1) / (n + 1)));
    this.put(layer, start + n, end, f(1));
  }

  text() {
    return [
      '[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${PLAY_W}`, `PlayResY: ${PLAY_H}`,
      'WrapStyle: 2', 'ScaledBorderAndShadow: yes', 'YCbCr Matrix: None', '',
      '[V4+ Styles]',
      'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
      'Style: D,Barlow Condensed SemiBold,60,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1', '',
      '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
      ...this.lines, '',
    ].join('\n');
  }
}

/** Tekst sa osnovnom linijom na `y`: libass meri \fs kao uspon + spust, pa se preračunava iz fonta. */
export function glyphs({ font, em, x, y, text, color, opacity = 1, spacing = 0, extra = '', rotate = 0 }) {
  const f = loadFont(font);
  const top = y - f.ascent * em;
  const org = rotate ? `\\org(${r1(x)},${r1(y)})\\frz${-rotate}` : '';
  return `{\\an7\\pos(${r1(x)},${r1(top)})${org}\\fn${f.family}\\b${f.bold ? 1 : 0}\\fs${r1(em * (f.ascent + f.descent))}\\fsp${r1(spacing)}` +
    `\\c${bgr(color)}\\alpha${alphaTag(opacity)}${extra}}${escText(text)}`;
}

/** Slova sa mekom senkom ispod. Senka je zaseban red, jer zamućenje važi za ceo red. */
function shadowed(track, layer, when, spec) {
  const halo = spec.halo ?? COLORS.black;
  const strength = spec.strength ?? 0.62;
  const draw = (over) => ({ ...spec, ...over });
  when(layer, (p) => {
    const s = spec.at(p);
    return glyphs(draw({
      ...s, color: halo, opacity: (s.opacity ?? 1) * strength,
      extra: `\\3c${bgr(halo)}\\bord${r1(spec.em * 0.06)}\\blur${r1(spec.em * 0.11)}${s.extra ?? ''}`,
    }));
  });
  when(layer + 1, (p) => {
    const s = spec.at(p);
    return glyphs(draw({ ...s, extra: s.extra ?? '' }));
  });
}

/** Crtež u pikselima kadra. `\p4` deli koordinate sa 8, pa je tačnost osmina piksela. */
const shape = (d, color, opacity = 1, extra = '') =>
  `{\\an7\\pos(0,0)\\bord0\\shad0\\c${bgr(color)}\\alpha${alphaTag(opacity)}${extra}\\p4}${d}`;
const q8 = (v) => Math.round(v * 8);

/**
 * Zatamnjenje ispod slova, da krem natpis bude čitljiv i na svetlom nebu. Tri koncentrične elipse
 * umesto jednog pravougaonika: jedna zamućena ploča je na svetlom nebu izgledala kao mrlja.
 */
function scrim(track, a, { x, y, w, h, opacity = 0.42 }) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  for (const k of [1.25, 0.95, 0.65]) {
    track.move(0, a, 8, (p) => shape(disc(cx, cy, (w / 2) * k * 1.15, (h / 2) * k * 1.2), COLORS.black, (opacity / 2.6) * easeOut(p), '\\blur70'));
  }
}

// ---------------------------------------------------------------- linija koja se crta

export const polyLength = (pts) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);

/** Početni deo linije dužine `len`. */
export function cutLine(pts, len) {
  const out = [pts[0]];
  let left = len;
  for (let i = 1; i < pts.length; i += 1) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (d >= left) {
      const t = d === 0 ? 0 : left / d;
      out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]);
      return out;
    }
    left -= d;
    out.push(pts[i]);
  }
  return out;
}

/** Ravnomerne tačke na `step` px, uz sačuvane uglove; nosilac debljine koja raste ka gledaocu. */
function resample(pts, step) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i += 1) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 1; k <= n; k += 1) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  return out;
}

/**
 * Debela linija kao popunjen oblik: četvorougao po odsečku i krug na svakom prelomu, svi iste
 * orijentacije, pa preklopljeni delovi ostaju jedan oblik bez rupa.
 * @param {number[][]} pts već podeljena linija u pikselima
 * @param {(i: number) => number} widthAt debljina u pikselima na tački `i`
 */
export function ribbon(pts, widthAt) {
  let d = '';
  const half = (i) => widthAt(i) / 2;
  for (let i = 0; i < pts.length; i += 1) {
    const [x, y] = pts[i];
    const r = half(i);
    for (let k = 0; k < 8; k += 1) {
      const a = (k / 8) * Math.PI * 2;
      d += `${k === 0 ? 'm' : k === 1 ? 'l' : ''} ${q8(x + Math.cos(a) * r)} ${q8(y + Math.sin(a) * r)} `;
    }
    if (i === 0) continue;
    const [px, py] = pts[i - 1];
    const len = Math.hypot(x - px, y - py);
    if (len < 1e-6) continue;
    const nx = -(y - py) / len;
    const ny = (x - px) / len;
    const rp = half(i - 1);
    d += `m ${q8(px - nx * rp)} ${q8(py - ny * rp)} l ${q8(x - nx * r)} ${q8(y - ny * r)} ` +
      `${q8(x + nx * r)} ${q8(y + ny * r)} ${q8(px + nx * rp)} ${q8(py + ny * rp)} `;
  }
  return d.replace(/\s+/g, ' ').trim();
}

/**
 * Linija ide tačno kroz zadate tačke i bez ikakvog šuma. Do 13. dec 2026 je podrhtavala (1,1 px) i
 * menjala debljinu (±10%) da liči na olovku, a u videu je to izgledalo kao kriva, krzava linija
 * (vlasnik, berlin-wall 08 i 16). Prava linija se zato zadaje sa **dve** tačke; svaka tačka između
 * je skretanje, pa i greška od par piksela na njoj lomi liniju.
 */
function drawLine(track, a, n, pts, { width = 9, color = COLORS.red, opacity = 0.94, layer = 10 } = {}) {
  const dense = resample(pts, Math.max(6, polyLength(pts) / 260));
  const total = polyLength(dense);
  // `width: [4, 16]` je linija u perspektivi: tanka na početku, debela na kraju.
  const [w0, w1] = Array.isArray(width) ? width : [width, width];
  const widthAt = (i) => w0 + ((w1 - w0) * Math.min(i, dense.length - 1)) / Math.max(1, dense.length - 1);
  track.move(layer, a, n, (p) => {
    const cut = p >= 1 ? dense : cutLine(dense, Math.max(1, total * easeInOut(p)));
    return shape(ribbon(cut, widthAt), color, opacity);
  });
}

/** Vrste koje umeju `underline`: natpis koji imenuje događaj, dan, osobu ili mesto. */
const UNDERLINE_KINDS = ['date', 'name', 'place', 'typed'];
/** Deblje od linija na slici (8–9 px): podvučeno je najvažnije u epizodi i mora da se vidi na telefonu. */
const UNDERLINE_W = 16;
const UNDERLINE_S = 0.45;

/** Crvena crta ispod natpisa, sleva nadesno. Kreće kad natpis stigne (`at`), ili na `line_cue`. */
function underline(track, fx, at, fps, x1, x2, y) {
  const start = fx.lineAt ?? at;
  const n = Math.round(UNDERLINE_S * fps);
  if (start + n > track.frames) throw new Error(`podvlačenje ne staje do kraja shota (kreće na ${(start / fps).toFixed(2)}s od ${(track.frames / fps).toFixed(2)}s)`);
  drawLine(track, start, n, [[x1, y], [x2, y]], { width: fx.width ?? UNDERLINE_W, layer: 28 });
}

// ---------------------------------------------------------------- vrste efekata

const POS = { 'upper-left': [96, 'top'], 'lower-left': [96, 'bottom'], 'upper-right': [1824, 'top'], 'lower-right': [1824, 'bottom'] };
const placeOf = (fx, fallback) => {
  const pos = fx.pos ?? fallback;
  if (!POS[pos]) throw new Error(`nepoznat pos "${pos}" (${Object.keys(POS).join(', ')})`);
  return { x: POS[pos][0], right: pos.endsWith('right'), bottom: pos.startsWith('lower') };
};

const px = ([x, y]) => [x * PLAY_W, y * PLAY_H];

/**
 * Datum: gornji red (dan i mesec) se otkrije, a cifre godine padaju jedna po jedna. Sa gornjim
 * redom cifre izlaze ispod njega (`\clip`), inače bi u padu prešle preko slova.
 * `top` sme da izostane (`DATE: 1961`).
 */
function fxDate(track, fx, at, fps) {
  const { x, right, bottom } = placeOf(fx, 'upper-left');
  const em = 190;
  const font = loadFont('bold');
  const width = textWidth(font, fx.year, em, 2);
  const topW = fx.top ? textWidth(font, fx.top, 66, 5) : 0;
  const left = right ? x - Math.max(width, topW) : x;
  const base = (bottom ? 900 : 300) - (fx.top ? 0 : 40);
  scrim(track, Math.min(at, fx.yearAt ?? at), { x: left - 70, y: base - 250, w: Math.max(width, topW) + 140, h: 310 });
  if (fx.top) {
    shadowed(track, 20, (l, f) => track.move(l, at, 9, f), {
      font: 'bold', em: 66, y: base - 168, text: fx.top, spacing: 5, color: COLORS.cream,
      at: (p) => ({ x: left + 4 - 34 * (1 - easeOut(p)), opacity: easeOut(p) }),
    });
  }
  const fall = fx.top ? 190 : 330;
  const clip = fx.top ? `\\clip(0,${r1(base - 158)},${PLAY_W},${PLAY_H})` : '';
  let cx = left;
  [...fx.year].forEach((ch, i) => {
    const start = (fx.yearAt ?? at) + i * 2;
    const at0 = cx;
    shadowed(track, 22, (l, f) => track.move(l, start, 11, f), {
      font: 'bold', em, text: ch, color: COLORS.cream,
      at: (p) => ({ x: at0, y: base - fall * (1 - easeDrop(p)), opacity: clamp01(p * 3), extra: clip }),
    });
    cx += font.advance(ch) * em + 2;
  });
  if (fx.underline) underline(track, fx, (fx.yearAt ?? at) + (fx.year.length - 1) * 2 + 11, fps, left, left + Math.max(width, topW), base + 40);
}

/** Ime osobe sa kratkom funkcijom ispod. Ulazi sleva, uz uspravnu krem crtu. */
function fxName(track, fx, at, fps) {
  const { x, right, bottom } = placeOf(fx, 'lower-left');
  const em = fx.size ?? 92;
  const font = loadFont('bold');
  const w = Math.max(textWidth(font, fx.text, em, 3), fx.sub ? textWidth(loadFont('text'), fx.sub, 50, 1) : 0);
  const left = (right ? x - w : x) + 26;
  const base = bottom ? 872 : 210;
  // Crta stoji između imena i funkcije, pa se funkcija spušta za njenu visinu.
  const gap = fx.underline ? 34 : 0;
  scrim(track, at, { x: left - 100, y: base - 130, w: w + 190, h: (fx.sub ? 250 : 190) + gap, opacity: 0.5 });
  // Crta prati visinu slova: za veći slog (vreme „2:30 A.M.", size 130) bi od 84 px bila kraća od reči.
  const cap = Math.round(em * 0.78);
  const h = (fx.sub ? cap + 80 : cap + 12) + gap;
  track.move(21, at, 8, (p) => {
    const y1 = base - cap;
    const y2 = y1 + h * easeOut(p);
    return shape(`m ${q8(left - 26)} ${q8(y1)} l ${q8(left - 19)} ${q8(y1)} ${q8(left - 19)} ${q8(y2)} ${q8(left - 26)} ${q8(y2)}`, COLORS.cream, 0.95);
  });
  shadowed(track, 22, (l, f) => track.move(l, at + 2, 10, f), {
    font: 'bold', em, y: base, text: fx.text, spacing: 3, color: COLORS.cream,
    at: (p) => ({ x: left - 46 * (1 - easeOut(p)), opacity: easeOut(p) }),
  });
  if (fx.sub) {
    shadowed(track, 24, (l, f) => track.move(l, at + 7, 10, f), {
      font: 'text', em: 50, y: base + 64 + gap, text: fx.sub, spacing: 1, color: COLORS.cream,
      at: (p) => ({ x: left - 30 * (1 - easeOut(p)), opacity: 0.94 * easeOut(p) }),
    });
  }
  if (fx.underline) underline(track, fx, at + 12, fps, left, left + textWidth(font, fx.text, em, 3), base + 32);
}

/** Oblik pina sa vrhom u (x, y) i visinom `h`. */
export function pinShape(x, y, h) {
  const r = h * 0.34;
  const cy = y - h + r;
  const k = 0.5523 * r;
  const P = (a, b) => `${q8(a)} ${q8(b)}`;
  return `m ${P(x, y)} b ${P(x - r * 0.25, y - h * 0.3)} ${P(x - r, cy + r * 0.8)} ${P(x - r, cy)} ` +
    `b ${P(x - r, cy - k)} ${P(x - k, cy - r)} ${P(x, cy - r)} b ${P(x + k, cy - r)} ${P(x + r, cy - k)} ${P(x + r, cy)} ` +
    `b ${P(x + r, cy + r * 0.8)} ${P(x + r * 0.25, y - h * 0.3)} ${P(x, y)}`;
}

function disc(x, y, rx, ry = rx) {
  let d = '';
  for (let k = 0; k < 28; k += 1) {
    const a = (k / 28) * Math.PI * 2;
    d += `${k === 0 ? 'm' : k === 1 ? 'l' : ''} ${q8(x + Math.cos(a) * rx)} ${q8(y + Math.sin(a) * ry)} `;
  }
  return d.trim();
}

function drawPin(track, layer, at, x, y, h) {
  track.move(layer, at, 10, (p) => shape(disc(x, y, h * 0.2 * easeDrop(p), h * 0.07 * easeDrop(p)), COLORS.black, 0.4 * clamp01(p * 1.5), '\\blur4'));
  const lift = (p) => 190 * (1 - easeDrop(p));
  track.move(layer + 1, at, 10, (p) => shape(pinShape(x, y - lift(p), h), COLORS.red, clamp01(p * 3)));
  track.move(layer + 2, at, 10, (p) => shape(disc(x, y - lift(p) - h + h * 0.34, h * 0.13), COLORS.cream, clamp01(p * 3)));
}

/** Mesto radnje na ekranu: pin i ime mesta, ispod datuma kad ih ima oba (`row: 2`). */
function fxPlace(track, fx, at, fps) {
  const { x, right, bottom } = placeOf(fx, 'upper-left');
  const em = 72;
  const w = textWidth(loadFont('bold'), fx.text, em, 4) + 66;
  const left = right ? x - w : x;
  const base = (bottom ? 900 : 190) + (fx.row === 2 ? 220 : 0);
  scrim(track, at, { x: left - 60, y: base - 100, w: w + 120, h: 140, opacity: 0.4 });
  drawPin(track, 21, at, left + 24, base + 6, 78);
  shadowed(track, 24, (l, f) => track.move(l, at + 5, 10, f), {
    font: 'bold', em, y: base, text: fx.text, spacing: 4, color: COLORS.cream,
    at: (p) => ({ x: left + 66 - 30 * (1 - easeOut(p)), opacity: easeOut(p) }),
  });
  if (fx.underline) underline(track, fx, at + 15, fps, left + 66, left + w, base + 32);
}

/** Broj koji se odbroji od `from` do `to` i ostane; `sub` je reč pored njega. */
function fxCount(track, fx, at, fps) {
  const { x, right, bottom } = placeOf(fx, 'lower-left');
  const em = fx.size ?? 170;
  const font = loadFont('bold');
  const fmt = (v) => `${fx.prefix ?? ''}${Math.round(v).toLocaleString('en-US')}${fx.suffix ?? ''}`;
  const numW = textWidth(font, fmt(fx.to), em, 2);
  const subW = fx.sub ? textWidth(loadFont('text'), fx.sub, 54, 2) : 0;
  const left = right ? x - Math.max(numW, subW) : x;
  const base = (bottom ? 880 : 250) + (fx.dy ?? 0);
  const color = COLORS[fx.color ?? 'cream'];
  // `to_cue`: početni broj stoji dok ga naracija ne promeni („eighty-one … only twelve"), pa tek onda broji.
  const hold = fx.toAt === undefined ? 0 : Math.max(0, fx.toAt - at);
  const run = Math.max(2, Math.round((fx.dur ?? 1) * fps));
  const n = hold + run;
  const step = (p) => clamp01((p * (n + 1) - hold) / (run + 1));
  if (fx.scrim !== false) scrim(track, at, { x: left - 70, y: base - 170, w: Math.max(numW, subW) + 140, h: 270, opacity: 0.45 });
  shadowed(track, 22, (l, f) => track.move(l, at, n, f), {
    font: 'bold', em, y: base, spacing: 2, color, halo: fx.halo ? COLORS[fx.halo] : COLORS.black,
    at: (p) => {
      const text = fmt(fx.from + (fx.to - fx.from) * easeOut(step(p)));
      return { text, x: right ? x - textWidth(font, text, em, 2) : left, opacity: clamp01(p * n / 5) };
    },
  });
  if (fx.sub) {
    shadowed(track, 24, (l, f) => track.move(l, at + 4, 10, f), {
      font: 'text', em: 54, y: base + 62, text: fx.sub, spacing: 2, color, halo: fx.halo ? COLORS[fx.halo] : COLORS.black,
      at: (p) => ({ x: left + 4, opacity: easeOut(p) }),
    });
  }
}

/**
 * Citat: svaka reč izlazi kad je izgovorena, pa oko i uho čitaju isto. Reči moraju da budu niz iz
 * naracije tog shota, jer natpis između navodnika ne sme da kaže ništa što glas nije rekao. Red se prelama
 * samo na `\n`. `marks: false` je za natpis koji nije ničiji citat (naslov vesti, ime pojasa).
 */
function fxQuote(track, fx, times, fps) {
  const { x, right, bottom } = placeOf(fx, 'lower-left');
  const em = fx.size ?? 84;
  const font = loadFont('bold');
  const gap = textWidth(font, ' ', em) + 2;
  const marks = fx.marks !== false;
  const rows = fx.text.split('\n').map((r) => r.split(/\s+/).filter(Boolean));
  if (marks) {
    rows[0][0] = `“${rows[0][0]}`;
    const last = rows.at(-1);
    last.push(`${last.pop()}”`);
  }
  const wide = (r) => r.reduce((s, w) => s + textWidth(font, w, em, 2) + gap, -gap);
  const w = Math.max(...rows.map(wide));
  const lead = em * 1.06;
  const left = right ? x - w : x;
  const first = (bottom ? 930 - lead * (rows.length - 1) : 170) + (fx.dy ?? 0);
  const at = Math.round(times[0] * fps);
  const color = COLORS[fx.color ?? 'cream'];
  const halo = fx.halo ? COLORS[fx.halo] : COLORS.black;
  if (fx.scrim !== false) scrim(track, at, { x: left - 80, y: first - em * 1.25, w: w + 160, h: lead * rows.length + em * 0.7, opacity: 0.5 });
  let i = 0;
  rows.forEach((row, r) => {
    let cx = left;
    for (const word of row) {
      const x0 = cx;
      shadowed(track, 24, (l, f) => track.move(l, Math.round(times[i] * fps), 6, f), {
        font: 'bold', em, text: word, spacing: 2, color, halo,
        at: (p) => ({ x: x0, y: first + r * lead + 16 * (1 - easeOut(p)), opacity: easeOut(p) }),
      });
      cx += textWidth(font, word, em, 2) + gap;
      i += 1;
    }
  });
}

/** `n` tačaka ravnomerno po dužini linije, sa oba kraja. */
export function alongLine(pts, n) {
  const scaled = pts.map(px);
  const total = polyLength(scaled);
  return Array.from({ length: n }, (_, i) => cutLine(scaled, (total * i) / Math.max(1, n - 1)).at(-1)).map(([x, y]) => [x / PLAY_W, y / PLAY_H]);
}

/**
 * Svetla na mapi: upale se redom (`every` sekundi) i, ako postoji `off_cue`, redom se ugase za
 * `off_dur`. Mapa 43 ih gasi, mapa 139 ih pali na istim mestima.
 */
function fxLights(track, fx, at, fps) {
  if (fx.only && fx.except) throw new Error('"only" i "except" ne idu zajedno');
  for (const i of fx.only ?? fx.except ?? []) if (!fx.at[i]) throw new Error(`svetlo ${i} ne postoji (0–${fx.at.length - 1})`);
  const pts = fx.only ? fx.only.map((i) => fx.at[i]) : fx.at.filter((_, i) => !fx.except?.includes(i));
  const r = fx.size ?? 7;
  pts.forEach((p0, i) => {
    const [x, y] = px(p0);
    const on = at + Math.round((fx.every ?? 0) * fps * i);
    const off = fx.offAt === undefined ? null : fx.offAt + Math.round(((fx.off_dur ?? 0.8) * fps * i) / Math.max(1, pts.length - 1));
    const glow = (k, o) => shape(disc(x, y, r * 2.6 * k), COLORS.glow, 0.62 * o, `\\blur${r1(r)}`);
    const rim = (o) => shape(disc(x, y, r * 1.28), COLORS.ink, 0.85 * o);
    const core = (o) => shape(disc(x, y, r), COLORS.lamp, o);
    for (const [layer, f] of [[12, (p) => glow(0.6 + 0.4 * easeDrop(p), clamp01(p * 2))], [13, (p) => rim(clamp01(p * 2))], [14, (p) => core(clamp01(p * 2))]]) {
      track.move(layer, on, 7, f, off);
      if (off !== null) track.move(layer, off, 5, (p) => f(1 - p), off + 5);
    }
  });
}

/** Krug nacrtan rukom: malo više od punog kruga, poluprečnik se usput razlikuje. */
export function handCircle(cx, cy, rx, ry) {
  const pts = [];
  const turn = Math.PI * 2 * 1.07;
  for (let i = 0; i <= 64; i += 1) {
    const t = i / 64;
    const a = -2.1 + turn * t;
    const k = 1 + 0.05 * Math.sin(a * 1.3) + 0.07 * (t - 0.5);
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  return pts;
}

/** Natpis na mapi: mastilo na papiru, zumira se sa mapom. */
function fxLabel(track, fx, at) {
  const em = fx.size ?? 54;
  const font = fx.font ?? 'bold';
  const spacing = fx.spacing ?? 4;
  const [x, y] = px(fx.at);
  fx.text.split('\n').forEach((line, i) => {
    const w = textWidth(loadFont(font), line, em, spacing);
    shadowed(track, 14, (l, f) => track.move(l, at, 9, f), {
      font, em, y: y + i * em * 0.98 + em * 0.35, text: line, spacing, color: COLORS[fx.color ?? 'ink'],
      halo: COLORS[fx.halo ?? 'cream'], strength: 0.8, rotate: fx.rotate ?? 0,
      at: (p) => ({ x: x - w / 2, opacity: easeOut(p) }),
    });
  });
}

/** Tekst kucan mašinom na papiru u slici; `underline` ga na kraju podvuče crveno. */
function fxTyped(track, fx, at, fps) {
  const em = fx.size ?? 60;
  const [x, y] = px(fx.at);
  const chars = [...fx.text];
  const n = Math.max(1, Math.round((fx.dur ?? chars.length * 0.045) * fps));
  const rotate = fx.rotate ?? 0;
  const ink = COLORS[fx.color ?? 'ink'];
  for (let i = 0; i < n; i += 1) {
    track.put(12, at + i, at + i + 1, glyphs({ font: 'type', em, x, y, text: chars.slice(0, Math.ceil(((i + 1) / n) * chars.length)).join(''), color: ink, opacity: 0.9, rotate, extra: '\\blur0.6' }));
  }
  track.put(12, at + n, null, glyphs({ font: 'type', em, x, y, text: fx.text, color: ink, opacity: 0.9, rotate, extra: '\\blur0.6' }));
  if (!fx.underline) return;
  const w = textWidth(loadFont('type'), fx.text, em);
  const rad = (rotate * Math.PI) / 180;
  const turn = ([dx, dy]) => [x + dx * Math.cos(rad) - dy * Math.sin(rad), y + dx * Math.sin(rad) + dy * Math.cos(rad)];
  const dy = em * 0.3;
  // Na papiru u slici crta je tanja nego ispod velikog natpisa: prati slog, ne kadar.
  drawLine(track, fx.lineAt ?? at + n, Math.round(UNDERLINE_S * fps), [turn([-em * 0.12, dy]), turn([w + em * 0.12, dy])], { width: fx.width ?? 11, layer: 13 });
}

/** Spisak kucan red po red, od `at` nadole sa korakom `step` (udeo visine). */
function fxList(track, fx, at, fps) {
  const gap = Math.max(1, Math.round((fx.every ?? 0.2) * fps));
  fx.lines.forEach((text, i) => {
    const [dx, dy] = fx.step;
    fxTyped(track, { ...fx, text, underline: false, dur: (fx.every ?? 0.2) * 0.9, at: [fx.at[0] + dx * i, fx.at[1] + dy * i] }, at + i * gap, fps);
  });
}

function fxArea(track, fx, at) {
  const d = fx.rings.map((ring) => ring.map(px)
    .map(([x, y], i) => `${i === 0 ? 'm' : i === 1 ? 'l' : ''} ${q8(x)} ${q8(y)}`).join(' ')).join(' ').replace(/\s+/g, ' ').trim();
  track.move(5, at, 9, (p) => shape(d, COLORS[fx.color ?? 'red'], (fx.opacity ?? 0.5) * easeOut(p)));
}

// ---------------------------------------------------------------- fx.json

/** Učitava geometriju mape (`tools/map.mjs`) i menja `geo: "15#Pankow"` pravim koordinatama. */
function resolveGeo(fx, dir, cache) {
  if (!fx.geo) return fx;
  const [map, name] = fx.geo.split('#');
  if (!cache.has(map)) {
    const file = path.join(dir, 'map', `${map}.geo.json`);
    if (!fs.existsSync(file)) throw new Error(`geo "${fx.geo}": nema ${map}.geo.json (pusti tools/map.mjs)`);
    cache.set(map, JSON.parse(fs.readFileSync(file, 'utf8')));
  }
  const g = cache.get(map);
  if (fx.kind === 'area' && g.areas[name]) return { ...fx, rings: g.areas[name].rings };
  if (fx.kind === 'line' && g.lines[name]) return { ...fx, points: g.lines[name][0] };
  if (fx.kind === 'lights' && g.lines[name]) return { ...fx, at: alongLine(g.lines[name][0], fx.n ?? 2) };
  if (g.points[name]) return { ...fx, at: g.points[name] };
  if (g.areas[name]) return { ...fx, at: g.areas[name].center };
  throw new Error(`geo "${fx.geo}": nema "${name}" u mapi ${map}`);
}

const REQUIRED = {
  date: ['year'], name: ['text'], place: ['text'], count: ['from', 'to'], line: ['points'], circle: ['at', 'rx', 'ry'],
  pin: ['at'], area: ['rings'], label: ['at', 'text'], typed: ['at', 'text'], list: ['at', 'lines', 'step'],
  quote: ['text'], lights: ['at'],
};

/**
 * Efekti jednog shota -> ASS tekst po sloju (`null` kad sloj nema ništa).
 * @param {object[]} list `fx.json.shots[<id>]`
 * @param {{shot_id: string, t_in: number, t_out: number}} shot
 * @param {{words: object[], fps: number, frames: number, dir?: string}} opts
 * @returns {{image: string|null, screen: string|null}}
 */
export function renderShotFx(list, shot, { words, fps, frames, dir = '.' }) {
  const tracks = { image: new Track(fps, frames), screen: new Track(fps, frames) };
  const geo = new Map();
  list.forEach((raw, i) => {
    const where = `shot ${shot.shot_id}, efekat ${i + 1}`;
    if (!FX_KINDS[raw.kind]) throw new Error(`${where}: nepoznata vrsta "${raw.kind}" (${Object.keys(FX_KINDS).join(', ')})`);
    const quote = raw.kind === 'quote';
    if (quote && (raw.cue !== undefined || raw.start !== undefined)) throw new Error(`${where}: citat nema "cue" ni "start", vreme mu daju njegove reči`);
    if (!quote && (raw.cue === undefined) === (raw.start === undefined)) throw new Error(`${where}: treba tačno jedno od "cue" (reč iz naracije) i "start" (0 = početak shota)`);
    const fx = { ...resolveGeo(raw, dir, geo) };
    const missing = REQUIRED[fx.kind].filter((k) => fx[k] === undefined);
    if (missing.length) throw new Error(`${where} (${fx.kind}): nedostaje ${missing.join(', ')}`);
    const frameOf = (cue) => Math.round(cueTime(shot, words, cue) * fps);
    let times = null;
    if (quote) {
      try { times = tokenTimes(shot, words, fx.text); } catch (err) { throw new Error(`${where} (quote): ${err.message}`); }
    }
    const at = quote ? Math.round(times[0] * fps) : Math.round((fx.cue !== undefined ? cueTime(shot, words, fx.cue) : fx.start) * fps + (fx.delay ?? 0) * fps);
    if (at >= frames - 4) throw new Error(`${where}: počinje na samom kraju shota (${(at / fps).toFixed(2)}s)`);
    const track = tracks[FX_KINDS[fx.kind]];
    const n = (d) => Math.max(2, Math.round(d * fps));
    if (fx.underline && !UNDERLINE_KINDS.includes(fx.kind)) throw new Error(`${where} (${fx.kind}): "underline" umeju samo ${UNDERLINE_KINDS.join(', ')}`);
    if (fx.year_cue) fx.yearAt = frameOf(fx.year_cue);
    if (fx.line_cue) fx.lineAt = frameOf(fx.line_cue);
    if (fx.to_cue) fx.toAt = frameOf(fx.to_cue);
    if (fx.off_cue) fx.offAt = frameOf(fx.off_cue);

    try {
      if (fx.kind === 'date') fxDate(track, fx, at, fps);
      else if (fx.kind === 'name') fxName(track, fx, at, fps);
      else if (fx.kind === 'place') fxPlace(track, fx, at, fps);
      else if (fx.kind === 'count') fxCount(track, fx, at, fps);
      else if (fx.kind === 'quote') fxQuote(track, fx, times, fps);
      else if (fx.kind === 'lights') fxLights(track, fx, at, fps);
      else if (fx.kind === 'label') fxLabel(track, fx, at);
      else if (fx.kind === 'typed') fxTyped(track, fx, at, fps);
      else if (fx.kind === 'list') fxList(track, fx, at, fps);
      else if (fx.kind === 'area') fxArea(track, fx, at);
      else if (fx.kind === 'pin') drawPin(track, 16, at, ...px(fx.at), fx.size ?? 90);
      else if (fx.kind === 'line') drawLine(track, at, n(fx.dur ?? 1.2), fx.points.map(px), { width: fx.width ?? 9 });
      else if (fx.kind === 'circle') {
        const [cx, cy] = px(fx.at);
        drawLine(track, at, n(fx.dur ?? 0.7), handCircle(cx, cy, fx.rx * PLAY_W, fx.ry * PLAY_W), { width: fx.width ?? 8, layer: 11 });
      }
    } catch (err) {
      throw new Error(`${where}: ${err.message}`);
    }
  });
  const out = (t) => (t.lines.length ? t.text() : null);
  return { image: out(tracks.image), screen: out(tracks.screen) };
}

/** `fx.json` epizode, ili `null` kad ga nema. */
export function loadFx(dir) {
  const file = path.join(dir, FX_FILE);
  if (!fs.existsSync(file)) return null;
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (doc.schema_version !== 1 || typeof doc.shots !== 'object' || doc.shots === null) {
    throw new Error(`${file}: očekuje se { "schema_version": 1, "shots": { "01": [...] } }`);
  }
  return doc;
}

// ---------------------------------------------------------------- spoj sa montažom

/**
 * Računa efekte za svaki segment i lepi ih na njega (`seg.fx`). Skuplja **sve** greške, kao i
 * `validate` u montaži: pogrešan `cue` u jednom shotu ne sme da sakrije ostale.
 * @param {object[]} units `renderUnits(plan)`
 * @param {object} doc `loadFx`
 * @param {{dir: string, shots: object[], allIds: string[], fps: number, words?: object[]}} opts
 *   `allIds` su svi shotovi epizode: uzorak preskače efekte kasnijih shotova, a nepostojeći javlja.
 * @returns {{count: number, problems: string[]}}
 */
export function attachFx(units, doc, { dir, shots, allIds, fps, words = null }) {
  const problems = [];
  let count = 0;
  const all = words ?? JSON.parse(fs.readFileSync(path.join(dir, 'timing.json'), 'utf8')).words;
  const underlined = Object.values(doc.shots).flat().filter((fx) => fx.underline).length;
  if (underlined > MAX_UNDERLINES) problems.push(`fx.json: ${underlined} podvlačenja u epizodi, a sme najviše ${MAX_UNDERLINES}; ostavi samo najvažnije događaje, godine i mesta`);
  for (const [id, list] of Object.entries(doc.shots)) {
    if (!allIds.includes(id)) { problems.push(`fx.json: shot ${id} ne postoji`); continue; }
    const shot = shots.find((s) => s.shot_id === id);
    const seg = units.find((u) => u.id === id);
    if (!shot || !seg || !list.length) continue;
    if (seg.mode !== 'still') { problems.push(`fx.json: shot ${id} nije still kadar, a efekti rade samo preko slike`); continue; }
    try {
      seg.fx = renderShotFx(list, shot, { words: all, fps, frames: seg.frames, dir });
      count += 1;
    } catch (err) {
      problems.push(`fx.json: ${err.message}`);
    }
  }
  return { count, problems };
}

/** Otisak efekata za keš segmenta; promenjen tekst ili vreme traži nov render. */
export const fxHash = (fx) => createHash('sha1').update(`${fx.image ?? ''}\n--\n${fx.screen ?? ''}`).digest('hex').slice(0, 16);

/** ASS fajlovi jednog shota na disk; vraća apsolutne putanje za filter. */
export function writeFx(fx, dir, id) {
  fs.mkdirSync(dir, { recursive: true });
  const put = (name) => {
    if (!fx[name]) return null;
    const file = path.resolve(dir, `${id}.${name}.ass`);
    fs.writeFileSync(file, fx[name], 'utf8');
    return file;
  };
  return { image: put('image'), screen: put('screen') };
}

/**
 * Putanja unutar `-vf`: prvo se štite znakovi koje čita sam filter (`:` iza slova diska), pa
 * ceo niz ide u navodnike za parser grafa. Folder epizode ima razmak, pa bez ovoga ne radi.
 */
export function filterPath(file) {
  const option = file.replace(/\\/g, '/').replace(/([\\':])/g, '\\$1');
  return `'${option.replace(/'/g, "'\\''")}'`;
}

export const assFilter = (file) => `ass=filename=${filterPath(file)}:fontsdir=${filterPath(FONTS_DIR)}`;
