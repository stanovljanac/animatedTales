// tests/community.test.mjs
//
//   node --test "tests/*.test.mjs"
//
// Čisti delovi tools/community.mjs: parsiranje community.md, pravila iz docs/community.md, slika
// posta (oblik `image:`), `posted:`, argumenti i provera epizode na disku. YouTube i ffmpeg se ovde
// ne pokreću (izvlačenje kadra se proverava uživo, `--image`).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  RULES, parseTime, parseImageSpec, parsePosted, parseCommunity, validateCommunity, fillText, setPosted,
  checkEpisode, pendingEpisodes, parseArgs,
} from '../tools/community.mjs';
import { PH_VIDEO } from '../tools/medium.mjs';

// ---------------------------------------------------------------- gradivo

/** n različitih reči (različiti tagovi -> nikad preklapanje sa skriptom). */
const words = (n, tag) => Array.from({ length: n }, (_, i) => `${tag}x${i}`).join(' ');
const SEARCH = 'Mansa Musa gave away so much gold in Cairo that its price fell, one chronicler says.';
const LINK = `Watch the whole story, 2D animated: ${PH_VIDEO}`;
const TAGS = '#AnimatedTales #MansaMusa #MaliEmpire';

/** Post od delova; podrazumevano ispravan: linija za pretragu (16 reči) + 2 pasusa po 25 reči. */
function post({
  front = '---\nimage: final.mp4 @ 1:23\nposted:\n---', search = SEARCH, paras, link = LINK, tags = TAGS,
} = {}) {
  const body = paras ?? [`${words(24, 'a')}.`, `${words(24, 'b')}?`];
  return [front, search, ...body, link, tags].filter((x) => x !== null).join('\n\n');
}

const ctx = { protagonists: ['Mansa Musa'] };
const check = (text, c = ctx) => validateCommunity(parseCommunity(text), c);
const has = (res, re) => res.errors.some((e) => re.test(e));

// ---------------------------------------------------------------- oblik

test('parseCommunity: front matter, linija za pretragu, pasusi, link, hashtagovi', () => {
  const p = parseCommunity(post());
  assert.equal(p.hasFront, true);
  assert.equal(p.meta.image, 'final.mp4 @ 1:23');
  assert.equal(p.meta.posted, '');
  assert.equal(p.search, SEARCH);
  assert.equal(p.paragraphs.length, 2);
  assert.equal(p.link, LINK);
  assert.deepEqual(p.tags, ['#AnimatedTales', '#MansaMusa', '#MaliEmpire']);
  assert.ok(p.text.startsWith(SEARCH), 'tekst za YouTube kreće od linije za pretragu, bez front mattera');
  assert.ok(p.text.endsWith(TAGS));
});

test('parseCommunity: CRLF i BOM ne smetaju', () => {
  const p = parseCommunity('\uFEFF' + post().replace(/\n/g, '\r\n'));
  assert.equal(p.meta.image, 'final.mp4 @ 1:23');
  assert.equal(p.paragraphs.length, 2);
});

test('ispravan post prolazi bez grešaka', () => {
  const res = check(post());
  assert.deepEqual(res.errors, []);
  assert.equal(res.stats.searchLen, SEARCH.length);
  assert.equal(res.stats.words, 16 + 48);
  assert.deepEqual(res.stats.image, { file: 'final.mp4', kind: 'video', at: 83 });
  assert.equal(res.stats.posted, null);
});

test('bez front mattera ili bez image: — greška', () => {
  assert.ok(has(check(post({ front: null })), /front matter/));
  assert.ok(has(check(post({ front: '---\nposted:\n---' })), /nema image:/));
});

// ---------------------------------------------------------------- linija za pretragu

test('linija za pretragu: jedna rečenica, jedan red, završna interpunkcija', () => {
  assert.ok(has(check(post({ search: 'Mansa Musa went to Cairo. He gave away gold.' })), /jedna rečenica, a ima 2/));
  assert.ok(has(check(post({ search: 'Mansa Musa went to Cairo\nand gave away gold.' })), /jedan red/));
  assert.ok(has(check(post({ search: 'Mansa Musa went to Cairo and gave away gold' })), /tačkom, upitnikom/));
  assert.deepEqual(check(post({ search: 'Did Mansa Musa really crash the price of gold in Cairo, in 1324?' })).errors, []);
});

