// tools/yt-stats.mjs
//
// Statistika YouTube kanala: snimak stanja svih javnih videa (pregledi, lajkovi, komentari, naslov, opis,
// tagovi, thumbnail, trajanje) i izveštaj koji ih spaja sa epizodama iz repoa i ocenama iz docs/ideas.md.
// Napravljeno 28. nov 2026 na zahtev vlasnika: „šta publika voli" da se čita iz brojeva, ne iz osećaja.
//
//   node tools/yt-stats.mjs                 snimak -> analytics/snapshots/<datum>.json + analytics/report.md
//   node tools/yt-stats.mjs --comments      isto + komentari -> analytics/comments/<video>.json (samo izmenjeni)
//   node tools/yt-stats.mjs --report        samo report.md iz postojećih snimaka (bez mreže, bez ključa)
//   node tools/yt-stats.mjs --check-key     proba ključa (1 jedinica kvote) i prijave za Analytics, ako postoji
//   node tools/yt-stats.mjs --login [--client <json>]   jednokratna OAuth prijava vlasnika za YouTube Analytics API
//   node tools/yt-stats.mjs --no-analytics  snimak bez YouTube Analytics dela
//
// Zašto YouTube Data API v3 sa API ključem: javni brojevi su besplatni (kvota 10.000 jedinica dnevno, ceo
// snimak kanala košta ~3), a ključ ne traži Cloud billing ni pregledač.
//
// YouTube Analytics API (dodat isti dan, na zahtev vlasnika): privatni brojevi kanala — pregledi po danu
// (d1/d7/d28 tačno, i za stare videe), minuti gledanja, zadržavanje (koliko gledalaca je još tu u 30. sekundi),
// izvori saobraćaja, reči iz pretrage, uzrast/pol i zemlje. Traži OAuth prijavu vlasnika (API ključ tu ne
// važi). CTR i impresije thumbnaila API NE daje (proveren spisak metrika, 28. nov 2026) — za njih je izvoz
// iz YouTube Studija. Analytics podaci se mogu uvek ponovo pročitati za bilo koji period, pa se ne snimaju
// po danu: analytics/yt-analytics.json je poslednje čitanje, privatno i van gita.
//
// Zašto snimci po danu: Data API daje samo današnji zbir. Pregledi u istoj starosti (d7, d28) i rast između
// dva pokretanja postoje samo ako je ranije stanje sačuvano — zato se snimci komituju (ne mogu se ponovo
// napraviti), a report.md je izveden i van gita. Komentari su tuđ tekst i mogu se ponovo skinuti: van gita.
//
// Ključ: promenljiva okruženja YT_API_KEY ili fajl %LOCALAPPDATA%\AnimatedTales\yt-api-key.txt (van repoa,
// pored Chrome profila alata). Šalje se u zaglavlju X-Goog-Api-Key, nikad u URL-u, da ne završi u porukama
// o grešci. Kako se pravi: docs/TECH.md §5.8. OAuth klijent i refresh token stoje u istom folderu
// (yt-oauth-client.json, yt-oauth-token.json); kako se prave: docs/TECH.md §5.9.

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { normalize, plural } from './contract.mjs';
import { parseTitles } from './publish.mjs';
import { CHANNEL, descriptionOf, videoIdFrom } from './medium.mjs';

// ------------------------------------------------------------------ konstante

export const API = 'https://www.googleapis.com/youtube/v3/';

/**
 * Short je video do 180 s. YouTube od 15. okt 2024 prima Shortove do 3 minuta, a Data API nema polje
 * „ovo je Short". Dugi videi ovog kanala traju 5–16 minuta, pa je granica po trajanju ovde nedvosmislena;
 * ako kanal ikad objavi dugi video kraći od 3 minuta, ovo pravilo se menja.
 */
export const SHORT_MAX_S = 180;

/** Starosti (dani od objave) u kojima se videi porede: zbir pregleda raste sa starošću, pa poređenje ide u istoj starosti. */
export const AGES = [7, 28];

/**
 * Najveći razmak između dva snimka preko kog se sme interpolisati d7/d28. Linija između (0, 0) i snimka
 * starog 60 dana bi tvrdila ravnomeran rast, a pregledi su skoro uvek nagomilani na početku — zato se
 * tačka objave ne koristi kao oslonac, a razmak je ograničen na nedelju (snimak jednom nedeljno je dovoljan).
 */
export const MAX_GAP_DAYS = 7;

/** Ispod ovog broja dugih videa Spearmanov ρ je pretežno šum: čita se kao smer, ne kao dokaz. */
export const MIN_SIGNAL_N = 15;

/** Gornja granica komentara po videu (1 jedinica kvote na 100) — zaštita od beskonačnog listanja. */
export const MAX_COMMENTS = 2000;

const DAY = 86_400_000;

/** Kratki nazivi metrika iz docs/reference/scoring-rubric.md (samo za prikaz; težine žive u rubrici). */
export const METRICS = ['M1 hook', 'M2 naslov+thumb', 'M3 luk', 'M4 iznenađenje', 'M5 emocija', 'M6 vizuelni uređaji',
  'M7 originalnost', 'M8 jasnoća', 'M9 istorijska čvrstina', 'M10 cena (obrnuto)'];

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.join(HERE, '..');
export const OUT_DIR = 'analytics';
export const KEY_ENV = 'YT_API_KEY';
export const APP_DIR = path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'AnimatedTales');
export const KEY_FILE = path.join(APP_DIR, 'yt-api-key.txt');
export const CLIENT_FILE = path.join(APP_DIR, 'yt-oauth-client.json');
export const TOKEN_FILE = path.join(APP_DIR, 'yt-oauth-token.json');
export const ANALYTICS_FILE = 'yt-analytics.json';

export const DATA_API = 'YouTube Data API v3';
export const ANALYTICS_NAME = 'YouTube Analytics API';
export const ANALYTICS_API = 'https://youtubeanalytics.googleapis.com/v2/reports';
export const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const TOKEN_URL = 'https://oauth2.googleapis.com/token';

/** Samo čitanje analitike: najuža dozvola koja pokriva sve izveštaje ispod. Kanal se zadaje ID-jem, ne `MINE`. */
export const SCOPES = ['https://www.googleapis.com/auth/yt-analytics.readonly'];

/**
 * Analytics broji dane po pacifičkom vremenu, a poslednja 2–3 dana se još dopunjuju. dN se zato računa tek
 * kad je od objave prošlo N + 3 dana; ranije bi d7 nedeljnog videa bio „manji" samo zato što podaci kasne.
 */
export const ANALYTICS_LAG_DAYS = 3;

/** Istovremenih upita: ~4 po videu × 60 videa; četiri u paraleli je minut posla, a daleko od ograničenja po minutu. */
export const CONCURRENCY = 4;

/** Metrike po danu; zbir daje ukupno po videu (prosek gledanja = minuti / pregledi, kao u Studiju). */
export const DAILY_METRICS = ['views', 'estimatedMinutesWatched', 'likes', 'comments', 'shares', 'subscribersGained', 'subscribersLost'];

/**
 * Izvori saobraćaja u izveštaju. SUBSCRIBER je u API-ju „browse features" (početna, feed pretplata), ne samo
 * pretplatnici — zato se zove „Početna/feed". Sve što nije ovde ide u „Ostalo" (plejliste, kanal, end screen…).
 */
export const TRAFFIC_GROUPS = [
  ['search', 'Pretraga', ['YT_SEARCH']],
  ['suggested', 'Predlozi', ['RELATED_VIDEO']],
  ['browse', 'Početna/feed', ['SUBSCRIBER']],
  ['shorts', 'Shorts', ['SHORTS']],
  ['external', 'Spolja', ['EXT_URL', 'NO_LINK_EMBEDDED', 'NO_LINK_OTHER']],
];

// ------------------------------------------------------------------ YouTube odgovori -> snimak

const num = (s) => (s === undefined || s === null || s === '' ? null : Number(s));

/** ISO 8601 trajanje (`PT7M12S`, `PT1H2M`, `P0D`) -> sekunde; neprepoznato -> null. */
export function parseDuration(iso) {
  const m = String(iso ?? '').match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/);
  if (!m) return null;
  const [, d = 0, h = 0, mi = 0, s = 0] = m;
  return Number(d) * 86400 + Number(h) * 3600 + Number(mi) * 60 + Number(s);
}

