// tests/contract.test.mjs
//
//   node --test tests/
//
// `tools/contract.mjs` je izvršni oblik ugovora, pa mu većinu pokrivenosti daju testovi
// potrošača (lint, render, shotlist, beatplan). Ovde stoji ono što nema svog potrošača:
// režim rendera (`render_mode` / `still_motion`, schemas.md §3.3.2) i granica prikaza koju
// still kadar pomera.
//
// Jedna odluka koju ovi testovi čuvaju: **odsutno `render_mode` znači `clip`**. Da je
// obrnuto — ili da je polje obavezno — svaki zatečeni `storyboard.json` bi u trenutku
// uvođenja polja postao nevažeći, a `schema_version` bi morao na 3.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  GEN_COST, GEN_TIERS, LIMITS, RENDER_MODES, STILL_MOTIONS, STILL_MOTION_CAMERA,
  animLimits, assertDisplayable, genCost, genLen, isClip, isScene, isStill, renderMode, sceneSource,
  YT_LANGS, YT_LIMITS, YT_SNIPPET_WRITABLE, YT_CAPTION_NAMES, ytTagsLength, ytTextErrors,
  youtubeStateErrors, localizeMetaErrors, localizePackErrors,
  BOT_CATEGORIES, BOT_DONE_CAP, botVideosErrors, botInboxErrors, botOutboxErrors, botStateErrors,
  titleKey,
} from '../tools/contract.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GOOD = path.join(HERE, 'fixtures', 'good-episode', 'storyboard.json');

const load = () => JSON.parse(fs.readFileSync(GOOD, 'utf8'));

/** Prvi shot fixture-a, prebačen u still režim. */
function stillShot(sb) {
  const s = sb.beats[0].shots[0];
  s.render_mode = 'still';
  s.still_motion = 'push';
  s.animation_prompt = null;
  s.motion_budget = null;
  s.ingredient_image = null;
  s.source_file = `shots/shot${s.shot_id}.jpeg`;
  s.use_in = 0;
  s.use_out = s.use_len;
  return s;
}

// ---------------------------------------------------------------- režim

test('renderMode: odsutno, null i "clip" su ista stvar — zatečeni storyboard ostaje validan', () => {
  assert.equal(renderMode({}), 'clip');
  assert.equal(renderMode({ render_mode: null }), 'clip');
  assert.equal(renderMode({ render_mode: 'clip' }), 'clip');
  assert.equal(isStill({}), false);
});

test('renderMode: "still" se prepoznaje', () => {
  assert.equal(renderMode({ render_mode: 'still' }), 'still');
  assert.equal(isStill({ render_mode: 'still' }), true);
});

test('rečnici: tri režima, pet pokreta, i svaki pokret ima parnjak u camera_motion', () => {
  assert.deepEqual(RENDER_MODES, ['clip', 'still', 'scene']);
  assert.deepEqual(STILL_MOTIONS, ['push', 'pull', 'pan-left', 'pan-right', 'hold']);
  for (const m of STILL_MOTIONS) {
    assert.equal(typeof STILL_MOTION_CAMERA[m], 'string', `${m} nema očekivan camera_motion`);
  }
  assert.equal(Object.keys(STILL_MOTION_CAMERA).length, STILL_MOTIONS.length);
});

test('isClip / isStill / isScene: za svaki režim je tačan tačno jedan', () => {
  const cases = [[{}, 'clip'], [{ render_mode: null }, 'clip'], [{ render_mode: 'still' }, 'still'], [{ render_mode: 'scene' }, 'scene']];
  for (const [shot, want] of cases) {
    assert.deepEqual([isClip(shot), isStill(shot), isScene(shot)], ['clip', 'still', 'scene'].map((m) => m === want));
  }
});

test('scena: 3–30 s, a izvor nosi ime scene, ne broj shota', () => {
  assert.deepEqual(LIMITS.sceneUseLen, { min: 3.0, max: 30.0 });
  assert.equal(sceneSource('date-2'), 'shots/scene-date-2.mp4');
});

