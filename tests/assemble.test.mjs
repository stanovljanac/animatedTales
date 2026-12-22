// tests/assemble.test.mjs
//
//   node --test tests/
//
// Verifikacija iz docs/plan/C09-assemble-jezgro.md za `tools/assemble.mjs`: validacioni sloj i
// konstrukcija ffmpeg argumenata, **bez pravog rendera**. Pravi render nad Marathonom je V5 i
// pušta se iz komandne linije; ovde se dokazuje ono što render ne bi ni pokazao — da se
// argumenti slažu sa donetim odlukama i da keš zaista preskače posao.
//
// Tri odluke koje ovi testovi čuvaju od tihog vraćanja unazad:
//   - `-ss` ide POSLE `-i` (tačno sečenje; plan, „Odluke koje moraju biti donete")
//   - nigde `-copyts` (schemas.md §5.4 tačka 1 — ista nula na oba kraja lanca)
//   - `-an` na svakom shotu (Veo audio ne sme da procuri ispod narracije)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  AUDIO_RATE, CLIP_VOLUME, ENCODE, INTRO_VOLUME, RES, STILL_SUPERSAMPLE, STILL_ZOOM, TAIL, ambientArgs, applyFreeze,
  assertAssemblable, build, canWrite, clipVolume, freezeSplit, freezeTail,
  concatArgs, concatText, cutStoryboard, endcardArgs, endcardStart, introClip, mediaNames, muxArgs, parseArgs, planCuts, qcReport,
  readOutroStart, recipe, sceneStale, shotArgs, stillArgs, stillFilter, timeProblems, validate, videoFilter, filterToScript,
} from '../tools/assemble.mjs';

// ---------------------------------------------------------------- pomoćno

const FPS = 24;

/** Shot sa razumnim podrazumevanim vrednostima; testovi menjaju samo ono što mere. */
function shot(n, tIn, len, extra = {}) {
  const id = String(n).padStart(2, '0');
  return {
    shot_id: id,
    beat_id: 'B01',
    link_group: null,
    t_in: tIn,
    t_out: Math.round((tIn + len) * 1000) / 1000,
    use_in: 0,
    use_out: len,
    use_len: len,
    motion_budget: len,
    source_file: `shots/part${id}.mp4`,
    ingredient_image: null,
    characters: [],
    image_prompt: 'x',
    animation_prompt: 'x',
    tags: {},
    ...extra,
  };
}

/** Storyboard od `lens` shotova u jednom beatu, položenih jedan za drugim od nule. */
function storyboardOf(lens, root = {}) {
  let t = 0;
  const shots = lens.map((len, i) => {
    const s = shot(i + 1, Math.round(t * 1000) / 1000, len);
    t += len;
    return s;
  });
  return {
    schema_version: 1,
    episode: 'test',
    generated_at: '2026-01-01T00:00:00Z',
    narration_duration: Math.round(t * 1000) / 1000,
    fps: FPS,
    beats: [{ beat_id: 'B01', sentences: ['S01'], start: 0, end: t, dur: t, device: null,
      narration_says: 'x', viewer_sees: 'x', shots }],
    ...root,
  };
}

function tmpEpisode(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at-assemble-'));
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return dir;
}

const rm = (dir) => fs.rmSync(dir, { recursive: true, force: true });

/** Lažni ffmpeg: pravi izlazni fajl (poslednji argument) i pamti poziv. */
function fakeRun(calls) {
  return async (args) => {
    calls.push(args);
    const out = args.at(-1);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, `fake ${calls.length}`);
    return { code: 0, stdout: '', stderr: '' };
  };
}

const idx = (args, flag) => args.indexOf(flag);

// ---------------------------------------------------------------- assertAssemblable

test('assertAssemblable: prolazi na ispravnom dokumentu', () => {
  assert.doesNotThrow(() => assertAssemblable(storyboardOf([5, 5])));
});

test('assertAssemblable: svako obavezno polje shota je obavezno', () => {
  for (const k of ['shot_id', 'source_file', 't_in', 't_out', 'use_in', 'use_out', 'use_len']) {
    const sb = storyboardOf([5]);
    delete sb.beats[0].shots[0][k];
    assert.throws(() => assertAssemblable(sb), new RegExp(`nedostaje ${k}`),
      `brisanje ${k} mora da obori montažu`);
  }
});

test('assertAssemblable: nedostaje polje korena', () => {
  const sb = storyboardOf([5]);
  delete sb.fps;
  assert.throws(() => assertAssemblable(sb), /nedostaje fps/);
});

test('assertAssemblable: skuplja sve probleme odjednom, ne prvi', () => {
  const sb = storyboardOf([5, 5]);
  delete sb.beats[0].shots[0].use_in;
  delete sb.beats[0].shots[1].source_file;
  delete sb.narration_duration;
  try {
    assertAssemblable(sb);
    assert.fail('trebalo je da padne');
  } catch (err) {
    assert.match(err.message, /\(3\)/);
    assert.match(err.message, /nedostaje use_in/);
    assert.match(err.message, /nedostaje source_file/);
    assert.match(err.message, /nedostaje narration_duration/);
  }
});

test('assertAssemblable: vremena moraju da budu brojevi', () => {
  const sb = storyboardOf([5]);
  sb.beats[0].shots[0].use_len = '5';
  assert.throws(() => assertAssemblable(sb), /use_len nije broj/);
});

test('assertAssemblable: prazan beats i prazan shots', () => {
  assert.throws(() => assertAssemblable(storyboardOf([5], { beats: [] })), /bar jednim beatom/);
  const sb = storyboardOf([5]);
  sb.beats[0].shots = [];
  assert.throws(() => assertAssemblable(sb), /bar jednim shotom/);
});

// ---------------------------------------------------------------- timeProblems

test('timeProblems: ispravan tajmlajn nema nalaza', () => {
  assert.deepEqual(timeProblems(storyboardOf([5, 5, 5]).beats[0].shots), []);
});

test('timeProblems: t_out koji ne prati use_len', () => {
  const shots = storyboardOf([5]).beats[0].shots;
  shots[0].t_out = 6;
  const found = timeProblems(shots);
  assert.equal(found.length, 1);
  assert.match(found[0], /t_out - t_in .* != use_len/);
});

test('timeProblems: use_out koji ne prati use_in + use_len', () => {
  const shots = storyboardOf([5]).beats[0].shots;
  shots[0].use_out = 7;
  assert.match(timeProblems(shots)[0], /use_out - use_in/);
});

test('timeProblems: rupa između shotova', () => {
  const shots = storyboardOf([5, 5]).beats[0].shots;
  shots[1].t_in = 5.5;
  shots[1].t_out = 10.5;
  assert.ok(timeProblems(shots).some((p) => /ne nastavlja t_out/.test(p)));
});

test('timeProblems: tajmlajn koji ne počinje na nuli', () => {
  const shots = storyboardOf([5]).beats[0].shots;
  shots[0].t_in = 1;
  shots[0].t_out = 6;
  assert.ok(timeProblems(shots).some((p) => /ne počinje na 0/.test(p)));
});

// ---------------------------------------------------------------- planCuts

test('planCuts: bez outro_start-a end card je samo rep', () => {
  const sb = storyboardOf([5, 5]);
  const plan = planCuts(sb, { outroStart: null });

  assert.equal(plan.segments.length, 3);
  assert.equal(plan.segments.at(-1).kind, 'endcard');
  assert.equal(plan.segments.at(-1).len, TAIL);
  assert.deepEqual(plan.dropped, []);
  assert.deepEqual(plan.trimmed, []);
  assert.equal(plan.duration, 11.5);
  assert.equal(plan.coverage, 10);
  assert.equal(plan.totalFrames, 11.5 * FPS);
});

test('planCuts: end card preuzima sliku od outro_start-a — shot se krati, ostatak otpada', () => {
  const sb = storyboardOf([5, 5, 5]); // narracija 15s
  const plan = planCuts(sb, { outroStart: 7 });

  assert.deepEqual(plan.segments.map((s) => s.id), ['01', '02', 'endcard']);
  assert.deepEqual(plan.trimmed, [{ shot_id: '02', from: 5, to: 2 }]);
  assert.deepEqual(plan.dropped.map((d) => d.shot_id), ['03']);
  assert.equal(plan.segments[1].len, 2);
  // end card ide od 7s do kraja narracije (15s) plus rep
  assert.equal(plan.segments.at(-1).len, 9.5);
  assert.equal(plan.duration, 16.5);
  assert.equal(plan.coverage, 15);
});

test('planCuts: outro_start tačno na granici shota — shot otpada ceo, ništa se ne krati', () => {
  const plan = planCuts(storyboardOf([5, 5, 5]), { outroStart: 10 });
  assert.deepEqual(plan.trimmed, []);
  assert.deepEqual(plan.dropped.map((d) => d.shot_id), ['03']);
  assert.equal(plan.coverage, 15);
});

test('planCuts: outro_start iza kraja poslednjeg shota ne seče ništa', () => {
  const plan = planCuts(storyboardOf([5, 5]), { outroStart: 99 });
  assert.deepEqual(plan.dropped, []);
  assert.deepEqual(plan.trimmed, []);
  assert.equal(plan.cut, 10);
  assert.equal(plan.duration, 11.5);
});

