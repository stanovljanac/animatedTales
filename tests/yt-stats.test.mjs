// tests/yt-stats.test.mjs
//
//   node --test "tests/*.test.mjs"
//
// Čisti delovi tools/yt-stats.mjs: odgovori YouTube Data API-ja -> snimak, komentari, poruke o greškama,
// spoj videa sa epizodama, ocene iz docs/ideas.md, d7/d28, Spearman i izveštaj. Mreža se ovde nikad ne
// dira: `fetch` je lažan i beleži pozive (da ključ ide u zaglavlje, a ne u URL). Pravi kanal: --check-key.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SHORT_MAX_S, MAX_GAP_DAYS, MIN_SIGNAL_N, REPORT_HEADER, KEY_ENV,
  parseDuration, videoRecord, buildSnapshot, commentRecord, commentsFile, needsComments,
  errorReason, apiErrorMessage, api, fetchChannel, fetchComments,
  episodeInfo, matchVideos, parseIdeas, viewHistory, viewsAt, ranks, spearman,
  fmtInt, fmtDec, videoRows, buildReport, writeReport, loadKey, looksLikeKey, localDate, parseArgs,
  SCOPES, DAILY_METRICS, ANALYTICS_LAG_DAYS,
  parseClient, pkceChallenge, pkcePair, authUrl, parseCallback, tokenErrorMessage, accessToken, login,
  loadClient, findClientDownload, writeSecret, hintFor, rowsToObjects, analyticsQuery, mapLimit, ptDate, daysBetween, addDays,
  fetchAnalytics, analyticsFile, trafficShares, retentionAt, deriveVideo, searchTerms,
  APP_DIR, TOKEN_FILE,
} from '../tools/yt-stats.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// ---------------------------------------------------------------- gradivo

const KEY = 'AIzaSyTEST_0123456789abcdefghijklmnopqr'; // 39 znakova, oblik pravog ključa (izmišljen)

