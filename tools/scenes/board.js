// tools/scenes/board.js — tabla sa dokazima (vrsta `board`, schemas.md §10.2).
//
// Svet je tabla 1920×1080 (plutana podloga se proteže i van nje, da kamera na ivici ne vidi crno).
// `at` stavke je njen centar u udelima table. Kamera (`camera`) prilazi stavci tako da njena kutija
// zauzme oko 60% visine kadra, najviše zum 1.8; `all` je cela tabla. Izgled iz probe
// `episodes/pompeii/proba/tabla.html`, preveden sa DOM-a na platno (determinizam, `AT.hash`).
(function () {
  'use strict';

  const { W, H, COLORS } = AT;
  const PAD = { x: 300, y: 200 };
  const MAX_ZOOM = 1.8;
  const SHADOW = { color: 'rgba(0,0,0,.6)', blur: 40, x: 0, y: 22 };

  /** Tačkice teksture (proba `noise`). */
  function noise(g, w, h, n, size, colors, alpha, rnd) {
    g.globalAlpha = alpha;
    for (let i = 0; i < n; i += 1) {
      g.fillStyle = colors[i % colors.length];
      g.fillRect(rnd() * w, rnd() * h, rnd() * size + 1, rnd() * size + 1);
    }
    g.globalAlpha = 1;
  }

  function cork() {
    const c = document.createElement('canvas');
    c.width = W + 2 * PAD.x; c.height = H + 2 * PAD.y;
    const g = c.getContext('2d');
    g.fillStyle = '#3a2a1c';
    g.fillRect(0, 0, c.width, c.height);
    noise(g, c.width, c.height, 90000, 5, ['#1d130b', '#6b5034', '#4a3420', '#8a6a45'], 0.35, AT.rng(7));
    return c;
  }

  // ------------------------------------------------------------ stavke

  const STAMP = { size: 78, padX: 44, h: 118, bg: '#f4ecd8' };

  /** Kutija stavke u svetu table: centar, širina, visina, ugao. Raspored zavisi od vrste stavke. */
  function layout(item) {
    const cx = item.at[0] * W;
    const cy = item.at[1] * H;
    // Podrazumevan ugao je mali i stalan za isti id: tabla bez ijedne nakrivljene kartice izgleda kao slajd.
    const rot = item.rotate ?? ((AT.rng(AT.seedOf(item.id))() - 0.5) * 5);
    if (item.type === 'stamp') {
      const w = AT.measure(item.text_plain ?? item.text ?? '', { size: STAMP.size, spacing: 3 }) + 2 * STAMP.padX;
      return { cx, cy, w, h: STAMP.h, rot };
    }
    const lay = AT.boardCard ? AT.boardCard.layout(item) : { w: 0.32 * W, h: 200 };
    return Object.assign({ cx, cy, rot }, lay);
  }

  /** Pad sa ulaskom (proba `drops`): spušta se 46 px, ispravi ugao, smanji se sa 1.2 na 1. */
  function dropped(g, box, p, draw) {
    if (!(p > 0)) return;
    const k = AT.out(p);
    g.save();
    g.globalAlpha *= AT.clamp(p / (0.12 / 0.45));
    g.translate(box.cx, box.cy + (1 - k) * -46);
    g.rotate(((box.rot + (1 - k) * 5) * Math.PI) / 180);
    g.scale(1 + (1 - k) * 0.2, 1 + (1 - k) * 0.2);
    draw(g);
    g.restore();
  }

  function drawStamp(g, item, box) {
    g.save();
    Object.assign(g, { shadowColor: SHADOW.color, shadowBlur: SHADOW.blur, shadowOffsetY: SHADOW.y });
    g.fillStyle = STAMP.bg;
    g.fillRect(-box.w / 2, -box.h / 2, box.w, box.h);
    g.restore();
    AT.text(g, { text: item.text_plain ?? item.text ?? '', x: 0, y: 0, size: STAMP.size, color: COLORS.red, align: 'center',
      baseline: 'middle', spacing: 3 });
  }

  // ------------------------------------------------------------ kamera

  function viewOf(entry, boxes) {
    if (entry.to === 'all') return { x: W / 2, y: H / 2, zoom: entry.zoom ?? 1 };
    const b = boxes.get(entry.to);
    const fit = Math.min(MAX_ZOOM, (0.6 * H) / b.h, (0.85 * W) / b.w);
    return clampView({ x: b.cx, y: b.cy, zoom: entry.zoom ?? Math.max(1, fit) });
  }

  /** Kadar ne izlazi iz plutane podloge. */
  function clampView(v) {
    const hw = W / 2 / v.zoom;
    const hh = H / 2 / v.zoom;
    return { x: AT.clamp(v.x, -PAD.x + hw, W + PAD.x - hw), y: AT.clamp(v.y, -PAD.y + hh, H + PAD.y - hh), zoom: v.zoom };
  }

  const mix = (a, b, p) => ({ x: AT.lerp(a.x, b.x, p), y: AT.lerp(a.y, b.y, p), zoom: AT.lerp(a.zoom, b.zoom, p) });

  /**
   * Pre prvog zapisa važi prvi zapis. Svaki sledeći kreće iz mesta gde je kamera bila **u trenutku
   * njegovog početka**, pa i prelaz koji počne pre kraja prethodnog nastavlja bez skoka.
   */
  function cameraAt(t, prep) {
    const list = prep.camera;
    if (!list.length) return { x: W / 2, y: H / 2, zoom: 1 };
    let cur = null;
    let from = list[0].view;
    for (const c of list) {
      if (t < c.t - 1e-9) break;
      if (cur) from = mix(from, cur.view, AT.ease(AT.progress(c.t, cur.t, cur.dur)));
      cur = c;
    }
    return cur ? mix(from, cur.view, AT.ease(AT.progress(t, cur.t, cur.dur))) : list[0].view;
  }

  // ------------------------------------------------------------ vrsta

  AT.kinds.board = {
    prepare(scene) {
      const boxes = new Map();
      for (const item of scene.items || []) boxes.set(item.id, layout(item));
      const camera = (scene.camera || []).slice().sort((a, b) => a.t - b.t)
        .map((c) => Object.assign({}, c, { view: viewOf(c, boxes) }));
      const cards = AT.boardCard ? AT.boardCard.prepare(scene, boxes) : null;
      return { bg: cork(), boxes, camera, cards };
    },

    draw(g, t, scene, prep) {
      const view = cameraAt(t, prep);
      AT.log('camera', 'view', 1, { x: view.x, y: view.y, zoom: view.zoom });
      const z = view.zoom * AT.drift(t, scene.len);
      g.save();
      g.setTransform(z, 0, 0, z, W / 2 - view.x * z, H / 2 - view.y * z);
      g.drawImage(prep.bg, -PAD.x, -PAD.y);
      for (const item of scene.items || []) {
        const p = AT.progress(t, item.t, item.dur);
        AT.log(item.id, 'enter', p);
        const box = prep.boxes.get(item.id);
        if (item.type === 'stamp') dropped(g, box, p, (gg) => drawStamp(gg, item, box));
        else if (AT.boardCard) dropped(g, box, p, (gg) => AT.boardCard.draw(gg, t, item, box, scene, prep));
      }
      if (AT.boardCard) AT.boardCard.overlay(g, t, scene, prep);
      g.restore();
      AT.captions(g, t, scene);
      AT.grain(g, AT.frameOf(t));
      AT.vignette(g, 0.66);
    },
  };
})();
