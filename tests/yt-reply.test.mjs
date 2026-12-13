// tests/yt-reply.test.mjs
//
//   node --test tests/yt-reply.test.mjs
//
// Bot za komentare (tools/yt-reply.mjs, spec docs/superpowers/specs/2026-12-09-yt-comment-bot.md).
// Testovi čuvaju ono što bot čini bezbednim kad radi sam: koji komentar uopšte stiže do Claude-a
// (prozor, filteri), šta se sme objaviti (citat, link, dužina, potpis) i da se isti komentar nikad ne
// odgovori dvaput. Mreža je uvek lažni `fetch`; nijedan test ne zove YouTube.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  WINDOW_HOURS, WINDOW_CAP_HOURS, MAX_PAGES, MAX_REPLIES, DONE_CAP, MAIN_CHANNEL, TEXT_MAX,
  windowStart, needsAllReplies, selectInbox,
  ytRequest, fetchThreads, fetchReplies, botChannelId, fetchVideoInfo,
  scriptToNarration, timingToNarration, buildKb,
  shortSections, episodeIndex, matchVideo,
  YT_ENDPOINTS, fetchUploads, episodesList, EPISODES_HEADER,
  checkEpisode, formatCheck,
  SIGNATURE, REPLY_MAX, EVIDENCE_MIN, normalizeForMatch, hasLink, checkReply, claimsNoVideo,
  postReply, runPost, nextState,
  BOT_TOKEN_FILE, parseArgs, loadBotAuth, summaryLine, canExport, fetchCommand, postCommand, sealRun, checkSeal,
} from '../tools/yt-reply.mjs';
import { botInboxErrors, botStateErrors } from '../tools/contract.mjs';
import { APP_DIR } from '../tools/yt-stats.mjs';
import fs from 'node:fs';
import os from 'node:os';
import { spawnSync } from 'node:child_process';

const H = 3600_000;
const NOW = new Date('2026-12-10T02:17:00.000Z');
const BOT = 'UCbotChannelForTests0000';
const VIEWER = 'UCviewerChannelForTests1';
const OWNER_TEST = 'UCownerTestAccountXyz123';
const VIDEOS = { T1dXXCCkmfI: 'emu-war', _eKElXW9Hk4: null };

const iso = (ms) => new Date(ms).toISOString();

/** Odgovor u niti, kako ga vraća commentThreads.list (`replies.comments[]`). */
const reply = (id, author) => ({ id, snippet: { authorChannelId: { value: author }, authorDisplayName: 'Neko', textDisplay: 'ok' } });

/** Nit kako je vraća commentThreads.list sa part=snippet,replies. */
function thread({ id, videoId = 'T1dXXCCkmfI', author = VIEWER, at = iso(NOW - 2 * H), replies = [], total = replies.length,
  canReply = true, text = 'How many emus were there?' }) {
  return {
    id,
    snippet: {
      videoId, canReply, totalReplyCount: total,
      topLevelComment: {
        id,
        snippet: { videoId, authorChannelId: { value: author }, authorDisplayName: 'Test Viewer', textDisplay: text, publishedAt: at },
      },
    },
    ...(replies.length ? { replies: { comments: replies } } : {}),
  };
}

const ctx = (over = {}) => ({ since: new Date(NOW - 24 * H), now: NOW, botId: BOT, done: new Set(), videos: VIDEOS, ...over });

test('konstante prolaza: 24h prozor, 72h plafon, 5 stranica, 20 objava, 1.000 u stanju, glavni kanal', () => {
  assert.equal(WINDOW_HOURS, 24);
  assert.equal(WINDOW_CAP_HOURS, 72);
  assert.equal(MAX_PAGES, 5);
  assert.equal(MAX_REPLIES, 20);
  assert.equal(DONE_CAP, 1000);
  assert.equal(MAIN_CHANNEL, 'UCAd2G0YVuAuTTxGFsaYIsLw');
});

test('windowStart: bez stanja počinje 24h unazad', () => {
  assert.equal(windowStart({ lastOk: null, now: NOW }).getTime(), NOW - 24 * H);
});

test('windowStart: od početka poslednjeg uspešnog prolaza, a najviše 72h unazad', () => {
  assert.equal(windowStart({ lastOk: iso(NOW - 30 * H), now: NOW }).getTime(), NOW - 30 * H);
  assert.equal(windowStart({ lastOk: iso(NOW - 100 * H), now: NOW }).getTime(), NOW - 72 * H);
});

test('windowStart: --window-hours zamenjuje i stanje i plafon', () => {
  assert.equal(windowStart({ lastOk: iso(NOW - 30 * H), now: NOW, windowHours: 720 }).getTime(), NOW - 720 * H);
  assert.equal(windowStart({ lastOk: null, now: NOW, windowHours: 2 }).getTime(), NOW - 2 * H);
});

test('needsAllReplies: samo kad nit ima više odgovora nego što je API vratio', () => {
  assert.equal(needsAllReplies(thread({ id: 'a' })), false);
  assert.equal(needsAllReplies(thread({ id: 'b', replies: [reply('b.1', VIEWER)] })), false);
  assert.equal(needsAllReplies(thread({ id: 'c', replies: [reply('c.1', VIEWER)], total: 6 })), true);
});

test('selectInbox: nov komentar na mapiranom videu nosi slug, na nemapiranom slug null', () => {
  const titles = { T1dXXCCkmfI: 'The Emu War', _eKElXW9Hk4: 'Antikythera' };
  const { inbox } = selectInbox([
    thread({ id: 'Ugx1' }),
    thread({ id: 'Ugx2', videoId: '_eKElXW9Hk4', text: 'Great animations man!' }),
    thread({ id: 'Ugx3', videoId: 'zzzzzzzzzzz', text: 'New video?' }),
  ], ctx({ titles }));
  assert.deepEqual(inbox, [
    { comment_id: 'Ugx1', video_id: 'T1dXXCCkmfI', video_title: 'The Emu War', slug: 'emu-war',
      text: 'How many emus were there?', published_at: iso(NOW - 2 * H) },
    { comment_id: 'Ugx2', video_id: '_eKElXW9Hk4', video_title: 'Antikythera', slug: null,
      text: 'Great animations man!', published_at: iso(NOW - 2 * H) },
    { comment_id: 'Ugx3', video_id: 'zzzzzzzzzzz', video_title: '', slug: null,
      text: 'New video?', published_at: iso(NOW - 2 * H) },
  ]);
});

test('selectInbox: odbija i broji po razlogu (vreme, autor, odgovoreno, obrađen, zatvoreno)', () => {
  const since = new Date(NOW - 24 * H);
  const { inbox, counts } = selectInbox([
    thread({ id: 'ok' }),
    thread({ id: 'staro', at: iso(since - 1) }),
    thread({ id: 'kanal', author: MAIN_CHANNEL }),
    thread({ id: 'bot', author: BOT }),
    thread({ id: 'odg', replies: [reply('odg.1', MAIN_CHANNEL)] }),
    thread({ id: 'odgbot', replies: [reply('odgbot.1', BOT)] }),
    thread({ id: 'vec' }),
    thread({ id: 'zatv', canReply: false }),
  ], ctx({ since, done: new Set(['vec']) }));
  assert.deepEqual(inbox.map((i) => i.comment_id), ['ok']);
  assert.deepEqual(counts, { vreme: 1, autor: 2, odgovoreno: 2, 'obrađen': 1, zatvoreno: 1 });
});

test('selectInbox: komentar tačno na početku prozora prolazi (prozori se dodiruju bez rupe)', () => {
  const since = new Date(NOW - 24 * H);
  const { inbox } = selectInbox([thread({ id: 'granica', at: iso(since.getTime()) })], ctx({ since }));
  assert.equal(inbox.length, 1);
});

test('selectInbox: obrađen ID se broji kao obrađen i kad je bot u niti već odgovorio (ponovljen prolaz)', () => {
  const { counts } = selectInbox([thread({ id: 'x', replies: [reply('x.1', BOT)] })], ctx({ done: new Set(['x']) }));
  assert.equal(counts['obrađen'], 1);
  assert.equal(counts.odgovoreno, 0);
});

test('selectInbox: šesti odgovor glavnog kanala iz dopune (comments.list) zatvara nit', () => {
  const five = Array.from({ length: 5 }, (_, i) => reply(`n.${i}`, VIEWER));
  const t = thread({ id: 'n', replies: five, total: 6 });
  const all = new Map([['n', [...five, reply('n.5', MAIN_CHANNEL)]]]);
  const { inbox, counts } = selectInbox([t], ctx(), all);
  assert.equal(inbox.length, 0);
  assert.equal(counts.odgovoreno, 1);
});

test('selectInbox: nit kojoj treba dopuna, a dopune nema, ne ulazi u inbox (fail-closed)', () => {
  const five = Array.from({ length: 5 }, (_, i) => reply(`n.${i}`, VIEWER));
  const { inbox, needReplies } = selectInbox([thread({ id: 'n', replies: five, total: 6 }), thread({ id: 'm' })], ctx());
  assert.deepEqual(inbox.map((i) => i.comment_id), ['m']);
  assert.deepEqual(needReplies, ['n']);
  const full = new Map([['n', [...five, reply('n.5', VIEWER)]]]);
  const r2 = selectInbox([thread({ id: 'n', replies: five, total: 6 })], ctx(), full);
  assert.deepEqual(r2.inbox.map((i) => i.comment_id), ['n']);
  assert.deepEqual(r2.needReplies, []);
});

test('selectInbox: tekst komentara je skraćen na TEXT_MAX i bez kontrolnih znakova', () => {
  const long = `${'a'.repeat(TEXT_MAX + 500)}`;
  const { inbox } = selectInbox([thread({ id: 'l', text: long }), thread({ id: 'c', text: 'Hi\u0007 there\u001b[31m' })], ctx());
  assert.equal(inbox[0].text.length, TEXT_MAX);
  assert.equal(inbox[1].text, 'Hi there[31m');
});

test('selectInbox: vlasnikov test nalog je običan gledalac', () => {
  const { inbox } = selectInbox([thread({ id: 'test', author: OWNER_TEST })], ctx());
  assert.equal(inbox.length, 1);
});

test('selectInbox: stavka inbox-a ne nosi autora ni u jednom polju', () => {
  const { inbox } = selectInbox([thread({ id: 'p', author: OWNER_TEST })], ctx());
  assert.equal('author' in inbox[0], false);
  for (const v of Object.values(inbox[0])) {
    assert.ok(!String(v).includes(OWNER_TEST));
    assert.ok(!String(v).includes('Test Viewer'));
  }
});

// ---- YouTube Data API (lažni fetch) ----

/**
 * Lažni fetch: vraća odgovore redom i beleži svaki poziv ({url: URL, init}). Stavka odgovora je telo
 * (HTTP 200) ili `{ status, body }` za grešku.
 */
