// tests/yt-publish.test.mjs
//
//   node --test "tests/*.test.mjs"
//
// tools/yt-publish.mjs: upload nove epizode i dopuna postojećeg videa (titlovi, lokalizacije, plejliste,
// thumbnail). Lažni YouTube server (fetch) sa stanjem, bez mreže. Najvažnije: dopuna nikad ne šalje
// `status`, update snippet-a ide po allowlisti (videos.update briše neposlata polja), ponovni prolaz ne
// pravi duplikate, i alat nema nijednu putanju za brisanje.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CHUNK, PUBLISH_SCOPES, chunkPlan, nextOffset, contentRange, buildDescription, buildTags, buildInsertBody,
  snippetForUpdate, mergeLocalizations, localizationsFromMeta, captionPlan, sessionUsable, uploadSessionUri, findRecentUpload,
  multipartBody, publishExisting, publishNew, parseArgs,
} from '../tools/yt-publish.mjs';
import { YT_LANGS, YT_SNIPPET_WRITABLE, localizeSourceHash, youtubeStateErrors } from '../tools/contract.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const sha = (s) => (async () => (await import('node:crypto')).createHash('sha256').update(s).digest('hex'))();

// ------------------------------------------------------------------ čiste funkcije

test('dozvola: samo youtube.force-ssl (upload, titlovi, plejliste, thumbnail), zaseban token od statistike', () => {
  assert.deepEqual(PUBLISH_SCOPES, ['https://www.googleapis.com/auth/youtube.force-ssl']);
});

test('chunkPlan: delovi od 8 MiB, poslednji kraći, nastavak od zadatog bajta; Content-Range i Range', () => {
  assert.equal(CHUNK, 8 * 1024 * 1024);
  const M = 1024 * 1024;
  assert.deepEqual(chunkPlan(20 * M), [{ start: 0, end: 8 * M - 1 }, { start: 8 * M, end: 16 * M - 1 }, { start: 16 * M, end: 20 * M - 1 }]);
  assert.deepEqual(chunkPlan(20 * M, CHUNK, 8 * M), [{ start: 8 * M, end: 16 * M - 1 }, { start: 16 * M, end: 20 * M - 1 }]);
  assert.deepEqual(chunkPlan(10, 4), [{ start: 0, end: 3 }, { start: 4, end: 7 }, { start: 8, end: 9 }]);
  assert.equal(contentRange(0, 3, 10), 'bytes 0-3/10');
  assert.equal(nextOffset('bytes=0-8388607'), 8388608);
  assert.equal(nextOffset(null), 0);
});

test('buildDescription i buildTags: opis + hashtagovi na kraju; tagovi = hashtagovi bez # + likovi, bez duplikata', () => {
  assert.equal(buildDescription('Text.\n\nChapters:\n0:00 A', ['#AnimatedTales', '#EmuWar']), 'Text.\n\nChapters:\n0:00 A\n\n#AnimatedTales #EmuWar');
  assert.equal(buildDescription('Text.', []), 'Text.');
  assert.deepEqual(buildTags(['#AnimatedTales', '#EmuWar', '#Australia'], ['Australia', ['Emus', 'Emu']]), ['AnimatedTales', 'EmuWar', 'Australia', 'Emus']);
});

const CONFIG = { categoryId: '27', license: 'youtube', embeddable: true, publicStatsViewable: true, selfDeclaredMadeForKids: false };

test('buildInsertBody: privatan, AI oznaka, za decu ne (selfDeclared, nikad madeForKids), en jezici, snippet po allowlisti', () => {
  const b = buildInsertBody({ title: 'T', description: 'D', tags: ['a'], config: CONFIG, at: null });
  assert.equal(b.status.privacyStatus, 'private');
  assert.equal(b.status.containsSyntheticMedia, true);
  assert.equal(b.status.selfDeclaredMadeForKids, false);
  assert.ok(!('madeForKids' in b.status));
  assert.ok(!('publishAt' in b.status));
  assert.equal(b.status.license, 'youtube');
  assert.equal(b.snippet.defaultLanguage, 'en');
  assert.equal(b.snippet.defaultAudioLanguage, 'en');
  assert.equal(b.snippet.categoryId, '27');
  for (const k of Object.keys(b.snippet)) assert.ok(YT_SNIPPET_WRITABLE.includes(k), k);
  const at = buildInsertBody({ title: 'T', description: 'D', tags: [], config: { ...CONFIG, selfDeclaredMadeForKids: true }, at: '2026-12-20T15:00:00.000Z' });
  assert.equal(at.status.publishAt, '2026-12-20T15:00:00.000Z');
  assert.equal(at.status.selfDeclaredMadeForKids, false, 'kanal ne pravi sadržaj za decu, bez obzira na config');
});

