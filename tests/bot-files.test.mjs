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
import { buildKb, episodeIndex, hasLink } from '../tools/yt-reply.mjs';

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