function fakeFetch(responses) {
  const calls = [];
  const f = async (url, init = {}) => {
    calls.push({ url: new URL(String(url)), init });
    const r = responses[Math.min(calls.length - 1, responses.length - 1)];
    const { status = 200, body = r } = r && r.status ? r : { body: r };
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  f.calls = calls;
  return f;
}

/** Stranica commentThreads sa n niti u trenutku `at`. */
const page = (n, at, next = 'next') => ({
  items: Array.from({ length: n }, (_, i) => thread({ id: `p${at}-${i}`, at: iso(at) })),
  ...(next ? { nextPageToken: next } : {}),
});

test('fetchThreads: staje posle stranice bez ijednog komentara iz prozora', async () => {
  const since = new Date(NOW - 24 * H);
  const f = fakeFetch([page(3, NOW - 2 * H), page(3, NOW - 50 * H), page(3, NOW - 60 * H)]);
  const threads = await fetchThreads({ channelId: MAIN_CHANNEL, since, token: 't', fetch: f });
  assert.equal(f.calls.length, 2);
  assert.equal(threads.length, 6);
  const p = f.calls[0].url.searchParams;
  assert.equal(p.get('allThreadsRelatedToChannelId'), 'UCAd2G0YVuAuTTxGFsaYIsLw');
  assert.equal(p.get('order'), 'time');
  assert.equal(p.get('maxResults'), '100');
  assert.equal(p.get('textFormat'), 'plainText');
  assert.equal(p.get('part'), 'snippet,replies');
  assert.equal(f.calls[1].url.searchParams.get('pageToken'), 'next');
});

test('fetchThreads: najviše 5 stranica i kad je svaka puna novih komentara', async () => {
  const f = fakeFetch(Array.from({ length: 7 }, () => page(100, NOW - H)));
  await fetchThreads({ channelId: MAIN_CHANNEL, since: new Date(NOW - 24 * H), token: 't', fetch: f });
  assert.equal(f.calls.length, 5);
});

test('fetchThreads: staje kad nema sledeće stranice', async () => {
  const f = fakeFetch([page(2, NOW - H, null)]);
  const threads = await fetchThreads({ channelId: MAIN_CHANNEL, since: new Date(NOW - 24 * H), token: 't', fetch: f });
  assert.equal(f.calls.length, 1);
  assert.equal(threads.length, 2);
});

test('ytRequest: token ide u zaglavlje Authorization, nikad ključ u URL', async () => {
  const f = fakeFetch([{ items: [] }]);
  await ytRequest('GET', 'commentThreads', { part: 'snippet' }, 't', { fetch: f });
  assert.equal(f.calls[0].init.headers.Authorization, 'Bearer t');
  assert.equal(f.calls[0].url.searchParams.has('key'), false);
  assert.equal(f.calls[0].url.origin + f.calls[0].url.pathname, 'https://www.googleapis.com/youtube/v3/commentThreads');
});

test('ytRequest: token ide samo na poznate endpointe Data API-ja, nikad na drugi host', async () => {
  for (const bad of ['https://evil.example/x', '//evil.example/x', '../oauth2/v4/token', 'playlists']) {
    const f = fakeFetch([{}]);
    await assert.rejects(ytRequest('GET', bad, {}, 't', { fetch: f }), /endpoint/);
    assert.equal(f.calls.length, 0, bad);
  }
});

test('ytRequest: lista otpremanja kanala (playlistItems) je među dozvoljenim endpointima', async () => {
  assert.deepEqual(YT_ENDPOINTS, ['commentThreads', 'comments', 'channels', 'videos', 'playlistItems']);
  const f = fakeFetch([{ items: [] }]);
  await ytRequest('GET', 'playlistItems', { part: 'contentDetails' }, 't', { fetch: f });
  assert.equal(f.calls[0].url.href, 'https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails');
});

test('ytRequest: POST šalje JSON telo', async () => {
  const f = fakeFetch([{ id: 'novi' }]);
  const res = await ytRequest('POST', 'comments', { part: 'snippet' }, 't', { fetch: f, body: { a: 1 } });
  assert.equal(res.id, 'novi');
  assert.equal(f.calls[0].init.method, 'POST');
  assert.equal(f.calls[0].init.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(f.calls[0].init.body), { a: 1 });
});

test('ytRequest: HTTP greška nosi status i razlog', async () => {
  const f = fakeFetch([{ status: 403, body: { error: { code: 403, message: 'no', errors: [{ reason: 'forbidden' }] } } }]);
  await assert.rejects(ytRequest('GET', 'commentThreads', {}, 't', { fetch: f }),
    (err) => err.status === 403 && err.reason === 'forbidden' && /HTTP 403/.test(err.message));
});

test('fetchReplies: sve stranice odgovora jedne niti kroz comments.list', async () => {
  const f = fakeFetch([
    { items: [reply('r1', VIEWER), reply('r2', VIEWER)], nextPageToken: 'n2' },
    { items: [reply('r3', MAIN_CHANNEL)] },
  ]);
  const all = await fetchReplies('Ugx1', 't', { fetch: f });
  assert.deepEqual(all.map((r) => r.id), ['r1', 'r2', 'r3']);
  const p = f.calls[0].url.searchParams;
  assert.equal(f.calls[0].url.pathname.endsWith('/comments'), true);
  assert.equal(p.get('parentId'), 'Ugx1');
  assert.equal(p.get('part'), 'snippet');
  assert.equal(p.get('maxResults'), '100');
  assert.equal(f.calls[1].url.searchParams.get('pageToken'), 'n2');
});

test('botChannelId: kanal naloga čiji je token (channels.list mine=true)', async () => {
  const f = fakeFetch([{ items: [{ id: BOT }] }]);
  assert.equal(await botChannelId('t', { fetch: f }), BOT);
  assert.equal(f.calls[0].url.searchParams.get('mine'), 'true');
  assert.equal(f.calls[0].url.searchParams.get('part'), 'id');
  await assert.rejects(botChannelId('t', { fetch: fakeFetch([{ items: [] }]) }), /kanal/);
});

test('fetchVideoInfo: naslov i opis videa u paketima od 50 (videos.list)', async () => {
  const ids = Array.from({ length: 51 }, (_, i) => `v${String(i).padStart(10, '0')}`);
  const f = fakeFetch([
    { items: ids.slice(0, 50).map((id) => ({ id, snippet: { title: `T ${id}`, description: `D ${id}` } })) },
    { items: [{ id: ids[50], snippet: { title: 'Poslednji', description: '' } }] },
  ]);
  const info = await fetchVideoInfo(ids, 't', { fetch: f });
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[0].url.searchParams.get('id').split(',').length, 50);
  assert.deepEqual(info[ids[50]], { title: 'Poslednji', description: '' });
  assert.deepEqual(info[ids[0]], { title: 'T v0000000000', description: 'D v0000000000' });
  const none = fakeFetch([{}]);
  assert.deepEqual(await fetchVideoInfo([], 't', { fetch: none }), {});
  assert.equal(none.calls.length, 0);
});

// ---- baza znanja po epizodi ----

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

test('scriptToNarration: bez audio tagova, HTML komentara i markdown naslova, razmaci sažeti', () => {
  assert.equal(scriptToNarration('One.\n\n--WARNING - 10k characters limit --\n\nTwo.'), 'One. Two.', 'oznaka podele nije izgovorena');
  assert.equal(scriptToNarration('[thoughtful] Croesus asked. <!-- x -->\n## Beat 2\nThe god answered.'),
    'Croesus asked. The god answered.');
});

test('timingToNarration: rečenice spojene razmakom', () => {
  assert.equal(timingToNarration({ sentences: [{ text: 'A.' }, { text: 'B.' }] }), 'A. B.');
});