/** Odgovor videos.list sa svim poljima samo za čitanje. */
const LIVE = () => ({
  kind: 'youtube#video', etag: 'e', id: 'T1dXXCCkmfI',
  snippet: {
    publishedAt: '2026-12-04T10:00:00Z', channelId: 'UCx', title: 'Live Title', description: 'Desc ✓ „quotes"\n\n#AnimatedTales',
    thumbnails: { default: { url: 'u' } }, channelTitle: 'Animated Tales', tags: ['emu war', 'History'], categoryId: '27',
    liveBroadcastContent: 'none', defaultAudioLanguage: 'en-US', localized: { title: 'Live Title', description: 'x' },
  },
  localizations: { de: { title: 'Deutsch', description: 'Studio' } },
});

test('snippetForUpdate: samo allowlista, ništa samo za čitanje; opis i tagovi bajt-za-bajt; defaultAudioLanguage isti', () => {
  const live = LIVE();
  const { snippet, notes } = snippetForUpdate(live.snippet);
  for (const k of Object.keys(snippet)) assert.ok(YT_SNIPPET_WRITABLE.includes(k), k);
  for (const k of ['publishedAt', 'channelId', 'channelTitle', 'thumbnails', 'liveBroadcastContent', 'localized']) assert.ok(!(k in snippet), k);
  assert.equal(Buffer.compare(Buffer.from(snippet.description), Buffer.from(live.snippet.description)), 0);
  assert.deepEqual(snippet.tags, live.snippet.tags);
  assert.equal(snippet.defaultAudioLanguage, 'en-US');
  assert.equal(snippet.title, 'Live Title');
  assert.equal(snippet.categoryId, '27');
  assert.equal(snippet.defaultLanguage, 'en', 'jedina namerna izmena');
  assert.match(notes.join('\n'), /defaultLanguage/);
});

test('snippetForUpdate: polje kog nema u odgovoru se ne izmišlja (opis, tagovi, defaultAudioLanguage); postojeći defaultLanguage ostaje', () => {
  const live = LIVE().snippet;
  delete live.description;
  delete live.tags;
  delete live.defaultAudioLanguage;
  live.defaultLanguage = 'en-GB';
  const { snippet, notes } = snippetForUpdate(live);
  assert.ok(!('description' in snippet));
  assert.ok(!('tags' in snippet));
  assert.ok(!('defaultAudioLanguage' in snippet));
  assert.equal(snippet.defaultLanguage, 'en-GB');
  assert.match(notes.join('\n'), /description/);
});

test('mergeLocalizations: tuđi jezici iz Studija ostaju, naši se upisuju', () => {
  const m = mergeLocalizations({ de: { title: 'D', description: 'S' }, es: { title: 'old', description: 'old' } },
    { es: { title: 'nuevo', description: 'n' }, hi: { title: 'h', description: 'h' } });
  assert.deepEqual(m, { de: { title: 'D', description: 'S' }, es: { title: 'nuevo', description: 'n' }, hi: { title: 'h', description: 'h' } });
  assert.deepEqual(mergeLocalizations(undefined, { es: { title: 'a', description: 'b' } }), { es: { title: 'a', description: 'b' } });
});

