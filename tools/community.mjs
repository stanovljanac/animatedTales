// tools/community.mjs
//
// YouTube community post (kartica „Posts" kanala) uz svaki video. Deo publish kompleta od
// 27. nov 2026, na zahtev vlasnika: „community post za svaki video ubuduće, kao deo publisha".
//
//   node tools/community.mjs episodes/<slug>                  provera community.md (docs/community.md)
//   node tools/community.mjs episodes/<slug> --image          slika posta -> episodes/<slug>/community.jpeg
//   node tools/community.mjs episodes/<slug> --print [--video ID|URL]
//                                                             tekst za paste sa pravim linkom (stdout) + slika
//   node tools/community.mjs episodes/<slug> --posted [URL]   upiše `posted:` (današnji datum + link posta)
//   node tools/community.mjs --pending                        epizode čiji post još nije objavljen
//
// Zašto post: post kanala ume da se rangira na Google-u za reči iz svoje prve rečenice (zapažanje
// SEO praktičara, nov 2026; YouTube to ne dokumentuje), pa je to još jedna besplatna vrata ka videu,
// a uz to stiže pretplatnicima u feed. Zato je prva rečenica „linija za pretragu" i alat je meri.
//
// Zašto ručno: YouTube Data API nema poziv za objavu posta kanala, a agent po AGENTS §3/28 ništa ne
// objavljuje spolja. Alat priprema tekst i sliku, vlasnik objavljuje (ili zakazuje) u YouTube-u.
//
// community.md nosi {{VIDEO_URL}} kao i medium.md: video u trenutku pisanja još nije javan.
// --print ga popunjava iz --video, iz medium.json (Medium alat je video već našao) ili iz feeda kanala.
//
// Napomena o ciklusu uvoza: publish.mjs uvozi ovaj modul, a ovaj uvozi publish.mjs i medium.mjs.
// Zato se uvezena imena koriste samo unutar funkcija, nikad na vrhu modula.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { forms, label, nameRe, parseTitles } from './publish.mjs';
import {
  PH_VIDEO, descriptionOf, fetchFeed, matchEpisode, overlap, videoIdFrom, watchUrl,
} from './medium.mjs';
import { probe, run } from './ffmpeg.mjs';

// ------------------------------------------------------------------ pravila

export const RULES = {
  maxSearchLine: 100, // prva rečenica: Google iz nje pravi naslov rezultata, kraće je bolje (cilj 50–80)
  minWords: 50, // linija za pretragu + pasusi, bez reda sa linkom i hashtagova
  maxWords: 150, // u feedu se vide prva 3–4 reda; post je mamac, ne članak
  minTags: 2,
  maxTags: 3,
  brandTag: '#AnimatedTales',
  maxScriptOverlap: 0.2, // udeo 6-reči nizova posta koji postoje u script.md
  maxDescriptionOverlap: 0.2, // isto prema description-u iz publish.md (samo upozorenje)
  maxImageBytes: 16 * 1024 * 1024, // YouTube: slika posta do 16 MB (JPG, PNG, GIF, WEBP)
};

export const OUT_IMAGE = 'community.jpeg';

const IMAGE_EXT = /\.(jpe?g|png|webp|gif)$/i;
const VIDEO_EXT = /\.(mp4|mov|mkv|webm)$/i;

// ------------------------------------------------------------------ community.md -> delovi