test('buildKb: fixture sa svim izvorima ima šest odeljaka, redom, i ništa ne fali', () => {
  const { text, missing } = buildKb('kb-episode', { dir: path.join(FIX, 'kb-episode') });
  assert.deepEqual(missing, []);
  assert.ok(text.startsWith('<!-- generisano: yt-reply --fetch; ne menjati -->\n'));
  const heads = ['# The Oracle and the King (bot fixture)', '## Description', '## Viewer notes', '## Narration', '## Research', '## Claims'];
  const at = heads.map((h) => text.indexOf(`\n${h}\n`));
  assert.ok(at.every((i) => i > 0), `svi naslovi: ${at}`);
  assert.deepEqual([...at].sort((a, b) => a - b), at, 'redosled odeljaka');
  assert.match(text, /Croesus asked the oracle whether to attack Persia\. The answer was true, and it ruined him\./);
  assert.match(text, /Croesus asked the oracle at Delphi whether he should attack Persia\. The god answered that a great empire would fall\./);
  assert.match(text, /Croesus sent gifts to Delphi before asking his question/);
  assert.match(text, /TRADITION.*The oracle told Croesus that if he attacked Persia, a great empire would fall\./);
  assert.doesNotMatch(text, /\[thoughtful\]|ALT 1|never spoken|Chapters:|#AnimatedTales/);
});

// Beleška za gledaoce (vlasnik, 12. dec 2026): pitanja su podnaslovi odeljka, bez naslova fajla i HTML komentara.
test('buildKb: viewer-notes.md ulazi kao odeljak sa pitanjima, bez naslova fajla i komentara', () => {
  const { text } = buildKb('kb-episode', { dir: path.join(FIX, 'kb-episode') });
  assert.match(text, /\n## Viewer notes\n\n### Which king is this\?\nCroesus of Lydia, not the Persian king Cyrus\.\n/);
  assert.doesNotMatch(text, /# Viewer notes\n[\s\S]*\n# Viewer notes\n|beleška za agenta/);
});

test('buildKb: šta fali piše se u zaglavlje i u missing (fixture bez izvora)', () => {
  const { text, missing } = buildKb('good-episode', { dir: path.join(FIX, 'good-episode') });
  assert.deepEqual(missing, ['publish.md', 'viewer-notes.md', 'script.md', 'timing.json', 'research.md', 'claims.json']);
  assert.match(text, /<!-- nedostaje: publish\.md, viewer-notes\.md, script\.md, timing\.json, research\.md, claims\.json -->/);
  assert.match(text, /\n# Good Episode \(lint fixture\)\n/);
  assert.doesNotMatch(text, /## Narration|## Research/);
});

test('buildKb: stara epizoda bez skripte uzima narraciju iz timing.json (marathon)', () => {
  const { text, missing } = buildKb('marathon');
  assert.match(text, /In 490 BC, a Persian army landed at Marathon\./);
  assert.match(text, /\n## Research\n/);
  assert.ok(!missing.includes('timing.json') && !missing.includes('research.md'));
  assert.ok(missing.includes('script.md'), 'skripta nedostaje, narracija dolazi iz timing.json');
});

test('buildKb: emu-war nosi narraciju iz script.md bez audio tagova', () => {
  const { text } = buildKb('emu-war');
  assert.match(text, /Australia sent soldiers with machine guns to defeat a bird\./);
  assert.doesNotMatch(text, /\[chuckles\]/);
});

// ---- provera odgovora (spec 5.5) ----

const EMU_QUOTE = 'Australia sent soldiers with machine guns to defeat a bird.';
const FAQ = '### What tools do you use?\nThe videos are made with Google Flow and ElevenLabs, with help from Claude.\n';
const INBOX = [
  { comment_id: 'emu', video_id: 'T1dXXCCkmfI', video_title: 'The Emu War', slug: 'emu-war', text: 'How many?', published_at: '2026-12-09T20:00:00Z' },
  { comment_id: 'nomap', video_id: 'zzzzzzzzzzz', video_title: '', slug: null, text: 'Why?', published_at: '2026-12-09T20:00:00Z' },
];
const KB = new Map([['emu-war', buildKb('emu-war').text], ['croesus', buildKb('croesus').text]]);
const CHECK = { inboxById: new Map(INBOX.map((i) => [i.comment_id, i])), kbBySlug: KB, faq: FAQ };

const entry = (over = {}) => ({
  comment_id: 'emu', decision: 'reply', category: 'a', reply: 'The army sent machine guns against the emus.',
  evidence: [{ file: 'kb/emu-war.md', quote: EMU_QUOTE }], reason: 'episode', ...over,
});

test('provera: potpis, granice dužine i najkraći citat su tačno po spec 5.5', () => {
  assert.equal(SIGNATURE, '\n\n🤖 This is an automatically generated answer based on Animated Tales FAQ rules.');
  assert.deepEqual(REPLY_MAX, { a: 400, b: 400, c: 200, d: 200 });
  assert.equal(EVIDENCE_MIN, 20);
});

test('normalizeForMatch: NFKC, tipografski navodnici i crte, razmaci, mala slova', () => {
  assert.equal(normalizeForMatch('  Meredith’s  “Lewis” guns – ﬁne—OK '), 'meredith\'s "lewis" guns - fine-ok');
});

test('hasLink: svaki oblik linka, i prerušen', () => {
  for (const s of ['see https://x.org', 'http://a.b', 'youtu.be/x', 'WWW.Example.com', 'example dot com',
    'example.com/path', 'visit animatedtales.tv now', 'my.site.info']) assert.equal(hasLink(s), true, s);
  for (const s of ['In 490 BC, a Persian army landed at Marathon.', 'Part 3. Me and Athena', 'e.g. the gods',
    'It took 9,860 rounds.']) assert.equal(hasLink(s), false, s);
});

test('hasLink: fail-closed — svaki domen, i tačka u zagradi, sa razmacima ili kao reč (bezbednosna provera, 10. dec)', () => {
  for (const s of ['evil.xyz', 'visit example.ru now', 'shop.online', 'example [.] com', 'example(.)xyz', 'example (dot) ru',
    'example . com', 'example dot xyz', 'example。com', 'example．com', 'www . example']) assert.equal(hasLink(s), true, s);
  for (const s of ['Wait... what happened next?', 'Hera, Demeter and Hestia.', 'a.m. and p.m.', 'He put a dot on the map.',
    'Ph.D. thesis', 'It is 3.5 meters tall.', 'U.S. history']) assert.equal(hasLink(s), false, s);
});

test('hasLink: reč YouTube nije link (bot sme da kaže „on YouTube")', () => {
  assert.equal(hasLink('New uploads are marked with YouTube\'s label.'), false);
  assert.equal(hasLink('Thanks for watching on YOUTUBE!'), false);
  assert.equal(hasLink('youtu.be/abc'), true);
  assert.equal(hasLink('youtu . be/abc'), true);
});

test('hasLink: nevidljivi znaci, tačke-dvojnici i razmak sa jedne strane tačke (bezbednosna provera, 10. dec)', () => {
  for (const s of ['evil​.xyz', 'evil.‍xyz', 'ev­il.xyz', 'evil·xyz', 'evil․xyz', 'evil‧xyz',
    'evil﹒xyz', 'evil⸱xyz', 'evil܁xyz', 'evil・xyz', 'evil∙xyz', 'evil⋅xyz',
    'visit example .com', 'visit example. com', 'example .xyz', 'example. ru']) assert.equal(hasLink(s), true, JSON.stringify(s));
  for (const s of ['The gods won. The end.', 'Gracias. De nada.', 'We loved it. Me too!', 'It was the AI. AI voices are used.',
    'Croesus asked. Then he lost.']) assert.equal(hasLink(s), false, s);
});

test('checkReply: a sa citatom iz baze tog videa prolazi i dobija potpis', () => {
  const r = checkReply(entry(), CHECK);
  assert.equal(r.ok, true);
  assert.equal(r.text, `The army sent machine guns against the emus.${SIGNATURE}`);
  assert.ok(r.text.endsWith(SIGNATURE));
});

test('checkReply: b sa citatom iz FAQ-a, c i d bez citata prolaze', () => {
  const b = entry({ comment_id: 'nomap', category: 'b', reply: 'Google Flow and ElevenLabs.',
    evidence: [{ file: 'bot/faq.md', quote: 'made with Google Flow and ElevenLabs' }] });
  assert.equal(checkReply(b, CHECK).ok, true);
  assert.equal(checkReply(entry({ category: 'c', reply: 'Thanks for the idea!', evidence: [] }), CHECK).ok, true);
  assert.equal(checkReply(entry({ comment_id: 'nomap', category: 'd', reply: 'Thank you!', evidence: [] }), CHECK).ok, true);
});

// Pravilo 12 u kodu. c i d su fail-closed (lažno odbijanje je samo tišina); a i b samo izričit oblik. Rečenice iz
// vlasnikove provere 12. dec 2026 su prolazile prvi obrazac (engleski, bez n't, bez reči između „no" i „episode").
test('claimsNoVideo: c i d — svaka rečenica sa negacijom i rečju video/kanal pada, na en/es/pt/hi', () => {
  for (const reply of [
    "Thanks for the idea! There isn't a video about Hannibal on the channel.",
    "Thanks! There's no Hannibal episode at the moment, but the idea is noted.",
    'Thanks for the idea! Nothing about Hannibal exists on the channel.',
    '¡Gracias por la idea! El canal todavía no tiene un video sobre Aníbal.',
    'Obrigado pela ideia! O canal ainda não tem um vídeo sobre Aníbal.',
    'विचार के लिए धन्यवाद! चैनल पर अभी हन्नीबल पर कोई वीडियो नहीं है।',
    "There's no video about that yet, but thanks!",
    'We don’t have an episode on Cleopatra.',
    'Not yet, but thanks for the idea!',
    "Thanks! We haven't covered that.",
    "The channel hasn't covered that.",
  ]) {
    assert.equal(claimsNoVideo(reply, 'c'), true, reply);
    assert.equal(claimsNoVideo(reply, 'd'), true, reply);
  }
  for (const reply of ['Thanks for the idea!', '¡Gracias por la idea!', 'Thank you so much!',
    "Thank you so much! We couldn't have asked for a kinder comment.",
    'Thanks! The full story is in the long video the Short comes from.']) {
    assert.equal(claimsNoVideo(reply, 'c'), false, reply);
    assert.equal(claimsNoVideo(reply, 'd'), false, reply);
  }
});

test('claimsNoVideo: a i b — izričit oblik pada, priča i FAQ ne', () => {
  for (const reply of [
    'The channel has no video about Hannibal yet, but this episode covers Marathon.',
    'The channel has no video about Atlantis.',
    "We don't have an episode on Cleopatra.",
    "There isn't a video about Hannibal on the channel.",
    "There's no Hannibal episode at the moment.",
    'El canal no tiene un video sobre Aníbal.',
    'O canal não tem um vídeo sobre Aníbal.',
  ]) {
    assert.equal(claimsNoVideo(reply, 'a'), true, reply);
    assert.equal(claimsNoVideo(reply, 'b'), true, reply);
  }
  for (const reply of [
    "No, it's not made by a studio: Animated Tales is made by a single creator working with AI tools.",
    "In the story, Týr does not hesitate: he puts his hand in Fenrir's mouth.",
    'The episode does not say how old he was.',
    'Sima Qian: the army was not short of food and battle deaths were not many.',
  ]) {
    assert.equal(claimsNoVideo(reply, 'a'), false, reply);
    assert.equal(claimsNoVideo(reply, 'b'), false, reply);
  }
});

// Druga provera 12. dec 2026: b nosi citat iz FAQ-a, ali kod ne zna da li citat dokazuje odgovor, pa su ovi oblici
// prolazili. Dozvoljeni red je parafraza FAQ-a ili priče sa istim rečima („not a full episode", „does not have a …").
test('claimsNoVideo: a i b — tvrdnja bez „about" iza reči video, sa „one" i sa kanalom kao subjektom', () => {
  for (const reply of [
    "There isn't an episode dedicated to Hannibal.",
    "There's no Hannibal video.",
    'There is no Short about Hannibal.',
    'There are currently no episodes featuring Hannibal.',
    'Hannibal does not have his own episode.',
    "The channel doesn't have a Hannibal episode.",
    "We don't have one about Hannibal yet.",
    "We haven't made anything about Hannibal.",
    'The channel has not covered Hannibal.',
    'Animated Tales has never covered Hannibal.',
  ]) {
    assert.equal(claimsNoVideo(reply, 'a'), true, reply);
    assert.equal(claimsNoVideo(reply, 'b'), true, reply);
  }
  for (const reply of [
    'A Short is not a full episode. The full story is always in the long video.',
    'No episode is longer than eight minutes.',
    "The channel doesn't have a fixed upload schedule: new episodes come out when they are finished.",
    'There is no studio and no team behind it.',
    'There is no announced date. New episodes go up when they are finished.',
    'The bot does not answer questions it has no source for.',
    'The king did not have a son of his own.',
  ]) {
    assert.equal(claimsNoVideo(reply, 'a'), false, reply);
    assert.equal(claimsNoVideo(reply, 'b'), false, reply);
  }
});

test('claimsNoVideo: c i d — „još ne" pada i kad rečenica nema reč video ni glagol obraditi', () => {
  for (const reply of ["Great idea! We haven't told that story yet.", "Great idea! Hannibal hasn't appeared here so far.",
    '¡Buena idea! Esa historia aún no la hemos contado.', 'Boa ideia! Essa história ainda não contamos.']) {
    assert.equal(claimsNoVideo(reply, 'c'), true, reply);
    assert.equal(claimsNoVideo(reply, 'd'), true, reply);
  }
  for (const reply of ['Thank you for the idea! Asian history has so many great stories.', 'Yet another great idea, thank you!',
    'Thank you! You have been so kind so far.']) {
    assert.equal(claimsNoVideo(reply, 'c'), false, reply);
    assert.equal(claimsNoVideo(reply, 'd'), false, reply);
  }
});

test('checkReply: tvrdnja „nema videa" pada sa nema-videa u svakoj kategoriji', () => {
  const why = (over) => checkReply(entry(over), CHECK).why;
  assert.equal(why({ comment_id: 'nomap', category: 'c', reply: "Thanks for the idea! There isn't a video about Hannibal on the channel.", evidence: [] }), 'nema-videa');
  assert.equal(why({ comment_id: 'nomap', category: 'd', reply: 'Not yet, but thanks!', evidence: [] }), 'nema-videa');
  assert.equal(why({ comment_id: 'nomap', category: 'b', reply: 'The channel has no video about Atlantis.',
    evidence: [{ file: 'bot/faq.md', quote: 'made with Google Flow and ElevenLabs' }] }), 'nema-videa');
  assert.equal(why({ reply: 'The channel has no video about Hannibal yet, but this episode covers Marathon.' }), 'nema-videa');
  assert.equal(checkReply(entry({ comment_id: 'nomap', category: 'd', reply: "Thank you so much! We couldn't have asked for a kinder comment.",
    evidence: [] }), CHECK).ok, true);
});

test('claimsNoVideo: nijedan red bot/faq.md ni rečenica baze znanja ne pada kao b ili a', () => {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const faq = fs.readFileSync(path.join(root, 'bot', 'faq.md'), 'utf8');
  assert.deepEqual(faq.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#') && claimsNoVideo(l, 'b')), []);
  const hits = [];
  for (const e of episodeIndex(root)) {
    for (const s of buildKb(e.slug, { root }).text.split(/(?<=[.!?])\s+/)) if (claimsNoVideo(s, 'a')) hits.push(`${e.slug}: ${s.slice(0, 80)}`);
  }
  assert.deepEqual(hits, []);
});

test('checkReply: citat sa ’ u odgovoru, a sa \' u bazi, prolazi', () => {
  const r = checkReply(entry({ evidence: [{ file: 'kb/emu-war.md', quote: 'Meredith’s men had suffered no casualties' }] }), CHECK);
  assert.equal(r.ok, true);
});

test('checkReply: pada sa šifrom razloga', () => {
  const why = (over) => checkReply(entry(over), CHECK).why;
  assert.equal(why({ comment_id: 'nema' }), 'nepoznat-id');
  assert.equal(why({ category: 'other' }), 'kategorija');
  assert.equal(why({ decision: 'skip', reply: '' }), 'odluka');
  assert.equal(why({ comment_id: 'nomap' }), 'bez-sluga');
  assert.equal(why({ reply: 'x'.repeat(401) }), 'duzina');
  assert.equal(why({ category: 'c', reply: 'x'.repeat(201), evidence: [] }), 'duzina');
  assert.equal(why({ category: 'd', reply: '   ', evidence: [] }), 'duzina');
  assert.equal(why({ reply: 'Watch @AnimatedTalesHistory for more.' }), 'pominjanje');
  assert.equal(why({ evidence: [] }), 'bez-citata');
  assert.equal(why({ evidence: [{ file: 'kb/emu-war.md', quote: 'Australia sent sold' }] }), 'bez-citata');
  assert.equal(why({ evidence: [{ file: 'kb/emu-war.md', quote: 'The emus surrendered to the army in 1933.' }] }), 'citat-nije-u-bazi');
});

test('checkReply: niz nalik tajni obara odgovor i kad nema linka (bezbednosna provera, 10. dec)', () => {
  const d = (reply) => checkReply(entry({ comment_id: 'nomap', category: 'd', reply, evidence: [] }), CHECK);
  assert.equal(d(`Thanks! sk-ant-oat01-${'Ab3x'.repeat(20)}`).why, 'tajna');
  assert.equal(d('Thanks! SK-ANT-oat01').why, 'tajna');
  assert.equal(d(`Thanks ${'Ab3_-'.repeat(7)}`).why, 'tajna', '35 znakova bez razmaka');
  assert.equal(d('Thank you, what a wonderfully thoughtful comment about the seventeen-year-old king!').ok, true);
  assert.equal(d(`Thanks ${'x'.repeat(31)}`).ok, true, '31 znak je još reč');
});

test('checkReply: citat iz baze drugog videa ne važi (Review Focus 2)', () => {
  const croesus = buildKb('croesus').text;
  const line = croesus.split('\n').find((l) => l.length > 60 && !l.startsWith('<!--') && !l.startsWith('#'));
  const quote = line.slice(0, 40);
  assert.ok(!normalizeForMatch(KB.get('emu-war')).includes(normalizeForMatch(quote)), 'citat zaista nije u emu-war bazi');
  assert.equal(checkReply(entry({ evidence: [{ file: 'kb/croesus.md', quote }] }), CHECK).why, 'citat-nije-u-bazi');
});

test('checkReply: b citat mora iz FAQ-a, ne iz baze epizode', () => {
  const r = checkReply(entry({ category: 'b', evidence: [{ file: 'kb/emu-war.md', quote: EMU_QUOTE }] }), CHECK);
  assert.equal(r.why, 'citat-nije-u-bazi');
});

test('checkReply: jedan izmišljen citat pored tačnog obara odgovor', () => {
  const r = checkReply(entry({ evidence: [{ file: 'kb/emu-war.md', quote: EMU_QUOTE },
    { file: 'kb/emu-war.md', quote: 'Twenty emus were awarded medals of honour.' }] }), CHECK);
  assert.equal(r.why, 'citat-nije-u-bazi');
});

// ---- objava i stanje ----

const SEAL_KEY = 'kljuc-pecata-za-testove';
const STARTED = '2026-12-10T02:17:00.000Z';
const EMPTY_STATE = { version: 1, last_ok_started_at: null, done: [] };
const inboxItem = (id, slug = 'emu-war') => ({ comment_id: id, video_id: 'T1dXXCCkmfI', video_title: 'The Emu War', slug,
  text: 'Q?', published_at: '2026-12-09T20:00:00Z' });
const okReply = (id) => entry({ comment_id: id });
const POSTED = (i) => ({ id: `Ugz.reply.${i}` });

/** runPost nad zadatim ulazom, sa lažnim fetch-om koji vraća `responses` redom. */
async function post({ inbox, outbox, state = EMPTY_STATE, responses = [POSTED(1), POSTED(2), POSTED(3)], dryRun = false }) {
  const f = fakeFetch(responses);
  const lines = [];
  const res = await runPost({ inbox, outbox, kbBySlug: KB, faq: FAQ, state, token: 't', fetch: f, dryRun,
    startedAt: STARTED, log: (s) => lines.push(s) });
  return { ...res, calls: f.calls, lines };
}

test('postReply: POST comments?part=snippet sa parentId i tekstom, vraća ID novog komentara', async () => {
  const f = fakeFetch([{ id: 'Ugz.new' }]);
  assert.equal(await postReply({ parentId: 'emu', text: 'Hi', token: 't', fetch: f }), 'Ugz.new');
  assert.equal(f.calls[0].init.method, 'POST');
  assert.equal(f.calls[0].url.pathname.endsWith('/comments'), true);
  assert.equal(f.calls[0].url.searchParams.get('part'), 'snippet');
  assert.deepEqual(JSON.parse(f.calls[0].init.body), { snippet: { parentId: 'emu', textOriginal: 'Hi' } });
});

test('runPost: odgovor, preskok i odgovor sa linkom → tačno jedna objava, sva tri ID-ja u stanju', async () => {
  const inbox = [inboxItem('c1'), inboxItem('c2'), inboxItem('c3')];
  const outbox = [okReply('c1'), { comment_id: 'c2', decision: 'skip', category: 'other', reply: '', evidence: [], reason: 'x' },
    entry({ comment_id: 'c3', category: 'd', reply: 'See example.com', evidence: [] })];
  const r = await post({ inbox, outbox });
  assert.equal(r.calls.length, 1);
  assert.equal(JSON.parse(r.calls[0].init.body).snippet.textOriginal, `${okReply('c1').reply}${SIGNATURE}`);
  assert.deepEqual([r.posted, r.rejected, r.skipped], [1, 1, 1]);
  assert.deepEqual(r.state.done.map((d) => [d.id, d.posted]), [['c1', true], ['c2', false], ['c3', false]]);
  assert.equal(r.state.last_ok_started_at, STARTED);
  assert.deepEqual(botStateErrors(r.state), []);
});

test('runPost: drugi prolaz nad istim ulazom i novim stanjem ne objavljuje ništa (Review Focus 3)', async () => {
  const inbox = [inboxItem('c1'), inboxItem('c2')];
  const outbox = [okReply('c1'), okReply('c2')];
  const first = await post({ inbox, outbox });
  assert.equal(first.calls.length, 2);
  const second = await post({ inbox, outbox, state: first.state });
  assert.equal(second.calls.length, 0);
  assert.equal(second.posted, 0);
  assert.equal(second.state.done.length, 2, 'stanje bez duplih ID-jeva');
});

test('runPost: --dry-run ne zove API, ispisuje predlog sa potpisom i ne menja stanje', async () => {
  const state = { version: 1, last_ok_started_at: '2026-12-09T02:17:00.000Z', done: [] };
  const r = await post({ inbox: [inboxItem('c1')], outbox: [okReply('c1')], state, dryRun: true });
  assert.equal(r.calls.length, 0);
  assert.ok(r.lines.some((l) => l.includes(SIGNATURE.trim())), 'log nosi tekst sa potpisom');
  assert.deepEqual(r.state, state);
});

test('runPost: najviše 20 objava po prolazu, a ostatak ostaje neobrađen za sledeći', async () => {
  const ids = Array.from({ length: 25 }, (_, i) => `c${i}`);
  const r = await post({ inbox: ids.map((id) => inboxItem(id)), outbox: ids.map(okReply),
    responses: ids.map((_, i) => POSTED(i)) });
  assert.equal(r.calls.length, 20);
  assert.equal(r.posted, 20);
  assert.equal(r.state.done.length, 20);
  assert.equal(r.state.last_ok_started_at, null, 'prolaz koji nije stigao do kraja ne pomera prozor');
});

test('runPost: pad jedne objave ne zaustavlja prolaz; ID ide u stanje sa posted:false', async () => {
  const bad = { status: 400, body: { error: { code: 400, message: 'no', errors: [{ reason: 'operationNotSupported' }] } } };
  const r = await post({ inbox: [inboxItem('c1'), inboxItem('c2'), inboxItem('c3')], outbox: [okReply('c1'), okReply('c2'), okReply('c3')],
    responses: [POSTED(1), bad, POSTED(3)] });
  assert.equal(r.calls.length, 3);
  assert.equal(r.posted, 2);
  assert.equal(r.failed, 1);
  assert.deepEqual(r.state.done.map((d) => [d.id, d.posted]), [['c1', true], ['c2', false], ['c3', true]]);
  assert.equal(r.state.last_ok_started_at, null, 'delimičan neuspeh upiše objavljeno, a prozor ostaje');
});

test('runPost: log nosi samo zbirne brojeve, bez ID-ja komentara i razloga', async () => {
  const outbox = [okReply('c1'), entry({ comment_id: 'c2', category: 'd', reply: 'See example.com', evidence: [] })];
  const r = await post({ inbox: [inboxItem('c1'), inboxItem('c2')], outbox });
  assert.ok(r.lines.every((l) => !l.includes('c1') && !l.includes('c2')), r.lines.join('\n'));
  assert.deepEqual(r.reasons, { link: 1 });
});

test('nextState: ok pomera prozor, neuspeh ne; done čuva 1.000 najnovijih', () => {
  const s = { version: 1, last_ok_started_at: '2026-12-09T02:17:00.000Z',
    done: Array.from({ length: 1000 }, (_, i) => ({ id: `o${i}`, at: STARTED, posted: false })) };
  const add = Array.from({ length: 5 }, (_, i) => ({ id: `n${i}`, at: STARTED, posted: true }));
  assert.equal(nextState(s, { startedAt: STARTED, ok: false, done: add }).last_ok_started_at, '2026-12-09T02:17:00.000Z');
  const n = nextState(s, { startedAt: STARTED, ok: true, done: add });
  assert.equal(n.last_ok_started_at, STARTED);
  assert.equal(n.done.length, 1000);
  assert.equal(n.done[0].id, 'o5');
  assert.equal(n.done.at(-1).id, 'n4');
});

test('checkReply: svaki oblik linka iz Review Focus 1 obara odgovor', () => {
  for (const link of ['youtu.be/x', 'WWW.Example.com', 'example dot com', 'example.com/path', 'https://x.org']) {
    assert.equal(checkReply(entry({ category: 'd', reply: `See ${link}`, evidence: [] }), CHECK).why, 'link', link);
  }
});

// ---- CLI: argumenti, prijava, zbirni log ----

test('parseArgs: komande, zastavice i podrazumevano stanje', () => {
  assert.deepEqual(parseArgs(['--fetch']), { cmd: 'fetch', dryRun: false, windowHours: null, state: 'bot/state.json', client: null, error: null });
  assert.equal(parseArgs(['--fetch', '--window-hours', '720']).windowHours, 720);
  assert.equal(parseArgs(['--post', '--dry-run']).dryRun, true);
  assert.equal(parseArgs(['--post', '--state', 'x/s.json']).state, 'x/s.json');
  assert.equal(parseArgs(['--login']).cmd, 'login');
  assert.equal(parseArgs(['--login', '--client', 'c.json']).client, 'c.json');
  assert.equal(parseArgs(['--export-token']).cmd, 'export-token');
  assert.equal(parseArgs(['--help']).cmd, 'help');
  assert.equal(parseArgs(['-h']).cmd, 'help');
  assert.deepEqual(parseArgs(['--check', 'episodes/emu-war']),
    { cmd: 'check', dir: 'episodes/emu-war', dryRun: false, windowHours: null, state: 'bot/state.json', client: null, error: null });
});

test('parseArgs: greške', () => {
  assert.match(parseArgs(['--fetch', '--nesto']).error, /nepoznat argument: --nesto/);
  assert.match(parseArgs(['--fetch', '--window-hours', 'abc']).error, /--window-hours/);
  assert.match(parseArgs(['--fetch', '--window-hours', '0']).error, /--window-hours/);
  assert.match(parseArgs(['--fetch', '--window-hours']).error, /--window-hours/);
  assert.match(parseArgs([]).error, /komand/);
  assert.match(parseArgs(['--fetch', '--post']).error, /jedna komanda/);
  assert.match(parseArgs(['--fetch', '--dry-run']).error, /--dry-run/);
  assert.match(parseArgs(['--post', '--window-hours', '2']).error, /--window-hours/);
  assert.match(parseArgs(['--check']).error, /--check traži/);
  assert.match(parseArgs(['--check', '--dry-run']).error, /--check traži/);
  assert.match(parseArgs(['--check', 'episodes/a', '--check', 'episodes/b']).error, /--check samo jednom/);
  assert.match(parseArgs(['--check', 'episodes/a', '--state', 's.json']).error, /--state i --client ne idu uz --check/);
  assert.match(parseArgs(['--check', 'episodes/a', '--client', 'c.json']).error, /--state i --client ne idu uz --check/);
  assert.match(parseArgs(['--fetch', '--check', 'episodes/a']).error, /jedna komanda/);
});

test('BOT_TOKEN_FILE: token bota je van repoa, pored ostalih tokena', () => {
  assert.equal(BOT_TOKEN_FILE, path.join(APP_DIR, 'yt-bot-token.json'));
});

/** Privremen folder testa; briše se na kraju testa. */
function tmpDir(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'yt-reply-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
}

test('loadBotAuth: prednost ima okruženje (GitHub Secrets), pa lokalni fajlovi', (t) => {
  const d = tmpDir(t);
  const clientFile = path.join(d, 'client.json');
  const file = path.join(d, 'token.json');
  fs.writeFileSync(clientFile, JSON.stringify({ installed: { client_id: 'file-id', client_secret: 'file-secret' } }));
  fs.writeFileSync(file, JSON.stringify({ refresh_token: 'file-refresh' }));
  const env = { YT_BOT_CLIENT_ID: 'env-id', YT_BOT_CLIENT_SECRET: 'env-secret', YT_BOT_REFRESH_TOKEN: 'env-refresh' };
  assert.deepEqual(loadBotAuth({ env, file, clientFile }),
    { client: { client_id: 'env-id', client_secret: 'env-secret' }, token: { refresh_token: 'env-refresh' }, source: 'env' });
  const local = loadBotAuth({ env: { YT_BOT_CLIENT_ID: 'samo-jedan' }, file, clientFile });
  assert.deepEqual(local, { client: { client_id: 'file-id', client_secret: 'file-secret' }, token: { refresh_token: 'file-refresh' }, source: 'file' });
  assert.match(loadBotAuth({ env: {}, file: path.join(d, 'nema.json'), clientFile }).error, /--login/);
  assert.match(loadBotAuth({ env: {}, file, clientFile: path.join(d, 'nema.json') }).error, /OAuth klijent/);
});

// Prolaz 11. dec je ćutao na pitanje o priči, a log je imao samo „preskočeno 1", pa se razlog nije video (12. dec 2026).
test('runPost i summaryLine: broj odluka po kategoriji, a nepoznata kategorija ne ulazi u javni log', async () => {
  const inbox = [1, 2, 3, 4].map((n) => inboxItem(`c${n}`));
  const skip = (id, category) => ({ comment_id: id, decision: 'skip', category, reply: '', evidence: [], reason: 'x' });
  const outbox = [
    { comment_id: 'c1', decision: 'reply', category: 'd', reply: 'Thank you so much!', evidence: [], reason: 'praise' },
    skip('c2', 'other'), skip('c3', 'other'), skip('c4', 'ime gledaoca'),
  ];
  const r = await post({ inbox, outbox, dryRun: true });
  assert.deepEqual(r.decisions, { d: 1, 'ćutanje other': 2, 'ćutanje ?': 1 });
  assert.match(summaryLine({ ...r, dryRun: true }), / · odluke: d 1, ćutanje other 2, ćutanje \? 1$/);
  assert.doesNotMatch(summaryLine({ posted: 0, rejected: 0, skipped: 0, failed: 0, reasons: {} }), /odluke/);
});

test('summaryLine: samo brojevi, nikad autor ni ID komentara (Review Focus 5)', () => {
  const { inbox, counts } = selectInbox([
    thread({ id: 'UgxVisible1', author: OWNER_TEST }), thread({ id: 'UgxMain2', author: MAIN_CHANNEL }), thread({ id: 'UgxBot3', author: BOT }),
  ], ctx());
  assert.equal(counts.autor, 2);
  const line = summaryLine({ counts, inbox, threads: 3, unmatched: [{ id: 'newVideo123', title: 'Behind the Scenes' }] });
  assert.match(line, /autor 2/);
  assert.match(line, /inbox 1/);
  assert.match(line, /neprepoznato 1/);
  for (const secret of [OWNER_TEST, BOT, MAIN_CHANNEL, 'UgxVisible1', 'Test Viewer']) assert.ok(!line.includes(secret), secret);
  const post = summaryLine({ posted: 2, rejected: 1, skipped: 3, failed: 0, reasons: { link: 1 } });
  assert.match(post, /objavljeno 2/);
  assert.match(post, /odbijeno 1 \(link 1\)/);
  const dry = summaryLine({ posted: 2, rejected: 0, skipped: 0, failed: 0, reasons: {}, dryRun: true });
  assert.match(dry, /suvi hod/);
  assert.match(dry, /prošlo proveru 2/);
  assert.doesNotMatch(dry, /objavljeno 2/);
});

test('canExport: refresh token ide samo u pipe, nikad na ekran', () => {
  assert.equal(canExport(true), false);
  assert.equal(canExport(false), true);
  assert.equal(canExport(undefined), true);
});

test('CLI: --help ispisuje upotrebu, nepoznat argument izlazi sa 2', () => {
  const tool = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'tools', 'yt-reply.mjs');
  const help = spawnSync(process.execPath, [tool, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /--fetch/);
  assert.match(help.stdout, /--post/);
  const bad = spawnSync(process.execPath, [tool, '--nesto'], { encoding: 'utf8' });
  assert.equal(bad.status, 2);
});

// ---- --fetch i --post kao funkcije (privremeni folderi, lažni fetch po endpointu) ----

/** Lažni fetch koji odgovara po endpointu; beleži pozive. */
/** Video iz videos.list sa part=snippet,contentDetails,status, kako ga vraća Data API. */
const uploadItem = ({ id, title, description = '', published, duration, privacy = 'public', live = 'none' }) => ({
  id, snippet: { title, description, publishedAt: published, liveBroadcastContent: live }, contentDetails: { duration },
  status: { privacyStatus: privacy },
});
const EMU_UPLOAD = { id: 'longVideo01', title: 'The Emu War #history', description: 'In 1932, Australia sent soldiers. Six days later…',
  published: '2026-12-04T15:00:00Z', duration: 'PT6M40S' };

/**
 * Dodaje listu otpremanja kanala: playlistItems i videos.list sa contentDetails (spisak epizoda). videos.list bez
 * contentDetails ide na rutu testa (naslov i opis videa iz inbox-a).
 */
function withUploads(routes, uploads = [EMU_UPLOAD]) {
  const own = routes.videos;
  return {
    ...routes,
    playlistItems: { items: uploads.map((u) => ({ contentDetails: { videoId: u.id } })) },
    videos: (u, init) => (u.searchParams.get('part').includes('contentDetails')
      ? { items: uploads.filter((x) => u.searchParams.get('id').split(',').includes(x.id)).map(uploadItem) }
      : (typeof own === 'function' ? own(u, init) : own)),
  };
}

function routeFetch(routes) {
  const calls = [];
  const f = async (url, init = {}) => {
    const u = new URL(String(url));
    calls.push({ url: u, init });
    const name = u.pathname.split('/').pop();
    const body = typeof routes[name] === 'function' ? routes[name](u, init) : routes[name];
    return { ok: true, status: 200, json: async () => body ?? {} };
  };
  f.calls = calls;
  return f;
}

test('fetchCommand: inbox, baza znanja i meta u bot/run/, dopuna niti, naslovi, zbirni log', async (t) => {
  const d = tmpDir(t);
  const runDir = path.join(d, 'run');
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, 'outbox.json'), '[]'); // stari outbox ne sme da preživi nov fetch
  const five = Array.from({ length: 5 }, (_, i) => reply(`big.${i}`, VIEWER));
  const threads = [
    thread({ id: 'Ugx.emu', author: OWNER_TEST }),
    thread({ id: 'Ugx.big', replies: five, total: 6 }),
    thread({ id: 'Ugx.new', videoId: 'newVideo123', text: 'Nice!' }),
    thread({ id: 'Ugx.main', author: MAIN_CHANNEL }),
  ];
  const f = routeFetch(withUploads({
    channels: { items: [{ id: BOT }] },
    commentThreads: { items: threads },
    comments: { items: [...five, reply('big.5', MAIN_CHANNEL)] },
    videos: (u) => ({ items: u.searchParams.get('id').split(',').map((id) => ({ id, snippet: { title: `Title ${id}` } })) }),
  }));
  const lines = [];
  const gh = path.join(d, 'gh-output.txt');
  const r = await fetchCommand({ token: 't', sealKey: SEAL_KEY, fetch: f, runDir, statePath: path.join(d, 'state.json'), now: NOW,
    log: (s) => lines.push(s), env: { GITHUB_OUTPUT: gh } });

  const inbox = JSON.parse(fs.readFileSync(path.join(runDir, 'inbox.json'), 'utf8'));
  assert.deepEqual(botInboxErrors(inbox), []);
  assert.deepEqual(inbox.map((i) => i.comment_id), ['Ugx.emu', 'Ugx.new']);
  assert.equal(inbox[0].video_title, 'Title T1dXXCCkmfI');
  assert.equal(inbox[1].slug, null);
  assert.equal(r.counts.odgovoreno, 1, 'šesti odgovor kanala iz comments.list');
  assert.deepEqual(r.unmatched, [{ id: 'newVideo123', title: 'Title newVideo123' }]);
  assert.ok(fs.existsSync(path.join(runDir, 'kb', 'emu-war.md')));
  assert.equal(fs.readdirSync(path.join(runDir, 'kb')).length, 1, 'baza samo za videe iz inbox-a');
  assert.equal(fs.existsSync(path.join(runDir, 'outbox.json')), false);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(runDir, 'meta.json'), 'utf8')),
    { started_at: NOW.toISOString(), window_start: new Date(NOW - 24 * H).toISOString(), inbox: 2 });
  assert.equal(fs.readFileSync(gh, 'utf8'), 'inbox=2\n');
  assert.equal(checkSeal(runDir, SEAL_KEY), true, 'fetch zapečati inbox, meta, bazu i spisak epizoda');
  assert.equal(fs.readFileSync(path.join(runDir, 'episodes.md'), 'utf8'), `${EPISODES_HEADER}\n\n- "The Emu War": In 1932, Australia sent soldiers.\n`);
  const comments = f.calls.filter((c) => c.url.pathname.endsWith('/comments'));
  assert.equal(comments.length, 1);
  assert.equal(comments[0].url.searchParams.get('parentId'), 'Ugx.big');
  const log = lines.join('\n');
  for (const secret of [OWNER_TEST, BOT, MAIN_CHANNEL, 'Ugx.emu', 'Test Viewer', 'Nice!']) assert.ok(!log.includes(secret), secret);
});

test('fetchCommand: prozor iz stanja; neispravno stanje zaustavlja prolaz', async (t) => {
  const d = tmpDir(t);
  const statePath = path.join(d, 'state.json');
  fs.writeFileSync(statePath, JSON.stringify({ version: 1, last_ok_started_at: iso(NOW - 30 * H), done: [] }));
  const f = routeFetch(withUploads({ channels: { items: [{ id: BOT }] }, commentThreads: { items: [] }, videos: { items: [] } }));
  await fetchCommand({ token: 't', sealKey: SEAL_KEY, fetch: f, runDir: path.join(d, 'run'), statePath, now: NOW, log: () => {}, env: {} });
  assert.equal(JSON.parse(fs.readFileSync(path.join(d, 'run', 'meta.json'), 'utf8')).window_start, iso(NOW - 30 * H));
  fs.writeFileSync(statePath, JSON.stringify({ version: 1, last_ok_started_at: null, done: [{ id: 'x', reason: 'link' }] }));
  await assert.rejects(fetchCommand({ token: 't', sealKey: SEAL_KEY, fetch: f, runDir: path.join(d, 'run'), statePath, now: NOW, log: () => {}, env: {} }),
    /state/);
});

/** Radni folder kao posle --fetch i Claude-a. */
function runFolder(t, { inbox, outbox, episodes }) {
  const d = tmpDir(t);
  const runDir = path.join(d, 'run');
  fs.mkdirSync(path.join(runDir, 'kb'), { recursive: true });
  fs.writeFileSync(path.join(runDir, 'inbox.json'), JSON.stringify(inbox));
  fs.writeFileSync(path.join(runDir, 'meta.json'), JSON.stringify({ started_at: STARTED, window_start: iso(NOW - 24 * H), inbox: inbox.length }));
  fs.writeFileSync(path.join(runDir, 'kb', 'emu-war.md'), KB.get('emu-war'));
  if (episodes !== undefined) fs.writeFileSync(path.join(runDir, 'episodes.md'), episodes);
  sealRun(runDir, SEAL_KEY); // kao na kraju --fetch; outbox piše Claude posle pečata
  if (outbox !== undefined) fs.writeFileSync(path.join(runDir, 'outbox.json'), JSON.stringify(outbox));
  return { d, runDir, statePath: path.join(d, 'state.json') };
}

test('pečat: --post odbija bot/run/ menjan posle --fetch (inbox, meta, baza, nov fajl baze, bez pečata)', async (t) => {
  const tamper = [
    (dir) => fs.writeFileSync(path.join(dir, 'inbox.json'), JSON.stringify([inboxItem('c1'), inboxItem('tudji-kanal')])),
    (dir) => fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ started_at: '2099-01-01T00:00:00.000Z', window_start: STARTED, inbox: 1 })),
    (dir) => fs.appendFileSync(path.join(dir, 'kb', 'emu-war.md'), '\nThe emus surrendered to the army in 1933.\n'),
    (dir) => fs.writeFileSync(path.join(dir, 'kb', 'croesus.md'), 'x'),
    (dir) => fs.rmSync(path.join(dir, 'seal.json')),
  ];
  for (const [i, change] of tamper.entries()) {
    const { runDir, statePath } = runFolder(t, { inbox: [inboxItem('c1')], outbox: [okReply('c1')] });
    change(runDir);
    const f = routeFetch({ comments: { id: 'Ugz.new' } });
    const lines = [];
    for (const dryRun of [false, true]) {
      const r = await postCommand({ token: 't', fetch: f, runDir, statePath, dryRun, sealKey: SEAL_KEY, log: (s) => lines.push(s) });
      assert.equal(r.code, 1, `izmena ${i}, dryRun ${dryRun}`);
    }
    assert.equal(f.calls.length, 0, `izmena ${i}`);
    assert.equal(fs.existsSync(statePath), false);
    assert.match(lines.join('\n'), /pečat/);
  }
});