/** Jedna stavka iz `videos.list` -> zapis snimka. Lajkovi su `null` kad ih kanal krije. */
export function videoRecord(item) {
  const sn = item.snippet ?? {};
  const st = item.statistics ?? {};
  const cd = item.contentDetails ?? {};
  const th = sn.thumbnails ?? {};
  const duration = parseDuration(cd.duration);
  return {
    id: item.id,
    kind: duration !== null && duration > 0 && duration <= SHORT_MAX_S ? 'short' : 'long',
    title: sn.title ?? '',
    published_at: sn.publishedAt ?? null,
    duration_s: duration,
    views: num(st.viewCount),
    likes: num(st.likeCount),
    comments: num(st.commentCount),
    privacy: item.status?.privacyStatus ?? null,
    captions: cd.caption === 'true',
    tags: sn.tags ?? [],
    description: sn.description ?? '',
    thumbnail: (th.maxres ?? th.standard ?? th.high ?? th.medium ?? th.default)?.url ?? null,
  };
}

const byPublished = (a, b) => String(a.published_at).localeCompare(String(b.published_at)) || a.id.localeCompare(b.id);

/**
 * Snimak stanja kanala. `takenAt` (ISO) i `date` (lokalni datum, ime fajla) zadaje CLI — jezgro ne čita sat.
 * Videi su poređani po objavi, pa je isti ulaz isti fajl (čist diff između dva snimka).
 */
export function buildSnapshot({ takenAt, date, channel, videos }) {
  const st = channel.statistics ?? {};
  return {
    version: 1,
    date,
    taken_at: takenAt,
    channel: {
      id: channel.id,
      title: channel.snippet?.title ?? '',
      subscribers: st.hiddenSubscriberCount ? null : num(st.subscriberCount),
      views: num(st.viewCount),
      videos: num(st.videoCount),
    },
    videos: videos.map(videoRecord).sort(byPublished),
  };
}

/** Jedan komentar iz `commentThreads.list`. Ime autora se ne čuva: za analizu je dovoljan tekst. */
export function commentRecord(item, channelId) {
  const s = item.snippet?.topLevelComment?.snippet ?? {};
  return {
    published_at: s.publishedAt ?? null,
    likes: s.likeCount ?? 0,
    replies: item.snippet?.totalReplyCount ?? 0,
    own: s.authorChannelId?.value === channelId,
    text: s.textDisplay ?? '',
  };
}

/** Sadržaj `analytics/comments/<id>.json`. `comment_count` je broj iz snimka: po njemu se zna da li treba osvežiti. */
export function commentsFile({ video, fetchedAt, comments, disabled = false }) {
  return {
    version: 1,
    video_id: video.id,
    title: video.title,
    fetched_at: fetchedAt,
    comment_count: video.comments,
    disabled,
    comments: [...comments].sort((a, b) => String(a.published_at).localeCompare(String(b.published_at))),
  };
}

/** Komentari se skidaju samo kad ih video ima i kad se broj promenio od prošlog skidanja. */
export const needsComments = (video, existing) =>
  (video.comments ?? 0) > 0 && (!existing || existing.comment_count !== video.comments);

// ------------------------------------------------------------------ API

const HINT_KEY = 'ključ nije ispravan — prepiši ga ponovo iz Cloud konzole (APIs & Services → Credentials), bez razmaka';
const HINT_QUOTA = 'dnevna kvota je potrošena — obnavlja se u ponoć po pacifičkom vremenu (9 h kod nas)';
const HINT_RESTRICT = 'ključ ima Application restrictions koje odbijaju ovaj računar — za alat iz komandne linije stavi None';

export const HINTS = {
  keyInvalid: HINT_KEY,
  API_KEY_INVALID: HINT_KEY,
  badRequest: null,
  API_KEY_SERVICE_BLOCKED: 'ključ je ograničen na drugi API — u Credentials → API restrictions dodaj YouTube Data API v3',
  quotaExceeded: HINT_QUOTA,
  dailyLimitExceeded: HINT_QUOTA,
  RATE_LIMIT_EXCEEDED: HINT_QUOTA,
  ipRefererBlocked: HINT_RESTRICT,
  API_KEY_IP_ADDRESS_BLOCKED: HINT_RESTRICT,
  API_KEY_HTTP_REFERRER_BLOCKED: HINT_RESTRICT,
  commentsDisabled: 'komentari su isključeni na ovom videu',
  authError: 'Google nije prihvatio prijavu — pokreni node tools/yt-stats.mjs --login ponovo',
  UNAUTHENTICATED: 'Google nije prihvatio prijavu — pokreni node tools/yt-stats.mjs --login ponovo',
};

/** Razlog greške iz Google-ovog tela odgovora (stari oblik `errors[].reason` ili novi `details[].reason`). */
export function errorReason(body) {
  const e = body?.error;
  if (!e) return null;
  return e.details?.find((d) => d.reason)?.reason ?? e.errors?.find((x) => x.reason && x.reason !== 'badRequest')?.reason
    ?? e.errors?.[0]?.reason ?? e.status ?? null;
}

/** Uputstvo za razlog greške; neka zavise od API-ja (koji treba uključiti, ko sme da čita analitiku). */
export function hintFor(reason, service = DATA_API) {
  if (['accessNotConfigured', 'SERVICE_DISABLED'].includes(reason)) {
    return `${service} nije uključen u projektu — APIs & Services → Library → ${service} → Enable`;
  }
  if (service === ANALYTICS_NAME && ['forbidden', 'PERMISSION_DENIED'].includes(reason)) {
    return 'prijava ne vidi kanal Animated Tales — pokreni --login ponovo i u izboru naloga izaberi kanal Animated Tales';
  }
  if (['insufficientPermissions', 'ACCESS_TOKEN_SCOPE_INSUFFICIENT'].includes(reason)) {
    return 'prijava nema dozvolu za čitanje analitike — pokreni --login ponovo i čekiraj dozvolu na ekranu Google-a';
  }
  return HINTS[reason] ?? null;
}

export function apiErrorMessage(status, body, endpoint, service = DATA_API) {
  const reason = errorReason(body);
  const hint = (reason && hintFor(reason, service)) || body?.error?.message || 'nepoznata greška';
  return `${service} ${endpoint}: HTTP ${status}${reason ? ` (${reason})` : ''} — ${hint}`;
}

/** Jedan poziv Data API-ja. Ključ ide u zaglavlje, nikad u URL. */
export async function api(endpoint, params, key, { fetch: f = fetch } = {}) {
  const url = new URL(endpoint, API);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  const res = await f(url, {
    headers: { 'X-Goog-Api-Key': key, Accept: 'application/json' },
    signal: AbortSignal.timeout(20_000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(apiErrorMessage(res.status, body, endpoint));
    err.status = res.status;
    err.reason = errorReason(body);
    throw err;
  }
  return body;
}

const MAX_PAGES = 100; // zaštita: kanal od 5.000 videa je daleko iznad ovog

/** Kanal + svi javni videi (lista otpremanja -> `videos.list` u paketima od 50). Vraća sirove stavke API-ja. */
export async function fetchChannel(key, { fetch: f = fetch, channelId = CHANNEL.id } = {}) {
  const ch = await api('channels', { part: 'snippet,contentDetails,statistics', id: channelId }, key, { fetch: f });
  const channel = ch.items?.[0];
  if (!channel) throw new Error(`kanal ${channelId} nije pronađen (proveri CHANNEL.id u tools/medium.mjs)`);
  const uploads = channel.contentDetails?.relatedPlaylists?.uploads;
  if (!uploads) throw new Error(`kanal ${channelId} nema listu otpremanja`);

  const ids = [];
  let pageToken;
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await api('playlistItems',
      { part: 'contentDetails', playlistId: uploads, maxResults: 50, pageToken }, key, { fetch: f });
    for (const it of res.items ?? []) if (it.contentDetails?.videoId) ids.push(it.contentDetails.videoId);
    pageToken = res.nextPageToken;
    if (!pageToken) break;
  }

  const videos = [];
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += 50) {
    const res = await api('videos',
      { part: 'snippet,contentDetails,statistics,status', id: unique.slice(i, i + 50).join(','), maxResults: 50 },
      key, { fetch: f });
    videos.push(...(res.items ?? []));
  }
  return { channel, videos };
}

/** Komentari jednog videa (najviše `max`). Isključeni komentari nisu greška: `{ disabled: true }`. */
export async function fetchComments(videoId, key, { fetch: f = fetch, channelId = CHANNEL.id, max = MAX_COMMENTS } = {}) {
  const comments = [];
  let pageToken;
  try {
    for (let page = 0; page < MAX_PAGES && comments.length < max; page++) {
      const res = await api('commentThreads', {
        part: 'snippet', videoId, maxResults: 100, order: 'time', textFormat: 'plainText', pageToken,
      }, key, { fetch: f });
      for (const it of res.items ?? []) comments.push(commentRecord(it, channelId));
      pageToken = res.nextPageToken;
      if (!pageToken) break;
    }
  } catch (err) {
    if (err.reason === 'commentsDisabled') return { comments: [], disabled: true };
    throw err;
  }
  return { comments: comments.slice(0, max), disabled: false };
}

