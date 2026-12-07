// tests/disk.test.mjs
//
//   node --test "tests/*.test.mjs"
//
// tools/disk.mjs: čišćenje regenerabilnog keša (.cache/video.mp4, seg/, ambient.wav) uz stroge
// zaštite. Testovi rade nad privremenim folderima, bez ffmpeg-a i mreže.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  dirSize, cacheTargets, regenProblems, newestMtimeMs, isActiveIn, isPublic, planClean, applyClean,
  CACHE_ALLOW, BACKUP_EXTRA_EXCLUDES, backupExcludes, backupArgs, backupCount, mergeBackupState, backupTargets,
} from '../tools/disk.mjs';
import { fileStamp } from '../tools/contract.mjs';

const okProbe = async () => ({ duration: 240 });

/** Epizoda sa svim ulazima potrebnim za ponovni assemble + keš koji se sme obrisati. */
function makeEpisode({ withShots = true, withFinal = true, cache = true, manifest = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at-disk-'));
  const w = (rel, content = 'x') => {
    const f = path.join(dir, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, content);
    return f;
  };
  w('episode.json', JSON.stringify({ final_file: 'final.mp4', narration_file: 'narration.mp3', endcard_file: null, ...manifest }));
  w('storyboard.json', JSON.stringify({ beats: [{ shots: [{ shot_id: '01', source_file: 'shots/part01.mp4' }, { shot_id: '02', source_file: 'shots/part02.mp4' }] }] }));
  w('timing.json', '{}');
  w('narration.mp3', 'n');
  if (withShots) { w('shots/part01.mp4', 'a'); w('shots/part02.mp4', 'b'); }
  if (withFinal) w('final.mp4', Buffer.alloc(2 * 1024 * 1024, 1));
  if (cache) {
    w('.cache/video.mp4', Buffer.alloc(1000, 1));
    w('.cache/ambient.wav', Buffer.alloc(500, 1));
    w('.cache/seg/s01.mp4', Buffer.alloc(700, 1));
    w('.cache/seg/s02.mp4', Buffer.alloc(300, 1));
    w('.cache/asr-words.json', '{"keep":true}');
    w('.cache/assemble.json', '{"keep":true}');
  }
  return dir;
}
const old = (dir) => { // sve starije od sat vremena
  const t = new Date(Date.now() - 3 * 3600 * 1000);
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); fs.utimesSync(p, t, t); } };
  walk(dir);
  return dir;
};

test('dirSize sabira fajlove rekurzivno, a nepostojeće je 0', () => {
  const dir = makeEpisode();
  assert.equal(dirSize(path.join(dir, '.cache/seg')), 1000);
  assert.equal(dirSize(path.join(dir, 'nema')), 0);
});

test('cacheTargets vraća samo tri regenerabilna dela, nikad asr-words.json ni assemble.json', () => {
  const dir = makeEpisode();
  const t = cacheTargets(dir);
  assert.deepEqual(t.map((x) => path.relative(dir, x.path).replace(/\\/g, '/')).sort(), ['.cache/ambient.wav', '.cache/seg', '.cache/video.mp4']);
  assert.equal(t.reduce((n, x) => n + x.bytes, 0), 1000 + 500 + 1000);
});

test('regenProblems je prazan kad ima sve ulaze', async () => {
  assert.deepEqual(await regenProblems(makeEpisode(), { probeFn: okProbe }), []);
});

test('regenProblems javlja klip iz storyboard.json koji nedostaje u shots/', async () => {
  const p = await regenProblems(makeEpisode({ withShots: false }), { probeFn: okProbe });
  assert.ok(p.some((m) => /shots\/part01\.mp4/.test(m)), p.join('|'));
});

test('regenProblems javlja da final_file ne postoji', async () => {
  const p = await regenProblems(makeEpisode({ withFinal: false }), { probeFn: okProbe });
  assert.ok(p.some((m) => /final/.test(m)));
});

test('regenProblems javlja final koji ffprobe ne prepoznaje', async () => {
  const bad = async () => { throw new Error('ffmpeg nije prepoznao fajl'); };
  const p = await regenProblems(makeEpisode(), { probeFn: bad });
  assert.ok(p.some((m) => /final/.test(m)));
});

