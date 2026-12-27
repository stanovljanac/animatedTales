// tests/bot-files.test.mjs
//
//   node --test tests/bot-files.test.mjs
//
// Ručno pisani fajlovi bota (bot/faq.md, bot/rules.md) su javni i Claude ih čita kao jedino znanje i
// uputstvo. Testovi čuvaju tri odluke vlasnika od 9. dec 2026: bez linkova i @ (bot ih nikad ne šalje, pa ih
// ni ne uči), bez imena vlasnika (ni u bazi znanja koju gradi --fetch) i bez obećanja u njegovo ime.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { BOT_CATEGORIES } from '../tools/contract.mjs';
import { buildKb, claimsNoVideo, episodeIndex, hasLink } from '../tools/yt-reply.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const FAQ = read('bot/faq.md');
const RULES = read('bot/rules.md');

/** Ime vlasnika se čita iz AGENTS.md („vlasnikom (Ime)"), da se ne upisuje ni u ovaj test. */
const OWNER = read('docs/AGENTS.md').match(/vlasnikom \(([^)]+)\)/)[1];

/**
 * Putanje fajlova (`bot/run/outbox.json`, `kb/<slug>.md`) nisu linkovi, a filter linkova ih namerno hvata
 * (reč, tačka, dva slova). Zato se pre provere uklanjaju; sve ostalo mora da prođe isti filter kao odgovor.
 */
const withoutPaths = (s) => s.replace(/[\w<>./-]+\.(?:md|json|mjs|yml)\b/g, ' ');

test('bot/faq.md i bot/rules.md: bez linka i bez @', () => {
  for (const [name, text] of [['faq.md', FAQ], ['rules.md', RULES]]) {
    const bad = withoutPaths(text).split('\n').filter((l) => hasLink(l));
    assert.deepEqual(bad, [], `${name}: red sa linkom`);
    assert.ok(!text.includes('@'), `${name}: sadrži @`);
  }
});

test('bot/rules.md: navodi izlazni fajl i sva polja outbox-a i kategorije', () => {
  assert.ok(RULES.includes('bot/run/outbox.json'));
  for (const field of ['comment_id', 'decision', 'category', 'reply', 'evidence', 'reason', 'file', 'quote']) {
    assert.ok(RULES.includes(`\`${field}\``), `polje ${field}`);
  }
  for (const c of BOT_CATEGORIES) assert.ok(RULES.includes(`\`${c}\``), `kategorija ${c}`);
  assert.match(RULES, /bot\/run\/inbox\.json/);
  assert.match(RULES, /bot\/faq\.md/);
});

test('bot/faq.md: alati su navedeni u jednom pasusu koji b-odgovor može doslovno da citira', () => {
  // U FAQ-u je odgovor jedan red ispod naslova pitanja, pa je pasus jedan red teksta.
  const paras = FAQ.split(/\r?\n/).map((p) => p.trim()).filter((p) => p && !p.startsWith('#') && !p.startsWith('<!--'));
  assert.ok(paras.some((p) => p.length >= 20 && p.includes('Google Flow') && p.includes('ElevenLabs')));
});

test('bot/faq.md: alati drugog kanala nisu na spisku (vlasnik, 10. dec)', () => {
  for (const t of ['three.js', 'Remotion', 'HyperFrames']) assert.ok(!FAQ.includes(t), t);
  assert.match(FAQ, /ffmpeg/);
  assert.match(FAQ, /Whisper/);
});

// Od 11. dec 2026 bot sam prepoznaje svaku epizodu sa diska, pa provera ide preko celog indeksa, a ne samo
// preko ručne mape (pregled grane: nova epizoda bi inače otišla Claude-u i u javne citate bez ove provere).
test('bez imena vlasnika u faq.md, rules.md i bazi znanja i glavnim likovima svake epizode koju bot prepoznaje', () => {
  const name = new RegExp(`\\b${OWNER}\\b`, 'i');
  assert.doesNotMatch(FAQ, name);
  assert.doesNotMatch(RULES, name);
  const index = episodeIndex(ROOT);
  const slugs = new Set([...Object.values(JSON.parse(read('bot/videos.json'))).filter(Boolean), ...index.map((e) => e.slug)]);
  assert.ok(slugs.size >= index.length && index.length > 0);
  for (const slug of slugs) assert.doesNotMatch(buildKb(slug).text, name, slug);
  for (const e of index) assert.doesNotMatch(e.names.flat().join(' '), name, e.slug);
});

test('bez obećanja u ime tvorca kanala (vlasnik, 9. dec)', () => {
  for (const text of [FAQ, RULES]) {
    assert.doesNotMatch(text, /creator (?:reads|will read|checks|will check|replies|will reply|answers)/i);
    assert.doesNotMatch(text, /suggestions[^.]*\bare read\b/i);
  }
});