test('planCuts: rez kraći od jednog frejma izbacuje shot umesto da napravi prazan segment', () => {
  const plan = planCuts(storyboardOf([5, 5]), { outroStart: 5 + 1 / (FPS * 4) });
  assert.deepEqual(plan.dropped.map((d) => d.shot_id), ['02']);
  assert.deepEqual(plan.trimmed, []);
});

test('planCuts: bez end card slike nema ni repa', () => {
  const plan = planCuts(storyboardOf([5, 5]), { outroStart: null, endcard: null });
  assert.equal(plan.segments.length, 2);
  assert.ok(plan.segments.every((s) => s.kind === 'shot'));
  assert.equal(plan.tail, 0);
  assert.equal(plan.duration, 10);
  assert.equal(plan.coverage, 10);
});

test('planCuts: trajanje je zbir frejmova, ne zbir sekundi', () => {
  const plan = planCuts(storyboardOf([8.875, 9, 8.875]), { outroStart: null });
  const sum = plan.segments.reduce((a, s) => a + s.frames, 0);
  assert.equal(plan.totalFrames, sum);
  assert.equal(plan.duration, Math.round((sum / FPS) * 1000) / 1000);
  assert.ok(plan.segments.every((s) => Number.isInteger(s.frames)));
});

// Ostali testovi rade sa dužinama koje su tačan broj frejmova, pa se `Math.round` i `Math.floor`
// tu ponašaju isto — a razlika je stvarna čim `use_len` nije frejm-poravnat (invarijantu 10 niko
// ne garantuje kad se lint preskoči). Frejm se bira po najbližem, isto kao `q()` u contract.mjs.
test('planCuts: broj frejmova se zaokružuje na najbliži, ne skraćuje', () => {
  const plan = planCuts(storyboardOf([5.03]), { outroStart: null, endcard: null });
  assert.equal(plan.segments[0].frames, 121); // 5.03 * 24 = 120.72
});

test('planCuts: use_in se prenosi u segment (rez ne počinje uvek od nule)', () => {
  const sb = storyboardOf([5, 5]);
  sb.beats[0].shots[1].use_in = 0.5;
  sb.beats[0].shots[1].use_out = 5.5;
  const plan = planCuts(sb, { outroStart: null });
  assert.equal(plan.segments[1].use_in, 0.5);
});

// ---------------------------------------------------------------- ffmpeg argumenti

const segOf = (sb, i = 0, opts = {}) => planCuts(sb, { outroStart: null, ...opts }).segments[i];

test('shotArgs: -ss ide POSLE -i (tačno sečenje, odluka iz plana)', () => {
  const args = shotArgs(segOf(storyboardOf([5])), { dir: 'ep', width: 1920, height: 1080, fps: FPS, out: 'o.mp4' });
  assert.ok(idx(args, '-i') < idx(args, '-ss'), `-ss je pre -i: ${args.join(' ')}`);
});

test('shotArgs: -an je prisutan (Veo audio ne sme da uđe u montažu)', () => {
  const args = shotArgs(segOf(storyboardOf([5])), { dir: 'ep', width: 1920, height: 1080, fps: FPS, out: 'o.mp4' });
  assert.ok(args.includes('-an'));
});

test('shotArgs: broj frejmova je zakucan, prozor čitanja je duži', () => {
  const args = shotArgs(segOf(storyboardOf([5])), { dir: 'ep', width: 1920, height: 1080, fps: FPS, out: 'o.mp4' });
  assert.equal(args[idx(args, '-frames:v') + 1], String(5 * FPS));
  assert.ok(Number(args[idx(args, '-t') + 1]) > 5, 'prozor -t mora da bude duži od traženog reza');
});

test('shotArgs: izlazni profil je h264 / yuv420p / CRF 18', () => {
  const args = shotArgs(segOf(storyboardOf([5])), { dir: 'ep', width: 1920, height: 1080, fps: FPS, out: 'o.mp4' });
  assert.equal(args[idx(args, '-c:v') + 1], 'libx264');
  assert.equal(args[idx(args, '-crf') + 1], String(ENCODE.crf));
  assert.equal(args[idx(args, '-pix_fmt') + 1], ENCODE.pix);
  assert.equal(args.at(-1), 'o.mp4');
});

test('shotArgs: putanja izvora je iz polja, ne iz konvencije', () => {
  const sb = storyboardOf([5]);
  sb.beats[0].shots[0].source_file = 'part1.mp4'; // legacy raspored (Marathon)
  const args = shotArgs(segOf(sb), { dir: 'ep', width: 1920, height: 1080, fps: FPS, out: 'o.mp4' });
  assert.equal(args[idx(args, '-i') + 1], path.join('ep', 'part1.mp4'));
});

test('endcardArgs: still slika se drži -loop 1 pre -i, sa istim brojem frejmova', () => {
  const seg = planCuts(storyboardOf([5]), { outroStart: null }).segments.at(-1);
  const args = endcardArgs(seg, { dir: 'ep', width: 1920, height: 1080, fps: FPS, out: 'e.mp4' });
  assert.ok(idx(args, '-loop') < idx(args, '-i'), '-loop mora da bude ulazna opcija');
  assert.equal(args[idx(args, '-frames:v') + 1], String(TAIL * FPS));
  assert.ok(args.includes('-an'));
});

test('videoFilter: fps pre skaliranja, lanczos, bez razvlačenja slike', () => {
  const f = videoFilter(1920, 1080, 24);
  assert.ok(f.startsWith('fps=24,'), f);
  assert.match(f, /flags=lanczos/);
  assert.match(f, /force_original_aspect_ratio=decrease/);
  assert.match(f, /pad=1920:1080/);
  assert.match(f, /setsar=1,format=yuv420p$/);
});

// Izmereno, ne pretpostavljeno: bez `format=yuv420p` u lancu JPEG ulaz izlazi kao
// `yuvj420p(pc)` — pun opseg — dok Veo klipovi izlaze kao `yuv420p`, pa posle `concat -c copy`
// end card dobija ugašeno crno i spaljeno belo. Siva RGB 20 se čuvala kao Y=20 umesto Y≈31.
test('videoFilter: format=yuv420p je na kraju lanca, ne pre skaliranja', () => {
  const f = videoFilter(1920, 1080, 24);
  assert.equal(f.indexOf('format=yuv420p'), f.length - 'format=yuv420p'.length);
  assert.ok(f.indexOf('scale=') < f.indexOf('format=yuv420p'));
});

test('encodeArgs: izlaz se tagira ograničenim opsegom i bt709, na svakoj putanji', () => {
  const sb = storyboardOf([5]);
  const plan = planCuts(sb, { outroStart: null });
  const opts = { dir: 'ep', width: 1920, height: 1080, fps: FPS };
  for (const args of [
    shotArgs(plan.segments[0], { ...opts, out: 'o.mp4' }),
    endcardArgs(plan.segments[1], { ...opts, out: 'e.mp4' }),
  ]) {
    assert.equal(args[idx(args, '-color_range') + 1], 'tv', args.join(' '));
    assert.equal(args[idx(args, '-colorspace') + 1], 'bt709');
    assert.equal(args[idx(args, '-color_primaries') + 1], 'bt709');
    assert.equal(args[idx(args, '-color_trc') + 1], 'bt709');
  }
});

// Recept je jedina zaštita od toga da popravka boje preskoči baš epizode zbog kojih postoji:
// segmenti keširani pre nje moraju da postanu nevažeći.
test('recipe: verzija je dignuta, pa keš od pre popravke boje i zoompan-a ne prolazi', () => {
  const sb = storyboardOf([5]);
  const r = recipe(planCuts(sb, { outroStart: null }).segments[0],
    { dir: 'ep', width: 1920, height: 1080, fps: FPS });
  assert.equal(r.v, 3);
});

test('nigde -copyts (ista nula na oba kraja lanca, schemas.md §5.4)', () => {
  const sb = storyboardOf([5]);
  const plan = planCuts(sb, { outroStart: null });
  const all = [
    shotArgs(plan.segments[0], { dir: 'ep', width: 1920, height: 1080, fps: FPS, out: 'o.mp4' }),
    endcardArgs(plan.segments[1], { dir: 'ep', width: 1920, height: 1080, fps: FPS, out: 'e.mp4' }),
    concatArgs('l.txt', 'v.mp4'),
    muxArgs('v.mp4', 'n.mp3', 'f.mp4'),
  ];
  for (const args of all) {
    assert.ok(!args.includes('-copyts'), args.join(' '));
    assert.ok(!args.includes('-itsoffset'), args.join(' '));
  }
});

test('concatText: jedan red po segmentu, apostrof u imenu ne razbija navode', () => {
  assert.equal(concatText(['seg/01.mp4', 'seg/02.mp4']), "file 'seg/01.mp4'\nfile 'seg/02.mp4'\n");
  assert.equal(concatText(["seg/o'brien.mp4"]), "file 'seg/o'\\''brien.mp4'\n");
});

test('concatArgs: concat demuxer bez re-enkodiranja', () => {
  const args = concatArgs('list.txt', 'video.mp4');
  assert.equal(args[idx(args, '-f') + 1], 'concat');
  assert.equal(args[idx(args, '-safe') + 1], '0');
  assert.equal(args[idx(args, '-c') + 1], 'copy');
  assert.equal(args.at(-1), 'video.mp4');
});