test('assertDisplayable: scena traži ime u obliku sluga i nema still_motion', () => {
  const sb = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', 'still-episode', 'storyboard.json'), 'utf8'));
  const s = sb.beats[0].shots[2];
  Object.assign(s, { render_mode: 'scene', scene: 'date-2', still_motion: null, image_prompt: null,
    animation_prompt: null, gen_len: null, source_file: sceneSource('date-2') });
  assert.doesNotThrow(() => assertDisplayable(sb));
  s.scene = 'Date 2';
  assert.throws(() => assertDisplayable(sb), /shot 03: scene "Date 2"/);
  s.scene = 'date-2'; s.still_motion = 'push';
  assert.throws(() => assertDisplayable(sb), /shot 03: still_motion "push" na sceni/);
});

test('granice trajanja: still je uži raspon od klipa, sa nižim podom', () => {
  // Omni 1.2 Flash (2026-11-21): klip do 15s; 10s je granica jeftine sekunde, ne plafon.
  assert.deepEqual(LIMITS.useLen, { min: 3.0, max: 15.0 });
  assert.equal(LIMITS.longClip, 10.0);
  assert.deepEqual(LIMITS.stillUseLen, { min: 2.5, max: 9.0 });
});

// ---------------------------------------------------------------- lestvica generisanja i cena (Omni 1.2)

