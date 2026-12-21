// PROBA (20. dec 2026) — kod za gledanje izgleda, nije alat i nema testove.
// Scena je HTML sa window.ready (Promise) i window.renderAt(sekunde). Chrome bez prozora crta
// svaki frejm, a ffmpeg ih spaja u mp4.
//   node render.mjs <scena.html> <sekunde> <izlaz.mp4> <port> [--stills 1,5,9]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CDP, Page, browserVersion, findChrome, sleep } from '../../../tools/cdp.mjs';
import { ffmpegPath } from '../../../tools/ffmpeg.mjs';

const [scene, seconds, out, port, flag, list] = process.argv.slice(2);
const FPS = 24;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'at-proba-'));
const chrome = spawn(findChrome(), [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--hide-scrollbars',
  '--allow-file-access-from-files', '--no-first-run', '--window-size=1920,1080', 'about:blank',
], { stdio: 'ignore' });
let cdp;
try {
  let v = null;
  for (let i = 0; i < 100 && !v; i++) { await sleep(200); v = await browserVersion(+port); }
  if (!v) throw new Error('Chrome se nije javio');
  cdp = await CDP.connect(v.webSocketDebuggerUrl);
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const page = new Page(cdp, sessionId, targetId);
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await page.navigate(pathToFileURL(path.resolve(scene)).href);
  await page.evaluate('window.ready.then(() => true)');
  const shot = async (t) => {
    await page.evaluate(`window.renderAt(${t}); new Promise(r => requestAnimationFrame(() => r(true)))`);
    const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 93 });
    return Buffer.from(data, 'base64');
  };
  if (flag === '--stills') {
    for (const t of list.split(',')) fs.writeFileSync(`${out}-${t}.jpg`, await shot(+t));
  } else {
    const ff = spawn(ffmpegPath(), ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-',
      '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', out], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((res, rej) => ff.on('close', (c) => (c ? rej(new Error('ffmpeg ' + c)) : res())));
    for (let f = 0; f < Math.round(seconds * FPS); f++) {
      const buf = await shot(f / FPS);
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    }
    ff.stdin.end();
    await done;
  }
  console.log('OK', out);
} finally {
  if (cdp) { await cdp.send('Browser.close').catch(() => {}); cdp.close(); } else chrome.kill();
  await sleep(800);
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 500 });
}