// ------------------------------------------------------------------ OAuth (YouTube Analytics)

/**
 * JSON koji Cloud konzola daje za OAuth klijent -> { client_id, client_secret }. Mora da bude „Desktop app"
 * (`installed`): samo taj tip sme da vrati prijavu na 127.0.0.1 sa bilo kog porta.
 */
export function parseClient(json) {
  if (json?.web) return { error: 'OAuth klijent je tipa „Web application" — napravi novi tipa „Desktop app" (docs/TECH.md §5.9)' };
  const c = json?.installed;
  if (!c?.client_id) return { error: 'fajl nije OAuth klijent iz Google Cloud konzole (nema installed.client_id)' };
  return { client_id: c.client_id, client_secret: c.client_secret ?? null };
}

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** PKCE (RFC 7636, S256): Google ga traži za desktop aplikacije, jer one ne mogu da čuvaju tajnu. */
export const pkceChallenge = (verifier) => b64url(crypto.createHash('sha256').update(verifier).digest());

export function pkcePair(random = crypto.randomBytes) {
  const verifier = b64url(random(32));
  return { verifier, challenge: pkceChallenge(verifier) };
}

/** Link za prijavu. `prompt=consent` + `access_type=offline`: Google uvek vrati refresh token. */
export function authUrl({ clientId, redirectUri, challenge, state, scopes = SCOPES }) {
  const u = new URL(AUTH_URL);
  const params = {
    client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: scopes.join(' '),
    access_type: 'offline', prompt: 'consent', code_challenge: challenge, code_challenge_method: 'S256', state,
  };
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u.toString();
}

/** Povratak sa Google-a na 127.0.0.1 -> { code } ili { error }. `state` štiti od starog ili tuđeg linka. */
export function parseCallback(url, state) {
  const u = new URL(url, 'http://127.0.0.1');
  const err = u.searchParams.get('error');
  if (err) return { error: err === 'access_denied' ? 'prijava je odbijena na ekranu Google-a (Cancel)' : `Google je odbio prijavu: ${err}` };
  if (u.searchParams.get('state') !== state) return { error: 'state se ne poklapa — otvori link koji je alat upravo ispisao, ne stari' };
  const code = u.searchParams.get('code');
  return code ? { code } : { error: 'Google je vratio odgovor bez koda' };
}

export function tokenErrorMessage(body) {
  if (body?.error === 'invalid_grant') {
    return 'prijava za YouTube Analytics je istekla ili je opozvana — pokreni node tools/yt-stats.mjs --login '
      + '(aplikacija u režimu Testing gubi prijavu posle 7 dana: docs/TECH.md §5.9)';
  }
  if (body?.error === 'invalid_client') {
    return 'OAuth klijent nije ispravan — preuzmi JSON ponovo (Clients → Desktop app) i pokreni --login --client <fajl>';
  }
  return `OAuth: ${body?.error ?? 'nepoznata greška'}${body?.error_description ? ` — ${body.error_description}` : ''}`;
}

/** POST na Google-ov token endpoint (razmena koda ili osvežavanje). Tajne idu u telo, nikad u URL. */
export async function tokenRequest(params, { fetch: f = fetch } = {}) {
  const body = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== null && v !== undefined));
  const res = await f(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: body.toString(),
    signal: AbortSignal.timeout(20_000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    const err = new Error(tokenErrorMessage(json));
    err.status = res.status;
    err.reason = json.error ?? null;
    throw err;
  }
  return json;
}

/**
 * Tekst u HTML-u stranice povratka. Greška dolazi iz `?error=` povratnog linka, a link može da otvori bilo
 * ko dok server čeka (7. dec 2026), pa se nikad ne umeće sirov.
 */
const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const PAGE = (msg, title = 'yt-stats') => `<!doctype html><meta charset="utf-8"><title>Animated Tales — ${escHtml(title)}</title>
<body style="font:16px system-ui;margin:3em;max-width:40em"><h2>Animated Tales — ${escHtml(title)}</h2><p>${escHtml(msg)}</p></body>`;

/**
 * Jednokratna prijava: lokalni server na 127.0.0.1 (slučajan port) čeka povratak sa Google-a, pa se kod menja
 * za refresh token. `onUrl` dobija link (CLI ga ispisuje; alat ne otvara pregledač sam — AGENTS §3/27).
 * `scopes` i `title` zadaje drugi alat (yt-publish.mjs, 6. dec 2026): ista prijava, zaseban token i uža
 * ili šira dozvola; podrazumevano je čitanje analitike.
 * @returns {Promise<{refresh_token: string, scope: string, obtained_at: string}>}
 */
export async function login({
  client, fetch: f = fetch, onUrl, timeoutMs = 5 * 60_000, now = () => new Date(), scopes = SCOPES, title = 'yt-stats',
}) {
  const { verifier, challenge } = pkcePair();
  const state = b64url(crypto.randomBytes(16));
  const server = http.createServer();
  await new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', ok);
  });
  const redirectUri = `http://127.0.0.1:${server.address().port}`;
  try {
    const code = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('prijava nije završena za 5 minuta — pokreni --login ponovo')), timeoutMs);
      server.on('request', (req, res) => {
        if (new URL(req.url, redirectUri).pathname !== '/') {
          res.writeHead(404, { Connection: 'close' }).end();
          return;
        }
        const r = parseCallback(req.url, state);
        res.writeHead(r.code ? 200 : 400, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' });
        res.end(PAGE(r.code ? 'Prijava uspela. Zatvori ovaj tab i vrati se u terminal.' : `Prijava nije uspela: ${r.error}`, title));
        clearTimeout(timer);
        if (r.code) resolve(r.code);
        else reject(new Error(r.error));
      });
      onUrl(authUrl({ clientId: client.client_id, redirectUri, challenge, state, scopes }));
    });
    const tok = await tokenRequest({
      client_id: client.client_id, client_secret: client.client_secret, code, code_verifier: verifier,
      grant_type: 'authorization_code', redirect_uri: redirectUri,
    }, { fetch: f });
    if (!tok.refresh_token) {
      throw new Error('Google nije vratio refresh token — ukloni pristup na https://myaccount.google.com/permissions i ponovi --login');
    }
    return { refresh_token: tok.refresh_token, scope: tok.scope ?? scopes.join(' '), obtained_at: now().toISOString() };
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
}

/** Kratkotrajni access token (sat vremena) iz refresh tokena. */
export async function accessToken({ client, token, fetch: f = fetch }) {
  const t = await tokenRequest({
    client_id: client.client_id, client_secret: client.client_secret, refresh_token: token.refresh_token, grant_type: 'refresh_token',
  }, { fetch: f });
  return t.access_token;
}

// ------------------------------------------------------------------ YouTube Analytics izveštaji