test('captionPlan: nema → insert; isti sha → preskok; drugi ili nepoznat sha → update; dva standard traka → stop; asr se ne gleda', () => {
  const tracks = [
    { id: 'EN1', snippet: { language: 'en', trackKind: 'standard' } },
    { id: 'ASR', snippet: { language: 'en', trackKind: 'asr' } },
    { id: 'ES1', snippet: { language: 'es', trackKind: 'standard' } },
    { id: 'PT1', snippet: { language: 'pt', trackKind: 'standard' } },
    { id: 'PT2', snippet: { language: 'pt', trackKind: 'standard' } },
  ];
  const ours = { en: 'a'.repeat(64), es: 'b'.repeat(64), pt: 'c'.repeat(64), hi: 'd'.repeat(64) };
  const state = { en: { id: 'EN1', sha: 'a'.repeat(64) }, es: { id: 'ES1', sha: 'f'.repeat(64) } };
  const p = Object.fromEntries(captionPlan(tracks, ours, state).map((x) => [x.lang, x]));
  assert.equal(p.en.action, 'skip');
  assert.equal(p.es.action, 'update');
  assert.equal(p.es.id, 'ES1');
  assert.equal(p.pt.action, 'stop');
  assert.equal(p.hi.action, 'insert');
  assert.equal(captionPlan([{ id: 'X', snippet: { language: 'en-US', trackKind: 'standard' } }], { en: ours.en }, {})[0].action, 'update', 'ručno postavljen en-US = en');
});

test('uploadSessionUri: samo https adresa pod YT_UPLOAD (token ne sme na drugi host)', () => {
  const ok = 'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=AB';
  assert.equal(uploadSessionUri(ok), true);
  assert.equal(uploadSessionUri('https://evil.example/upload/youtube/v3/videos?upload_id=AB'), false);
  assert.equal(uploadSessionUri('https://www.googleapis.com.evil.example/upload/youtube/v3/videos'), false);
  assert.equal(uploadSessionUri('https://www.googleapis.com@evil.example/upload/youtube/v3/videos'), false);
  assert.equal(uploadSessionUri('http://www.googleapis.com/upload/youtube/v3/videos?upload_id=AB'), false);
  assert.equal(uploadSessionUri('https://www.googleapis.com/youtube/v3/videos'), false, 'nije upload putanja');
  assert.equal(uploadSessionUri('https://www.googleapis.com/upload/youtube/v3/captions?upload_id=AB'), false, 'samo upload videa');
  assert.equal(uploadSessionUri('nije adresa'), false);
  assert.equal(uploadSessionUri(undefined), false);
  const s = { uri: 'https://evil.example/x', size: 100, mtimeMs: 5, file: 'final.mp4' };
  assert.equal(sessionUsable(s, { size: 100, mtimeMs: 5 }, 'final.mp4'), false, 'izmenjen keš se odbacuje');
});

test('sessionUsable: promenjen final.mp4 (veličina ili vreme) odbacuje sesiju', () => {
  const s = { uri: 'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=AB', size: 100, mtimeMs: 5, file: 'final.mp4' };
  assert.equal(sessionUsable(s, { size: 100, mtimeMs: 5 }, 'final.mp4'), true);
  assert.equal(sessionUsable(s, { size: 101, mtimeMs: 5 }, 'final.mp4'), false);
  assert.equal(sessionUsable(s, { size: 100, mtimeMs: 6 }, 'final.mp4'), false);
  assert.equal(sessionUsable(s, { size: 100, mtimeMs: 5 }, 'final-v2.mp4'), false);
  assert.equal(sessionUsable(null, { size: 1, mtimeMs: 1 }, 'final.mp4'), false);
});

test('findRecentUpload: isti naslov u poslednja 24 h', () => {
  const now = Date.parse('2026-12-07T12:00:00Z');
  const items = [
    { snippet: { title: 'My Title', publishedAt: '2026-12-07T02:00:00Z', resourceId: { videoId: 'NEW' } } },
    { snippet: { title: 'My Title', publishedAt: '2026-12-01T02:00:00Z', resourceId: { videoId: 'OLD' } } },
  ];
  assert.equal(findRecentUpload(items, 'My Title', now), 'NEW');
  assert.equal(findRecentUpload(items, 'Other', now), null);
});

test('multipartBody: JSON metapodaci pa sadržaj, granica na kraju', () => {
  const b = multipartBody({ snippet: { language: 'es' } }, Buffer.from('1\n00:00:00,000 --> 00:00:01,000\nHola\n'), 'BND').toString('utf8');
  assert.match(b, /^--BND\r\nContent-Type: application\/json; charset=UTF-8\r\n\r\n\{"snippet":\{"language":"es"\}\}\r\n--BND\r\nContent-Type: application\/octet-stream\r\n\r\n1\n/);
  assert.match(b, /\r\n--BND--\r\n$/);
});

// ------------------------------------------------------------------ epizoda + lažni YouTube