test('faq.md nema ručni spisak epizoda: spisak pravi --fetch iz kanala (11. dec 2026)', () => {
  assert.ok(!FAQ.includes('### Which full episodes are on the channel?'));
  assert.ok(!FAQ.includes('### Do you have a video about a topic that is not on this list?'));
  assert.ok(!FAQ.includes('## Episodes on the channel'), 'prazan odeljak');
});

// Beleška za gledaoce je javna i bot je doslovno citira (vlasnik, 12. dec 2026).
test('viewer-notes.md svake epizode: bez linka, @ i hashtaga, sa pitanjima, i bez tvrdnje da nema videa', () => {
  const dirs = fs.readdirSync(path.join(ROOT, 'episodes')).filter((d) => fs.existsSync(path.join(ROOT, 'episodes', d, 'viewer-notes.md')));
  assert.ok(dirs.includes('greek-gods-compilation'));
  for (const d of dirs) {
    // HTML komentar (izvori, za agenta) ne ulazi u bazu, pa se ne proverava.
    const text = read(`episodes/${d}/viewer-notes.md`).replace(/\r\n/g, '\n').replace(/<!--[\s\S]*?-->/g, '');
    assert.deepEqual(text.split('\n').filter((l) => hasLink(l)), [], `${d}: red sa linkom`);
    assert.doesNotMatch(text, /@|(?:^|\s)#\p{L}/u, d);
    assert.match(text, /^## .+\?$/m, `${d}: bar jedno pitanje`);
    for (const s of text.split(/(?<=[.!?])\s+/)) assert.equal(claimsNoVideo(s, 'a'), false, `${d}: ${s}`);
  }
});

test('greek-gods-compilation/viewer-notes.md: ko je u videu i ko nedostaje', () => {
  const text = read('episodes/greek-gods-compilation/viewer-notes.md');
  for (const g of ['Zeus', 'Poseidon', 'Hades', 'Hera', 'Demeter', 'Hestia', 'Athena', 'Apollo', 'Artemis', 'Hephaestus', 'Aphrodite', 'Ares', 'Hermes', 'Dionysus']) {
    assert.match(text, new RegExp(`\\b${g}\\b`), g);
  }
});

test('rules.md: zaboravljeno i prijavljena greška su a kad baza odgovara; radni planovi se ne pominju', () => {
  assert.match(RULES, /A doubt, "you forgot X" or a reported mistake also belongs here when the knowledge base answers it directly/);
  assert.match(RULES, /a reported mistake that the knowledge base does not answer/);
  assert.match(RULES, /use one to three quotes, not more/);
  // Opus je na predlog teme dodavao „there is no promise…", što provera c odgovora odbija, pa bi bot ćutao.
  assert.match(RULES, /thank them for the idea, and nothing more[\s\S]*never write that there is no promise either/);
  assert.match(RULES, /Research notes also hold the creator's working plans[^.]*\.\s+Never mention or quote them\./);
});

test('rules.md imenuje bot/run/episodes.md kao izvor za b i kao file u evidence', () => {
  assert.match(RULES, /`bot\/run\/episodes\.md`: the channel's full episodes/);
  assert.match(RULES, /from `bot\/faq\.md` or `bot\/run\/episodes\.md` \(`b`\)/);
  assert.match(RULES, /\| `evidence` \|[^\n]*`bot\/run\/episodes\.md`/);
});

// Spisak dokazuje samo ono što je na njemu (pregled grane, 11. dec 2026: nije imenovao Mansa Musu ni Fenrira).
test('rules.md: bot nikad ne tvrdi da kanal nema video o temi; tema koje nema na spisku je c', () => {
  assert.doesNotMatch(RULES, /has no full episode on the channel yet/);
  assert.match(RULES, /Never say that the channel has no video, episode or Short about something/);
  assert.match(RULES, /When no line names it, the comment is a request for a topic: `c`\./);
});

// Vlasnik, 27. dec 2026: „I did not know about this…" na Berlinskom zidu je 25. dec završio kao `other`, pa je bot ćutao.
test('rules.md: prijateljska reakcija na priču je d, bez činjenica; rasprava i optužba ostaju other', () => {
  assert.match(RULES, /\| `d` \| Praise, thanks, or a friendly reaction to the story/);
  assert.match(RULES, /A loose date or detail inside a friendly reaction does not make it `other`/);
  assert.match(RULES, /state no historical fact, and neither confirm nor correct/);
  assert.match(RULES, /blames or insults a people, a country, a religion or a political side is `other`/);
});
