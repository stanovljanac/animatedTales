// episodes/pompeii/scenes/hollows.js — crtež scene `hollows` (vox, schemas.md §10.2 `drawings`).
//
// Presek pepela sa telom u njemu, pa isti oblik kao šupljina, pa gips koji je puni odozdo, pa gotov
// odlivak: četiri stanja iste figure `lying` (isečak iz Flow-a, `d.src`). Telo je ista figura obojena
// tamnosmeđe, šupljina tamna sa svetlim obodom, gips bela boja koja raste odozdo; tek na kraju se vidi
// sama figura, svetli gips sa senkama. Potpis „Drawing, not an actual cast" nosi scena (`captions`).
(function () {
  'use strict';

  const BOX = { x0: 990, y0: 150, x1: 1840, y1: 930 };
  const FIG = { cx: 1415, cy: 600, w: 700 };
  const BANDS = ['#9a8f7c', '#8b7f6a', '#a59a85', '#7f735f', '#968a74', '#857a65'];

  const tints = new Map();
  /** Ista figura obojena jednom bojom (`source-atop`); keš po boji. */
  function tinted(src, color) {
    if (tints.has(color)) return tints.get(color);
    const c = document.createElement('canvas');
    c.width = src.width; c.height = src.height;
    const x = c.getContext('2d');
    x.drawImage(src, 0, 0);
    x.globalCompositeOperation = 'source-atop';
    x.fillStyle = color;
    x.fillRect(0, 0, c.width, c.height);
    tints.set(color, c);
    return c;
  }

  let grain = null;

  AT.drawings.hollows = (g, t, d, api) => {
    const img = api.image(d.src);
    if (!img) throw new Error(`hollows: nema medija ${d.src}`);
    // Bez bele ivice isečka: telo leži u pepelu, nije nalepljeno na papir.
    const src = img.keySource || img;
    const scale = FIG.w / src.width;
    const w = src.width * scale;
    const h = src.height * scale;
    const x = FIG.cx - w / 2;
    const y = FIG.cy - h / 2;

    // presek pepela
    const enter = api.out(api.progress(t, d.t, 0.5));
    g.save();
    g.globalAlpha *= enter;
    const bh = (BOX.y1 - BOX.y0) / BANDS.length;
    BANDS.forEach((c, i) => { g.fillStyle = c; g.fillRect(BOX.x0, BOX.y0 + i * bh, BOX.x1 - BOX.x0, bh + 1); });
    if (!grain) {
      const rnd = api.rng(63);
      grain = Array.from({ length: 2600 }, () => ({ x: BOX.x0 + rnd() * (BOX.x1 - BOX.x0), y: BOX.y0 + rnd() * (BOX.y1 - BOX.y0), r: 1 + rnd() * 3, c: rnd() }));
    }
    for (const p of grain) { g.fillStyle = p.c < 0.5 ? 'rgba(60,50,40,.35)' : 'rgba(240,232,214,.3)'; g.fillRect(p.x, p.y, p.r, p.r); }
    g.lineWidth = 6;
    g.strokeStyle = api.COLORS.ink;
    g.strokeRect(BOX.x0, BOX.y0, BOX.x1 - BOX.x0, BOX.y1 - BOX.y0);

    const rot = api.ease(api.progress(t, d.rot_t, d.rot_dur));
    const pour = api.ease(api.progress(t, d.pour_t, d.pour_dur));
    const reveal = api.ease(api.progress(t, d.reveal_t, d.reveal_dur));
    api.log('drawing:hollows', 'state', 1, { rot, pour, reveal });

    // telo → šupljina
    if (rot < 1) { g.save(); g.globalAlpha *= 1 - rot; g.drawImage(tinted(src, '#5b4636'), x, y, w, h); g.restore(); }
    if (rot > 0) {
      g.save();
      g.globalAlpha *= rot;
      for (let i = 0; i < 12; i += 1) {
        const a = (i / 12) * Math.PI * 2;
        g.drawImage(tinted(src, '#e8dcc2'), x + Math.cos(a) * 4, y + Math.sin(a) * 4, w, h);
      }
      g.drawImage(tinted(src, '#1d1915'), x, y, w, h);
      g.restore();
    }

    // gips: mlaz odozgo do sredine šupljine, pa puni odozdo
    if (pour > 0 && reveal < 1) {
      const stream = api.clamp(pour * 4);
      AT.line(g, [[FIG.cx, BOX.y0], [FIG.cx, BOX.y0 + (y + h * 0.4 - BOX.y0) * stream]], 1,
        { color: '#f4efe4', width: 16 * (1 - api.clamp((pour - 0.85) / 0.15)) + 0.01 });
      const level = y + h - h * api.clamp((pour - 0.15) / 0.85);
      g.save();
      g.beginPath();
      g.rect(x - 10, level, w + 20, y + h - level + 10);
      g.clip();
      g.drawImage(tinted(src, '#f4efe4'), x, y, w, h);
      g.restore();
    }

    // gotov odlivak: sama figura, malo podignuta iz preseka
    if (reveal > 0) {
      g.save();
      g.globalAlpha *= reveal;
      Object.assign(g, { shadowColor: 'rgba(0,0,0,.4)', shadowBlur: 30, shadowOffsetY: 18 });
      g.drawImage(src, x, y - 24 * reveal, w, h);
      g.restore();
    }
    g.restore();
  };
})();