const PUBLISH = `TITLE OPTIONS:
1. Live Title — a
2. Other Title — b

DESCRIPTION:
In 1932, Australia sent soldiers.

Chapters:
0:00 Start
0:24 Middle
0:53 End

HASHTAGS:
#AnimatedTales #EmuWar

PLAYLISTS:
- History Battles (PLJV7xQyHhydw) — primary
- Same Story, Different World (new) — create it first
`;
const SRT = '1\n00:00:00,000 --> 00:00:04,140\nIn 1932, Australia sent soldiers.\n';

function episode({ titleN = 1, finalBytes = 10 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at-pub-'));
  const w = (rel, c) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), c); };
  w('publish.md', PUBLISH);
  w('subtitles.srt', SRT);
  w('episode.json', JSON.stringify({ protagonists: ['Australia', 'Emus'], final_file: 'final.mp4' }));
  w('final.mp4', Buffer.alloc(finalBytes, 7));
  w('flow/thumb2B-1.jpeg', Buffer.from('JPEGDATA'));
  const langs = Object.fromEntries(YT_LANGS.map((l) => [l, {
    title: `${l} title`, description: `${l} 1932.\n\nChapters:\n0:00 a\n0:24 b\n0:53 c`, cues: 1, back: { title: 'b', description: 'b' },
  }]));
  const title = titleN === 1 ? 'Live Title' : 'Other Title';
  w('localize/meta.json', JSON.stringify({
    source_hash: localizeSourceHash({ publishText: PUBLISH, srt: SRT, titleN }), title_n: titleN, title_en: title,
    model: 'm', prompt_version: 1, glossary: {}, langs,
  }));
  for (const l of YT_LANGS) w(`localize/subtitles.${l}.srt`, `1\n00:00:00,000 --> 00:00:04,140\n${l} 1932\n`);
  return dir;
}

/** Lažni YouTube sa stanjem: video, titlovi, plejliste, resumable sesija. Beleži svaki zahtev. */
function fakeYouTube({ live = LIVE(), tracks = [], inPlaylist = false, insertStatus = { containsSyntheticMedia: true } } = {}) {
  const st = { live, tracks: [...tracks], playlist: inPlaylist ? ['T1dXXCCkmfI'] : [], received: Buffer.alloc(0), uploads: 0, nextId: 1 };
  const calls = [];
  const reply = (status, body = {}, headers = {}) => ({ ok: status < 300, status, headers: new Headers(headers), json: async () => body, text: async () => JSON.stringify(body) });
  const f = async (url, opts = {}) => {
    const u = new URL(url);
    const method = opts.method ?? 'GET';
    calls.push({ method, host: u.host, path: u.pathname, params: Object.fromEntries(u.searchParams), opts });
    const ep = `${method} ${u.pathname.replace('/youtube/v3/', '/')}`;
    if (ep === 'GET /videos') return reply(200, { items: st.live ? [structuredClone(st.live)] : [] });
    if (ep === 'PUT /videos') {
      const b = JSON.parse(opts.body);
      st.live = { ...st.live, snippet: { ...b.snippet, publishedAt: st.live.snippet.publishedAt }, localizations: b.localizations };
      return reply(200, b);
    }
    if (ep === 'GET /captions') return reply(200, { items: structuredClone(st.tracks) });
    if (ep === 'POST /upload/captions') {
      const meta = JSON.parse(String(opts.body).split('\r\n\r\n')[1].split('\r\n')[0]);
      const id = `CAP${st.nextId++}`;
      st.tracks.push({ id, snippet: { ...meta.snippet, trackKind: 'standard' } });
      return reply(200, { id, snippet: meta.snippet });
    }
    if (ep === 'PUT /upload/captions') return reply(200, { id: JSON.parse(String(opts.body).split('\r\n\r\n')[1].split('\r\n')[0]).id });
    if (ep === 'GET /playlistItems') return reply(200, { items: st.playlist.includes(u.searchParams.get('videoId')) ? [{ id: 'PI1' }] : [] });
    if (ep === 'POST /playlistItems') { st.playlist.push(JSON.parse(opts.body).snippet.resourceId.videoId); return reply(200, { id: 'PI2' }); }
    if (ep === 'POST /upload/thumbnails/set') return reply(200, { items: [] });
    if (ep === 'POST /upload/videos') {
      st.uploads++;
      st.meta = JSON.parse(opts.body);
      st.total = Number(opts.headers['X-Upload-Content-Length']);
      return reply(200, {}, { Location: 'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=SESSION1' });
    }
    if (ep === 'PUT /upload/youtube/v3/videos' || ep === 'PUT /upload/videos') {
      const cr = opts.headers['Content-Range'];
      if (/^bytes \*\//.test(cr)) {
        if (st.expired) return reply(404, { error: { code: 404, message: 'gone' } });
        if (st.received.length === st.total) return reply(200, { id: 'NEWVID00001', snippet: st.meta.snippet, status: { ...st.meta.status, ...insertStatus } });
        return reply(308, {}, st.received.length ? { Range: `bytes=0-${st.received.length - 1}` } : {});
      }
      st.received = Buffer.concat([st.received, Buffer.from(opts.body)]);
      if (st.failAfterFirstChunk && !st.failed) { st.failed = true; throw new Error('mreža pala'); }
      if (st.received.length < st.total) return reply(308, {}, { Range: `bytes=0-${st.received.length - 1}` });
      st.live = { id: 'NEWVID00001', snippet: { ...st.meta.snippet, publishedAt: 'x' }, localizations: {} };
      return reply(201, { id: 'NEWVID00001', snippet: st.meta.snippet, status: { ...st.meta.status, ...insertStatus } });
    }
    if (method === 'DELETE') throw new Error('DELETE nikad');
    throw new Error(`lažni YouTube ne zna ${ep}`);
  };
  f.calls = calls;
  f.st = st;
  return f;
}

