// tools/yt-publish.mjs
//
// Upload epizode na YouTube i dopuna postojećeg videa (titlovi en/es/pt/hi, lokalizacije naslova i opisa,
// plejliste, thumbnail). Faza 6, 6. dec 2026: Google je 2. nov 2026 ukinuo zaključavanje uploada iz
// neverifikovanog projekta na „privatno", pa upload može da ide iz alata.
//
//   node tools/yt-publish.mjs --login [--client <client_secret_….json>]   jednokratna prijava vlasnika
//   node tools/yt-publish.mjs --inspect <videoId>                          čitanje, bez upisa
//   node tools/yt-publish.mjs episodes/<slug> --title N --thumb flow/thumb2B-1.jpeg [--at <ISO>] [--dry-run]
//   node tools/yt-publish.mjs episodes/<slug> --video <ID> [--thumb …] [--dry-run]
//
// Nov video: insert kao **privatan** (javnim ga čini samo vlasnik, u Studiju ili kroz `--at`), sa AI
// oznakom (`containsSyntheticMedia: true`) i „nije za decu" (`selfDeclaredMadeForKids: false`). Dopuna
// (`--video`): naslov, opis, tagovi i `status` se NE menjaju — `status` se uopšte ne šalje, pa deo koji
// nije u `part` ostaje netaknut.
//
// Zamka koju alat čuva: `videos.update` briše svako postojeće polje poslatog dela koje se ne pošalje.
// Zato se snippet za update gradi po allowlisti (`YT_SNIPPET_WRITABLE`, contract.mjs) iz odgovora
// `videos.list`, nikad kao kopija odgovora (odgovor nosi i polja samo za čitanje).
//
// Ponavljanje je bezbedno (YouTube je izvor istine): upload nastavlja sesiju iz .cache/upload.json;
// titlovi se gledaju kroz captions.list (isti sha → preskok, drugi → update, dva traka istog jezika →
// stop); plejlista kroz playlistItems.list; thumbnail po sha; lokalizacije čitaj–spoji–piši. Svi stopovi
// dolaze pre prvog upisa. **Alat nema nijednu putanju za brisanje.** Stanje: episodes/<slug>/youtube.json
// (schemas.md §7.1; nikad u medium.json, gde video_id znači „javno").
//
// Prijava: zaseban token yt-publish-token.json (dozvola youtube.force-ssl), pored tokena za statistiku
// koji ostaje samo za čitanje; isti OAuth klijent. Detaljno: docs/TECH.md §5.12.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  YT_CAPTION_NAMES, YT_LANGS, YT_SNIPPET_WRITABLE, YT_VIDEO_ID, buildDescription, localizeMetaErrors, safeLine, ytTextErrors,
  youtubeStateErrors,
} from './contract.mjs';
import { isFresh } from './localize.mjs';
import { forms, parseChapters, parseDescription, parseHashtags, parsePlaylists, parseTitles, validateChapters } from './publish.mjs';
import { APP_DIR, accessToken, apiErrorMessage, errorReason, loadClient, login, writeSecret, OAUTH_HELP } from './yt-stats.mjs';

export const YT = 'https://www.googleapis.com/youtube/v3/';
export const YT_UPLOAD = 'https://www.googleapis.com/upload/youtube/v3/';
/** Jedna dozvola pokriva upload, titlove, plejliste, thumbnail i update (titlovi traže baš force-ssl). */
export const PUBLISH_SCOPES = ['https://www.googleapis.com/auth/youtube.force-ssl'];
export const PUBLISH_TOKEN_FILE = path.join(APP_DIR, 'yt-publish-token.json');
/** Deo resumable upload-a: 8 MiB (umnožak od 256 KiB, kako YouTube traži). */
export const CHUNK = 8 * 1024 * 1024;
export const CAPTION_LANGS = ['en', ...YT_LANGS];
const THUMB_MAX = 2 * 1024 * 1024;
const BOUNDARY = 'animated-tales-yt-publish-7c1e';
const DAY = 86_400_000;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const relDir = (dir) => path.relative(process.cwd(), dir).replace(/\\/g, '/') || dir;
const readJson = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null);

// ------------------------------------------------------------------ čiste funkcije

/** Delovi upload-a od bajta `from`: [{ start, end }], `end` uključen. */
export function chunkPlan(size, chunk = CHUNK, from = 0) {
  const out = [];
  for (let s = from; s < size; s += chunk) out.push({ start: s, end: Math.min(s + chunk, size) - 1 });
  return out;
}

export const contentRange = (start, end, total) => `bytes ${start}-${end}/${total}`;

/** Sledeći bajt iz zaglavlja `Range: bytes=0-N` (odgovor 308). Bez zaglavlja server nema ništa. */
export function nextOffset(range) {
  const m = String(range ?? '').match(/bytes=0-(\d+)/);
  return m ? Number(m[1]) + 1 : 0;
}