test(`linija za pretragu: najviše ${RULES.maxSearchLine} znakova`, () => {
  const long = `Mansa Musa ${'gave away gold '.repeat(7)}in Cairo.`;
  assert.ok(long.length > RULES.maxSearchLine);
  assert.ok(has(check(post({ search: long })), new RegExp(`${long.length} znakova, najviše ${RULES.maxSearchLine}`)));
});

test('linija za pretragu imenuje sve glavne likove (oblici kao u naslovima)', () => {
  assert.ok(has(check(post({ search: 'A king gave away so much gold in Cairo that its price fell.' })), /fali: Mansa Musa/));
  const trio = { protagonists: ['Athena', 'Apollo', 'Artemis'] };
  assert.ok(has(check(post({ search: 'Athena and Apollo were never supposed to be born.' }), trio), /fali: Artemis/));
  const sub = { protagonists: [['Erra-imitti', 'Gardener']] };
  assert.ok(!has(check(post({ search: 'A gardener sat on the throne of Isin for a day.' }), sub), /fali/));
});

test('linija za pretragu nije isti tekst kao YouTube naslov', () => {
  const publishText = 'TITLE OPTIONS:\n1. Mansa Musa Gave Away So Much Gold That Cairo\'s Price Fell — x\n2. B — y\n\nDESCRIPTION:\nx';
  const same = 'Mansa Musa gave away so much gold that Cairo\'s price fell.';
  assert.ok(has(check(post({ search: same }), { ...ctx, publishText }), /ista kao jedan od YouTube naslova/));
  assert.ok(!has(check(post(), { ...ctx, publishText }), /YouTube naslova/));
});

// ---------------------------------------------------------------- link i hashtagovi

test('link: tačno jedan {{VIDEO_URL}}, na kraju svog reda, sa „animated"', () => {
  assert.ok(has(check(post({ link: null })), /javlja 0 put/));
  assert.ok(has(check(post({ paras: [`${words(24, 'a')} ${PH_VIDEO}.`, `${words(24, 'b')}.`] })), /javlja 2 put/));
  assert.ok(has(check(post({ link: `Watch it here ${PH_VIDEO} now` })), /završava sa/));
  assert.ok(has(check(post({ link: `Watch: ${PH_VIDEO}` })), /animated/));
  assert.ok(has(check(post({ link: `Watch the whole story here: ${PH_VIDEO}` })), /animated/));
});

test('link stoji odmah pred hashtagovima', () => {
  const text = post({ paras: [`${words(24, 'a')}.`], link: `${LINK}\n\n${words(24, 'b')}.` });
  assert.ok(has(check(text), /odmah pred hashtagovima/));
});

test('pravi YouTube link i nepoznato rezervisano mesto su greške', () => {
  assert.ok(has(check(post({ link: 'Watch the whole story, 2D animated: https://www.youtube.com/watch?v=e5QGFphahok' })), /pravi link videa/));
  assert.ok(has(check(post({ paras: [`${words(24, 'a')} {{THUMBNAIL}}.`, `${words(24, 'b')}.`] })), /nepoznato rezervisano mesto \{\{THUMBNAIL\}\}/));
});

