// tools/map.mjs
//
// Mapa iz pravih geopodataka, u rukom crtanom izgledu kanala -> slika za still kadar.
//
//   node tools/map.mjs episodes/<slug> [--only 13,15] [--out-dir shots]
//
// Zašto postoji (berlin-wall, 2026-12-13). Generator slika ne crta tačne granice, a u epizodi o
// granici je linija cela priča. Ovaj alat uzima zvanične podatke (GeoJSON), pa crta papir, more,
// reke i granice kao SVG, a Chrome bez prozora ga pretvara u sliku 3840×2160.
//
// Ulaz je `episodes/<slug>/map/maps.json` (schemas.md §9.2): odakle su podaci, šta je na kojoj mapi.
// Izlaz po mapi:
//   - `shots/shot<id>.jpeg`  slika, dvostruko veća od izlaza da zum ne omekša liniju
//   - `map/<id>.geo.json`  ista geometrija u udelima kadra (0–1), za efekte (`tools/fx.mjs`)
//
// Drugi fajl je razlog zašto se mapa i efekat nikad ne raziđu: okrug koji pocrveni i linija koja se
// crta preko mape koriste **istu** geometriju iz koje je mapa nacrtana, a ne koordinate izmerene okom.
//
// Dve odluke u geometriji:
//   1. **Granica se crta jednom, po luku, ne po poligonu.** Svaka ivica koju dele dva područja ulazi
//      u mapu jednom. Zato se pojednostavljivanje i podrhtavanje olovke ne razilaze između suseda.
//   2. **Grupa je spoj po zajedničkim ivicama.** 97 današnjih delova Berlina se spaja u 20 okruga iz
//      1944. tako što ivica između dva dela iste grupe nestane. Za to ne treba biblioteka.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { findChrome } from './cdp.mjs';
import { run } from './ffmpeg.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const FONTS_DIR = path.join(HERE, 'fonts');

/** Kadar u kome se crta; slika izlazi `SCALE` puta veća. */
export const W = 1920;
export const H = 1080;
const SCALE = 2;
const EARTH_KM = 6371;

// ---------------------------------------------------------------- projekcija

/**
 * Lambertova azimutna projekcija jednakih površina oko sredine mape. Ista za Nemačku i za Berlin:
 * odnos veličina okruga i zona ostaje tačan, a to je ono što gledalac na ovim mapama poredi.
 * @param {{lon: number, lat: number, km: number, dx?: number, dy?: number}} view `km` je visina kadra
 *   u kilometrima, `dx`/`dy` pomeraj sredine u udelu kadra
 * @returns {(p: [number, number]) => [number, number]} tačka u pikselima 1920×1080
 */
export function projector(view) {
  const rad = Math.PI / 180;
  const l0 = view.lon * rad;
  const p0 = view.lat * rad;
  const k = (H / view.km) * EARTH_KM;
  const cx = W * (0.5 + (view.dx ?? 0));
  const cy = H * (0.5 + (view.dy ?? 0));
  return ([lon, lat]) => {
    const l = lon * rad - l0;
    const p = lat * rad;
    const q = Math.sqrt(2 / (1 + Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(l)));
    return [
      cx + k * q * Math.cos(p) * Math.sin(l),
      cy - k * q * (Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(l)),
    ];
  };
}

// ---------------------------------------------------------------- geometrija

/** Svi prstenovi jedne geometrije (Polygon ili MultiPolygon), bez razlike spoljni i unutrašnji. */
export function ringsOf(geometry) {
  if (!geometry) return [];
  if (geometry.type === 'Polygon') return geometry.coordinates;
  if (geometry.type === 'MultiPolygon') return geometry.coordinates.flat();
  return [];
}

/** Sve linije jedne geometrije (LineString ili MultiLineString). */
export function linesOf(geometry) {
  if (!geometry) return [];
  if (geometry.type === 'LineString') return [geometry.coordinates];
  if (geometry.type === 'MultiLineString') return geometry.coordinates;
  return [];
}

const nodeKey = ([x, y]) => `${x.toFixed(6)},${y.toFixed(6)}`;