/** `columnHeaders` + `rows` -> niz objekata po imenu kolone. */
export function rowsToObjects(body) {
  const cols = (body?.columnHeaders ?? []).map((c) => c.name);
  return (body?.rows ?? []).map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Jedan upit `reports.query`. Kanal je zadat ID-jem (ne `channel==MINE`): ako je prijava za pogrešan nalog,
 * Google vrati 403 umesto da tiho čita drugi kanal. 429/5xx se ponavljaju dvaput.
 */
export async function analyticsQuery(params, token, { fetch: f = fetch, channelId = CHANNEL.id, retryDelays = [1000, 4000] } = {}) {
  const u = new URL(ANALYTICS_API);
  for (const [k, v] of Object.entries({ ids: `channel==${channelId}`, ...params })) {
    if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
  }
  for (let attempt = 0; ; attempt++) {
    const res = await f(u, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
    const body = await res.json().catch(() => ({}));
    if (res.ok) return rowsToObjects(body);
    if ((res.status === 429 || res.status >= 500) && attempt < retryDelays.length) {
      await sleep(retryDelays[attempt]);
      continue;
    }
    const err = new Error(apiErrorMessage(res.status, body, 'reports', ANALYTICS_NAME));
    err.status = res.status;
    err.reason = errorReason(body);
    throw err;
  }
}

/** Kao Promise.all sa najviše `limit` istovremenih; prva greška zaustavlja ostale (ne troše se upiti uzalud). */
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  let failed = null;
  const worker = async () => {
    while (!failed && next < items.length) {
      const k = next++;
      try {
        out[k] = await fn(items[k], k);
      } catch (err) {
        failed ??= err;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  if (failed) throw failed;
  return out;
}

const PT_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' });

/** Datum po pacifičkom vremenu (`GGGG-MM-DD`): tako Analytics deli dane. */
export const ptDate = (d) => PT_DATE.format(new Date(d));
export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
export const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/** Greška zbog koje nema smisla nastaviti ostale upite (prijava, dozvola, API isključen). */
const isFatal = (err) => err.status === 401 || err.status === 403;

/**
 * Sve što izveštaj čita iz Analytics-a: publika kanala (uzrast/pol, zemlje) i po videu — pregledi po danu,
 * kriva zadržavanja, izvori saobraćaja, reči iz pretrage. Greška jednog upita se beleži i ide se dalje;
 * greška prijave prekida sve (svaki sledeći upit bi pao isto).
 */
export async function fetchAnalytics({ videos, token, endDate, fetch: f = fetch, channelId = CHANNEL.id,
  concurrency = CONCURRENCY, retryDelays, onVideo } = {}) {
  let queries = 0;
  const q = (params) => {
    queries++;
    return analyticsQuery(params, token, { fetch: f, channelId, retryDelays });
  };
  const errors = [];
  const safe = async (label, fn) => {
    try {
      return await fn();
    } catch (err) {
      if (isFatal(err)) throw err;
      errors.push(`${label}: ${err.message}`);
      return null;
    }
  };
  const list = videos.filter((v) => v.published_at && ptDate(v.published_at) <= endDate);
  const channelStart = list.map((v) => ptDate(v.published_at)).sort()[0] ?? endDate;
  const audience = {
    start_date: channelStart,
    age_gender: await safe('publika (uzrast i pol)', () => q({ startDate: channelStart, endDate, dimensions: 'ageGroup,gender', metrics: 'viewerPercentage' })),
    countries: await safe('publika (zemlje)', () => q({ startDate: channelStart, endDate, dimensions: 'country', metrics: 'views,estimatedMinutesWatched', sort: '-views', maxResults: 15 })),
  };
  const out = {};
  await mapLimit(list, concurrency, async (v) => {
    const start = ptDate(v.published_at);
    const filters = `video==${v.id}`;
    const rec = { start_date: start };
    rec.daily = await safe(`${v.id} po danu`, () => q({ startDate: start, endDate, dimensions: 'day', metrics: DAILY_METRICS.join(','), filters, sort: 'day' }));
    rec.retention = await safe(`${v.id} zadržavanje`, () => q({ startDate: start, endDate, dimensions: 'elapsedVideoTimeRatio', metrics: 'audienceWatchRatio,relativeRetentionPerformance', filters }));
    rec.traffic = await safe(`${v.id} izvori`, () => q({ startDate: start, endDate, dimensions: 'insightTrafficSourceType', metrics: 'views,estimatedMinutesWatched', filters }));
    const searchViews = rec.traffic?.find((t) => t.insightTrafficSourceType === 'YT_SEARCH')?.views ?? 0;
    rec.search = searchViews > 0
      ? await safe(`${v.id} pretraga`, () => q({ startDate: start, endDate, dimensions: 'insightTrafficSourceDetail', metrics: 'views', filters: `${filters};insightTrafficSourceType==YT_SEARCH`, sort: '-views', maxResults: 25 }))
      : [];
    out[v.id] = rec;
    onVideo?.(v, rec);
  });
  return { audience, videos: out, errors, queries };
}

/** Sadržaj `analytics/yt-analytics.json` (privatno, van gita, uvek se može ponovo pročitati). */
export function analyticsFile({ fetchedAt, endDate, channelId, data }) {
  const videos = Object.fromEntries(Object.entries(data.videos).sort((a, b) => a[0].localeCompare(b[0])));
  return { version: 1, fetched_at: fetchedAt, end_date: endDate, channel_id: channelId, audience: data.audience, videos, errors: data.errors };
}

/** Udeo pregleda po grupama izvora (0–1); ostatak je `other`. Bez podataka -> null. */
export function trafficShares(rows) {
  if (!rows?.length) return null;
  const total = rows.reduce((s, r) => s + (r.views ?? 0), 0);
  if (!total) return null;
  const out = {};
  let grouped = 0;
  for (const [key, , types] of TRAFFIC_GROUPS) {
    const v = rows.filter((r) => types.includes(r.insightTrafficSourceType)).reduce((s, r) => s + (r.views ?? 0), 0);
    out[key] = v / total;
    grouped += v;
  }
  out.other = (total - grouped) / total;
  return out;
}

/** Udeo gledalaca koji su još tu u sekundi `sec` (tačka krive najbliža sec/trajanje). */
export function retentionAt(curve, durationS, sec = 30) {
  if (!curve?.length || !durationS || durationS <= sec) return null;
  const x = sec / durationS;
  let best = curve[0];
  for (const p of curve) if (Math.abs(p.elapsedVideoTimeRatio - x) < Math.abs(best.elapsedVideoTimeRatio - x)) best = p;
  return best.audienceWatchRatio ?? null;
}

/** Izvedene veličine jednog videa iz Analytics zapisa. `endDate` je kraj čitanja (za d1/d7/d28). */
export function deriveVideo(rec, video, endDate) {
  if (!rec) return null;
  const daily = rec.daily;
  const sum = (k) => (daily ? daily.reduce((s, r) => s + (r[k] ?? 0), 0) : null);
  const views = sum('views');
  const minutes = sum('estimatedMinutesWatched');
  const avgViewS = views ? (minutes * 60) / views : null;
  const age = daysBetween(rec.start_date, endDate);
  const firstDays = (n) => (daily && age >= n + ANALYTICS_LAG_DAYS
    ? daily.filter((r) => daysBetween(rec.start_date, r.day) < n).reduce((s, r) => s + (r.views ?? 0), 0)
    : null);
  return {
    views,
    minutes,
    avgViewS,
    avgViewPct: avgViewS !== null && video.duration_s ? (100 * avgViewS) / video.duration_s : null,
    subs: daily ? sum('subscribersGained') - sum('subscribersLost') : null,
    shares: sum('shares'),
    at: { 1: firstDays(1), 7: firstDays(7), 28: firstDays(28) },
    retention30: retentionAt(rec.retention, video.duration_s),
    traffic: trafficShares(rec.traffic),
    search: rec.search ?? [],
  };
}

// ------------------------------------------------------------------ epizode i rubrika

/** Poređenje naslova: kao `normalize` iz ugovora, plus kovrdžavi navodnici (YouTube ih ostavlja kakvi su upisani). */
const norm = (s) => normalize(String(s ?? '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"'));

/**
 * Šta report zna o jednoj epizodi: naslovi po kojima se prepoznaje (episode.json + 5 iz publish.md),
 * početak description-a i video ID koji je Medium alat već našao.
 */
export function episodeInfo({ slug, episode = {}, publishText = '', medium = null }) {
  const titles = [episode.title, ...parseTitles(publishText).map((t) => t.title)].filter(Boolean);
  return {
    slug,
    titles: [...new Set(titles)],
    descHead: norm(descriptionOf(publishText)).slice(0, 120),
    videoId: medium?.video_id ?? (medium?.video_url ? videoIdFrom(medium.video_url) : null),
  };
}

/**
 * Koji dugi video je koja epizoda. Redosled: `analytics/map.json` (ručno, `null` = nije epizoda) ->
 * `medium.json` -> naslov (tačno, posle norm) -> početak description-a (≥ 60 znakova). Kad dve epizode
 * tvrde isti video, ne bira se nijedna: to je posao za map.json, ne za pogađanje.
 * @returns {Map<string, {slug: string|null, how: string, candidates?: string[]}>}
 */
export function matchVideos(videos, episodes, map = {}) {
  const out = new Map();
  for (const v of videos) {
    if (v.kind !== 'long') continue;
    if (Object.hasOwn(map, v.id)) {
      out.set(v.id, { slug: map[v.id], how: 'map.json' });
      continue;
    }
    const viaMedium = episodes.filter((e) => e.videoId === v.id);
    if (viaMedium.length === 1) {
      out.set(v.id, { slug: viaMedium[0].slug, how: 'medium.json' });
      continue;
    }
    const t = norm(v.title);
    let hits = episodes.filter((e) => e.titles.some((x) => norm(x) === t));
    let how = 'naslov';
    if (!hits.length) {
      const d = norm(v.description);
      hits = episodes.filter((e) => e.descHead.length >= 60 && d.startsWith(e.descHead));
      how = 'opis';
    }
    if (hits.length === 1) out.set(v.id, { slug: hits[0].slug, how });
    else if (hits.length > 1) out.set(v.id, { slug: null, how: 'dvosmisleno', candidates: hits.map((h) => h.slug) });
  }
  return out;
}

/**
 * Ocene iz docs/ideas.md po slugu. Tabela daje `# · naslov · M1…M10 · ukupno`, a kartica ideje
 * (`#### #N — …`) nosi `episodes/<slug>`; spoj ide preko broja ideje.
 * @returns {Map<string, {n: number, title: string, m: number[], total: number}>}
 */
export function parseIdeas(text) {
  const lines = String(text).split(/\r?\n/);
  const rows = new Map();
  for (const line of lines) {
    // | # | Naslov | M1 … M10 | Ukupno | Pojas | Status |  -> 17 delova sa praznim krajevima
    const c = line.split('|').map((x) => x.trim());
    if (c.length < 17 || !/^\d+$/.test(c[1])) continue;
    const m = c.slice(3, 13).map(Number);
    const total = Number(c[13].replace(/\*/g, ''));
    if (m.some((x) => !Number.isInteger(x) || x < 0 || x > 5) || !Number.isFinite(total)) continue;
    rows.set(Number(c[1]), { n: Number(c[1]), title: c[2], m, total });
  }
  const bySlug = new Map();
  let current = null;
  for (const line of lines) {
    const h = line.match(/^#{2,6}\s+#(\d+)\s+—/);
    if (h) {
      current = Number(h[1]);
      continue;
    }
    if (/^#{1,6}\s/.test(line)) {
      current = null;
      continue;
    }
    const s = current !== null && line.match(/`episodes\/([a-z0-9]+(?:-[a-z0-9]+)*)`/);
    if (s && rows.has(current) && !bySlug.has(s[1])) bySlug.set(s[1], rows.get(current));
  }
  return bySlug;
}

// ------------------------------------------------------------------ računica

/** Istorija pregleda jednog videa kroz snimke: [{ age (dana od objave), views }], po starosti. */
export function viewHistory(snapshots, videoId) {
  const out = [];
  for (const s of snapshots) {
    const v = s.videos.find((x) => x.id === videoId);
    if (!v || v.views === null || !v.published_at) continue;
    out.push({ age: (Date.parse(s.taken_at) - Date.parse(v.published_at)) / DAY, views: v.views });
  }
  return out.sort((a, b) => a.age - b.age);
}

/** Pregledi u starosti `day`: linearno između dva snimka koji je okružuju i nisu dalje od `maxGap` dana; inače null. */
export function viewsAt(history, day, maxGap = MAX_GAP_DAYS) {
  for (let i = 0; i < history.length; i++) {
    const b = history[i];
    if (b.age < day) continue;
    if (b.age === day) return b.views;
    const a = history[i - 1];
    if (!a || b.age - a.age > maxGap) return null;
    return Math.round(a.views + ((b.views - a.views) * (day - a.age)) / (b.age - a.age));
  }
  return null;
}

/** Rangovi sa izjednačenjima (prosečan rang). */
export function ranks(xs) {
  const idx = xs.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]);
  const r = new Array(xs.length);
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}

/** Spearmanov ρ nad parovima bez `null`; manje od 3 para ili bez rasipanja -> null. */
export function spearman(xs, ys) {
  const pairs = xs.map((x, i) => [x, ys[i]]).filter(([x, y]) => x !== null && y !== null && x !== undefined && y !== undefined);
  if (pairs.length < 3) return { rho: null, n: pairs.length };
  const rx = ranks(pairs.map((p) => p[0]));
  const ry = ranks(pairs.map((p) => p[1]));
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const mx = mean(rx);
  const my = mean(ry);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < rx.length; i++) {
    sxy += (rx[i] - mx) * (ry[i] - my);
    sxx += (rx[i] - mx) ** 2;
    syy += (ry[i] - my) ** 2;
  }
  if (!sxx || !syy) return { rho: null, n: pairs.length };
  return { rho: sxy / Math.sqrt(sxx * syy), n: pairs.length };
}

// ------------------------------------------------------------------ prikaz (deterministički)

/** 12345 -> „12.345" (srpsko grupisanje, bez Intl-a: isti izlaz na svakoj mašini). */
export function fmtInt(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  const s = String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return n < 0 ? `-${s}` : s;
}

/** 3.456 -> „3,5"; null -> „—". */
export function fmtDec(n, digits = 1) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return n.toFixed(digits).replace('.', ',');
}

const fmtDelta = (n) => (n === null ? '—' : n > 0 ? `+${fmtInt(n)}` : fmtInt(n));
const fmtDur = (s) => (s === null ? '—' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`);
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
const per1k = (x, views) => (x === null || !views ? null : (x * 1000) / views);

/**
 * Redovi za tabelu: sve izvedene veličine jednog videa u poslednjem snimku. Sa Analytics-om su d7/d28 tačni
 * (zbir po danu); bez njega su interpolacija između snimaka.
 */
export function videoRows(snapshots, matches = new Map(), ideas = new Map(), analytics = null) {
  const last = snapshots.at(-1);
  const prev = snapshots.length > 1 ? snapshots.at(-2) : null;
  const now = Date.parse(last.taken_at);
  return last.videos.map((v) => {
    const age = v.published_at ? (now - Date.parse(v.published_at)) / DAY : null;
    const before = prev?.videos.find((x) => x.id === v.id);
    const history = viewHistory(snapshots, v.id);
    const match = matches.get(v.id) ?? null;
    const a = analytics ? deriveVideo(analytics.videos?.[v.id], v, analytics.end_date) : null;
    return {
      ...v,
      age,
      a,
      delta: before && before.views !== null && v.views !== null ? v.views - before.views : null,
      perDay: v.views !== null && age !== null ? v.views / Math.max(age, 1) : null,
      at: Object.fromEntries(AGES.map((d) => [d, a?.at[d] ?? viewsAt(history, d)])),
      likesPer1k: per1k(v.likes, v.views),
      commentsPer1k: per1k(v.comments, v.views),
      match,
      idea: match?.slug ? ideas.get(match.slug) ?? null : null,
    };
  }).sort((a, b) => (b.perDay ?? -1) - (a.perDay ?? -1) || a.id.localeCompare(b.id));
}

export const REPORT_HEADER = '<!-- DO-NOT-EDIT: generiše tools/yt-stats.mjs iz analytics/snapshots/ — ručne izmene se gube -->';

/**
 * analytics/report.md iz snimaka. Čista funkcija: „sada" je vreme poslednjeg snimka, ne sat mašine,
 * pa isti snimci uvek daju isti izveštaj.
 */
export function buildReport({ snapshots, episodes = [], ideas = new Map(), map = {}, analytics = null }) {
  const out = [REPORT_HEADER, ''];
  if (!snapshots.length) {
    out.push('# Statistika kanala', '', 'Nema snimaka — pokreni `node tools/yt-stats.mjs`.', '');
    return out.join('\n');
  }
  const last = snapshots.at(-1);
  const prev = snapshots.length > 1 ? snapshots.at(-2) : null;
  const matches = matchVideos(last.videos, episodes, map);
  const rows = videoRows(snapshots, matches, ideas, analytics);
  const longs = rows.filter((r) => r.kind === 'long');
  const shorts = rows.filter((r) => r.kind === 'short');

  const ch = last.channel;
  const chDelta = (k) => (prev && prev.channel[k] !== null && ch[k] !== null ? ` (${fmtDelta(ch[k] - prev.channel[k])})` : '');
  out.push(`# Statistika kanala — ${last.date}`, '');
  out.push(`**${cell(ch.title)}:** ${fmtInt(ch.subscribers)} pretplatnika${chDelta('subscribers')} · `
    + `${fmtInt(ch.views)} pregleda${chDelta('views')} · ${fmtInt(ch.videos)} videa · `
    + `u snimku ${longs.length} ${plural(longs.length, 'dugi', 'duga', 'dugih')} i `
    + `${shorts.length} ${plural(shorts.length, 'Short', 'Shorta', 'Shortova')}`);
  out.push(prev
    ? `Snimaka: ${snapshots.length} (${snapshots[0].date} … ${last.date}); Δ je razlika prema ${prev.date}.`
    : `Prvi snimak: Δ se puni od sledećeg pokretanja (najbolje jednom nedeljno)${analytics ? '.' : ', d7 i d28 takođe.'}`);
  out.push(analytics
    ? `YouTube Analytics: pročitano do ${analytics.end_date} (pacifičko vreme).`
    : 'YouTube Analytics: nije povezan — `node tools/yt-stats.mjs --login` (docs/TECH.md §5.9).');
  out.push('', 'Poređano po pregledima na dan od objave. Lajk/1k i Kom/1k = lajkova i komentara na 1.000 pregleda. **d7/d28** = '
    + (analytics
      ? `pregledi u prvih 7/28 dana, tačno iz Analytics-a (tek kad je od objave prošlo još ${ANALYTICS_LAG_DAYS} dana, jer poslednji dani kasne);`
        + ' za video bez Analytics zapisa, iz snimaka.'
      : `pregledi u toj starosti, samo kad je postojao snimak oko tog dana (razmak ≤ ${MAX_GAP_DAYS} dana).`), '');

  out.push('## Dugi videi', '');
  out.push('| Epizoda | Naslov | Objavljen | Dana | Traje | Pregledi | Δ | /dan | d7 | d28 | Lajk/1k | Kom/1k | Rubrika |');
  out.push('|---|---|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|');
  for (const r of longs) {
    out.push(`| ${r.match?.slug ? `\`${r.match.slug}\`` : '—'} | ${cell(r.title)} | ${r.published_at?.slice(0, 10) ?? '—'} `
      + `| ${fmtInt(r.age === null ? null : Math.floor(r.age))} | ${fmtDur(r.duration_s)} | ${fmtInt(r.views)} | ${fmtDelta(r.delta)} `
      + `| ${fmtDec(r.perDay)} | ${fmtInt(r.at[7])} | ${fmtInt(r.at[28])} | ${fmtDec(r.likesPer1k)} | ${fmtDec(r.commentsPer1k)} `
      + `| ${r.idea ? fmtDec(r.idea.total) : '—'} |`);
  }
  out.push('');

  out.push('## Shortovi', '');
  if (!shorts.length) out.push('Nema Shortova u snimku.', '');
  else {
    out.push('| Naslov | Objavljen | Dana | Traje | Pregledi | Δ | /dan | Lajk/1k | Kom/1k |');
    out.push('|---|---|--:|--:|--:|--:|--:|--:|--:|');
    for (const r of shorts) {
      out.push(`| ${cell(r.title)} | ${r.published_at?.slice(0, 10) ?? '—'} | ${fmtInt(r.age === null ? null : Math.floor(r.age))} `
        + `| ${fmtDur(r.duration_s)} | ${fmtInt(r.views)} | ${fmtDelta(r.delta)} | ${fmtDec(r.perDay)} `
        + `| ${fmtDec(r.likesPer1k)} | ${fmtDec(r.commentsPer1k)} |`);
    }
    out.push('');
  }

  if (analytics) out.push(...analyticsSections(analytics, longs, shorts));

  out.push('## Rubrika naspram rezultata', '');
  const scored = longs.filter((r) => r.idea);
  out.push(`Spearmanov ρ između ocene iz \`docs/ideas.md\` i rezultata, nad dugim videima koji imaju ocenu (${scored.length}). `
    + 'ρ blizu +1: što viša ocena, to bolji rezultat; blizu 0: metrika ne predviđa ništa; negativan: predviđa obrnuto.');
  if (scored.length < MIN_SIGNAL_N) {
    out.push('', `> Samo ${scored.length} videa — ispod ${MIN_SIGNAL_N} ρ je pretežno šum (algoritam, dan objave, starost videa). `
      + 'Čitaj kao smer koji treba pratiti, ne kao razlog da se menjaju težine rubrike.');
  }
  // Pregledi mere naslov + thumbnail + algoritam; % videa i „posle 30 s" mere sam sadržaj (M1 hook, M3 luk, M5).
  const outcomes = [['/dan', (r) => r.perDay], ['d28', (r) => r.at[28]]];
  if (analytics) outcomes.push(['% videa', (r) => r.a?.avgViewPct ?? null], ['posle 30 s', (r) => r.a?.retention30 ?? null]);
  out.push('', `| Metrika | ${outcomes.map(([n]) => `ρ prema ${n} | n`).join(' | ')} |`,
    `|---|${outcomes.map(() => '--:|--:').join('|')}|`);
  const ys = outcomes.map(([, get]) => scored.map(get));
  const corr = (xs) => ys.map((y) => {
    const s = spearman(xs, y);
    return `${fmtDec(s.rho, 2)} | ${s.n}`;
  }).join(' | ');
  out.push(`| Ukupno /100 | ${corr(scored.map((r) => r.idea.total))} |`);
  METRICS.forEach((name, i) => out.push(`| ${name} | ${corr(scored.map((r) => r.idea.m[i]))} |`));
  out.push('');

  const unmatched = longs.filter((r) => !r.match);
  const ambiguous = longs.filter((r) => r.match && r.match.slug === null && r.match.how === 'dvosmisleno');
  const known = new Set(episodes.map((e) => e.slug));
  const badMap = Object.entries(map).filter(([, slug]) => slug !== null && !known.has(slug));
  out.push('## Spoj sa epizodama', '');
  const counts = {};
  for (const r of longs) if (r.match?.slug) counts[r.match.how] = (counts[r.match.how] ?? 0) + 1;
  const how = Object.entries(counts).sort((a, b) => a[0].localeCompare(b[0])).map(([k, n]) => `${k} ${n}`).join(', ');
  out.push(`Povezano ${longs.filter((r) => r.match?.slug).length} od ${longs.length} dugih videa${how ? ` (${how})` : ''}.`);
  if (unmatched.length || ambiguous.length || badMap.length) {
    out.push('', 'Upiši u `analytics/map.json` (`"<video id>": "<slug>"`, ili `null` kad video nije epizoda):', '');
    for (const r of unmatched) out.push(`- \`${r.id}\` „${cell(r.title)}" (${r.published_at?.slice(0, 10) ?? '—'}) — nije prepoznat`);
    for (const r of ambiguous) out.push(`- \`${r.id}\` „${cell(r.title)}" — više epizoda: ${r.match.candidates.join(', ')}`);
    for (const [id, slug] of badMap) out.push(`- map.json: \`${id}\` → \`${slug}\` — nema takve epizode u \`episodes/\``);
  }
  out.push('');

  if (analytics?.errors?.length) {
    out.push('## Analytics: upiti koji nisu uspeli', '');
    for (const e of analytics.errors.slice(0, 20)) out.push(`- ${cell(e)}`);
    if (analytics.errors.length > 20) out.push(`- … i još ${analytics.errors.length - 20}`);
    out.push('');
  }
  return out.join('\n');
}

const fmtShare = (x) => (x === null || x === undefined || !Number.isFinite(x) ? '—' : `${Math.round(x * 100)}%`);
const fmtPctVal = (p) => (p === null || p === undefined || !Number.isFinite(p) ? '—' : `${Math.round(p)}%`);
const label = (r) => (r.match?.slug ? `\`${r.match.slug}\`` : cell(r.title));

/** Reči iz pretrage zbirno za ceo kanal: [{ term, views, videos: [oznaka videa] }], najjače prve. */
export function searchTerms(rows) {
  const m = new Map();
  for (const r of rows) {
    for (const s of r.a?.search ?? []) {
      const term = s.insightTrafficSourceDetail;
      if (!term) continue;
      const e = m.get(term) ?? { term, views: 0, videos: [] };
      e.views += s.views ?? 0;
      e.videos.push(label(r));
      m.set(term, e);
    }
  }
  return [...m.values()].sort((a, b) => b.views - a.views || a.term.localeCompare(b.term));
}

const AGE_GROUPS = ['age13-17', 'age18-24', 'age25-34', 'age35-44', 'age45-54', 'age55-64', 'age65-'];

/** Delovi izveštaja koji postoje samo sa YouTube Analytics-om. */
export function analyticsSections(analytics, longs, shorts) {
  const out = [];
  const tr = (r, k) => fmtShare(r.a?.traffic?.[k]);
  out.push(`## Gledanje i izvori (YouTube Analytics, do ${analytics.end_date})`, '');
  out.push('**Prosek** = minuti gledanja / pregledi. **% videa** = prosek / trajanje. **Posle 30 s** = udeo gledalaca koji su još tu u'
    + ' 30. sekundi (meri hook). **+Pretpl.** = dobijeni minus izgubljeni pretplatnici sa tog videa. Izvori su udeo pregleda:'
    + ' Pretraga (YouTube pretraga), Predlozi (pored drugih videa), Početna/feed (početna strana i feed pretplata), Shorts'
    + ' (Shorts feed), Spolja (linkovi van YouTube-a).', '');
  out.push('### Dugi videi', '');
  out.push(`| Epizoda | Pregledi | Prosek | % videa | Posle 30 s | d1 | d7 | d28 | +Pretpl. | ${TRAFFIC_GROUPS.map(([, n]) => n).join(' | ')} | Ostalo |`);
  out.push(`|---|--:|--:|--:|--:|--:|--:|--:|--:|${TRAFFIC_GROUPS.map(() => '--:').join('|')}|--:|`);
  for (const r of longs) {
    if (!r.a) {
      out.push(`| ${label(r)} | — nema Analytics zapisa |${' |'.repeat(8 + TRAFFIC_GROUPS.length)}`);
      continue;
    }
    out.push(`| ${label(r)} | ${fmtInt(r.a.views)} | ${fmtDur(r.a.avgViewS)} | ${fmtPctVal(r.a.avgViewPct)} | ${fmtShare(r.a.retention30)} `
      + `| ${fmtInt(r.a.at[1])} | ${fmtInt(r.a.at[7])} | ${fmtInt(r.a.at[28])} | ${fmtDelta(r.a.subs)} `
      + `| ${TRAFFIC_GROUPS.map(([k]) => tr(r, k)).join(' | ')} | ${tr(r, 'other')} |`);
  }
  out.push('');
  if (shorts.length) {
    out.push('### Shortovi', '');
    out.push('| Short | Pregledi | Prosek | % videa | +Pretpl. | Shorts | Pretraga | Ostalo |');
    out.push('|---|--:|--:|--:|--:|--:|--:|--:|');
    for (const r of shorts) {
      if (!r.a) continue;
      const rest = r.a.traffic ? 1 - r.a.traffic.shorts - r.a.traffic.search : null;
      out.push(`| ${cell(r.title)} | ${fmtInt(r.a.views)} | ${fmtDur(r.a.avgViewS)} | ${fmtPctVal(r.a.avgViewPct)} | ${fmtDelta(r.a.subs)} `
        + `| ${tr(r, 'shorts')} | ${tr(r, 'search')} | ${fmtShare(rest)} |`);
    }
    out.push('', '% videa preko 100% kod Shorta znači da ga gledaoci puštaju ukrug.', '');
  }

  const terms = searchTerms([...longs, ...shorts]).slice(0, 25);
  out.push('## Pretraga: reči koje dovode gledaoce', '');
  if (!terms.length) out.push('Još nema pregleda iz YouTube pretrage (ili ih je premalo da bi YouTube prikazao reči).', '');
  else {
    out.push('| Reč iz pretrage | Pregledi | Videi |', '|---|--:|---|');
    for (const t of terms) out.push(`| ${cell(t.term)} | ${fmtInt(t.views)} | ${[...new Set(t.videos)].join(', ')} |`);
    out.push('');
  }

  const ag = analytics.audience?.age_gender ?? [];
  const countries = analytics.audience?.countries ?? [];
  out.push(`## Publika (od ${analytics.audience?.start_date ?? '—'})`, '');
  if (ag.length) {
    const pct = (age, g) => ag.find((x) => x.ageGroup === age && x.gender === g)?.viewerPercentage ?? null;
    out.push('Udeo gledanja po uzrastu i polu (zbir cele tabele je 100%):', '');
    out.push('| Uzrast | Žene | Muškarci | Drugo | Ukupno |', '|---|--:|--:|--:|--:|');
    for (const age of AGE_GROUPS) {
      const vals = ['female', 'male', 'user_specified'].map((g) => pct(age, g));
      const total = vals.reduce((s, v) => s + (v ?? 0), 0);
      if (!total) continue;
      out.push(`| ${age.replace('age', '')} | ${vals.map((v) => (v === null ? '—' : `${fmtDec(v)}%`)).join(' | ')} | ${fmtDec(total)}% |`);
    }
    out.push('');
  } else out.push('Uzrast i pol: YouTube ih ne prikazuje dok kanal nema dovoljno gledalaca.', '');
  if (countries.length) {
    out.push('| Zemlja | Pregledi | Minuti gledanja |', '|---|--:|--:|');
    for (const c of countries) out.push(`| ${c.country} | ${fmtInt(c.views)} | ${fmtInt(c.estimatedMinutesWatched)} |`);
    out.push('');
  }
  return out;
}

// ------------------------------------------------------------------ disk

const readJsonIf = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null);
const readIf = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');

