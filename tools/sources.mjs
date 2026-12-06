// tools/sources.mjs
//
// Doslovan tekst izvora i registar izvora u `claims.json` (skil `at-script`, korak 1).
//
//   node tools/sources.mjs fetch <url> --id S1 --kind tertiary [--title "…"] <folder>
//   node tools/sources.mjs add --file <txt|html|pdf> --id S2 --kind primary --title "…" [--url <url>] <folder>
//   node tools/sources.mjs mark --id S4 --status not_read --kind secondary --title "…" [--url <url>] <folder>
//   node tools/sources.mjs list <folder>
//
// Zašto postoji: WebFetch i `web-fetch` agent vraćaju **sažetak** stranice, ne tekst
// (emu-war/research.md: reference 23–30 „summarised by the fetch tool"). Citat proveren nad
// sažetkom nije proveren — factcheck.mjs (V2) zato poredi citat samo sa tekstom koji je ovaj alat
// sačuvao u `.cache/sources/Sn.txt`. `.cache/` je u `.gitignore`-u: tuđ tekst ne ulazi u git.
//
// Zamke okruženja (AGENTS §7): sacred-texts.com i slični vraćaju 403 Node fetch-u, a `curl` sa
// pregledačkim User-Agent-om prolazi — zato je curl rezerva, ne prvi izbor. PDF ide kroz pypdf
// (`python -m pip install pypdf`); `Read` nad PDF-om ovde ne radi jer nema pdftoppm.
//
// `full` upisuju samo `fetch` i `add`, tj. samo kad je tekst stvarno sačuvan. `mark` sme samo
// `summary` i `not_read`.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { SOURCE_CACHE_DIR, SOURCE_ID, SOURCE_KINDS, claimsErrors } from './contract.mjs';

// Opšti pregledački potpis, bez ikakvih podataka o korisniku. Sajtovi koji odbijaju skripte
// (403) obično gledaju samo da li potpis liči na pregledač.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const slash = (p) => p.split(path.sep).join('/');

// ---------------------------------------------------------------- HTML -> tekst

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—',
  hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»',
  sbquo: '‚', bdquo: '„', middot: '·', bull: '•', copy: '©', reg: '®', deg: '°', times: '×',
  eacute: 'é', egrave: 'è', ecirc: 'ê', aacute: 'á', agrave: 'à', acirc: 'â', iacute: 'í',
  oacute: 'ó', uacute: 'ú', ntilde: 'ñ', ccedil: 'ç', ouml: 'ö', uuml: 'ü', auml: 'ä',
  szlig: 'ß', aelig: 'æ', oslash: 'ø', aring: 'å', thinsp: ' ', ensp: ' ', emsp: ' ',
};

