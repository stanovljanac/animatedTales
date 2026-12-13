// tools/yt-reply.mjs
//
// Bot za komentare (9. dec 2026): dva puta dnevno GitHub Actions pročita nove komentare na kanalu, Claude
// (Claude Code CLI, `bot/rules.md`) napiše utemeljene odgovore, a ovaj alat ih proveri i objavi sa naloga
// „Animated Tales Bot". Ono što bot ne zna, preskače. Dizajn: docs/superpowers/specs/2026-12-09-yt-comment-bot.md.
//
//   node tools/yt-reply.mjs --fetch [--window-hours N]   YouTube → filteri → bot/run/inbox.json + bot/run/kb/
//   node tools/yt-reply.mjs --post [--dry-run]           bot/run/outbox.json → provera → objava → stanje
//
// Granica poverenja: `--fetch` i `--post` imaju YouTube tajne, a Claude između njih nema mrežu ni tajne.
// Claude-ov outbox je samo predlog: kod proverava citat, dužinu, link i `@`, i sam dodaje potpis.
// Javni log nosi zbirne brojeve i ID i naslov neprepoznatog videa, a grana stanja ID-jeve komentara; nikad autora,
// tekst komentara ni razlog.

import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { stripAudioTags } from './audio-tags.mjs';
import { BOT_CATEGORIES, BOT_DONE_CAP, NARRATION_SPLIT_MARK, botInboxErrors, botOutboxErrors, botStateErrors, botVideosErrors, safeLine, titleKey } from './contract.mjs';
import { CHANNEL, descriptionOf } from './medium.mjs';
import { forms, nameRe, parseTitles } from './publish.mjs';
import { PUBLISH_SCOPES } from './yt-publish.mjs';
import {
  API, APP_DIR, CLIENT_FILE, OAUTH_HELP, ROOT, SHORT_MAX_S, accessToken, apiErrorMessage, errorReason, loadClient, login,
  parseClient, parseDuration, writeSecret,
} from './yt-stats.mjs';

// ------------------------------------------------------------------ konstante prolaza

/** Prozor bez stanja: „samo ono od pre 24h" (vlasnik, 9. dec). */
export const WINDOW_HOURS = 24;
/** Gornja granica prozora: bot koji danima nije radio ne odgovara na stare komentare (spec 5.1). */
export const WINDOW_CAP_HOURS = 72;
/** API nema filter po datumu; 5 stranica po 100 niti je daleko iznad dnevnih komentara kanala (5 jedinica). */
export const MAX_PAGES = 5;
/** Zaštita od petlje: više od 20 odgovora u jednoj noći znači da nešto nije u redu (spec 5.5). */
export const MAX_REPLIES = 20;
export const DONE_CAP = BOT_DONE_CAP;
/**
 * Najviše znakova komentara koje Claude vidi (YouTube dozvoljava 10.000). Pitanje gledaoca stane u
 * nekoliko rečenica; duži tekst samo troši Pro limit i daje više mesta za ubačena uputstva (9. dec).
 */
export const TEXT_MAX = 1500;
export const MAIN_CHANNEL = CHANNEL.id;

const HOUR = 3600_000;

// ------------------------------------------------------------------ prozor i filteri (spec 5.1, 5.3)

/**
 * Početak prozora. Od početka poslednjeg uspešnog prolaza, a ne strogo `sada − 24h`: GitHub cron ume
 * da zakasni satima (11. dec 2026: 16 h) ili da se ispusti, pa bi fiksnih 24h gubilo komentare između dva prolaza. Ovako se
 * prozori dodiruju bez rupe i bez preklapanja. `windowHours` (ručno, za testove) zamenjuje oba pravila.
 * @param {{lastOk: string|null, now: Date, windowHours?: number|null}} a
 */
export function windowStart({ lastOk, now, windowHours = null }) {
  const t = now.getTime();
  if (windowHours !== null && windowHours !== undefined) return new Date(t - windowHours * HOUR);
  if (!lastOk) return new Date(t - WINDOW_HOURS * HOUR);
  return new Date(Math.max(Date.parse(lastOk), t - WINDOW_CAP_HOURS * HOUR));
}

/** commentThreads.list vraća najviše 5 odgovora po niti; ako ih ima više, odgovor kanala može biti među ostalima. */
export const needsAllReplies = (thread) =>
  (thread.snippet?.totalReplyCount ?? 0) > (thread.replies?.comments?.length ?? 0);

const authorOf = (c) => c?.snippet?.authorChannelId?.value ?? null;

/** Tekst komentara za Claude-a: bez kontrolnih znakova (osim novog reda i taba), najviše TEXT_MAX znakova. */
const cleanText = (s) => Array.from(String(s).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, ''))
  .slice(0, TEXT_MAX).join('');

/**
 * Niti → inbox (spec 5.3). Redosled provera je i redosled brojanja: obrađen ID se broji kao `obrađen`
 * i kad je bot u niti već odgovorio, pa ponovljen prolaz nad istim prozorom kaže „obrađen: N" (plan,
 * Task 11 Step 5). Inbox stavka nema autora: manje prostora za ubacivanje uputstava i ništa lično ne
 * ide Claude-u. Vlasnikovi test nalozi su obični gledaoci (vlasnik, 9. dec), pa liste preskakanja nema.
 * @param {object[]} threads stavke commentThreads.list (part=snippet,replies)
 * @param {{since: Date, now: Date, botId: string, done: Set<string>, videos: Record<string, string|null>,
 *   titles?: Record<string, string>}} ctx
 * @param {Map<string, object[]>} repliesById pun spisak odgovora niti iz comments.list (dopuna)
 */
export function selectInbox(threads, ctx, repliesById = new Map()) {
  const counts = { vreme: 0, autor: 0, odgovoreno: 0, 'obrađen': 0, zatvoreno: 0 };
  const inbox = [];
  const needReplies = [];
  const since = ctx.since.getTime();
  const now = ctx.now.getTime();
  const ours = new Set([MAIN_CHANNEL, ctx.botId]);
  for (const t of threads) {
    const top = t.snippet?.topLevelComment;
    const s = top?.snippet ?? {};
    const at = Date.parse(s.publishedAt);
    const videoId = s.videoId ?? t.snippet?.videoId ?? null;
    if (!(at >= since && at <= now)) { counts.vreme++; continue; }
    if (ours.has(authorOf(top))) { counts.autor++; continue; }
    if (ctx.done.has(top.id)) { counts['obrađen']++; continue; }
    const replies = repliesById.get(t.id) ?? t.replies?.comments ?? [];
    if (replies.some((r) => ours.has(authorOf(r)))) { counts.odgovoreno++; continue; }
    // Komentar bez videa (stara diskusija kanala) nema gde da dobije odgovor u okviru bota.
    if (t.snippet?.canReply !== true || !videoId) { counts.zatvoreno++; continue; }
    // Fail-closed: nit sa više odgovora nego što je API vratio ne ulazi u inbox dok pozivalac ne donese
    // pun spisak (comments.list); odgovor kanala može biti baš među nevraćenima (bezbednosna provera, 9. dec).
    if (needsAllReplies(t) && !repliesById.has(t.id)) { needReplies.push(t.id); continue; }
    inbox.push({
      comment_id: top.id,
      video_id: videoId,
      video_title: ctx.titles?.[videoId] ?? '',
      slug: ctx.videos[videoId] ?? null,
      text: cleanText(s.textDisplay || s.textOriginal || ''),
      published_at: s.publishedAt,
    });
  }
  return { inbox, counts, needReplies };
}

// ------------------------------------------------------------------ YouTube Data API (spec 5.2)

/**
 * Jedini endpointi koje bot zove: čitanje niti, odgovora, svog kanala, naslova i liste otpremanja kanala
 * (spisak epizoda, 11. dec 2026); upis odgovora.
 */
export const YT_ENDPOINTS = ['commentThreads', 'comments', 'channels', 'videos', 'playlistItems'];

/**
 * Jedan poziv Data API-ja sa OAuth tokenom bot naloga (zaglavlje `Authorization`, nikad ključ u URL-u,
 * jer je log Actions-a javan). Greška nosi `status` i `reason` kao `api()` u yt-stats.mjs.
 * @param {'GET'|'POST'} method
 */
export async function ytRequest(method, endpoint, params, token, { fetch: f = fetch, body } = {}) {
  // Token bot naloga sme da ode samo na endpointe koje bot koristi (bezbednosna provera, 10. dec): putanja
  // ili pun URL bi preko `new URL(endpoint, API)` poslao zaglavlje Authorization na drugi host.
  if (!YT_ENDPOINTS.includes(endpoint)) throw new Error(`nedozvoljen endpoint "${endpoint}" (dozvoljeno: ${YT_ENDPOINTS.join(', ')})`);
  const url = new URL(endpoint, API);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
  const init = { method, headers, signal: AbortSignal.timeout(20_000) };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const res = await f(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(apiErrorMessage(res.status, data, endpoint));
    err.status = res.status;
    err.reason = errorReason(data);
    throw err;
  }
  return data;
}

/**
 * Niti sa svih videa kanala, najnovije prve. API nema filter po datumu, pa se čita stranica po
 * stranica i staje se posle prve stranice na kojoj nijedan top-level komentar nije u prozoru; posle
 * toga su sve starije (`order=time`). Jedna jedinica po stranici.
 */
