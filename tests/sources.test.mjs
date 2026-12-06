// tests/sources.test.mjs
//
//   node --test "tests/*.test.mjs"
//
// tools/sources.mjs — doslovan tekst izvora u `.cache/sources/` i registar u `claims.json`
// (skil at-script, korak 1). Mreža se ne dira: `fetch`, `curl` i `pypdf` su ubrizgani.
//
// Odluka koju testovi čuvaju: `full` upisuje samo alat koji je tekst stvarno sačuvao
// (`fetch`, `add`). `mark` sme samo `summary` i `not_read` — agent ne može rukom da proglasi
// izvor pročitanim, a factcheck.mjs (V5) svejedno ne veruje `full`-u bez fajla.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { claimsErrors } from '../tools/contract.mjs';
import { checkEpisode } from '../tools/factcheck.mjs';
import { download, htmlTitle, htmlToText, main, toText } from '../tools/sources.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sources-'));
const readDoc = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'claims.json'), 'utf8'));

const PAGE = `<!doctype html><html><head><title>Emu War &ndash; Test</title>
<style>p{color:red}</style><script>var x = "not text";</script></head>
<body><nav>Menu</nav><h1>Emu War</h1>
<p>The report listed <b>986</b> confirmed kills.<sup>[12]</sup> Meredith&rsquo;s figure is disputed.</p>
<p>&ldquo;They can face machine guns&rdquo; &amp; more&#8230; &#x2014; caf&eacute;&nbsp;end</p>
</body></html>`;

/** Lažni fetch: vraća zadato telo i status, bez mreže. */
const fakeFetch = (body, { status = 200, type = 'text/html; charset=utf-8' } = {}) => async () => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (k) => (k.toLowerCase() === 'content-type' ? type : null) },
  arrayBuffer: async () => new TextEncoder().encode(body).buffer,
});

const quiet = { log: () => {}, now: () => '2026-12-06' };

// ---------------------------------------------------------------- HTML -> tekst

test('htmlToText: bez skripti i stilova, pasusi u redovima, entiteti dekodirani', () => {
  const t = htmlToText(PAGE);
  assert.doesNotMatch(t, /not text|color:red/);
  assert.match(t, /^Emu War$/m);
  assert.match(t, /The report listed 986 confirmed kills\.\[12\] Meredith’s figure is disputed\./);
  assert.match(t, /“They can face machine guns” & more… — café end/);
});

test('htmlToText: „>" unutar navodnika atributa ne seče oznaku (Wikipedia data-mw)', () => {
  const html = `<p><span data-mw='{"wt":"986 killed.<ref name=\\"J\\" />"}' class="x">Casualties</span> 986 emus</p>`;
  assert.equal(htmlToText(html), 'Casualties 986 emus\n');
});

test('htmlTitle: naslov stranice sa dekodiranim entitetima', () => {
  assert.equal(htmlTitle(PAGE), 'Emu War – Test');
  assert.equal(htmlTitle('<p>no title</p>'), null);
});

test('toText: PDF po potpisu %PDF-, HTML po tipu, ostalo kao tekst, charset iz zaglavlja', () => {
  const pdf = toText({ buffer: Buffer.from('%PDF-1.7 ...'), contentType: 'application/octet-stream' },
    { pdfImpl: () => 'pdf text' });
  assert.deepEqual([pdf.kind, pdf.text], ['pdf', 'pdf text']);
  assert.equal(toText({ buffer: Buffer.from(PAGE), contentType: 'text/html' }).kind, 'html');
  assert.equal(toText({ buffer: Buffer.from('plain'), contentType: 'text/plain' }).text, 'plain');
  const latin = toText({ buffer: Buffer.from([0x63, 0x61, 0x66, 0xe9]), contentType: 'text/plain; charset=windows-1252' });
  assert.equal(latin.text, 'café');
});

// ---------------------------------------------------------------- preuzimanje

test('download: 403 iz fetch-a pada na curl (sacred-texts zamka)', async () => {
  let curled = false;
  const r = await download('https://example.org/x', {
    fetchImpl: fakeFetch('', { status: 403 }),
    curlImpl: () => { curled = true; return { buffer: Buffer.from('ok'), contentType: 'text/plain' }; },
  });
  assert.equal(curled, true);
  assert.equal(r.method, 'curl');
});

test('download: kad padnu oba puta, greška kaže šta dalje (not_read ili add --file)', async () => {
  await assert.rejects(() => download('https://example.org/x', {
    fetchImpl: async () => { throw new Error('ECONNRESET'); },
    curlImpl: () => { throw new Error('curl: (22) 403'); },
  }), (err) => /add --file/.test(err.message) && /not_read/.test(err.message));
});

test('nevažeći poziv (nov izvor bez --kind) ne ostavlja tekst bez upisa u registar', async () => {
  const dir = tmp();
  await assert.rejects(() => main(['fetch', 'https://example.org/emu', '--id', 'S1', dir],
    { ...quiet, fetchImpl: fakeFetch(PAGE) }), /--kind/);
  assert.equal(fs.existsSync(path.join(dir, '.cache', 'sources', 'S1.txt')), false);
  assert.equal(fs.existsSync(path.join(dir, 'claims.json')), false);
});

// ---------------------------------------------------------------- fetch -> registar