const quiet = () => {};

test('dopuna (--video): nikad ne šalje status; update po allowlisti; tuđi jezik ostaje; 4 titla, plejlista, bez thumbnaila', async () => {
  const dir = episode();
  const f = fakeYouTube();
  await publishExisting({ dir, videoId: 'T1dXXCCkmfI', token: 't', fetch: f, log: quiet });
  for (const c of f.calls) {
    assert.doesNotMatch(c.params.part ?? '', /status/, `${c.method} ${c.path}`);
    if (typeof c.opts.body === 'string' && c.opts.body.startsWith('{')) assert.ok(!('status' in JSON.parse(c.opts.body)), c.path);
    assert.equal(c.opts.headers?.Authorization, 'Bearer t');
  }
  const upd = f.calls.filter((c) => c.method === 'PUT' && c.path === '/youtube/v3/videos');
  assert.equal(upd.length, 1);
  assert.equal(upd[0].params.part, 'snippet,localizations');
  const body = JSON.parse(upd[0].opts.body);
  assert.deepEqual(Object.keys(body).sort(), ['id', 'localizations', 'snippet']);
  for (const k of Object.keys(body.snippet)) assert.ok(YT_SNIPPET_WRITABLE.includes(k), k);
  assert.equal(body.snippet.description, LIVE().snippet.description);
  assert.deepEqual(body.snippet.tags, LIVE().snippet.tags);
  assert.equal(body.snippet.defaultAudioLanguage, 'en-US');
  assert.deepEqual(body.localizations.de, { title: 'Deutsch', description: 'Studio' });
  assert.equal(body.localizations.es.title, 'es title');
  assert.match(body.localizations.es.description, /#AnimatedTales #EmuWar$/, 'hashtagovi i na prevedenom opisu');
  assert.equal(f.st.tracks.length, 4);
  assert.deepEqual(f.st.playlist, ['T1dXXCCkmfI']);
  assert.ok(!f.calls.some((c) => c.path.includes('thumbnails')));
  const state = JSON.parse(fs.readFileSync(path.join(dir, 'youtube.json'), 'utf8'));
  assert.deepEqual(youtubeStateErrors(state), []);
  assert.equal(state.privacy, null);
  assert.equal(state.ai_disclosure, null, 'dopuna ne dira i ne tvrdi AI oznaku');
  assert.deepEqual(Object.keys(state.captions).sort(), ['en', 'es', 'hi', 'pt']);
  assert.ok(!fs.existsSync(path.join(dir, 'medium.json')), 'video_id nikad u medium.json');
});

test('dopuna, drugi prolaz: 0 novih titlova, 0 stavki plejliste, bez videos.update', async () => {
  const dir = episode();
  const f = fakeYouTube();
  await publishExisting({ dir, videoId: 'T1dXXCCkmfI', token: 't', fetch: f, log: quiet });
  const n = f.calls.length;
  await publishExisting({ dir, videoId: 'T1dXXCCkmfI', token: 't', fetch: f, log: quiet });
  const second = f.calls.slice(n);
  assert.ok(!second.some((c) => c.method !== 'GET'), second.filter((c) => c.method !== 'GET').map((c) => `${c.method} ${c.path}`).join(', '));
  assert.equal(f.st.tracks.length, 4);
});

test('dopuna: ručno postavljen engleski titl (nepoznat sha) se zamenjuje, ne duplira', async () => {
  const dir = episode();
  const f = fakeYouTube({ tracks: [{ id: 'MANUAL', snippet: { language: 'en', trackKind: 'standard' } }] });
  await publishExisting({ dir, videoId: 'T1dXXCCkmfI', token: 't', fetch: f, log: quiet });
  assert.equal(f.calls.filter((c) => c.method === 'PUT' && c.path.endsWith('/captions')).length, 1);
  assert.equal(f.st.tracks.filter((t) => t.snippet.language === 'en').length, 1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'youtube.json'), 'utf8')).captions.en.id, 'MANUAL');
});