test('muxArgs: narracija je jedini audio, video se ne dira, nema -shortest', () => {
  const args = muxArgs('video.mp4', 'narration.mp3', 'final.mp4');
  assert.deepEqual(args.filter((a, i) => args[i - 1] === '-map'), ['0:v:0', '1:a:0']);
  assert.equal(args[idx(args, '-c:v') + 1], 'copy');
  assert.equal(args[idx(args, '-c:a') + 1], 'aac');
  // -shortest bi odsekao rep end carda, koji je duži od narracije
  assert.ok(!args.includes('-shortest'));
});

// ---------------------------------------------------------------- mediaNames / readOutroStart

// Oba imena su namerno različita od konvencije: manifest sa `narration.mp3` ne bi razlikovao
// „pročitano iz episode.json" od „pala je konvencija", pa bi test prolazio i kad alat manifest
// uopšte ne otvara. Marathon i jeste razlog zašto ovo mora da radi — end card mu je `endKartica.jpeg`.
test('mediaNames: imena dolaze iz episode.json, ne iz konvencije', () => {
  const dir = tmpEpisode({
    'episode.json': JSON.stringify({ narration_file: 'voice-take3.mp3', endcard_file: 'endKartica.jpeg' }),
  });
  assert.deepEqual(mediaNames(dir),
    { narration: 'voice-take3.mp3', endcard: 'endKartica.jpeg', source: 'episode.json' });
  rm(dir);
});

test('mediaNames: prazno ime u manifestu pada na konvenciju', () => {
  const dir = tmpEpisode({ 'episode.json': JSON.stringify({ narration_file: '  ' }) });
  assert.equal(mediaNames(dir).narration, 'narration.mp3');
  rm(dir);
});

test('mediaNames: endcard_file null znači da epizoda nema end card', () => {
  const dir = tmpEpisode({ 'episode.json': JSON.stringify({ endcard_file: null }) });
  assert.equal(mediaNames(dir).endcard, null);
  rm(dir);
});

test('mediaNames: bez manifesta važi konvencija iz plana', () => {
  const dir = tmpEpisode({});
  assert.deepEqual(mediaNames(dir), { narration: 'narration.mp3', endcard: 'endcard.jpeg', source: 'konvencija' });
  rm(dir);
});

test('mediaNames: pokvaren manifest pada, ne ćuti', () => {
  const dir = tmpEpisode({ 'episode.json': '{ ne-JSON' });
  assert.throws(() => mediaNames(dir), /nije ispravan JSON/);
  rm(dir);
});

test('readOutroStart: timing.json je kanonski izvor', () => {
  const dir = tmpEpisode({ 'timing.json': JSON.stringify({ outro_start: 205.4 }) });
  assert.deepEqual(readOutroStart(dir, storyboardOf([5])), { value: 205.4, source: 'timing.json' });
  rm(dir);
});

test('readOutroStart: timing.json sa null-om je odgovor, ne rupa', () => {
  const dir = tmpEpisode({ 'timing.json': JSON.stringify({ outro_start: null }) });
  const sb = storyboardOf([5], { outro_start: 3 });
  assert.deepEqual(readOutroStart(dir, sb), { value: null, source: 'timing.json' });
  rm(dir);
});

test('readOutroStart: legacy epizoda ga nosi u storyboard.json-u', () => {
  const dir = tmpEpisode({});
  assert.deepEqual(readOutroStart(dir, storyboardOf([5], { outro_start: 288 })),
    { value: 288, source: 'storyboard.json' });
  rm(dir);
});

test('readOutroStart: --outro-start nadjačava oba izvora', () => {
  const dir = tmpEpisode({ 'timing.json': JSON.stringify({ outro_start: 205.4 }) });
  assert.deepEqual(readOutroStart(dir, storyboardOf([5], { outro_start: 288 }), 10),
    { value: 10, source: '--outro-start' });
  rm(dir);
});

test('readOutroStart: kad ga nigde nema, vrednost je null', () => {
  const dir = tmpEpisode({});
  assert.equal(readOutroStart(dir, storyboardOf([5])).value, null);
  rm(dir);
});

// ---------------------------------------------------------------- validate

const okProbe = async () => ({ duration: 10.01, start: 0, width: 1280, height: 720, fps: 24, hasAudio: true, hasVideo: true });

test('validate: sve na mestu -> nema problema', async () => {
  const dir = tmpEpisode({
    'narration.mp3': 'x', 'endcard.jpeg': 'x', 'shots/part01.mp4': 'x', 'shots/part02.mp4': 'x',
  });
  const plan = planCuts(storyboardOf([5, 5]), { outroStart: null });
  assert.deepEqual(await validate(plan, dir, { narration: 'narration.mp3', endcard: 'endcard.jpeg' },
    { probe: okProbe }), []);
  rm(dir);
});

test('validate: prijavljuje SVE nedostatke odjednom, ne prvi', async () => {
  const dir = tmpEpisode({ 'shots/part01.mp4': 'x' });
  const plan = planCuts(storyboardOf([5, 5]), { outroStart: null });
  const found = await validate(plan, dir, { narration: 'narration.mp3', endcard: 'endcard.jpeg' },
    { probe: okProbe });
  assert.equal(found.length, 3);
  assert.ok(found.some((p) => /nema narracije/.test(p)));
  assert.ok(found.some((p) => /shot 02: nema klipa/.test(p)));
  assert.ok(found.some((p) => /nema end card slike/.test(p)));
  rm(dir);
});

test('validate: izvor kraći od potrebnog je nalaz', async () => {
  const dir = tmpEpisode({ 'narration.mp3': 'x', 'endcard.jpeg': 'x', 'shots/part01.mp4': 'x' });
  const plan = planCuts(storyboardOf([9]), { outroStart: null });
  const short = async () => ({ duration: 6, start: 0 });
  const found = await validate(plan, dir, { narration: 'narration.mp3', endcard: 'endcard.jpeg' },
    { probe: short });
  assert.equal(found.length, 1);
  assert.match(found[0], /traje 6s, a treba do 9s/);
  rm(dir);
});

test('validate: meri na osi prvog sempla (duration - start), kao F1 i C05', async () => {
  const dir = tmpEpisode({ 'narration.mp3': 'x', 'endcard.jpeg': 'x', 'shots/part01.mp4': 'x' });
  const plan = planCuts(storyboardOf([5]), { outroStart: null });
  const offset = async () => ({ duration: 5.2, start: 0.5 }); // dostupno 4.7s, ne 5.2
  const found = await validate(plan, dir, { narration: 'narration.mp3', endcard: 'endcard.jpeg' },
    { probe: offset });
  assert.equal(found.length, 1);
  assert.match(found[0], /traje 4.7s/);
  rm(dir);
});

test('validate: skraćeni shot traži manje materijala nego pun', async () => {
  const dir = tmpEpisode({ 'narration.mp3': 'x', 'endcard.jpeg': 'x', 'shots/part01.mp4': 'x' });
  const short = async () => ({ duration: 4, start: 0 });
  const full = planCuts(storyboardOf([9]), { outroStart: null });
  const cut = planCuts(storyboardOf([9]), { outroStart: 3 });
  const media = { narration: 'narration.mp3', endcard: 'endcard.jpeg' };
  assert.equal((await validate(full, dir, media, { probe: short })).length, 1);
  assert.deepEqual(await validate(cut, dir, media, { probe: short }), []);
  rm(dir);
});

test('validate: end card se ne probe-uje (still slika nema trajanje)', async () => {
  const dir = tmpEpisode({ 'narration.mp3': 'x', 'endcard.jpeg': 'x', 'shots/part01.mp4': 'x' });
  const plan = planCuts(storyboardOf([5]), { outroStart: null });
  let calls = 0;
  const counting = async (f) => { calls += 1; return okProbe(f); };
  await validate(plan, dir, { narration: 'narration.mp3', endcard: 'endcard.jpeg' }, { probe: counting });
  assert.equal(calls, 1, 'probe je pozvan i nad end card slikom');
  rm(dir);
});

test('validate: probe koji pukne je nalaz, ne pad alata', async () => {
  const dir = tmpEpisode({ 'narration.mp3': 'x', 'endcard.jpeg': 'x', 'shots/part01.mp4': 'x' });
  const plan = planCuts(storyboardOf([5]), { outroStart: null });
  const boom = async () => { throw new Error('nije video fajl\ndruga linija'); };
  const found = await validate(plan, dir, { narration: 'narration.mp3', endcard: 'endcard.jpeg' },
    { probe: boom });
  assert.equal(found.length, 1);
  assert.match(found[0], /ne može da pročita|se ne može pročitati/);
  assert.ok(!found[0].includes('druga linija'), 'u nalaz ide samo prva linija greške');
  rm(dir);
});

// ---------------------------------------------------------------- canWrite

test('canWrite: izlaz koji ne postoji sme da se piše', () => {
  const dir = tmpEpisode({});
  assert.deepEqual(canWrite(dir, 'final.mp4'), { ok: true });
  rm(dir);
});