export function loadEpisodes(root = ROOT) {
  const dir = path.join(root, 'episodes');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(dir, d.name, 'episode.json')))
    .map((d) => d.name)
    .sort()
    .map((slug) => episodeInfo({
      slug,
      episode: readJsonIf(path.join(dir, slug, 'episode.json')) ?? {},
      publishText: readIf(path.join(dir, slug, 'publish.md')),
      medium: readJsonIf(path.join(dir, slug, 'medium.json')),
    }));
}

export function loadSnapshots(root = ROOT) {
  const dir = path.join(root, OUT_DIR, 'snapshots');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort()
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
}

export function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
}

/**
 * Tajne (refresh token, OAuth klijent) samo za vlasnika: folder 0700, fajl 0600. Na Windows-u to štiti
 * %LOCALAPPDATA% (ACL korisnika), ali alat ne sme da zavisi od toga gde se pokreće. `chmod` posle upisa,
 * jer `mode` u writeFileSync važi samo kad fajl nastaje, a ponovni --login prepisuje postojeći.
 */
export function writeSecret(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, content, { mode: 0o600 });
  fs.chmodSync(file, 0o600);
}

/** Izveštaj iz svega što je na disku. Vraća { file, report, snapshots }. */
export function writeReport(root = ROOT) {
  const snapshots = loadSnapshots(root);
  const report = buildReport({
    snapshots,
    episodes: loadEpisodes(root),
    ideas: parseIdeas(readIf(path.join(root, 'docs', 'ideas.md'))),
    map: readJsonIf(path.join(root, OUT_DIR, 'map.json')) ?? {},
    analytics: readJsonIf(path.join(root, OUT_DIR, ANALYTICS_FILE)),
  });
  const file = path.join(root, OUT_DIR, 'report.md');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, report);
  return { file, report, snapshots };
}