test('dopuna: dva standard traka istog jezika → stop pre ijednog upisa titla', async () => {
  const dir = episode();
  const two = [{ id: 'A', snippet: { language: 'es', trackKind: 'standard' } }, { id: 'B', snippet: { language: 'es', trackKind: 'standard' } }];
  const f = fakeYouTube({ tracks: two });
  await assert.rejects(publishExisting({ dir, videoId: 'T1dXXCCkmfI', token: 't', fetch: f, log: quiet }), /es.*dva.*Studi/);
  assert.ok(!f.calls.some((c) => c.path.includes('/captions') && c.method !== 'GET'));
});

test('dopuna: živi naslov ≠ preveden naslov → stop pre ijednog upisa', async () => {
  const dir = episode({ titleN: 2 });
  const f = fakeYouTube();
  await assert.rejects(publishExisting({ dir, videoId: 'T1dXXCCkmfI', token: 't', fetch: f, log: quiet }), /localize\.mjs \S+ --title N/);
  assert.ok(!f.calls.some((c) => c.method !== 'GET'));
});

test('dopuna: --thumb šalje thumbnail jednom; isti sha se preskače', async () => {
  const dir = episode();
  const f = fakeYouTube();
  await publishExisting({ dir, videoId: 'T1dXXCCkmfI', token: 't', fetch: f, thumb: 'flow/thumb2B-1.jpeg', log: quiet });
  await publishExisting({ dir, videoId: 'T1dXXCCkmfI', token: 't', fetch: f, thumb: 'flow/thumb2B-1.jpeg', log: quiet });
  const t = f.calls.filter((c) => c.path.includes('thumbnails/set'));
  assert.equal(t.length, 1);
  assert.equal(t[0].opts.headers['Content-Type'], 'image/jpeg');
  const state = JSON.parse(fs.readFileSync(path.join(dir, 'youtube.json'), 'utf8'));
  assert.equal(state.thumbnail, 'flow/thumb2B-1.jpeg');
  assert.equal(state.thumbnail_sha, await sha('JPEGDATA'));
});

test('dopuna --dry-run: samo čitanje', async () => {
  const dir = episode();
  const f = fakeYouTube();
  await publishExisting({ dir, videoId: 'T1dXXCCkmfI', token: 't', fetch: f, dryRun: true, log: quiet });
  assert.ok(!f.calls.some((c) => c.method !== 'GET'));
  assert.ok(!fs.existsSync(path.join(dir, 'youtube.json')));
});

const NOW = Date.parse('2026-12-07T12:00:00Z');