test('GEN_TIERS: svaka cela sekunda od 3 do 15, ukupno 13', () => {
  assert.deepEqual(GEN_TIERS, [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
  assert.equal(GEN_TIERS[0], LIMITS.useLen.min);
  assert.equal(GEN_TIERS.at(-1), LIMITS.useLen.max);
});

test('genLen: najmanja cela sekunda koja pokriva use_len; preko 15s nema odgovora', () => {
  assert.equal(genLen(3), 3);
  assert.equal(genLen(3.0004), 3, 'EPS: 3.0004s je i dalje 3s, ne 4s');
  assert.equal(genLen(4.084), 5, 'sa lestvicom 4/6/8/10 ovo je bilo 6s');
  assert.equal(genLen(4.62), 5);
  assert.equal(genLen(7.2), 8);
  assert.equal(genLen(10), 10);
  assert.equal(genLen(10.5), 11);
  assert.equal(genLen(15), 15);
  assert.equal(genLen(15.01), null);
});

test('genCost: 3 kr/s do 10s, 6 kr/s iznad — tabela koju je Flow objavio', () => {
  const flow = { 3: 9, 4: 12, 5: 15, 6: 18, 7: 21, 8: 24, 9: 27, 10: 30, 11: 36, 12: 42, 13: 48, 14: 54, 15: 60 };
  assert.deepEqual(GEN_COST, flow);
  for (const [s, cr] of Object.entries(flow)) assert.equal(genCost(Number(s)), cr, `${s}s`);
});

test('genCost: klip od 15s kosta koliko dva od 10s, a sekunda iznad 10s je duplo skuplja', () => {
  assert.equal(genCost(15), 2 * genCost(10));
  assert.equal(genCost(11) - genCost(10), 6);
  assert.equal(genCost(10) - genCost(9), 3);
});

test('animLimits: iznad 10s generisanja plafon P2 raste, do 10s ostaje 600', () => {
  assert.deepEqual(animLimits(10).hard, LIMITS.animWords);
  assert.deepEqual(animLimits(3).hard, { min: 60, max: 600 });
  assert.deepEqual(animLimits(11).hard, LIMITS.animWordsLong);
  assert.deepEqual(animLimits(15).soft, LIMITS.animSoftLong);
  assert.equal(animLimits(undefined).hard.max, 600, 'shot bez gen_len dobija obican plafon');
  assert.ok(LIMITS.animWordsLong.max > LIMITS.animWords.max);
});

// ---------------------------------------------------------------- prikaz

test('assertDisplayable: still shot sa animation_prompt = null je prikaziv', () => {
  const sb = load();
  stillShot(sb);
  assert.doesNotThrow(() => assertDisplayable(sb));
});

test('assertDisplayable: animation_prompt = null na CLIP shotu i dalje pada', () => {
  const sb = load();
  sb.beats[0].shots[0].animation_prompt = null;
  assert.throws(() => assertDisplayable(sb), /animation_prompt/);
});

test('assertDisplayable: nepoznat render_mode je razlog da alat stane', () => {
  const sb = load();
  sb.beats[0].shots[0].render_mode = 'kenburns';
  assert.throws(() => assertDisplayable(sb), /render_mode/);
});

test('assertDisplayable: still shot bez still_motion pada — prikaz bi ispisao undefined', () => {
  const sb = load();
  const s = stillShot(sb);
  delete s.still_motion;
  assert.throws(() => assertDisplayable(sb), /still_motion/);
});

test('assertDisplayable: still_motion van enuma pada', () => {
  const sb = load();
  stillShot(sb).still_motion = 'zoom-out';
  assert.throws(() => assertDisplayable(sb), /still_motion/);
});

// ---------------------------------------------------------------- claims.json (schemas.md §6)
//
// Odluke koje ovi testovi čuvaju: `full` traži putanju teksta, a tekst sme samo pod
// `.cache/sources/` (van gita, pravilo 8); `weight` je trijaža, ne snaga dokaza, pa za snagu
// polje ne postoji; stavka bez citata nije stavka.

import {
  CLAIM_CATEGORIES, CLAIM_WEIGHTS, SCRIPT_LIMITS, SOURCE_KINDS, SOURCE_STATUSES, claimsErrors,
} from '../tools/contract.mjs';

const CLAIMS = path.join(HERE, 'fixtures', 'factcheck-ok', 'claims.json');
const claimsDoc = () => JSON.parse(fs.readFileSync(CLAIMS, 'utf8'));

test('claims.json: rečnici — tri vrste tvrdnje, trijaža E/S/O, tri vrste i tri statusa izvora', () => {
  assert.deepEqual(CLAIM_CATEGORIES, ['RECORD', 'TRADITION', 'INTERPRETATION']);
  assert.deepEqual(CLAIM_WEIGHTS, ['E', 'S', 'O']);
  assert.deepEqual(SOURCE_KINDS, ['primary', 'secondary', 'tertiary']);
  assert.deepEqual(SOURCE_STATUSES, ['full', 'summary', 'not_read']);
  assert.deepEqual(SCRIPT_LIMITS.outroWords, { min: 30, max: 42 });
});

test('claims.json: fixture prolazi ugovor', () => {
  assert.deepEqual(claimsErrors(claimsDoc()), []);
});

test('claims.json: koren bez terms, sources ili claims pada odmah', () => {
  assert.match(claimsErrors({ sources: [], claims: [] }).join('\n'), /terms/);
  assert.match(claimsErrors([]).join('\n'), /koren/);
});

test('claims.json: full bez putanje teksta i tekst van .cache/sources/ padaju', () => {
  const a = claimsDoc();
  a.sources[0].cache = null;
  assert.match(claimsErrors(a).join('\n'), /S1: status full traži cache/);
  const b = claimsDoc();
  b.sources[0].cache = 'sources/S1.txt';
  assert.match(claimsErrors(b).join('\n'), /S1: cache mora biti pod \.cache\/sources\//);
});

test('claims.json: stavka bez citata, sa nepostojećim izvorom ili van rečnika pada', () => {
  const d = claimsDoc();
  d.claims[0].support = [];
  d.claims[1].support[0].source = 'S9';
  d.claims[2].weight = 'HIGH';
  d.claims[3].category = 'FACT';
  const errs = claimsErrors(d).join('\n');
  assert.match(errs, /C01: support mora imati bar jedan izvor/);
  assert.match(errs, /C02: support\[0\]\.source "S9"/);
  assert.match(errs, /C03: weight "HIGH"/);
  assert.match(errs, /C04: category "FACT"/);
});

test('claims.json: duplirani id i terms ka nepostojećoj stavci padaju', () => {
  const d = claimsDoc();
  d.claims[1].id = 'C01';
  d.terms.Campion = 'C99';
  const errs = claimsErrors(d).join('\n');
  assert.match(errs, /C01: id nije jedinstven/);
  assert.match(errs, /terms\["Campion"\]: "C99"/);
});

// ---------------------------------------------------------------- YouTube upis i prevodi (schemas.md §7)

const fixture = (name) => JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', name), 'utf8'));

test('YouTube rečnici: jezici es/pt/hi, granice API-ja, allowlista snippet-a za upis', () => {
  assert.deepEqual(YT_LANGS, ['es', 'pt', 'hi']);
  assert.deepEqual(YT_LIMITS, { title: 100, descriptionBytes: 5000, tags: 500 });
  assert.deepEqual(YT_SNIPPET_WRITABLE, ['title', 'categoryId', 'description', 'tags', 'defaultLanguage', 'defaultAudioLanguage']);
  for (const l of ['en', ...YT_LANGS]) assert.ok(YT_CAPTION_NAMES[l], l);
});

test('ytTagsLength: tag sa razmakom nosi navodnike, zarezi između tagova se broje', () => {
  assert.equal(ytTagsLength([]), 0);
  assert.equal(ytTagsLength(['History']), 7);
  assert.equal(ytTagsLength(['a b', 'c']), 5 + 1 + 1);
});

test('ytTextErrors: naslov do 100 znakova, opis do 5000 bajtova (hindi je 3 bajta po slovu), bez < i >', () => {
  assert.deepEqual(ytTextErrors({ title: 'Emu War', description: 'ok', tags: ['History'] }), []);
  assert.match(ytTextErrors({ title: 'x'.repeat(101) }).join('\n'), /naslov.*101/);
  assert.match(ytTextErrors({ title: '' }).join('\n'), /naslov je prazan/);
  assert.match(ytTextErrors({ title: 'a <b>' }).join('\n'), /naslov.*< ili >/);
  assert.deepEqual(ytTextErrors({ title: 'a', description: 'क'.repeat(1666) }), []); // 4998 bajtova
  assert.match(ytTextErrors({ title: 'a', description: 'क'.repeat(1667) }).join('\n'), /opis.*5001 bajtova/);
  assert.match(ytTextErrors({ title: 'a', description: 'x > y' }).join('\n'), /opis.*< ili >/);
  assert.match(ytTextErrors({ title: 'a', tags: ['x'.repeat(501)] }).join('\n'), /tagovi.*501/);
});

test('youtube.json: fixture prolazi ugovor', () => {
  assert.deepEqual(youtubeStateErrors(fixture('youtube.sample.json')), []);
});

test('youtube.json: video_id obavezan, privatnost iz rečnika, titlovi samo za en i YT_LANGS sa id i sha', () => {
  const d = fixture('youtube.sample.json');
  delete d.video_id;
  d.privacy = 'secret';
  d.captions.fr = { id: 'x', sha: 'ab' };
  d.captions.es = { id: '', sha: 'nije-hex' };
  d.ai_disclosure = 'yes';
  d.title_n = 0;
  const errs = youtubeStateErrors(d).join('\n');
  assert.match(errs, /video_id/);
  assert.match(errs, /privacy "secret"/);
  assert.match(errs, /captions\.fr/);
  assert.match(errs, /captions\.es: id/);
  assert.match(errs, /captions\.es: sha/);
  assert.match(errs, /ai_disclosure/);
  assert.match(errs, /title_n/);
  assert.match(youtubeStateErrors([]).join('\n'), /koren/);
});

test('youtube.json: dopuna postojećeg videa sme da nema privatnost, naslov ni thumbnail (null)', () => {
  const d = { video_id: 'T1dXXCCkmfI', privacy: null, publish_at: null, title_n: null, thumbnail: null,
    thumbnail_sha: null, ai_disclosure: null, captions: {} };
  assert.deepEqual(youtubeStateErrors(d), []);
});

test('localize/meta.json: fixture prolazi ugovor', () => {
  assert.deepEqual(localizeMetaErrors(fixture('localize-meta.sample.json')), []);
});

test('localize/meta.json: fali jezik, pogrešan hash, rečnik bez jezika i predug naslov padaju', () => {
  const d = fixture('localize-meta.sample.json');
  delete d.langs.hi;
  d.source_hash = 'abc';
  delete d.glossary.Meredith.pt;
  d.langs.es.title = 'x'.repeat(101);
  d.prompt_version = '1';
  const errs = localizeMetaErrors(d).join('\n');
  assert.match(errs, /langs\.hi/);
  assert.match(errs, /source_hash/);
  assert.match(errs, /glossary\["Meredith"\]\.pt/);
  assert.match(errs, /langs\.es:.*naslov/);
  assert.match(errs, /prompt_version/);
  assert.match(localizeMetaErrors(null).join('\n'), /koren/);
});

test('localize/pack.json: fixture prolazi; fali naslov, povratni prevod ili jezik pada', () => {
  assert.deepEqual(localizePackErrors(fixture('localize-pack.sample.json')), []);
  const d = fixture('localize-pack.sample.json');
  delete d.langs.hi;
  delete d.langs.es.titles['2'];
  d.langs.pt.titles['1'].back = '';
  d.content_hash = 'abc';
  const errs = localizePackErrors(d).join('\n');
  assert.match(errs, /langs\.hi/);
  assert.match(errs, /langs\.es\.titles\.2: naslov je prazan/);
  assert.match(errs, /langs\.pt\.titles\.1: nema povratnog/);
  assert.match(errs, /content_hash/);
  assert.match(localizePackErrors({ ...fixture('localize-pack.sample.json'), titles_en: {} }).join('\n'), /titles_en/);
  assert.match(localizePackErrors(null).join('\n'), /koren/);
});

// ---- bot/ — odgovori na komentare (schemas.md §8, 9. dec 2026) ----

const BOT_SLUGS = new Set(['emu-war', 'mansa-musa', 'croesus']);
const EPISODE_SLUGS = new Set(fs.readdirSync(path.join(HERE, '..', 'episodes'), { withFileTypes: true })
  .filter((d) => d.isDirectory()).map((d) => d.name));

test('bot: rečnik kategorija i plafon stanja', () => {
  assert.deepEqual(BOT_CATEGORIES, ['a', 'b', 'c', 'd', 'other']);
  assert.equal(BOT_DONE_CAP, 1000);
});

test('bot: sva četiri fixture-a prolaze ugovor', () => {
  assert.deepEqual(botVideosErrors(fixture('bot-videos.sample.json'), BOT_SLUGS), []);
  assert.deepEqual(botInboxErrors(fixture('bot-inbox.sample.json')), []);
  assert.deepEqual(botOutboxErrors(fixture('bot-outbox.sample.json')), []);
  assert.deepEqual(botStateErrors(fixture('bot-state.sample.json')), []);
});

test('bot videos.json: ključ je YouTube ID od 11 znakova, vrednost slug epizode ili null', () => {
  assert.match(botVideosErrors({ abc: 'emu-war' }, BOT_SLUGS).join('\n'), /"abc".*YouTube ID/);
  assert.match(botVideosErrors({ T1dXXCCkmfI: 'nema-te' }, BOT_SLUGS).join('\n'), /T1dXXCCkmfI.*nema-te/);
  assert.match(botVideosErrors({ T1dXXCCkmfI: 7 }, BOT_SLUGS).join('\n'), /T1dXXCCkmfI/);
  assert.deepEqual(botVideosErrors({ T1dXXCCkmfI: null }, BOT_SLUGS), []);
  assert.match(botVideosErrors([], BOT_SLUGS).join('\n'), /koren/);
});

test('bot inbox: polja tačno po ugovoru, bez autora; ID-jevi jedinstveni', () => {
  const d = fixture('bot-inbox.sample.json');
  d[0].author = 'Neko';
  d[1].comment_id = d[0].comment_id;
  const errs = botInboxErrors(d).join('\n');
  assert.match(errs, /\[0\].*author/);
  assert.match(errs, /comment_id.*ponavlja/);

  const e = fixture('bot-inbox.sample.json');
  e[0].video_id = 'kratko';
  e[0].published_at = 'juče';
  e[0].slug = 'Emu War';
  e[1].text = '';
  delete e[1].video_title;
  const errs2 = botInboxErrors(e).join('\n');
  assert.match(errs2, /\[0\].*video_id/);
  assert.match(errs2, /\[0\].*published_at/);
  assert.match(errs2, /\[0\].*slug/);
  assert.match(errs2, /\[1\].*text/);
  assert.match(errs2, /\[1\].*video_title/);
  assert.match(botInboxErrors({}).join('\n'), /niz/);
});

test('bot outbox: skip sa tekstom odgovora i nepoznata kategorija padaju', () => {
  const d = fixture('bot-outbox.sample.json');
  d[1].reply = 'Thanks!';
  assert.match(botOutboxErrors(d).join('\n'), /\[1\].*skip.*reply/);

  const e = fixture('bot-outbox.sample.json');
  e[0].category = 'e';
  assert.match(botOutboxErrors(e).join('\n'), /\[0\].*category "e"/);

  const f = fixture('bot-outbox.sample.json');
  f[0].decision = 'maybe';
  f[0].evidence = [{ file: 'kb/emu-war.md' }];
  f[1].reason = 3;
  const errs = botOutboxErrors(f).join('\n');
  assert.match(errs, /\[0\].*decision "maybe"/);
  assert.match(errs, /\[0\].*evidence\[0\]/);
  assert.match(errs, /\[1\].*reason/);
});

test('bot outbox: reply mora da ima tekst', () => {
  const d = fixture('bot-outbox.sample.json');
  d[0].reply = '  ';
  assert.match(botOutboxErrors(d).join('\n'), /\[0\].*reply.*prazan/);
});

test('bot state: najviše 1.000 stavki u done, bez razloga i autora', () => {
  const d = fixture('bot-state.sample.json');
  d.done = Array.from({ length: 1001 }, (_, i) => ({ id: `c${i}`, at: '2026-12-09T02:19:40.000Z', posted: false }));
  assert.match(botStateErrors(d).join('\n'), /done.*1001.*1000/);

  const e = fixture('bot-state.sample.json');
  e.version = 2;
  e.last_ok_started_at = 'nekad';
  e.done[0].reason = 'link';
  e.done[1].posted = 'da';
  const errs = botStateErrors(e).join('\n');
  assert.match(errs, /version/);
  assert.match(errs, /last_ok_started_at/);
  assert.match(errs, /done\[0\].*reason/);
  assert.match(errs, /done\[1\].*posted/);
  assert.deepEqual(botStateErrors({ version: 1, last_ok_started_at: null, done: [] }), []);
});

test('bot/videos.json u repou: svaki ključ je YouTube ID, svaki slug postoji u episodes/', () => {
  const videos = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'bot', 'videos.json'), 'utf8'));
  assert.deepEqual(botVideosErrors(videos, EPISODE_SLUGS), []);
  assert.ok(Object.keys(videos).length >= 40, 'mapa pokriva duge videe i Shortove sa snimka 5. dec');
});

// ---------------------------------------------------------------- titleKey (11. dec 2026)

test('titleKey: isti naslov sa YouTube-a i iz publish.md daje isti ključ (crte, navodnici, hashtagovi, veličina slova)', () => {
  const want = 'the battle of marathon - the battle won';
  assert.equal(titleKey('The Battle of Marathon - The Battle Won #history #greece'), want);
  assert.equal(titleKey('the battle of marathon — the battle won'), want);
  assert.equal(titleKey('“The Slow One”: Hephaestus’s Net, 10,000 Rounds?'), '"the slow one" hephaestus\'s net 10 000 rounds');
});

test('titleKey: naslov samo od hashtagova i emodžija nema ključ', () => {
  assert.equal(titleKey('#shorts 😱'), '');
  // ❤️ nosi nevidljiv birač varijante (U+FE0F), koji ne sme da ostane kao „ključ".
  assert.equal(titleKey('#shorts ❤️'), '');
});
