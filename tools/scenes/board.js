// tools/scenes/board.js — tabla sa dokazima (vrsta `board`, schemas.md §10.2).
//
// Svet je tabla 1920×1080 (plutana podloga se proteže i van nje, da kamera na ivici ne vidi crno).
// `at` stavke je njen centar u udelima table. Stavke su pečati (`stamp`) i kartice (`card`: pismo
// `paper`, zid `plaster` sa ugljem `write`, beleška `note`); konci (`strings`) idu od čiode do čiode,
// oznake (`marks`) precrtavaju ili zaokružuju celu stavku, deo kartice, tekst pečata ili raspon `{ime|…}` iz teksta. Kamera (`camera`) prilazi stavci tako da njena kutija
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
  const STAMP_TEXT = { size: STAMP.size, spacing: 3 };

  // Kartice (proba: pismo, zid, presuda). Boje i fontovi iz probe; visina po sadržaju.
  const CARD = {
    w: 0.32,
    shadow2: { color: 'rgba(0,0,0,.5)', blur: 8, y: 3 },
    title: { size: 36, font: 'Barlow C', spacing: 4, color: COLORS.darkRed, gap: 14 },
    caption: { size: 24, font: 'Courier P', h: 46, x: 30 },
    write: { h: 88, width: 9, color: COLORS.charcoal, gap: 26 },
    pin: { r: 13, top: 21 },
    paper: { bg: '#efe6d0', pad: [44, 46], align: 'left', text: { size: 36, font: 'Courier P', lh: 56, color: COLORS.ink } },
    plaster: { bg: '#e2d8c4', pad: [56, 52], align: 'left', text: { size: 36, font: 'Courier P', lh: 56, color: COLORS.ink } },
    note: { bg: '#f7f0de', pad: [34, 40], align: 'center', text: { size: 122, font: 'Barlow C', lh: 150, color: COLORS.ink } },
  };

  /** Prelom teksta u redove koji staju u `maxW`; red pamti svoj raspon znakova u `plain` (za oznake). */
  function wrap(plain, style, maxW) {
    const words = [...plain.matchAll(/\S+/g)].map((m) => ({ from: m.index, to: m.index + m[0].length }));
    const lines = [];
    let i = 0;
    while (i < words.length) {
      let j = i;
      while (j + 1 < words.length && AT.measure(plain.slice(words[i].from, words[j + 1].to), style) <= maxW) j += 1;
      lines.push({ from: words[i].from, to: words[j].to });
      i = j + 1;
    }
    return lines;
  }

  /**
   * Raspored kartice u njenim koordinatama (0,0 = gornji levi ugao): delovi `title`, `write`, `text`,
   * redovi teksta i pravougaonik svakog dela i raspona `{ime|…}` — na njih pokazuju oznake (`marks`).
   */
  function cardLayout(item) {
    const look = CARD[item.paper] || CARD.paper;
    const [padY, padX] = look.pad;
    const writeW = item.write_glyphs ? (item.write_w * CARD.write.h) / 100 : 0;
    // Potpis je jedan red bez preloma, pa kartica uža od njega ostavlja rep potpisa van papira
    // (pompeii date-2, 23. dec 2026: „inferred from the charcoal, no…"). Kartica se širi kao i za ugalj.
    const capW = item.caption ? AT.measure(item.caption, CARD.caption) + 2 * CARD.caption.x : 0;
    const w = Math.max((item.w ?? CARD.w) * W, writeW + 2 * padX, capW);
    const inner = w - 2 * padX;
    const rects = {};
    const xOf = (width) => (look.align === 'center' ? (w - width) / 2 : padX);
    let y = padY;
    let title = null;
    if (item.title) {
      const tw = AT.measure(item.title, CARD.title);
      title = { x: xOf(tw), y, w: tw, h: CARD.title.size * 1.2 };
      rects.title = title;
      y += title.h + CARD.title.gap;
    }
    let write = null;
    if (item.write_glyphs) {
      write = { x: xOf(writeW), y, w: writeW, h: CARD.write.h };
      rects.write = write;
      y += write.h + CARD.write.gap;
    }
    const lines = [];
    const plain = item.text_plain ?? '';
    if (plain) {
      const st = look.text;
      for (const ln of wrap(plain, st, inner)) {
        const lw = AT.measure(plain.slice(ln.from, ln.to), st);
        lines.push(Object.assign(ln, { x: xOf(lw), y, w: lw, h: st.lh }));
        y += st.lh;
      }
      // Oznake obuhvataju slova (visina fonta), ne prored: krug oko velikog teksta inače seče naslov.
      rects.text = union(lines.map((l) => ({ x: l.x, y: l.y + (l.h - st.size) / 2, w: l.w, h: st.size })));
      for (const sp of item.text_spans || []) {
        const parts = [];
        for (const ln of lines) {
          const a = Math.max(sp.from, ln.from);
          const b = Math.min(sp.to, ln.to);
          if (a >= b) continue;
          const x0 = ln.x + AT.measure(plain.slice(ln.from, a), st);
          const x1 = ln.x + AT.measure(plain.slice(ln.from, b), st);
          parts.push({ x: x0, y: ln.y + (ln.h - st.size) / 2, w: x1 - x0, h: st.size });
        }
        if (parts.length) rects[sp.name] = Object.assign(union(parts), { parts });
      }
    } else if (write) {
      y -= CARD.write.gap; // poslednji deo ne nosi razmak ispod sebe
    } else if (title) {
      y -= CARD.title.gap;
    }
    const h = y + padY + (item.caption ? CARD.caption.h : 0);
    return { w, h, look, title, write, lines, rects };
  }

  function union(rs) {
    const x = Math.min(...rs.map((r) => r.x));
    const y = Math.min(...rs.map((r) => r.y));
    return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
  }

  /** Kutija stavke u svetu table: centar, širina, visina, ugao. Raspored zavisi od vrste stavke. */
  function layout(item) {
    const cx = item.at[0] * W;
    const cy = item.at[1] * H;
    // Podrazumevan ugao je mali i stalan za isti id: tabla bez ijedne nakrivljene kartice izgleda kao slajd.
    const rot = item.rotate ?? ((AT.rng(AT.seedOf(item.id))() - 0.5) * 5);
    if (item.type === 'stamp') {
      const plain = item.text_plain ?? item.text ?? '';
      const tw = AT.measure(plain, STAMP_TEXT);
      const w = tw + 2 * STAMP.padX;
      return { cx, cy, w, h: STAMP.h, rot, rects: stampRects(item, plain, tw, w) };
    }
    const card = cardLayout(item);
    return { cx, cy, w: card.w, h: card.h, rot, card, rects: card.rects };
  }


  /** Pravougaonici pečata u njegovim koordinatama: tekst (jedan red u sredini) i svaki raspon `{ime|…}`. */
  function stampRects(item, plain, tw, w) {
    const x0 = (w - tw) / 2;
    const y = (STAMP.h - STAMP.size) / 2;
    const rects = { text: { x: x0, y, w: tw, h: STAMP.size } };
    for (const sp of item.text_spans || []) {
      const a = x0 + AT.measure(plain.slice(0, sp.from), STAMP_TEXT);
      rects[sp.name] = { x: a, y, w: AT.measure(plain.slice(sp.from, sp.to), STAMP_TEXT), h: STAMP.size };
    }
    return rects;
  }

  /**
   * Meta oznake u koordinatama stavke: `<id>` je cela stavka (kartica ili pečat), inače deo po imenu.
   * Provera u `scene.mjs` pušta samo delove koji se crtaju; `null` ovde znači grešku u toj proveri.
   */
  const markRect = (box, part) => (part === undefined ? { x: 0, y: 0, w: box.w, h: box.h } : box.rects[part] ?? null);

  /** Položaj stavke u padu (proba `drops`): spušta se 46 px, ispravi ugao, smanji se sa 1.2 na 1. */
  function fall(box, p) {
    const k = AT.out(p);
    return { x: box.cx, y: box.cy + (1 - k) * -46, rot: box.rot + (1 - k) * 5, scale: 1 + (1 - k) * 0.2 };
  }

  /** Tačka kartice (njene koordinate, 0,0 = gornji levi ugao) u svetu table, u trenutku pada `p`. */
  function toWorld(box, p, x, y) {
    const f = fall(box, p);
    const a = (f.rot * Math.PI) / 180;
    const lx = (x - box.w / 2) * f.scale;
    const ly = (y - box.h / 2) * f.scale;
    return [f.x + lx * Math.cos(a) - ly * Math.sin(a), f.y + lx * Math.sin(a) + ly * Math.cos(a)];
  }

  /**
   * Čioda kartice tamo gde je kartica u tom trenutku, pa konac koji krene dok kartica pada ide sa njom.
   * Pečat nema čiodu: konac ide na sredinu ivice okrenute ka drugom kraju (`other`, centar druge stavke),
   * inače konac ka kartici ispod pečata precrta njegov tekst (pompeii date-2, 26. dec 2026: 17 → 24. oktobar).
   */
  const pinOf = (item, box, p, other) =>
    toWorld(box, p, box.w / 2, item.type !== 'stamp' ? CARD.pin.top : other.cy > box.cy ? box.h : 0);

  /** Stavka u padu sa ulaskom; pojavi se za prvih 0.12 s od 0.45 (proba). */
  function dropped(g, box, p, draw) {
    if (!(p > 0)) return;
    const f = fall(box, p);
    g.save();
    g.globalAlpha *= AT.clamp(p / (0.12 / 0.45));
    g.translate(f.x, f.y);
    g.rotate((f.rot * Math.PI) / 180);
    g.scale(f.scale, f.scale);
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

  function drawPin(g, x, y) {
    g.save();
    Object.assign(g, { shadowColor: 'rgba(0,0,0,.55)', shadowBlur: 8, shadowOffsetX: 3, shadowOffsetY: 7 });
    const grad = g.createRadialGradient(x - 4, y - 4, 1, x, y, CARD.pin.r);
    grad.addColorStop(0, '#ff7a66');
    grad.addColorStop(1, COLORS.darkRed);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, CARD.pin.r, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  /** Malter (proba `plaster`): sive i oker tačkice preko svetle podloge, stalne za isti id. */
  function plasterTexture(item, w, h) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(w); c.height = Math.ceil(h);
    const g = c.getContext('2d');
    g.fillStyle = CARD.plaster.bg;
    g.fillRect(0, 0, c.width, c.height);
    noise(g, c.width, c.height, Math.round((9000 * w * h) / (600 * 330)), 4, ['#8d7a63', '#cdbb9f', '#9c8a70'], 0.5, AT.rng(AT.seedOf(`plaster:${item.id}`)));
    return c;
  }

  /**
   * Potezi uglja u koordinatama kartice, redom pisanja: `[{pts, len, seg: [{pts, n}]}]`. Svaki potez je
   * isečen na komade od ~12 px sa sopstvenim šumom, da krunjenje ne gasi ceo potez odjednom.
   */
  function charcoalStrokes(item, rect) {
    const k = CARD.write.h / 100;
    const rnd = AT.rng(AT.seedOf(`char:${item.id}`));
    const out = [];
    for (const gl of item.write_glyphs) {
      for (const st of gl.strokes) {
        const pts = st.map(([x, y]) => [rect.x + (gl.x + x) * k, rect.y + y * k]);
        let len = 0;
        const seg = [];
        for (let i = 1; i < pts.length; i += 1) {
          const [a, b] = [pts[i - 1], pts[i]];
          const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const n = Math.max(1, Math.round(d / 12));
          for (let j = 0; j < n; j += 1) {
            seg.push({ pts: [[AT.lerp(a[0], b[0], j / n), AT.lerp(a[1], b[1], j / n)], [AT.lerp(a[0], b[0], (j + 1) / n), AT.lerp(a[1], b[1], (j + 1) / n)]],
              n: rnd() * 0.8, jx: (rnd() - 0.5) * 4, jy: (rnd() - 0.5) * 4 });
          }
          len += d;
        }
        out.push({ pts, len, seg });
      }
    }
    return out;
  }

  /** Ugalj do udela `p` ukupne dužine; krunjenje `q` spušta neprozirnost komada ka 35%, svaki svojim tempom. */
  function drawCharcoal(g, strokes, p, q) {
    const total = strokes.reduce((a, s) => a + s.len, 0);
    let left = total * p;
    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = CARD.write.color;
    for (const s of strokes) {
      if (left <= 0) break;
      const part = Math.min(1, left / s.len);
      left -= s.len;
      const segs = s.seg.slice(0, Math.ceil(s.seg.length * part));
      const lastK = s.seg.length * part - (segs.length - 1);
      segs.forEach((sg, i) => {
        const pts = i === segs.length - 1 ? AT.cut(sg.pts, lastK) : sg.pts;
        const alpha = 1 - 0.65 * AT.clamp(q * (1 + sg.n));
        g.globalAlpha = 0.9 * alpha;
        g.lineWidth = CARD.write.width;
        g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); g.lineTo(pts[1][0], pts[1][1]); g.stroke();
        // Rub uglja: tanji, pomeren potez slabije neprozirnosti.
        g.globalAlpha = 0.35 * alpha;
        g.lineWidth = 3;
        g.beginPath(); g.moveTo(pts[0][0] + sg.jx, pts[0][1] + sg.jy); g.lineTo(pts[1][0] + sg.jx, pts[1][1] + sg.jy); g.stroke();
      });
    }
    g.restore();
    // Mrvice padaju dok se ugalj kruni.
    if (q > 0) {
      const rnd = AT.rng(97);
      const all = strokes.flatMap((s) => s.seg);
      g.save();
      g.fillStyle = CARD.write.color;
      for (let i = 0; i < 36 && all.length; i += 1) {
        const sg = all[Math.floor(rnd() * all.length)];
        const start = rnd() * 0.6;
        const f = AT.clamp((q - start) / 0.4);
        if (f <= 0) continue;
        g.globalAlpha = 0.7 * (1 - f);
        g.fillRect(sg.pts[0][0] + sg.jx, sg.pts[0][1] + 60 * f * f, 2 + rnd() * 2, 2 + rnd() * 2);
      }
      g.restore();
    }
  }

  /** Kartica u njenim koordinatama, centar u (0,0); `prep.cards` nosi teksture i poteze. */
  function drawCard(g, t, item, box, prep) {
    const { card } = box;
    const { look } = card;
    g.save();
    g.translate(-box.w / 2, -box.h / 2);
    g.save();
    Object.assign(g, { shadowColor: SHADOW.color, shadowBlur: SHADOW.blur, shadowOffsetY: SHADOW.y });
    g.fillStyle = look.bg;
    g.fillRect(0, 0, box.w, box.h);
    Object.assign(g, { shadowColor: CARD.shadow2.color, shadowBlur: CARD.shadow2.blur, shadowOffsetY: CARD.shadow2.y });
    g.fillRect(0, 0, box.w, box.h);
    g.restore();
    const extra = prep.cards.get(item.id);
    if (extra.plaster) g.drawImage(extra.plaster, 0, 0);
    if (card.title) {
      AT.text(g, { text: item.title, x: card.title.x, y: card.title.y, size: CARD.title.size, font: CARD.title.font,
        spacing: CARD.title.spacing, color: CARD.title.color, baseline: 'top' });
    }
    if (card.write) {
      drawCharcoal(g, extra.strokes, item.write_t === undefined ? 1 : AT.ease(AT.progress(t, item.write_t, item.write_dur)),
        item.crumble_t === undefined ? 0 : AT.progress(t, item.crumble_t, item.crumble_dur));
    }
    if (card.lines.length) {
      const p = item.text_t === undefined ? 1 : AT.progress(t, item.text_t, item.text_dur);
      if (p > 0) {
        const st = look.text;
        const k = AT.out(p);
        g.save();
        g.globalAlpha *= AT.clamp(p / 0.3);
        const r = card.rects.text;
        g.translate(r.x + r.w / 2, r.y + r.h / 2);
        g.scale(1.15 - 0.15 * k, 1.15 - 0.15 * k);
        g.translate(-(r.x + r.w / 2), -(r.y + r.h / 2));
        for (const ln of card.lines) {
          AT.text(g, { text: (item.text_plain).slice(ln.from, ln.to), x: ln.x, y: ln.y + ln.h / 2, size: st.size, font: st.font,
            color: st.color, baseline: 'middle' });
        }
        g.restore();
      }
    }
    if (item.caption) {
      AT.text(g, { text: item.caption, x: CARD.caption.x, y: box.h - 22, size: CARD.caption.size, font: CARD.caption.font, color: COLORS.ink });
    }
    drawPin(g, box.w / 2, CARD.pin.top);
    g.restore();
  }

  /** Oznaka (precrt, krug) u koordinatama kartice. */
  function drawMark(g, mark, rect, p) {
    if (!(p > 0)) return;
    const opts = { color: COLORS.red };
    if (mark.type === 'strike') {
      // Precrt ide preko svakog reda cilja redom, kao jedan potez ruke.
      const parts = rect.parts || [rect];
      const total = parts.reduce((a, r) => a + r.w, 0);
      let left = total * AT.ease(p);
      for (const r of parts) {
        const y = r.y + r.h / 2;
        AT.line(g, [[r.x - 8, y + 2], [r.x + r.w + 8, y - 2]], AT.clamp(left / r.w), Object.assign({ width: 10 }, opts));
        left -= r.w;
        if (left <= 0) break;
      }
    } else {
      AT.handCircle(g, rect.x + rect.w / 2, rect.y + rect.h / 2, rect.w / 2 + 30, rect.h / 2 + 22, AT.ease(p), Object.assign({ width: 8 }, opts));
    }
  }

  // ------------------------------------------------------------ kamera

  function viewOf(entry, boxes) {
    if (entry.to === 'all') return { x: W / 2, y: H / 2, zoom: entry.zoom ?? 1 };
    if (Array.isArray(entry.to)) return clampView({ x: entry.to[0] * W, y: entry.to[1] * H, zoom: entry.zoom ?? 1 });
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
      const cards = new Map();
      for (const item of scene.items || []) {
        const box = layout(item);
        boxes.set(item.id, box);
        if (!box.card) continue;
        cards.set(item.id, {
          plaster: item.paper === 'plaster' ? plasterTexture(item, box.w, box.h) : null,
          strokes: box.card.write ? charcoalStrokes(item, box.card.write) : null,
        });
      }
      const camera = (scene.camera || []).slice().sort((a, b) => a.t - b.t)
        .map((c) => Object.assign({}, c, { view: viewOf(c, boxes) }));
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
        // Pod-radnje se beleže i dok kartica još nije pala: test meri vreme, ne vidljivost.
        for (const x of ['text', 'write', 'crumble']) {
          if (item[`${x}_t`] !== undefined) AT.log(item.id, x, AT.progress(t, item[`${x}_t`], item[`${x}_dur`]));
        }
        const box = prep.boxes.get(item.id);
        if (item.type === 'stamp') dropped(g, box, p, (gg) => drawStamp(gg, item, box));
        else dropped(g, box, p, (gg) => drawCard(gg, t, item, box, prep));
      }
      const items = new Map((scene.items || []).map((i) => [i.id, i]));
      const fallOf = (id) => AT.progress(t, items.get(id).t, items.get(id).dur);
      for (const s of scene.strings || []) {
        const p = AT.progress(t, s.t, s.dur);
        AT.log(`string:${s.from}-${s.to}`, 'draw', p);
        const [from, to] = [prep.boxes.get(s.from), prep.boxes.get(s.to)];
        const a = pinOf(items.get(s.from), from, fallOf(s.from), to);
        const b = pinOf(items.get(s.to), to, fallOf(s.to), from);
        AT.line(g, [a, b], AT.ease(p), { color: COLORS.string, width: 4, shadow: { color: 'rgba(0,0,0,.55)', blur: 4, x: 3, y: 6 } });
        // Čiode preko konca, da konac izgleda zakačen, a ne položen preko kartice.
        if (p > 0) {
          for (const [id, pt] of [[s.from, a], [s.to, b]]) if (items.get(id).type !== 'stamp' && fallOf(id) > 0) drawPin(g, pt[0], pt[1]);
        }
      }
      for (const m of scene.marks || []) {
        const p = AT.progress(t, m.t, m.dur);
        AT.log(`mark:${m.on}`, m.type, p);
        const [id, part] = m.on.split('.');
        const box = prep.boxes.get(id);
        const rect = markRect(box, part);
        if (!rect) continue;
        g.save();
        g.translate(box.cx, box.cy);
        g.rotate((box.rot * Math.PI) / 180);
        g.translate(-box.w / 2, -box.h / 2);
        drawMark(g, m, rect, p);
        g.restore();
      }
      g.restore();
      AT.captions(g, t, scene);
      AT.grain(g, AT.frameOf(t));
      AT.vignette(g, 0.66);
    },
  };
})();