test('canWrite: tuđi final.mp4 se ne prepisuje bez --force', () => {
  const dir = tmpEpisode({ 'final.mp4': 'ručna montaža' });
  const res = canWrite(dir, 'final.mp4');
  assert.equal(res.ok, false);
  assert.match(res.reason, /ovaj alat ga nije napravio/);
  assert.deepEqual(canWrite(dir, 'final.mp4', { force: true }), { ok: true });
  rm(dir);
});

test('canWrite: sopstveni izlaz se prepisuje bez pitanja (idempotentnost)', async () => {
  const dir = tmpEpisode({ 'narration.mp3': 'x', 'endcard.jpeg': 'x', 'shots/part01.mp4': 'x' });
  const plan = planCuts(storyboardOf([5]), { outroStart: null });
  await build(plan, dir, { width: 1920, height: 1080, fps: FPS, narration: 'narration.mp3',
    out: 'final.mp4', run: fakeRun([]) });
  // build ne piše pečat sam — pečat piše CLI posle uspešnog prolaza; simuliramo isto.
  const st = fs.statSync(path.join(dir, 'final.mp4'));
  fs.writeFileSync(path.join(dir, '.cache', 'assemble.json'),
    JSON.stringify({ out: 'final.mp4', size: st.size, mtimeMs: Math.round(st.mtimeMs) }));
  assert.deepEqual(canWrite(dir, 'final.mp4'), { ok: true });

  fs.writeFileSync(path.join(dir, 'final.mp4'), 'ručna izmena posle montaže');
  const res = canWrite(dir, 'final.mp4');
  assert.equal(res.ok, false);
  assert.match(res.reason, /izmenjen je posle poslednje montaže/);
  rm(dir);
});

// ---------------------------------------------------------------- build i keš

const buildOpts = (extra) => ({
  width: 1920, height: 1080, fps: FPS, narration: 'narration.mp3', out: 'final.mp4', ...extra,
});

function episodeWithClips(n) {
  const files = { 'narration.mp3': 'x', 'endcard.jpeg': 'x' };
  for (let i = 1; i <= n; i += 1) files[`shots/part${String(i).padStart(2, '0')}.mp4`] = `clip ${i}`;
  return tmpEpisode(files);
}

test('build: jedan poziv po segmentu, plus concat i mux', async () => {
  const dir = episodeWithClips(2);
  const calls = [];
  const plan = planCuts(storyboardOf([5, 5]), { outroStart: null });
  const report = await build(plan, dir, buildOpts({ run: fakeRun(calls) }));

  assert.equal(report.built, 3);       // 2 shota + end card
  assert.equal(report.cached, 0);
  assert.equal(calls.length, 5);       // + concat + mux
  assert.ok(fs.existsSync(path.join(dir, 'final.mp4')));
  assert.equal(calls.at(-1)[idx(calls.at(-1), '-c:a') + 1], 'aac');
  rm(dir);
});

test('build: drugo pokretanje ne renderuje ništa (keš)', async () => {
  const dir = episodeWithClips(2);
  const plan = planCuts(storyboardOf([5, 5]), { outroStart: null });
  await build(plan, dir, buildOpts({ run: fakeRun([]) }));

  const calls = [];
  const again = await build(plan, dir, buildOpts({ run: fakeRun(calls) }));
  assert.equal(again.built, 0);
  assert.equal(again.cached, 3);
  assert.equal(calls.length, 2, 'ostaju samo concat i mux');
  rm(dir);
});

test('build: zamenjen partNN.mp4 regeneriše tačno taj segment (zahtev iz plana)', async () => {
  const dir = episodeWithClips(3);
  const plan = planCuts(storyboardOf([5, 5, 5]), { outroStart: null });
  await build(plan, dir, buildOpts({ run: fakeRun([]) }));

  const clip = path.join(dir, 'shots', 'part02.mp4');
  fs.writeFileSync(clip, 'novi klip iz Flow-a, druge veličine');
  const later = new Date(Date.now() + 10_000);
  fs.utimesSync(clip, later, later);

  const calls = [];
  const report = await build(plan, dir, buildOpts({ run: fakeRun(calls) }));
  assert.equal(report.built, 1);
  assert.equal(report.cached, 3);
  const rendered = calls.filter((a) => a.includes('-frames:v'));
  assert.equal(rendered.length, 1);
  assert.match(rendered[0][idx(rendered[0], '-i') + 1], /part02\.mp4$/);
  rm(dir);
});

test('build: promenjena rezolucija ruši ceo keš', async () => {
  const dir = episodeWithClips(2);
  const plan = planCuts(storyboardOf([5, 5]), { outroStart: null });
  await build(plan, dir, buildOpts({ run: fakeRun([]) }));

  const report = await build(plan, dir, buildOpts({ ...RES['720p'] && {}, width: 1280, height: 720, run: fakeRun([]) }));
  assert.equal(report.built, 3);
  assert.equal(report.cached, 0);
  rm(dir);
});

test('build: promenjen use_in regeneriše samo taj segment', async () => {
  const dir = episodeWithClips(2);
  const sb = storyboardOf([5, 5]);
  await build(planCuts(sb, { outroStart: null }), dir, buildOpts({ run: fakeRun([]) }));

  sb.beats[0].shots[1].use_in = 0.5;
  sb.beats[0].shots[1].use_out = 5.5;
  const report = await build(planCuts(sb, { outroStart: null }), dir, buildOpts({ run: fakeRun([]) }));
  assert.equal(report.built, 1);
  assert.equal(report.cached, 2);
  rm(dir);
});

test('build: lista za concat prati redosled tajmlajna i završava end card-om', async () => {
  const dir = episodeWithClips(3);
  const plan = planCuts(storyboardOf([5, 5, 5]), { outroStart: null });
  await build(plan, dir, buildOpts({ run: fakeRun([]) }));
  const list = fs.readFileSync(path.join(dir, '.cache', 'concat.txt'), 'utf8');
  assert.equal(list, "file 'seg/01.mp4'\nfile 'seg/02.mp4'\nfile 'seg/03.mp4'\nfile 'seg/endcard.mp4'\n");
  rm(dir);
});

test('recipe: isti ulaz daje isti recept, drugi frejmovi drugi', () => {
  const dir = episodeWithClips(1);
  const plan = planCuts(storyboardOf([5]), { outroStart: null });
  const opts = { dir, width: 1920, height: 1080, fps: FPS };
  assert.deepEqual(recipe(plan.segments[0], opts), recipe(plan.segments[0], opts));
  const other = planCuts(storyboardOf([6]), { outroStart: null }).segments[0];
  assert.notDeepEqual(recipe(plan.segments[0], opts), recipe(other, opts));
  rm(dir);
});

// ---------------------------------------------------------------- parseArgs

test('parseArgs: podrazumevane vrednosti', () => {
  assert.deepEqual(parseArgs(['episodes/marathon']), {
    dir: 'episodes/marathon', res: '1080p', out: 'final.mp4', outroStart: null,
    force: false, dissolve: 0, dryRun: false, help: false, to: null,
  });
});

test('parseArgs: --to pravi uzorak i nikad ne zauzima final.mp4', () => {
  assert.equal(parseArgs(['ep', '--to', '16']).to, '16');
  assert.equal(parseArgs(['ep', '--to', '16']).out, 'sample.mp4');
  assert.equal(parseArgs(['ep', '--to=16', '--out', 'proba.mp4']).out, 'proba.mp4');
  assert.throws(() => parseArgs(['ep', '--to', '16', '--out', 'final.mp4']), /nije dozvoljen/);
});

test('cutStoryboard: seče do traženog shota i naraciju završava sa njim', () => {
  const sb = {
    fps: 24, narration_duration: 30,
    beats: [
      { beat_id: 'B01', shots: [{ shot_id: '01', t_out: 5 }, { shot_id: '02', t_out: 9 }] },
      { beat_id: 'B02', shots: [{ shot_id: '03', t_out: 14 }, { shot_id: '04', t_out: 30 }] },
    ],
  };
  const cut = cutStoryboard(sb, '03');
  assert.deepEqual(cut.beats.flatMap((b) => b.shots.map((s) => s.shot_id)), ['01', '02', '03']);
  assert.equal(cut.narration_duration, 14);
  assert.equal(sb.beats[1].shots.length, 2, 'ulaz ostaje netaknut');
  assert.throws(() => cutStoryboard(sb, '77'), /--to 77: nema tog shota/);
});

test('muxArgs: limit uzorka seče izlaz, bez njega nema -t', () => {
  const args = muxArgs('v.mp4', 'n.mp3', 's.mp4', 'a.wav', 75.667);
  assert.equal(args[args.indexOf('-t') + 1], '75.667');
  assert.equal(args.at(-1), 's.mp4');
  assert.ok(!muxArgs('v.mp4', 'n.mp3', 'f.mp4', 'a.wav').includes('-t'));
});

test('stillFilter: efekti na slici idu pre zuma, natpisi posle njega', () => {
  const f = stillFilter(1920, 1080, FPS, 'push', 120, { image: 'C:/e p/01.image.ass', screen: 'C:/e p/01.screen.ass' });
  assert.ok(f.indexOf('01.image.ass') < f.indexOf('perspective='), f);
  assert.ok(f.indexOf('01.screen.ass') > f.indexOf('scale=1920:1080'), f);
  assert.equal(stillFilter(1920, 1080, FPS, 'push', 120, null), stillFilter(1920, 1080, FPS, 'push', 120));
});