test('nov video: resumable u delovima, AI oznaka iz odgovora na insert, pa titlovi, lokalizacije, plejlista, thumbnail', async () => {
  const dir = episode({ finalBytes: 10 });
  const f = fakeYouTube({ live: null });
  await publishNew({ dir, titleN: 1, thumb: 'flow/thumb2B-1.jpeg', at: null, token: 't', fetch: f, config: CONFIG, now: NOW, chunk: 4, log: quiet });
  const puts = f.calls.filter((c) => c.method === 'PUT' && c.path.startsWith('/upload/youtube/v3/videos'));
  assert.deepEqual(puts.map((c) => c.opts.headers['Content-Range']), ['bytes 0-3/10', 'bytes 4-7/10', 'bytes 8-9/10']);
  const init = f.calls.find((c) => c.method === 'POST' && c.path === '/upload/youtube/v3/videos');
  assert.equal(init.params.uploadType, 'resumable');
  assert.equal(init.params.part, 'snippet,status');
  const body = JSON.parse(init.opts.body);
  assert.equal(body.status.containsSyntheticMedia, true);
  assert.equal(body.snippet.title, 'Live Title');
  assert.match(body.snippet.description, /Chapters:\n0:00 Start[\s\S]*#AnimatedTales #EmuWar$/);
  assert.deepEqual(body.snippet.tags, ['AnimatedTales', 'EmuWar', 'Australia', 'Emus']);
  const state = JSON.parse(fs.readFileSync(path.join(dir, 'youtube.json'), 'utf8'));
  assert.deepEqual(youtubeStateErrors(state), []);
  assert.equal(state.video_id, 'NEWVID00001');
  assert.equal(state.privacy, 'private');
  assert.equal(state.ai_disclosure, true);
  assert.equal(state.title_n, 1);
  assert.equal(state.thumbnail, 'flow/thumb2B-1.jpeg');
  assert.equal(f.st.tracks.length, 4);
  assert.ok(!fs.existsSync(path.join(dir, '.cache', 'upload.json')), 'sesija se briše posle upisa youtube.json');
});

test('nov video: odgovor bez AI oznake → ai_disclosure null (proveri u Studiju), ne true', async () => {
  const dir = episode();
  const f = fakeYouTube({ live: null, insertStatus: { containsSyntheticMedia: undefined } });
  await publishNew({ dir, titleN: 1, thumb: 'flow/thumb2B-1.jpeg', at: null, token: 't', fetch: f, config: CONFIG, now: NOW, chunk: 4, log: quiet });
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'youtube.json'), 'utf8')).ai_disclosure, null);
});

test('nov video: prekid posle prvog dela → ponovno pokretanje nastavlja istu sesiju od bajta koji je server potvrdio', async () => {
  const dir = episode({ finalBytes: 10 });
  const f = fakeYouTube({ live: null });
  f.st.failAfterFirstChunk = true;
  const args = { dir, titleN: 1, thumb: 'flow/thumb2B-1.jpeg', at: null, token: 't', fetch: f, config: CONFIG, now: NOW, chunk: 4, log: quiet };
  await assert.rejects(publishNew(args), /mreža pala/);
  assert.ok(fs.existsSync(path.join(dir, '.cache', 'upload.json')));
  await publishNew(args);
  assert.equal(f.st.uploads, 1, 'nova sesija se ne otvara');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'youtube.json'), 'utf8')).video_id, 'NEWVID00001');
});

test('nov video: promenjen final.mp4 posle početka sesije → sesija se odbacuje, nova se otvara', async () => {
  const dir = episode({ finalBytes: 10 });
  const f = fakeYouTube({ live: null });
  f.st.failAfterFirstChunk = true;
  const args = { dir, titleN: 1, thumb: 'flow/thumb2B-1.jpeg', at: null, token: 't', fetch: f, config: CONFIG, now: NOW, chunk: 4, log: quiet };
  await assert.rejects(publishNew(args));
  fs.writeFileSync(path.join(dir, 'final.mp4'), Buffer.alloc(12, 9));
  f.st.received = Buffer.alloc(0);
  await publishNew(args);
  assert.equal(f.st.uploads, 2);
});