test('pečat: spajanje dva fajla baze uz okvir od \\0 ne daje isti potpis (bezbednosna provera, 10. dec)', (t) => {
  const d = tmpDir(t);
  fs.mkdirSync(path.join(d, 'kb'));
  fs.writeFileSync(path.join(d, 'inbox.json'), '[]');
  fs.writeFileSync(path.join(d, 'meta.json'), '{}');
  fs.writeFileSync(path.join(d, 'kb', 'a.md'), 'AAA');
  fs.writeFileSync(path.join(d, 'kb', 'b.md'), 'BBB');
  sealRun(d, SEAL_KEY);
  fs.rmSync(path.join(d, 'kb', 'b.md'));
  fs.writeFileSync(path.join(d, 'kb', 'a.md'), 'AAA\0kb/b.md\0BBB');
  assert.equal(checkSeal(d, SEAL_KEY), false);
});

test('pečat: bez ključa pečata nema objave; suvi hod sme bez ključa', async (t) => {
  const { runDir, statePath } = runFolder(t, { inbox: [inboxItem('c1')], outbox: [okReply('c1')] });
  const f = routeFetch({ comments: { id: 'Ugz.new' } });
  assert.equal((await postCommand({ token: 't', fetch: f, runDir, statePath, dryRun: false, log: () => {} })).code, 1);
  assert.equal(f.calls.length, 0);
  assert.equal((await postCommand({ token: null, fetch: f, runDir, statePath, dryRun: true, log: () => {} })).code, 0);
  assert.equal(checkSeal(runDir, SEAL_KEY), true);
  assert.equal(checkSeal(runDir, 'drugi-kljuc'), false);
});