/**
 * Ivice svih područja, svaka jednom, sa grupama koje je dele.
 * @param {{group: string, rings: number[][][]}[]} areas
 * @returns {{a: string, b: string, pa: number[], pb: number[], groups: string[]}[]}
 */
export function edgesOf(areas) {
  const edges = new Map();
  for (const { group, rings } of areas) {
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i += 1) {
        const a = nodeKey(ring[i - 1]);
        const b = nodeKey(ring[i]);
        if (a === b) continue;
        const key = a < b ? `${a}|${b}` : `${b}|${a}`;
        const e = edges.get(key);
        if (e) e.groups.push(group);
        else edges.set(key, { a, b, pa: ring[i - 1], pb: ring[i], groups: [group] });
      }
    }
  }
  return [...edges.values()];
}

/**
 * Nadovezuje ivice u što duže linije; čvor u kome se ne sreću tačno dve ivice prekida liniju.
 * Prsten se prepoznaje po tome što su mu prva i poslednja tačka iste.
 * @param {{a: string, b: string, pa: number[], pb: number[]}[]} edges
 * @returns {number[][][]}
 */
export function chain(edges) {
  const at = new Map();
  for (const e of edges) {
    for (const k of [e.a, e.b]) {
      if (!at.has(k)) at.set(k, []);
      at.get(k).push(e);
    }
  }
  const used = new Set();
  const out = [];
  const walk = (first, from) => {
    const pts = [from === first.a ? first.pa : first.pb];
    let e = first;
    let k = from;
    for (;;) {
      used.add(e);
      const next = k === e.a ? e.b : e.a;
      pts.push(k === e.a ? e.pb : e.pa);
      k = next;
      const around = at.get(k);
      if (around.length !== 2) break;
      const n = around.find((x) => !used.has(x));
      if (!n) break;
      e = n;
    }
    return pts;
  };
  // Prvo linije koje počinju u raskrsnici ili na slobodnom kraju, pa ostatak: čisti prstenovi.
  for (const [k, around] of at) {
    if (around.length === 2) continue;
    for (const e of around) if (!used.has(e)) out.push(walk(e, k));
  }
  for (const e of edges) if (!used.has(e)) out.push(walk(e, e.a));
  return out;
}

