// episodes/pompeii/scenes/pumice.js — crtež scene `pumice` (vox, schemas.md §10.2 `drawings`).
//
// Dva dela, jer naracija ima dva: kamen izbliza („pumice… full of holes… an inch"), pa sloj koji raste
// pored čoveka do skoro devet stopa („did not stop… nine feet deep"). Čovek je figura `townsman` iz
// `figures` (sidro 0.70/0.93, visina 0.47 kadra); sloj se crta iznad nje i prekrije je, providan toliko
// da se obris čoveka i dalje nazire kao mera. Devet stopa je odnos prema čoveku od oko 5,6 stopa.
(function () {
  'use strict';

  const STONE = { x: 1390, y: 470, r: 210 };
  const MAN = { feet: 0.93, h: 0.47, ft: 5.6 };
  const LAYER = { x0: 1060, x1: 1840 };
  const MEASURE_X = 1000;

  let cache = null;
  function build(api) {
    const rnd = api.rng(79);
    const outline = Array.from({ length: 22 }, (_, i) => {
      const a = (i / 22) * Math.PI * 2;
      const k = 0.82 + rnd() * 0.3;
      return [Math.cos(a) * STONE.r * k, Math.sin(a) * STONE.r * k * 0.86];
    });
    const holes = Array.from({ length: 30 }, () => {
      const a = rnd() * Math.PI * 2;
      const d = Math.sqrt(rnd()) * STONE.r * 0.72;
      return { x: Math.cos(a) * d, y: Math.sin(a) * d * 0.8, rx: 7 + rnd() * 16, ry: 5 + rnd() * 10, rot: rnd() * 3, s: rnd() };
    });
    const pebbles = Array.from({ length: 1400 }, () => ({
      x: LAYER.x0 + rnd() * (LAYER.x1 - LAYER.x0), u: rnd(), r: 5 + rnd() * 11, c: rnd(), rot: rnd() * 3,
    }));
    return { outline, holes, pebbles };
  }

  function blob(g, pts) {
    g.beginPath();
    pts.forEach(([x, y], i) => {
      const [nx, ny] = pts[(i + 1) % pts.length];
      const mx = (x + nx) / 2;
      const my = (y + ny) / 2;
      if (i === 0) g.moveTo(mx, my); else g.quadraticCurveTo(x, y, mx, my);
    });
    const [x0, y0] = pts[0];
    const [x1, y1] = pts[1];
    g.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
    g.closePath();
  }

  AT.drawings.pumice = (g, t, d, api) => {
    const { W, H, COLORS } = api;
    cache = cache || build(api);

    // --- kamen izbliza: ulazi na „pumice", odlazi nagore na „But they did"
    const enter = api.progress(t, d.t, 0.5);
    const away = api.progress(t, d.away_t, d.away_dur);
    api.log('drawing:pumice', 'stone', enter, { away });
    if (enter > 0 && away < 1) {
      const k = api.back(enter);
      const e = api.ease(away);
      g.save();
      g.globalAlpha *= 1 - e;
      g.translate(STONE.x, STONE.y - e * 260);
      g.rotate(-0.08 + 0.04 * Math.sin(t * 0.7));
      g.scale(k, k);
      Object.assign(g, { shadowColor: 'rgba(0,0,0,.35)', shadowBlur: 30, shadowOffsetY: 20 });
      g.fillStyle = '#d9d2c1';
      blob(g, cache.outline);
      g.fill();
      g.shadowColor = 'transparent';
      g.lineWidth = 7;
      g.strokeStyle = COLORS.ink;
      g.stroke();
      const holes = api.progress(t, d.holes_t, 0.8);
      api.log('drawing:pumice', 'holes', holes);
      for (const h of cache.holes) {
        const p = api.clamp((holes - h.s * 0.6) / 0.4);
        if (p <= 0) continue;
        g.fillStyle = '#6f685b';
        g.beginPath();
        g.ellipse(h.x, h.y, h.rx * api.out(p), h.ry * api.out(p), h.rot, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();

      // lenjir ispod kamena: zagrada širine kamena i natpis „1 IN"
      const ruler = api.progress(t, d.ruler_t, 0.6);
      api.log('drawing:pumice', 'ruler', ruler);
      if (ruler > 0) {
        const y = STONE.y + STONE.r + 40 - e * 260;
        const x0 = STONE.x - STONE.r;
        const x1 = STONE.x + STONE.r;
        g.save();
        g.globalAlpha *= 1 - e;
        AT.line(g, [[x0, y - 26], [x0, y + 26]], api.clamp(ruler * 3), { color: COLORS.ink, width: 8 });
        AT.line(g, [[x0, y], [x1, y]], api.ease(ruler), { color: COLORS.ink, width: 8 });
        AT.line(g, [[x1, y - 26], [x1, y + 26]], api.clamp(ruler * 3 - 2), { color: COLORS.ink, width: 8 });
        g.globalAlpha *= api.clamp(ruler * 2 - 1);
        AT.text(g, { text: '1 IN', x: STONE.x, y: y + 70, size: 64, spacing: 3, align: 'center', color: COLORS.ink });
        g.restore();
      }
    }

    // --- sloj: tlo na „But they did", rast od „did not stop" do skoro devet stopa
    const feet = MAN.feet * H;
    const full = (MAN.h * H * 9) / MAN.ft;
    const ground = api.progress(t, d.away_t, d.away_dur);
    if (ground > 0) {
      AT.line(g, [[LAYER.x0 - 40, feet], [LAYER.x1 + 40, feet]], api.ease(ground), { color: COLORS.ink, width: 8 });
    }
    const rise = api.ease(api.progress(t, d.rise_t, d.rise_dur));
    api.log('drawing:pumice', 'rise', rise);
    if (rise > 0) {
      const top = feet - full * rise;
      g.save();
      g.beginPath();
      g.rect(LAYER.x0, top - 14, LAYER.x1 - LAYER.x0, feet - top + 14);
      g.clip();
      g.globalAlpha *= 0.84;
      g.fillStyle = '#c9c1ae';
      g.fillRect(LAYER.x0, top, LAYER.x1 - LAYER.x0, feet - top);
      for (const p of cache.pebbles) {
        const y = feet - p.u * full;
        if (y < top - p.r) continue;
        g.fillStyle = p.c < 0.33 ? '#a99f89' : p.c < 0.66 ? '#ddd5c4' : '#b9b09b';
        g.beginPath();
        g.ellipse(p.x, y, p.r, p.r * 0.75, p.rot, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
      AT.line(g, [[LAYER.x0, top], [LAYER.x1, top]], 1, { color: COLORS.ink, width: 5 });
    }

    // --- mera: na „nine feet" crta se uspravna strelica od tla do vrha sloja
    const m = api.progress(t, d.measure_t, 0.6);
    api.log('drawing:pumice', 'measure', m);
    if (m > 0) {
      const top = feet - full;
      AT.line(g, [[MEASURE_X, feet], [MEASURE_X, top]], api.ease(m), { color: COLORS.red, width: 10 });
      AT.line(g, [[MEASURE_X - 26, feet], [MEASURE_X + 26, feet]], 1, { color: COLORS.red, width: 10 });
      if (m >= 1) AT.line(g, [[MEASURE_X - 26, top], [MEASURE_X + 26, top]], 1, { color: COLORS.red, width: 10 });
    }
  };
})();