test('stillFilter: hold sa efektima ostaje bez pokreta, a efekti se peku u 4:4:4', () => {
  const f = stillFilter(1920, 1080, FPS, 'hold', 120, { image: 'a.ass', screen: null });
  assert.ok(!f.includes('perspective'), f);
  assert.ok(f.indexOf('yuv444p') < f.indexOf('a.ass') && f.indexOf('a.ass') < f.indexOf('yuv420p'), f);
  assert.ok(!stillFilter(1920, 1080, FPS, 'hold', 120).includes('yuv444p'));
});

test('recipe: efekti ulaze samo kad postoje, pa stari keš ostaje važeći', () => {
  const seg = { kind: 'shot', mode: 'still', motion: 'push', source: 'nema.jpeg', use_in: 0, frames: 10 };
  const opt = { dir: '.', width: 1920, height: 1080, fps: 24 };
  assert.ok(!('fx' in recipe(seg, opt)));
  assert.notEqual(recipe({ ...seg, fx: { image: 'a', screen: null } }, opt).fx, recipe({ ...seg, fx: { image: 'b', screen: null } }, opt).fx);
});

test('parseArgs: oba oblika opcije sa vrednošću', () => {
  assert.equal(parseArgs(['ep', '--res', '720p']).res, '720p');
  assert.equal(parseArgs(['ep', '--res=1440p']).res, '1440p');
  assert.equal(parseArgs(['ep', '--out', 'final-new.mp4']).out, 'final-new.mp4');
  assert.equal(parseArgs(['ep', '--out=final-new.mp4']).out, 'final-new.mp4');
  assert.equal(parseArgs(['ep', '--outro-start', '288']).outroStart, 288);
  assert.equal(parseArgs(['ep', '--outro-start=288.5']).outroStart, 288.5);
});

test('parseArgs: sve rezolucije iz RES prolaze', () => {
  for (const r of Object.keys(RES)) assert.equal(parseArgs(['ep', '--res', r]).res, r);
});

test('parseArgs: odbija nepoznatu rezoluciju i izlistava postojeće', () => {
  assert.throws(() => parseArgs(['ep', '--res', '4k']), /nepoznata rezolucija 4k/);
});

test('parseArgs: odbija nepoznatu opciju, višak argumenta i prazan poziv', () => {
  // `--dissolve` je od C10 poznata opcija; testovi za nju su u assemble-dissolve.test.mjs.
  assert.throws(() => parseArgs(['ep', '--xfade', '8']), /nepoznata opcija --xfade/);
  assert.throws(() => parseArgs(['ep', 'ep2']), /višak argumenta/);
  assert.throws(() => parseArgs([]), /nedostaje folder epizode/);
});

test('parseArgs: opcija bez vrednosti pada', () => {
  assert.throws(() => parseArgs(['ep', '--out']), /--out traži vrednost/);
  assert.throws(() => parseArgs(['ep', '--outro-start', 'juče']), /traži broj sekundi/);
});

test('parseArgs: --help ne traži folder', () => {
  assert.equal(parseArgs(['--help']).help, true);
});

// ---------------------------------------------------------------- still kadrovi (schemas.md §3.3.2)
//
// Still shot je jedna slika kojoj pokret daje montaža. Testovi ispod čuvaju tri odluke:
//   - still se **popunjava** (`increase` + `crop`), a ne uokviruje — izvor 43:24 bi na `pad`-u
//     dobio 4 px crne trake gore i dole na svakoj slici
//   - iznos zuma je konstanta, ne polje po shotu (jedan izgled epizode, ne 45 njih)
//   - pokret je `perspective` sa float prozorom i ease-in-out, nikad `zoompan` (trza u celim px)

/** Still shot sa slikom kao izvorom. */
const stillShot = (n, tIn, len, motion = 'push') => shot(n, tIn, len, {
  render_mode: 'still',
  still_motion: motion,
  source_file: `shots/shot${String(n).padStart(2, '0')}.jpeg`,
  motion_budget: null,
  animation_prompt: null,
});

/** Storyboard od jednog still shota. */
function stillStoryboardOf(motion = 'push', len = 5) {
  const sb = storyboardOf([len]);
  sb.beats[0].shots = [stillShot(1, 0, len, motion)];
  return sb;
}

/** Red iz `inspectSources` za sliku: postoji, ima dimenzije, nema trajanje. */
const stillSource = (width, height) => new Map([['shots/shot01.jpeg', {
  source: 'shots/shot01.jpeg', file: 'x', exists: true, duration: null, start: 0,
  available: null, error: null, width, height,
}]]);

test('stillFilter: slika se popunjava, ne uokviruje — nigde pad, svuda crop', () => {
  const f = stillFilter(1920, 1080, FPS, 'push', 120);
  assert.ok(!f.includes('pad='), f);
  assert.match(f, /force_original_aspect_ratio=increase/);
  assert.match(f, /crop=3840:2160/);
  assert.match(f, /setsar=1$/);
  assert.ok(f.includes('format=yuv420p'), f);
});

test('stillFilter: međukanvas je STILL_SUPERSAMPLE puta izlaz — sub-pikselska glatkoća', () => {
  assert.equal(STILL_SUPERSAMPLE, 2);
  const f = stillFilter(1920, 1080, FPS, 'push', 120);
  assert.match(f, new RegExp(`scale=${1920 * STILL_SUPERSAMPLE}:${1080 * STILL_SUPERSAMPLE}`));
});

test('stillFilter: perspective sa float prozorom po frejmu, bez zoompan-a, pa 2× smanjenje', () => {
  const f = stillFilter(1920, 1080, FPS, 'push', 120);
  assert.ok(!f.includes('zoompan'), 'zoompan iseca u celim pikselima i trza');
  assert.match(f, /perspective=.*:interpolation=cubic:sense=source:eval=frame/);
  assert.match(f, /scale=1920:1080:flags=lanczos/);
  assert.match(f, /fps=24/);
});

test('stillFilter: zum je blag (1.06) i ide ease-in-out, ne linearno', () => {
  assert.equal(STILL_ZOOM, 1.06);
  const f = stillFilter(1920, 1080, FPS, 'push', 120);
  assert.ok(f.includes('(0.5-0.5*cos(PI*on/119))'), f);
});

test('stillFilter: push i pull su ista putanja u dva smera', () => {
  const push = stillFilter(1920, 1080, FPS, 'push', 120);
  const pull = stillFilter(1920, 1080, FPS, 'pull', 120);
  assert.ok(push.includes('(W/(1+0.06*'), push);
  assert.ok(pull.includes(`(W/(${STILL_ZOOM}-0.06*`), pull);
  assert.notEqual(push, pull);
});

test('stillFilter: pan drži zum konstantnim i pomera x, a pan-left je obrnut pan-right', () => {
  const right = stillFilter(1920, 1080, FPS, 'pan-right', 120);
  const left = stillFilter(1920, 1080, FPS, 'pan-left', 120);
  for (const f of [right, left]) {
    assert.ok(f.includes(`(W/${STILL_ZOOM})`), f);
    assert.ok(f.includes(`y0='(0.5*(H-(H/${STILL_ZOOM})))'`), 'vertikalno ostaje centrirano');
  }
  assert.ok(right.includes("x0='((0.5-0.5*cos("), right);
  assert.ok(left.includes("x0='((1-(0.5-0.5*cos("), left);
});

test('stillFilter: hold je potpuno statičan — bez pokreta', () => {
  const f = stillFilter(1920, 1080, FPS, 'hold', 120);
  assert.ok(!f.includes('perspective'), f);
  assert.match(f, /crop=1920:1080/);
});

test('stillFilter: jedan frejm nema po čemu da se pomera, pa pokret otpada', () => {
  assert.ok(!stillFilter(1920, 1080, FPS, 'push', 1).includes('perspective'));
});

test('endcardArgs: end card se popunjava kao still, bez crnih traka', () => {
  const seg = planCuts(storyboardOf([5]), { outroStart: null }).segments.at(-1);
  const args = endcardArgs(seg, { dir: 'ep', width: 1920, height: 1080, fps: FPS, out: 'e.mp4' });
  const vf = args[idx(args, '-vf') + 1];
  assert.ok(!vf.includes('pad='), vf);
  assert.match(vf, /crop=1920:1080/);
});

test('endcardStart: end card preuzima sliku na početku poslednjeg shota', () => {
  assert.equal(endcardStart(storyboardOf([5, 4, 3])), 9);
});

test('introClip: intro_file iz manifesta, jačina podrazumevano INTRO_VOLUME', () => {
  const dir = tmpEpisode({ 'episode.json': JSON.stringify({ intro_file: 'shots/video1.mp4' }) });
  assert.deepEqual(introClip(dir), { file: 'shots/video1.mp4', volume: INTRO_VOLUME });
  rm(dir);
  const bez = tmpEpisode({ 'episode.json': JSON.stringify({ intro_file: null }) });
  assert.equal(introClip(bez), null);
  rm(bez);
});

// ---------------------------------------------------------------- zvuk klipova (ambijent)

const graphOf = (args) => args[idx(args, '-filter_complex') + 1];
const endSamples = (graph) => [...graph.matchAll(/atrim=end_sample=(\d+)/g)].map((m) => Number(m[1]));