/** Douglas–Peucker u pikselima. Krajevi ostaju, pa se lukovi posle njega i dalje dodiruju. */
export function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    const [ax, ay] = pts[i];
    const dx = pts[j][0] - ax;
    const dy = pts[j][1] - ay;
    const len = Math.hypot(dx, dy);
    let best = -1;
    let far = tol;
    for (let k = i + 1; k < j; k += 1) {
      const px = pts[k][0] - ax;
      const py = pts[k][1] - ay;
      const d = len < 1e-9 ? Math.hypot(px, py) : Math.abs(px * dy - py * dx) / len;
      if (d > far) { far = d; best = k; }
    }
    if (best > 0) { keep[best] = 1; stack.push([i, best], [best, j]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Nadovezuje gole linije (npr. linija zida iz 34 komada) čiji su krajevi bliži od `tol`. */
export function joinLines(lines, tol) {
  const rest = lines.map((l) => [...l]);
  const out = [];
  while (rest.length) {
    let cur = rest.shift();
    for (;;) {
      const end = cur.at(-1);
      const start = cur[0];
      let hit = null;
      rest.forEach((l, i) => {
        const tries = [
          [Math.hypot(l[0][0] - end[0], l[0][1] - end[1]), () => [...cur, ...l]],
          [Math.hypot(l.at(-1)[0] - end[0], l.at(-1)[1] - end[1]), () => [...cur, ...[...l].reverse()]],
          [Math.hypot(l.at(-1)[0] - start[0], l.at(-1)[1] - start[1]), () => [...l, ...cur]],
          [Math.hypot(l[0][0] - start[0], l[0][1] - start[1]), () => [...[...l].reverse(), ...cur]],
        ];
        for (const [d, join] of tries) if (d <= tol && (!hit || d < hit.d)) hit = { d, join, i };
      });
      if (!hit) break;
      cur = hit.join();
      rest.splice(hit.i, 1);
    }
    out.push(cur);
  }
  return out;
}

export function ringArea(r) {
  let s = 0;
  for (let i = 1; i < r.length; i += 1) s += r[i - 1][0] * r[i][1] - r[i][0] * r[i - 1][1];
  return s / 2;
}

/** Težište prstena; za natpis područja. */
export function centroid(r) {
  let x = 0;
  let y = 0;
  let s = 0;
  for (let i = 1; i < r.length; i += 1) {
    const c = r[i - 1][0] * r[i][1] - r[i][0] * r[i - 1][1];
    s += c;
    x += (r[i - 1][0] + r[i][0]) * c;
    y += (r[i - 1][1] + r[i][1]) * c;
  }
  return Math.abs(s) < 1e-9 ? r[0] : [x / (3 * s), y / (3 * s)];
}

/**
 * Spaja područja u grupe i vraća geometriju u pikselima: poligoni po grupi i lukovi između grupa.
 * @param {object[]} features GeoJSON features
 * @param {string} key svojstvo po kome se feature prepoznaje
 * @param {Record<string, string[]>} groups grupa -> vrednosti `key`-a
 * @param {(p: number[]) => number[]} project
 * @param {number} tol tolerancija pojednostavljivanja u pikselima
 */
export function buildGroups(features, key, groups, project, tol = 0.7) {
  const of = new Map();
  for (const [g, names] of Object.entries(groups)) {
    for (const n of names) {
      if (of.has(n)) throw new Error(`"${n}" je u dve grupe: ${of.get(n)} i ${g}`);
      of.set(n, g);
    }
  }
  const areas = [];
  const seen = new Set();
  for (const f of features) {
    const name = f.properties[key];
    if (!of.has(name)) continue;
    seen.add(name);
    areas.push({ group: of.get(name), rings: ringsOf(f.geometry) });
  }
  const missing = [...of.keys()].filter((n) => !seen.has(n));
  if (missing.length) throw new Error(`nema u podacima (${key}): ${missing.join(', ')}`);

  // Par grupa -> ivice; ivica unutar jedne grupe nestaje, i to je ceo spoj.
  const byPair = new Map();
  for (const e of edgesOf(areas)) {
    const set = [...new Set(e.groups)].sort();
    if (set.length === 1 && e.groups.length > 1) continue;
    const pair = set.join('|');
    if (!byPair.has(pair)) byPair.set(pair, []);
    byPair.get(pair).push(e);
  }

  const arcs = [];
  for (const [pair, edges] of byPair) {
    for (const line of chain(edges)) {
      arcs.push({ groups: pair.split('|'), points: simplify(line.map(project), tol), ends: [nodeKey(line[0]), nodeKey(line.at(-1))] });
    }
  }

  // Poligon grupe se sklapa od već pojednostavljenih lukova, pa susedi dele istu liniju.
  const polygons = {};
  for (const g of Object.keys(groups)) {
    const own = arcs.filter((a) => a.groups.includes(g))
      .map((a) => ({ a: a.ends[0], b: a.ends[1], line: a.points }));
    const rings = own.filter((o) => o.a === o.b).map((o) => o.line);
    const open = own.filter((o) => o.a !== o.b);
    while (open.length) {
      const first = open.shift();
      let line = [...first.line];
      let end = first.b;
      while (end !== first.a) {
        const i = open.findIndex((o) => o.a === end || o.b === end);
        if (i < 0) break;
        const [n] = open.splice(i, 1);
        const fwd = n.a === end;
        line = line.concat((fwd ? n.line : [...n.line].reverse()).slice(1));
        end = fwd ? n.b : n.a;
      }
      rings.push(line);
    }
    polygons[g] = rings.filter((r) => r.length > 3 && Math.abs(ringArea(r)) > 6)
      .sort((x, y) => Math.abs(ringArea(y)) - Math.abs(ringArea(x)));
  }
  return { polygons, arcs };
}

// ---------------------------------------------------------------- crtež

const n1 = (v) => Math.round(v * 10) / 10;
export const pathOf = (pts, close = false) =>
  `M${pts.map(([x, y]) => `${n1(x)} ${n1(y)}`).join('L')}${close ? 'Z' : ''}`;

const inFrame = (pts, pad = 60) => pts.some(([x, y]) => x > -pad && x < W + pad && y > -pad && y < H + pad);

/** Boje papira. Jedna paleta za sve mape epizode: mapa iz 1944. i iz 1989. su isti papir. */
export const INK = {
  paper: '#efe3c6', land: '#d9cdb3', country: '#f8edcf', sea: '#b4c6cd', seaLine: '#6f8d99',
  ink: '#2e231a', faint: '#6f6049', river: '#6d93a3',
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

/**
 * Jedan sloj mape -> SVG. Slojevi idu redom kojim su napisani u `maps.json`.
 * @returns {{svg: string, geo: object}}
 */
export function renderLayer(layer, data, project) {
  const geo = { areas: {}, lines: {} };
  const features = layer.source ? data(layer.source) : [];
  const where = (f) => Object.entries(layer.where ?? {})
    .every(([k, v]) => (Array.isArray(v) ? v.includes(f.properties[k]) : f.properties[k] === v));

  if (layer.type === 'sea') {
    // Kopno sa „vodenim linijama" uz obalu, kao na štampanim mapama iz prve polovine veka.
    const d = features.flatMap((f) => ringsOf(f.geometry)).map((r) => r.map(project))
      .filter((r) => inFrame(r, 200)).map((r) => pathOf(simplify(r, 0.7), true)).join('');
    // Dva reda kratkih vodoravnih crta uz obalu, gušći bliže kopnu (2026-12-13: meke trake su
    // izgledale kao senka iz kompjutera pored Flow slika; crte drže isti crtež kao ostatak epizode).
    const rim = `<path d="${d}" fill="none" stroke="url(#shoreFar)" stroke-width="44"/>` +
      `<path d="${d}" fill="none" stroke="url(#shoreNear)" stroke-width="22"/>`;
    return {
      svg: `<rect x="-60" y="-60" width="${W + 120}" height="${H + 120}" fill="${INK.sea}"/>${rim}` +
        `<path d="${d}" fill="${INK.land}" stroke="${INK.ink}" stroke-width="2.6" stroke-linejoin="round"/>`,
      geo,
    };
  }

  if (layer.type === 'outline') {
    // Samo granice, bez ispune: susedne zemlje, tiho.
    const d = features.filter(where).flatMap((f) => ringsOf(f.geometry)).map((r) => r.map(project))
      .filter((r) => inFrame(r)).map((r) => pathOf(simplify(r, 0.7), true)).join('');
    return { svg: `<path d="${d}" fill="none" stroke="${INK.faint}" stroke-width="2" stroke-opacity=".8" stroke-linejoin="round"/>`, geo };
  }

  if (layer.type === 'water') {
    const min = layer.min_px ?? 14;
    const d = features.filter(where).flatMap((f) => ringsOf(f.geometry)).map((r) => r.map(project))
      .filter((r) => inFrame(r) && Math.abs(ringArea(r)) > min).map((r) => pathOf(simplify(r, 0.5), true)).join('');
    return { svg: `<path d="${d}" fill="${INK.sea}" fill-rule="evenodd" stroke="${INK.river}" stroke-width="1.1" stroke-linejoin="round"/>`, geo };
  }

  if (layer.type === 'rivers') {
    const d = features.filter(where).flatMap((f) => linesOf(f.geometry)).map((l) => l.map(project))
      .filter((l) => inFrame(l)).map((l) => pathOf(simplify(l, 0.5))).join('');
    return { svg: `<path d="${d}" fill="none" stroke="${INK.river}" stroke-width="${layer.width ?? 2.6}" stroke-linecap="round" stroke-linejoin="round" stroke-opacity=".9"/>`, geo };
  }

  if (layer.type === 'lines') {
    const lines = joinLines(features.filter(where).flatMap((f) => linesOf(f.geometry)).map((l) => l.map(project)), layer.join_px ?? 3)
      .map((l) => simplify(l, 0.7)).sort((a, b) => b.length - a.length);
    geo.lines[layer.id] = lines;
    const svg = layer.draw === false ? '' : `<path d="${lines.map((l) => pathOf(l)).join('')}" fill="none" stroke="${INK.ink}" stroke-width="${layer.width ?? 3}" stroke-linejoin="round"/>`;
    return { svg, geo };
  }

  if (layer.type === 'groups') {
    const { polygons, arcs } = buildGroups(features, layer.key, layer.groups, project, layer.tol ?? 0.7);
    Object.assign(geo.areas, polygons);
    const fill = layer.fill ?? INK.country;
    let svg = '';
    for (const rings of Object.values(polygons)) {
      svg += `<path d="${rings.map((r) => pathOf(r, true)).join('')}" fill="${fill}" fill-rule="evenodd" stroke="${fill}" stroke-width=".8"/>`;
    }
    // Voda ide preko ispune, a ispod granica: granica okruga često ide sredinom reke.
    const inner = arcs.filter((a) => a.groups.length === 2);
    const outer = arcs.filter((a) => a.groups.length === 1);
    const side = (g) => Object.entries(layer.sides ?? {}).find(([, list]) => list.includes(g))?.[0] ?? null;
    const cross = inner.filter((a) => layer.sides && side(a.groups[0]) !== side(a.groups[1]));
    const plain = inner.filter((a) => !cross.includes(a));
    if (layer.sides) {
      geo.lines[layer.border_id ?? 'border'] = joinLines(cross.map((a) => a.points), 2).sort((a, b) => b.length - a.length);
    }
    const stroke = (list, w, o, dash = '') => (list.length
      ? `<path d="${list.map((a) => pathOf(a.points)).join('')}" fill="none" stroke="${INK.ink}" stroke-width="${w}" stroke-opacity="${o}" stroke-linejoin="round" stroke-linecap="round"${dash}/>`
      : '');
    const lines = stroke(plain, layer.inner_width ?? 1.6, layer.inner_opacity ?? 0.75) +
      stroke(cross, layer.border_width ?? 2.6, 0.95) + stroke(outer, layer.outer_width ?? 3.4, 1);
    return { svg, lines, geo };
  }

  if (layer.type === 'text') {
    const [x, y] = layer.at ? project(layer.at) : [layer.xy[0] * W, layer.xy[1] * H];
    const size = layer.size ?? 34;
    return {
      svg: `<text x="${n1(x)}" y="${n1(y)}" font-family="MapLabel" font-size="${size}" letter-spacing="${layer.spacing ?? 10}" ` +
        `text-anchor="middle" fill="${layer.color ?? INK.river}" fill-opacity="${layer.opacity ?? 1}" ` +
        `transform="rotate(${layer.rotate ?? 0} ${n1(x)} ${n1(y)})">${esc(layer.text)}</text>`,
      geo,
    };
  }

  throw new Error(`nepoznat sloj mape "${layer.type}"`);
}

/**
 * Cela mapa -> HTML za Chrome. Podrhtavanje linije je `feDisplacementMap` od 2.4 px: dovoljno da
 * linija izgleda povučena rukom, premalo da pomeri granicu (na mapi Berlina ispod 100 m).
 */
export function renderMap(spec, data) {
  const project = projector(spec.view);
  const geo = { areas: {}, lines: {}, points: {} };
  let under = '';
  let over = '';
  for (const layer of spec.layers) {
    const r = renderLayer(layer, data, project);
    under += r.svg;
    if (r.lines) over += r.lines;
    for (const k of ['areas', 'lines']) Object.assign(geo[k], r.geo[k]);
    // `groups` drži svoje linije za kraj, da voda između ne pređe preko granice.
    if (layer.type === 'text') { over += r.svg; under = under.slice(0, -r.svg.length); }
  }
  for (const [name, at] of Object.entries(spec.points ?? {})) geo.points[name] = project(at);

  const font = pathToFileURL(path.join(FONTS_DIR, 'BarlowCondensed-Medium.ttf')).href;
  const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:MapLabel;src:url("${font}")}
html,body{margin:0;background:${INK.paper};overflow:hidden}svg{display:block}</style>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
<filter id="hand" x="-60" y="-60" width="${W + 120}" height="${H + 120}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse">
<feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="7"/>
<feDisplacementMap in="SourceGraphic" scale="4.8" xChannelSelector="R" yChannelSelector="G"/></filter>
<filter id="grain" x="0" y="0" width="100%" height="100%">
<feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="3" seed="3"/>
<feColorMatrix values="0 0 0 0 .32  0 0 0 0 .24  0 0 0 0 .14  0 0 0 .9 -.36"/></filter>
<filter id="blotch" x="0" y="0" width="100%" height="100%">
<feTurbulence type="fractalNoise" baseFrequency=".0045" numOctaves="4" seed="11"/>
<feColorMatrix values="0 0 0 0 .42  0 0 0 0 .3  0 0 0 0 .16  0 0 0 1.5 -.62"/></filter>
<pattern id="shoreNear" width="60" height="6" patternUnits="userSpaceOnUse"><path d="M0 2H60" stroke="${INK.seaLine}" stroke-width="1.5"/></pattern>
<pattern id="shoreFar" width="74" height="12" patternUnits="userSpaceOnUse"><path d="M3 2H41M52 2H70M20 8H60" stroke="${INK.seaLine}" stroke-width="1.3" stroke-opacity=".75"/></pattern>
<radialGradient id="lamp" cx=".42" cy=".4" r=".78"><stop offset=".35" stop-color="#fff3d2" stop-opacity=".16"/>
<stop offset=".7" stop-color="#5a3c1c" stop-opacity=".08"/><stop offset="1" stop-color="#2b190a" stop-opacity=".5"/></radialGradient>
<linearGradient id="fold"><stop offset="0" stop-color="#3a2412" stop-opacity="0"/><stop offset=".48" stop-color="#3a2412" stop-opacity=".2"/>
<stop offset=".52" stop-color="#fff6de" stop-opacity=".3"/><stop offset="1" stop-color="#fff6de" stop-opacity="0"/></linearGradient>
</defs>
<rect width="${W}" height="${H}" fill="${spec.paper ?? INK.paper}"/>
<g filter="url(#hand)">${under}${over}</g>
<g style="mix-blend-mode:multiply"><rect width="${W}" height="${H}" filter="url(#blotch)" opacity="${spec.stain ?? 0.22}"/>
<rect width="${W}" height="${H}" filter="url(#grain)" opacity=".38"/></g>
${(spec.folds ?? [0.33, 0.67]).map((f) => `<rect x="${f * W - 13}" width="26" height="${H}" fill="url(#fold)"/>`).join('')}
<rect width="${W}" height="${H}" fill="url(#lamp)"/>
</svg>`;

  // Udeli kadra, četiri decimale: 0.0001 je petina piksela na 1920.
  const r4 = (v) => Math.round(v * 1e4) / 1e4;
  const frac = ([x, y]) => [r4(x / W), r4(y / H)];
  return {
    html,
    geo: {
      areas: Object.fromEntries(Object.entries(geo.areas).map(([k, rings]) => [k, {
        center: frac(centroid(rings[0])), rings: rings.map((r) => r.map(frac)),
      }])),
      lines: Object.fromEntries(Object.entries(geo.lines).map(([k, ls]) => [k, ls.map((l) => l.map(frac))])),
      points: Object.fromEntries(Object.entries(geo.points).map(([k, p]) => [k, frac(p)])),
    },
  };
}

// ---------------------------------------------------------------- podaci i Chrome

/** Skida izvor iz `maps.json` ako ga nema. Sirovi podaci su veliki i ne komituju se. */
async function ensureSource(dir, name, src) {
  const file = path.join(dir, 'data', src.file);
  if (fs.existsSync(file)) return file;
  if (!src.url) throw new Error(`izvor "${name}": nema ${src.file} ni url-a`);
  console.log(`  skidam ${name} (${src.license})`);
  const res = await fetch(src.url);
  if (!res.ok) throw new Error(`izvor "${name}": HTTP ${res.status}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return file;
}

function screenshot(html, png, tmp) {
  const page = path.join(tmp, 'map.html');
  fs.writeFileSync(page, html, 'utf8');
  fs.rmSync(png, { force: true });
  // Zaseban privremeni profil: alat sme da radi i dok je otvoren Chrome za Flow.
  const r = spawnSync(findChrome(), [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--allow-file-access-from-files',
    `--user-data-dir=${path.join(tmp, 'profile')}`, `--force-device-scale-factor=${SCALE}`,
    `--window-size=${W},${H}`, '--virtual-time-budget=4000', `--screenshot=${png}`, pathToFileURL(page).href,
  ], { encoding: 'utf8', timeout: 120000 });
  if (!fs.existsSync(png)) throw new Error(`Chrome nije napravio sliku mape: ${r.stderr?.split('\n').slice(-3).join(' ') ?? r.error}`);
}

/**
 * Slika mape je odmah kadar montaže; `id` u maps.json je `shot_id`. Do 13. dec 2026 išla je u
 * `map/out/`, pa se ručno kopirala u `shots/`: dve iste slike, od kojih jedna posle izmene zastari.
 */
export const mapImage = (dir, id) => path.join(dir, 'shots', `shot${id}.jpeg`);

const USAGE = `node tools/map.mjs <folder-epizode> [--only 13,15]

  map/maps.json + geopodaci -> shots/shot<id>.jpeg (3840×2160) i map/<id>.geo.json za efekte.

  --only 13,15   samo te mape
  -h, --help     ovaj tekst`;

export async function main(argv) {
  let dir = null;
  let only = null;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '-h' || argv[i] === '--help') { console.log(USAGE); return 0; }
    if (argv[i] === '--only') only = new Set(String(argv[(i += 1)] ?? '').split(',').map((s) => s.trim()).filter(Boolean));
    else if (argv[i].startsWith('-')) throw new Error(`nepoznata opcija ${argv[i]}\n\n${USAGE}`);
    else dir = argv[i];
  }
  if (!dir) throw new Error(`nedostaje folder epizode\n\n${USAGE}`);

  const root = path.join(dir, 'map');
  const doc = JSON.parse(fs.readFileSync(path.join(root, 'maps.json'), 'utf8'));
  const cache = new Map();
  const ids = Object.keys(doc.maps).filter((id) => !only || only.has(id));
  if (only) for (const id of only) if (!doc.maps[id]) throw new Error(`nema mape "${id}" u maps.json`);
  for (const id of ids) {
    for (const l of doc.maps[id].layers) {
      if (!l.source || cache.has(l.source)) continue;
      if (!doc.sources[l.source]) throw new Error(`mapa ${id}: nepoznat izvor "${l.source}"`);
      const file = await ensureSource(root, l.source, doc.sources[l.source]);
      cache.set(l.source, JSON.parse(fs.readFileSync(file, 'utf8')).features);
    }
  }

  fs.mkdirSync(path.join(dir, 'shots'), { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'at-map-'));
  try {
    for (const id of ids) {
      const { html, geo } = renderMap(doc.maps[id], (name) => cache.get(name));
      const png = path.join(tmp, `${id}.png`);
      screenshot(html, png, tmp);
      const jpeg = mapImage(dir, id);
      await run(['-hide_banner', '-nostdin', '-loglevel', 'error', '-y', '-i', png, '-q:v', '2', '-frames:v', '1', '-update', '1', jpeg]);
      fs.writeFileSync(path.join(root, `${id}.geo.json`), `${JSON.stringify(geo)}\n`, 'utf8');
      console.log(`mapa ${id} -> ${jpeg.replace(/\\/g, '/')}`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
  return 0;
}

const invokedDirectly = process.argv[1]
  && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (invokedDirectly) {
  main(process.argv.slice(2)).then((c) => process.exit(c), (err) => { console.error(err.message); process.exit(1); });
}