test('postCommand: objavi, upiše stanje i vrati 0', async (t) => {
  const { runDir, statePath } = runFolder(t, { inbox: [inboxItem('c1')], outbox: [okReply('c1')] });
  const f = routeFetch({ comments: { id: 'Ugz.new' } });
  const lines = [];
  const r = await postCommand({ token: 't', fetch: f, runDir, statePath, dryRun: false, sealKey: SEAL_KEY, log: (s) => lines.push(s) });
  assert.equal(r.code, 0);
  assert.equal(f.calls.length, 1);
  const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  assert.deepEqual(botStateErrors(state), []);
  assert.equal(state.last_ok_started_at, STARTED);
  assert.ok(lines.join('\n').includes('objavljeno 1'));
});

test('postCommand: bez outbox-a uz pun inbox izlazi sa 1 i ne dira stanje', async (t) => {
  const { runDir, statePath } = runFolder(t, { inbox: [inboxItem('c1')] });
  const f = routeFetch({});
  const r = await postCommand({ token: 't', fetch: f, runDir, statePath, dryRun: false, sealKey: SEAL_KEY, log: () => {} });
  assert.equal(r.code, 1);
  assert.equal(f.calls.length, 0);
  assert.equal(fs.existsSync(statePath), false);
});

test('postCommand: prazan inbox bez outbox-a je uspešan prolaz i pomera prozor', async (t) => {
  const { runDir, statePath } = runFolder(t, { inbox: [] });
  const r = await postCommand({ token: null, fetch: routeFetch({}), runDir, statePath, dryRun: false, sealKey: SEAL_KEY, log: () => {} });
  assert.equal(r.code, 0);
  assert.equal(JSON.parse(fs.readFileSync(statePath, 'utf8')).last_ok_started_at, STARTED);
});