test('regenProblems javlja narraciju i end karticu koje fale', async () => {
  const dir = makeEpisode({ manifest: { endcard_file: 'end.jpeg' } });
  fs.rmSync(path.join(dir, 'narration.mp3'));
  const p = await regenProblems(dir, { probeFn: okProbe });
  assert.ok(p.some((m) => /narration\.mp3/.test(m)));
  assert.ok(p.some((m) => /end\.jpeg/.test(m)));
});

test('regenProblems traži i intro_file kad je naveden', async () => {
  const dir = makeEpisode({ manifest: { intro_file: 'intro.mp4' } });
  const p = await regenProblems(dir, { probeFn: okProbe });
  assert.ok(p.some((m) => /intro\.mp4/.test(m)));
});

test('newestMtimeMs vraća najnoviju izmenu u celom folderu', () => {
  const dir = old(makeEpisode());
  const t = Date.now() - 1000;
  fs.utimesSync(path.join(dir, '.cache/seg/s01.mp4'), new Date(t), new Date(t));
  assert.ok(Math.abs(newestMtimeMs(dir) - t) < 2000);
});

test('isActiveIn prepoznaje proces koji piše u folder epizode, bez obzira na kosu crtu i velika slova', () => {
  const dir = 'F:\\AI\\Animated Tales\\episodes\\hero-twins';
  assert.equal(isActiveIn(dir, ['node tools/assemble.mjs episodes/hero-twins']), true);
  assert.equal(isActiveIn(dir, ['ffmpeg -i "f:/ai/animated tales/episodes/Hero-Twins/.cache/seg/a.mp4"']), true);
  assert.equal(isActiveIn(dir, ['node tools/assemble.mjs episodes/el-dorado']), false);
  assert.equal(isActiveIn(dir, []), false);
});

test('isPublic: medium.json, spisak iz config.json ili poklapanje sa feedom; inače ne', () => {
  const none = { mediumState: null, configPublished: [], feed: [], publishText: '' };
  assert.equal(isPublic('a', { ...none, mediumState: { video_id: 'abc' } }).public, true);
  assert.equal(isPublic('a', { ...none, configPublished: ['a'] }).public, true);
  const publishText = 'TITLE OPTIONS:\n1. The Real Title — angle\n\nDESCRIPTION:\nx\n\nHASHTAGS:\n#a';
  const feed = [{ id: 'v', title: 'The Real Title', isShort: false, description: '' }];
  assert.equal(isPublic('a', { ...none, feed, publishText }).public, true);
  assert.equal(isPublic('a', none).public, false);
  assert.equal(isPublic('a', { ...none, mediumState: {} }).public, false);
});

const ready = { now: Date.now(), quietMin: 30, public: { public: true, via: 'test' }, procs: [], probeFn: okProbe };

test('planClean: epizoda koja ispunjava sve uslove je za čišćenje i ima tačne bajtove', async () => {
  const dir = old(makeEpisode());
  const plan = await planClean(dir, ready);
  assert.equal(plan.eligible, true, plan.reasons.join('|'));
  assert.equal(plan.bytes, 2500);
});

test('planClean odbija epizodu koja nije javna', async () => {
  const plan = await planClean(old(makeEpisode()), { ...ready, public: { public: false } });
  assert.equal(plan.eligible, false);
  assert.ok(plan.reasons.some((r) => /javn/.test(r)));
});

test('planClean odbija epizodu sa svežom izmenom', async () => {
  const plan = await planClean(makeEpisode(), ready); // fajlovi upravo napravljeni
  assert.equal(plan.eligible, false);
  assert.ok(plan.reasons.some((r) => /izmen/.test(r)));
});

test('planClean odbija epizodu u kojoj radi proces', async () => {
  const dir = old(makeEpisode());
  const plan = await planClean(dir, { ...ready, procs: [`node tools/assemble.mjs ${dir}`] });
  assert.equal(plan.eligible, false);
  assert.ok(plan.reasons.some((r) => /proces/.test(r)));
});

test('planClean odbija epizodu čiji se keš ne može regenerisati', async () => {
  const plan = await planClean(old(makeEpisode({ withShots: false })), ready);
  assert.equal(plan.eligible, false);
  assert.ok(plan.reasons.some((r) => /shots\/part01\.mp4/.test(r)));
});

