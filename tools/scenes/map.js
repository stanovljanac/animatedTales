// tools/scenes/map.js — satelitska mapa (vrsta `map`, schemas.md §10.2).
//
// Projekcija je ekvidistantna: stepen dužine je `W / width` piksela, stepen širine duži za `1/cos` širine
// **prve** kamere (proba `episodes/pompeii/proba/mapa.html`), pa je prava u stepenima prava i na ekranu.
// Kamera leti tako da `width` ide u logaritmu (zum deluje ravnomerno), a centar sa `AT.ease`.
// Rute i strelice su prave izlomljene linije kroz zadate tačke, nikad kriva (vlasnik, 13. dec 2026:
// „crvena linija je potpuno prava"). `at` oznaka, ruta i pepela je `[lon, lat]`; citat i okvir su u
// udelima ekrana.
(function () {
  'use strict';

  const { W, H, COLORS } = AT;
  const SEA = '#0a1430';
  const INK_BG = 'rgba(14,12,10,.82)';
  const LABEL_INK = '#f3e9d2';
  const CREDIT = { size: 22, line: 28, bottom: 28, x: 40 };

  /** More u mozaiku ima trake druge nijanse (proba `flatSea`): sve tamnoplavo dobija jednu boju. */
  function flatSea(img) {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth || img.width; c.height = img.naturalHeight || img.height;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height);
    const p = d.data;
    const sea = [15, 30, 56];
    for (let i = 0; i < p.length; i += 4) {
      const k = AT.clamp((p[i + 2] - p[i] * 1.05 - 4) / 14) * AT.clamp((100 - p[i + 1]) / 25);
      for (let j = 0; j < 3; j += 1) p[i + j] += (sea[j] - p[i + j]) * k;
    }
    x.putImageData(d, 0, 0);
    return c;
  }

  // ------------------------------------------------------------ kamera i projekcija

  const viewOf = (c) => ({ lon: c.center[0], lat: c.center[1], width: c.width });
  const mix = (a, b, p) => ({
    lon: AT.lerp(a.lon, b.lon, p), lat: AT.lerp(a.lat, b.lat, p),
    width: Math.exp(AT.lerp(Math.log(a.width), Math.log(b.width), p)),
  });

  /** Pre prvog zapisa važi prvi; svaki let kreće odande gde je kamera bila kad je počeo. */
  function cameraAt(t, list) {
    if (!list.length) return null;
    let cur = null;
    let from = list[0].view;
    for (const c of list) {
      if (t < c.t - 1e-9) break;
      if (cur) from = mix(from, cur.view, AT.ease(AT.progress(c.t, cur.t, cur.dur)));
      cur = c;
    }
    return cur ? mix(from, cur.view, AT.ease(AT.progress(t, cur.t, cur.dur))) : list[0].view;
  }

  function projector(view, cos) {
    return (lon, lat) => [
      ((lon - view.lon) / view.width) * W + W / 2,
      ((view.lat - lat) / ((view.width * cos * 9) / 16)) * H + H / 2,
    ];
  }

  // ------------------------------------------------------------ elementi

  function drawLabel(g, t, l, i, px) {
    const p = AT.progress(t, l.t, l.dur);
    AT.log(`label:${i}`, 'enter', p);
    const k = AT.out(p);
    if (k <= 0) return;
    const size = l.size ?? 46;
    const [dx, dy] = l.offset ?? [70, -60];
    const [x, y] = px(l.at[0], l.at[1]);
    const w = AT.measure(l.text, { size, spacing: 3 }) + 30;
    const h = size + 16;
    const bx = x + dx + (dx < 0 ? -w : 0);
    const by = y + dy - h / 2 + (1 - k) * 18;
    g.save();
    g.globalAlpha *= k;
    g.strokeStyle = LABEL_INK;
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + dx, y + dy); g.stroke();
    g.fillStyle = LABEL_INK;
    g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.fill();
    g.fillStyle = INK_BG;
    g.fillRect(bx, by, w, h);
    AT.text(g, { text: l.text, x: bx + 16, y: by + h / 2 + 2, size, spacing: 3, baseline: 'middle', color: LABEL_INK });
    g.restore();
  }

  /** Prava izlomljena linija do udela `p`, tamna podloga 13 px pa crvena 7 px; vraća vrh i pravac. */
  function strokePath(g, pts, p, dashed) {
    const part = AT.cut(pts, p);
    for (const [color, width] of [['rgba(0,0,0,.5)', 13], [COLORS.satRed, 7]]) {
      AT.line(g, pts, p, { color, width, dash: dashed ? [24, 18] : null });
    }
    // Pravac vrha je pravac segmenta na kome vrh leži (`AT.cut` vraća temena do njega pa vrh), ne
    // razlika poslednje dve tačke: na samom temenu ta razlika je nula i brod bi se okrenuo nasumice.
    const j = Math.min(part.length - 1, pts.length - 1);
    const [a, b] = [pts[j - 1], pts[j]];
    return { tip: part[part.length - 1], angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
  }

  function drawShip(g, tip, angle) {
    g.save();
    g.translate(tip[0], tip[1]);
    g.rotate(angle);
    g.fillStyle = LABEL_INK;
    g.strokeStyle = '#14100c';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(34, 0); g.quadraticCurveTo(4, -20, -30, -13); g.lineTo(-30, 13); g.quadraticCurveTo(4, 20, 34, 0);
    g.fill(); g.stroke();
    g.restore();
  }

  function drawArrowHead(g, tip, angle) {
    g.save();
    g.translate(tip[0], tip[1]);
    g.rotate(angle);
    for (const [color, grow] of [['rgba(0,0,0,.5)', 4], [COLORS.satRed, 0]]) {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(10 + grow, 0); g.lineTo(-26 - grow, -18 - grow); g.lineTo(-26 - grow, 18 + grow);
      g.closePath(); g.fill();
    }
    g.restore();
  }

  function drawRoute(g, t, r, i, px) {
    const p = AT.progress(t, r.t, r.dur);
    AT.log(`route:${i}`, 'draw', p);
    if (!(p > 0)) return;
    const { tip, angle } = strokePath(g, r.points.map((q) => px(q[0], q[1])), AT.ease(p), r.dashed);
    if (r.ship) drawShip(g, tip, angle);
  }

  function drawArrow(g, t, a, i, px) {
    const p = AT.progress(t, a.t, a.dur);
    AT.log(`arrow:${i}`, 'draw', p);
    if (!(p > 0)) return;
    const { tip, angle } = strokePath(g, [px(a.from[0], a.from[1]), px(a.to[0], a.to[1])], AT.ease(p), false);
    drawArrowHead(g, tip, angle);
  }

  /**
   * Oblak pepela (proba): oblačići se šire od kratera ka `toward`, bliži prvi. Oblik (pravac, raspon,
   * veličina) se meri dužinom vent→toward, pa isti oblak radi i u zalivu i na celoj Italiji.
   */
  function ashPuffs(a, i) {
    const rnd = AT.rng(11 + i);
    const dx = a.toward[0] - a.vent[0];
    const dy = a.toward[1] - a.vent[1];
    const len = Math.hypot(dx, dy) || 1;
    const [nx, ny] = [-dy / len, dx / len];
    return Array.from({ length: 260 }, () => {
      const k = Math.pow(rnd(), 0.8);
      const side = (rnd() - 0.5) * 0.7 * k;
      const along = k + (rnd() - 0.5) * 0.15 * k;
      return {
        k, s: rnd(),
        lon: a.vent[0] + dx * along + nx * len * side,
        lat: a.vent[1] + dy * along + ny * len * side,
        r: len * (0.044 + 0.14 * k + rnd() * 0.04),
      };
    });
  }

  function drawAsh(g, t, a, i, puffs, px, view) {
    const p = AT.progress(t, a.t, a.dur);
    AT.log(`ash:${i}`, 'grow', p);
    if (!(p > 0)) return;
    const scale = W / view.width;
    for (const q of puffs) {
      const k = AT.clamp((p * 1.25 - q.k) / 0.25);
      if (k <= 0) continue;
      const [x, y] = px(q.lon + Math.sin(t * 0.5 + q.s * 9) * 0.0016, q.lat);
      const r = q.r * scale * (0.6 + 0.4 * k);
      const c = Math.round(120 + q.s * 70);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(${c},${c - 8},${c - 18},${0.3 * k})`);
      gr.addColorStop(1, `rgba(${c},${c - 8},${c - 18},0)`);
      g.fillStyle = gr;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    // Puls na krateru, od početka pepela do kraja scene.
    const [vx, vy] = px(a.vent[0], a.vent[1]);
    for (let j = 0; j < 3; j += 1) {
      const u = ((t - a.t) * 0.7 + j / 3) % 1;
      g.strokeStyle = `rgba(255,96,40,${(1 - u) * 0.9})`;
      g.lineWidth = 6;
      g.beginPath(); g.arc(vx, vy, 14 + u * 90, 0, Math.PI * 2); g.stroke();
    }
  }

  /** Citat: reči na tamnoj traci, svaka ulazi na svoju izgovorenu reč (`word_t`). */
  function quoteLayout(q) {
    const size = 64;
    const words = q.text.split(/\s+/).filter(Boolean);
    const x0 = q.at[0] * W;
    const maxW = W - x0 - 80;
    const space = AT.measure(' ', { size });
    const placed = [];
    let x = 0;
    let row = 0;
    for (const w of words) {
      const ww = AT.measure(w, { size });
      if (x > 0 && x + ww > maxW) { x = 0; row += 1; }
      placed.push({ w, x, row, ww });
      x += ww + space;
    }
    const rows = row + 1;
    const rowW = (r) => Math.max(...placed.filter((p) => p.row === r).map((p) => p.x + p.ww));
    return { size, x0, y0: q.at[1] * H, lh: size * 1.3, placed, rows, rowW };
  }

  function drawQuote(g, t, q, i, lay) {
    const strip = AT.out(AT.progress(t, q.word_t[0] - 0.15, 0.3));
    if (strip > 0) {
      g.save();
      g.globalAlpha *= strip;
      g.fillStyle = INK_BG;
      for (let r = 0; r < lay.rows; r += 1) g.fillRect(lay.x0 - 24, lay.y0 + r * lay.lh - 12, lay.rowW(r) + 48, lay.lh + 4);
      g.restore();
    }
    lay.placed.forEach((pw, w) => {
      const p = AT.progress(t, q.word_t[w], 0.35);
      AT.log(`quote:${i}.${w}`, 'word', p);
      const k = AT.out(p);
      if (k <= 0) return;
      AT.text(g, { text: pw.w, x: lay.x0 + pw.x, y: lay.y0 + pw.row * lay.lh + lay.lh / 2 + (1 - k) * 14, size: lay.size,
        color: COLORS.cream, baseline: 'middle', alpha: k });
    });
  }

  /** Okvir (proba „AD 79"): tamna pločica, crvena traka levo, veliki tekst i sitan red ispod. */
  function drawCallout(g, t, c, i) {
    const p = AT.progress(t, c.t, c.dur);
    AT.log(`callout:${i}`, 'enter', p);
    const k = AT.out(p);
    if (k <= 0) return;
    const x = c.at[0] * W;
    const y = c.at[1] * H;
    const tw = AT.measure(c.text, { size: 84 });
    const sw = c.sub ? AT.measure(c.sub, { size: 22, font: 'Courier P' }) : 0;
    const w = Math.max(tw, sw) + 38 + 34;
    const h = c.sub ? 150 : 112;
    g.save();
    g.globalAlpha *= k;
    g.fillStyle = INK_BG;
    g.fillRect(x, y, w, h);
    g.fillStyle = COLORS.satRed;
    g.fillRect(x, y, 10, h);
    AT.text(g, { text: c.text, x: x + 38, y: y + 60, size: 84, color: LABEL_INK, baseline: 'middle' });
    if (c.sub) AT.text(g, { text: c.sub, x: x + 38, y: y + 124, size: 22, font: 'Courier P', color: 'rgba(243,233,210,.8)' });
    g.restore();
  }

  /** Potpis medija (`on_screen: true`): dole levo, Courier 22 px; kad ne stane u red, prelama se, font ostaje. */
  function creditLines(media) {
    const text = Object.values(media).filter((m) => m.on_screen && m.credit).map((m) => m.credit).join(' · ');
    if (!text) return [];
    const style = { size: CREDIT.size, font: 'Courier P' };
    const maxW = W - 2 * CREDIT.x;
    const lines = [];
    let cur = '';
    for (const word of text.split(/\s+/)) {
      const next = cur ? `${cur} ${word}` : word;
      if (cur && AT.measure(next, style) > maxW) { lines.push(cur); cur = word; } else cur = next;
    }
    lines.push(cur);
    return lines;
  }

  function drawCredits(g, lines) {
    lines.forEach((text, i) => {
      AT.text(g, { text, x: CREDIT.x, y: H - CREDIT.bottom - (lines.length - 1 - i) * CREDIT.line, size: CREDIT.size, font: 'Courier P',
        color: 'rgba(255,255,255,.78)', shadow: { color: '#000', blur: 5 } });
    });
  }

  // ------------------------------------------------------------ vrsta

  AT.kinds.map = {
    prepare(scene, assets) {
      const camera = (scene.camera || []).slice().sort((a, b) => a.t - b.t)
        .map((c) => Object.assign({}, c, { view: viewOf(c) }));
      if (!camera.length) throw new Error('mapa bez kamere: prvi zapis camera zadaje centar i širinu');
      const layers = (scene.layers || []).map((l) => {
        const img = assets.images[l.src];
        if (!img) throw new Error(`sloj: nema medija ${l.src}`);
        return { bounds: l.bounds, img: l.flat_sea ? flatSea(img) : img };
      });
      return {
        camera,
        cos: Math.cos((camera[0].view.lat * Math.PI) / 180),
        layers,
        puffs: (scene.ash || []).map(ashPuffs),
        quotes: (scene.quotes || []).map(quoteLayout),
        credits: creditLines(assets.media || {}),
      };
    },

    draw(g, t, scene, prep) {
      const view = cameraAt(t, prep.camera);
      AT.log('camera', 'view', 1, { lon: view.lon, lat: view.lat, width: view.width });
      // Kadar nikad ne stoji mrtav: drift sužava širinu za 2% do reza; dnevnik ga ne nosi.
      const drawn = Object.assign({}, view, { width: view.width / AT.drift(t, scene.len) });
      const px = projector(drawn, prep.cos);
      g.fillStyle = SEA;
      g.fillRect(0, 0, W, H);
      prep.layers.forEach((l, i) => {
        const [w, s, e, n] = l.bounds;
        const [x0, y0] = px(w, n);
        const [x1, y1] = px(e, s);
        // Finiji sloj se pretapa tek kad popuni dobar deo kadra, da se njegova ivica ne vidi (proba).
        const a = i === 0 ? 1 : AT.clamp(((x1 - x0) / W - 0.75) / 0.6);
        AT.log(`layer:${i}`, 'alpha', a);
        if (a <= 0) return;
        g.save();
        g.globalAlpha = a;
        g.drawImage(l.img, x0, y0, x1 - x0, y1 - y0);
        g.restore();
      });
      (scene.ash || []).forEach((a, i) => drawAsh(g, t, a, i, prep.puffs[i], px, drawn));
      (scene.routes || []).forEach((r, i) => drawRoute(g, t, r, i, px));
      (scene.arrows || []).forEach((a, i) => drawArrow(g, t, a, i, px));
      (scene.labels || []).forEach((l, i) => drawLabel(g, t, l, i, px));
      (scene.quotes || []).forEach((q, i) => drawQuote(g, t, q, i, prep.quotes[i]));
      (scene.callouts || []).forEach((c, i) => drawCallout(g, t, c, i));
      AT.vignette(g, 0.55);
      drawCredits(g, prep.credits);
      AT.captions(g, t, scene, { bottom: CREDIT.bottom + prep.credits.length * CREDIT.line + 18 });
      AT.grain(g, AT.frameOf(t));
    },
  };
})();
