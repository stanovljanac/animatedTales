// tools/scenes/vox.js — Vox scena (vrsta `vox`, schemas.md §10.2).
//
// Leva strana je crveno polje sa pocepanom ivicom i stranama velikih reči (`pages`); desna su figure
// (`figures`, isečene slike iz `media`), pločice (`tags`), krugovi mastilom (`circles`) i crteži epizode
// (`drawings`, `episodes/<slug>/scenes/<ime>.js`). Izgled iz probe `episodes/pompeii/proba/vox.html`.
//
// Redosled slojeva: papir → figure → crveno polje → redovi → crteži epizode → krugovi → pločice →
// potpisi → zrno. Pločice i krugovi su iznad polja, da ih polje ne pokrije kad stoje levo. Sve do pločica
// ide kroz blagi zum (`AT.drift`), potpisi i zrno ne.
// `at` je udeo kadra; `rx`/`ry` kruga su udeli širine i visine kadra; `rotate` je u stepenima.
(function () {
  'use strict';

  const { W, H, COLORS } = AT;
  const FIELD = { w: 860, open: 0.4 };
  const LINE = { x: 90, y: 360, step: 115, size: 92, big: 110 };
  const TAG = { size: 40, big: 110 };

  function speckle() {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const x = c.getContext('2d');
    x.fillStyle = '#d8c9a4';
    x.fillRect(0, 0, W, H);
    x.globalAlpha = 0.22;
    const rnd = AT.rng(5);
    for (let i = 0; i < 70000; i += 1) {
      x.fillStyle = i % 2 ? '#fff7e2' : '#7d6b4a';
      x.fillRect(rnd() * W, rnd() * H, rnd() * 3 + 1, rnd() * 3 + 1);
    }
    return c;
  }

  /** Trzaj 12 puta u sekundi (proba `jit`): isečci trepere kao u stop-animaciji. */
  const jit = (t, s) => Math.sin(Math.floor(t * 12) * 12.9898 + s * 78.233) * 2.2;

  /** Trenutna strana: poslednja čije je vreme stiglo; nova menja staru u trenutku svog `t`. */
  function currentPage(pages, t) {
    let cur = -1;
    pages.forEach((pg, i) => { if (t >= pg.t - 1e-9) cur = i; });
    return cur;
  }

  function drawField(g, t) {
    const w = FIELD.w * AT.out(t / FIELD.open);
    if (w <= 0) return;
    g.save();
    Object.assign(g, { shadowColor: 'rgba(0,0,0,.4)', shadowBlur: 24 });
    g.fillStyle = COLORS.red;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(w, 0);
    for (let y = 0; y <= H; y += 18) g.lineTo(w + ((y * 37) % 23) - 11, y);
    g.lineTo(0, H);
    g.closePath();
    g.fill();
    g.restore();
  }

  function drawLine(g, t, line, y, id) {
    const p = AT.progress(t, line.t, line.dur);
    AT.log(id, 'enter', p);
    const m = line.marker_t === undefined ? null : AT.progress(t, line.marker_t, line.marker_dur);
    const s = line.strike_t === undefined ? null : AT.progress(t, line.strike_t, line.strike_dur);
    if (m !== null) AT.log(id, 'marker', m);
    if (s !== null) AT.log(id, 'strike', s);
    const k = AT.out(p);
    if (k <= 0) return;
    const size = line.size === 'big' ? LINE.big : LINE.size;
    const x = LINE.x - (1 - k) * 40;
    const w = AT.measure(line.text, { size, spacing: 2 });
    g.save();
    g.globalAlpha *= k;
    let color = COLORS.cream;
    if (m !== null && m > 0) {
      const e = AT.ease(m);
      g.fillStyle = COLORS.marker;
      g.fillRect(x - 12, y - size * 0.8, (w + 24) * e, size * 0.98);
      if (e > 0.5) color = COLORS.ink;
    }
    AT.text(g, { text: line.text, x, y, size, spacing: 2, color });
    if (s !== null && s > 0) {
      AT.line(g, [[x - 14, y - size * 0.3], [x + w + 14, y - size * 0.4]], AT.ease(s), { color: COLORS.ink, width: 14 });
    }
    g.restore();
  }

  /** Sidro figure u trenutku `t`: svaki pomak kreće odande gde je figura bila kad je počeo. */
  function anchorAt(fig, t) {
    let pos = { x: fig.at[0], y: fig.at[1] };
    let last = null;
    for (const mv of fig.moves || []) {
      if (t < mv.t - 1e-9) break;
      const e = AT.ease(AT.progress(t, mv.t, mv.dur));
      pos = { x: AT.lerp(pos.x, mv.to[0], e), y: AT.lerp(pos.y, mv.to[1], e) };
      last = mv;
    }
    return { pos, last };
  }

  /**
   * Crvena kopija figure (`source-atop`): crta se preko prave sa neprozirnošću toka bojenja. Boji se
   * samo figura; bela ivica isečka ostaje bela (proba: `cutShape(..., RED)`).
   */
  function tinted(img) {
    const src = img.keySource || img;
    const edge = img.keyEdge || 0;
    const r = document.createElement('canvas');
    r.width = src.width; r.height = src.height;
    const x = r.getContext('2d');
    x.drawImage(src, 0, 0);
    x.globalCompositeOperation = 'source-atop';
    x.globalAlpha = 0.85;
    x.fillStyle = COLORS.red;
    x.fillRect(0, 0, r.width, r.height);
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const y = c.getContext('2d');
    y.drawImage(img, 0, 0);
    y.drawImage(r, edge, edge);
    return c;
  }

  function drawFigure(g, t, fig, i, prep) {
    const p = AT.progress(t, fig.t, fig.dur);
    AT.log(fig.id, 'enter', p);
    const tint = fig.tint_t === undefined ? 0 : AT.progress(t, fig.tint_t, fig.tint_dur);
    if (fig.tint_t !== undefined) AT.log(fig.id, 'tint', tint);
    const { pos, last } = anchorAt(fig, t);
    if ((fig.moves || []).length) AT.log(fig.id, 'move', last ? AT.progress(t, last.t, last.dur) : 0);
    const off = fig.off_t === undefined ? 0 : AT.progress(t, fig.off_t, fig.off_dur);
    if (fig.off_t !== undefined) AT.log(fig.id, 'off', off);
    if (!(p > 0) || off >= 1) return;

    const { img, red } = prep.figures.get(fig.id);
    const edge = img.keyEdge || 0;
    const srcH = img.height - 2 * edge;
    const scale = (fig.h * H) / srcH;
    const k = AT.back(p);
    const x = pos.x * W + jit(t, 2 * i + 1);
    const y = pos.y * H + (1 - k) * 800 + jit(t, 2 * i + 2);
    g.save();
    g.globalAlpha *= 1 - off;
    g.translate(x, y);
    if (fig.flip) g.scale(-1, 1);
    g.scale(scale, scale);
    Object.assign(g, { shadowColor: 'rgba(0,0,0,.35)', shadowBlur: 26 / scale, shadowOffsetY: 18 / scale });
    const dx = -img.width / 2;
    const dy = -(srcH + edge);
    g.drawImage(img, dx, dy);
    if (tint > 0) {
      g.shadowColor = 'transparent';
      g.globalAlpha *= AT.ease(tint);
      g.drawImage(red, dx, dy);
    }
    g.restore();
  }

  function drawTag(g, t, tag, i) {
    const id = `tag:${i}`;
    const p = AT.progress(t, tag.t, tag.dur);
    AT.log(id, 'enter', p);
    const off = tag.off_t === undefined ? 0 : AT.progress(t, tag.off_t, tag.off_dur);
    if (tag.off_t !== undefined) AT.log(id, 'off', off);
    if (!(p > 0) || off >= 1) return;
    const size = tag.size === 'big' ? TAG.big : TAG.size;
    const red = tag.style === 'red';
    const k = AT.back(p) * (1 - AT.ease(off));
    g.save();
    g.translate(tag.at[0] * W, tag.at[1] * H);
    g.rotate(((tag.rotate ?? -1.7) * Math.PI) / 180);
    g.scale(k, k);
    const w = AT.measure(tag.text, { size, spacing: 3 }) + 40;
    const h = size * 1.45;
    g.save();
    Object.assign(g, { shadowColor: 'rgba(0,0,0,.35)', shadowBlur: 14, shadowOffsetY: 8 });
    g.fillStyle = red ? COLORS.red : COLORS.cream;
    g.fillRect(-w / 2, -h / 2, w, h);
    g.restore();
    AT.text(g, { text: tag.text, x: -w / 2 + 20, y: 3, size, spacing: 3, baseline: 'middle', color: red ? COLORS.cream : COLORS.ink });
    g.restore();
  }

  function drawCircle(g, t, c, i) {
    const id = `circle:${i}`;
    const p = AT.progress(t, c.t, c.dur);
    AT.log(id, 'draw', p);
    const off = c.off_t === undefined ? 0 : AT.progress(t, c.off_t, c.off_dur);
    if (c.off_t !== undefined) AT.log(id, 'off', off);
    if (!(p > 0) || off >= 1) return;
    // Gašenje uvlači krug unazad, kao marker koji se briše (proba `ring`). Krug je mastilom, ne crven: u Vox sceni su
    // crveni polje, pocrvenele figure i crvene pločice, pa se crven krug preko njih gubi (vlasnik, 22. dec 2026, frejm dna).
    AT.handCircle(g, c.at[0] * W, c.at[1] * H, c.rx * W, c.ry * H, AT.ease(p) * (1 - AT.ease(off)), { width: 11, color: COLORS.ink });
  }

  AT.kinds.vox = {
    prepare(scene, assets) {
      const figures = new Map();
      for (const fig of scene.figures || []) {
        const img = assets.images[fig.src];
        if (!img) throw new Error(`figura ${fig.id}: nema medija ${fig.src}`);
        figures.set(fig.id, { img, red: tinted(img) });
      }
      for (const d of scene.drawings || []) {
        if (typeof AT.drawings[d.name] !== 'function') {
          throw new Error(`crtež ${d.name}: scenes/${d.name}.js nije definisao AT.drawings.${d.name}`);
        }
      }
      const api = {
        log: AT.log, image: (id) => assets.images[id], ease: AT.ease, out: AT.out, back: AT.back, clamp: AT.clamp,
        lerp: AT.lerp, progress: AT.progress, rng: AT.rng, COLORS, W, H,
      };
      return { bg: speckle(), figures, api };
    },

    draw(g, t, scene, prep) {
      // Kadar nikad ne stoji mrtav (spec §3.2 pravilo 5): isti zum od 2% do reza kao tabla i mapa, oko sredine kadra.
      // Vox nema drugu kameru, pa dnevnik nosi baš taj zum (vlasnik, 22. dec 2026). Potpisi i zrno stoje van zuma.
      const z = AT.drift(t, scene.len);
      AT.log('camera', 'view', 1, { zoom: z });
      g.save();
      g.setTransform(z, 0, 0, z, (W / 2) * (1 - z), (H / 2) * (1 - z));
      g.drawImage(prep.bg, 0, 0);
      (scene.figures || []).forEach((fig, i) => drawFigure(g, t, fig, i, prep));
      drawField(g, t);
      const pages = scene.pages || [];
      const cur = currentPage(pages, t);
      pages.forEach((pg, i) => AT.log(`page:${i}`, 'show', i === cur ? AT.progress(t, pg.t, pg.dur) : 0));
      if (cur >= 0) pages[cur].lines.forEach((line, j) => drawLine(g, t, line, LINE.y + j * LINE.step, `line:${cur}.${j}`));
      for (const d of scene.drawings || []) {
        if (t < d.t - 1e-9) continue;
        g.save();
        AT.drawings[d.name](g, t, d, prep.api);
        g.restore();
      }
      (scene.circles || []).forEach((c, i) => drawCircle(g, t, c, i));
      (scene.tags || []).forEach((tag, i) => drawTag(g, t, tag, i));
      g.restore();
      AT.captions(g, t, scene);
      AT.grain(g, AT.frameOf(t));
    },
  };
})();