test(`hashtagovi: poslednji red, ${RULES.minTags}–${RULES.maxTags}, sa ${RULES.brandTag}`, () => {
  assert.ok(has(check(post({ tags: null })), /poslednji red su hashtagovi/));
  assert.ok(has(check(post({ tags: '#AnimatedTales' })), /hashtagova ima 1/));
  assert.ok(has(check(post({ tags: '#AnimatedTales #A #B #C' })), /hashtagova ima 4/));
  assert.ok(has(check(post({ tags: '#History #MansaMusa' })), /moraju da imaju #AnimatedTales/));
  assert.ok(has(check(post({ tags: '#AnimatedTales #Mansa-Musa' })), /samo slova i brojeve/));
  assert.deepEqual(check(post({ tags: '#animatedtales #MansaMusa' })).errors, [], 'velika slova u brendu nisu bitna');
});

// ---------------------------------------------------------------- tekst

test('markdown ne postoji u YouTube postu', () => {
  assert.ok(has(check(post({ paras: [`${words(20, 'a')} [the video](https://x.y).`, `${words(24, 'b')}.`] })), /markdown link/));
  assert.ok(has(check(post({ paras: [`${words(20, 'a')} **gold**.`, `${words(24, 'b')}.`] })), /podebljano/));
  assert.ok(has(check(post({ paras: ['## The gold', `${words(30, 'a')}.`, `${words(24, 'b')}.`] })), /naslov „# …"/));
});

test(`dužina: ${RULES.minWords}–${RULES.maxWords} reči (linija za pretragu + pasusi)`, () => {
  assert.ok(has(check(post({ paras: [`${words(10, 'a')}.`] })), /reči .* najmanje 50/));
  assert.ok(has(check(post({ paras: [`${words(80, 'a')}.`, `${words(80, 'b')}.`] })), /reči .* najviše 150/));
});

test('post koji prepisuje skriptu pada; description samo upozorava', () => {
  const copied = `${words(5, 'a')} gave away so much gold that one chronicler says the price of gold stayed low for twelve years.`;
  const script = 'In 1324 a king from West Africa rode into Cairo and gave away so much gold that, one chronicler says, the price of gold stayed low for twelve years.';
  const res = check(post({ paras: [copied, `${words(10, 'b')}.`] }), { ...ctx, script });
  assert.ok(has(res, /ponavlja skriptu/));
  const publishText = `DESCRIPTION:\n${copied}\n\nChapters:\n0:00 A`;
  const res2 = check(post({ paras: [copied, `${words(10, 'b')}.`] }), { ...ctx, publishText });
  assert.ok(!has(res2, /skriptu/));
  assert.ok(res2.warnings.some((w) => /description/.test(w)));
});

test('fillText: {{VIDEO_URL}} -> pravi link, ostalo netaknuto', () => {
  const p = parseCommunity(post());
  const out = fillText(p, 'https://www.youtube.com/watch?v=abcdefghijk');
  assert.ok(out.includes('2D animated: https://www.youtube.com/watch?v=abcdefghijk\n\n#AnimatedTales'));
  assert.ok(!out.includes(PH_VIDEO));
  assert.ok(!out.includes('image:'), 'front matter ne ide u YouTube');
});

// ---------------------------------------------------------------- image: i posted:

test('parseTime', () => {
  assert.equal(parseTime('1:23'), 83);
  assert.equal(parseTime('1:23.5'), 83.5);
  assert.equal(parseTime('0:01:23'), 83);
  assert.equal(parseTime('83.5'), 83.5);
  assert.equal(parseTime('1m23'), null);
});

test('parseImageSpec: kadar iz videa traži trenutak, slika ga ne nosi', () => {
  assert.deepEqual(parseImageSpec('final.mp4 @ 1:23'), { file: 'final.mp4', kind: 'video', at: 83 });
  assert.deepEqual(parseImageSpec('shots/part15.mp4@2.5'), { file: 'shots/part15.mp4', kind: 'video', at: 2.5 });
  assert.deepEqual(parseImageSpec('shots/shot07.jpeg'), { file: 'shots/shot07.jpeg', kind: 'image' });
  assert.deepEqual(parseImageSpec('shots\\shot07.jpeg'), { file: 'shots/shot07.jpeg', kind: 'image' });
  assert.match(parseImageSpec('final.mp4').error, /traži trenutak/);
  assert.match(parseImageSpec('final.mp4 @ soon').error, /ne razumem trenutak/);
  assert.match(parseImageSpec('shots/shot07.jpeg @ 1:00').error, /samo uz video/);
  assert.match(parseImageSpec('notes.md').error, /nije slika/);
  assert.match(parseImageSpec('../el-dorado/final.mp4 @ 1:00').error, /unutar foldera epizode/);
  assert.match(parseImageSpec('C:/x/final.mp4 @ 1:00').error, /unutar foldera epizode/);
  assert.match(parseImageSpec('').error, /obavezna/);
});

test('parsePosted i setPosted', () => {
  assert.equal(parsePosted(''), null);
  assert.deepEqual(parsePosted('2026-11-28'), { date: '2026-11-28', url: null });
  assert.deepEqual(parsePosted('2026-11-28 https://www.youtube.com/post/UgkxAbC'), { date: '2026-11-28', url: 'https://www.youtube.com/post/UgkxAbC' });
  assert.match(parsePosted('juče').error, /GGGG-MM-DD/);
  assert.match(parsePosted('2026-11-28 https://example.com/x').error, /nije YouTube/);
  assert.ok(has(check(post({ front: '---\nimage: final.mp4 @ 1:23\nposted: juče\n---' })), /posted:/));

  const done = setPosted(post(), '2026-11-28', 'https://www.youtube.com/post/UgkxAbC');
  assert.equal(parseCommunity(done).meta.posted, '2026-11-28 https://www.youtube.com/post/UgkxAbC');
  assert.equal(parseCommunity(done).text, parseCommunity(post()).text, 'tekst posta ostaje isti');
  const added = setPosted(post({ front: '---\nimage: final.mp4 @ 1:23\n---' }), '2026-11-28');
  assert.equal(parseCommunity(added).meta.posted, '2026-11-28');
  assert.throws(() => setPosted(SEARCH, '2026-11-28'), /front matter/);
});

// ---------------------------------------------------------------- epizoda na disku

function episodeDir({ community = post(), files = {}, episode = { protagonists: ['Mansa Musa'], endcard_file: 'shots/shot35.jpeg' }, medium } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'at-community-'));
  const dir = path.join(root, 'mansa-musa');
  fs.mkdirSync(path.join(dir, 'shots'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'episode.json'), JSON.stringify(episode));
  if (community !== null) fs.writeFileSync(path.join(dir, 'community.md'), community);
  if (medium) fs.writeFileSync(path.join(dir, 'medium.json'), JSON.stringify(medium));
  for (const [f, content] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), content);
  return { root, dir };
}

test('checkEpisode: bez community.md samo javlja da ga nema', () => {
  const { root, dir } = episodeDir({ community: null });
  try {
    assert.deepEqual(checkEpisode(dir), { exists: false, errors: [], warnings: [], stats: null });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('checkEpisode: izvor slike mora da postoji dok post nije objavljen', () => {
  const { root, dir } = episodeDir();
  try {
    assert.ok(has(checkEpisode(dir), /izvor slike ne postoji: final.mp4/));
    fs.writeFileSync(path.join(dir, 'final.mp4'), 'x');
    assert.deepEqual(checkEpisode(dir).errors, []);
    fs.rmSync(path.join(dir, 'final.mp4'));
    fs.writeFileSync(path.join(dir, 'community.md'), setPosted(post(), '2026-11-28'));
    assert.deepEqual(checkEpisode(dir).errors, [], 'posle objave medij sme da nestane (disk.mjs)');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('checkEpisode: end kartica nije slika posta', () => {
  const { root, dir } = episodeDir({
    community: post({ front: '---\nimage: shots/shot35.jpeg\nposted:\n---' }),
    files: { 'shots/shot35.jpeg': 'x' },
  });
  try {
    assert.ok(has(checkEpisode(dir), /end kartica/));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('pendingEpisodes: neobjavljeni postovi, sa oznakom da li je video javan', () => {
  const { root, dir } = episodeDir({ medium: { video_id: 'e5QGFphahok', status: 'published' } });
  const done = path.join(root, 'el-dorado');
  fs.mkdirSync(done);
  fs.writeFileSync(path.join(done, 'community.md'), setPosted(post(), '2026-11-28'));
  fs.mkdirSync(path.join(root, 'tyr-and-fenrir'));
  try {
    const list = pendingEpisodes(root);
    assert.deepEqual(list.map((e) => [e.slug, e.videoPublic]), [['mansa-musa', true]]);
    assert.equal(list[0].dir, dir);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('parseArgs', () => {
  assert.deepEqual(parseArgs(['episodes/x']), { dir: 'episodes/x', action: 'check', video: null, url: null });
  assert.equal(parseArgs(['episodes/x', '--print', '--video', 'abc']).video, 'abc');
  assert.equal(parseArgs(['episodes/x', '--print']).action, 'print');
  assert.equal(parseArgs(['episodes/x', '--image']).action, 'image');
  assert.deepEqual(parseArgs(['episodes/x', '--posted', 'https://www.youtube.com/post/U']), { dir: 'episodes/x', action: 'posted', video: null, url: 'https://www.youtube.com/post/U' });
  assert.equal(parseArgs(['episodes/x', '--posted']).url, null);
  assert.equal(parseArgs(['--pending']).action, 'pending');
  assert.throws(() => parseArgs(['episodes/x', '--post']), /nepoznata opcija --post/);
});