/** Ključ iz okruženja ili iz fajla van repoa; nikad se ne ispisuje. */
export function loadKey({ env = process.env, file = KEY_FILE } = {}) {
  const fromEnv = env[KEY_ENV]?.trim();
  if (fromEnv) return fromEnv;
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').replace(/^﻿/, '').trim() || null;
  return null;
}

/** Google API ključevi su 39 znakova i počinju sa `AIza`; drugo je skoro uvek greška pri kopiranju. */
export const looksLikeKey = (key) => /^AIza[0-9A-Za-z_-]{35}$/.test(String(key));

/**
 * Najnoviji `client_secret_*.json` u folderu (Cloud konzola ga tako imenuje pri „Download JSON").
 * Postoji da vlasnik ne mora ručno da premešta i preimenuje fajl: --login ga nađe u Downloads i kopira.
 */
export function findClientDownload(dir = path.join(os.homedir(), 'Downloads')) {
  if (!fs.existsSync(dir)) return null;
  const hits = fs.readdirSync(dir).filter((f) => /^client_secret_.*\.json$/i.test(f))
    .map((f) => ({ file: path.join(dir, f), mtime: fs.statSync(path.join(dir, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime || a.file.localeCompare(b.file));
  return hits[0]?.file ?? null;
}

/** OAuth klijent: `--client <fajl>` (kopira se u CLIENT_FILE) -> CLIENT_FILE -> najnoviji iz Downloads. */
export function loadClient({ explicit = null, file = CLIENT_FILE, downloads } = {}) {
  const source = explicit ?? (fs.existsSync(file) ? file : findClientDownload(downloads));
  if (!source) return { error: 'nema OAuth klijenta', source: null };
  let json;
  try {
    json = JSON.parse(fs.readFileSync(source, 'utf8').replace(/^﻿/, ''));
  } catch (err) {
    return { error: `${source}: nije ispravan JSON (${err.message})`, source };
  }
  const client = parseClient(json);
  if (client.error) return { error: `${source}: ${client.error}`, source };
  // writeSecret, ne copyFileSync: kopija bi nasledila dozvole fajla iz Downloads.
  if (path.resolve(source) !== path.resolve(file)) writeSecret(file, fs.readFileSync(source));
  return { client, source, copied: path.resolve(source) !== path.resolve(file) };
}

/** Lokalni datum za ime snimka (`GGGG-MM-DD`): ponovni snimak istog dana prepisuje jutrošnji. */
export function localDate(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// ------------------------------------------------------------------ CLI

export const USAGE = `node tools/yt-stats.mjs [--comments] [--no-analytics]
                                        snimak kanala -> analytics/snapshots/<datum>.json, Analytics -> analytics/${ANALYTICS_FILE},
                                        oba -> analytics/report.md
node tools/yt-stats.mjs --report        samo report.md iz postojećih fajlova (bez mreže)
node tools/yt-stats.mjs --check-key     proba ključa (1 jedinica kvote) i prijave za Analytics
node tools/yt-stats.mjs --login [--client <client_secret_….json>]
                                        jednokratna prijava vlasnika za YouTube Analytics

Ključ: ${KEY_ENV} ili ${KEY_FILE}                (docs/TECH.md §5.8)
OAuth: ${CLIENT_FILE} + ${TOKEN_FILE}   (docs/TECH.md §5.9)`;

export const OAUTH_HELP = `Nema OAuth klijenta za YouTube Analytics. U Google Cloud konzoli (isti projekat kao ključ):
  1. Google Auth Platform (APIs & Services → OAuth consent screen) → Get started: ime aplikacije, tvoj email, Audience: External
  2. Audience → Publish app (In production), da prijava ne ističe posle 7 dana
  3. Clients → Create client → Application type: Desktop app → Create → Download JSON
  4. node tools/yt-stats.mjs --login   (nađe client_secret_….json u Downloads, ili --client <fajl>)
Detaljnije: docs/TECH.md §5.9`;

export const KEY_HELP = `Nema YouTube API ključa. Napravi ga (bez billinga, ~3 minuta):
  1. https://console.cloud.google.com/ → novi projekat (npr. animated-tales-stats)
  2. APIs & Services → Library → „YouTube Data API v3" → Enable
  3. APIs & Services → Credentials → Create credentials → API key
     → Edit API key → API restrictions → Restrict key → YouTube Data API v3 → Save
  4. Sačuvaj ključ u ${KEY_FILE}
     (ili promenljiva okruženja ${KEY_ENV})
Detaljnije: docs/TECH.md §5.8`;

export function parseArgs(argv) {
  const a = {
    comments: false, report: false, checkKey: false, login: false, client: null, analytics: true, help: false, error: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i];
    if (x === '--comments') a.comments = true;
    else if (x === '--report') a.report = true;
    else if (x === '--check-key') a.checkKey = true;
    else if (x === '--login') a.login = true;
    else if (x === '--no-analytics') a.analytics = false;
    else if (x === '--client') {
      a.client = argv[++i] ?? null;
      if (!a.client) a.error = '--client traži putanju do client_secret_….json';
    } else if (x === '--help' || x === '-h') a.help = true;
    else a.error = `nepoznat argument: ${x}`;
  }
  if (a.error) return a;
  if (a.report && (a.comments || a.checkKey || a.login)) a.error = '--report radi bez mreže; ne ide uz --comments, --check-key ni --login';
  else if (a.client && !a.login) a.error = '--client ide samo uz --login';
  else if (a.login && (a.comments || a.checkKey)) a.error = '--login je zaseban korak; posle njega pokreni snimak';
  return a;
}

const log = (...x) => console.log(...x);
const rel = (file) => path.relative(ROOT, file).replace(/\\/g, '/');

async function main(argv) {
  const args = parseArgs(argv);
  if (args.help) {
    log(USAGE);
    return 0;
  }
  if (args.error) {
    console.error(`${args.error}\n\n${USAGE}`);
    return 2;
  }
  if (args.report) {
    const { file, snapshots } = writeReport();
    log(`${rel(file)} — ${snapshots.length} snimaka`);
    return 0;
  }

  if (args.login) {
    const c = loadClient({ explicit: args.client });
    if (c.error) {
      console.error(c.source ? c.error : OAUTH_HELP);
      return 1;
    }
    if (c.copied) log(`OAuth klijent: ${c.source}\n  → kopiran u ${CLIENT_FILE} (fajl iz Downloads sad možeš da obrišeš)`);
    const token = await login({ client: c.client, onUrl: (url) => log(`\n${LOGIN_STEPS}\n\n${url}\n`) });
    writeSecret(TOKEN_FILE, `${JSON.stringify(token, null, 2)}\n`);
    log(`prijava sačuvana: ${TOKEN_FILE}`);
    await probeAnalytics(c.client, token);
    return 0;
  }

  const key = loadKey();
  if (!key) {
    console.error(KEY_HELP);
    return 1;
  }
  if (!looksLikeKey(key)) console.error('upozorenje: ključ ne liči na Google API ključ (39 znakova, počinje sa AIza) — proveri kopiranje');

  let calls = 0;
  const counted = (...x) => {
    calls++;
    return fetch(...x);
  };

  if (args.checkKey) {
    const res = await api('channels', { part: 'snippet,statistics', id: CHANNEL.id }, key, { fetch: counted });
    const ch = res.items?.[0];
    if (!ch) throw new Error(`ključ radi, ali kanal ${CHANNEL.id} nije pronađen`);
    log(`ključ radi: ${ch.snippet.title} — ${fmtInt(num(ch.statistics.subscriberCount))} pretplatnika, `
      + `${fmtInt(num(ch.statistics.videoCount))} videa`);
    const token = readJsonIf(TOKEN_FILE);
    if (!token) {
      log('Analytics: nije prijavljen — node tools/yt-stats.mjs --login (docs/TECH.md §5.9)');
      return 0;
    }
    const c = loadClient();
    if (c.error) throw new Error(`Analytics: ${c.error}`);
    await probeAnalytics(c.client, token);
    return 0;
  }

  const now = new Date();
  const raw = await fetchChannel(key, { fetch: counted });
  const snap = buildSnapshot({ takenAt: now.toISOString(), date: localDate(now), channel: raw.channel, videos: raw.videos });
  const snapFile = path.join(ROOT, OUT_DIR, 'snapshots', `${snap.date}.json`);
  writeJson(snapFile, snap);
  const longs = snap.videos.filter((v) => v.kind === 'long').length;
  log(`${rel(snapFile)} — ${snap.videos.length} videa (${longs} dugih, ${snap.videos.length - longs} Shortova), `
    + `${fmtInt(snap.channel.subscribers)} pretplatnika`);

  if (args.comments) {
    let fetched = 0;
    for (const v of snap.videos) {
      const file = path.join(ROOT, OUT_DIR, 'comments', `${v.id}.json`);
      if (!needsComments(v, readJsonIf(file))) continue;
      const res = await fetchComments(v.id, key, { fetch: counted, channelId: snap.channel.id });
      writeJson(file, commentsFile({ video: v, fetchedAt: snap.taken_at, ...res }));
      fetched++;
      log(`  komentari ${v.id}: ${res.disabled ? 'isključeni' : res.comments.length} — ${v.title}`);
    }
    log(`komentari: osveženo ${fetched} videa (ostali bez promene broja komentara)`);
  }
  const dataCalls = calls;

  let analyticsFailed = false;
  if (args.analytics) {
    const token = readJsonIf(TOKEN_FILE);
    const c = token ? loadClient() : null;
    if (!token) log('Analytics: preskočeno — nije prijavljen (node tools/yt-stats.mjs --login, docs/TECH.md §5.9)');
    else if (c.error) {
      console.error(`Analytics: ${c.error}`);
      analyticsFailed = true;
    } else {
      try {
        const at = await accessToken({ client: c.client, token });
        const endDate = ptDate(now);
        let done = 0;
        const data = await fetchAnalytics({
          videos: snap.videos, token: at, endDate, channelId: snap.channel.id,
          onVideo: () => {
            done++;
            if (done % 10 === 0) log(`  Analytics: ${done}/${snap.videos.length} videa`);
          },
        });
        const file = path.join(ROOT, OUT_DIR, ANALYTICS_FILE);
        writeJson(file, analyticsFile({ fetchedAt: now.toISOString(), endDate, channelId: snap.channel.id, data }));
        log(`${rel(file)} — ${done} videa, ${data.queries} upita`
          + `${data.errors.length ? `, ${data.errors.length} nije uspelo (spisak na dnu report.md)` : ''}`);
      } catch (err) {
        console.error(`Analytics nije pročitan: ${err.message}`);
        analyticsFailed = true;
      }
    }
  }

  const { file } = writeReport();
  log(`${rel(file)} · Data API: ${dataCalls} poziva (≈ ${dataCalls} jedinica od 10.000 dnevno)`);
  return analyticsFailed ? 1 : 0;
}

const LOGIN_STEPS = `Otvori link ispod u pregledaču (Ctrl+klik) i prijavi se nalogom koji upravlja kanalom:
  • ako pita za nalog ili kanal → izaberi Animated Tales
  • „Google hasn't verified this app" → Advanced → Go to … (unsafe): to je tvoja aplikacija iz tvog projekta
  • čekiraj dozvolu za YouTube Analytics → Continue
Alat čeka 5 minuta; posle prijave tab kaže „Prijava uspela" i može da se zatvori.`;

/** Jedan upit (pregledi poslednjih 28 dana) — potvrda da prijava vidi baš ovaj kanal. */
async function probeAnalytics(client, token) {
  const at = await accessToken({ client, token });
  const end = ptDate(new Date());
  const rows = await analyticsQuery({ startDate: addDays(end, -28), endDate: end, metrics: 'views,estimatedMinutesWatched' }, at);
  log(`Analytics radi: poslednjih 28 dana ${fmtInt(rows[0]?.views ?? 0)} pregleda, `
    + `${fmtInt(rows[0]?.estimatedMinutesWatched ?? 0)} minuta gledanja`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  // Poruka bez steka: greške API-ja već kažu šta da se uradi, a stek bi sakrio tu rečenicu.
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (err) => {
    console.error(err.message ?? String(err));
    process.exitCode = 1;
  });
}