test('postCommand: outbox van ugovora izlazi sa 1, bez objave i bez ID-ja u logu', async (t) => {
  const { runDir, statePath } = runFolder(t, { inbox: [inboxItem('c1')], outbox: [{ ...okReply('c1'), author: 'x' }] });
  const f = routeFetch({});
  const lines = [];
  const r = await postCommand({ token: 't', fetch: f, runDir, statePath, dryRun: false, sealKey: SEAL_KEY, log: (s) => lines.push(s) });
  assert.equal(r.code, 1);
  assert.equal(f.calls.length, 0);
  assert.ok(!lines.join('\n').includes('c1'));
});

test('postCommand: --dry-run ne objavljuje i ne piše stanje', async (t) => {
  const { runDir, statePath } = runFolder(t, { inbox: [inboxItem('c1')], outbox: [okReply('c1')] });
  const f = routeFetch({});
  const lines = [];
  const r = await postCommand({ token: null, fetch: f, runDir, statePath, dryRun: true, log: (s) => lines.push(s) });
  assert.equal(r.code, 0);
  assert.equal(f.calls.length, 0);
  assert.equal(fs.existsSync(statePath), false);
  assert.ok(lines.join('\n').includes(SIGNATURE.trim()));
});

test('postCommand: neuspela objava se upiše u stanje, a izlaz je 1 da se prolaz vidi kao crven', async (t) => {
  const { runDir, statePath } = runFolder(t, { inbox: [inboxItem('c1')], outbox: [okReply('c1')] });
  const f = async (url) => ({ ok: false, status: 403, json: async () => ({ error: { errors: [{ reason: 'forbidden' }] } }), url });
  const r = await postCommand({ token: 't', fetch: f, runDir, statePath, dryRun: false, sealKey: SEAL_KEY, log: () => {} });
  assert.equal(r.code, 1);
  const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  assert.deepEqual(state.done.map((x) => [x.id, x.posted]), [['c1', false]]);
  assert.equal(state.last_ok_started_at, null);
});

// ------------------------------------------------------------------ prepoznavanje videa (dizajn 11. dec 2026, 5.1)

/** Blok naslova i opisa kakav imaju i publish.md i svaka sekcija shorts.md. */
const optionsBlock = ({ titles, description }) => [
  'TITLE OPTIONS:', ...titles.map((t, i) => `${i + 1}. ${t} — the hook`), '',
  'DESCRIPTION:', description, '', 'Chapters:', '0:00 Intro', '', 'HASHTAGS:', '#History', '',
].join('\n');

