// tools/scenes/runtime.js — zajednički deo stranice scene (window.AT).
//
// Scena je čista funkcija vremena (spec scena §5 „Crtanje"): `renderAt(t)` crta ceo frejm od nule, pa isti
// trenutak daje istu sliku bez obzira na redosled. Zato `prepare` vrste radi samo ono što ne zavisi od
// vremena (teksture iz `AT.rng`), a zrno bira pločicu po indeksu frejma, ne po pozivu.
//
// Dnevnik frejma (`AT.log`) je spoj za testove: svaki element koji se crta upiše koliko je odmakao
// (linearno, pre krive), pa test meri vreme, a ne izgled. Na sliku ne utiče.
(function () {
  'use strict';

  const W = 1920;
  const H = 1080;
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');

  const AT = (window.AT = { kinds: {}, drawings: {}, W, H });

  // Paleta iz fx.mjs (krem, mastilo, crvena) + svetlija crvena na satelitu i žuti marker (spec §6).
  AT.COLORS = {
    cream: '#F7EEDB', ink: '#2B2018', red: '#C8291F', satRed: '#FF5436', marker: '#F2C21B',
    string: '#B01C10', charcoal: '#1B1714', darkRed: '#8D1408',
  };

  AT.clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  AT.lerp = (a, b, p) => a + (b - a) * p;
  /** Glatko u oba kraja (kamera, linije). */
  AT.ease = (x) => { x = AT.clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  /** Brz početak, mek kraj (pad, ulazak). */
  AT.out = (x) => 1 - Math.pow(1 - AT.clamp(x), 3);
  /** Pređe cilj za malo i vrati se (figura koja iskoči). */
  AT.back = (x) => { const c1 = 1.70158; const c3 = c1 + 1; x = AT.clamp(x); return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };

  /**
   * Koliko je radnja odmakla u trenutku `t`: 0 pre početka, 1 posle kraja. Radnja sa `dur: 0` je već
   * tu. Kraj se hvata sa tolerancijom: (1.45 − 1.0) / 0.45 je u pokretnom zarezu 0.9999999999999999.
   */
  AT.progress = (t, t0, dur) => {
    if (t0 === undefined || t0 === null) return 0;
    if (!(dur > 0)) return t >= t0 - 1e-9 ? 1 : 0;
    const x = (t - t0) / dur;
    return x >= 1 - 1e-6 ? 1 : AT.clamp(x);
  };

  /** Deterministički generator (Park–Miller), isti niz za isti `seed`. */
  AT.rng = (seed) => {
    let s = Math.abs(Math.floor(seed)) % 2147483647 || 1;
    return () => (s = (s * 48271) % 2147483647) / 2147483647;
  };
  /** Broj iz teksta, da isti id uvek dobije isti ugao i istu teksturu. */
  AT.seedOf = (text) => [...String(text)].reduce((h, c) => (h * 31 + c.codePointAt(0)) % 2147483647, 7);

  let entries = [];
  AT.log = (id, what, p, extra) => { entries.push(Object.assign({ id, what, p }, extra || {})); };

  // ------------------------------------------------------------ crtanje

  /** Tekst; `opts.shadow` = { color, blur, x, y }. Vraća širinu. */
  AT.text = (g, { text, x, y, size = 36, font = 'Barlow C', weight = '', color = AT.COLORS.cream, align = 'left',
    baseline = 'alphabetic', shadow = null, alpha = 1, spacing = 0 }) => {
    g.save();
    g.font = `${weight ? `${weight} ` : ''}${size}px '${font}'`;
    g.fillStyle = color;
    g.textAlign = align;
    g.textBaseline = baseline;
    g.globalAlpha *= alpha;
    if (spacing) g.letterSpacing = `${spacing}px`;
    if (shadow) Object.assign(g, { shadowColor: shadow.color, shadowBlur: shadow.blur, shadowOffsetX: shadow.x || 0, shadowOffsetY: shadow.y || 0 });
    g.fillText(text, x, y);
    const w = g.measureText(text).width;
    g.restore();
    return w;
  };

  AT.measure = (text, { size = 36, font = 'Barlow C', weight = '', spacing = 0 } = {}) => {
    ctx.save();
    ctx.font = `${weight ? `${weight} ` : ''}${size}px '${font}'`;
    if (spacing) ctx.letterSpacing = `${spacing}px`;
    const w = ctx.measureText(text).width;
    ctx.restore();
    return w;
  };

  const lengths = (pts) => {
    const acc = [0];
    for (let i = 1; i < pts.length; i += 1) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return acc;
  };

  /** Deo izlomljene linije do udela `p` njene dužine (tačke se ne izmišljaju: prava ostaje prava). */
  AT.cut = (pts, p) => {
    if (p >= 1) return pts.slice();
    const acc = lengths(pts);
    const want = acc[acc.length - 1] * AT.clamp(p);
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i += 1) {
      if (acc[i] <= want) { out.push(pts[i]); continue; }
      const k = (want - acc[i - 1]) / (acc[i] - acc[i - 1] || 1);
      out.push([AT.lerp(pts[i - 1][0], pts[i][0], k), AT.lerp(pts[i - 1][1], pts[i][1], k)]);
      break;
    }
    return out;
  };

  /** Izlomljena linija do udela `p`; `opts` = { color, width, cap, dash, shadow, alpha }. */
  AT.line = (g, pts, p, { color = AT.COLORS.red, width = 6, cap = 'round', dash = null, shadow = null, alpha = 1 } = {}) => {
    if (!(p > 0) || pts.length < 2) return;
    const part = AT.cut(pts, p);
    g.save();
    g.globalAlpha *= alpha;
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineCap = cap;
    g.lineJoin = 'round';
    if (dash) g.setLineDash(dash);
    if (shadow) Object.assign(g, { shadowColor: shadow.color, shadowBlur: shadow.blur, shadowOffsetX: shadow.x || 0, shadowOffsetY: shadow.y || 0 });
    g.beginPath();
    g.moveTo(part[0][0], part[0][1]);
    for (const q of part.slice(1)) g.lineTo(q[0], q[1]);
    g.stroke();
    g.restore();
  };

  /** Krug nacrtan rukom (isti oblik kao `handCircle` u fx.mjs): malo više od punog kruga. */
  AT.handCirclePoints = (cx, cy, rx, ry) => {
    const pts = [];
    const turn = Math.PI * 2 * 1.07;
    for (let i = 0; i <= 64; i += 1) {
      const t = i / 64;
      const a = -2.1 + turn * t;
      const k = 1 + 0.05 * Math.sin(a * 1.3) + 0.07 * (t - 0.5);
      pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
    }
    return pts;
  };
  AT.handCircle = (g, cx, cy, rx, ry, p, opts = {}) => AT.line(g, AT.handCirclePoints(cx, cy, rx, ry), p,
    Object.assign({ color: AT.COLORS.red, width: 8 }, opts));

  // Zrno: šest pločica, nova svakih dva frejma (12 u sekundi kao u probi). Pravi se jednom.
  let tiles = null;
  const grainTiles = () => {
    if (tiles) return tiles;
    const rnd = AT.rng(11);
    tiles = [0, 1, 2, 3, 4, 5].map(() => {
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const x = c.getContext('2d');
      x.fillStyle = '#808080';
      x.fillRect(0, 0, W, H);
      x.globalAlpha = 0.8;
      for (let i = 0; i < 60000; i += 1) {
        x.fillStyle = i % 2 ? '#000' : '#fff';
        x.fillRect(rnd() * W, rnd() * H, rnd() * 2 + 1, rnd() * 2 + 1);
      }
      return c;
    });
    return tiles;
  };
  AT.grain = (g, frame, alpha = 0.09) => {
    const tile = grainTiles()[Math.floor(frame / 2) % 6];
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'overlay';
    g.globalAlpha = alpha;
    g.drawImage(tile, 0, 0);
    g.restore();
  };

  AT.vignette = (g, k = 0.66) => {
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    const r = Math.hypot(W / 2, H / 2);
    const grad = g.createRadialGradient(W / 2, H / 2, r * 0.52, W / 2, H / 2, r);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,0,0,${k})`);
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    g.restore();
  };

  /** Kadar nikad ne stoji mrtav (spec §3.2 pravilo 5): +2% zuma tokom cele scene, do samog reza. */
  AT.drift = (t, len) => 1 + 0.02 * AT.clamp(t / len);

  /**
   * Potpisi scene (`captions`): dole levo, Courier Prime 22 px, novi iznad starog. `bottom` je razmak
   * poslednjeg reda od dna; mapa ga podiže iznad potpisa medija.
   */
  AT.captions = (g, t, scene, { bottom = 46 } = {}) => {
    const list = (scene.captions || []).filter((c) => t >= c.t - 1e-9);
    list.forEach((c, i) => {
      const p = AT.progress(t, c.t, c.dur);
      AT.log(`caption:${(scene.captions || []).indexOf(c)}`, 'enter', p);
      const y = H - bottom - (list.length - 1 - i) * 34;
      AT.text(g, { text: c.text, x: 64, y, size: 22, font: 'Courier P', color: AT.COLORS.cream, alpha: AT.out(p),
        shadow: { color: 'rgba(0,0,0,.85)', blur: 6, x: 0, y: 2 } });
    });
  };

  /** Otisak frejma (FNV-1a nad pikselima platna), za test determinizma. */
  AT.hash = () => {
    const d = ctx.getImageData(0, 0, W, H).data;
    let h = 0x811c9dc5;
    for (let i = 0; i < d.length; i += 1) { h ^= d[i]; h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16).padStart(8, '0');
  };

  // ------------------------------------------------------------ učitavanje i frejm

  const loadScript = (url) => new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = url;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`crtež se ne učitava: ${url}`));
    document.head.appendChild(s);
  });

  const loadImage = (id, url) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`medij ${id} se ne učitava: ${url}`));
    img.src = url;
  });

  let state = null;
  AT.frameOf = (t) => Math.round(t * (state ? state.payload.fps : 24));

  // Zelena podloga (figure sa Flow-a, `key: 'green'`): piksel je providan koliko je zeleniji od crvene i
  // plave; ostatak zelene se skida sa ivica (despill). Oko figure ide bela ivica isečenog papira (proba Vox).
  const KEY_EDGE = 12;
  AT.keyed = (img) => {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const src = document.createElement('canvas');
    src.width = w; src.height = h;
    const sg = src.getContext('2d', { willReadFrequently: true });
    sg.drawImage(img, 0, 0);
    const data = sg.getImageData(0, 0, w, h);
    const d = data.data;
    for (let i = 0; i < d.length; i += 4) {
      const [r, gr, b] = [d[i], d[i + 1], d[i + 2]];
      const spill = gr - Math.max(r, b);
      if (spill <= 20) continue;
      d[i + 3] = Math.round(d[i + 3] * AT.clamp(1 - (spill - 20) / 60));
      d[i + 1] = Math.max(r, b);
    }
    sg.putImageData(data, 0, 0);
    const out = document.createElement('canvas');
    out.width = w + 2 * KEY_EDGE; out.height = h + 2 * KEY_EDGE;
    const og = out.getContext('2d', { willReadFrequently: true });
    for (let i = 0; i < 24; i += 1) {
      const a = (i / 24) * Math.PI * 2;
      og.drawImage(src, KEY_EDGE + Math.cos(a) * KEY_EDGE, KEY_EDGE + Math.sin(a) * KEY_EDGE);
    }
    og.globalCompositeOperation = 'source-in';
    og.fillStyle = '#fffaf0';
    og.fillRect(0, 0, out.width, out.height);
    og.globalCompositeOperation = 'source-over';
    og.drawImage(src, KEY_EDGE, KEY_EDGE);
    out.keyEdge = KEY_EDGE;
    out.keySource = src;
    return out;
  };

  /** Neprozirnost (0–255) medija u tački izvorne slike, posle ključa; za test i za crteže epizode. */
  AT.alphaAt = (id, x, y) => {
    const img = state && state.assets.images[id];
    if (!img) throw new Error(`nema medija ${id}`);
    const src = img.keySource || img;
    const c = document.createElement('canvas');
    c.width = 1; c.height = 1;
    const g = c.getContext('2d');
    g.drawImage(src, -x, -y);
    return g.getImageData(0, 0, 1, 1).data[3];
  };

  window.loadScene = async (payload) => {
    await Promise.all(["36px 'Barlow C'", "36px 'Barlow M'", "22px 'Courier P'", "bold 22px 'Courier P'"].map((f) => document.fonts.load(f)));
    for (const url of Object.values(payload.drawings || {})) await loadScript(url);
    const assets = { images: {}, raw: {}, media: payload.media || {} };
    for (const [id, m] of Object.entries(payload.media || {})) {
      const img = await loadImage(id, m.url);
      assets.raw[id] = img;
      assets.images[id] = m.key === 'green' ? AT.keyed(img) : img;
    }
    const kind = AT.kinds[payload.kind];
    if (!kind) throw new Error(`vrsta ${payload.kind} nema crtač na stranici`);
    const prep = kind.prepare(payload.scene, assets);
    state = { payload, kind, prep, assets };
    window.renderAt(0);
    return true;
  };

  window.renderAt = (t) => {
    if (!state) throw new Error('scena nije učitana (loadScene)');
    entries = [];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    state.kind.draw(ctx, t, state.payload.scene, state.prep, state.assets);
    return entries;
  };
})();