test('muxArgs sa ambijentom: zvuk klipova ispod narracije, amix bez normalizacije, bez -shortest', () => {
  const args = muxArgs('v.mp4', 'n.mp3', 'f.mp4', 'amb.wav');
  assert.deepEqual(args.filter((a, i) => args[i - 1] === '-i'), ['v.mp4', 'n.mp3', 'amb.wav']);
  assert.match(graphOf(args), /pan=stereo\|c0=c0\|c1=c0/);
  // normalize=0: amix bi inače prepolovio narraciju; longest: trag traje koliko i video
  assert.match(graphOf(args), /amix=inputs=2:duration=longest:normalize=0/);
  assert.deepEqual(args.filter((a, i) => args[i - 1] === '-map'), ['0:v:0', '[a]']);
  assert.equal(args[idx(args, '-c:v') + 1], 'copy');
  assert.ok(!args.includes('-shortest'));
});

test('CLIP_VOLUME: odluka korisnika — klipovi se ne mutiraju, ambijent ide na 10,5% (15% umanjeno za 30%)', () => {
  assert.equal(CLIP_VOLUME, 0.105);
  assert.ok(Math.abs(CLIP_VOLUME - 0.15 * 0.7) < 1e-12);
  assert.ok(CLIP_VOLUME < INTRO_VOLUME, 'ambijent klipova nije glasniji od uvodnog klipa');
});

test('ambientArgs: klip od use_in na zadatoj jačini, end card tišina, komad po komad tačan u semplovima', () => {
  const sb = storyboardOf([5, 3]);
  Object.assign(sb.beats[0].shots[1], { use_in: 1.5, use_out: 4.5 });
  const plan = planCuts(sb, { outroStart: null });   // dva shota + end card
  const args = ambientArgs(plan, { dir: 'ep', fps: FPS, volume: CLIP_VOLUME, out: 'amb.wav' });
  const parts = graphOf(args).split(';');

  assert.equal(args.filter((a) => a === '-i').length, 2, 'end card nema ulaz, on je tišina');
  assert.match(parts[0], /^\[0:a\].*atrim=start=0\.000000.*volume=0\.105,.*atrim=end_sample=240000/);
  assert.match(parts[1], /^\[1:a\].*atrim=start=1\.500000.*atrim=end_sample=144000/);
  assert.match(parts[2], /^anullsrc=r=48000:cl=stereo,atrim=end_sample=\d+\[p2\]$/);
  assert.equal(parts.at(-1), '[p0][p1][p2]concat=n=3:v=0:a=1[amb]');
  // Zbir komada je tačno dužina slike: trag i video ne mogu da se raziđu.
  assert.equal(endSamples(graphOf(args)).reduce((a, b) => a + b, 0), plan.totalFrames * (AUDIO_RATE / FPS));
  assert.equal(args[idx(args, '-ar') + 1], String(AUDIO_RATE));
});

test('ambientArgs: still kadar i klip bez audio streama daju tišinu, ne ulaz', () => {
  const sb = storyboardOf([5, 5]);
  sb.beats[0].shots[0] = stillShot(1, 0, 5, 'push');
  const plan = planCuts(sb, { outroStart: null, endcard: null });
  const sources = new Map([['shots/part02.mp4', { exists: true, hasAudio: false }]]);
  const args = ambientArgs(plan, { dir: 'ep', fps: FPS, volume: 0.15, sources, out: 'amb.wav' });
  assert.ok(!args.includes('-i'));
  assert.equal(graphOf(args).match(/anullsrc/g).length, 2);
});

test('ambientArgs: uvodni klip nosi svoju jačinu i fade od 0.3s pred rez', () => {
  const plan = planCuts(storyboardOf([3.917]), { outroStart: null, endcard: null });
  Object.assign(plan.segments[0], { source: 'shots/video1.mp4', use_in: 0, intro: true });
  const args = ambientArgs(plan, { dir: 'ep', fps: FPS, volume: 0.15, intro: { volume: 0.2 }, out: 'amb.wav' });
  assert.equal(args[idx(args, '-i') + 1], path.join('ep', 'shots/video1.mp4'));
  assert.match(graphOf(args), /volume=0\.2,/);
  // 3.917s je 94 frejma = 3.916667s; fade počinje 0.3s pre reza
  assert.match(graphOf(args), /afade=t=out:st=3\.616667:d=0\.3/);
});

test('ambientArgs: lanac spaja delove acrossfade-om od tačno D frejmova, izraženo u semplovima', () => {
  const sb = storyboardOf([4, 4]);
  for (const s of sb.beats[0].shots) s.link_group = 'g1';
  const plan = planCuts(sb, { outroStart: null, endcard: null, dissolveFrames: 8 });
  assert.equal(plan.segments[0].kind, 'chain');
  const graph = graphOf(ambientArgs(plan, { dir: 'ep', fps: FPS, volume: 0.15, out: 'amb.wav' }));
  assert.match(graph, /acrossfade=ns=16000:c1=tri:c2=tri/);
  // levi deo nosi rezervu od 8 frejmova za prelaz: (96 + 8) × 2000
  assert.deepEqual(endSamples(graph), [208000, 192000]);
});

test('clipVolume: podrazumevano CLIP_VOLUME, episode.json nadjačava, nula je nemi režim, negativno pada', () => {
  const cases = [[{}, CLIP_VOLUME], [{ clip_volume: 0 }, 0], [{ clip_volume: 0.3 }, 0.3]];
  for (const [manifest, want] of cases) {
    const dir = tmpEpisode({ 'episode.json': JSON.stringify(manifest) });
    assert.equal(clipVolume(dir), want, JSON.stringify(manifest));
    rm(dir);
  }
  const lose = tmpEpisode({ 'episode.json': JSON.stringify({ clip_volume: -1 }) });
  assert.throws(() => clipVolume(lose), /clip_volume/);
  rm(lose);
});

test('build: sa clipVolume pravi ambijentalni trag pre mux-a, a mux ga meša ispod narracije', async () => {
  const dir = episodeWithClips(2);
  const calls = [];
  const plan = planCuts(storyboardOf([5, 5]), { outroStart: null });
  await build(plan, dir, buildOpts({ run: fakeRun(calls), clipVolume: 0.15 }));
  assert.equal(calls.length, 6);       // 2 shota + end card + concat + ambijent + mux
  const ambient = calls.at(-2).at(-1);
  assert.ok(ambient.endsWith('ambient.wav'));
  assert.ok(calls.at(-1).includes(ambient), 'mux mora da uzme ambijentalni trag');
  rm(dir);
});

test('stillFilter: nepoznat pokret pada, ne renderuje se tiho kao hold', () => {
  assert.throws(() => stillFilter(1920, 1080, FPS, 'zoom-out', 120), /zoom-out/);
});

test('stillArgs: -loop 1 pre -i, zakucan broj frejmova, bez -tune i bez -ss', () => {
  const seg = segOf(stillStoryboardOf('push'));
  const args = stillArgs(seg, { dir: 'ep', width: 1920, height: 1080, fps: FPS, out: 'o.mp4' });
  assert.ok(idx(args, '-loop') < idx(args, '-i'), '-loop mora da bude ulazna opcija');
  assert.equal(args[idx(args, '-frames:v') + 1], String(seg.frames));
  assert.ok(args.includes('-an'));
  assert.ok(!args.includes('-tune'), 'pokret postoji, pa stillimage tune nije tačan');
  assert.ok(!args.includes('-ss'), 'u sliku se ne ulazi od 0.5s');
  assert.equal(args[idx(args, '-i') + 1], path.join('ep', 'shots/shot01.jpeg'));
});

test('planCuts: segment nosi režim i pokret, pa build zna koju granu da uzme', () => {
  const still = planCuts(stillStoryboardOf('pan-left'), { outroStart: null }).segments[0];
  assert.equal(still.mode, 'still');
  assert.equal(still.motion, 'pan-left');
  // clip segment nosi režim takođe, samo drugi — grananje je uvek eksplicitno
  const clip = planCuts(storyboardOf([5]), { outroStart: null }).segments[0];
  assert.equal(clip.mode, 'clip');
  assert.equal(clip.motion, null);
});

test('recipe: promena pokreta regeneriše segment', () => {
  const opts = { dir: 'ep', width: 1920, height: 1080, fps: FPS };
  const a = recipe(segOf(stillStoryboardOf('push')), opts);
  const b = recipe(segOf(stillStoryboardOf('pull')), opts);
  assert.equal(a.mode, 'still');
  assert.notDeepEqual(a, b);
});

test('validate: slika se ne meri trajanjem, samo postojanjem', async () => {
  const plan = planCuts(stillStoryboardOf('push'), { outroStart: null, endcard: null });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at-still-'));
  fs.mkdirSync(path.join(dir, 'shots'));
  fs.writeFileSync(path.join(dir, 'shots', 'shot01.jpeg'), 'x');
  fs.writeFileSync(path.join(dir, 'n.mp3'), 'x');
  // probe nad slikom ne vraća trajanje; na clip putanji bi to bio problem
  const probe = async () => ({ duration: null, start: 0, width: 2752, height: 1536 });
  const problems = await validate(plan, dir, { narration: 'n.mp3', endcard: null }, { probe });
  assert.deepEqual(problems, []);
});

