// episodes/pompeii/scenes/who-stayed.js — crtež scene `who-stayed` (vox, schemas.md §10.2 `drawings`).
//
// Sto figura, jedna je jedan od sto pronađenih (claims C23: 38% od 1.044 u sloju kamena, većina u
// zgradama). Na „a third" pocrveni 38, jedna po jedna odozdo, i stanu tačno na „recovered"; na
// „fallen stone" iza njih naraste sloj kamenja; na „inside buildings" oko njih se nacrta kuća. Crvene su
// donjih 38 mesta, da sloj raste odozdo kao pravi sloj, a ne da prekriva figure nasumice.
(function () {
  'use strict';

  const GRID = { x0: 1010, y0: 170, cols: 10, rows: 10, cw: 80, ch: 72 };
  const RED_N = 38;

  /** Redosled bojenja: donji red s leva, pa red iznad; 38 = tri cela reda i osam u četvrtom. */
  const order = [];
  for (let r = GRID.rows - 1; r >= 0; r -= 1) for (let c = 0; c < GRID.cols; c += 1) order.push([c, r]);
  const redAt = new Map(order.slice(0, RED_N).map(([c, r], i) => [`${c},${r}`, i]));

  function person(g, x, y, color) {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y - 44, 11, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(x - 15, y);
    g.lineTo(x - 13, y - 22);
    g.quadraticCurveTo(x, y - 34, x + 13, y - 22);
    g.lineTo(x + 15, y);
    g.closePath();
    g.fill();
  }

  let pebbles = null;

  AT.drawings['who-stayed'] = (g, t, d, api) => {
    const { COLORS } = api;
    const bottom = GRID.y0 + GRID.rows * GRID.ch;
    const bandTop = GRID.y0 + (GRID.rows - 4) * GRID.ch - 6;
    const left = GRID.x0 - 24;
    const right = GRID.x0 + GRID.cols * GRID.cw + 4;

    // sloj kamena iza donja četiri reda
    const stone = api.ease(api.progress(t, d.stone_t, d.stone_dur));
    api.log('drawing:who-stayed', 'stone', stone);
    if (stone > 0) {
      if (!pebbles) {
        const rnd = api.rng(38);
        pebbles = Array.from({ length: 420 }, () => ({ x: left + rnd() * (right - left), u: rnd(), r: 4 + rnd() * 8, c: rnd() }));
      }
      const top = bottom - (bottom - bandTop) * stone;
      g.save();
      g.fillStyle = '#c9c1ae';
      g.fillRect(left, top, right - left, bottom - top + 8);
      for (const p of pebbles) {
        const y = bottom + 4 - p.u * (bottom - bandTop);
        if (y < top) continue;
        g.fillStyle = p.c < 0.5 ? '#ada38d' : '#ddd5c4';
        g.beginPath();
        g.ellipse(p.x, y, p.r, p.r * 0.7, 0, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }

    // figure: ulaze odmah, pa 38 pocrveni jedna po jedna od „a third" do „recovered"
    const enter = api.progress(t, d.t, 0.6);
    const redSpan = Math.max(0.2, d.red_to_t - d.red_t);
    const red = api.clamp((t - d.red_t) / redSpan);
    api.log('drawing:who-stayed', 'red', red, { n: Math.floor(red * RED_N + 1e-9) });
    for (let r = 0; r < GRID.rows; r += 1) {
      for (let c = 0; c < GRID.cols; c += 1) {
        const k = api.clamp(enter * 2 - (r * GRID.cols + c) / 100);
        if (k <= 0) continue;
        const i = redAt.get(`${c},${r}`);
        const isRed = i !== undefined && t >= d.red_t && red * RED_N >= i + 1 - 1e-9;
        g.save();
        g.globalAlpha *= k;
        person(g, GRID.x0 + c * GRID.cw + GRID.cw / 2, GRID.y0 + (r + 1) * GRID.ch - 6, isRed ? COLORS.red : COLORS.ink);
        g.restore();
      }
    }

    // kuća oko crvenih: zidovi do vrha sloja, krov iznad
    const roof = api.progress(t, d.roof_t, d.roof_dur);
    api.log('drawing:who-stayed', 'roof', roof);
    if (roof > 0) {
      const top = bandTop - 10;
      const peak = top - 120;
      const mid = (left + right) / 2;
      const pts = [[left, bottom + 8], [left, top], [mid, peak], [right, top], [right, bottom + 8]];
      AT.line(g, pts, api.ease(roof), { color: COLORS.ink, width: 12 });
    }
  };
})();
