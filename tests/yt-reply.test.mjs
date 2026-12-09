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

import {
  WINDOW_HOURS, WINDOW_CAP_HOURS, MAX_PAGES, MAX_REPLIES, DONE_CAP, MAIN_CHANNEL,
  windowStart, needsAllReplies, selectInbox,
} from '../tools/yt-reply.mjs';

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
  assert.equal(selectInbox([t], ctx()).inbox.length, 1, 'bez dopune nit izgleda neodgovoreno');
  const all = new Map([['n', [...five, reply('n.5', MAIN_CHANNEL)]]]);
  const { inbox, counts } = selectInbox([t], ctx(), all);
  assert.equal(inbox.length, 0);
  assert.equal(counts.odgovoreno, 1);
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