test('validate: slika koja ne postoji je i dalje problem', async () => {
  const plan = planCuts(stillStoryboardOf('push'), { outroStart: null, endcard: null });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at-still-'));
  fs.writeFileSync(path.join(dir, 'n.mp3'), 'x');
  const probe = async () => ({ duration: null, start: 0 });
  const problems = await validate(plan, dir, { narration: 'n.mp3', endcard: null }, { probe });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /shot01\.jpeg/);
});

test('qcReport: still kadrovi imaju svoju sekciju, sa pokretom i dimenzijama', () => {
  const plan = planCuts(stillStoryboardOf('pan-right'), { outroStart: null, endcard: null });
  const md = qcReport({ plan, sources: stillSource(2752, 1536), width: 1920, height: 1080 });
  assert.match(md, /## Still kadrovi/);
  assert.match(md, /pan-right/);
  assert.match(md, /2752×1536/);
});

test('qcReport: still ne ulazi u kandidate za regeneraciju — slika nema udeo iskorišćenja', () => {
  const plan = planCuts(stillStoryboardOf('push'), { outroStart: null, endcard: null });
  const md = qcReport({ plan, sources: stillSource(2752, 1536), width: 1920, height: 1080 });
  const summary = md.split('## Nedostajući partovi')[0];
  assert.ok(!summary.includes('ERROR'), summary);
  assert.match(md, /Kandidati za regeneraciju \| OK/);
});

test('qcReport: preuska slika za zum je WARN, ne ERROR', () => {
  const plan = planCuts(stillStoryboardOf('push'), { outroStart: null, endcard: null });
  const md = qcReport({ plan, sources: stillSource(64, 36), width: 1920, height: 1080 });
  assert.match(md, /Still kadrovi \| WARN/);
  assert.match(md, /64×36/);
});

// ---------------------------------------------------------------- zamrznut poslednji frejm

/** Mapa izvora kakvu vraća `inspectSources`, sa jednim klipom zadatog trajanja. */
const clipSource = (available, source = 'shots/part01.mp4') => new Map([[source, {
  source, file: source, exists: true, duration: available, start: 0, available,
  width: 1280, height: 720, hasAudio: true, error: null,
}]]);

test('freezeTail: bez polja prazno, niz shot_id-ova se poravnava na dve cifre, pogrešan tip pada', () => {
  const none = tmpEpisode({ 'episode.json': JSON.stringify({}) });
  assert.deepEqual([...freezeTail(none)], []);
  const some = tmpEpisode({ 'episode.json': JSON.stringify({ freeze_tail: ['09', '7'] }) });
  assert.deepEqual([...freezeTail(some)], ['09', '07']);
  const bad = tmpEpisode({ 'episode.json': JSON.stringify({ freeze_tail: [9] }) });
  assert.throws(() => freezeTail(bad), /freeze_tail/);
  [none, some, bad].forEach(rm);
});

test('applyFreeze: zamrzava samo odobren shot kome izvor ne traje dovoljno', () => {
  const plan = planCuts(storyboardOf([6.25]), { outroStart: null });
  assert.deepEqual(applyFreeze(plan, clipSource(6), new Set()), [], 'bez odobrenja nema zamrzavanja');
  assert.equal(plan.segments[0].freeze, undefined);

  const frozen = applyFreeze(plan, clipSource(6), new Set(['01']));
  assert.equal(frozen.length, 1);
  assert.equal(plan.segments[0].freeze, 0.25);

  const long = planCuts(storyboardOf([6.25]), { outroStart: null });
  assert.deepEqual(applyFreeze(long, clipSource(8), new Set(['01'])), [], 'odobrenje nije naredba');
  assert.equal(long.segments[0].freeze, undefined);
});

test('validate: odobren zamrznut rep pokriva manjak, neodobren i dalje zaustavlja montažu', async () => {
  const dir = tmpEpisode({ 'narration.mp3': 'x', 'endcard.jpeg': 'x', 'shots/part01.mp4': 'x' });
  const media = { narration: 'narration.mp3', endcard: 'endcard.jpeg' };
  const plain = planCuts(storyboardOf([6.25]), { outroStart: null });
  assert.equal((await validate(plain, dir, media, { sources: clipSource(6) })).length, 1);

  const frozen = planCuts(storyboardOf([6.25]), { outroStart: null });
  applyFreeze(frozen, clipSource(6), new Set(['01']));
  assert.deepEqual(await validate(frozen, dir, media, { sources: clipSource(6) }), []);
  rm(dir);
});

test('shotArgs: zamrznut rep je tpad koji klonira poslednji frejm, posle videoFilter-a', () => {
  const opt = { dir: 'ep', width: 1920, height: 1080, fps: FPS, out: 'o.mp4' };
  const seg = planCuts(storyboardOf([6.25]), { outroStart: null }).segments[0];
  const plain = shotArgs(seg, opt);
  assert.ok(!plain[idx(plain, '-vf') + 1].includes('tpad'));

  const args = shotArgs({ ...seg, freeze: 0.25 }, opt);
  const vf = args[idx(args, '-vf') + 1];
  assert.ok(vf.startsWith(videoFilter(1920, 1080, FPS)), vf);
  assert.match(vf, /,tpad=stop_mode=clone:stop_duration=0\.33333\d$/);
  assert.equal(args[idx(args, '-frames:v') + 1], String(seg.frames), 'broj frejmova i dalje zakucan');
});

test('recipe: zamrznut rep ulazi u recept, a segment bez njega ga ne nosi (stari keš ostaje važeći)', () => {
  const opt = { dir: 'ep', width: 1920, height: 1080, fps: FPS };
  const seg = planCuts(storyboardOf([6.25]), { outroStart: null }).segments[0];
  assert.ok(!('freeze' in recipe(seg, opt)));
  assert.equal(recipe({ ...seg, freeze: 0.25 }, opt).freeze, 0.25);
});

test('ambientArgs: zvuk zamrznutog shota se gasi na kraju stvarnog zvuka, ne na rezu', () => {
  const plan = planCuts(storyboardOf([6.25]), { outroStart: null, endcard: null });
  plan.segments[0].freeze = 0.25;
  const graph = graphOf(ambientArgs(plan, { dir: 'ep', fps: FPS, volume: CLIP_VOLUME, out: 'amb.wav' }));
  assert.match(graph, /afade=t=out:st=5\.980000:d=0\.02/);
  assert.match(graph, /atrim=end_sample=300000/, 'komad i dalje traje ceo rez');
});

test('qcReport: zamrznut shot nije prekratak izvor, ima svoju sekciju i red u rezimeu', () => {
  const plan = planCuts(storyboardOf([6.25]), { outroStart: null, endcard: null });
  applyFreeze(plan, clipSource(6), new Set(['01']));
  const md = qcReport({ plan, sources: clipSource(6), width: 1920, height: 1080 });
  assert.match(md, /Prekratki izvori \| OK/);
  assert.match(md, /Zamrznut poslednji frejm \| — \| 1 od 1, odobreno u `freeze_tail`/);
  assert.match(md, /## Zamrznut poslednji frejm/);
  assert.match(md, /\| 01 \| `shots\/part01\.mp4` \| 6s \| 6\.25s \| 0\.25s \|/);
});

test('qcReport: red „Zvuk klipova" piše jačinu sa decimalom (10.5%), ne zaokruženu na 11%', () => {
  const plan = planCuts(storyboardOf([6]), { outroStart: null, endcard: null });
  const md = qcReport({ plan, sources: clipSource(8), width: 1920, height: 1080, clipVolume: CLIP_VOLUME });
  assert.match(md, /Zvuk klipova \| — \| 10\.5% ispod narracije/);
  assert.ok(!md.includes('11% ispod narracije'));
});

test('qcReport: bez zamrznutih shotova nema ni sekcije ni reda', () => {
  const plan = planCuts(storyboardOf([6]), { outroStart: null, endcard: null });
  const md = qcReport({ plan, sources: clipSource(8), width: 1920, height: 1080 });
  assert.ok(!md.includes('Zamrznut poslednji frejm'));
});

// ---------------------------------------------------------------- zamrznut prvi i poslednji frejm (freeze_split)

test('freezeSplit: bez polja prazno, niz shot_id-ova se poravnava na dve cifre, pogrešan tip pada', () => {
  const none = tmpEpisode({ 'episode.json': JSON.stringify({}) });
  assert.deepEqual([...freezeSplit(none)], []);
  const some = tmpEpisode({ 'episode.json': JSON.stringify({ freeze_split: ['1', '12'] }) });
  assert.deepEqual([...freezeSplit(some)], ['01', '12']);
  const bad = tmpEpisode({ 'episode.json': JSON.stringify({ freeze_split: 1 }) });
  assert.throws(() => freezeSplit(bad), /freeze_split/);
  [none, some, bad].forEach(rm);
});

test('applyFreeze: freeze_split deli manjak na pola, pola ispred klipa i pola iza njega', () => {
  const plan = planCuts(storyboardOf([6.25]), { outroStart: null });
  const frozen = applyFreeze(plan, clipSource(6), new Set(), new Set(['01']));
  assert.equal(frozen.length, 1);
  assert.equal(plan.segments[0].freezeHead, 0.125);
  assert.equal(plan.segments[0].freeze, 0.125);
  assert.equal(frozen[0].head, 0.125);
  assert.equal(frozen[0].freeze, 0.125);

  const long = planCuts(storyboardOf([6.25]), { outroStart: null });
  assert.deepEqual(applyFreeze(long, clipSource(8), new Set(), new Set(['01'])), [], 'odobrenje nije naredba');
  assert.equal(long.segments[0].freezeHead, undefined);
});

test('applyFreeze: shot u oba spiska se deli (freeze_split pobeđuje freeze_tail)', () => {
  const plan = planCuts(storyboardOf([6.25]), { outroStart: null });
  applyFreeze(plan, clipSource(6), new Set(['01']), new Set(['01']));
  assert.equal(plan.segments[0].freezeHead, 0.125);
  assert.equal(plan.segments[0].freeze, 0.125);
});

test('validate: odobren freeze_split pokriva manjak, bez odobrenja montaža staje', async () => {
  const dir = tmpEpisode({ 'narration.mp3': 'x', 'endcard.jpeg': 'x', 'shots/part01.mp4': 'x' });
  const media = { narration: 'narration.mp3', endcard: 'endcard.jpeg' };
  const split = planCuts(storyboardOf([6.25]), { outroStart: null });
  applyFreeze(split, clipSource(6), new Set(), new Set(['01']));
  assert.deepEqual(await validate(split, dir, media, { sources: clipSource(6) }), []);
  rm(dir);
});

test('shotArgs: freeze_split je tpad sa startom u frejmovima i klonom poslednjeg frejma na kraju', () => {
  const opt = { dir: 'ep', width: 1920, height: 1080, fps: FPS, out: 'o.mp4' };
  const seg = planCuts(storyboardOf([6.25]), { outroStart: null }).segments[0];
  const args = shotArgs({ ...seg, freezeHead: 0.5, freeze: 0.25 }, opt);
  const vf = args[idx(args, '-vf') + 1];
  assert.ok(vf.startsWith(videoFilter(1920, 1080, FPS)), vf);
  assert.match(vf, /,tpad=start=12:start_mode=clone:stop_mode=clone:stop_duration=0\.33333\d$/);
  assert.equal(args[idx(args, '-frames:v') + 1], String(seg.frames), 'broj frejmova i dalje zakucan');
});

test('recipe: freezeHead ulazi u recept samo kad postoji', () => {
  const opt = { dir: 'ep', width: 1920, height: 1080, fps: FPS };
  const seg = planCuts(storyboardOf([6.25]), { outroStart: null }).segments[0];
  assert.ok(!('freezeHead' in recipe(seg, opt)));
  assert.equal(recipe({ ...seg, freezeHead: 0.125, freeze: 0.125 }, opt).freezeHead, 0.125);
});

test('ambientArgs: zvuk klipa kreće tek posle zamrznutog početka i gasi se pre zamrznutog kraja', () => {
  const plan = planCuts(storyboardOf([6.25]), { outroStart: null, endcard: null });
  Object.assign(plan.segments[0], { freezeHead: 0.125, freeze: 0.125 });
  const graph = graphOf(ambientArgs(plan, { dir: 'ep', fps: FPS, volume: CLIP_VOLUME, out: 'amb.wav' }));
  assert.match(graph, /afade=t=in:d=0\.02,adelay=6000S\|6000S,apad=whole_len=300000/, graph);
  assert.match(graph, /afade=t=out:st=6\.105000:d=0\.02/, graph);
  assert.match(graph, /atrim=end_sample=300000/, 'komad i dalje traje ceo rez');
});

test('qcReport: freeze_split ima svoju sekciju sa početkom i krajem, a nije prekratak izvor', () => {
  const plan = planCuts(storyboardOf([6.25]), { outroStart: null, endcard: null });
  applyFreeze(plan, clipSource(6), new Set(), new Set(['01']));
  const md = qcReport({ plan, sources: clipSource(6), width: 1920, height: 1080 });
  assert.match(md, /Prekratki izvori \| OK/);
  assert.match(md, /Zamrznut prvi i poslednji frejm \| — \| 1 od 1, odobreno u `freeze_split`/);
  assert.match(md, /## Zamrznut prvi i poslednji frejm/);
  assert.match(md, /\| 01 \| `shots\/part01\.mp4` \| 6s \| 6\.25s \| 0\.125s \| 0\.125s \|/);
  assert.ok(!md.includes('## Zamrznut poslednji frejm'), 'rep-only sekcija ne sme da se pojavi');
});

// ---------------------------------------------------------------- predugačke komande (compilation)

test('filterToScript: kratka komanda ostaje netaknuta', () => {
  const args = ['-y', '-i', 'a.mp4', '-filter_complex', '[0:a]anull[a]', '-map', '[a]', 'out.wav'];
  assert.deepEqual(filterToScript(args, 'nikad-napisan.txt'), args);
});

test('filterToScript: predugačak filter graf ide u fajl, a ostali argumenti ostaju na mestu', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at-asm-'));
  const graph = Array.from({ length: 200 }, (_, i) => `[${i}:a]anull[p${i}]`).join(';');
  const args = ['-y', '-i', 'a.mp4', '-filter_complex', graph, '-map', '[amb]', 'out.wav'];
  const file = path.join(dir, 'filter.txt');
  const out = filterToScript(args, file, 500);
  assert.equal(fs.readFileSync(file, 'utf8'), graph);
  assert.deepEqual(out, ['-y', '-i', 'a.mp4', '-filter_complex_script', file, '-map', '[amb]', 'out.wav']);
  assert.ok(!out.includes('-filter_complex'));
  fs.rmSync(dir, { recursive: true, force: true });
});

// ---------------------------------------------------------------- scena (schemas.md §3.3.3)

const sceneShot = (n, tIn, len, id = 'proba') => shot(n, tIn, len, { render_mode: 'scene', scene: id,
  source_file: `shots/scene-${id}.mp4`, motion_budget: null, image_prompt: null, animation_prompt: null, gen_len: null });
const sceneSb = (len = 5) => { const sb = storyboardOf([len]); sb.beats[0].shots = [sceneShot(1, 0, len)]; return sb; };
const sceneSrc = (available) => { const m = clipSource(available, 'shots/scene-proba.mp4');
  m.get('shots/scene-proba.mp4').hasAudio = false; return m; };
const MEDIA = { narration: 'narration.mp3', endcard: 'endcard.jpeg' };

test('planCuts: scena je segment režima scene, sa imenom i punom dužinom; ostali segmenti nemaju ta polja', () => {
  const seg = segOf(sceneSb(5));
  assert.deepEqual([seg.mode, seg.scene, seg.scene_len], ['scene', 'proba', 5]);
  assert.ok(!('scene' in segOf(storyboardOf([5]))));
});

test('validate: scena tačne dužine prolazi; razlika veća od frejma zaustavlja montažu uz komandu', async () => {
  const dir = tmpEpisode({ 'narration.mp3': 'x', 'endcard.jpeg': 'x', 'shots/scene-proba.mp4': 'x' });
  const plan = planCuts(sceneSb(5), { outroStart: null });
  assert.deepEqual(await validate(plan, dir, MEDIA, { sources: sceneSrc(5) }), []);
  assert.deepEqual(await validate(plan, dir, MEDIA, { sources: sceneSrc(5.04) }), []);
  const p = await validate(plan, dir, MEDIA, { sources: sceneSrc(5.5) });
  assert.match(p.join('\n'), /shot 01: scena proba traje 5\.5s, a shot 5s — pusti node tools\/scene\.mjs .+ --only proba/);
  rm(dir);
});

test('validate: scena starija od scenes.json ili timing.json zaustavlja montažu', async () => {
  const dir = tmpEpisode({ 'narration.mp3': 'x', 'endcard.jpeg': 'x', 'shots/scene-proba.mp4': 'x', 'scenes.json': '{}', 'timing.json': '{}' });
  const at = (f, iso) => fs.utimesSync(path.join(dir, f), new Date(iso), new Date(iso));
  at('shots/scene-proba.mp4', '2026-12-01T00:00:00Z'); at('timing.json', '2026-12-01T00:00:00Z'); at('scenes.json', '2026-12-02T00:00:00Z');
  const plan = planCuts(sceneSb(5), { outroStart: null });
  assert.match((await validate(plan, dir, MEDIA, { sources: sceneSrc(5) })).join('\n'), /scena proba je starija od scenes\.json/);
  assert.equal(sceneStale(dir, 'shots/scene-proba.mp4'), 'scenes.json');
  at('shots/scene-proba.mp4', '2026-12-03T00:00:00Z');
  assert.deepEqual(await validate(plan, dir, MEDIA, { sources: sceneSrc(5) }), []);
  rm(dir);
});

test('ambientArgs: scena je nema i bez mape izvora', () => {
  const args = ambientArgs(planCuts(sceneSb(5), { outroStart: null }), { dir: 'ep', fps: 24, volume: CLIP_VOLUME, out: 'a.wav' });
  assert.ok(!args.includes(path.join('ep', 'shots/scene-proba.mp4')));
});

test('applyFreeze: scena se ne zamrzava ni uz odobrenje', () => {
  const plan = planCuts(sceneSb(5), { outroStart: null });
  assert.deepEqual(applyFreeze(plan, sceneSrc(4), new Set(['01'])), []);
  assert.equal(plan.segments[0].freeze, undefined);
});