test('planClean: epizoda bez keša nema šta da čisti', async () => {
  const plan = await planClean(old(makeEpisode({ cache: false })), ready);
  assert.equal(plan.eligible, false);
  assert.ok(plan.reasons.some((r) => /keš/.test(r)));
});

test('applyClean briše tri regenerabilna dela, a asr-words.json i assemble.json ostaju', async () => {
  const dir = old(makeEpisode());
  const freed = applyClean(await planClean(dir, ready));
  assert.equal(freed, 2500);
  assert.equal(fs.existsSync(path.join(dir, '.cache/video.mp4')), false);
  assert.equal(fs.existsSync(path.join(dir, '.cache/seg')), false);
  assert.equal(fs.existsSync(path.join(dir, '.cache/ambient.wav')), false);
  assert.equal(fs.existsSync(path.join(dir, '.cache/asr-words.json')), true);
  assert.equal(fs.existsSync(path.join(dir, '.cache/assemble.json')), true);
  assert.equal(fs.existsSync(path.join(dir, 'final.mp4')), true);
  assert.equal(fs.existsSync(path.join(dir, 'shots/part01.mp4')), true);
});

test('applyClean ne dira ništa kad plan nije eligible', async () => {
  const dir = old(makeEpisode());
  const plan = await planClean(dir, { ...ready, public: { public: false } });
  assert.equal(applyClean(plan), 0);
  assert.equal(fs.existsSync(path.join(dir, '.cache/video.mp4')), true);
});

test('applyClean odbija putanju van .cache i van dozvoljenih imena (zaštita u dubini)', async () => {
  const dir = old(makeEpisode());
  const plan = await planClean(dir, ready);
  const evil = { ...plan, targets: [{ path: path.join(dir, 'final.mp4'), bytes: 1 }] };
  assert.throws(() => applyClean(evil), /nije dozvoljen/);
  const evil2 = { ...plan, targets: [{ path: path.join(dir, '.cache', '..', 'final.mp4'), bytes: 1 }] };
  assert.throws(() => applyClean(evil2), /nije dozvoljen/);
  assert.equal(fs.existsSync(path.join(dir, 'final.mp4')), true);
});

// ------------------------------------------------------------------ --backup (rclone, Faza 1, 6. dec 2026)

const CFG = { remote: 'gdrive:AnimatedTales', root: 'F:\\AI\\Animated Tales' };
const STAMP = '2026-12-06T221500';

test('fileStamp: lokalno vreme bez dvotačke (Windows ime foldera), do sekunde', () => {
  assert.equal(fileStamp(new Date(2026, 11, 6, 9, 5, 7)), '2026-12-06T090507');
  assert.doesNotMatch(fileStamp(new Date()), /:/);
});

test('backupArgs: rclone copy, nikad sync; izvor i odredište sa / putanjama', () => {
  const a = backupArgs('episodes/emu-war', CFG, STAMP);
  assert.equal(a[0], 'copy');
  assert.ok(!a.includes('sync'));
  assert.equal(a[1], 'F:/AI/Animated Tales/episodes/emu-war');
  assert.equal(a[2], 'gdrive:AnimatedTales/episodes/emu-war');
  for (const x of a) assert.doesNotMatch(x, /\\/, x);
});

test('backupArgs: remote bez foldera (gdrive:) ne dobija kosu crtu posle dvotačke', () => {
  const a = backupArgs('assets', { ...CFG, remote: 'gdrive:' }, STAMP);
  assert.equal(a[2], 'gdrive:assets');
  assert.equal(a[a.indexOf('--backup-dir') + 1], `gdrive:_stare/${STAMP}/assets`);
});

test('backupArgs: --exclude za svaki deo CACHE_ALLOW (fajl i folder) + concat.txt + medium/*.png', () => {
  const a = backupArgs('episodes/emu-war', CFG, STAMP);
  const ex = a.flatMap((x, i) => (x === '--exclude' ? [a[i + 1]] : []));
  for (const name of CACHE_ALLOW) {
    assert.ok(ex.includes(`/.cache/${name}`), name);
    assert.ok(ex.includes(`/.cache/${name}/**`), `${name}/**`);
  }
  assert.ok(ex.includes('/.cache/concat.txt'));
  assert.ok(ex.includes('/medium/*.png'));
  assert.deepEqual(ex, backupExcludes());
  assert.deepEqual(BACKUP_EXTRA_EXCLUDES, ['/.cache/concat.txt', '/medium/*.png']);
});