/** `1:23`, `1:23.5`, `0:01:23` ili `83.5` -> sekunde; inače null. */
export function parseTime(s) {
  const t = String(s).trim();
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  const m = t.match(/^(?:(\d+):)?(\d+):(\d{2}(?:\.\d+)?)$/);
  if (!m) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

/**
 * `image:` iz front mattera -> { file, kind: 'image'|'video', at? } ili { error }.
 * Slika: putanja do jpg/png/webp/gif. Kadar iz videa: `final.mp4 @ 1:23` (vreme u tom fajlu).
 * Putanja je relativna prema folderu epizode, sa `/`.
 */
export function parseImageSpec(spec) {
  const raw = String(spec ?? '').trim();
  if (!raw) return { error: 'nema image: — slika posta je obavezna (docs/community.md → THE IMAGE)' };
  const m = raw.match(/^(.+?)(?:\s*@\s*(\S+))?$/);
  const file = m[1].trim().replace(/\\/g, '/');
  const at = m[2];
  if (path.isAbsolute(file) || /^[A-Za-z]:/.test(file) || file.split('/').includes('..')) {
    return { error: `image: "${file}" mora da bude putanja unutar foldera epizode (npr. final.mp4 @ 1:23)` };
  }
  if (VIDEO_EXT.test(file)) {
    if (at === undefined) return { error: `image: kadar iz videa traži trenutak, npr. "${file} @ 1:23"` };
    const t = parseTime(at);
    if (t === null) return { error: `image: ne razumem trenutak "${at}" (m:ss, m:ss.s ili sekunde)` };
    return { file, kind: 'video', at: t };
  }
  if (IMAGE_EXT.test(file)) {
    if (at !== undefined) return { error: `image: "@ ${at}" ide samo uz video, ne uz sliku` };
    return { file, kind: 'image' };
  }
  return { error: `image: "${file}" nije slika (jpg, png, webp, gif) ni video (mp4) sa trenutkom` };
}

/** `posted:` -> { date, url } ili null kad je prazno; { error } kad oblik ne valja. */
export function parsePosted(value) {
  const v = String(value ?? '').trim();
  if (!v) return null;
  const m = v.match(/^(\d{4}-\d{2}-\d{2})(?:\s+(\S+))?$/);
  if (!m) return { error: `posted: "${v}" — oblik je "GGGG-MM-DD" ili "GGGG-MM-DD https://www.youtube.com/post/…"` };
  if (m[2] && !/^https:\/\/(www\.)?youtube\.com\//.test(m[2])) {
    return { error: `posted: link posta "${m[2]}" nije YouTube adresa` };
  }
  return { date: m[1], url: m[2] ?? null };
}

const isTagBlock = (b) => b.split(/\s+/).every((t) => t.startsWith('#')) && !/^#{1,6}\s/.test(b);

/**
 * community.md -> { hasFront, meta, blocks, search, paragraphs, link, tags, text }.
 * Blokovi su delovi teksta odvojeni praznim redom. Poredak: linija za pretragu, pasusi, red sa
 * linkom, hashtagovi. `text` je tačno ono što ide u YouTube (sve posle front mattera).
 */
export function parseCommunity(source) {
  const src = String(source).replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const meta = {};
  let body = src;
  const fm = src.match(/^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  if (fm) {
    body = src.slice(fm[0].length);
    for (const line of fm[1].split('\n')) {
      const m = line.match(/^([A-Za-z_]+):[ \t]*(.*)$/);
      if (m) meta[m[1].toLowerCase()] = m[2].trim();
    }
  }
  const blocks = body.split(/\n[ \t]*\n/).map((b) => b.trim()).filter(Boolean);
  const tagsAt = blocks.length > 1 && isTagBlock(blocks.at(-1)) ? blocks.length - 1 : -1;
  const linkAt = blocks.findIndex((b) => b.includes(PH_VIDEO));
  const end = Math.min(blocks.length, ...[linkAt, tagsAt].filter((i) => i > 0));
  return {
    hasFront: Boolean(fm),
    meta,
    blocks,
    search: blocks[0] ?? '',
    paragraphs: blocks.slice(1, end),
    link: linkAt >= 0 ? blocks[linkAt] : null,
    linkAt,
    tags: tagsAt >= 0 ? blocks[tagsAt].split(/\s+/) : [],
    tagsAt,
    text: blocks.join('\n\n'),
  };
}

const wordCount = (s) => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
const norm = (s) => s.toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();

/** Rečenice jednog reda (dovoljno za proveru „jedna rečenica"; skraćenice tipa „c." su retke). */
const sentences = (s) => s.split(/(?<=[.!?]["”’)]*)\s+(?=["“‘(]?[\p{Lu}\p{N}])/u).filter(Boolean);

/**
 * Provera community.md prema docs/community.md.
 * @param {ReturnType<typeof parseCommunity>} p
 * @param {{script?: string, publishText?: string, protagonists?: any[]}} [ctx]
 * @returns {{errors: string[], warnings: string[], stats: object}}
 */
export function validateCommunity(p, ctx = {}) {
  const errors = [];
  const warnings = [];

  // --- front matter
  if (!p.hasFront) errors.push('nema front mattera (---, image:, posted:, ---) na vrhu fajla');
  const image = parseImageSpec(p.meta.image);
  if (image.error) errors.push(image.error);
  const posted = parsePosted(p.meta.posted);
  if (posted?.error) errors.push(posted.error);

  // --- oblik: pretraga, pasusi, link, hashtagovi
  if (p.blocks.length < 4 || !p.paragraphs.length) {
    errors.push('post ima liniju za pretragu, bar jedan pasus, red sa linkom i red sa hashtagovima, odvojene praznim redom');
  }

  // --- linija za pretragu
  const s = p.search;
  if (s.includes('\n')) errors.push('linija za pretragu (prvi pasus) je jedan red');
  const flat = s.replace(/\s+/g, ' ');
  if (sentences(flat).length > 1) errors.push(`linija za pretragu je jedna rečenica, a ima ${sentences(flat).length}: „${flat}“`);
  if (!/[.!?]["”’)]*$/.test(flat)) errors.push('linija za pretragu se završava tačkom, upitnikom ili uzvikom');
  if (flat.length > RULES.maxSearchLine) {
    errors.push(`linija za pretragu ima ${flat.length} znakova, najviše ${RULES.maxSearchLine} (Google iz nje pravi naslov rezultata)`);
  }
  if (flat.includes(PH_VIDEO) || /^#/.test(flat)) errors.push('linija za pretragu je rečenica o priči, ne link ni hashtag');
  const protagonists = ctx.protagonists ?? [];
  const missing = protagonists.filter((x) => !forms(x).some((f) => nameRe(f).test(flat)));
  if (missing.length) {
    errors.push(`linija za pretragu mora da imenuje sve glavne likove (ključne reči pretrage), fali: ${missing.map(label).join(', ')}`);
  }
  if (ctx.publishText) {
    const flatNorm = norm(flat.replace(/[.!?]+$/, ''));
    if (parseTitles(ctx.publishText).some((t) => norm(t.title.replace(/[.!?]+$/, '')) === flatNorm)) {
      errors.push('linija za pretragu je ista kao jedan od YouTube naslova; post je druga vrata, napiši je drugim rečima');
    }
  }

  // --- red sa linkom ka videu
  const all = p.text;
  const phCount = all.split(PH_VIDEO).length - 1;
  if (phCount !== 1) errors.push(`${PH_VIDEO} se javlja ${phCount} put(a), treba tačno jednom (red sa linkom pred hashtagovima)`);
  for (const m of all.matchAll(/\{\{[^}]*\}\}/g)) {
    if (m[0] !== PH_VIDEO) errors.push(`nepoznato rezervisano mesto ${m[0]}`);
  }
  if (/youtube\.com\/(watch|shorts\/)|youtu\.be\//i.test(all)) {
    errors.push(`pravi link videa ne ide u community.md, samo ${PH_VIDEO} (--print ga popunjava)`);
  }
  if (p.link !== null) {
    if (p.link.includes('\n')) errors.push('red sa linkom je jedan red');
    if (!p.link.trimEnd().endsWith(PH_VIDEO)) errors.push(`red sa linkom se završava sa ${PH_VIDEO}`);
    const lead = p.link.slice(0, p.link.indexOf(PH_VIDEO));
    if (wordCount(lead) < 3 || !/animated/i.test(lead)) {
      errors.push('red sa linkom kaže šta gledalac dobija, sa rečju „animated" (npr. "Watch the whole story, 2D animated: {{VIDEO_URL}}")');
    }
    const want = p.tagsAt >= 0 ? p.tagsAt - 1 : p.blocks.length - 1;
    if (p.linkAt !== want) errors.push('red sa linkom stoji posle pasusa, odmah pred hashtagovima');
  }

  // --- hashtagovi
  if (p.tagsAt < 0) {
    errors.push(`poslednji red su hashtagovi (${RULES.minTags}–${RULES.maxTags}, među njima ${RULES.brandTag})`);
  } else {
    if (p.tags.length < RULES.minTags || p.tags.length > RULES.maxTags) {
      errors.push(`hashtagova ima ${p.tags.length}, treba ${RULES.minTags}–${RULES.maxTags}`);
    }
    for (const t of p.tags) if (!/^#[\p{L}\p{N}_]+$/u.test(t)) errors.push(`hashtag "${t}" sme da ima samo slova i brojeve`);
    if (!p.tags.some((t) => t.toLowerCase() === RULES.brandTag.toLowerCase())) errors.push(`hashtagovi moraju da imaju ${RULES.brandTag}`);
  }

  // --- YouTube ne pretvara markdown u formatiranje: ostao bi kao znakovi u postu
  const prose = p.blocks.filter((_, i) => i !== p.tagsAt).join('\n');
  if (/\]\(/.test(prose)) errors.push('markdown link [tekst](url) ostaje kao znakovi u postu; link je samo red sa {{VIDEO_URL}}');
  if (/\*\*|__/.test(prose)) errors.push('**podebljano** ne postoji u YouTube postu; piši običan tekst');
  if (/^#{1,6}\s/m.test(prose)) errors.push('naslov „# …" ne postoji u YouTube postu; prvi red je linija za pretragu');

  // --- dužina
  const words = wordCount([s, ...p.paragraphs].join(' '));
  if (words < RULES.minWords) errors.push(`post ima ${words} reči (linija za pretragu + pasusi), najmanje ${RULES.minWords}`);
  if (words > RULES.maxWords) errors.push(`post ima ${words} reči (linija za pretragu + pasusi), najviše ${RULES.maxWords}`);

  // --- drugačiji od videa
  const own = [s, ...p.paragraphs].join('\n');
  let scriptOverlap = null;
  if (ctx.script) {
    scriptOverlap = overlap(own, ctx.script);
    if (scriptOverlap > RULES.maxScriptOverlap) {
      errors.push(`post ponavlja skriptu: ${Math.round(scriptOverlap * 100)}% nizova od 6 reči je iz script.md, najviše ${Math.round(RULES.maxScriptOverlap * 100)}% — ista priča, nove reči`);
    }
  }
  let descOverlap = null;
  const desc = ctx.publishText ? descriptionOf(ctx.publishText) : '';
  if (desc) {
    descOverlap = overlap(own, desc);
    if (descOverlap > RULES.maxDescriptionOverlap) {
      warnings.push(`post preuzima description sa YouTube-a: ${Math.round(descOverlap * 100)}% nizova od 6 reči`);
    }
  }

  return {
    errors,
    warnings,
    stats: {
      search: flat, searchLen: flat.length, words, tags: p.tags.length, scriptOverlap, descOverlap,
      image: image.error ? null : image, posted: posted?.error ? null : posted,
    },
  };
}

/** Tekst za YouTube: {{VIDEO_URL}} zamenjen pravim linkom. */
export const fillText = (p, videoUrl) => p.text.split(PH_VIDEO).join(videoUrl);

/** Upiše `posted:` u front matter (zameni postojeći red ili ga doda pred zatvaranje). */
export function setPosted(source, date, url = null) {
  const value = url ? `${date} ${url}` : date;
  const src = String(source).replace(/\r\n?/g, '\n');
  const fm = src.match(/^---\n([\s\S]*?)\n---/);
  if (!fm) throw new Error('community.md nema front matter');
  const lines = fm[1].split('\n');
  const i = lines.findIndex((l) => /^posted:/i.test(l));
  if (i >= 0) lines[i] = `posted: ${value}`;
  else lines.push(`posted: ${value}`);
  return `---\n${lines.join('\n')}\n---${src.slice(fm[0].length)}`;
}

// ------------------------------------------------------------------ epizoda

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');

const readIf = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined);
const readJsonIf = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : undefined);

export function loadEpisode(dir) {
  const episode = readJsonIf(path.join(dir, 'episode.json'));
  return {
    dir,
    slug: path.basename(path.resolve(dir)),
    text: readIf(path.join(dir, 'community.md')),
    script: readIf(path.join(dir, 'script.md')),
    publishText: readIf(path.join(dir, 'publish.md')),
    protagonists: episode?.protagonists,
    endcard: episode?.endcard_file ?? null,
    medium: readJsonIf(path.join(dir, 'medium.json')),
  };
}

/**
 * Provera community.md jedne epizode — koristi je i publish.mjs.
 * Pored teksta proverava i izvor slike na disku, dok post nije objavljen (posle objave se medij
 * epizode sme očistiti, disk.mjs, pa izvor tada više ne mora da postoji).
 */
export function checkEpisode(dir) {
  const ep = loadEpisode(dir);
  if (ep.text === undefined) return { exists: false, errors: [], warnings: [], stats: null };
  const parsed = parseCommunity(ep.text);
  const res = validateCommunity(parsed, ep);
  const img = res.stats.image;
  if (img) {
    const norm2 = (f) => f.replace(/\\/g, '/').replace(/^\.\//, '');
    if (ep.endcard && norm2(img.file) === norm2(ep.endcard)) {
      res.errors.push('slika posta nije end kartica (SUBSCRIBE poster); uzmi kadar iz priče sa glavnim likom');
    }
    const file = path.join(dir, img.file);
    if (!res.stats.posted) {
      if (!fs.existsSync(file)) res.errors.push(`izvor slike ne postoji: ${img.file}`);
      else if (img.kind === 'image' && fs.statSync(file).size > RULES.maxImageBytes) {
        res.errors.push(`slika ${img.file} je veća od 16 MB (YouTube je ne prima)`);
      }
    }
  }
  return { exists: true, ...res, parsed, ep };
}

/** Slika posta: kadar iz videa -> community.jpeg (ffmpeg), gotova slika -> ona sama. Vraća putanju. */
export async function makeImage(dir, image) {
  const src = path.join(dir, image.file);
  if (!fs.existsSync(src)) throw new Error(`izvor slike ne postoji: ${src}`);
  if (image.kind === 'image') return src;
  const { duration } = await probe(src);
  if (duration != null && image.at >= duration) {
    throw new Error(`trenutak ${image.at}s je posle kraja ${image.file} (${duration}s)`);
  }
  const out = path.join(dir, OUT_IMAGE);
  // -ss ispred -i: brzo traženje; ffmpeg 7 i tada dekodira do tačnog frejma. -q:v 2 = JPEG visokog kvaliteta.
  await run(['-hide_banner', '-y', '-ss', String(image.at), '-i', src, '-frames:v', '1', '-q:v', '2', out]);
  return out;
}

/** Epizode sa community.md čiji post još nije objavljen. */
export function pendingEpisodes(episodesDir = path.join(ROOT, 'episodes')) {
  if (!fs.existsSync(episodesDir)) return [];
  return fs.readdirSync(episodesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(episodesDir, d.name, 'community.md')))
    .map((d) => {
      const dir = path.join(episodesDir, d.name);
      const p = parseCommunity(fs.readFileSync(path.join(dir, 'community.md'), 'utf8'));
      const posted = parsePosted(p.meta.posted);
      const medium = readJsonIf(path.join(dir, 'medium.json'));
      return { slug: d.name, dir, posted, videoPublic: Boolean(medium?.video_id) };
    })
    .filter((e) => !e.posted || e.posted.error);
}

// ------------------------------------------------------------------ CLI

const USAGE = `upotreba:
  node tools/community.mjs episodes/<slug>                     provera community.md
  node tools/community.mjs episodes/<slug> --image             slika posta -> community.jpeg
  node tools/community.mjs episodes/<slug> --print [--video ID|URL]
                                                               tekst za paste (stdout), poruke na stderr
  node tools/community.mjs episodes/<slug> --posted [URL]      upiše posted: (današnji datum + link posta)
  node tools/community.mjs --pending                           postovi koji još nisu objavljeni`;

export function parseArgs(argv) {
  const out = { dir: null, action: null, video: null, url: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case '--check': case '--image': case '--print': case '--pending':
        out.action = a.slice(2); break;
      case '--posted':
        out.action = 'posted';
        if (argv[i + 1] && !argv[i + 1].startsWith('--')) out.url = argv[++i];
        break;
      case '--video': out.video = argv[++i] ?? null; break;
      case '-h': case '--help': out.action = 'help'; break;
      default:
        if (a.startsWith('--')) throw new Error(`nepoznata opcija ${a}\n\n${USAGE}`);
        out.dir ??= a;
    }
  }
  if (!out.action && out.dir) out.action = 'check';
  return out;
}

/** Ispis provere; `say` je console.log ili console.error (kod --print stdout nosi samo tekst). */
function report(res, slug, say) {
  say(`community.md · ${slug}`);
  if (!res.exists) {
    say('  nema community.md — napiši ga po docs/community.md (uz publish komplet)');
    return false;
  }
  const s = res.stats;
  say(`  „${s.search}“ (${s.searchLen} znakova)`);
  say(`  ${s.words} reči · ${s.tags} hashtaga`
    + (s.scriptOverlap != null ? ` · ${Math.round(s.scriptOverlap * 100)}% preklapanja sa skriptom` : '')
    + ` · slika: ${s.image ? s.image.file + (s.image.kind === 'video' ? ` @ ${s.image.at}s` : '') : '—'}`);
  say(`  ${s.posted ? `objavljen ${s.posted.date}${s.posted.url ? ' · ' + s.posted.url : ''}` : 'još nije objavljen'}`);
  for (const w of res.warnings) say(`  upozorenje ${w}`);
  for (const e of res.errors) say(`  GREŠKA ${e}`);
  if (!res.errors.length) say('  prolazi pravila iz docs/community.md');
  return !res.errors.length;
}

async function main(argv) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (err) {
    console.error(err.message);
    return 2;
  }
  if (args.action === 'help' || !args.action) {
    console.log(USAGE);
    return args.action === 'help' ? 0 : 2;
  }

  if (args.action === 'pending') {
    const list = pendingEpisodes();
    if (!list.length) console.log('nema neobjavljenih postova');
    for (const e of list) {
      console.log(`  ${e.slug.padEnd(30)} ${e.videoPublic ? 'video je javan → --print, pa objavi' : 'video još nije javan'}`);
    }
    return 0;
  }

  if (!args.dir) {
    console.error(USAGE);
    return 2;
  }
  const slug = path.basename(path.resolve(args.dir));

  if (args.action === 'check') {
    return report(checkEpisode(args.dir), slug, console.log) ? 0 : 1;
  }

  if (args.action === 'posted') {
    const file = path.join(args.dir, 'community.md');
    if (!fs.existsSync(file)) {
      console.error(`nema ${file}`);
      return 1;
    }
    if (args.url && !/^https:\/\/(www\.)?youtube\.com\//.test(args.url)) {
      console.error(`"${args.url}" nije YouTube adresa posta`);
      return 2;
    }
    const d = new Date();
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    fs.writeFileSync(file, setPosted(fs.readFileSync(file, 'utf8'), date, args.url));
    console.log(`community.md · ${slug} · posted: ${date}${args.url ? ' ' + args.url : ''}`);
    return 0;
  }

  // --image i --print: poruke na stderr, da `--print | Set-Clipboard` uzme samo tekst posta.
  const say = (...a) => console.error(...a);
  const res = checkEpisode(args.dir);
  if (!report(res, slug, say)) return 1;

  const imgFile = await makeImage(args.dir, res.stats.image);
  say(`  slika posta: ${imgFile}`);
  if (args.action === 'image') return 0;

  let id = args.video ? videoIdFrom(args.video) : (res.ep.medium?.video_id ?? null);
  if (args.video && !id) {
    say(`--video: ne prepoznajem YouTube video u "${args.video}"`);
    return 2;
  }
  if (!id) {
    const hit = matchEpisode(await fetchFeed(), res.ep.publishText ?? '');
    if (!hit.entry) {
      say(`  ${hit.reason} — post čeka javan video (ili zadaj --video ID)`);
      return 3;
    }
    id = hit.entry.id;
  }
  say(`  video: ${watchUrl(id)}`);
  say('  YouTube → kanal → Posts → Create post: nalepi tekst, dodaj sliku, Post (ili Schedule post).');
  say(`  Posle objave: node tools/community.mjs episodes/${slug} --posted <link posta>\n`);
  console.log(fillText(res.parsed, watchUrl(id)));
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (err) => {
    console.error(err.stack ?? String(err));
    process.exitCode = 1;
  });
}
