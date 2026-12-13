// tools/join-narration.mjs
//
// Naracija snimljena u delovima (ElevenLabs prima 10.000 znakova odjednom, AGENTS pravilo 10)
// -> jedan `narration.mp3`, jer ceo lanac nizvodno (`align`, `assemble`, `publish`) zna za jedan fajl.
//
//   node tools/join-narration.mjs episodes/<slug> [--pause 0.7]
//
// Ulaz su `narrationPart1.mp3`, `narrationPart2.mp3`, … Kad je prvi deo sačuvan kao `narration.mp3`
// (tako ga ElevenLabs izvoz obično dobije), alat ga prvo preimenuje u `narrationPart1.mp3`: original
// se nikad ne gazi. Izlaz nosi `comment=at-join-narration`, i samo takav `narration.mp3` sme ponovo
// da se prepiše.
//
// Šav. Oznaka podele je uvek na granici pasusa, pa na spoj ide razmak jednak razmaku između pasusa.
// Delovi na krajevima već nose malo tišine; dopunjava se samo razlika, ništa se ne seče.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { round3 } from './contract.mjs';
import { probe, run } from './ffmpeg.mjs';

export const JOIN_MARK = 'at-join-narration';

/** Razmak između pasusa, izmeren na berlin-wall (2026-12-12); `--pause` ga gazi. */
export const DEFAULT_PAUSE = 0.7;

const OUT = 'narration.mp3';
const PART = /^narrationPart(\d+)\.mp3$/;

/** Imena delova redom po broju. Rupa u brojevima je greška: spoj bi tiho preskočio tekst. */
export function findParts(files) {
  const parts = files.map((f) => ({ f, n: Number(f.match(PART)?.[1] ?? 0) })).filter((p) => p.n > 0)
    .sort((a, b) => a.n - b.n);
  parts.forEach((p, i) => {
    if (p.n !== i + 1) throw new Error(`nedostaje narrationPart${i + 1}.mp3`);
  });
  if (parts.length < 2) throw new Error('za spajanje trebaju bar dva dela (narrationPart1.mp3, narrationPart2.mp3)');
  return parts.map((p) => p.f);
}

/** Tišina na krajevima fajla iz `silencedetect` loga. Tišine u sredini se ne gledaju. */
export function edgeSilence(log, duration) {
  const starts = [...String(log).matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...String(log).matchAll(/silence_end: (-?[\d.]+)/g)].map((m) => Number(m[1]));
  const NEAR = 0.05; // kontejner i dekoder se razilaze za par stotinki
  const head = starts.length && starts[0] <= NEAR ? (ends[0] ?? 0) : 0;
  const last = starts.at(-1);
  const lastEnd = ends.length === starts.length ? ends.at(-1) : duration;
  const tail = last !== undefined && last > NEAR && lastEnd >= duration - NEAR ? duration - last : 0;
  return { head: round3(head), tail: round3(tail) };
}

/** Koliko tišine se dodaje na svaki šav da razmak bude `pause`. */
export function seamPads(edges, pause) {
  return edges.slice(1).map((e, i) => round3(Math.max(0, pause - edges[i].tail - e.head)));
}

const USAGE = `node tools/join-narration.mjs episodes/<slug> [--pause <sekunde>]

  Spaja narrationPart1.mp3 + narrationPart2.mp3 + … u narration.mp3.
  --pause   razmak na šavu, 0–3 s (podrazumevano ${DEFAULT_PAUSE})`;

export function parseArgs(argv) {
  const out = { dir: null, pause: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--pause') {
      out.pause = Number(argv[++i]);
      if (!(out.pause >= 0 && out.pause <= 3)) throw new Error(`--pause traži broj 0–3\n\n${USAGE}`);
    } else if (a === '-h' || a === '--help') out.help = true;
    else if (a.startsWith('-')) throw new Error(`nepoznata opcija ${a}\n\n${USAGE}`);
    else if (out.dir === null) out.dir = a;
    else throw new Error(`višak argumenta ${a}\n\n${USAGE}`);
  }
  if (!out.help && !out.dir) throw new Error(`nedostaje folder epizode\n\n${USAGE}`);
  return out;
}

async function isOwnOutput(file) {
  const { stderr } = await run(['-hide_banner', '-i', file], { check: false });
  return stderr.includes(JOIN_MARK);
}

export async function main(argv, { log = console.log } = {}) {
  const args = parseArgs(argv);
  if (args.help) {
    log(USAGE);
    return 0;
  }
  const { dir } = args;
  if (!fs.existsSync(dir)) throw new Error(`folder epizode ne postoji: ${dir}`);
  const out = path.join(dir, OUT);
  const first = path.join(dir, 'narrationPart1.mp3');

  if (fs.existsSync(out) && !(await isOwnOutput(out))) {
    if (fs.existsSync(first)) {
      throw new Error(`${OUT} nije izlaz ovog alata, a narrationPart1.mp3 već postoji. ` +
        'Ako je to nov snimak prvog dela, preimenuj ga u narrationPart1.mp3 pa ponovi.');
    }
    fs.renameSync(out, first);
    log(`${OUT} -> narrationPart1.mp3 (prvi deo, sačuvan)`);
  }

  const files = findParts(fs.readdirSync(dir)).map((f) => path.join(dir, f));
  const parts = [];
  for (const file of files) {
    const { duration } = await probe(file);
    const { stderr } = await run(['-hide_banner', '-i', file, '-af', 'silencedetect=noise=-40dB:d=0.05', '-f', 'null', '-']);
    parts.push({ file, duration, ...edgeSilence(stderr, duration) });
  }
  const pads = seamPads(parts, args.pause ?? DEFAULT_PAUSE);

  const chain = parts.map((p, i) =>
    `[${i}:a]aresample=44100,aformat=channel_layouts=mono${pads[i] ? `,apad=pad_dur=${pads[i]}` : ''}[a${i}]`);
  const filter = `${chain.join(';')};${parts.map((_, i) => `[a${i}]`).join('')}concat=n=${parts.length}:v=0:a=1[out]`;
  await run(['-y', '-hide_banner', '-loglevel', 'error', ...files.flatMap((f) => ['-i', f]),
    '-filter_complex', filter, '-map', '[out]', '-c:a', 'libmp3lame', '-b:a', '192k',
    '-map_metadata', '-1', '-metadata', `comment=${JOIN_MARK}`, out]);

  parts.forEach((p, i) => {
    log(`deo ${i + 1}: ${path.basename(p.file)} ${p.duration.toFixed(2)}s` +
      (i < pads.length ? ` · šav ${round3(p.tail + pads[i] + parts[i + 1].head)}s (dodato ${pads[i]}s)` : ''));
  });
  const { duration } = await probe(out);
  log(`-> ${out.replace(/\\/g, '/')} ${duration}s (${Math.floor(duration / 60)}:${String(Math.round(duration % 60)).padStart(2, '0')})`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).then((c) => process.exit(c)).catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