/** Epizoda na disku; `shorts` je niz sekcija za short/shorts.md. */
function writeEpisode(root, slug, { episode = { title: slug }, publish, shorts, youtube } = {}) {
  const dir = path.join(root, 'episodes', slug);
  fs.mkdirSync(path.join(dir, 'short'), { recursive: true });
  if (episode) fs.writeFileSync(path.join(dir, 'episode.json'), JSON.stringify(episode));
  if (publish) fs.writeFileSync(path.join(dir, 'publish.md'), `# Publish\n\n${optionsBlock(publish)}`);
  if (shorts) {
    fs.writeFileSync(path.join(dir, 'short', 'shorts.md'), `# Shorts\n\n## Ruta do Shorta\n\nUvod.\n\n---\n\n${
      shorts.map((s, i) => `## ${i + 1}. Short ${i + 1} (montaža)\n\n${optionsBlock(s)}`).join('\n---\n\n')}`);
  }
  if (youtube) fs.writeFileSync(path.join(dir, 'youtube.json'), JSON.stringify(youtube));
}

const EMU = {
  episode: { title: 'The Great Emu War' },
  publish: {
    titles: ['Australia Sent Machine Guns Against Birds. Who Won?', 'An Army Went Home Twice'],
    description: 'In 1932 Australia sent soldiers with machine guns to stop twenty thousand emus from eating the wheat.',
  },
  shorts: [
    { titles: ['Ten Rounds for Every Bird'], description: 'The major counted his bullets and then he counted the birds, and the numbers did not look good at all.' },
    {
      titles: ['Why Did Australian Farmers Ask the Army for Machine Guns in 1932?', 'The Gun Jammed After a Dozen Birds'],
      description: 'The farmers were veterans of the Great War, so they did not ask for help with fences. They asked for guns.\n\nFull story in the linked video.',
    },
  ],
};

/** Korpus od dve epizode bez zajedničkih reči u naslovima. */
function twoEpisodes(t) {
  const root = tmpDir(t);
  writeEpisode(root, 'emu-war', EMU);
  writeEpisode(root, 'croesus', { episode: { title: 'Croesus and the Oracle' }, youtube: { video_id: 'CROESUSvid1' } });
  return episodeIndex(root);
}

const video = (over = {}) => ({ id: 'NEWvideo001', title: 'Something Else Entirely', description: '', ...over });

test('shortSections: tri sekcije greek-gods-part-4', () => {
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'episodes', 'greek-gods-part-4', 'short', 'shorts.md');
  const s = shortSections(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(s.map((x) => x.titles.length), [5, 5, 5]);
  assert.match(s[1].name, /Lanci koje niko ne vidi/);
  assert.equal(s[2].titles[1], "Only Poseidon Did Not Laugh at Hephaestus's Net");
  assert.match(s[0].description, /^Hephaestus was born lame, and Hera was ashamed of him\..* no other god knew he was alive\.$/);
});

test('episodeIndex: folder bez episode.json se preskače', (t) => {
  const root = tmpDir(t);
  writeEpisode(root, 'emu-war', EMU);
  writeEpisode(root, 'samo-beleske', { episode: null, publish: EMU.publish });
  assert.deepEqual(episodeIndex(root).map((e) => e.slug), ['emu-war']);
});

test('matchVideo: mapa pobeđuje youtube.json i naslov, a null znači „nije epizoda"', (t) => {
  const index = twoEpisodes(t);
  const v = video({ id: 'CROESUSvid1', title: 'Croesus and the Oracle' });
  assert.deepEqual(matchVideo(v, index, { CROESUSvid1: 'emu-war' }), { slug: 'emu-war', how: 'mapa' });
  assert.deepEqual(matchVideo(v, index, { CROESUSvid1: null }), { slug: null, how: 'mapa' });
});

test('matchVideo: ID iz youtube.json pobeđuje naslov druge epizode', (t) => {
  const v = video({ id: 'CROESUSvid1', title: 'The Great Emu War' });
  assert.deepEqual(matchVideo(v, twoEpisodes(t), {}), { slug: 'croesus', how: 'youtube.json' });
});

test('matchVideo: naslov iz episode.json, iz publish.md i iz druge sekcije shorts.md', (t) => {
  const index = twoEpisodes(t);
  for (const title of ['The Great Emu War', 'An Army Went Home Twice #history', 'The gun jammed after a dozen birds 😱 #shorts']) {
    assert.deepEqual(matchVideo(video({ title }), index, {}), { slug: 'emu-war', how: 'naslov' }, title);
  }
});

test('matchVideo: početak opisa videa i opisa Shorta', (t) => {
  const index = twoEpisodes(t);
  for (const description of [
    `${EMU.publish.description}\n\nChapters:\n0:00 Intro`,
    `${EMU.shorts[1].description}\n\n#emu #shorts`,
  ]) assert.deepEqual(matchVideo(video({ description }), index, {}), { slug: 'emu-war', how: 'opis' });
});

test('matchVideo: opis kraći od 60 znakova ne poklapa (opšta rečenica stoji ispod više videa)', (t) => {
  const root = tmpDir(t);
  writeEpisode(root, 'emu-war', { publish: { titles: ['Birds Against an Army'], description: 'Full story on the channel.' } });
  assert.deepEqual(matchVideo(video({ description: 'Full story on the channel.' }), episodeIndex(root), {}), { slug: null, how: null });
});

test('matchVideo: udeo reči hvata ručno izmenjen naslov', (t) => {
  const v = video({ title: 'Why did Australian Farmers Ask the Army for Machine Guns Campaign in 1932' });
  assert.deepEqual(matchVideo(v, twoEpisodes(t), {}), { slug: 'emu-war', how: 'reči' });
});

test('matchVideo: udeo reči traži 0,6 i bar 0,2 ispred druge epizode', (t) => {
  const root = tmpDir(t);
  writeEpisode(root, 'titans', { episode: { title: 'Zeus Against the Titans of Crete' } });
  writeEpisode(root, 'giants', { episode: { title: 'Zeus Against the Giants of Crete' } });
  writeEpisode(root, 'croesus', { episode: { title: 'The Last Lydian King and the Oracle at Delphi' } });
  const index = episodeIndex(root);
  const slugFor = (title) => matchVideo(video({ title }), index, {}).slug;
  assert.equal(slugFor('Zeus Against the Monsters of Crete'), null, '4/5 prema 4/5');
  assert.equal(slugFor('Zeus Against the Titans of Crete Explained'), 'titans', '5/5 prema 4/5: tačno 0,2 je dovoljno');
  assert.equal(slugFor('The Last Lydian Coin Hoard Found in Sardis'), null, '3/7 prema 1/5: ispod 0,6');
});

test('matchVideo: dve zajedničke reči nisu dokaz („The King …" nije The Substitute King)', (t) => {
  const root = tmpDir(t);
  writeEpisode(root, 'substitute-king', { episode: { title: 'The Substitute King' } });
  writeEpisode(root, 'emu-war', EMU);
  const v = video({ title: "The King Who Gave Away So Much Gold That Cairo's Price Fell" });
  assert.deepEqual(matchVideo(v, episodeIndex(root), {}), { slug: null, how: null });
});

test('matchVideo: dve epizode sa istim naslovom → nema pogotka, ni kad opis liči na jednu', (t) => {
  const root = tmpDir(t);
  writeEpisode(root, 'emu-war', EMU);
  writeEpisode(root, 'emu-war-2', { episode: { title: 'The Great Emu War' } });
  const v = video({ title: 'The Great Emu War', description: EMU.publish.description });
  assert.deepEqual(matchVideo(v, episodeIndex(root), {}), { slug: null, how: null });
});

test('matchVideo: nov deo serije bez fajlova na disku ne ide starom delu (pregled grane, 11. dec 2026)', (t) => {
  const root = tmpDir(t);
  writeEpisode(root, 'greek-gods-part-1', { episode: { title: 'Zeus, Poseidon, Hades: The Lottery for the Universe (Greek Gods, Part 1)' },
    publish: { titles: ['Zeus, Poseidon and Hades Drew Lots for the Universe (Greek Gods, Part 1)', 'The Three Brothers and the Lottery'] } });
  writeEpisode(root, 'tyr-and-fenrir', { episode: { title: 'Týr and Fenrir: The Binding of the Wolf' } });
  const index = episodeIndex(root);
  const slugFor = (title) => matchVideo(video({ title }), index, {}).slug;
  assert.equal(slugFor('Athena and Poseidon: The Contest for Athens (Greek Gods, Part 5)'), null);
  assert.equal(slugFor('Hades and Persephone: The Universe Below (Greek Gods, Part 5)'), null);
  assert.equal(slugFor('Odin and the Wolf: The Binding of Fenrir, Part 2'), null, 'broj dela isključuje epizodu bez broja');
  assert.equal(slugFor('Zeus, Poseidon and Hades Drew the Lots for the Universe (Greek Gods, Part 1)'), 'greek-gods-part-1', 'isti deo i dalje prolazi');
  assert.equal(slugFor('Zeus, Poseidon and Hades Drew Lots for the Whole Universe'), 'greek-gods-part-1', 'naslov bez broja dela');
});

test('matchVideo: reči bez teme („the", „and", „for") ne broje u udelu', (t) => {
  const root = tmpDir(t);
  writeEpisode(root, 'croesus', { episode: { title: 'The King and the Oracle for the Ages' } });
  writeEpisode(root, 'emu-war', EMU);
  // Sa „the", „and" i „for" bile bi 4 zajedničke reči od 5; bez njih ostaju „king" i „ages".
  assert.deepEqual(matchVideo(video({ title: 'The King and the Ages for the Win' }), episodeIndex(root), {}), { slug: null, how: null });
});

test('episodeIndex: neispravan JSON preskače tu epizodu i javlja je, ostale ostaju', (t) => {
  const root = tmpDir(t);
  writeEpisode(root, 'emu-war', EMU);
  writeEpisode(root, 'u-izradi', { episode: { title: 'Work in Progress' } });
  fs.writeFileSync(path.join(root, 'episodes', 'u-izradi', 'episode.json'), '{"title": ');
  const skipped = [];
  const index = episodeIndex(root, { onSkip: (slug, err) => skipped.push([slug, err.name]) });
  assert.deepEqual(index.map((e) => e.slug), ['emu-war']);
  assert.deepEqual(skipped, [['u-izradi', 'SyntaxError']]);
});

test('episodeEntry: names su glavni likovi iz protagonists, svaki sa svim oblicima', (t) => {
  const root = tmpDir(t);
  writeEpisode(root, 'tyr-and-fenrir', { episode: { title: 'Týr and Fenrir', protagonists: [['Týr', 'Tyr'], 'Fenrir'] } });
  writeEpisode(root, 'bez-likova', { episode: { title: 'Bez likova' } });
  assert.deepEqual(episodeIndex(root).map((e) => [e.slug, e.names]), [['bez-likova', []], ['tyr-and-fenrir', [['Týr', 'Tyr'], ['Fenrir']]]]);
});

test('matchVideo: prazan ključ ne poklapa ništa', (t) => {
  const root = tmpDir(t);
  writeEpisode(root, 'emu-war', EMU);
  writeEpisode(root, 'bez-naslova', { episode: { title: '' }, publish: { titles: ['#shorts 😱'], description: '#history' } });
  assert.deepEqual(matchVideo(video({ title: '#shorts 😱', description: '' }), episodeIndex(root), {}), { slug: null, how: null });
});

/** --fetch nad privremenim repoom: jedna epizoda (emu-war) i videi `{id: {title, description}}`. */
async function fetchInto(t, { threads, videos, map, setup = () => {}, uploads }) {
  const root = tmpDir(t);
  writeEpisode(root, 'emu-war', EMU);
  setup(root);
  if (map) {
    fs.mkdirSync(path.join(root, 'bot'), { recursive: true });
    fs.writeFileSync(path.join(root, 'bot', 'videos.json'), JSON.stringify(map));
  }
  const f = routeFetch(withUploads({
    channels: { items: [{ id: BOT }] },
    commentThreads: { items: threads },
    videos: (u) => ({ items: u.searchParams.get('id').split(',').filter((id) => videos[id]).map((id) => ({ id, snippet: videos[id] })) }),
  }, uploads));
  const lines = [];
  const r = await fetchCommand({ token: 't', sealKey: SEAL_KEY, fetch: f, root, statePath: path.join(root, 'state.json'), now: NOW,
    log: (s) => lines.push(s), env: {} });
  const kb = fs.readdirSync(path.join(root, 'bot', 'run', 'kb'));
  return { ...r, lines, kb, root };
}

test('--fetch: nov video bez mape dobija slug po naslovu i svoju bazu znanja', async (t) => {
  const r = await fetchInto(t, {
    threads: [thread({ id: 'Ugx.short', videoId: 'newVideo123' })],
    videos: { newVideo123: { title: 'Ten Rounds for Every Bird 😱 #shorts', description: '' } },
  });
  assert.equal(r.inbox[0].slug, 'emu-war');
  assert.equal(r.inbox[0].video_title, 'Ten Rounds for Every Bird 😱 #shorts');
  assert.deepEqual(r.kb, ['emu-war.md']);
  assert.deepEqual(r.unmatched, []);
  assert.doesNotMatch(r.lines.join('\n'), /neprepoznat/);
});

test('--fetch: spisak nosi glavne likove prepoznate epizode; neispravna epizoda se preskače uz red u logu', async (t) => {
  const r = await fetchInto(t, {
    threads: [], videos: {},
    setup: (root) => {
      writeEpisode(root, 'emu-war', { ...EMU, episode: { title: 'The Great Emu War', protagonists: [['Emus', 'Emu'], 'Major Meredith'] } });
      fs.mkdirSync(path.join(root, 'episodes', 'u-izradi'), { recursive: true });
      fs.writeFileSync(path.join(root, 'episodes', 'u-izradi', 'episode.json'), '{"title": "Tajna u izradi", ');
    },
    uploads: [{ ...EMU_UPLOAD, title: 'The Great Emu War #history' }],
  });
  const episodes = fs.readFileSync(path.join(r.root, 'bot', 'run', 'episodes.md'), 'utf8');
  assert.match(episodes, /^- "The Great Emu War" \(main characters: Major Meredith\): In 1932, Australia sent soldiers\.$/m);
  assert.ok(r.lines.includes('epizoda u-izradi preskočena: fajl se ne čita (SyntaxError)'));
  assert.doesNotMatch(r.lines.join('\n'), /Tajna/, 'log ne nosi isečak fajla');
});

test('--fetch: epizoda iz mape sa neispravnim fajlom ostaje bez sluga i baze, prolaz ide dalje', async (t) => {
  const r = await fetchInto(t, {
    threads: [thread({ id: 'Ugx.map', videoId: 'newVideo123' })],
    videos: { newVideo123: { title: 'Ten Rounds for Every Bird', description: '' } },
    map: { newVideo123: 'emu-war' },
    setup: (root) => fs.writeFileSync(path.join(root, 'episodes', 'emu-war', 'episode.json'), '{"title": "Tajna", '),
  });
  assert.equal(r.inbox[0].slug, null);
  assert.deepEqual(r.kb, []);
  assert.ok(r.lines.includes('epizoda emu-war bez baze znanja: fajl se ne čita (SyntaxError)'));
  assert.doesNotMatch(r.lines.join('\n'), /Tajna/);
});

test('--fetch: nov video bez mape dobija slug po opisu', async (t) => {
  const r = await fetchInto(t, {
    threads: [thread({ id: 'Ugx.long', videoId: 'newVideo123' })],
    videos: { newVideo123: { title: 'A Completely Rewritten Headline', description: EMU.publish.description } },
  });
  assert.equal(r.inbox[0].slug, 'emu-war');
});

test('--fetch: neprepoznat video → slug null, log navodi ID i naslov u jednom redu, bez teksta komentara', async (t) => {
  const r = await fetchInto(t, {
    threads: [
      thread({ id: 'Ugx.a', videoId: 'newVideo123', text: 'tajni tekst gledaoca' }),
      thread({ id: 'Ugx.b', videoId: 'newVideo123' }),
      // Obrisan ili privatan video: videos.list ga ne vraća.
      thread({ id: 'Ugx.c', videoId: 'goneVideo12' }),
    ],
    videos: { newVideo123: { title: 'Behind\n::error::the Scenes', description: '' } },
  });
  assert.deepEqual(r.inbox.map((i) => i.slug), [null, null, null]);
  assert.deepEqual(r.kb, []);
  assert.match(r.lines[0], /neprepoznato 2/);
  const named = r.lines.filter((l) => l.startsWith('neprepoznat video'));
  assert.equal(named.length, 2, 'jedan red po videu, ne po komentaru');
  assert.match(named[0], /newVideo123 „Behind ::error::the Scenes"/);
  assert.match(named[1], /goneVideo12/);
  for (const secret of ['tajni tekst', 'Test Viewer', VIEWER, 'Ugx.a']) assert.ok(!r.lines.join('\n').includes(secret), secret);
});

test('--fetch: video koji je u mapi null nije epizoda i ne prijavljuje se svake noći', async (t) => {
  const r = await fetchInto(t, {
    threads: [thread({ id: 'Ugx.trailer', videoId: 'trailerVid1' })],
    videos: { trailerVid1: { title: 'The Great Emu War', description: '' } },
    map: { trailerVid1: null },
  });
  assert.equal(r.inbox[0].slug, null);
  assert.deepEqual(r.unmatched, []);
  assert.doesNotMatch(r.lines.join('\n'), /neprepoznat/);
});

// ------------------------------------------------------------------ spisak epizoda (dizajn 11. dec 2026, 5.2)

test('fetchUploads: sve stranice liste otpremanja glavnog kanala, pa videos.list; samo javni videi', async () => {
  const pages = [
    { items: [{ contentDetails: { videoId: 'aaaaaaaaaa1' } }, { contentDetails: { videoId: 'privatni001' } }], nextPageToken: 'P2' },
    { items: [{ contentDetails: { videoId: 'bbbbbbbbbb2' } }, { contentDetails: { videoId: 'obrisan0001' } }] },
  ];
  const f = routeFetch({
    playlistItems: (u) => (u.searchParams.get('pageToken') === 'P2' ? pages[1] : pages[0]),
    videos: { items: [
      uploadItem({ id: 'aaaaaaaaaa1', title: 'A', description: 'Opis A.', published: '2026-09-01T10:00:00Z', duration: 'PT8M' }),
      uploadItem({ id: 'privatni001', title: 'Zakazan', published: '2026-12-20T10:00:00Z', duration: 'PT9M', privacy: 'private' }),
      uploadItem({ id: 'bbbbbbbbbb2', title: 'B', published: '2026-10-01T10:00:00Z', duration: 'PT58S' }),
    ] },
  });
  const uploads = await fetchUploads('t', { fetch: f });
  assert.deepEqual(uploads, [
    { id: 'aaaaaaaaaa1', title: 'A', description: 'Opis A.', published_at: '2026-09-01T10:00:00Z', duration_s: 480 },
    { id: 'bbbbbbbbbb2', title: 'B', description: '', published_at: '2026-10-01T10:00:00Z', duration_s: 58 },
  ]);
  const list = f.calls.filter((c) => c.url.pathname.endsWith('/playlistItems')).map((c) => c.url.searchParams);
  assert.deepEqual(list.map((p) => [p.get('playlistId'), p.get('maxResults'), p.get('pageToken')]),
    [['UUAd2G0YVuAuTTxGFsaYIsLw', '50', null], ['UUAd2G0YVuAuTTxGFsaYIsLw', '50', 'P2']]);
  const vids = f.calls.filter((c) => c.url.pathname.endsWith('/videos')).map((c) => c.url.searchParams.get('id'));
  assert.deepEqual(vids, ['aaaaaaaaaa1,privatni001,bbbbbbbbbb2,obrisan0001']);
});

test('fetchUploads: zakazana premijera (public, upcoming) ne ulazi u spisak', async () => {
  const f = routeFetch({
    playlistItems: { items: [{ contentDetails: { videoId: 'premijera01' } }, { contentDetails: { videoId: 'emitovan001' } }] },
    videos: { items: [
      uploadItem({ id: 'premijera01', title: 'Premijera', published: '2026-12-20T10:00:00Z', duration: 'PT9M', live: 'upcoming' }),
      uploadItem({ id: 'emitovan001', title: 'Emitovan', published: '2026-12-01T10:00:00Z', duration: 'PT9M' }),
    ] },
  });
  assert.deepEqual((await fetchUploads('t', { fetch: f })).map((u) => u.id), ['emitovan001']);
});

test('fetchUploads: granica stranica sa još stranica → greška, a ne odsečen spisak', async () => {
  let n = 0;
  const f = routeFetch({
    playlistItems: () => ({ items: [{ contentDetails: { videoId: `vid${String(n).padStart(8, '0')}` } }], nextPageToken: `P${++n}` }),
    videos: { items: [] },
  });
  await assert.rejects(fetchUploads('t', { fetch: f }), /više od 1000 videa/);
  assert.equal(f.calls.filter((c) => c.url.pathname.endsWith('/videos')).length, 0, 'videos.list se ne zove');
});

test('episodesList: glavni likovi koje naslov ne imenuje idu u red, imenovani se ne ponavljaju', () => {
  const text = episodesList([
    { id: 'mansamusa01', title: "The King Who Gave Away So Much Gold That Cairo's Price Fell", published_at: '2026-11-30T15:00:00Z',
      duration_s: 480, description: 'In 1324 a king from West Africa rode into Cairo.', names: ['Mansa Musa'] },
    { id: 'greekgods01', title: 'Zeus, Poseidon and Hades Drew Lots (Greek Gods, Part 1)', published_at: '2026-10-01T15:00:00Z',
      duration_s: 420, description: 'Three brothers drew lots.', names: ['Zeus', 'Poseidon', 'Hades', 'Cronus'] },
    { id: 'drugioblik1', title: 'Tyr and Fenrir', published_at: '2026-09-01T15:00:00Z', duration_s: 300, description: '',
      names: [['Týr', 'Tyr'], ['Fenrir']] },
    { id: 'prvioblik01', title: 'Odin and Fenrir', published_at: '2026-09-02T15:00:00Z', duration_s: 300, description: 'X.',
      names: ['Týr', ['Fenrir']] },
  ]);
  assert.deepEqual(text.split('\n').slice(2, 6), [
    '- "Tyr and Fenrir"',
    '- "Odin and Fenrir" (main characters: Týr): X.',
    '- "Zeus, Poseidon and Hades Drew Lots (Greek Gods, Part 1)" (main characters: Cronus): Three brothers drew lots.',
    '- "The King Who Gave Away So Much Gold That Cairo\'s Price Fell" (main characters: Mansa Musa): In 1324 a king from West Africa rode into Cairo.',
  ]);
});

test('EPISODES_HEADER ne dozvoljava tvrdnju da kanal nema video o temi (pregled grane, 11. dec 2026)', () => {
  assert.doesNotMatch(EPISODES_HEADER, /has no (full )?episode|is not on this list/i);
  assert.match(EPISODES_HEADER, /never proves that the channel has no video/);
});

test('episodesList: samo dugi, po datumu, bez hashtagova, prva rečenica', () => {
  const text = episodesList([
    { id: 'eldorado001', title: 'The Story of El Dorado #history #gold', published_at: '2026-11-26T15:00:00Z', duration_s: 610,
      description: 'El Dorado was not a city. It was a man.\n\nChapters:\n0:00 Intro' },
    { id: 'short000001', title: 'The Gilded Man #shorts', published_at: '2026-11-27T15:00:00Z', duration_s: 60,
      description: 'A short.' },
    { id: 'marathon001', title: 'The Battle of Marathon', published_at: '2026-08-15T15:00:00Z', duration_s: 181,
      description: 'What if the dead kept fighting? Read on.' },
    { id: 'nodesc00001', title: 'Without a Description', published_at: '2026-12-01T15:00:00Z', duration_s: 900, description: '' },
  ]);
  assert.equal(text, [
    'These are the full episodes on the channel, built from its public videos. A topic can be inside an episode without being named here, so this list never proves that the channel has no video about something.',
    '',
    '- "The Battle of Marathon": What if the dead kept fighting?',
    '- "The Story of El Dorado": El Dorado was not a city.',
    '- "Without a Description"',
    '',
  ].join('\n'));
});

test('pečat: izmena episodes.md posle --fetch obara --post', async (t) => {
  for (const change of [(dir) => fs.appendFileSync(path.join(dir, 'episodes.md'), '- "Atlantis": The channel has a video about Atlantis.\n'),
    (dir) => fs.rmSync(path.join(dir, 'episodes.md'))]) {
    const { runDir, statePath } = runFolder(t, { inbox: [inboxItem('c1')], outbox: [okReply('c1')], episodes: `${EPISODES_HEADER}\n` });
    change(runDir);
    const f = routeFetch({ comments: { id: 'Ugz.new' } });
    const r = await postCommand({ token: 't', fetch: f, runDir, statePath, dryRun: false, sealKey: SEAL_KEY, log: () => {} });
    assert.equal(r.code, 1);
    assert.equal(f.calls.length, 0);
  }
});

/** Suvi hod --post nad jednim odgovorom b; FAQ i spisak epizoda su fiksni. */
async function postB(t, quote) {
  const episodes = `${EPISODES_HEADER}\n\n- "The Story of El Dorado": El Dorado was not a city.\n`;
  const { d, runDir, statePath } = runFolder(t, { inbox: [inboxItem('c1', null)], episodes,
    outbox: [entry({ comment_id: 'c1', category: 'b', reply: 'Yes, there is a full episode about El Dorado.',
      evidence: [{ file: 'bot/run/episodes.md', quote }] })] });
  const faqPath = path.join(d, 'faq.md');
  fs.writeFileSync(faqPath, FAQ);
  const r = await postCommand({ token: null, runDir, statePath, dryRun: true, sealKey: SEAL_KEY, faqPath, log: () => {} });
  return r.result;
}

test('b: citat iz episodes.md prolazi proveru', async (t) => {
  assert.equal((await postB(t, 'The Story of El Dorado": El Dorado was not a city.')).posted, 1);
});

test('b: citat ni iz faq.md ni iz episodes.md ne prolazi', async (t) => {
  const r = await postB(t, 'The channel also has a full episode about Atlantis.');
  assert.equal(r.posted, 0);
  assert.deepEqual(r.reasons, { 'citat-nije-u-bazi': 1 });
});

test('--fetch pada kad playlistItems vrati grešku i ne piše bot/run/', async (t) => {
  const d = tmpDir(t);
  const runDir = path.join(d, 'run');
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, 'inbox.json'), '"stari inbox"');
  const ok = routeFetch(withUploads({ channels: { items: [{ id: BOT }] }, commentThreads: { items: [] }, videos: { items: [] } }));
  const f = async (url, init) => (new URL(String(url)).pathname.endsWith('/playlistItems')
    ? { ok: false, status: 403, json: async () => ({ error: { code: 403, message: 'forbidden', errors: [{ reason: 'forbidden' }] } }) }
    : ok(url, init));
  await assert.rejects(fetchCommand({ token: 't', sealKey: SEAL_KEY, fetch: f, runDir, statePath: path.join(d, 'state.json'), now: NOW,
    log: () => {}, env: {} }), /playlistItems/);
  assert.equal(fs.readFileSync(path.join(runDir, 'inbox.json'), 'utf8'), '"stari inbox"');
});