export async function fetchThreads({ channelId, since, token, fetch: f = fetch, maxPages = MAX_PAGES }) {
  const threads = [];
  let pageToken;
  for (let p = 0; p < maxPages; p++) {
    const res = await ytRequest('GET', 'commentThreads', {
      part: 'snippet,replies', allThreadsRelatedToChannelId: channelId, order: 'time', maxResults: 100,
      textFormat: 'plainText', pageToken,
    }, token, { fetch: f });
    const items = res.items ?? [];
    threads.push(...items);
    pageToken = res.nextPageToken;
    const anyNew = items.some((t) => Date.parse(t.snippet?.topLevelComment?.snippet?.publishedAt) >= since.getTime());
    if (!pageToken || !anyNew) break;
  }
  return threads;
}

/** Svi odgovori jedne niti (comments.list), kad ih nit ima više nego što commentThreads vraća. */
export async function fetchReplies(parentId, token, { fetch: f = fetch } = {}) {
  const all = [];
  let pageToken;
  for (let p = 0; p < 100; p++) {
    const res = await ytRequest('GET', 'comments', {
      part: 'snippet', parentId, maxResults: 100, textFormat: 'plainText', pageToken,
    }, token, { fetch: f });
    all.push(...(res.items ?? []));
    pageToken = res.nextPageToken;
    if (!pageToken) break;
  }
  return all;
}

/** ID kanala naloga čiji je token: bot ne odgovara sam sebi, a ID se ne čuva u repou. */
export async function botChannelId(token, { fetch: f = fetch } = {}) {
  const res = await ytRequest('GET', 'channels', { part: 'id', mine: true }, token, { fetch: f });
  const id = res.items?.[0]?.id;
  if (!id) throw new Error('nalog tokena nema YouTube kanal — prijavi se bot nalogom (node tools/yt-reply.mjs --login)');
  return id;
}

/**
 * Naslov i opis videa (videos.list, 50 ID-jeva po pozivu, 1 jedinica). commentThreads ih ne nosi, a po njima
 * se prepoznaje epizoda; Claude-u naslov govori o čemu je video kad epizoda nije prepoznata. Video koga API
 * ne vrati (obrisan, privatan) nema unos.
 * @returns {Promise<Record<string, {title: string, description: string}>>}
 */
export async function fetchVideoInfo(ids, token, { fetch: f = fetch } = {}) {
  const info = {};
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += 50) {
    const res = await ytRequest('GET', 'videos', { part: 'snippet', id: unique.slice(i, i + 50).join(','), maxResults: 50 },
      token, { fetch: f });
    for (const v of res.items ?? []) info[v.id] = { title: v.snippet?.title ?? '', description: v.snippet?.description ?? '' };
  }
  return info;
}

/** Lista otpremanja kanala ima ID kanala sa „UU" umesto „UC"; tako ne treba poziv channels.list. */
const UPLOADS_PLAYLIST = `UU${MAIN_CHANNEL.slice(2)}`;
/**
 * Zaštita od beskonačnog listanja: 20 stranica po 50 je hiljadu videa. Kad je granica dostignuta, a lista ima još
 * stranica, `fetchUploads` pada: odsečen spisak bi izostavio epizode (pregled grane, 11. dec 2026).
 */
const UPLOAD_PAGES = 20;

/**
 * Javni videi glavnog kanala (dizajn 11. dec 2026, 5.2): lista otpremanja, pa naslov, opis, datum i trajanje
 * iz videos.list. Bot nije vlasnik kanala, pa privatne i zakazane ne vidi (provereno uživo 11. dec: 45 od 45
 * javnih); `privacyStatus` se ipak proverava, jer spisak ne sme da najavi video koji još nije javan. Zakazana
 * premijera je `public` i već ima trajanje, pa se traži i `liveBroadcastContent: 'none'` (video je emitovan).
 * Oko 3 jedinice po prolazu.
 * @returns {Promise<{id: string, title: string, description: string, published_at: string, duration_s: number|null}[]>}
 */
export async function fetchUploads(token, { fetch: f = fetch } = {}) {
  const ids = [];
  let pageToken;
  for (let p = 0; p < UPLOAD_PAGES; p++) {
    const res = await ytRequest('GET', 'playlistItems', {
      part: 'contentDetails', playlistId: UPLOADS_PLAYLIST, maxResults: 50, pageToken,
    }, token, { fetch: f });
    ids.push(...(res.items ?? []).map((i) => i.contentDetails?.videoId).filter(Boolean));
    pageToken = res.nextPageToken;
    if (!pageToken) break;
  }
  if (pageToken) throw new Error(`lista otpremanja ima više od ${UPLOAD_PAGES * 50} videa — spisak bi bio odsečen; podigni UPLOAD_PAGES`);
  const out = [];
  for (let i = 0; i < ids.length; i += 50) {
    const res = await ytRequest('GET', 'videos', { part: 'snippet,contentDetails,status', id: ids.slice(i, i + 50).join(','), maxResults: 50 },
      token, { fetch: f });
    for (const v of res.items ?? []) {
      if (v.status?.privacyStatus !== 'public' || v.snippet?.liveBroadcastContent !== 'none') continue;
      out.push({ id: v.id, title: v.snippet?.title ?? '', description: v.snippet?.description ?? '',
        published_at: v.snippet?.publishedAt ?? '', duration_s: parseDuration(v.contentDetails?.duration) });
    }
  }
  return out;
}

/**
 * Tačan tekst zaglavlja. Spisak dokazuje samo ono što je na njemu: prva rečenica opisa je udica, a ne sažetak,
 * pa tema može biti u epizodi a da je spisak ne imenuje. Zato zaglavlje ne dozvoljava tvrdnju „kanal nema video
 * o tome" (pregled grane, 11. dec 2026: spisak nije imenovao Mansa Musu, Fenrira ni Persijance).
 */
export const EPISODES_HEADER = 'These are the full episodes on the channel, built from its public videos. A topic can be inside an episode without being named here, so this list never proves that the channel has no video about something.';

/**
 * `bot/run/episodes.md`: dugi videi kanala po datumu objave, svaki sa naslovom (bez hashtagova), glavnim likovima
 * koje naslov ne imenuje ni u jednom obliku (`names`, iz `episode.json` `protagonists` prepoznate epizode; ispisuje
 * se prvi oblik) i prvom rečenicom opisa. Pravi se svake noći iz kanala, a ne pri publishu: tako bot zna samo za ono
 * što je stvarno javno, i ne najavljuje video čija je objava odložena. Shortovi ne ulaze, jer nisu cele epizode.
 * @param {{title: string, description: string, published_at: string, duration_s: number|null, names?: (string|string[])[]}[]} uploads
 */