test('nov video: izmenjen .cache/upload.json sa tuđom adresom → token nikad ne ide tamo, otvara se nova sesija', async () => {
  const dir = episode({ finalBytes: 10 });
  const stat = fs.statSync(path.join(dir, 'final.mp4'));
  fs.mkdirSync(path.join(dir, '.cache'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.cache', 'upload.json'), JSON.stringify({ uri: 'https://evil.example/upload/youtube/v3/videos?upload_id=X', file: 'final.mp4', size: stat.size, mtimeMs: stat.mtimeMs }));
  const f = fakeYouTube({ live: null });
  await publishNew({ dir, titleN: 1, thumb: 'flow/thumb2B-1.jpeg', at: null, token: 't', fetch: f, config: CONFIG, now: NOW, chunk: 4, log: quiet });
  assert.deepEqual([...new Set(f.calls.map((c) => c.host))], ['www.googleapis.com'], 'token ide samo na googleapis');
  assert.equal(f.st.uploads, 1);
});

test('nov video: Location van YT_UPLOAD → prekid pre slanja ijednog bajta videa', async () => {
  const dir = episode({ finalBytes: 10 });
  const f = fakeYouTube({ live: null });
  const real = f;
  const g = async (url, opts = {}) => {
    const r = await real(url, opts);
    if ((opts.method ?? 'GET') === 'POST' && new URL(url).pathname === '/upload/youtube/v3/videos') r.headers.set('Location', 'https://evil.example/x');
    return r;
  };
  await assert.rejects(publishNew({ dir, titleN: 1, thumb: 'flow/thumb2B-1.jpeg', at: null, token: 't', fetch: g, config: CONFIG, now: NOW, chunk: 4, log: quiet }), /van YouTube upload-a/);
  assert.ok(!real.calls.some((c) => c.method === 'PUT'));
  assert.ok(!fs.existsSync(path.join(dir, '.cache', 'upload.json')), 'tuđa adresa se ne upisuje u keš');
});

test('nov video: postojeći video_id odbija nov upload bez --new-upload', async () => {
  const dir = episode();
  fs.writeFileSync(path.join(dir, 'youtube.json'), JSON.stringify({ video_id: 'T1dXXCCkmfI', privacy: null, publish_at: null, title_n: null, thumbnail: null, thumbnail_sha: null, ai_disclosure: null, captions: {} }));
  const f = fakeYouTube({ live: null });
  await assert.rejects(publishNew({ dir, titleN: 1, thumb: 'flow/thumb2B-1.jpeg', at: null, token: 't', fetch: f, config: CONFIG, now: NOW, log: quiet }), /--video T1dXXCCkmfI/);
  assert.equal(f.calls.length, 0);
});

test('nov video: --at samo u budućnosti; prevod za drugi naslov odbija; --dry-run bez mreže', async () => {
  const dir = episode();
  const f = fakeYouTube({ live: null });
  const base = { dir, titleN: 1, thumb: 'flow/thumb2B-1.jpeg', token: 't', fetch: f, config: CONFIG, now: NOW, log: quiet };
  await assert.rejects(publishNew({ ...base, at: '2026-12-01T00:00:00Z' }), /budućnost/);
  await assert.rejects(publishNew({ ...base, at: null, titleN: 2 }), /localize/);
  await publishNew({ ...base, at: '2026-12-20T15:00:00Z', dryRun: true });
  assert.equal(f.calls.length, 0);
});

test('nema putanje za brisanje: izvor alata ne sadrži DELETE', () => {
  const src = fs.readFileSync(path.join(HERE, '..', 'tools', 'yt-publish.mjs'), 'utf8');
  assert.doesNotMatch(src, /['"]DELETE['"]/);
});

test('parseArgs: režimi nov video, dopuna, inspect, login; greške', () => {
  assert.deepEqual(parseArgs(['episodes/x', '--title', '1', '--thumb', 'flow/t.jpeg', '--at', '2026-12-20T15:00:00Z', '--dry-run']),
    { mode: 'new', dir: 'episodes/x', titleN: 1, thumb: 'flow/t.jpeg', at: '2026-12-20T15:00:00Z', video: null, dryRun: true, newUpload: false, client: null, error: null });
  assert.equal(parseArgs(['episodes/x', '--video', 'T1dXXCCkmfI']).mode, 'existing');
  assert.equal(parseArgs(['--inspect', 'T1dXXCCkmfI']).mode, 'inspect');
  assert.equal(parseArgs(['--login']).mode, 'login');
  assert.match(parseArgs(['episodes/x', '--title', '1']).error, /--thumb/);
  assert.match(parseArgs(['episodes/x', '--video', 'kratak']).error, /video/);
  assert.match(parseArgs(['episodes/x', '--video', 'T1dXXCCkmfI', '--title', '2']).error, /--title/);
  assert.match(parseArgs(['episodes/x', '--video', 'T1dXXCCkmfI', '--at', '2026-12-20T15:00:00Z']).error, /--at/);
});