test('backupArgs: --backup-dir je folder po pokretanju i po epizodi — dva stampa ili dve epizode se ne gaze', () => {
  const dir = (rel, stamp) => { const a = backupArgs(rel, CFG, stamp); return a[a.indexOf('--backup-dir') + 1]; };
  assert.equal(dir('episodes/emu-war', STAMP), `gdrive:AnimatedTales/_stare/${STAMP}/episodes/emu-war`);
  assert.notEqual(dir('episodes/emu-war', '2026-12-06T221500'), dir('episodes/emu-war', '2026-12-06T221501'));
  assert.notEqual(dir('episodes/emu-war', STAMP), dir('episodes/marathon', STAMP));
});

test('backupArgs odbija stamp sa dvotačkom i remote bez dvotačke', () => {
  assert.throws(() => backupArgs('episodes/a', CFG, '2026-12-06T22:15:00'), /stamp/);
  assert.throws(() => backupArgs('episodes/a', { ...CFG, remote: 'AnimatedTales' }, STAMP), /remote/);
});

test('backupTargets: bez sluga sve epizode + assets; sa slugovima samo njih', () => {
  assert.deepEqual(backupTargets([], ['b', 'a']), ['episodes/a', 'episodes/b', 'assets']);
  assert.deepEqual(backupTargets(['emu-war'], ['a', 'emu-war']), ['episodes/emu-war']);
});

test('backupCount broji ono što ide na Drive: regenerabilni keš i medium/*.png su izuzeti', () => {
  const dir = makeEpisode();
  fs.writeFileSync(path.join(dir, '.cache/concat.txt'), 'c');
  fs.mkdirSync(path.join(dir, 'medium'));
  fs.writeFileSync(path.join(dir, 'medium/a.png'), 'png');
  fs.writeFileSync(path.join(dir, 'medium/keep.json'), '{}');
  const c = backupCount(dir);
  const rels = c.list.map((f) => f.replace(/\\/g, '/')).sort();
  assert.ok(!rels.some((f) => /^\.cache\/(video\.mp4|ambient\.wav|seg\/|concat\.txt)/.test(f)), rels.join('|'));
  assert.ok(!rels.includes('medium/a.png'));
  assert.ok(rels.includes('.cache/asr-words.json'));
  assert.ok(rels.includes('medium/keep.json'));
  assert.ok(rels.includes('final.mp4'));
  assert.equal(c.files, rels.length);
  assert.equal(c.bytes, c.list.reduce((n, f) => n + fs.statSync(path.join(dir, f)).size, 0));
});

test('mergeBackupState: upisuje jednu epizodu, ostale ostaju netaknute', () => {
  const before = { marathon: { at: '2026-12-01T10:00:00.000Z', stamp: '2026-12-01T110000', files: 3, bytes: 10 } };
  const entry = { at: '2026-12-06T21:15:00.000Z', stamp: STAMP, files: 40, bytes: 999 };
  const after = mergeBackupState(before, 'episodes/emu-war', entry);
  assert.deepEqual(after.marathon, before.marathon);
  assert.deepEqual(after['emu-war'], entry);
  assert.deepEqual(Object.keys(before), ['marathon']); // ulaz se ne menja
  assert.deepEqual(mergeBackupState(after, 'assets', entry).assets, entry);
});

test('backupTargets odbija slug koji nije epizoda ili izlazi iz episodes/ (bezbednosna provera, 7. dec 2026)', () => {
  assert.throws(() => backupTargets(['../docs'], ['emu-war']), /nije epizoda/);
  assert.throws(() => backupTargets(['nema-je'], ['emu-war']), /nije epizoda/);
  assert.throws(() => backupTargets(['-v'], ['emu-war', '-v']), /nije epizoda/);
});

test('backupArgs odbija remote koji bi rclone pročitao kao opciju', () => {
  assert.throws(() => backupArgs('episodes/a', { ...CFG, remote: '--config=x:' }, STAMP), /remote/);
  assert.throws(() => backupArgs('episodes/a', { ...CFG, remote: '-x:AnimatedTales' }, STAMP), /remote/);
  assert.equal(backupArgs('episodes/a', { ...CFG, remote: 'g drive.1_x:AT' }, STAMP)[2], 'g drive.1_x:AT/episodes/a');
});