export function episodesList(uploads) {
  const lines = uploads.filter((u) => u.duration_s > SHORT_MAX_S)
    .sort((a, b) => String(a.published_at).localeCompare(String(b.published_at)))
    .map((u) => {
      const title = safeLine(String(u.title).replace(/#[\p{L}\p{N}_]+/gu, ' '));
      // Ime koje naslov već nosi se ne ponavlja; ostala su jedini trag da je lik u epizodi („The King Who …").
      const names = (u.names ?? []).filter((n) => !forms(n).some((x) => nameRe(x).test(title))).map((n) => safeLine(forms(n)[0]));
      const head = names.length ? `- "${title}" (main characters: ${names.join(', ')})` : `- "${title}"`;
      // Prva rečenica prvog pasusa; opis bez tačke daje ceo pasus (safeLine ga skraćuje).
      const paragraph = String(u.description).trim().split('\n')[0];
      const sentence = safeLine(paragraph.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? paragraph, 300);
      return sentence ? `${head}: ${sentence}` : head;
    });
  return `${EPISODES_HEADER}\n\n${lines.join('\n')}\n`;
}

// ------------------------------------------------------------------ baza znanja po epizodi (spec 5.4)

export const KB_HEADER = '<!-- generisano: yt-reply --fetch; ne menjati -->';

/**
 * Narracija iz `script.md` kako je izgovorena: bez HTML komentara (glas, ALT outro, beleške), audio tagova
 * (isti `stripAudioTags` kao `align.mjs`) i markdown naslova (`## OUTRO` nije izgovoren, tekst ispod jeste).
 */
export function scriptToNarration(md) {
  const noComments = String(md).replace(/<!--[\s\S]*?-->/g, ' ').replaceAll(NARRATION_SPLIT_MARK, ' ');
  return stripAudioTags(noComments).replace(/^#{1,6}\s.*$/gm, ' ').replace(/\s+/g, ' ').trim();
}

/** Narracija starih epizoda bez skripte: rečenice iz `timing.json` (ASR prepis, `align.mjs --asr-script`). */
export const timingToNarration = (timing) => (timing?.sentences ?? []).map((s) => s.text).join(' ');

const readIf = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/^﻿/, '') : null);

/**
 * Baza znanja jedne epizode, iz komitovanih fajlova, pri svakom prolazu (nikad ručno). Citat odgovora tipa a
 * mora doslovno da stoji ovde, pa baza nosi samo ono što epizoda zaista kaže: naslov, opis videa, belešku za
 * gledaoce (`viewer-notes.md`, 12. dec 2026), narraciju, ceo research i tvrdnje iz `claims.json`. Šta fali piše se u zaglavlje, da se vidi koja epizoda je slaba.
 * @param {string} slug
 * @param {{root?: string, dir?: string}} [o] `dir` zamenjuje `root/episodes/<slug>` (fixture-i)
 * @returns {{text: string, missing: string[]}}
 */
export function buildKb(slug, { root = ROOT, dir = path.join(root, 'episodes', slug) } = {}) {
  const missing = [];
  const sections = [];
  const episode = JSON.parse(readIf(path.join(dir, 'episode.json')) ?? '{}');

  const desc = descriptionOf(readIf(path.join(dir, 'publish.md')) ?? '');
  if (desc) sections.push(['Description', desc]);
  else missing.push('publish.md');

  // Beleška odgovara na pitanja koja narracija otvara, a ne rešava (ko nedostaje među 12 bogova). Pitanja su njeni
  // naslovi, pa ih spuštam za nivo ispod „## Viewer notes"; naslov fajla i HTML komentar (izvori) ne trebaju botu.
  const notes = readIf(path.join(dir, 'viewer-notes.md'));
  if (notes !== null) {
    sections.push(['Viewer notes', notes.replace(/\r\n/g, '\n').replace(/<!--[\s\S]*?-->/g, '').replace(/^# .*$/gm, '')
      .replace(/^## /gm, '### ').replace(/\n{3,}/g, '\n\n').trim()]);
  } else missing.push('viewer-notes.md');

  const script = readIf(path.join(dir, 'script.md'));
  const timing = readIf(path.join(dir, 'timing.json'));
  if (script === null) missing.push('script.md');
  if (script !== null) sections.push(['Narration', scriptToNarration(script)]);
  else if (timing !== null) sections.push(['Narration', timingToNarration(JSON.parse(timing))]);
  else missing.push('timing.json');

  const research = readIf(path.join(dir, 'research.md'));
  if (research !== null) sections.push(['Research', research.trim()]);
  else missing.push('research.md');

  const claimsText = readIf(path.join(dir, 'claims.json'));
  let claims = null;
  try { claims = claimsText === null ? null : JSON.parse(claimsText); } catch { claims = null; }
  if (claims?.claims?.length) sections.push(['Claims', claims.claims.map((c) => `- (${c.category}) ${c.text}`).join('\n')]);
  else missing.push('claims.json');

  const head = [KB_HEADER];
  if (missing.length) head.push(`<!-- nedostaje: ${missing.join(', ')} -->`);
  const body = sections.map(([h, t]) => `## ${h}\n\n${t}\n`).join('\n');
  return { text: `${head.join('\n')}\n# ${episode.title ?? slug}\n\n${body}`, missing };
}

// ------------------------------------------------------------------ prepoznavanje videa (dizajn 11. dec 2026, 5.1)

/** Kraći početak opisa nije dokaz: opšta rečenica („Full story on the channel.") stoji ispod više videa. */
const DESC_HEAD_MIN = 60;
/** Dovoljno za jedinstven početak, a kraće od prve izmene koju vlasnik obično napravi u opisu. */
const DESC_HEAD_MAX = 80;
/** Pragovi iz probe nad 44 videa (11. dec 2026): uhvatili su ručno izmenjen naslov, a nijedan pogrešan. */
const WORDS_MIN = 0.6;
const WORDS_LEAD = 0.2;
/** Bez ovoga „The King …" liči 2/3 na „The Substitute King": kratak naslov se poklopi preko „the" i jedne reči. */
const WORDS_COMMON_MIN = 3;
/**
 * Reči koje ne nose temu, pa ne broje u udelu. „Athena and Poseidon: The Contest for Athens (Greek Gods, Part 5)"
 * se poklapao sa Part 1 preko „and", „the", „for" i „part" (pregled grane, 11. dec 2026). Imena serije („greek",
 * „gods") ostaju: različite delove razdvaja broj dela (`partOf`).
 */
const FILLER_WORDS = new Set(['the', 'and', 'for', 'who', 'how', 'why', 'what', 'when', 'did', 'was', 'were', 'are', 'with',
  'from', 'that', 'this', 'his', 'her', 'its', 'into', 'than', 'they', 'their', 'not', 'but', 'part']);

/**
 * Sekcije `## N. …` iz `short/shorts.md`: svaka je jedan Short sa svojih pet naslova i opisom. Odeljci bez
 * broja („Ruta do Shorta") su beleške za vlasnika.
 * @returns {{name: string, titles: string[], description: string}[]}
 */
export function shortSections(text) {
  return String(text).replace(/\r\n/g, '\n').split(/^(?=## )/m).flatMap((section) => {
    const name = section.match(/^## (\d+\..*)/)?.[1].trim();
    if (!name) return [];
    const description = section.match(/^DESCRIPTION:\s*\n(.+)/m)?.[1].trim() ?? '';
    return [{ name, titles: parseTitles(section).map((t) => t.title), description }];
  });
}

/**
 * Po čemu se video prepoznaje kao ova epizoda. Naslovi su svih 5 opcija, jer se iz fajlova ne vidi koju je
 * vlasnik izabrao, a za Short se izbor nigde ne beleži. `titles` i `descHeads` su već ključevi (`titleKey`).
 * `names` su glavni likovi (`protagonists`, svaki sa svim svojim oblicima) za spisak epizoda.
 * @returns {{slug: string, videoId: string|null, titles: string[], descHeads: string[], names: string[][]}}
 */
export function episodeEntry(dir, slug) {
  const episode = readJsonIf(path.join(dir, 'episode.json'));
  const publish = readIf(path.join(dir, 'publish.md')) ?? '';
  const shorts = shortSections(readIf(path.join(dir, 'short', 'shorts.md')) ?? '');
  const titles = [
    episode?.title,
    ...parseTitles(publish).map((t) => t.title),
    ...shorts.flatMap((s) => s.titles),
  ];
  return {
    slug,
    videoId: readJsonIf(path.join(dir, 'youtube.json'))?.video_id ?? null,
    titles: [...new Set(titles.map(titleKey))].filter(Boolean),
    descHeads: [descriptionOf(publish), ...shorts.map((s) => s.description)].map(titleKey)
      .filter((d) => d.length >= DESC_HEAD_MIN).map((d) => d.slice(0, DESC_HEAD_MAX)),
    names: (Array.isArray(episode?.protagonists) ? episode.protagonists : [])
      .map((p) => forms(p).map(String).filter(Boolean)).filter((f) => f.length),
  };
}

/**
 * Sve epizode sa diska; folder bez `episode.json` nije epizoda. Epizoda čiji se fajl ne čita (neispravan JSON u
 * izradi) se preskače i javlja kroz `onSkip`, umesto da obori noćni prolaz za sve videe (pregled grane, 11. dec 2026).
 * @param {string} root
 * @param {{onSkip?: (slug: string, err: Error) => void}} [opts]
 */
export function episodeIndex(root, { onSkip = () => {} } = {}) {
  const base = path.join(root, 'episodes');
  return fs.readdirSync(base).sort()
    .filter((slug) => fs.existsSync(path.join(base, slug, 'episode.json')))
    .flatMap((slug) => {
      try {
        return [episodeEntry(path.join(base, slug), slug)];
      } catch (err) {
        onSkip(slug, err);
        return [];
      }
    });
}

/**
 * Reči duže od 2 slova, bez reči koje ne nose temu; navodnik i crtica dele reč, pa je „Hephaestus's" isto što i
 * „Hephaestus".
 */
const wordSet = (key) => new Set((key.match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 2 && !FILLER_WORDS.has(w)));

/** Broj dela iz ključa naslova („… part 5" → „5"), ili null. */
const partOf = (key) => key.match(/(?<![\p{L}\p{N}])part (\d+)(?![\p{L}\p{N}])/u)?.[1] ?? null;

/** Udeo zajedničkih reči prema kraćem naslovu: dopisana reč ne kvari pogodak. Premalo zajedničkih reči daje 0. */
function wordShare(a, b) {
  const common = [...a].filter((w) => b.has(w)).length;
  return common >= WORDS_COMMON_MIN ? common / Math.min(a.size, b.size) : 0;
}

/**
 * Koja je epizoda ovaj video. Prvo pravilo koje nešto nađe odlučuje; kad nađe dve epizode, ne bira se
 * nijedna i ne ide se na slabije pravilo: pogrešno spojen video daje netačan javni odgovor, a neprepoznat
 * samo tišinu i red u logu. Izuzetak se tada upisuje u `bot/videos.json`.
 * @param {{id: string, title: string, description: string}} video
 * @param {ReturnType<typeof episodeIndex>} index
 * @param {Record<string, string|null>} overrides `bot/videos.json`; `null` = video nije epizoda
 * @returns {{slug: string|null, how: 'mapa'|'youtube.json'|'naslov'|'opis'|'reči'|null}}
 */
export function matchVideo(video, index, overrides) {
  if (Object.hasOwn(overrides, video.id)) return { slug: overrides[video.id], how: 'mapa' };
  const title = titleKey(video.title);
  const description = titleKey(video.description);
  const rules = [
    ['youtube.json', (e) => e.videoId === video.id],
    ['naslov', (e) => e.titles.includes(title)],
    ['opis', (e) => e.descHeads.some((head) => description.startsWith(head))],
  ];
  for (const [how, matches] of rules) {
    const hits = index.filter(matches);
    if (hits.length === 1) return { slug: hits[0].slug, how };
    if (hits.length > 1) return { slug: null, how: null };
  }
  // Video sa brojem dela se poredi samo sa naslovima istog dela: nov deo serije, čiji fajlovi još nisu na disku,
  // ne sme da ode starom delu (Part 5 → Part 1, „Fenrir, Part 2" → tyr-and-fenrir; pregled grane, 11. dec 2026).
  const words = wordSet(title);
  const part = partOf(title);
  const [best, second] = index
    .map((e) => ({ slug: e.slug, share: Math.max(0, ...e.titles.filter((t) => part === null || partOf(t) === part)
      .map((t) => wordShare(words, wordSet(t)))) }))
    .sort((a, b) => b.share - a.share);
  // 1 − 0,8 je u binarnom zapisu malo ispod 0,2, pa razmak ima toleranciju.
  const clear = best && best.share >= WORDS_MIN && best.share - (second?.share ?? 0) >= WORDS_LEAD - 1e-9;
  return clear ? { slug: best.slug, how: 'reči' } : { slug: null, how: null };
}

// ------------------------------------------------------------------ provera odgovora (spec 5.5)

/** Potpis svakog odgovora; dodaje ga kod, pa ga Claude ne može izostaviti (tekst vlasnika, 9. dec). */
export const SIGNATURE = '\n\n🤖 This is an automatically generated answer based on Animated Tales FAQ rules.';
/** Najviše znakova odgovora bez potpisa: činjenica traži dve-tri rečenice, zahvalnica jednu. */
export const REPLY_MAX = { a: 400, b: 400, c: 200, d: 200 };
/** Najkraći citat koji dokazuje odgovor: kraći se slučajno nađe bilo gde u bazi. */
export const EVIDENCE_MIN = 20;

/** Oblik teksta za poređenje citata: NFKC, tipografski navodnici i crte u ASCII, sažeti razmaci, mala slova. */
export const normalizeForMatch = (s) => String(s).normalize('NFKC')
  .replace(/[‘’‛ʼ]/g, "'").replace(/[“”„]/g, '"').replace(/[‒–—―−]/g, '-')
  .replace(/\s+/g, ' ').trim().toLowerCase();

/** Domeni koji se pišu rečju („example dot xyz"); spisak samo za taj oblik, jer je „dot" i obična reč. */
const SPELLED_TLDS = 'com|net|org|io|be|co|tv|me|info|xyz|ru|de|uk|us|ly|gg|ai|app|dev|site|online|shop|link';
/**
 * Fail-closed (bezbednosna provera, 10. dec): svaka reč, tačka i bar dva slova je domen, a ne samo spisak
 * poznatih završetaka, jer domena ima na hiljade. Lažni pogodak („EE.UU.", „Node.js") samo utiša odgovor;
 * propušten link bi bio javan. Skraćenice sa jednim slovom posle tačke (e.g., a.m., U.S., Ph.D.) prolaze.
 */
/**
 * Završeci koji posle „tačka, razmak" znače domen („example. com"). Kratak spisak, jer je „tačka, razmak, reč"
 * i obična granica rečenice; bez reči koje počinju rečenicu (me, de, us, co, be, ai).
 */
const SPACED_TLDS = 'com|net|org|io|xyz|ru|tv|info|ly|gg';
const LINK_RES = [
  /https?:\/\//i,
  /\bwww\s*\./i,
  // Tačka je obavezna: bez nje bi i reč „YouTube" bila link (10. dec).
  /youtu\s*\.\s*be/i,
  /[\p{L}\p{N}_-]\.\p{L}{2,}/u,
  /[\p{L}\p{N}]\s*[[(]\s*(?:\.|dot)\s*[\])]\s*\p{L}{2,}/iu,
  /[\p{L}\p{N}]\s+\.\s*\p{L}{2,}/u,
  new RegExp(String.raw`[\p{L}\p{N}]\.\s+(?:${SPACED_TLDS})\b`, 'iu'),
  new RegExp(String.raw`\bdot\s+(?:${SPELLED_TLDS})\b`, 'i'),
];
/** Znaci koji izgledaju kao tačka (srednja tačka, tačka za nabrajanje, sirijska, katakana…). */
const DOT_LOOKALIKES = /[·•․‧∙⋅﹒．。｡܁܂⸱⸳・･]/g;

/**
 * Da li tekst nosi link, i prerušen (`WWW.Example.com`, `example [.] com`, `example dot com`, puna širina
 * slova, tačka-dvojnik, nevidljiv znak usred domena). Bot nikad ne šalje link: link u odgovoru je najčešći
 * oblik spama i jedini način da ubačeno uputstvo nekog nekud odvede. Preostaje razređeno pisanje
 * („e v i l . c o m"): njega ne hvata ni ovo, pa odbranu nose i rules.md i Claude bez mreže.
 */
export const hasLink = (s) => {
  const t = String(s).normalize('NFKC').replace(/\p{Cf}/gu, '').replace(DOT_LOOKALIKES, '.');
  return LINK_RES.some((re) => re.test(t));
};

const no = (why) => ({ ok: false, why });

/**
 * Sme li odgovor iz outbox-a na YouTube. Claude-ov outbox je predlog, a ovo je granica: komentar iz inbox-a,
 * kategorija a–d, dužina, bez linka i `@`, a za a i b svaki citat doslovno u bazi tog videa (a) ili u FAQ-u
 * (b), i bar jedan od EVIDENCE_MIN znakova. Jedan izmišljen citat obara ceo odgovor: znak je da odgovor nije
 * iz baze (ono što bot ne zna, preskače). `why` je kratka šifra za zbirni log.
 * @returns {{ok: true, text: string} | {ok: false, why: string}}
 */
/**
 * Niz nalik tokenu: prefiks Claude tokena ili 32+ znaka bez razmaka iz azbuke tokena. Claude u CI-ju ima
 * CLAUDE_CODE_OAUTH_TOKEN u okruženju, a odgovor c/d ne traži citat; token nema tačku, pa ga filter linkova ne
 * vidi. Najduža engleska reč u odgovoru je daleko ispod 32 znaka (bezbednosna provera, 10. dec).
 */
const SECRET_RUN = 32;
function looksLikeSecret(s) {
  const t = s.normalize('NFKC').replace(/\p{Cf}/gu, '');
  return /sk-ant-/i.test(t) || new RegExp(`[A-Za-z0-9_\\-+/=]{${SECRET_RUN},}`).test(t);
}

/**
 * Tvrdnja da kanal nema video o temi (rules.md pravilo 12). Spisak epizoda to ne dokazuje, a c i d nemaju citat, pa
 * je kod jedina granica. Odbijanje znači tišinu, a propuštena tvrdnja je javna, pa:
 * - c i d (zahvalnica, predlog) nikad ne moraju da govore šta kanal ima: odbija se svaka rečenica u kojoj su i
 *   negacija i reč video/epizoda/Short/kanal ili glagol „obraditi/napraviti", i rečenica koja počinje golim „ne"
 *   („Not yet, but thanks!"), na en/es/pt/hi (fail-closed; vlasnikova provera 12. dec 2026:
 *   „There isn't a video about…", „no Hannibal episode", „Nothing about … on the channel", „El canal todavía no
 *   tiene un video" su prolazili prvi obrazac); isto važi za „još ne" bez tih reči (`isNotYet`);
 * - a i b nose citat, pa samo izričit oblik: „nema (ni jednog) videa o …" (sa n't, es i pt), „there is no … episode",
 *   „does not have his own episode", „the channel has not covered …" (engleski), da odgovor o priči
 *   („the episode does not show…") i FAQ („No, it's not made by a studio") ne padnu.
 */
const B = '(?<![\\p{L}\\p{N}\\p{M}])';
const E = '(?![\\p{L}\\p{N}\\p{M}])';
const NEGATION = new RegExp(`${B}(?:no|not|nothing|never|none|yet|cannot|nada|nunca|ningún|ninguna|ninguno|todavía|aún|aun|não|nao|nenhum|nenhuma|ainda|नहीं|न)${E}|n't${E}`, 'iu');
const VIDEO_WORD = new RegExp(`${B}(?:videos?|vídeos?|episodes?|episodios?|episódios?|shorts?|channels?|canal|canales|canais|वीडियो|एपिसोड|चैनल|शॉर्ट्स?)${E}`, 'iu');
/** „We haven't covered that", „Todavía no lo hemos hecho": tvrdnja bez reči video. */
const COVER_VERB = new RegExp(`${B}(?:cover|covers|covered|covering|made|make|making|done|planned|uploaded|hecho|hacer|cubierto|feito|fazer|coberto|बनाया|बनाई)${E}`, 'iu');
/** Rečenica koja počinje golim „ne" je odgovor na „imate li video o X?" („Not yet, but thanks!"). */
const BARE_NO = new RegExp(`^(?:no|nope|not\\s+yet|not\\s+so\\s+far|todavía\\s+no|aún\\s+no|ainda\\s+não|ainda\\s+nao|não|nao|नहीं)${E}`, 'iu');
/**
 * „Još ne": negacija + „yet", „so far", „todavía", „aún" ili „ainda" u istoj rečenici. „We haven't told that story yet"
 * kaže da videa nema i bez reči video; samo „yet" („Yet another great idea") nije tvrdnja, pa se traži i negacija.
 */
const NOT = new RegExp(`${B}(?:no|not|never|não|nao)${E}|n't${E}`, 'iu');
const SO_FAR = new RegExp(`${B}(?:yet|so\\s+far|todavía|aún|ainda)${E}`, 'iu');
const isNotYet = (x) => SO_FAR.test(x) && NOT.test(x);
/** Video kao imenica posle „a/no", do dve reči između („a Hannibal episode"); „short of" je pridev, ne Short. */
const A_VIDEO = `(?:[\\p{L}\\p{N}'-]+\\s+){0,2}?(?:videos?|episodes?|shorts?(?!\\s+of${E}))${E}`;
const NO_VIDEO_AB = [
  // „There is no Short about …", „There isn't an episode dedicated to …": „there is" ne traži „about" iza imenice.
  new RegExp(`${B}there(?:'s|\\s+is|\\s+are)(?:\\s+(?:currently|still))?\\s+(?:no|not\\s+(?:a|an|any))\\s+${A_VIDEO}`, 'iu'),
  new RegExp(`${B}there\\s+(?:isn't|aren't)\\s+(?:a|an|any)\\s+${A_VIDEO}`, 'iu'),
  // „does not have his own episode", „don't have one about …"; „doesn't have a fixed schedule" (FAQ) nema ni jedno.
  new RegExp(`(?:${B}(?:not|never)|n't)\\s+(?:yet\\s+)?(?:have|had|got|made|done)\\s+(?:one\\s+(?:about|on|yet)${E}|anything\\s+(?:about|on)${E}`
    + `|(?:a|an|any|his|her|its|their)\\s+${A_VIDEO})`, 'iu'),
  // Kanal kao subjekat: „The channel has not covered …". Bez njega bi pala priča („Pliny has not covered …").
  new RegExp(`${B}(?:channel|we|animated\\s+tales)\\s+(?:has|have)(?:n't|\\s+not|\\s+never)\\s+(?:yet\\s+)?(?:covered|featured|told)${E}`, 'iu'),
  new RegExp(`(?:${B}no|${B}not|n't|${B}never|${B}nothing)(?:\\s+(?:have|has|got|made|covered|done|had))?(?:\\s+(?:a|an|any|single))?`
    // Bez „short": „the army was not short of food" (heavenly-horses) je jedini lažni pogodak u 4.242 rečenice baza.
    + `(?:\\s+[\\p{L}\\p{N}'-]+){0,2}?\\s+(?:full\\s+)?(?:videos?|episodes?)\\s+`
    + `(?:about|on|of|covering|for|yet|at\\s+the\\s+moment|so\\s+far|right\\s+now)${E}`, 'iu'),
  new RegExp(`${B}(?:no|não|nao)\\s+(?:(?:tiene|tenemos|hay|existe|tem|temos|há|existe)\\s+)?(?:(?:un|una|um|uma|ningún|ninguna|nenhum|nenhuma)\\s+)?`
    + `(?:videos?|vídeos?|episodios?|episódios?)${E}`, 'iu'),
];
const sentences = (t) => t.split(/[.!?¡¿…;\n।]+/u).map((s) => s.trim()).filter(Boolean);
/** @param {string} s @param {'a'|'b'|'c'|'d'} category */
export const claimsNoVideo = (s, category) => {
  const t = String(s).normalize('NFKC').replace(/\p{Cf}/gu, '').replace(/[‘’]/g, "'");
  if (category === 'c' || category === 'd') {
    return sentences(t).some((x) => BARE_NO.test(x) || isNotYet(x)
      || (NEGATION.test(x) && (VIDEO_WORD.test(x) || COVER_VERB.test(x))));
  }
  return NO_VIDEO_AB.some((re) => re.test(t));
};

export function checkReply(entry, { inboxById, kbBySlug, faq }) {
  const item = inboxById.get(entry?.comment_id);
  if (!item) return no('nepoznat-id');
  if (entry.decision !== 'reply') return no('odluka');
  if (!Object.hasOwn(REPLY_MAX, entry.category)) return no('kategorija');
  const kb = item.slug ? kbBySlug.get(item.slug) : undefined;
  if (entry.category === 'a' && !kb) return no('bez-sluga');
  const reply = String(entry.reply ?? '').trim();
  const len = [...reply].length;
  if (len < 1 || len > REPLY_MAX[entry.category]) return no('duzina');
  if (looksLikeSecret(reply)) return no('tajna');
  if (hasLink(reply)) return no('link');
  if (reply.normalize('NFKC').includes('@')) return no('pominjanje');
  // Nijedna kategorija ne sme da tvrdi da video ne postoji; c i d strože od a i b (claimsNoVideo).
  if (claimsNoVideo(reply, entry.category)) return no('nema-videa');
  if (entry.category === 'a' || entry.category === 'b') {
    const source = normalizeForMatch(entry.category === 'a' ? kb : faq);
    const quotes = (Array.isArray(entry.evidence) ? entry.evidence : []).map((e) => normalizeForMatch(e?.quote ?? ''));
    if (!quotes.some((q) => [...q].length >= EVIDENCE_MIN)) return no('bez-citata');
    if (!quotes.every((q) => q && source.includes(q))) return no('citat-nije-u-bazi');
  }
  return { ok: true, text: `${reply}${SIGNATURE}` };
}

// ------------------------------------------------------------------ objava i stanje (spec 5.5, 5.6)

/** Odgovor u niti (comments.insert, 50 jedinica). Vraća ID novog komentara. */
export async function postReply({ parentId, text, token, fetch: f = fetch }) {
  const res = await ytRequest('POST', 'comments', { part: 'snippet' }, token,
    { fetch: f, body: { snippet: { parentId, textOriginal: text } } });
  return res.id;
}

/**
 * Novo stanje: `done` dopunjen i skraćen na DONE_CAP najnovijih; prozor (`last_ok_started_at`) se pomera
 * samo posle potpuno uspešnog prolaza, inače sledeći prolaz ponovo čita isti prozor, a `done` ga čuva od
 * duplih odgovora.
 */
export function nextState(state, { startedAt, ok, done }) {
  return {
    version: 1,
    last_ok_started_at: ok ? startedAt : (state.last_ok_started_at ?? null),
    done: [...(state.done ?? []), ...done].slice(-DONE_CAP),
  };
}

/**
 * Objava po outbox-u, redom. Komentar čiji je ID već u stanju se preskače bez poziva (ponovljen `--post`,
 * ručni prolaz posle crona). Svaki obrađen komentar iz inbox-a ide u `done`: objavljen sa `posted: true`,
 * preskočen, odbijen i neuspeo sa `false`, pa se isti komentar ne procenjuje ponovo; neuspela objava se ne
 * ponavlja, jer je odgovor možda ipak stigao (timeout) i ponovljen bi bio dupli. Posle MAX_REPLIES objava
 * ostatak ostaje neobrađen, a prozor se ne pomera. Log dobija samo zbirne brojeve; u `--dry-run` i
 * predložene odgovore (tekst bota, bez autora i ID-ja), a stanje se ne menja. `decisions` broji šta je Claude
 * odlučio po kategoriji, da se iz loga vidi zašto je ćutao (12. dec 2026); kategorija van ugovora je „?".
 * @returns {Promise<{state: object, posted: number, rejected: number, skipped: number, failed: number,
 *   reasons: Record<string, number>, decisions: Record<string, number>}>}
 */
export async function runPost({ inbox, outbox, kbBySlug, faq, state, token, fetch: f = fetch, dryRun = false,
  startedAt, log = console.log, now = () => new Date() }) {
  const inboxById = new Map(inbox.map((i) => [i.comment_id, i]));
  const seen = new Set((state.done ?? []).map((d) => d.id));
  const done = [];
  const reasons = {};
  const decisions = {};
  let posted = 0; let rejected = 0; let skipped = 0; let failed = 0; let capped = false;
  const mark = (id, ok) => {
    if (!inboxById.has(id) || seen.has(id)) return;
    seen.add(id);
    done.push({ id, at: now().toISOString(), posted: ok });
  };
  for (const e of outbox) {
    if (seen.has(e?.comment_id)) { skipped++; continue; }
    const category = BOT_CATEGORIES.includes(e?.category) ? e.category : '?';
    const decision = e?.decision === 'reply' ? category : `ćutanje ${category}`;
    decisions[decision] = (decisions[decision] ?? 0) + 1;
    if (e?.decision !== 'reply') { skipped++; mark(e?.comment_id, false); continue; }
    const r = checkReply(e, { inboxById, kbBySlug, faq });
    if (!r.ok) {
      rejected++;
      reasons[r.why] = (reasons[r.why] ?? 0) + 1;
      mark(e.comment_id, false);
      continue;
    }
    if (posted >= MAX_REPLIES) { capped = true; skipped++; continue; }
    if (dryRun) {
      posted++;
      log(`--- predlog ${posted} (${e.category}) ---\n${r.text}`);
      continue;
    }
    try {
      await postReply({ parentId: e.comment_id, text: r.text, token, fetch: f });
      posted++;
      mark(e.comment_id, true);
    } catch {
      // Ni razlog ni ID ne idu u javni log; zbirni broj `failed` kaže da treba pogledati ručno.
      failed++;
      mark(e.comment_id, false);
    }
  }
  if (dryRun) return { state, posted, rejected, skipped, failed, reasons, decisions };
  const ok = failed === 0 && !capped;
  return { state: nextState(state, { startedAt, ok, done }), posted, rejected, skipped, failed, reasons, decisions };
}

// ------------------------------------------------------------------ komande (--fetch, --post) i zbirni log

/** Refresh token bot naloga, pored tokena za statistiku i upload; agent ga ne otvara i ne ispisuje. */
export const BOT_TOKEN_FILE = path.join(APP_DIR, 'yt-bot-token.json');

const EMPTY_STATE = Object.freeze({ version: 1, last_ok_started_at: null, done: [] });
const readJsonIf = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')) : null);
const writeJson = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
};

/** Stanje sa grane `bot-state` (u CI-ju) ili lokalno; bez fajla je prazno, a neispravno zaustavlja prolaz. */
function readState(file) {
  const state = readJsonIf(file) ?? EMPTY_STATE;
  const errs = botStateErrors(state);
  if (errs.length) throw new Error(`state.json ne prolazi ugovor (schemas.md §8.4): ${errs.length} grešaka, prva: ${errs[0]}`);
  return state;
}

/** `bot/videos.json`, proveren prema slugovima iz `episodes/`. */
function readVideos(root) {
  const videos = readJsonIf(path.join(root, 'bot', 'videos.json')) ?? {};
  const slugs = new Set(fs.readdirSync(path.join(root, 'episodes'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name));
  const errs = botVideosErrors(videos, slugs);
  if (errs.length) throw new Error(`bot/videos.json ne prolazi ugovor (schemas.md §8.1): ${errs.join('; ')}`);
  return videos;
}

// Pečat radnog foldera (bezbednosna provera, 10. dec): Claude čita bot/run/ i sme da piše samo outbox.json,
// ali ubačeno uputstvo bi moglo da ga navede da izmeni inbox (lažan ID komentara, pa odgovor u tuđoj niti),
// meta (početak prolaza) ili bazu (lažan citat). --fetch zato potpisuje sve što je napisao HMAC-om sa ključem
// koji Claude korak nema (refresh token bota), a --post ne objavljuje ništa kad potpis ne odgovara.

const SEAL_FILE = 'seal.json';

/**
 * HMAC nad inbox.json, meta.json, episodes.md i svim fajlovima u kb/ (po imenu); nov ili nestao fajl menja potpis. Svako
 * ime i svaki sadržaj nosi prefiks dužine (8 bajtova), pa spajanje dva fajla ne može da da isti niz bajtova
 * kao pre (okvir samo od \0 je to dozvoljavao; bezbednosna provera, 10. dec). Nepostojeći fajl ima dužinu -1.
 */
function runDigest(runDir, key) {
  const h = crypto.createHmac('sha256', key);
  const frame = (buf) => {
    const len = Buffer.alloc(8);
    len.writeBigInt64BE(BigInt(buf === null ? -1 : buf.length));
    h.update(len);
    if (buf !== null) h.update(buf);
  };
  const kbDir = path.join(runDir, 'kb');
  const kb = fs.existsSync(kbDir) ? fs.readdirSync(kbDir).sort().map((n) => `kb/${n}`) : [];
  for (const rel of ['inbox.json', 'meta.json', 'episodes.md', ...kb]) {
    const file = path.join(runDir, rel);
    frame(Buffer.from(rel, 'utf8'));
    frame(fs.existsSync(file) ? fs.readFileSync(file) : null);
  }
  return h.digest('hex');
}

/** Potpis radnog foldera na kraju --fetch. */
export function sealRun(runDir, key) {
  if (!key) throw new Error('nema ključa pečata (refresh token bota)');
  writeJson(path.join(runDir, SEAL_FILE), { hmac: runDigest(runDir, key) });
}

/** Da li je radni folder isti kakav ga je --fetch ostavio. */
export function checkSeal(runDir, key) {
  const seal = readJsonIf(path.join(runDir, SEAL_FILE));
  if (!key || typeof seal?.hmac !== 'string') return false;
  const want = Buffer.from(runDigest(runDir, key), 'hex');
  const got = Buffer.from(seal.hmac, 'hex');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

/**
 * Zbirni red za javni log: samo brojevi i šifre razloga, nikad autor, ID ni tekst komentara (spec 5.7).
 * Prepoznaje oblik po polju: `counts` je rezultat `--fetch`, ostalo je rezultat `--post`.
 */
export function summaryLine(o) {
  if (o.counts) {
    const c = o.counts;
    return `fetch: niti ${o.threads ?? 0} · inbox ${o.inbox.length} · preskočeno: vreme ${c.vreme}, autor ${c.autor}, `
      + `odgovoreno ${c.odgovoreno}, obrađen ${c['obrađen']}, zatvoreno ${c.zatvoreno}`
      + (o.unmatched?.length ? ` · neprepoznato ${o.unmatched.length}` : '');
  }
  const list = (x) => Object.entries(x ?? {}).map(([k, v]) => `${k} ${v}`).join(', ');
  const reasons = list(o.reasons);
  const decisions = list(o.decisions);
  const head = o.dryRun ? `post (suvi hod, ništa nije objavljeno): prošlo proveru ${o.posted}` : `post: objavljeno ${o.posted}`;
  return `${head} · odbijeno ${o.rejected}${reasons ? ` (${reasons})` : ''} · preskočeno ${o.skipped} · neuspelo ${o.failed ?? 0}`
    + (decisions ? ` · odluke: ${decisions}` : '');
}

/**
 * `--fetch`: YouTube → filteri → `bot/run/` (inbox, baza znanja za videe iz inbox-a, meta sa početkom
 * prolaza). Radni folder se prvo briše: stari outbox ne sme da se objavi uz nov inbox. Nit kojoj treba
 * dopuna dobija comments.list pre konačnog izbora (fail-closed u selectInbox). Broj stavki ide i u
 * GITHUB_OUTPUT (`inbox=N`), da posao preskoči Claude-a kad nema šta da se odgovori.
 *
 * Epizodu videa bot prepoznaje sam (`matchVideo`, 11. dec 2026), da nov video i Short ne čekaju ručni upis.
 * Log imenuje samo neprepoznate videe: ID i naslov su javni, a bez njih se ne zna koji izuzetak fali.
 */
export async function fetchCommand({ token, sealKey, fetch: f = fetch, root = ROOT, runDir = path.join(root, 'bot', 'run'), statePath,
  windowHours = null, now = new Date(), log = console.log, env = process.env }) {
  if (!sealKey) throw new Error('nema ključa pečata (refresh token bota)');
  const state = readState(statePath);
  const overrides = readVideos(root);
  const botId = await botChannelId(token, { fetch: f });
  const since = windowStart({ lastOk: state.last_ok_started_at, now, windowHours });
  const threads = await fetchThreads({ channelId: MAIN_CHANNEL, since, token, fetch: f });
  const ctx = { since, now, botId, done: new Set(state.done.map((d) => d.id)), videos: {} };

  const repliesById = new Map();
  for (const id of selectInbox(threads, ctx).needReplies) repliesById.set(id, await fetchReplies(id, token, { fetch: f }));
  const ids = [...new Set(selectInbox(threads, ctx, repliesById).inbox.map((i) => i.video_id))];
  const info = await fetchVideoInfo(ids, token, { fetch: f });
  // Samo slug i vrsta greške: poruka JSON.parse nosi isečak fajla, a log je javan.
  const index = episodeIndex(root, { onSkip: (slug, err) => log(`epizoda ${slug} preskočena: fajl se ne čita (${err.name})`) });
  const videos = {};
  const titles = {};
  const unmatched = [];
  for (const id of ids) {
    const { title, description } = info[id] ?? { title: '', description: '' };
    const { slug, how } = matchVideo({ id, title, description }, index, overrides);
    videos[id] = slug;
    titles[id] = title;
    if (how === null) unmatched.push({ id, title });
  }
  // Baza se gradi pre inbox-a: epizoda čiji se fajl ne čita (i iz ručne mape) ostaje bez sluga, pa njeni komentari
  // dobijaju samo b, c ili d, umesto da jedan fajl obori ceo prolaz (pregled grane, 11. dec 2026).
  const kbText = new Map();
  for (const slug of new Set(Object.values(videos).filter(Boolean))) {
    try {
      kbText.set(slug, buildKb(slug, { root }).text);
    } catch (err) {
      log(`epizoda ${slug} bez baze znanja: fajl se ne čita (${err.name})`);
      for (const id of ids) if (videos[id] === slug) videos[id] = null;
    }
  }
  const { inbox, counts } = selectInbox(threads, { ...ctx, videos, titles }, repliesById);
  const errs = botInboxErrors(inbox);
  if (errs.length) throw new Error(`inbox ne prolazi ugovor (schemas.md §8.2): ${errs.length} grešaka`);
  // Pre brisanja bot/run/: greška ovde ostavlja prethodni prolaz netaknut. Prazan spisak je greška, a ne
  // prazan kanal: po njemu bi bot svakome rekao da kanal nema epizodu o temi.
  // Glavni likovi prepoznate epizode idu u red spiska: prva rečenica opisa je udica i često ne imenuje nikoga.
  const uploads = (await fetchUploads(token, { fetch: f })).map((u) => {
    const { slug } = matchVideo(u, index, overrides);
    return { ...u, names: index.find((e) => e.slug === slug)?.names ?? [] };
  });
  const episodes = episodesList(uploads);
  if (episodes.trimEnd() === EPISODES_HEADER) throw new Error('lista otpremanja kanala nema nijedan javan dug video — spisak epizoda se ne piše');

  fs.rmSync(runDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(runDir, 'kb'), { recursive: true });
  writeJson(path.join(runDir, 'inbox.json'), inbox);
  fs.writeFileSync(path.join(runDir, 'episodes.md'), episodes);
  for (const slug of new Set(inbox.map((i) => i.slug).filter(Boolean))) {
    fs.writeFileSync(path.join(runDir, 'kb', `${slug}.md`), kbText.get(slug));
  }
  writeJson(path.join(runDir, 'meta.json'), { started_at: now.toISOString(), window_start: since.toISOString(), inbox: inbox.length });
  sealRun(runDir, sealKey);
  if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, `inbox=${inbox.length}\n`);

  log(summaryLine({ counts, inbox, threads: threads.length, unmatched }));
  for (const v of unmatched) log(`neprepoznat video ${v.id} „${safeLine(v.title)}" — izuzetak u bot/videos.json`);
  return { inbox, counts, unmatched };
}

/**
 * `--post`: `bot/run/` → provera → objava → stanje. Bez outbox-a uz pun inbox nema objave (Claude nije
 * završio); prazan inbox bez outbox-a je uspešan prolaz, pa se prozor pomera i u noći bez komentara.
 * Outbox van ugovora zaustavlja ceo prolaz: delimično pokvaren izlaz je znak da Claude nije pratio uputstvo.
 * Izlaz 1 kad je ijedna objava pala, da se prolaz u Actions vidi kao crven; stanje se tada ipak upiše.
 * @returns {Promise<{code: number, result?: object}>}
 */
export async function postCommand({ token, sealKey = null, fetch: f = fetch, root = ROOT, runDir = path.join(root, 'bot', 'run'),
  statePath, dryRun = false, log = console.log, faqPath = path.join(root, 'bot', 'faq.md') }) {
  const inbox = readJsonIf(path.join(runDir, 'inbox.json'));
  const meta = readJsonIf(path.join(runDir, 'meta.json'));
  if (!inbox || !meta) { log('nema bot/run/inbox.json ili meta.json — prvo --fetch'); return { code: 1 }; }
  // Objava bez pečata nikad; suvi hod bez ključa sme (lokalni pregled), a sa ključem se proverava isto.
  if (!dryRun && !sealKey) { log('nema ključa pečata (refresh token bota) — ništa nije objavljeno'); return { code: 1 }; }
  if (sealKey && !checkSeal(runDir, sealKey)) {
    log('pečat bot/run/ ne odgovara: inbox, meta ili baza su menjani posle --fetch — ništa nije objavljeno');
    return { code: 1 };
  }
  const inboxErrs = botInboxErrors(inbox);
  if (inboxErrs.length) { log(`inbox.json ne prolazi ugovor: ${inboxErrs.length} grešaka — ponovi --fetch`); return { code: 1 }; }
  let outbox = readJsonIf(path.join(runDir, 'outbox.json'));
  if (outbox === null) {
    if (inbox.length) { log('nema bot/run/outbox.json, a inbox nije prazan — Claude korak nije završio; ništa nije objavljeno'); return { code: 1 }; }
    outbox = [];
  }
  const outErrs = botOutboxErrors(outbox);
  if (outErrs.length) {
    // ID komentara se ne ispisuje ni u grešci (javni log); polje i indeks su dovoljni za popravku uputstva.
    const shown = outErrs.slice(0, 5).map((e) => e.replace(/comment_id "[^"]*"/g, 'comment_id "…"'));
    log(`outbox.json ne prolazi ugovor (schemas.md §8.3), ${outErrs.length} grešaka; ništa nije objavljeno:\n  ${shown.join('\n  ')}`);
    return { code: 1 };
  }
  const state = readState(statePath);
  const kbBySlug = new Map();
  for (const slug of new Set(inbox.map((i) => i.slug).filter(Boolean))) {
    const kb = path.join(runDir, 'kb', `${slug}.md`);
    if (fs.existsSync(kb)) kbBySlug.set(slug, fs.readFileSync(kb, 'utf8'));
  }
  // Odgovor b se dokazuje iz FAQ-a ili iz spiska epizoda koji je --fetch napravio iz kanala (i zapečatio).
  const episodesPath = path.join(runDir, 'episodes.md');
  const faq = [faqPath, episodesPath].filter((p) => fs.existsSync(p)).map((p) => fs.readFileSync(p, 'utf8')).join('\n\n');
  const r = await runPost({ inbox, outbox, kbBySlug, faq, state, token, fetch: f, dryRun, startedAt: meta.started_at, log });
  if (!dryRun) {
    const errs = botStateErrors(r.state);
    if (errs.length) throw new Error(`novo stanje ne prolazi ugovor: ${errs[0]}`);
    writeJson(statePath, r.state);
  }
  log(summaryLine({ ...r, dryRun }));
  return { code: r.failed ? 1 : 0, result: r };
}

// ------------------------------------------------------------------ --check na kraju publisha (dizajn 11. dec 2026, 5.3)

/** Fajlovi epizode koje bot čita: indeks prepoznavanja (`episodeEntry`) i baza znanja (`buildKb`). */
const BOT_FILES = ['claims.json', 'episode.json', 'publish.md', 'research.md', 'script.md', 'short/shorts.md', 'timing.json', 'viewer-notes.md',
  'youtube.json'];

/**
 * Šta će bot znati o epizodi, lokalno i bez mreže: naslovi po kojima prepoznaje video i svaki Short, šta fali u
 * bazi znanja i da li su fajlovi koje bot čita komitovani i isti kao na `origin/main` (noćni posao čita samo
 * main). Proverava se samo ono što bot čita, pa nekomitovan fajl koji mu ne treba ne zaustavlja publish.
 * `origin/main` je lokalni ref; osvežava ga push.
 * @param {(args: string[]) => {code: number, stdout: string}} o.git git u korenu repoa
 */
export function checkEpisode(dir, { root = ROOT, git }) {
  const slug = path.basename(path.resolve(dir));
  const publish = readIf(path.join(dir, 'publish.md')) ?? '';
  const shorts = shortSections(readIf(path.join(dir, 'short', 'shorts.md')) ?? '');
  const titles = [...new Set([readJsonIf(path.join(dir, 'episode.json'))?.title, ...parseTitles(publish).map((t) => t.title)])]
    .filter((t) => titleKey(t));
  const { missing } = buildKb(slug, { root, dir });
  const blocking = [];
  const advisory = [];
  if (!episodeEntry(dir, slug).titles.length) {
    blocking.push('nijedan naslov za prepoznavanje (episode.json, publish.md, short/shorts.md): bot ne bi prepoznao ni video ni Short');
  }
  const files = BOT_FILES.filter((f) => fs.existsSync(path.join(dir, f)))
    .map((f) => path.relative(root, path.join(dir, f)).split(path.sep).join('/'));
  if (git(['ls-files', '--error-unmatch', '--', ...files]).code !== 0) {
    blocking.push('fajlovi koje bot čita nisu svi komitovani: commit, pa push na main');
  } else if (git(['diff', '--quiet', 'origin/main', '--', ...files]).code !== 0) {
    blocking.push('fajlovi koje bot čita nisu isti kao na origin/main: push na main (noćni posao čita samo main)');
  }
  if (missing.includes('research.md')) advisory.push('nema research.md: bot odgovara o priči samo iz opisa i narracije');
  if (missing.includes('viewer-notes.md')) advisory.push('nema viewer-notes.md: na „ko nedostaje" i „pogrešno je" bot uglavnom ćuti (docs/publish.md, VIEWER NOTES)');
  if (!shorts.length) advisory.push('nema short/shorts.md: Short se prepoznaje samo po opisu ili kao izuzetak u bot/videos.json');
  return { titles, shorts: shorts.map(({ name, titles: t }) => ({ name, titles: t })), missing, blocking, advisory };
}

/** Ispis --check za vlasnika i agenta. */
export function formatCheck(r, rel) {
  const out = [`--check ${rel}: šta će bot znati`, '', 'Video, naslovi po kojima ga prepoznaje:'];
  out.push(...(r.titles.length ? r.titles.map((t) => `  - ${t}`) : ['  (nijedan)']));
  out.push('', 'Shortovi:');
  if (!r.shorts.length) out.push('  (nema short/shorts.md)');
  for (const s of r.shorts) out.push(`  ${s.name}`, ...s.titles.map((t) => `    - ${t}`));
  out.push('', `Baza znanja: ${r.missing.length ? `nedostaje ${r.missing.join(', ')}` : 'svi izvori'}`);
  out.push('', `BLOCKING ${r.blocking.length}`, ...r.blocking.map((b) => `  - ${b}`));
  out.push(`ADVISORY ${r.advisory.length}`, ...r.advisory.map((a) => `  - ${a}`));
  return out.join('\n');
}

// ------------------------------------------------------------------ CLI

export const USAGE = `node tools/yt-reply.mjs --login [--client <client_secret_….json>]   prijava BOT naloga (jednom)
node tools/yt-reply.mjs --fetch [--window-hours N] [--state bot/state.json]
node tools/yt-reply.mjs --post [--dry-run] [--state bot/state.json]
node tools/yt-reply.mjs --export-token | gh secret set YT_BOT_REFRESH_TOKEN
node tools/yt-reply.mjs --check episodes/<slug>                  kraj publisha: šta će bot znati o epizodi
Između --fetch i --post Claude prati bot/rules.md i piše bot/run/outbox.json. Spec: docs/superpowers/specs/2026-12-09-yt-comment-bot.md`;

const COMMANDS = { '--login': 'login', '--fetch': 'fetch', '--post': 'post', '--export-token': 'export-token', '--help': 'help', '-h': 'help' };

/** @returns {{cmd: string|null, dir?: string, dryRun: boolean, windowHours: number|null, state: string, client: string|null, error: string|null}} */
export function parseArgs(argv) {
  const a = { cmd: null, dryRun: false, windowHours: null, state: 'bot/state.json', client: null, error: null };
  let stateGiven = false;
  for (let i = 0; i < argv.length && !a.error; i++) {
    const x = argv[i];
    const val = () => { const v = argv[++i]; if (v === undefined || v.startsWith('--')) { a.error = `${x} traži vrednost`; return null; } return v; };
    if (x === '--check') {
      if (a.cmd) { a.error = a.cmd === 'check' ? '--check samo jednom (jedna epizoda po pozivu)' : 'samo jedna komanda po pozivu'; break; }
      a.cmd = 'check';
      const v = argv[++i];
      if (v === undefined || v.startsWith('--')) a.error = '--check traži putanju epizode (episodes/<slug>)';
      else a.dir = v;
    } else if (Object.hasOwn(COMMANDS, x)) {
      if (a.cmd && a.cmd !== COMMANDS[x]) a.error = 'samo jedna komanda po pozivu';
      else a.cmd = COMMANDS[x];
    } else if (x === '--dry-run') a.dryRun = true;
    else if (x === '--window-hours') {
      const v = argv[++i];
      const n = Number(v);
      if (v === undefined || !Number.isFinite(n) || n <= 0) a.error = '--window-hours traži broj sati veći od 0';
      else a.windowHours = n;
    } else if (x === '--state') { a.state = val() ?? a.state; stateGiven = true; }
    else if (x === '--client') a.client = val();
    else a.error = `nepoznat argument: ${x}`;
  }
  if (a.error || a.cmd === 'help') return a;
  if (!a.cmd) a.error = 'zadaj komandu: --fetch, --post, --check, --login ili --export-token';
  else if (a.dryRun && a.cmd !== 'post') a.error = '--dry-run ide samo uz --post';
  else if (a.windowHours !== null && a.cmd !== 'fetch') a.error = '--window-hours ide samo uz --fetch';
  // --check ne čita stanje ni prijavu; tiho prihvaćen argument bi sugerisao da nešto menja.
  else if (a.cmd === 'check' && (stateGiven || a.client !== null)) a.error = '--state i --client ne idu uz --check';
  return a;
}

/**
 * Prijava bota: prvo okruženje (GitHub Secrets, sva tri), pa lokalni OAuth klijent i BOT_TOKEN_FILE. Klijent
 * se čita direktno, bez traženja po Downloads (to radi samo --login), da noćni prolaz ne dira ništa van svog.
 */
export function loadBotAuth({ env = process.env, file = BOT_TOKEN_FILE, clientFile = CLIENT_FILE } = {}) {
  if (env.YT_BOT_CLIENT_ID && env.YT_BOT_CLIENT_SECRET && env.YT_BOT_REFRESH_TOKEN) {
    return { client: { client_id: env.YT_BOT_CLIENT_ID, client_secret: env.YT_BOT_CLIENT_SECRET },
      token: { refresh_token: env.YT_BOT_REFRESH_TOKEN }, source: 'env' };
  }
  if (!fs.existsSync(clientFile)) return { error: `nema OAuth klijenta (${clientFile}) — vidi docs/TECH.md §5.9` };
  const client = parseClient(readJsonIf(clientFile));
  if (client.error) return { error: client.error };
  const saved = readJsonIf(file);
  if (!saved?.refresh_token) return { error: 'bot nije prijavljen — node tools/yt-reply.mjs --login (nalogom „Animated Tales Bot")' };
  return { client: { client_id: client.client_id, client_secret: client.client_secret }, token: { refresh_token: saved.refresh_token }, source: 'file' };
}

/** Refresh token sme samo u pipe (`| gh secret set`), nikad na ekran ni u istoriju terminala. */
export const canExport = (isTTY) => !isTTY;

const LOGIN_STEPS = `Otvori link ispod u pregledaču (Ctrl+klik) i prijavi se nalogom BOTA, ne glavnim nalogom kanala:
  • izaberi nalog „Animated Tales Bot" (ako pita za kanal → Animated Tales Bot)
  • „Google hasn't verified this app" → Advanced → Go to … (unsafe): to je tvoja aplikacija iz tvog projekta
  • čekiraj dozvolu za YouTube → Continue (bot samo čita komentare i piše odgovore; nema putanju za brisanje)
Alat čeka 5 minuta.`;

async function main(argv) {
  const args = parseArgs(argv);
  if (args.cmd === 'help') { console.log(USAGE); return 0; }
  if (args.error) { console.error(`${args.error}\n\n${USAGE}`); return 2; }

  if (args.cmd === 'login') {
    const c = loadClient({ explicit: args.client });
    if (c.error) { console.error(c.source ? c.error : OAUTH_HELP); return 1; }
    const tok = await login({ client: c.client, scopes: PUBLISH_SCOPES, title: 'yt-reply (Animated Tales Bot)',
      onUrl: (url) => console.log(`\n${LOGIN_STEPS}\n\n${url}\n`) });
    const id = await botChannelId(await accessToken({ client: c.client, token: tok }));
    // Prijava glavnim nalogom bi pustila bota da piše kao kanal; takav token se ne čuva.
    if (id === MAIN_CHANNEL) {
      console.error('prijavljen je glavni kanal Animated Tales, ne bot — token NIJE sačuvan; pokreni --login ponovo i izaberi „Animated Tales Bot"');
      return 1;
    }
    writeSecret(BOT_TOKEN_FILE, `${JSON.stringify(tok, null, 2)}\n`);
    console.log(`prijava bota sačuvana: ${BOT_TOKEN_FILE}\nbot kanal: ${id}`);
    return 0;
  }
  if (args.cmd === 'check') {
    const dir = path.resolve(args.dir);
    if (!fs.existsSync(path.join(dir, 'episode.json'))) { console.error(`${args.dir}: nije folder epizode (nema episode.json)`); return 2; }
    const git = (a) => {
      const r = spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' });
      return { code: r.status ?? 1, stdout: r.stdout ?? '' };
    };
    const r = checkEpisode(dir, { root: ROOT, git });
    console.log(formatCheck(r, path.relative(ROOT, dir).split(path.sep).join('/')));
    return r.blocking.length ? 1 : 0;
  }
  if (args.cmd === 'export-token') {
    if (!canExport(process.stdout.isTTY)) {
      console.error('--export-token piše token samo u pipe: node tools/yt-reply.mjs --export-token | gh secret set YT_BOT_REFRESH_TOKEN');
      return 1;
    }
    const saved = readJsonIf(BOT_TOKEN_FILE);
    if (!saved?.refresh_token) { console.error('bot nije prijavljen — node tools/yt-reply.mjs --login'); return 1; }
    process.stdout.write(saved.refresh_token);
    return 0;
  }

  const statePath = path.resolve(ROOT, args.state);
  const auth = loadBotAuth();
  // Suvi hod ne zove YouTube, pa radi i bez prijave (lokalni pregled predloga); sa prijavom proverava i pečat.
  if (args.cmd === 'post' && args.dryRun) {
    return (await postCommand({ token: null, sealKey: auth.token?.refresh_token ?? null, statePath, dryRun: true })).code;
  }
  if (auth.error) { console.error(auth.error); return 1; }
  const sealKey = auth.token.refresh_token;
  const token = await accessToken(auth);
  if (args.cmd === 'fetch') { await fetchCommand({ token, sealKey, statePath, windowHours: args.windowHours }); return 0; }
  return (await postCommand({ token, sealKey, statePath, dryRun: false })).code;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (err) => {
    console.error(err.message ?? String(err));
    process.exitCode = 1;
  });
}