/** Stavka iz `videos.list` kakvu vraća API (brojevi su stringovi). */
const item = ({ id, title = `Video ${id}`, published = '2026-11-01T15:00:00Z', duration = 'PT6M30S',
  views = '100', likes = '10', comments = '2', description = '', tags } = {}) => ({
  id,
  snippet: {
    title, description, publishedAt: published, tags,
    thumbnails: { high: { url: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` } },
  },
  contentDetails: { duration, caption: 'true' },
  statistics: { viewCount: views, ...(likes === null ? {} : { likeCount: likes }), commentCount: comments },
  status: { privacyStatus: 'public' },
});

const CHANNEL_ITEM = {
  id: 'UCtest',
  snippet: { title: 'Animated Tales' },
  contentDetails: { relatedPlaylists: { uploads: 'UUtest' } },
  statistics: { subscriberCount: '1234', viewCount: '56789', videoCount: '3' },
};

/** Lažan `fetch`: `routes[endpoint]` je telo ili funkcija (url) -> { status?, body }. Beleži pozive. */
function fakeFetch(routes) {
  const calls = [];
  const f = async (url, opts) => {
    const u = new URL(url);
    const endpoint = u.pathname.split('/').pop();
    calls.push({ url: u, endpoint, headers: opts.headers });
    const r = routes[endpoint];
    const out = typeof r === 'function' ? r(u) : { body: r };
    const status = out.status ?? 200;
    return { ok: status < 400, status, json: async () => out.body };
  };
  f.calls = calls;
  return f;
}

const snap = (date, videos, channel = {}) => ({
  version: 1,
  date,
  taken_at: `${date}T12:00:00.000Z`,
  channel: { id: 'UCtest', title: 'Animated Tales', subscribers: 100, views: 1000, videos: videos.length, ...channel },
  videos,
});

const vid = (id, o = {}) => ({
  id, kind: 'long', title: `Video ${id}`, published_at: '2026-11-01T12:00:00Z', duration_s: 390,
  views: 100, likes: 10, comments: 1, privacy: 'public', captions: true, tags: [], description: '', thumbnail: null, ...o,
});

// ---------------------------------------------------------------- snimak

test('parseDuration: ISO 8601 -> sekunde', () => {
  assert.equal(parseDuration('PT7M12S'), 432);
  assert.equal(parseDuration('PT1H2M'), 3720);
  assert.equal(parseDuration('PT45S'), 45);
  assert.equal(parseDuration('P1DT1S'), 86401);
  assert.equal(parseDuration('P0D'), 0);
  assert.equal(parseDuration('7:12'), null);
  assert.equal(parseDuration(undefined), null);
});

test('videoRecord: Short je do 180 s, dugi preko; brojevi su brojevi; skriveni lajkovi su null', () => {
  assert.equal(SHORT_MAX_S, 180);
  assert.equal(videoRecord(item({ id: 'a', duration: 'PT3M' })).kind, 'short', '180 s je još Short');
  assert.equal(videoRecord(item({ id: 'a', duration: 'PT3M1S' })).kind, 'long');
  assert.equal(videoRecord(item({ id: 'a', duration: 'P0D' })).kind, 'long', 'premijera bez trajanja nije Short');
  const r = videoRecord(item({ id: 'abc', views: '1500', likes: null, tags: ['myth'] }));
  assert.equal(r.views, 1500);
  assert.equal(r.likes, null);
  assert.equal(r.comments, 2);
  assert.equal(r.duration_s, 390);
  assert.equal(r.captions, true);
  assert.deepEqual(r.tags, ['myth']);
  assert.equal(r.thumbnail, 'https://i.ytimg.com/vi/abc/hqdefault.jpg');
  assert.deepEqual(videoRecord({ id: 'x' }).tags, [], 'prazna stavka ne ruši snimak');
});

test('buildSnapshot: datum i vreme zadaje CLI, videi poređani po objavi, skriveni pretplatnici su null', () => {
  const s = buildSnapshot({
    takenAt: '2026-11-28T10:00:00.000Z',
    date: '2026-11-28',
    channel: { ...CHANNEL_ITEM, statistics: { ...CHANNEL_ITEM.statistics, hiddenSubscriberCount: true } },
    videos: [item({ id: 'b', published: '2026-11-20T00:00:00Z' }), item({ id: 'a', published: '2026-10-01T00:00:00Z' })],
  });
  assert.equal(s.version, 1);
  assert.equal(s.date, '2026-11-28');
  assert.equal(s.taken_at, '2026-11-28T10:00:00.000Z');
  assert.deepEqual(s.videos.map((v) => v.id), ['a', 'b']);
  assert.equal(s.channel.subscribers, null);
  assert.equal(s.channel.views, 56789);
});

// ---------------------------------------------------------------- komentari

test('commentRecord: tekst, lajkovi, odgovori, „own" za kanal; ime autora se ne čuva', () => {
  const it = {
    snippet: {
      totalReplyCount: 3,
      topLevelComment: { snippet: {
        textDisplay: 'Do Gilgamesh next!', likeCount: 5, publishedAt: '2026-11-02T00:00:00Z',
        authorDisplayName: 'Neko', authorChannelId: { value: 'UCother' },
      } },
    },
  };
  const c = commentRecord(it, 'UCtest');
  assert.deepEqual(c, { published_at: '2026-11-02T00:00:00Z', likes: 5, replies: 3, own: false, text: 'Do Gilgamesh next!' });
  assert.equal(commentRecord({ snippet: { topLevelComment: { snippet: { authorChannelId: { value: 'UCtest' } } } } }, 'UCtest').own, true);
});

test('commentsFile i needsComments: osvežava se samo kad se broj komentara promeni', () => {
  const v = vid('a', { comments: 2 });
  const f = commentsFile({ video: v, fetchedAt: 'T', comments: [{ published_at: '2' }, { published_at: '1' }] });
  assert.deepEqual(f.comments.map((c) => c.published_at), ['1', '2']);
  assert.equal(f.comment_count, 2);
  assert.equal(needsComments(v, null), true);
  assert.equal(needsComments(v, f), false);
  assert.equal(needsComments(vid('a', { comments: 3 }), f), true);
  assert.equal(needsComments(vid('a', { comments: 0 }), null), false);
  assert.equal(needsComments(vid('a', { comments: null }), null), false);
});

// ---------------------------------------------------------------- API

test('errorReason i apiErrorMessage: stari i novi oblik greške, uputstvo na srpskom', () => {
  const old = { error: { code: 403, message: 'quota', errors: [{ reason: 'quotaExceeded' }] } };
  const neu = { error: { code: 400, message: 'API key not valid.', status: 'INVALID_ARGUMENT',
    errors: [{ reason: 'badRequest' }], details: [{ reason: 'API_KEY_INVALID' }] } };
  assert.equal(errorReason(old), 'quotaExceeded');
  assert.equal(errorReason(neu), 'API_KEY_INVALID');
  assert.equal(errorReason({}), null);
  assert.match(apiErrorMessage(403, old, 'videos'), /videos: HTTP 403 \(quotaExceeded\) — dnevna kvota/);
  assert.match(apiErrorMessage(400, neu, 'channels'), /ključ nije ispravan/);
  assert.match(apiErrorMessage(500, { error: { message: 'Backend Error' } }, 'videos'), /Backend Error/);
});

test('api: ključ ide u zaglavlje X-Goog-Api-Key, nikad u URL; greška nosi razlog', async () => {
  const f = fakeFetch({ channels: { items: [] } });
  await api('channels', { part: 'snippet', id: 'UCtest', pageToken: undefined }, KEY, { fetch: f });
  const call = f.calls[0];
  assert.equal(call.headers['X-Goog-Api-Key'], KEY);
  assert.equal(call.url.href.includes(KEY), false);
  assert.equal(call.url.searchParams.has('key'), false);
  assert.equal(call.url.searchParams.has('pageToken'), false, 'undefined parametar se ne šalje');
  assert.equal(call.url.origin + call.url.pathname, 'https://www.googleapis.com/youtube/v3/channels');

  const bad = fakeFetch({ channels: () => ({ status: 403, body: { error: { errors: [{ reason: 'accessNotConfigured' }] } } }) });
  await assert.rejects(api('channels', {}, KEY, { fetch: bad }), (err) => {
    assert.equal(err.reason, 'accessNotConfigured');
    assert.match(err.message, /Library → YouTube Data API v3 → Enable/);
    assert.equal(err.message.includes(KEY), false);
    return true;
  });
});

test('fetchChannel: lista otpremanja po stranama, videos.list u paketima od 50, bez duplikata', async () => {
  const ids = Array.from({ length: 60 }, (_, i) => `v${String(i).padStart(9, '0')}`);
  const f = fakeFetch({
    channels: { items: [CHANNEL_ITEM] },
    playlistItems: (u) => {
      const second = u.searchParams.get('pageToken') === 'P2';
      assert.equal(u.searchParams.get('playlistId'), 'UUtest');
      const page = second ? [...ids.slice(50), ids[0]] : ids.slice(0, 50);
      return { body: { items: page.map((videoId) => ({ contentDetails: { videoId } })), nextPageToken: second ? undefined : 'P2' } };
    },
    videos: (u) => ({ body: { items: u.searchParams.get('id').split(',').map((id) => item({ id })) } }),
  });
  const { channel, videos } = await fetchChannel(KEY, { fetch: f, channelId: 'UCtest' });
  assert.equal(channel.id, 'UCtest');
  assert.equal(videos.length, 60, 'duplikat iz druge strane se ne broji dvaput');
  const batches = f.calls.filter((c) => c.endpoint === 'videos').map((c) => c.url.searchParams.get('id').split(',').length);
  assert.deepEqual(batches, [50, 10]);
  assert.equal(f.calls.length, 1 + 2 + 2, '≈ 5 jedinica kvote za ceo kanal od 60 videa');

  const none = fakeFetch({ channels: { items: [] } });
  await assert.rejects(fetchChannel(KEY, { fetch: none, channelId: 'UCx' }), /nije pronađen/);
});

test('fetchComments: strane do kraja; isključeni komentari nisu greška', async () => {
  const thread = (t) => ({ snippet: { totalReplyCount: 0, topLevelComment: { snippet: { textDisplay: t, publishedAt: t } } } });
  const f = fakeFetch({
    commentThreads: (u) => (u.searchParams.get('pageToken') === 'N'
      ? { body: { items: [thread('c')] } }
      : { body: { items: [thread('a'), thread('b')], nextPageToken: 'N' } }),
  });
  const res = await fetchComments('vid', KEY, { fetch: f, channelId: 'UCtest' });
  assert.deepEqual(res.comments.map((c) => c.text), ['a', 'b', 'c']);
  assert.equal(res.disabled, false);
  assert.equal(f.calls[0].url.searchParams.get('textFormat'), 'plainText');

  const off = fakeFetch({ commentThreads: () => ({ status: 403, body: { error: { errors: [{ reason: 'commentsDisabled' }] } } }) });
  assert.deepEqual(await fetchComments('vid', KEY, { fetch: off }), { comments: [], disabled: true });

  const capped = await fetchComments('vid', KEY, { fetch: f, max: 2 });
  assert.equal(capped.comments.length, 2);
});

// ---------------------------------------------------------------- epizode

const PUBLISH = `TITLE OPTIONS:
1. The God Who Lost His Hand to a Wolf — ugao
2. Tyr and Fenrir: The Price of a Promise — ugao

DESCRIPTION:
Tyr put his hand in the wolf's mouth as a pledge. This is the Norse story of the binding of Fenrir and the god who paid for it.

Chapters:
0:00 Intro

HASHTAGS:
#Myth`;

test('episodeInfo: naslovi iz episode.json i publish.md, početak opisa, video iz medium.json', () => {
  const e = episodeInfo({ slug: 'tyr', episode: { title: 'The God Who Lost His Hand to a Wolf' }, publishText: PUBLISH,
    medium: { video_url: 'https://www.youtube.com/watch?v=JQyt0JaRJ8Q' } });
  assert.deepEqual(e.titles, ['The God Who Lost His Hand to a Wolf', 'Tyr and Fenrir: The Price of a Promise']);
  assert.equal(e.videoId, 'JQyt0JaRJ8Q');
  assert.ok(e.descHead.startsWith("tyr put his hand in the wolf's mouth"));
  assert.equal(episodeInfo({ slug: 'x' }).videoId, null);
});

test('matchVideos: map.json -> medium.json -> naslov -> opis; dvosmisleno se ne bira; Shortovi se preskaču', () => {
  const episodes = [
    episodeInfo({ slug: 'tyr', publishText: PUBLISH }),
    episodeInfo({ slug: 'el-dorado', episode: { title: 'El Dorado Was Never a City' }, medium: { video_id: 'e5QGFphahok' } }),
    episodeInfo({ slug: 'dup-a', episode: { title: 'Same Title' } }),
    episodeInfo({ slug: 'dup-b', episode: { title: 'Same Title' } }),
  ];
  const videos = [
    vid('m1', { title: 'Renamed by hand' }),
    vid('e5QGFphahok', { title: 'Something else' }),
    vid('t1', { title: 'tyr and fenrir:  the price of a promise' }),
    vid('d1', { title: 'Totally new title', description: "Tyr put his hand in the wolf’s mouth as a pledge. This is the Norse story of the binding of Fenrir and the god who paid for it.\n\nmore" }),
    vid('x1', { title: 'Same Title' }),
    vid('s1', { kind: 'short', title: 'The God Who Lost His Hand to a Wolf' }),
    vid('n1', { title: 'Channel trailer' }),
    vid('z1', { title: 'Unknown' }),
  ];
  const m = matchVideos(videos, episodes, { m1: 'tyr', n1: null });
  assert.deepEqual(m.get('m1'), { slug: 'tyr', how: 'map.json' });
  assert.deepEqual(m.get('n1'), { slug: null, how: 'map.json' });
  assert.deepEqual(m.get('e5QGFphahok'), { slug: 'el-dorado', how: 'medium.json' });
  assert.deepEqual(m.get('t1'), { slug: 'tyr', how: 'naslov' });
  assert.deepEqual(m.get('d1'), { slug: 'tyr', how: 'opis' });
  assert.deepEqual(m.get('x1'), { slug: null, how: 'dvosmisleno', candidates: ['dup-a', 'dup-b'] });
  assert.equal(m.has('s1'), false);
  assert.equal(m.has('z1'), false);
});

test('parseIdeas: ocene iz tabele, slug iz kartice ideje', () => {
  const text = `## Rangirana tabela

| # | Naslov | M1 | M2 | M3 | M4 | M5 | M6 | M7 | M8 | M9 | M10 | Ukupno /100 | Pojas | Status |
|---:|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---:|---|---|
| 26 | The God Who Lost His Hand to a Wolf | 5 | 5 | 5 | 4 | 5 | 4 | 4 | 4 | 4 | 5 | **91.6** | radi odmah | \`done\` |
| 8 | The Corpse Put on Trial | 5 | 5 | 5 | 5 | 3 | 4 | 5 | 3 | 4 | 5 | **89.5** | radi odmah | \`scored\` |

| Regija | Epizoda | Epoha |
|---|---|---|
| Sever | \`#26 tyr-and-fenrir\` | Mit |

#### #26 — The God Who Lost His Hand to a Wolf

\`status: done\` · **91.6** · radi odmah · \`episodes/tyr-and-fenrir\`

#### #8 — The Corpse Put on Trial

\`status: scored\` · **89.5**

## Drugo

\`episodes/stray\`
`;
  const ideas = parseIdeas(text);
  assert.deepEqual([...ideas.keys()], ['tyr-and-fenrir']);
  const t = ideas.get('tyr-and-fenrir');
  assert.equal(t.n, 26);
  assert.equal(t.total, 91.6);
  assert.deepEqual(t.m, [5, 5, 5, 4, 5, 4, 4, 4, 4, 5]);
});

test('parseIdeas: pravi docs/ideas.md daje ocene za objavljene epizode', () => {
  const ideas = parseIdeas(fs.readFileSync(path.join(ROOT, 'docs', 'ideas.md'), 'utf8'));
  assert.equal(ideas.get('el-dorado')?.n, 34);
  assert.equal(ideas.get('el-dorado')?.m.length, 10);
  assert.ok(ideas.size >= 10, `samo ${ideas.size} epizoda sa ocenom — format ideas.md se promenio?`);
});

// ---------------------------------------------------------------- računica

test('viewsAt: tačno, između dva snimka, ne preko velikog razmaka, ne van istorije', () => {
  const h = [{ age: 3, views: 30 }, { age: 10, views: 100 }, { age: 40, views: 400 }];
  assert.equal(MAX_GAP_DAYS, 7);
  assert.equal(viewsAt(h, 7), 70);
  assert.equal(viewsAt(h, 10), 100);
  assert.equal(viewsAt(h, 28), null, '10 -> 40 je 30 dana razmaka: nije merenje');
  assert.equal(viewsAt(h, 2), null, 'pre prvog snimka nema oslonca (tačka objave se ne koristi)');
  assert.equal(viewsAt(h, 60), null);
  assert.equal(viewsAt([], 7), null);
});

test('viewHistory: starost iz vremena snimka i objave, bez videa koji fali', () => {
  const s1 = snap('2026-11-08', [vid('a', { views: 50 })]);
  const s2 = snap('2026-11-15', [vid('a', { views: 90 }), vid('b')]);
  assert.deepEqual(viewHistory([s1, s2], 'a'), [{ age: 7, views: 50 }, { age: 14, views: 90 }]);
  assert.deepEqual(viewHistory([s1], 'b'), []);
});

test('ranks i spearman: izjednačenja, savršen smer, premalo podataka', () => {
  assert.deepEqual(ranks([10, 20, 20, 30]), [1, 2.5, 2.5, 4]);
  assert.equal(spearman([1, 2, 3, 4], [10, 20, 30, 40]).rho, 1);
  assert.equal(spearman([1, 2, 3, 4], [40, 30, 20, 10]).rho, -1);
  assert.deepEqual(spearman([1, 2, null, 4], [1, 2, 3, null]), { rho: null, n: 2 });
  assert.equal(spearman([3, 3, 3], [1, 2, 3]).rho, null, 'bez rasipanja nema korelacije');
  assert.equal(spearman([1, 2, 3, 4, 5], [1, 3, 2, 5, 4]).rho.toFixed(1), '0.8');
});

test('fmtInt i fmtDec: srpsko grupisanje, crtica za nepoznato', () => {
  assert.equal(fmtInt(1234567), '1.234.567');
  assert.equal(fmtInt(999), '999');
  assert.equal(fmtInt(-1500), '-1.500');
  assert.equal(fmtInt(null), '—');
  assert.equal(fmtDec(3.456), '3,5');
  assert.equal(fmtDec(0.4567, 2), '0,46');
  assert.equal(fmtDec(NaN), '—');
});

// ---------------------------------------------------------------- izveštaj

test('videoRows: Δ prema prethodnom snimku, pregledi po danu, d7, poredak po /dan', () => {
  const s1 = snap('2026-11-05', [vid('a', { views: 40 }), vid('b', { views: 10, published_at: '2026-11-04T12:00:00Z' })]);
  const s2 = snap('2026-11-11', [vid('a', { views: 100 }), vid('b', { views: 77, published_at: '2026-11-04T12:00:00Z' })]);
  const rows = videoRows([s1, s2]);
  assert.deepEqual(rows.map((r) => r.id), ['b', 'a'], 'b: 77/7 = 11 na dan > a: 100/10 = 10 na dan');
  const a = rows.find((r) => r.id === 'a');
  assert.equal(a.delta, 60);
  assert.equal(a.age, 10);
  assert.equal(a.perDay, 10);
  assert.equal(a.at[7], 70, 'd7 između snimka u 4. i 10. danu');
  assert.equal(a.likesPer1k, 100);
  assert.equal(rows.find((r) => r.id === 'b').at[7], 77, 'snimak tačno u 7. danu');
});

test('buildReport: zaglavlje, tabele, upozorenje za mali n, spisak za map.json; isti ulaz = isti izlaz', () => {
  const episodes = [
    episodeInfo({ slug: 'tyr-and-fenrir', episode: { title: 'Tyr' } }),
    episodeInfo({ slug: 'el-dorado', episode: { title: 'El Dorado' } }),
  ];
  const ideas = new Map([
    ['tyr-and-fenrir', { n: 26, title: 'Tyr', m: [5, 5, 5, 4, 5, 4, 4, 4, 4, 5], total: 91.6 }],
    ['el-dorado', { n: 34, title: 'El Dorado', m: [4, 5, 4, 4, 3, 5, 3, 4, 3, 3], total: 79.5 }],
  ]);
  const s1 = snap('2026-11-21', [vid('t', { title: 'Tyr', views: 500 }), vid('e', { title: 'El Dorado', views: 50 })]);
  const s2 = snap('2026-11-28', [
    vid('t', { title: 'Tyr', views: 900 }),
    vid('e', { title: 'El Dorado', views: 80 }),
    vid('u', { title: 'Mystery | video', views: 5 }),
    vid('s', { kind: 'short', title: 'A Short', duration_s: 45, views: 3000 }),
  ], { subscribers: 110 });
  const input = { snapshots: [s1, s2], episodes, ideas, map: { q: 'nema-je' } };
  const r = buildReport(input);
  assert.equal(r, buildReport(input), 'deterministično');
  assert.ok(r.startsWith(REPORT_HEADER));
  assert.match(r, /# Statistika kanala — 2026-11-28/);
  assert.match(r, /110 pretplatnika \(\+10\)/);
  assert.match(r, /\| `tyr-and-fenrir` \| Tyr \| 2026-11-01 \| 27 \| 6:30 \| 900 \| \+400 \|/);
  assert.match(r, /Mystery \\\| video/, 'uspravna crta u naslovu ne lomi tabelu');
  assert.match(r, /## Shortovi[\s\S]*\| A Short \|/);
  assert.match(r, new RegExp(`Samo 2 videa — ispod ${MIN_SIGNAL_N}`));
  assert.match(r, /u snimku 3 duga i 1 Short/);
  assert.match(r, /\| Ukupno \/100 \| — \| 2 \| — \| 0 \|/, 'ρ sa 2 videa se ne računa (treba bar 3)');
  assert.match(r, /Povezano 2 od 3 dugih videa \(naslov 2\)/);
  assert.match(r, /`u` „Mystery \\\| video" \(2026-11-01\) — nije prepoznat/);
  assert.match(r, /map\.json: `q` → `nema-je` — nema takve epizode/);
  assert.ok(r.indexOf('`tyr-and-fenrir`') < r.indexOf('`el-dorado`'), 'veći /dan ide prvi');
});

test('buildReport: bez snimaka kaže šta da se pokrene; prvi snimak najavljuje Δ/d7/d28', () => {
  assert.match(buildReport({ snapshots: [] }), /Nema snimaka — pokreni `node tools\/yt-stats\.mjs`/);
  const r = buildReport({ snapshots: [snap('2026-11-28', [vid('a')])] });
  assert.match(r, /Prvi snimak/);
  assert.match(r, /Nema Shortova u snimku/);
});

test('writeReport: čita episodes/, docs/ideas.md, analytics/ i piše analytics/report.md', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'yt-stats-'));
  try {
    fs.mkdirSync(path.join(root, 'episodes', 'tyr-and-fenrir'), { recursive: true });
    fs.writeFileSync(path.join(root, 'episodes', 'tyr-and-fenrir', 'episode.json'), JSON.stringify({ title: 'Tyr' }));
    fs.mkdirSync(path.join(root, 'episodes', 'no-manifest'));
    fs.mkdirSync(path.join(root, 'analytics', 'snapshots'), { recursive: true });
    fs.writeFileSync(path.join(root, 'analytics', 'snapshots', '2026-11-28.json'), JSON.stringify(snap('2026-11-28', [vid('t', { title: 'Tyr' })])));
    fs.writeFileSync(path.join(root, 'analytics', 'snapshots', 'notes.txt'), 'ignored');
    const { file, report, snapshots } = writeReport(root);
    assert.equal(snapshots.length, 1);
    assert.equal(file, path.join(root, 'analytics', 'report.md'));
    assert.equal(fs.readFileSync(file, 'utf8'), report);
    assert.match(report, /`tyr-and-fenrir`/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- ključ i argumenti

test('loadKey: okruženje pre fajla, BOM i beline se skidaju, bez ključa null', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yt-key-'));
  try {
    const file = path.join(dir, 'key.txt');
    assert.equal(loadKey({ env: {}, file }), null);
    fs.writeFileSync(file, `﻿  ${KEY}\r\n`);
    assert.equal(loadKey({ env: {}, file }), KEY);
    assert.equal(loadKey({ env: { [KEY_ENV]: ' env-key ' }, file }), 'env-key');
    fs.writeFileSync(file, '   ');
    assert.equal(loadKey({ env: {}, file }), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  assert.equal(looksLikeKey(KEY), true);
  assert.equal(looksLikeKey(`${KEY} `), false);
  assert.equal(looksLikeKey('abc'), false);
});

test('localDate: lokalni datum sa vodećim nulama', () => {
  assert.equal(localDate(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

test('parseArgs: zastavice, nepoznat argument, --report ne ide uz mrežu', () => {
  assert.deepEqual(parseArgs([]), {
    comments: false, report: false, checkKey: false, login: false, client: null, analytics: true, help: false, error: null,
  });
  assert.equal(parseArgs(['--comments']).comments, true);
  assert.equal(parseArgs(['--check-key']).checkKey, true);
  assert.equal(parseArgs(['-h']).help, true);
  assert.equal(parseArgs(['--no-analytics']).analytics, false);
  assert.deepEqual([parseArgs(['--login', '--client', 'c.json']).login, parseArgs(['--login', '--client', 'c.json']).client], [true, 'c.json']);
  assert.match(parseArgs(['--views']).error, /nepoznat argument/);
  assert.match(parseArgs(['--report', '--comments']).error, /bez mreže/);
  assert.match(parseArgs(['--login', '--client']).error, /traži putanju/);
  assert.match(parseArgs(['--client', 'c.json']).error, /samo uz --login/);
  assert.match(parseArgs(['--login', '--comments']).error, /zaseban korak/);
});

// ---------------------------------------------------------------- OAuth

const CLIENT = { client_id: 'cid.apps.googleusercontent.com', client_secret: 'GOCSPX-test' };

test('parseClient: samo „Desktop app" (installed); web klijent i tuđ JSON su greška', () => {
  assert.deepEqual(parseClient({ installed: { ...CLIENT, redirect_uris: ['http://localhost'] } }), CLIENT);
  assert.match(parseClient({ web: CLIENT }).error, /Desktop app/);
  assert.match(parseClient({ foo: 1 }).error, /nije OAuth klijent/);
  assert.equal(parseClient({ installed: { client_id: 'x' } }).client_secret, null);
});

test('PKCE: S256 prema RFC 7636 (primer iz standarda), par je slučajan', () => {
  assert.equal(pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  const p = pkcePair(() => Buffer.alloc(32, 7));
  assert.equal(p.challenge, pkceChallenge(p.verifier));
  assert.match(p.verifier, /^[A-Za-z0-9_-]{43}$/);
});

test('authUrl: offline + consent (uvek refresh token), S256, samo analitika', () => {
  const u = new URL(authUrl({ clientId: 'cid', redirectUri: 'http://127.0.0.1:5000', challenge: 'ch', state: 'st' }));
  assert.equal(u.origin + u.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  const p = Object.fromEntries(u.searchParams);
  assert.deepEqual(p, {
    client_id: 'cid', redirect_uri: 'http://127.0.0.1:5000', response_type: 'code', scope: SCOPES.join(' '),
    access_type: 'offline', prompt: 'consent', code_challenge: 'ch', code_challenge_method: 'S256', state: 'st',
  });
  assert.deepEqual(SCOPES, ['https://www.googleapis.com/auth/yt-analytics.readonly']);
});

test('parseCallback: kod, odbijanje, pogrešan state', () => {
  assert.deepEqual(parseCallback('/?state=s&code=abc', 's'), { code: 'abc' });
  assert.match(parseCallback('/?error=access_denied&state=s', 's').error, /odbijena/);
  assert.match(parseCallback('/?state=old&code=abc', 's').error, /state se ne poklapa/);
  assert.match(parseCallback('/?state=s', 's').error, /bez koda/);
});

/** Lažan token endpoint: beleži telo zahteva, vraća `reply(params)`. */
function fakeTokenFetch(reply) {
  const calls = [];
  const f = async (url, opts) => {
    const params = Object.fromEntries(new URLSearchParams(opts.body));
    calls.push({ url: String(url), method: opts.method, params });
    const out = reply(params);
    return { ok: (out.status ?? 200) < 400, status: out.status ?? 200, json: async () => out.body };
  };
  f.calls = calls;
  return f;
}

test('tokenRequest i accessToken: POST telo (ne URL), invalid_grant kaže šta da se uradi', async () => {
  const f = fakeTokenFetch(() => ({ body: { access_token: 'ya29.x', expires_in: 3599 } }));
  assert.equal(await accessToken({ client: CLIENT, token: { refresh_token: '1//r' }, fetch: f }), 'ya29.x');
  assert.equal(f.calls[0].url, 'https://oauth2.googleapis.com/token');
  assert.equal(f.calls[0].method, 'POST');
  assert.deepEqual(f.calls[0].params, { ...CLIENT, refresh_token: '1//r', grant_type: 'refresh_token' });

  const bad = fakeTokenFetch(() => ({ status: 400, body: { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' } }));
  await assert.rejects(accessToken({ client: CLIENT, token: { refresh_token: 'r' }, fetch: bad }), (err) => {
    assert.equal(err.reason, 'invalid_grant');
    assert.match(err.message, /--login/);
    assert.match(err.message, /7 dana/);
    return true;
  });
  assert.match(tokenErrorMessage({ error: 'invalid_client' }), /Desktop app/);
  assert.match(tokenErrorMessage({ error: 'x', error_description: 'y' }), /OAuth: x — y/);
});

test('login: lokalni server prima kod sa Google-a, menja ga za refresh token (PKCE verifier ide u razmenu)', async () => {
  let challenge;
  const f = fakeTokenFetch((p) => {
    assert.equal(p.grant_type, 'authorization_code');
    assert.equal(p.code, 'the-code');
    assert.equal(pkceChallenge(p.code_verifier), challenge, 'verifier odgovara challenge-u iz linka');
    assert.match(p.redirect_uri, /^http:\/\/127\.0\.0\.1:\d+$/);
    return { body: { access_token: 'a', refresh_token: '1//refresh', scope: SCOPES[0] } };
  });
  const tok = await login({
    client: CLIENT,
    fetch: f,
    now: () => new Date('2026-11-28T10:00:00Z'),
    onUrl: (url) => {
      const u = new URL(url);
      challenge = u.searchParams.get('code_challenge');
      const back = `${u.searchParams.get('redirect_uri')}/?state=${u.searchParams.get('state')}&code=the-code`;
      // pregledač prvo traži favicon (404), pa se vraća sa kodom
      fetch(`${u.searchParams.get('redirect_uri')}/favicon.ico`).then(() => fetch(back)).then((r) => r.text()).then((html) => {
        assert.match(html, /Prijava uspela/);
      });
    },
  });
  assert.deepEqual(tok, { refresh_token: '1//refresh', scope: SCOPES[0], obtained_at: '2026-11-28T10:00:00.000Z' });
});

test('login: pogrešan state i istek vremena prekidaju prijavu', async () => {
  await assert.rejects(login({
    client: CLIENT,
    fetch: fakeTokenFetch(() => ({ body: {} })),
    onUrl: (url) => fetch(`${new URL(url).searchParams.get('redirect_uri')}/?state=tudji&code=x`).then((r) => r.text()),
  }), /state se ne poklapa/);
  await assert.rejects(login({ client: CLIENT, fetch: fakeTokenFetch(() => ({ body: {} })), onUrl: () => {}, timeoutMs: 20 }), /5 minuta/);
});

test('loadClient: --client se kopira u stalno mesto; bez njega Downloads (najnoviji); web klijent je greška', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yt-client-'));
  try {
    const store = path.join(dir, 'app', 'yt-oauth-client.json');
    const downloads = path.join(dir, 'Downloads');
    fs.mkdirSync(downloads);
    assert.equal(loadClient({ file: store, downloads }).error, 'nema OAuth klijenta');

    const older = path.join(downloads, 'client_secret_1.apps.googleusercontent.com.json');
    const newer = path.join(downloads, 'client_secret_2.apps.googleusercontent.com.json');
    fs.writeFileSync(older, JSON.stringify({ installed: { client_id: 'old' } }));
    fs.writeFileSync(newer, JSON.stringify({ installed: { client_id: 'new', client_secret: 's' } }));
    fs.utimesSync(older, new Date('2026-01-01'), new Date('2026-01-01'));
    assert.equal(findClientDownload(downloads), newer);

    const r = loadClient({ file: store, downloads });
    assert.deepEqual(r.client, { client_id: 'new', client_secret: 's' });
    assert.equal(r.copied, true);
    assert.equal(fs.existsSync(store), true);
    fs.rmSync(newer);
    assert.equal(loadClient({ file: store, downloads }).client.client_id, 'new', 'posle kopiranja čita sa stalnog mesta');

    if (process.platform !== 'win32') assert.equal(fs.statSync(store).mode & 0o777, 0o600, 'kopija klijenta samo za vlasnika');

    const web = path.join(dir, 'web.json');
    fs.writeFileSync(web, JSON.stringify({ web: { client_id: 'w' } }));
    assert.match(loadClient({ explicit: web, file: path.join(dir, 'other.json') }).error, /Desktop app/);
    const broken = path.join(dir, 'broken.json');
    fs.writeFileSync(broken, '{');
    assert.match(loadClient({ explicit: broken, file: path.join(dir, 'x.json') }).error, /nije ispravan JSON/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('writeSecret: pravi folder, upisuje sadržaj, prepisuje postojeći fajl (0600 van Windows-a)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yt-secret-'));
  try {
    const file = path.join(dir, 'nested', 'token.json');
    writeSecret(file, '{"a":1}');
    fs.chmodSync(file, 0o644);
    writeSecret(file, '{"a":2}');
    assert.equal(fs.readFileSync(file, 'utf8'), '{"a":2}');
    if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- Analytics upiti

const report = (cols, rows) => ({ columnHeaders: cols.map((name) => ({ name })), rows });

test('rowsToObjects i analyticsQuery: Bearer token, kanal po ID-ju, ponavljanje na 429', async () => {
  assert.deepEqual(rowsToObjects(report(['day', 'views'], [['2026-11-01', 5]])), [{ day: '2026-11-01', views: 5 }]);
  assert.deepEqual(rowsToObjects({}), []);
  let n = 0;
  const f = fakeFetch({
    reports: () => (++n === 1 ? { status: 429, body: { error: { errors: [{ reason: 'rateLimitExceeded' }] } } } : { body: report(['views'], [[42]]) }),
  });
  const rows = await analyticsQuery({ startDate: '2026-11-01', endDate: '2026-11-28', metrics: 'views' }, 'ya29.t', { fetch: f, channelId: 'UCtest', retryDelays: [0] });
  assert.deepEqual(rows, [{ views: 42 }]);
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[0].headers.Authorization, 'Bearer ya29.t');
  assert.equal(f.calls[0].url.searchParams.get('ids'), 'channel==UCtest');
  assert.equal(f.calls[0].url.origin + f.calls[0].url.pathname, 'https://youtubeanalytics.googleapis.com/v2/reports');

  const denied = fakeFetch({ reports: () => ({ status: 403, body: { error: { errors: [{ reason: 'forbidden' }], status: 'PERMISSION_DENIED' } } }) });
  await assert.rejects(analyticsQuery({}, 't', { fetch: denied, retryDelays: [] }), (err) => {
    assert.equal(err.status, 403);
    assert.match(err.message, /YouTube Analytics API reports: HTTP 403 \(forbidden\) — prijava ne vidi kanal/);
    return true;
  });
  assert.match(hintFor('accessNotConfigured', 'YouTube Analytics API'), /Library → YouTube Analytics API → Enable/);
  // pravi odgovor Google-a na neispravan token (proba 28. nov 2026): 401, reason authError
  assert.match(apiErrorMessage(401, { error: { code: 401, errors: [{ reason: 'authError' }], status: 'UNAUTHENTICATED' } }, 'reports', 'YouTube Analytics API'),
    /HTTP 401 \(authError\) — Google nije prihvatio prijavu — pokreni node tools\/yt-stats\.mjs --login/);
});

test('mapLimit: čuva redosled, poštuje granicu, prva greška zaustavlja ostale', async () => {
  let active = 0;
  let peak = 0;
  const out = await mapLimit([1, 2, 3, 4, 5], 2, async (x) => {
    active++;
    peak = Math.max(peak, active);
    await new Promise((r) => setTimeout(r, 5));
    active--;
    return x * 10;
  });
  assert.deepEqual(out, [10, 20, 30, 40, 50]);
  assert.equal(peak, 2);
  const seen = [];
  await assert.rejects(mapLimit([1, 2, 3, 4, 5, 6], 1, async (x) => {
    seen.push(x);
    if (x === 2) throw new Error('stop');
  }), /stop/);
  assert.deepEqual(seen, [1, 2]);
  assert.deepEqual(await mapLimit([], 4, async () => 1), []);
});

test('ptDate, daysBetween, addDays: dani po pacifičkom vremenu', () => {
  assert.equal(ptDate('2026-11-20T03:00:00Z'), '2026-11-19', '03:00 UTC je još prethodni dan u Kaliforniji');
  assert.equal(ptDate('2026-11-20T20:00:00Z'), '2026-11-20');
  assert.equal(daysBetween('2026-11-01', '2026-11-28'), 27);
  assert.equal(addDays('2026-11-28', -28), '2026-10-31');
});

/** Lažan Analytics: odgovor po `dimensions` iz upita. */
function fakeAnalytics({ fail = {} } = {}) {
  return fakeFetch({
    reports: (u) => {
      const d = u.searchParams.get('dimensions');
      const video = u.searchParams.get('filters')?.match(/video==([^;]+)/)?.[1];
      if (fail[d]) return fail[d];
      if (d === 'ageGroup,gender') return { body: report(['ageGroup', 'gender', 'viewerPercentage'], [['age25-34', 'male', 60], ['age25-34', 'female', 40]]) };
      if (d === 'country') return { body: report(['country', 'views', 'estimatedMinutesWatched'], [['US', 50, 200]]) };
      if (d === 'day') return { body: report(['day', ...DAILY_METRICS], [['2026-11-01', 10, 20, 1, 0, 0, 2, 0], ['2026-11-02', 30, 60, 0, 1, 1, 1, 1]]) };
      if (d === 'elapsedVideoTimeRatio') return { body: report(['elapsedVideoTimeRatio', 'audienceWatchRatio', 'relativeRetentionPerformance'], [[0.01, 1, 0.5], [0.08, 0.6, 0.5], [0.5, 0.3, 0.5]]) };
      if (d === 'insightTrafficSourceType') {
        return { body: report(['insightTrafficSourceType', 'views', 'estimatedMinutesWatched'], video === 'long1' ? [['YT_SEARCH', 20, 0], ['RELATED_VIDEO', 20, 0]] : [['SHORTS', 40, 0]]) };
      }
      if (d === 'insightTrafficSourceDetail') return { body: report(['insightTrafficSourceDetail', 'views'], [['tyr and fenrir', 15], ['norse myth', 5]]) };
      return { status: 400, body: { error: { message: `neočekivan upit ${d}` } } };
    },
  });
}

test('fetchAnalytics: publika + po videu dnevno, zadržavanje, izvori; pretraga samo kad je ima', async () => {
  const f = fakeAnalytics();
  const videos = [vid('long1', { published_at: '2026-11-01T18:00:00Z' }), vid('short1', { kind: 'short', published_at: '2026-11-01T18:00:00Z' }),
    vid('future', { published_at: '2026-12-30T00:00:00Z' })];
  const seen = [];
  const data = await fetchAnalytics({ videos, token: 't', endDate: '2026-11-28', fetch: f, channelId: 'UCtest', onVideo: (v) => seen.push(v.id) });
  assert.deepEqual(Object.keys(data.videos).sort(), ['long1', 'short1'], 'video iz budućnosti (zakazan) se preskače');
  assert.deepEqual(seen.sort(), ['long1', 'short1']);
  assert.equal(data.audience.start_date, '2026-11-01');
  assert.equal(data.audience.countries[0].country, 'US');
  assert.equal(data.videos.long1.start_date, '2026-11-01');
  assert.equal(data.videos.long1.daily.length, 2);
  assert.equal(data.videos.long1.search[0].insightTrafficSourceDetail, 'tyr and fenrir');
  assert.deepEqual(data.videos.short1.search, [], 'bez YT_SEARCH nema upita za reči');
  assert.equal(data.queries, 2 + 4 + 3);
  assert.deepEqual(data.errors, []);
  const day = f.calls.find((c) => c.url.searchParams.get('dimensions') === 'day').url.searchParams;
  assert.equal(day.get('filters'), 'video==long1');
  assert.equal(day.get('metrics'), DAILY_METRICS.join(','));
  assert.equal(day.get('startDate'), '2026-11-01');

  const file = analyticsFile({ fetchedAt: 'T', endDate: '2026-11-28', channelId: 'UCtest', data });
  assert.deepEqual(Object.keys(file.videos), ['long1', 'short1']);
  assert.equal(file.version, 1);
});

test('fetchAnalytics: greška jednog izveštaja se beleži, greška prijave prekida sve', async () => {
  const partial = await fetchAnalytics({
    videos: [vid('long1')], token: 't', endDate: '2026-11-28', channelId: 'UCtest', retryDelays: [],
    fetch: fakeAnalytics({ fail: { elapsedVideoTimeRatio: { status: 400, body: { error: { message: 'The query is not supported.' } } } } }),
  });
  assert.equal(partial.videos.long1.retention, null);
  assert.ok(partial.videos.long1.daily, 'ostali izveštaji istog videa su pročitani');
  assert.match(partial.errors[0], /long1 zadržavanje: .*The query is not supported/);

  await assert.rejects(fetchAnalytics({
    videos: [vid('long1')], token: 't', endDate: '2026-11-28', channelId: 'UCtest', retryDelays: [],
    fetch: fakeAnalytics({ fail: { 'ageGroup,gender': { status: 403, body: { error: { errors: [{ reason: 'forbidden' }] } } } } }),
  }), /prijava ne vidi kanal/);
});

test('trafficShares, retentionAt, deriveVideo: udeli izvora, zadržavanje u 30. s, d1/d7/d28 sa kašnjenjem', () => {
  const t = trafficShares([{ insightTrafficSourceType: 'YT_SEARCH', views: 25 }, { insightTrafficSourceType: 'RELATED_VIDEO', views: 50 },
    { insightTrafficSourceType: 'PLAYLIST', views: 25 }]);
  assert.deepEqual(t, { search: 0.25, suggested: 0.5, browse: 0, shorts: 0, external: 0, other: 0.25 });
  assert.equal(trafficShares([]), null);
  assert.equal(trafficShares([{ insightTrafficSourceType: 'YT_SEARCH', views: 0 }]), null);

  const curve = [{ elapsedVideoTimeRatio: 0.01, audienceWatchRatio: 1 }, { elapsedVideoTimeRatio: 0.08, audienceWatchRatio: 0.6 },
    { elapsedVideoTimeRatio: 0.5, audienceWatchRatio: 0.3 }];
  assert.equal(retentionAt(curve, 390), 0.6, '30/390 = 0,077 -> tačka 0,08');
  assert.equal(retentionAt(curve, 25), null, 'video kraći od 30 s');
  assert.equal(retentionAt(null, 390), null);

  const daily = Array.from({ length: 40 }, (_, i) => ({ day: addDays('2026-10-01', i), views: 10, estimatedMinutesWatched: 30,
    shares: 1, subscribersGained: 1, subscribersLost: 0 }));
  const rec = { start_date: '2026-10-01', daily, retention: curve, traffic: [{ insightTrafficSourceType: 'SHORTS', views: 10 }], search: [] };
  const a = deriveVideo(rec, { duration_s: 360 }, '2026-11-09');
  assert.equal(a.views, 400);
  assert.equal(a.avgViewS, 180, '1.200 minuta / 400 pregleda = 3 min');
  assert.equal(a.avgViewPct, 50);
  assert.equal(a.subs, 40);
  assert.deepEqual(a.at, { 1: 10, 7: 70, 28: 280 });
  assert.equal(deriveVideo(rec, { duration_s: 360 }, '2026-10-30').at[28], null, `28 + ${ANALYTICS_LAG_DAYS} dana još nije prošlo`);
  assert.equal(deriveVideo({ start_date: '2026-10-01', daily: null }, { duration_s: 360 }, '2026-11-09').views, null, 'pao upit nije nula pregleda');
  assert.equal(deriveVideo(undefined, {}, '2026-11-09'), null);
});

test('buildReport sa Analytics-om: tačni d7/d28, tabele gledanja i izvora, pretraga, publika, greške', () => {
  const days = (n, views) => Array.from({ length: n }, (_, i) => ({ day: addDays('2026-11-01', i), views, estimatedMinutesWatched: views * 2,
    likes: 0, comments: 0, shares: 0, subscribersGained: 1, subscribersLost: 0 }));
  const analytics = {
    version: 1, end_date: '2026-11-28', channel_id: 'UCtest',
    audience: {
      start_date: '2026-11-01',
      age_gender: [{ ageGroup: 'age25-34', gender: 'male', viewerPercentage: 60 }, { ageGroup: 'age25-34', gender: 'female', viewerPercentage: 40 }],
      countries: [{ country: 'US', views: 50, estimatedMinutesWatched: 200 }],
    },
    videos: {
      t: { start_date: '2026-11-01', daily: days(27, 10), retention: [{ elapsedVideoTimeRatio: 0.08, audienceWatchRatio: 0.55 }],
        traffic: [{ insightTrafficSourceType: 'YT_SEARCH', views: 30 }, { insightTrafficSourceType: 'RELATED_VIDEO', views: 70 }],
        search: [{ insightTrafficSourceDetail: 'tyr and fenrir', views: 12 }] },
      s: { start_date: '2026-11-01', daily: days(27, 100), retention: [], traffic: [{ insightTrafficSourceType: 'SHORTS', views: 90 }, { insightTrafficSourceType: 'YT_SEARCH', views: 10 }],
        search: [{ insightTrafficSourceDetail: 'tyr and fenrir', views: 3 }] },
    },
    errors: ['e zadržavanje: The query is not supported.'],
  };
  const snapshots = [snap('2026-11-28', [vid('t', { title: 'Tyr', views: 300 }), vid('e', { title: 'El Dorado' }),
    vid('s', { kind: 'short', title: 'A Short', duration_s: 45, views: 2800 })])];
  const episodes = [episodeInfo({ slug: 'tyr-and-fenrir', episode: { title: 'Tyr' } })];
  const r = buildReport({ snapshots, episodes, analytics });
  assert.equal(r, buildReport({ snapshots, episodes, analytics }), 'deterministično');
  assert.match(r, /YouTube Analytics: pročitano do 2026-11-28/);
  assert.match(r, /\| `tyr-and-fenrir` \| Tyr \| 2026-11-01 \| 27 \| 6:30 \| 300 \| — \| 11,1 \| 70 \| — \|/, 'd7 tačno iz Analytics-a, d28 još ne (27 < 28 + 3)');
  assert.match(r, /## Gledanje i izvori \(YouTube Analytics, do 2026-11-28\)/);
  assert.match(r, /\| `tyr-and-fenrir` \| 270 \| 2:00 \| 31% \| 55% \| 10 \| 70 \| — \| \+27 \| 30% \| 70% \| 0% \| 0% \| 0% \| 0% \|/);
  assert.match(r, /\| El Dorado \| — nema Analytics zapisa \|/);
  assert.match(r, /\| A Short \| 2\.700 \| 2:00 \| 267% \| \+27 \| 90% \| 10% \| 0% \|/, '2 min po pregledu Shorta od 45 s = gledanje ukrug');
  assert.match(r, /\| tyr and fenrir \| 15 \| `tyr-and-fenrir`, A Short \|/);
  assert.match(r, /\| 25-34 \| 40,0% \| 60,0% \| — \| 100,0% \|/);
  assert.match(r, /\| US \| 50 \| 200 \|/);
  assert.match(r, /ρ prema % videa \| n \| ρ prema posle 30 s \| n \|/);
  assert.match(r, /## Analytics: upiti koji nisu uspeli\n\n- e zadržavanje: The query is not supported\./);
});

test('searchTerms: zbir po reči kroz videe, jača reč prva', () => {
  const rows = [
    { match: { slug: 'a' }, a: { search: [{ insightTrafficSourceDetail: 'zeus', views: 5 }, { insightTrafficSourceDetail: 'myth', views: 9 }] } },
    { title: 'B | x', a: { search: [{ insightTrafficSourceDetail: 'zeus', views: 6 }] } },
    { a: null },
  ];
  assert.deepEqual(searchTerms(rows), [
    { term: 'zeus', views: 11, videos: ['`a`', 'B \\| x'] },
    { term: 'myth', views: 9, videos: ['`a`'] },
  ]);
});

test('login: drugi alat zadaje svoje dozvole i ime na stranici povratka (yt-publish, Faza 4)', async () => {
  const FORCE = 'https://www.googleapis.com/auth/youtube.force-ssl';
  let scope;
  let html;
  const f = fakeTokenFetch(() => ({ body: { access_token: 'a', refresh_token: '1//pub' } }));
  const tok = await login({
    client: CLIENT, fetch: f, scopes: [FORCE], title: 'yt-publish',
    now: () => new Date('2026-12-06T10:00:00Z'),
    onUrl: (url) => {
      const u = new URL(url);
      scope = u.searchParams.get('scope');
      fetch(`${u.searchParams.get('redirect_uri')}/?state=${u.searchParams.get('state')}&code=c`).then((r) => r.text()).then((t) => { html = t; });
    },
  });
  assert.equal(scope, FORCE);
  assert.equal(tok.scope, FORCE, 'bez scope u odgovoru važi tražena dozvola, ne SCOPES analitike');
  await new Promise((r) => setTimeout(r, 20));
  assert.match(html, /yt-publish/);
  assert.doesNotMatch(html, /yt-stats/);
});

test('APP_DIR je izvezen: drugi alati drže svoje tajne i stanje pored yt-stats fajlova', () => {
  assert.equal(path.dirname(TOKEN_FILE), APP_DIR);
});

test('login: tekst greške sa povratnog linka se escape-uje u HTML stranici (bezbednosna provera, 7. dec 2026)', async () => {
  let html;
  await assert.rejects(login({
    client: CLIENT, fetch: fakeTokenFetch(() => ({ body: {} })), title: 'yt-<b>x</b>',
    onUrl: (url) => {
      const u = new URL(url);
      const back = `${u.searchParams.get('redirect_uri')}/?state=${u.searchParams.get('state')}&error=${encodeURIComponent('<script>alert(1)</script>')}`;
      fetch(back).then((r) => r.text()).then((t) => { html = t; });
    },
  }), /odbio prijavu/);
  await new Promise((r) => setTimeout(r, 20));
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<b>x<\/b>/);
});
