// episodes/pompeii/scenes/helix.js — crtež scene `dna` (vox, schemas.md §10.2 `drawings`).
//
// Spirala DNK u crvenom polju ispod redova, iz probe `episodes/pompeii/proba/vox.html` (`helix`):
// razvija se sleva za 1,1 s od reči „ancient DNA" i posle toga se okreće do reza, da polje ne stoji mrtvo.
(function () {
  'use strict';

  AT.drawings.helix = (g, t, d, api) => {
    const { COLORS } = api;
    const k = api.ease((t - d.t) / 1.1);
    api.log('drawing:helix', 'grow', k);
    if (k <= 0) return;
    const x0 = d.x ?? 90;
    const y0 = d.y ?? 900;
    const len = (d.len ?? 640) * k;
    g.save();
    g.lineCap = 'round';
    for (let x = 0; x <= len; x += 34) {
      const a = x / 70 - t * 2.2;
      g.strokeStyle = 'rgba(246,239,220,.55)';
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(x0 + x, y0 + Math.sin(a) * 56);
      g.lineTo(x0 + x, y0 - Math.sin(a) * 56);
      g.stroke();
    }
    for (const [sign, color] of [[1, COLORS.cream], [-1, COLORS.marker]]) {
      g.strokeStyle = color;
      g.lineWidth = 11;
      g.beginPath();
      for (let x = 0; x <= len; x += 6) {
        const y = y0 + sign * Math.sin(x / 70 - t * 2.2) * 56;
        if (x) g.lineTo(x0 + x, y); else g.moveTo(x0 + x, y);
      }
      g.stroke();
    }
    g.restore();
  };
})();