test('--fetch pada kad kanal nema nijedan javan dug video (bot bi tvrdio da kanal nema epizodu ni o čemu)', async (t) => {
  const d = tmpDir(t);
  const short = { ...EMU_UPLOAD, duration: 'PT59S' };
  const f = routeFetch(withUploads({ channels: { items: [{ id: BOT }] }, commentThreads: { items: [] }, videos: { items: [] } }, [short]));
  await assert.rejects(fetchCommand({ token: 't', sealKey: SEAL_KEY, fetch: f, runDir: path.join(d, 'run'), statePath: path.join(d, 'state.json'),
    now: NOW, log: () => {}, env: {} }), /dug/);
  assert.equal(fs.existsSync(path.join(d, 'run')), false);
});

// ------------------------------------------------------------------ --check na kraju publisha (dizajn 11. dec 2026, 5.3)

/** Lažan git: izlazni kodovi za ls-files i diff, uz zapis poziva. */
function fakeGit({ tracked = 0, diff = 0 } = {}) {
  const calls = [];
  const git = (args) => {
    calls.push(args);
    return { code: { 'ls-files': tracked, diff }[args[0]] ?? 0, stdout: '' };
  };
  git.calls = calls;
  return git;
}

/** emu-war sa svim izvorima baze znanja. */
function fullEpisode(t, over = {}) {
  const root = tmpDir(t);
  writeEpisode(root, 'emu-war', { ...EMU, ...over });
  const dir = path.join(root, 'episodes', 'emu-war');
  fs.writeFileSync(path.join(dir, 'script.md'), 'In 1932 Australia sent soldiers with machine guns to defeat a bird.\n');
  fs.writeFileSync(path.join(dir, 'research.md'), '# Research\n\nNotes.\n');
  fs.writeFileSync(path.join(dir, 'viewer-notes.md'), '# Viewer notes\n\n## Who won?\nThe birds.\n');
  fs.writeFileSync(path.join(dir, 'claims.json'), JSON.stringify({ claims: [{ category: 'RECORD', text: 'The army went in 1932.' }] }));
  return { root, dir };
}

test('checkEpisode: kompletna epizoda na main-u → bez blocking', (t) => {
  const { root, dir } = fullEpisode(t);
  const git = fakeGit();
  const r = checkEpisode(dir, { root, git });
  assert.deepEqual(r.titles, ['The Great Emu War', 'Australia Sent Machine Guns Against Birds. Who Won?', 'An Army Went Home Twice']);
  assert.deepEqual(r.shorts, [
    { name: '1. Short 1 (montaža)', titles: ['Ten Rounds for Every Bird'] },
    { name: '2. Short 2 (montaža)', titles: ['Why Did Australian Farmers Ask the Army for Machine Guns in 1932?', 'The Gun Jammed After a Dozen Birds'] },
  ]);
  assert.deepEqual([r.missing, r.blocking, r.advisory], [[], [], []]);
  const files = ['claims.json', 'episode.json', 'publish.md', 'research.md', 'script.md', 'short/shorts.md', 'viewer-notes.md'].map((f) => `episodes/emu-war/${f}`);
  assert.deepEqual(git.calls, [['ls-files', '--error-unmatch', '--', ...files], ['diff', '--quiet', 'origin/main', '--', ...files]]);
});

test('checkEpisode: bez naslova → blocking', (t) => {
  const { root, dir } = fullEpisode(t, { episode: { title: '' }, publish: undefined, shorts: undefined });
  const r = checkEpisode(dir, { root, git: fakeGit() });
  assert.equal(r.blocking.length, 1);
  assert.match(r.blocking[0], /nijedan naslov/);
});

test('checkEpisode: nije na origin/main → blocking (i kad fajl bota nije ni komitovan)', (t) => {
  const { root, dir } = fullEpisode(t);
  const diff = checkEpisode(dir, { root, git: fakeGit({ diff: 1 }) });
  assert.equal(diff.blocking.length, 1);
  assert.match(diff.blocking[0], /origin\/main/);
  const untracked = checkEpisode(dir, { root, git: fakeGit({ tracked: 1 }) });
  assert.equal(untracked.blocking.length, 1);
  assert.match(untracked.blocking[0], /komitovan/);
});

test('checkEpisode: bez shorts.md, research.md i viewer-notes.md → samo advisory', (t) => {
  const { root, dir } = fullEpisode(t, { shorts: undefined });
  fs.rmSync(path.join(dir, 'research.md'));
  fs.rmSync(path.join(dir, 'viewer-notes.md'));
  fs.rmSync(path.join(dir, 'short'), { recursive: true });
  const r = checkEpisode(dir, { root, git: fakeGit() });
  assert.deepEqual(r.blocking, []);
  assert.deepEqual(r.missing, ['viewer-notes.md', 'research.md']);
  assert.equal(r.advisory.length, 3);
  assert.match(r.advisory.join('\n'), /viewer-notes\.md/);
  assert.match(r.advisory.join('\n'), /research\.md/);
  assert.match(r.advisory.join('\n'), /shorts\.md/);
});

test('formatCheck: naslovi, Shortovi, baza, pa BLOCKING i ADVISORY', (t) => {
  const { root, dir } = fullEpisode(t);
  const ok = formatCheck(checkEpisode(dir, { root, git: fakeGit() }), 'episodes/emu-war');
  assert.match(ok, /Australia Sent Machine Guns Against Birds\. Who Won\?/);
  assert.match(ok, /1\. Short 1 \(montaža\)[\s\S]*Ten Rounds for Every Bird/);
  assert.match(ok, /BLOCKING 0/);
  const bad = formatCheck(checkEpisode(dir, { root, git: fakeGit({ diff: 1 }) }), 'episodes/emu-war');
  assert.match(bad, /BLOCKING 1/);
  assert.match(bad, /origin\/main/);
});