/** Opis za YouTube: DESCRIPTION iz publish.md (sa Chapters) + hashtagovi u poslednjem redu (contract.mjs). */
export { buildDescription };

/** Tagovi: hashtagovi bez `#` + prvo ime svakog glavnog lika, bez ponavljanja (veličina slova se ne broji). */
export function buildTags(hashtags, protagonists = []) {
  const out = [];
  const seen = new Set();
  for (const t of [...hashtags.map((h) => h.replace(/^#/, '')), ...protagonists.map((p) => forms(p)[0])]) {
    if (t && !seen.has(t.toLowerCase())) { seen.add(t.toLowerCase()); out.push(t); }
  }
  return out;
}

/** Telo `videos.insert` (part=snippet,status). Lokalizacije idu posle, kroz isti put kao dopuna. */
export function buildInsertBody({ title, description, tags, config, at }) {
  return {
    snippet: { title, description, tags, categoryId: String(config.categoryId), defaultLanguage: 'en', defaultAudioLanguage: 'en' },
    status: {
      privacyStatus: 'private',
      ...(at ? { publishAt: at } : {}),
      // Kanal ne pravi sadržaj za decu (odluka vlasnika). `madeForKids` je samo za čitanje.
      selfDeclaredMadeForKids: false,
      // AI oznaka „Altered or synthetic content: Yes" (odluka vlasnika, 6. dec 2026).
      containsSyntheticMedia: true,
      license: config.license,
      embeddable: config.embeddable,
      publicStatsViewable: config.publicStatsViewable,
    },
  };
}

/**
 * Snippet za `videos.update` iz odgovora `videos.list`, po allowlisti. Polje koje video nema se ne
 * izmišlja; jedina namerna izmena je `defaultLanguage: en` kad fali (bez nje YouTube odbija lokalizacije).
 */
export function snippetForUpdate(live) {
  if (!live?.title || !live?.categoryId) throw new Error('odgovor videos.list nema title ili categoryId');
  const snippet = {};
  const notes = [];
  for (const k of YT_SNIPPET_WRITABLE) {
    if (live[k] !== undefined) snippet[k] = live[k];
    else if (k === 'defaultLanguage') {
      snippet.defaultLanguage = 'en';
      notes.push('defaultLanguage fali → en (bez njega YouTube odbija lokalizacije; jedina namerna izmena)');
    } else notes.push(`${k} ne postoji na videu — izostavlja se (ništa se ne izmišlja)`);
  }
  return { snippet, notes, changed: live.defaultLanguage === undefined };
}

/** Postojeće lokalizacije + naše: jezici koje je vlasnik dodao u Studiju ostaju. */
export const mergeLocalizations = (live, ours) => ({ ...(live ?? {}), ...ours });

const sameLocalizations = (a = {}, b = {}) => [...new Set([...Object.keys(a), ...Object.keys(b)])]
  .every((k) => a[k]?.title === b[k]?.title && a[k]?.description === b[k]?.description);

/** Naše lokalizacije iz localize/meta.json; opis dobija iste hashtagove kao engleski. */
export const localizationsFromMeta = (meta, hashtags) => Object.fromEntries(YT_LANGS.map((l) => [l, {
  title: meta.langs[l].title, description: buildDescription(meta.langs[l].description, hashtags),
}]));

/** Titl-trak je „naš jezik" kad je jezik isti; ručno postavljen engleski sme biti en-US/en-GB. */
const sameLang = (trackLang, lang) => {
  const t = String(trackLang ?? '').toLowerCase();
  return t === lang || (lang === 'en' && t.startsWith('en-'));
};

/**
 * Šta uraditi sa titlovima po jeziku. Gledaju se samo `standard` trakovi (ne ASR ni forced).
 * @param {object[]} tracks  stavke captions.list
 * @param {Record<string, string>} ours  sha našeg SRT-a po jeziku
 * @param {Record<string, {id: string, sha: string}>} state  youtube.json `captions`
 */
export function captionPlan(tracks, ours, state = {}) {
  return Object.keys(ours).map((lang) => {
    const mine = tracks.filter((t) => String(t.snippet?.trackKind).toLowerCase() === 'standard' && sameLang(t.snippet?.language, lang));
    if (mine.length > 1) return { lang, action: 'stop', ids: mine.map((t) => t.id) };
    if (!mine.length) return { lang, action: 'insert' };
    const id = mine[0].id;
    if (state[lang]?.id === id && state[lang]?.sha === ours[lang]) return { lang, action: 'skip', id };
    return { lang, action: 'update', id, reason: state[lang]?.id === id ? 'drugi sadržaj' : 'nepoznat sadržaj (ručno postavljen ili prekid)' };
  });
}

/**
 * Adresa sesije ide u PUT zajedno sa tokenom, a dolazi iz Location zaglavlja i iz .cache/upload.json koji se može
 * izmeniti rukom: prihvata se samo https na hostu YT_UPLOAD i tačno putanja upload-a videa, inače bi token otišao
 * na tuđ server (bezbednosni nalaz, 7. dec 2026). Potpis keša se ne dodaje: ko može da piše u folder epizode,
 * već ima i final.mp4, pa podmetnuta Google sesija ne daje ništa što nema.
 */
export function uploadSessionUri(uri) {
  if (typeof uri !== 'string') return false;
  try {
    const u = new URL(uri), base = new URL(YT_UPLOAD);
    return u.protocol === 'https:' && u.origin === base.origin && !u.username && !u.password && u.pathname === `${base.pathname}videos`;
  } catch {
    return false;
  }
}

/** Sesija važi samo za isti fajl, iste veličine i vremena izmene, i samo sa adresom pod YT_UPLOAD. */
export const sessionUsable = (s, stat, fileRel) => uploadSessionUri(s?.uri) && s.file === fileRel && s.size === stat.size && s.mtimeMs === stat.mtimeMs;

/** Video istog naslova otpremljen u poslednja 24 h (stavke liste otpremanja kanala) ili null. */
export function findRecentUpload(items, title, now) {
  const hit = items.find((it) => it.snippet?.title === title && now - Date.parse(it.snippet?.publishedAt) < DAY);
  return hit?.snippet?.resourceId?.videoId ?? hit?.contentDetails?.videoId ?? null;
}

/** multipart/related: JSON metapodaci pa sadržaj (captions.insert / captions.update). */
export function multipartBody(meta, media, boundary = BOUNDARY) {
  return Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`),
    Buffer.from(media),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
}

// ------------------------------------------------------------------ HTTP

const HINT_401 = 'prijava za upload je istekla ili je opozvana — node tools/yt-publish.mjs --login';

async function http(f, method, url, { token, headers = {}, body } = {}) {
  return f(url, { method, headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...headers }, body, signal: AbortSignal.timeout(300_000) });
}

async function call(f, method, url, opts = {}) {
  const res = await http(f, method, url, opts);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const label = `${method} ${new URL(url).pathname.replace(/^\/(upload\/)?youtube\/v3\//, '')}`;
    const err = new Error(res.status === 401 ? `${label}: HTTP 401 — ${HINT_401}` : apiErrorMessage(res.status, body, label));
    err.status = res.status;
    err.reason = errorReason(body);
    throw err;
  }
  return body;
}

const json = (obj) => ({ headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify(obj) });

async function getVideo(f, token, id, part = 'snippet,localizations') {
  const r = await call(f, 'GET', `${YT}videos?part=${part}&id=${encodeURIComponent(id)}`, { token });
  return r.items?.[0] ?? null;
}

// ------------------------------------------------------------------ priprema (bez mreže)

/** Sve što upload traži iz fajlova epizode, provereno pre ijednog poziva. */
export function prepare(dir, { titleN = null } = {}) {
  const pubFile = path.join(dir, 'publish.md');
  if (!fs.existsSync(pubFile)) throw new Error(`publish.md ne postoji u ${dir}`);
  const pubText = fs.readFileSync(pubFile, 'utf8').replace(/\r\n/g, '\n');
  const meta = readJson(path.join(dir, 'localize', 'meta.json'));
  const rel = relDir(dir);
  // Prevod svih naslova već postoji (publish paket, 25. dec 2026) → dovoljan je izbor, ne nov prevod.
  const redo = (n) => `node tools/localize.mjs ${rel} --title ${n} ${fs.existsSync(path.join(dir, 'localize', 'pack.json')) ? '--pick' : '--prepare'}`;
  if (!meta) throw new Error(`nema localize/meta.json — prevedi: ${redo(titleN ?? 'N')} (TECH §5.11)`);
  const metaErrs = localizeMetaErrors(meta);
  if (metaErrs.length) throw new Error(`localize/meta.json ne prolazi ugovor: ${metaErrs.join('; ')}`);
  if (titleN !== null && meta.title_n !== titleN) {
    throw new Error(`prevod je za naslov ${meta.title_n}, a upload traži naslov ${titleN} — prevedi ponovo: ${redo(titleN)}`);
  }
  if (!isFresh(dir, meta, meta.title_n)) {
    throw new Error(`prevod je zastareo (publish.md ili subtitles.srt su menjani posle prevoda) — prevedi ponovo: ${redo(meta.title_n)}`);
  }
  const title = parseTitles(pubText).find((t) => t.n === meta.title_n)?.title;
  if (title !== meta.title_en) throw new Error(`naslov ${meta.title_n} u publish.md nije onaj iz localize/meta.json — prevedi ponovo (localize.mjs --prepare)`);
  const description = parseDescription(pubText);
  const timing = readJson(path.join(dir, 'timing.json'));
  const chErr = validateChapters(parseChapters(description), timing?.duration ?? null);
  if (chErr.length) throw new Error(`chapteri: ${chErr.join('; ')} (node tools/publish.mjs ${rel})`);
  const hashtags = parseHashtags(pubText);
  const episode = readJson(path.join(dir, 'episode.json')) ?? {};
  const en = { title, description: buildDescription(description, hashtags), tags: buildTags(hashtags, episode.protagonists ?? []) };
  const localizations = localizationsFromMeta(meta, hashtags);
  const textErrs = [
    ...ytTextErrors(en).map((e) => `en: ${e}`),
    ...YT_LANGS.flatMap((l) => ytTextErrors(localizations[l]).map((e) => `${l}: ${e}`)),
  ];
  if (textErrs.length) throw new Error(`granice YouTube-a: ${textErrs.join('; ')}`);
  const srts = { en: fs.readFileSync(path.join(dir, 'subtitles.srt')) };
  for (const l of YT_LANGS) srts[l] = fs.readFileSync(path.join(dir, 'localize', `subtitles.${l}.srt`));
  return { meta, en, localizations, hashtags, playlists: parsePlaylists(pubText) ?? [], srts, episode };
}

/** final_file iz episode.json kad postoji, inače final.mp4. */
export function finalFile(dir) {
  const ep = readJson(path.join(dir, 'episode.json')) ?? {};
  for (const f of [ep.final_file, 'final.mp4']) {
    if (typeof f === 'string' && f.trim() && fs.existsSync(path.join(dir, f))) return f.replace(/\\/g, '/');
  }
  throw new Error(`nema montiranog videa (final_file ni final.mp4) u ${dir}`);
}

function readState(dir) {
  return readJson(path.join(dir, 'youtube.json'));
}

function writeState(dir, state) {
  const errs = youtubeStateErrors(state);
  if (errs.length) throw new Error(`youtube.json ne prolazi ugovor: ${errs.join('; ')}`);
  fs.writeFileSync(path.join(dir, 'youtube.json'), `${JSON.stringify(state, null, 2)}\n`);
}

// ------------------------------------------------------------------ dopuna: čitaj, planiraj, piši

/** Titlovi, lokalizacije, plejliste, thumbnail za video koji postoji. Svi stopovi pre prvog upisa. */
async function completeVideo({ dir, prep, state, videoId, token, fetch: f, dryRun, thumb, log }) {
  // --- čitanje
  const live = await getVideo(f, token, videoId);
  if (!live) throw new Error(`video ${videoId} nije pronađen na nalogu (ili još nije obrađen) — proveri ID i nalog prijave`);
  if (String(live.snippet?.title).trim() !== prep.meta.title_en.trim()) {
    throw new Error(`živi naslov „${safeLine(live.snippet?.title)}" nije preveden naslov „${safeLine(prep.meta.title_en)}" `
      + `(localize/meta.json title_n ${prep.meta.title_n}) — prevedi: node tools/localize.mjs ${relDir(dir)} --title N --prepare za naslov koji je javan`);
  }
  const upd = snippetForUpdate(live.snippet);
  const merged = mergeLocalizations(live.localizations, prep.localizations);
  const locChange = upd.changed || !sameLocalizations(live.localizations, merged);

  const tracks = (await call(f, 'GET', `${YT}captions?part=snippet&videoId=${videoId}`, { token })).items ?? [];
  const ours = Object.fromEntries(CAPTION_LANGS.map((l) => [l, sha256(prep.srts[l])]));
  const plan = captionPlan(tracks, ours, state.captions);
  const stops = plan.filter((p) => p.action === 'stop');
  if (stops.length) {
    throw new Error(stops.map((p) => `titlovi ${p.lang}: dva standard traka istog jezika na YouTube-u (${p.ids.join(', ')}) — obriši višak u Studiju (Subtitles), pa pokreni ponovo`).join('\n'));
  }

  const playlistTodo = [];
  for (const p of prep.playlists) {
    if (p.isNew || !p.id) { log(`  plejlista „${p.name}": nema ID (nova) — napravi je u Studiju i upiši ID u publish.md`); continue; }
    const r = await call(f, 'GET', `${YT}playlistItems?part=id&playlistId=${encodeURIComponent(p.id)}&videoId=${videoId}`, { token });
    if ((r.items ?? []).length) log(`  plejlista „${p.name}": video je već tu`);
    else playlistTodo.push(p);
  }

  let thumbBuf = null;
  if (thumb) {
    const abs = path.join(dir, thumb);
    if (!fs.existsSync(abs)) throw new Error(`thumbnail ${thumb} ne postoji`);
    thumbBuf = fs.readFileSync(abs);
    if (thumbBuf.length > THUMB_MAX) throw new Error(`thumbnail ${thumb} ima ${(thumbBuf.length / 1048576).toFixed(1)} MB, YouTube prima 2 MB`);
    if (state.thumbnail_sha === sha256(thumbBuf)) { log(`  thumbnail: isti kao poslat (${state.thumbnail})`); thumbBuf = null; }
  }

  // --- plan
  log(`  lokalizacije: ${locChange ? `videos.update (${YT_LANGS.join('/')})` : 'iste, bez izmene'}`);
  for (const n of upd.notes) log(`    ${n}`);
  for (const p of plan) log(`  titl ${p.lang}: ${{ insert: 'captions.insert', update: `captions.update ${p.id} — ${p.reason}`, skip: 'isti, preskočeno' }[p.action]}`);
  for (const p of playlistTodo) log(`  plejlista „${p.name}": playlistItems.insert`);
  if (thumbBuf) log(`  thumbnail: thumbnails.set ${thumb}`);
  if (dryRun) {
    log('\nPovratni prevod (za oko vlasnika; ceo opis je u localize/meta.json):');
    for (const l of YT_LANGS) {
      log(`  ${l}: ${safeLine(prep.meta.langs[l].title)}\n      ↩ ${safeLine(prep.meta.langs[l].back.title)}\n      ↩ ${safeLine(prep.meta.langs[l].back.description, 300)}`);
    }
    log('\nSUVO POKRETANJE: ništa nije upisano.');
    return { written: 0 };
  }

  // --- upis (stanje posle svakog koraka, da ponovno pokretanje ne pravi duplikate)
  let written = 0;
  writeState(dir, state);
  if (locChange) {
    await call(f, 'PUT', `${YT}videos?part=snippet,localizations`, { token, ...json({ id: videoId, snippet: upd.snippet, localizations: merged }) });
    written++;
  }
  for (const p of plan) {
    if (p.action === 'skip') continue;
    const headers = { 'Content-Type': `multipart/related; boundary=${BOUNDARY}` };
    const url = `${YT_UPLOAD}captions?uploadType=multipart&part=snippet`;
    const r = p.action === 'insert'
      ? await call(f, 'POST', url, { token, headers, body: multipartBody({ snippet: { videoId, language: p.lang, name: YT_CAPTION_NAMES[p.lang], isDraft: false } }, prep.srts[p.lang]) })
      : await call(f, 'PUT', url, { token, headers, body: multipartBody({ id: p.id, snippet: { isDraft: false } }, prep.srts[p.lang]) });
    state.captions[p.lang] = { id: r.id ?? p.id, sha: ours[p.lang] };
    writeState(dir, state);
    written++;
  }
  for (const p of playlistTodo) {
    await call(f, 'POST', `${YT}playlistItems?part=snippet`, { token, ...json({ snippet: { playlistId: p.id, resourceId: { kind: 'youtube#video', videoId } } }) });
    written++;
  }
  if (thumbBuf) {
    const type = /\.png$/i.test(thumb) ? 'image/png' : 'image/jpeg';
    await call(f, 'POST', `${YT_UPLOAD}thumbnails/set?videoId=${videoId}&uploadType=media`, { token, headers: { 'Content-Type': type }, body: thumbBuf });
    state.thumbnail = thumb.replace(/\\/g, '/');
    state.thumbnail_sha = sha256(thumbBuf);
    writeState(dir, state);
    written++;
  }
  log(`  upisano: ${written} izmena`);
  return { written };
}

/** Dopuna videa koji postoji (`--video`): status, naslov, opis i tagovi se ne menjaju. */
export async function publishExisting({ dir, videoId, token, fetch: f = fetch, dryRun = false, thumb = null, log = console.log }) {
  if (!YT_VIDEO_ID.test(videoId)) throw new Error(`"${videoId}" nije YouTube ID`);
  const prep = prepare(dir);
  const old = readState(dir);
  if (old && old.video_id !== videoId) throw new Error(`youtube.json je za video ${old.video_id}, ne ${videoId}`);
  const state = old ?? {
    video_id: videoId, privacy: null, publish_at: null, title_n: prep.meta.title_n,
    thumbnail: null, thumbnail_sha: null, ai_disclosure: null, captions: {},
  };
  log(`dopuna ${videoId} (status, naslov, opis i tagovi se ne menjaju):`);
  return completeVideo({ dir, prep, state, videoId, token, fetch: f, dryRun, thumb, log });
}

// ------------------------------------------------------------------ nov video

/** Uploads plejlista kanala → video istog naslova iz poslednja 24 h. */
async function recentUpload(f, token, title, now) {
  const ch = await call(f, 'GET', `${YT}channels?part=contentDetails&mine=true`, { token });
  const uploads = ch.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
  if (!uploads) return null;
  const r = await call(f, 'GET', `${YT}playlistItems?part=snippet&maxResults=50&playlistId=${uploads}`, { token });
  return findRecentUpload(r.items ?? [], title, now);
}

/** Resumable upload sa sesijom u .cache/upload.json. Vraća resurs videa iz odgovora. */
async function uploadVideo({ dir, fileRel, body, token, fetch: f, chunk, now, log }) {
  const file = path.join(dir, fileRel);
  const stat = fs.statSync(file);
  const sessFile = path.join(dir, '.cache', 'upload.json');
  let session = readJson(sessFile);
  let offset = 0;
  if (session && !sessionUsable(session, stat, fileRel)) {
    log(uploadSessionUri(session.uri)
      ? `  ${fileRel} je promenjen posle početka upload-a — stara sesija se odbacuje`
      : '  .cache/upload.json nosi adresu van YouTube upload-a — sesija se odbacuje');
    fs.rmSync(sessFile, { force: true });
    session = null;
  }
  if (session) {
    const q = await http(f, 'PUT', session.uri, { token, headers: { 'Content-Length': '0', 'Content-Range': `bytes */${stat.size}` } });
    if (q.status === 200 || q.status === 201) return { video: await q.json(), sessFile };
    if (q.status === 308) {
      offset = nextOffset(q.headers.get('range'));
      log(`  nastavak upload-a od ${(offset / 1048576).toFixed(1)} MB`);
    } else if (q.status === 404 || q.status === 410) {
      fs.rmSync(sessFile, { force: true });
      session = null;
      const dup = await recentUpload(f, token, body.snippet.title, now);
      if (dup) {
        throw new Error(`sesija upload-a je istekla, a na kanalu postoji video istog naslova otpremljen u poslednja 24 h (${dup}) — `
          + `proveri ga u Studiju; ako je to ovaj upload: --video ${dup}`);
      }
      log('  sesija upload-a je istekla — počinje nova');
    } else throw new Error(`upit stanja upload-a: HTTP ${q.status} — pokreni ponovo`);
  }
  if (!session) {
    const init = await http(f, 'POST', `${YT_UPLOAD}videos?uploadType=resumable&part=snippet,status`, {
      token,
      headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Length': String(stat.size), 'X-Upload-Content-Type': 'video/mp4' },
      body: JSON.stringify(body),
    });
    if (!init.ok) {
      const b = await init.json().catch(() => ({}));
      throw new Error(init.status === 401 ? HINT_401 : apiErrorMessage(init.status, b, 'videos.insert'));
    }
    const uri = init.headers.get('location');
    if (!uri) throw new Error('videos.insert nije vratio adresu sesije (Location)');
    if (!uploadSessionUri(uri)) throw new Error('videos.insert je vratio adresu sesije van YouTube upload-a — prekid, token se ne šalje dalje');
    session = { uri, file: fileRel, size: stat.size, mtimeMs: stat.mtimeMs, title: body.snippet.title, started_at: new Date(now).toISOString() };
    fs.mkdirSync(path.dirname(sessFile), { recursive: true });
    fs.writeFileSync(sessFile, `${JSON.stringify(session, null, 2)}\n`);
    offset = 0;
  }
  const fd = fs.openSync(file, 'r');
  try {
    for (;;) {
      const next = chunkPlan(stat.size, chunk, offset)[0];
      if (!next) throw new Error('server je primio ceo fajl, a nije potvrdio video — pokreni ponovo (upit stanja sesije)');
      const buf = Buffer.alloc(next.end - next.start + 1);
      fs.readSync(fd, buf, 0, buf.length, next.start);
      const r = await http(f, 'PUT', session.uri, { token, headers: { 'Content-Length': String(buf.length), 'Content-Range': contentRange(next.start, next.end, stat.size) }, body: buf });
      if (r.status === 200 || r.status === 201) return { video: await r.json(), sessFile };
      if (r.status !== 308) throw new Error(`upload: HTTP ${r.status} — pokreni ponovo, nastavlja se od poslednjeg potvrđenog dela`);
      offset = nextOffset(r.headers.get('range'));
      log(`  upload ${Math.round((offset / stat.size) * 100)}%`);
    }
  } finally {
    fs.closeSync(fd);
  }
}

const NEED_CONFIG = ['categoryId', 'license', 'embeddable', 'publicStatsViewable'];

/** Nov video: insert (privatan) → youtube.json → titlovi, lokalizacije, plejliste, thumbnail. */
export async function publishNew({
  dir, titleN, thumb, at = null, token, fetch: f = fetch, config, now = Date.now(), chunk = CHUNK, dryRun = false, newUpload = false, log = console.log,
}) {
  const old = readState(dir);
  if (old?.video_id && !newUpload) {
    throw new Error(`youtube.json već ima video ${old.video_id} — dopuna: node tools/yt-publish.mjs ${relDir(dir)} --video ${old.video_id}; još jedan upload iste epizode: --new-upload`);
  }
  let publishAt = null;
  if (at) {
    const t = Date.parse(at);
    if (!Number.isFinite(t) || t <= now) throw new Error(`--at mora biti ISO vreme u budućnosti (dobijeno ${at})`);
    publishAt = new Date(t).toISOString();
  }
  const prep = prepare(dir, { titleN });
  const missing = NEED_CONFIG.filter((k) => config?.[k] === undefined);
  if (missing.length) {
    throw new Error(`config.json youtube nema ${missing.join(', ')} — node tools/yt-publish.mjs --inspect <ID poslednjeg videa> ispisuje vrednosti iz Studija`);
  }
  if (!thumb || !fs.existsSync(path.join(dir, thumb))) throw new Error(`thumbnail ${thumb} ne postoji (--thumb, putanja u folderu epizode)`);
  const fileRel = finalFile(dir);
  const body = buildInsertBody({ ...prep.en, config, at: publishAt });

  log(`nov video: ${safeLine(prep.en.title)}`);
  log(`  fajl ${fileRel} (${(fs.statSync(path.join(dir, fileRel)).size / 1048576).toFixed(0)} MB) · privatan${publishAt ? ` · zakazan ${publishAt}` : ''}`
    + ' · AI oznaka: da · za decu: ne');
  log(`  opis ${Buffer.byteLength(prep.en.description)} bajtova · tagovi: ${prep.en.tags.join(', ')}`);
  if (dryRun) {
    log(`  posle upload-a: lokalizacije ${YT_LANGS.join('/')}, titlovi ${CAPTION_LANGS.join('/')}, `
      + `plejliste ${prep.playlists.map((p) => p.name).join(', ') || '—'}, thumbnail ${thumb}`);
    log('\nPovratni prevod (za oko vlasnika):');
    for (const l of YT_LANGS) log(`  ${l}: ${safeLine(prep.meta.langs[l].title)}\n      ↩ ${safeLine(prep.meta.langs[l].back.title)}`);
    log('\nSUVO POKRETANJE: ništa nije otpremljeno.');
    return { videoId: null };
  }

  const { video, sessFile } = await uploadVideo({ dir, fileRel, body, token, fetch: f, chunk, now, log });
  const state = {
    video_id: video.id, privacy: 'private', publish_at: publishAt, title_n: titleN, thumbnail: null, thumbnail_sha: null,
    // AI oznaka se potvrđuje samo iz odgovora na insert: videos.list je ne vraća.
    ai_disclosure: video.status?.containsSyntheticMedia === true ? true : null,
    captions: {},
  };
  writeState(dir, state);
  fs.rmSync(sessFile, { force: true });
  log(`  otpremljeno: ${video.id} (privatan)${state.ai_disclosure ? ' · AI oznaka potvrđena' : ' · AI oznaka NIJE potvrđena u odgovoru — proveri u Studiju'}`);
  await completeVideo({ dir, prep, state, videoId: video.id, token, fetch: f, dryRun: false, thumb, log });
  return { videoId: video.id };
}

// ------------------------------------------------------------------ CLI

export const USAGE = `node tools/yt-publish.mjs --login [--client <client_secret_….json>]
node tools/yt-publish.mjs --inspect <videoId>
node tools/yt-publish.mjs episodes/<slug> --title N --thumb <putanja> [--at <ISO>] [--dry-run] [--new-upload]
node tools/yt-publish.mjs episodes/<slug> --video <ID> [--thumb <putanja>] [--dry-run]
Prijava: ${PUBLISH_TOKEN_FILE} (docs/TECH.md §5.12)`;

export function parseArgs(argv) {
  const a = { mode: null, dir: null, titleN: null, thumb: null, at: null, video: null, dryRun: false, newUpload: false, client: null, error: null };
  for (let i = 0; i < argv.length && !a.error; i++) {
    const x = argv[i];
    const val = () => { const v = argv[++i]; if (v === undefined || v.startsWith('--')) a.error = `${x} traži vrednost`; return v; };
    if (x === '--login') a.mode = 'login';
    else if (x === '--inspect') { a.mode = 'inspect'; a.video = val(); }
    else if (x === '--client') a.client = val();
    else if (x === '--title') { const n = Number(val()); if (!Number.isInteger(n) || n < 1) a.error = '--title traži broj naslova iz publish.md'; else a.titleN = n; }
    else if (x === '--thumb') a.thumb = val();
    else if (x === '--at') a.at = val();
    else if (x === '--video') a.video = val();
    else if (x === '--dry-run') a.dryRun = true;
    else if (x === '--new-upload') a.newUpload = true;
    else if (x === '--help' || x === '-h') a.mode = 'help';
    else if (!x.startsWith('--') && !a.dir) a.dir = x;
    else a.error = `nepoznat argument: ${x}`;
  }
  if (a.error || a.mode === 'help' || a.mode === 'login') return a;
  if (a.mode === 'inspect') {
    if (!YT_VIDEO_ID.test(String(a.video))) a.error = `--inspect traži YouTube video ID (11 znakova)`;
    return a;
  }
  if (!a.dir) { a.error = 'zadaj folder epizode (episodes/<slug>)'; return a; }
  if (a.video !== null) {
    a.mode = 'existing';
    if (!YT_VIDEO_ID.test(a.video)) a.error = `--video traži YouTube video ID (11 znakova), dobijeno "${a.video}"`;
    else if (a.titleN !== null) a.error = '--title ne ide uz --video: naslov dopune je onaj iz localize/meta.json';
    else if (a.at !== null) a.error = '--at ne ide uz --video: dopuna ne menja status videa';
    else if (a.newUpload) a.error = '--new-upload ne ide uz --video';
    return a;
  }
  a.mode = 'new';
  if (a.titleN === null) a.error = '--title N: koji naslov iz publish.md';
  else if (!a.thumb) a.error = '--thumb <putanja>: thumbnail koji je vlasnik izabrao (npr. flow/thumb2B-1.jpeg)';
  return a;
}

const LOGIN_STEPS = `Otvori link ispod u pregledaču (Ctrl+klik) i prijavi se nalogom koji upravlja kanalom:
  • ako pita za nalog ili kanal → izaberi Animated Tales
  • „Google hasn't verified this app" → Advanced → Go to … (unsafe): to je tvoja aplikacija iz tvog projekta
  • čekiraj dozvolu za YouTube (upravljanje videima i titlovima) → Continue
    (dozvola formalno uključuje i brisanje; alat nema nijednu putanju za brisanje)
Alat čeka 5 minuta.`;

async function inspect(f, token, id) {
  const v = await getVideo(f, token, id, 'snippet,status,localizations,contentDetails');
  if (!v) throw new Error(`video ${id} nije pronađen`);
  const s = v.snippet ?? {};
  const st = v.status ?? {};
  console.log(`${id}: ${safeLine(s.title)}`);
  console.log(`  categoryId ${s.categoryId} · defaultLanguage ${s.defaultLanguage ?? '—'} · defaultAudioLanguage ${s.defaultAudioLanguage ?? '—'}`);
  console.log(`  opis ${Buffer.byteLength(s.description ?? '')} bajtova · tagova ${(s.tags ?? []).length} · lokalizacije: ${Object.keys(v.localizations ?? {}).join(', ') || '—'}`);
  console.log(`  privacy ${st.privacyStatus} · license ${st.license} · embeddable ${st.embeddable} · publicStatsViewable ${st.publicStatsViewable}`);
  console.log(`  madeForKids ${st.madeForKids} (samo čitanje) · selfDeclaredMadeForKids ${st.selfDeclaredMadeForKids ?? '—'}`);
  console.log('  AI oznaka (containsSyntheticMedia): videos.list je ne vraća — vidi Studio');
  console.log(`\nza tools/config.json:\n  "youtube": ${JSON.stringify({ categoryId: s.categoryId, license: st.license, embeddable: st.embeddable, publicStatsViewable: st.publicStatsViewable, selfDeclaredMadeForKids: false })}`);
}

async function main(argv) {
  const args = parseArgs(argv);
  if (args.mode === 'help') { console.log(USAGE); return 0; }
  if (args.error) { console.error(`${args.error}\n\n${USAGE}`); return 2; }

  const c = loadClient(args.mode === 'login' ? { explicit: args.client } : {});
  if (c.error) { console.error(c.source ? c.error : OAUTH_HELP); return 1; }
  if (args.mode === 'login') {
    const tok = await login({ client: c.client, scopes: PUBLISH_SCOPES, title: 'yt-publish', onUrl: (url) => console.log(`\n${LOGIN_STEPS}\n\n${url}\n`) });
    writeSecret(PUBLISH_TOKEN_FILE, `${JSON.stringify(tok, null, 2)}\n`);
    console.log(`prijava za upload sačuvana: ${PUBLISH_TOKEN_FILE}`);
    return 0;
  }
  const saved = readJson(PUBLISH_TOKEN_FILE);
  if (!saved) { console.error('nije prijavljen za upload — node tools/yt-publish.mjs --login (docs/TECH.md §5.12)'); return 1; }
  const token = await accessToken({ client: c.client, token: saved });

  if (args.mode === 'inspect') { await inspect(fetch, token, args.video); return 0; }
  const dir = path.resolve(args.dir);
  if (args.mode === 'existing') {
    await publishExisting({ dir, videoId: args.video, token, dryRun: args.dryRun, thumb: args.thumb });
    return 0;
  }
  const config = readJson(path.join(HERE, 'config.json'))?.youtube;
  await publishNew({ dir, titleN: args.titleN, thumb: args.thumb, at: args.at, token, config, dryRun: args.dryRun, newUpload: args.newUpload });
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (err) => {
    console.error(err.message ?? String(err));
    process.exitCode = 1;
  });
}