/** Jedan prolaz, da se `&amp;lt;` ne dekodira dvaput. Nepoznat entitet ostaje kakav jeste. */
export function decodeEntities(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/**
 * Tekst stranice: bez skripti, stilova i komentara; blokovi u svojim redovima; razmaci sažeti
 * po redu. Ništa se ne prepričava — cilj je da citat iz stranice stoji u fajlu reč po reč.
 */
// Unutrašnjost oznake poštuje navodnike atributa: Wikipedia nosi `>` u `data-mw='…<ref />…'`, pa bi
// `[^>]*` presekao oznaku na pola i ostavio JSON u tekstu (nađeno na Emu War, 2026-12-06).
const ATTRS = String.raw`(?:[^>"']|"[^"]*"|'[^']*')*`;
const BLOCK = new RegExp(String.raw`<\/?(?:p|div|li|ul|ol|h[1-6]|tr|table|blockquote|section|article|header|footer|nav|aside|dd|dt|dl|pre|figure|figcaption|main)\b${ATTRS}>`, 'gi');
const ANY_TAG = new RegExp(String.raw`<\/?[a-zA-Z!]${ATTRS}>`, 'g');

export function htmlToText(html) {
  let s = String(html)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|head)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(BLOCK, '\n')
    .replace(ANY_TAG, '');
  s = decodeEntities(s);
  return s.split('\n')
    .map((l) => l.replace(/[ \t   ]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim() + '\n';
}

export function htmlTitle(html) {
  const m = String(html).match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const t = m ? decodeEntities(m[1]).replace(/\s+/g, ' ').trim() : '';
  return t || null;
}

// ---------------------------------------------------------------- PDF

const PDF_PY = [
  'import sys',
  'from pypdf import PdfReader',
  "sys.stdout.reconfigure(encoding='utf-8')",
  'r = PdfReader(sys.argv[1])',
  "print('\\n\\n'.join((p.extract_text() or '') for p in r.pages))",
].join('\n');

/** PDF -> tekst kroz pypdf. Python se bira kroz `PYTHON` (npr. venv), inače `python`. */
export function pdfToText(buffer) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sources-pdf-')), 'in.pdf');
  fs.writeFileSync(file, buffer);
  try {
    const r = spawnSync(process.env.PYTHON || 'python', ['-c', PDF_PY, file],
      { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    if (r.error || r.status !== 0) {
      const why = r.error ? r.error.message : String(r.stderr).trim().split('\n').pop();
      throw new Error(`PDF nije pročitan (${why}) — python -m pip install pypdf, ili PYTHON=<venv python>`);
    }
    return r.stdout;
  } finally {
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------- preuzimanje

function decode(buffer, contentType) {
  const cs = (contentType || '').match(/charset=["']?([\w-]+)/i)?.[1];
  if (cs && !/^utf-?8$/i.test(cs)) {
    try {
      return new TextDecoder(cs).decode(buffer);
    } catch { /* nepoznat charset: utf-8 ispod */ }
  }
  return buffer.toString('utf8');
}

/**
 * Bajtovi -> tekst po vrsti sadržaja. PDF se prepoznaje i po potpisu `%PDF-`, jer serveri
 * često šalju `application/octet-stream`.
 * @returns {{text: string, kind: 'pdf'|'html'|'text', title: string|null}}
 */
export function toText({ buffer, contentType = '' }, { pdfImpl = pdfToText } = {}) {
  const ct = contentType.toLowerCase();
  if (ct.includes('pdf') || buffer.subarray(0, 5).toString('latin1') === '%PDF-') {
    return { text: pdfImpl(buffer), kind: 'pdf', title: null };
  }
  const s = decode(buffer, contentType);
  if (ct.includes('html') || /^\s*<(!doctype|html|head|body)/i.test(s)) {
    return { text: htmlToText(s), kind: 'html', title: htmlTitle(s) };
  }
  return { text: s, kind: 'text', title: null };
}

/** curl kao rezerva za 403: isti URL, pregledački potpis, prati preusmerenja. */
export function curlDownload(url) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sources-curl-'));
  const out = path.join(dir, 'body');
  try {
    const r = spawnSync('curl', ['-sSL', '--fail', '--max-time', '90', '-A', UA, '-o', out, '-w', '%{content_type}', url],
      { encoding: 'utf8' });
    if (r.error || r.status !== 0) throw new Error(r.error ? r.error.message : String(r.stderr).trim() || `curl exit ${r.status}`);
    return { buffer: fs.readFileSync(out), contentType: r.stdout.trim() };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Preuzimanje: Node fetch, pa curl kad fetch padne ili vrati ne-2xx.
 * @returns {Promise<{buffer: Buffer, contentType: string, method: 'fetch'|'curl'}>}
 */
export async function download(url, { fetchImpl = globalThis.fetch, curlImpl = curlDownload } = {}) {
  let why;
  try {
    const res = await fetchImpl(url, {
      headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml,application/pdf,text/plain;q=0.9,*/*;q=0.8' },
      redirect: 'follow',
    });
    if (res.ok) {
      return { buffer: Buffer.from(await res.arrayBuffer()), contentType: res.headers.get('content-type') ?? '', method: 'fetch' };
    }
    why = `HTTP ${res.status}`;
  } catch (err) {
    why = err.message;
  }
  try {
    return { ...curlImpl(url), method: 'curl' };
  } catch (err) {
    throw new Error(`${url}: fetch (${why}) i curl (${err.message}) nisu uspeli. Pokušaj mirror ili Gutenberg; ` +
      'ili Chrome get_page_text, sačuvaj tekst i `sources.mjs add --file`; inače izvor ide kao not_read (`sources.mjs mark`).');
  }
}

// ---------------------------------------------------------------- registar

export function loadClaims(dir) {
  const file = path.join(dir, 'claims.json');
  if (!fs.existsSync(file)) return { sources: [], claims: [], terms: {} };
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function saveClaims(dir, doc) {
  fs.writeFileSync(path.join(dir, 'claims.json'), JSON.stringify(doc, null, 2) + '\n', 'utf8');
}

/**
 * Upis ili zamena izvora po `id`-ju. Polja koja nisu zadata ostaju iz postojećeg upisa —
 * ponovni `fetch` ne briše `kind` ni ručno dat naslov. Stavke i `terms` se ne diraju.
 */
export function upsertSource(doc, entry) {
  const sources = Array.isArray(doc.sources) ? doc.sources : [];
  const i = sources.findIndex((s) => s.id === entry.id);
  const prev = i >= 0 ? sources[i] : null;
  const pick = (k, fallback = null) => (entry[k] !== undefined ? entry[k] : prev?.[k] ?? fallback);
  const next = {
    id: entry.id,
    title: pick('title'),
    url: pick('url'),
    kind: pick('kind'),
    status: entry.status,
    cache: entry.cache,
  };
  if (!SOURCE_KINDS.includes(next.kind)) {
    throw new Error(`${entry.id}: --kind je obavezan za nov izvor (${SOURCE_KINDS.join('|')}); dobijeno "${next.kind}"`);
  }
  if (!next.title) throw new Error(`${entry.id}: --title je obavezan (stranica nema <title>)`);
  const out = [...sources];
  if (i >= 0) out[i] = next;
  else out.push(next);
  return { ...doc, sources: out, claims: doc.claims ?? [], terms: doc.terms ?? {} };
}

/** Tekst u `.cache/sources/<id>.txt` sa zaglavljem porekla. Vraća putanju kako ide u JSON. */
export function writeCache(dir, id, text, { origin, date, method }) {
  const rel = `${SOURCE_CACHE_DIR}${id}.txt`;
  const file = path.join(dir, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `# SOURCE ${id} · ${origin} · ${date} · ${method}\n\n${text.trim()}\n`, 'utf8');
  return rel;
}

// ---------------------------------------------------------------- CLI

const USAGE = `node tools/sources.mjs <komanda> … <folder-epizode>

  fetch <url> --id S1 --kind <primary|secondary|tertiary> [--title "…"]
      preuzmi stranicu ili PDF, sačuvaj doslovan tekst u .cache/sources/S1.txt,
      upiši izvor u claims.json kao status full
  add --file <txt|html|pdf> --id S2 --kind … --title "…" [--url <url>]
      isto za tekst sačuvan drugim putem (Chrome get_page_text, ručni PDF)
  mark --id S4 --status <summary|not_read> --kind … --title "…" [--url <url>]
      izvor koji nije pročitan doslovno — bez teksta, bez full
  list
      registar izvora i da li tekst postoji`;

export function parseArgs(argv) {
  const [command, ...rest] = argv;
  if (!command || command === '-h' || command === '--help') return { help: true };
  if (!['fetch', 'add', 'mark', 'list'].includes(command)) throw new Error(`nepoznata komanda ${command}\n\n${USAGE}`);
  const out = { command, opts: {}, pos: [] };
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      if (!['id', 'kind', 'title', 'url', 'status', 'file'].includes(k)) throw new Error(`nepoznata opcija ${a}\n\n${USAGE}`);
      if (rest[i + 1] === undefined) throw new Error(`${a} traži vrednost`);
      out.opts[k] = rest[++i];
    } else {
      out.pos.push(a);
    }
  }
  const need = command === 'fetch' ? 2 : 1;
  if (out.pos.length !== need) {
    throw new Error(`${command}: ${need === 2 ? 'treba <url> i <folder>' : 'treba <folder>'}\n\n${USAGE}`);
  }
  out.dir = out.pos.at(-1);
  if (command === 'fetch') out.url = out.pos[0];
  if (command !== 'list' && !SOURCE_ID.test(out.opts.id ?? '')) throw new Error(`--id mora biti S<broj> (dobijeno "${out.opts.id}")`);
  return out;
}

export async function main(argv, deps = {}) {
  const log = deps.log ?? console.log;
  const now = deps.now ?? (() => new Date().toISOString().slice(0, 10)); // poreklo teksta, ne prikaz
  const args = parseArgs(argv);
  if (args.help) {
    log(USAGE);
    return 0;
  }
  const { dir, opts } = args;
  if (!fs.existsSync(dir)) throw new Error(`folder epizode ne postoji: ${dir}`);
  let doc = loadClaims(dir);

  if (args.command === 'list') {
    for (const s of doc.sources ?? []) {
      const missing = s.status === 'full' && !(s.cache && fs.existsSync(path.join(dir, s.cache)));
      log(`${s.id.padEnd(4)} ${s.status.padEnd(8)} ${String(s.kind).padEnd(9)} ${missing ? 'BEZ TEKSTA ' : ''}${s.title}`);
    }
    if (!(doc.sources ?? []).length) log('registar je prazan');
    return 0;
  }

  if (args.command === 'mark') {
    if (!['summary', 'not_read'].includes(opts.status)) {
      throw new Error('mark: --status je summary|not_read — full upisuju samo fetch i add, kad je tekst sačuvan');
    }
    doc = upsertSource(doc, { id: opts.id, title: opts.title, url: opts.url, kind: opts.kind, status: opts.status, cache: null });
    saveClaims(dir, doc);
    log(`${opts.id}: ${opts.status} -> ${slash(path.join(dir, 'claims.json'))}`);
    return report(doc, log);
  }

  let got;
  let origin;
  let method;
  if (args.command === 'fetch') {
    const raw = await download(args.url, deps);
    got = toText(raw, deps);
    origin = args.url;
    method = `${raw.method}/${got.kind}`;
  } else {
    if (!opts.file || !fs.existsSync(opts.file)) throw new Error(`add: --file ne postoji: ${opts.file}`);
    const ext = path.extname(opts.file).toLowerCase();
    const contentType = ext === '.pdf' ? 'application/pdf' : /^\.html?$/.test(ext) ? 'text/html' : 'text/plain';
    got = toText({ buffer: fs.readFileSync(opts.file), contentType }, deps);
    origin = opts.url ?? `file ${path.basename(opts.file)}`;
    method = `file/${got.kind}`;
  }

  // Kratak tekst je skoro uvek JS stranica ili blokada („enable JavaScript"). Upisuje se, jer
  // V2 svejedno neće naći citat u njemu, ali agent treba to da vidi odmah.
  const chars = got.text.replace(/\s/g, '').length;
  // Upis se proverava pre pisanja teksta, da nevažeći poziv (bez --kind) ne ostavi fajl bez
  // izvora u registru. Naslov stranice važi samo za nov izvor: ponovni fetch ne gazi ručno dat naslov.
  const exists = (doc.sources ?? []).some((s) => s.id === opts.id);
  doc = upsertSource(doc, {
    id: opts.id, title: opts.title ?? (exists ? undefined : got.title ?? undefined), url: args.url ?? opts.url,
    kind: opts.kind, status: 'full', cache: `${SOURCE_CACHE_DIR}${opts.id}.txt`,
  });
  const cache = writeCache(dir, opts.id, got.text, { origin, date: now(), method });
  saveClaims(dir, doc);
  log(`${opts.id}: full · ${chars} znakova · ${method} -> ${slash(path.join(dir, ...cache.split('/')))}`);
  if (chars < 500) log(`  PAŽNJA: samo ${chars} znakova — proveri fajl; stranica je možda JS ili blokada`);
  return report(doc, log);
}

/** Ugovor celog fajla posle upisa: alat ne obara, samo javlja (stavke piše agent). */
function report(doc, log) {
  const errs = claimsErrors(doc);
  if (errs.length) log(`  claims.json: ${errs.length} prekršaj(a) ugovora — prvi: ${errs[0]}`);
  return 0;
}

const invokedDirectly = process.argv[1]
  && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (invokedDirectly) {
  main(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(err.message);
      process.exit(1);
    });
}
