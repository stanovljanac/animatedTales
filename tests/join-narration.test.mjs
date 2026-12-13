// tests/join-narration.test.mjs
//
// Spajanje naracije snimljene u delovima (AGENTS pravilo 10).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { ffmpegPath, probe, run } from '../tools/ffmpeg.mjs';
import { JOIN_MARK, edgeSilence, findParts, main, parseArgs, seamPads } from '../tools/join-narration.mjs';

let binary = null;
try { binary = ffmpegPath(); } catch { binary = null; }
const noBinary = binary ? false : 'ffmpeg nije nađen u ovom okruženju';

test('findParts: delovi idu po broju, ne po abecedi, i ne smeju imati rupu', () => {
  assert.deepEqual(
    findParts(['narrationPart10.mp3', 'narrationPart2.mp3', 'narrationPart1.mp3', 'x.mp3',
      ...[3, 4, 5, 6, 7, 8, 9].map((n) => `narrationPart${n}.mp3`)]),
    Array.from({ length: 10 }, (_, i) => `narrationPart${i + 1}.mp3`),
  );
  assert.throws(() => findParts(['narrationPart1.mp3', 'narrationPart3.mp3']), /narrationPart2\.mp3/);
  assert.throws(() => findParts(['narrationPart1.mp3']), /bar dva dela/);
});

test('edgeSilence: tišina na početku i na kraju, a ne u sredini', () => {
  const log = [
    '[silencedetect @ 0] silence_start: 0',
    '[silencedetect @ 0] silence_end: 0.135 | silence_duration: 0.135',
    '[silencedetect @ 0] silence_start: 4.1',
    '[silencedetect @ 0] silence_end: 4.8 | silence_duration: 0.7',
    '[silencedetect @ 0] silence_start: 9.8',
    '[silencedetect @ 0] silence_end: 9.99 | silence_duration: 0.19',
  ].join('\n');
  assert.deepEqual(edgeSilence(log, 10), { head: 0.135, tail: 0.2 });
  assert.deepEqual(edgeSilence('', 10), { head: 0, tail: 0 });
});

test('seamPads: dopunjava do pauze, a postojeću dužu tišinu ne seče', () => {
  const p = (head, tail) => ({ head, tail });
  assert.deepEqual(seamPads([p(0.1, 0.2), p(0.15, 0.3), p(0.9, 0)], 0.7), [0.35, 0]);
});

test('parseArgs: pauza je broj u razumnom opsegu', () => {
  assert.equal(parseArgs(['episodes/x']).pause, null);
  assert.equal(parseArgs(['episodes/x', '--pause', '0.8']).pause, 0.8);
  assert.throws(() => parseArgs(['episodes/x', '--pause', '9']), /--pause/);
  assert.throws(() => parseArgs([]), /folder/);
});

const tone = (file, seconds) => run(['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi',
  '-i', `sine=frequency=440:sample_rate=44100:duration=${seconds}`, '-ac', '1', '-b:a', '128k', file]);

test('main: spaja delove, čuva prvi deo i ne gazi tuđ narration.mp3', { skip: noBinary }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at-join-'));
  const log = [];
  const io = { log: (s) => log.push(s) };
  try {
    // Vlasnik prvi deo snimi kao narration.mp3, drugi kao narrationPart2.mp3.
    await tone(path.join(dir, 'narration.mp3'), 2);
    await tone(path.join(dir, 'narrationPart2.mp3'), 1);
    const original = fs.readFileSync(path.join(dir, 'narration.mp3'));

    assert.equal(await main([dir, '--pause', '0.5'], io), 0);
    assert.deepEqual(fs.readFileSync(path.join(dir, 'narrationPart1.mp3')), original);
    const { duration } = await probe(path.join(dir, 'narration.mp3'));
    assert.ok(Math.abs(duration - 3.5) < 0.15, `trajanje ${duration}`);

    // Ponovni prolaz prepisuje sopstveni izlaz.
    assert.equal(await main([dir, '--pause', '0.5'], io), 0);
    const { stderr } = await run(['-hide_banner', '-i', path.join(dir, 'narration.mp3')], { check: false });
    assert.ok(stderr.includes(JOIN_MARK));

    // Nov snimak prvog dela preko narration.mp3, a stari narrationPart1.mp3 stoji: dvosmisleno.
    await tone(path.join(dir, 'narration.mp3'), 2.5);
    await assert.rejects(() => main([dir], io), /nije izlaz ovog alata/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