test('fetch: pravi claims.json, upisuje S1 kao full i čuva tekst sa zaglavljem', async () => {
  const dir = tmp();
  const code = await main(['fetch', 'https://example.org/emu', '--id', 'S1', '--kind', 'tertiary', dir],
    { ...quiet, fetchImpl: fakeFetch(PAGE) });
  assert.equal(code, 0);
  const doc = readDoc(dir);
  assert.deepEqual(claimsErrors(doc), []);
  assert.deepEqual(doc.sources[0], {
    id: 'S1', title: 'Emu War – Test', url: 'https://example.org/emu', kind: 'tertiary',
    status: 'full', cache: '.cache/sources/S1.txt',
  });
  const text = fs.readFileSync(path.join(dir, '.cache', 'sources', 'S1.txt'), 'utf8');
  assert.match(text, /^# SOURCE S1 · https:\/\/example\.org\/emu · 2026-12-06 · fetch\/html/);
  assert.match(text, /986 confirmed kills/);
});

test('fetch: nov izvor bez --kind je greška; ponovni fetch zadržava kind i naslov', async () => {
  const dir = tmp();
  await assert.rejects(() => main(['fetch', 'https://example.org/emu', '--id', 'S1', dir],
    { ...quiet, fetchImpl: fakeFetch(PAGE) }), /--kind/);
  await main(['fetch', 'https://example.org/emu', '--id', 'S1', '--kind', 'secondary', '--title', 'Moj naslov', dir],
    { ...quiet, fetchImpl: fakeFetch(PAGE) });
  await main(['fetch', 'https://example.org/emu', '--id', 'S1', dir], { ...quiet, fetchImpl: fakeFetch(PAGE) });
  const s = readDoc(dir).sources;
  assert.equal(s.length, 1);
  assert.equal(s[0].kind, 'secondary');
  assert.equal(s[0].title, 'Moj naslov');
});

test('fetch: postojeće stavke i terms u claims.json ostaju netaknute', async () => {
  const dir = tmp();
  const doc = { sources: [], claims: [{ id: 'C01', note: 'agent' }], terms: { X: 'C01' } };
  fs.writeFileSync(path.join(dir, 'claims.json'), JSON.stringify(doc));
  await main(['fetch', 'https://example.org/emu', '--id', 'S1', '--kind', 'tertiary', dir],
    { ...quiet, fetchImpl: fakeFetch(PAGE) });
  const after = readDoc(dir);
  assert.deepEqual(after.claims, doc.claims);
  assert.deepEqual(after.terms, doc.terms);
});

test('id mora biti S<broj>', async () => {
  await assert.rejects(() => main(['fetch', 'https://example.org/emu', '--id', 'wiki', '--kind', 'tertiary', tmp()],
    { ...quiet, fetchImpl: fakeFetch(PAGE) }), /S<broj>/);
});

// ---------------------------------------------------------------- add, mark, list

test('add --file: tekst sačuvan rukom (Chrome get_page_text) postaje full izvor', async () => {
  const dir = tmp();
  const file = path.join(dir, 'page.txt');
  fs.writeFileSync(file, 'The Argus, 1932: the emus won the first round.');
  await main(['add', '--file', file, '--id', 'S2', '--kind', 'primary', '--title', 'The Argus, 19 Nov 1932',
    '--url', 'https://trove.example/1', dir], quiet);
  const s = readDoc(dir).sources[0];
  assert.deepEqual([s.status, s.cache, s.url], ['full', '.cache/sources/S2.txt', 'https://trove.example/1']);
  assert.match(fs.readFileSync(path.join(dir, s.cache), 'utf8'), /emus won the first round/);
});

test('mark: summary i not_read bez teksta; full se ne može upisati rukom', async () => {
  const dir = tmp();
  await main(['mark', '--id', 'S4', '--status', 'not_read', '--kind', 'secondary', '--title', 'Johnson 2006', dir], quiet);
  assert.deepEqual(readDoc(dir).sources[0], {
    id: 'S4', title: 'Johnson 2006', url: null, kind: 'secondary', status: 'not_read', cache: null,
  });
  await assert.rejects(() => main(['mark', '--id', 'S5', '--status', 'full', '--kind', 'primary', '--title', 'x', dir], quiet),
    /summary\|not_read/);
});

test('list: jedan red po izvoru, sa oznakom kad full nema tekst', async () => {
  const dir = tmp();
  await main(['fetch', 'https://example.org/emu', '--id', 'S1', '--kind', 'tertiary', dir], { ...quiet, fetchImpl: fakeFetch(PAGE) });
  fs.rmSync(path.join(dir, '.cache', 'sources', 'S1.txt'));
  const lines = [];
  await main(['list', dir], { log: (l) => lines.push(l) });
  assert.match(lines.join('\n'), /S1 .*full.*BEZ TEKSTA/);
});

// ---------------------------------------------------------------- sa factcheck-om

test('sources -> factcheck: citat bez oznake reference [12] prolazi V2 nad preuzetom stranicom', async () => {
  const dir = tmp();
  await main(['fetch', 'https://example.org/emu', '--id', 'S1', '--kind', 'tertiary', dir], { ...quiet, fetchImpl: fakeFetch(PAGE) });
  const doc = readDoc(dir);
  doc.claims.push({ id: 'C01', category: 'RECORD', weight: 'E', text: 'x',
    support: [{ source: 'S1', quote: 'listed 986 confirmed kills. Meredith’s figure is disputed' }],
    variants: [], script_says: [] });
  fs.writeFileSync(path.join(dir, 'claims.json'), JSON.stringify(doc));
  assert.deepEqual(checkEpisode(dir).findings.filter((f) => f.code === 'V2'), []);
});
