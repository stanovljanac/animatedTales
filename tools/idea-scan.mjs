// tools/idea-scan.mjs
//
// Dokaz za M7 (originalnost naspram zasićenja, docs/reference/scoring-rubric.md) iz YouTube pretrage.
//
//   node tools/idea-scan.mjs --query "emu war" [--query "great emu war" …] [--idea 41]
//
// Do 6. dec 2026 M7 je bio procena iz glave („jedan od poznatijih nordijskih mitova"). Alat ne daje
// ocenu: daje izmeren uzorak (top 25 po relevantnosti iz `search.list`), a M7 i dalje dodeljuje agent
// po sidrima rubrike. Uzorak nije cela niša i ispis to kaže u prvom redu.
//
// Zapis svake pretrage ide u analytics/idea-scan/<pečat>-<upit>.json i **komituje se**, kao snimci
// kanala: rezultat pretrage se menja iz dana u dan i kasnije se ne može ponovo dobiti. Pečat je po
// pokretanju (contract.mjs `fileStamp`), a alat odbija da prepiše postojeći fajl.
//
// Ključ i API: isti kao `yt-stats.mjs` (`loadKey`, `api`; ključ u zaglavlju, nikad u URL-u). Kvota:
// `search.list` 100 jedinica po upitu, `videos.list` i `channels.list` po 1 — od 10.000 dnevno.
// Sa `--idea N` ispis se završava jednim redom beleške za karticu ideje u docs/ideas.md (agent je
// lepi; alat ne piše u ideas.md). Beleška nema `#` na početku ni `episodes/<slug>` u backtickovima,
// jer bi to zbunilo parser ocena (`yt-stats.mjs` `parseIdeas`).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { STAMP_RE, fileStamp } from './contract.mjs';
import { KEY_HELP, ROOT, api, fmtInt, loadKey, looksLikeKey, parseDuration } from './yt-stats.mjs';

/** Parametri pretrage, isti za svaki upit (zapisuju se u svaki fajl). */
export const SEARCH_PARAMS = {
  part: 'snippet', type: 'video', order: 'relevance', relevanceLanguage: 'en', regionCode: 'US', maxResults: 25,
};

export const SAMPLE_LINE = 'uzorak: top 25 po relevantnosti, nije cela niša';

export const SCAN_DIR = 'analytics/idea-scan';
const DAY = 86_400_000;
const num = (s) => (s === undefined || s === null || s === '' ? null : Number(s));

/** Upit -> deo imena fajla: mala ASCII slova i cifre, crtica između. */
export function querySlug(q) {
  return String(q).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'upit';
}

/** Relativna putanja zapisa (sa `/`). */
export function scanFile(stamp, query) {
  if (!STAMP_RE.test(String(stamp))) throw new Error(`pečat "${stamp}" nije GGGG-MM-DDTHHMMSS`);
  return `${SCAN_DIR}/${stamp}-${querySlug(query)}.json`;
}

/** search.list -> videos.list -> channels.list. Vraća sirove stavke, redosled pretrage je redosled relevantnosti. */
export async function runSearch(query, key, { fetch: f = fetch } = {}) {
  const res = await api('search', { ...SEARCH_PARAMS, q: query }, key, { fetch: f });
  const search = (res.items ?? []).filter((it) => it.id?.videoId);
  const ids = search.map((it) => it.id.videoId);
  const videos = ids.length
    ? (await api('videos', { part: 'snippet,statistics,contentDetails', id: ids.join(','), maxResults: 50 }, key, { fetch: f })).items ?? []
    : [];
  const chIds = [...new Set(videos.map((v) => v.snippet?.channelId).filter(Boolean))];
  const channels = chIds.length
    ? (await api('channels', { part: 'snippet,statistics', id: chIds.join(','), maxResults: 50 }, key, { fetch: f })).items ?? []
    : [];
  return { search, videos, channels };
}

/** Zapis pretrage: tačan upit, svi parametri, videi po redu relevantnosti sa brojevima, kanali. */
export function buildRecord({ query, fetchedAt, idea = null, ideaTitle = null, search, videos, channels }) {
  const byId = new Map(videos.map((v) => [v.id, v]));
  return {
    fetched_at: fetchedAt,
    query,
    params: { ...SEARCH_PARAMS, q: query },
    idea,
    idea_title: ideaTitle,
    videos: search.map((it, i) => {
      const id = it.id.videoId;
      const v = byId.get(id);
      return {
        rank: i + 1,
        id,
        title: v?.snippet?.title ?? it.snippet?.title ?? '',
        channel_id: v?.snippet?.channelId ?? it.snippet?.channelId ?? null,
        channel_title: v?.snippet?.channelTitle ?? null,
        published_at: v?.snippet?.publishedAt ?? null,
        views: num(v?.statistics?.viewCount),
        likes: num(v?.statistics?.likeCount),
        comments: num(v?.statistics?.commentCount),
        duration_s: parseDuration(v?.contentDetails?.duration),
      };
    }),
    channels: Object.fromEntries(channels.map((c) => [c.id, {
      title: c.snippet?.title ?? '',
      subscribers: c.statistics?.hiddenSubscriberCount ? null : num(c.statistics?.subscriberCount),
    }])),
  };
}

export function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const STOP = new Set(['the', 'a', 'an', 'of', 'and', 'or', 'in', 'on', 'to', 'for', 'with', 'how', 'why', 'what', 'who',
  'is', 'was', 'from', 'by', 'at', 'his', 'her', 'their', 'its', 'this', 'that']);

/** Reči naslova za poređenje: mala slova, bez veznika, množina na -s svedena na jedninu. */
const words = (s) => new Set(String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .split(/[^\p{L}\p{N}]+/u).filter((w) => w && !STOP.has(w)).map((w) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w)));

/** Naslovi sa najviše zajedničkih reči sa upitom (i naslovom ideje); jednako → po relevantnosti. */
export function similarTitles(videos, reference, n = 5) {
  const ref = words(reference);
  return videos
    .map((v) => ({ rank: v.rank, title: v.title, score: [...words(v.title)].filter((w) => ref.has(w)).length }))
    .filter((v) => v.score > 0)
    .sort((a, b) => b.score - a.score || a.rank - b.rank)
    .slice(0, n);
}

/** Izvedene veličine uzorka. Bez ocene: M7 dodeljuje agent po sidrima. */
export function summarize(record) {
  const vids = record.videos;
  const top10 = vids.slice(0, 10);
  const now = Date.parse(record.fetched_at);
  const ages = top10.map((v) => Date.parse(v.published_at)).filter(Number.isFinite).map((p) => Math.round((now - p) / DAY));
  const chIds = [...new Set(vids.map((v) => v.channel_id).filter(Boolean))];
  const subs = chIds.map((id) => record.channels[id]?.subscribers ?? null);
  return {
    sample: vids.length,
    over100k: vids.filter((v) => (v.views ?? 0) > 100_000).length,
    medianTop10: median(top10.map((v) => v.views).filter((x) => x !== null)),
    newestTop10Days: ages.length ? Math.min(...ages) : null,
    bigChannels: {
      big: subs.filter((s) => s !== null && s > 1_000_000).length,
      known: subs.filter((s) => s !== null).length,
      hidden: subs.filter((s) => s === null).length,
    },
    similar: similarTitles(vids, `${record.query} ${record.idea_title ?? ''}`),
  };
}

/**
 * Tuđ tekst (naslovi i kanali iz pretrage) za ispis: bez kontrolnih znakova (ANSI, novi red), jedan red,
 * najviše `max` znakova. Ispis čita i agent, pa naslov ne sme da izgleda kao nov red ili naslov u
 * markdownu (7. dec 2026). U JSON zapisu tekst ostaje doslovan — JSON ga escape-uje.
 */
export const safeText = (s, max = 100) => {
  const t = String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/`/g, "'").replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

const short = (n) => (n === null || n === undefined ? '—'
  : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));

/** Ispis za terminal: prvi red je uvek rečenica o uzorku. */
export function formatSummary(record) {
  const s = record.summary ?? summarize(record);
  const byRank = new Map(record.videos.map((v) => [v.rank, v]));
  return [
    SAMPLE_LINE,
    `upit „${safeText(record.query)}" · ${record.fetched_at.slice(0, 10)} · ${s.sample} videa`,
    `  > 100k pregleda: ${s.over100k}/${s.sample}`,
    `  medijana top 10: ${short(s.medianTop10)} pregleda`,
    `  najnoviji u top 10: star ${s.newestTop10Days ?? '—'} d`,
    `  kanali > 1M pretplatnika: ${s.bigChannels.big}/${s.bigChannels.known}${s.bigChannels.hidden ? ` (${s.bigChannels.hidden} krije broj)` : ''}`,
    '  najsličniji naslovi:',
    ...(s.similar.length ? s.similar.map((x) => {
      const v = byRank.get(x.rank);
      return `    #${x.rank} ${safeText(x.title)} — ${safeText(v?.channel_title ?? '?', 40)}, ${short(v?.views)}`;
    }) : ['    (nijedan naslov ne deli reč sa upitom)']),
  ];
}

/** Jedan red za karticu ideje u docs/ideas.md: datum, putanja zapisa, brojevi. */
export function ideaNote(record, file) {
  const s = record.summary ?? summarize(record);
  return `Pretraga YouTube-a ${record.fetched_at.slice(0, 10)} („${safeText(record.query)}", top 25 po relevantnosti, \`${file}\`): `
    + `${s.over100k}/${s.sample} videa > 100k pregleda · medijana top 10 ${short(s.medianTop10)} · `
    + `najnoviji u top 10 star ${s.newestTop10Days ?? '—'} d · kanali > 1M ${s.bigChannels.big}/${s.bigChannels.known}.`;
}

/** Upis zapisa; postojeći fajl se nikad ne prepisuje. Vraća relativnu putanju. */
export function writeScan(root, record, stamp) {
  const rel = scanFile(stamp, record.query);
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    fs.writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`, { flag: 'wx' });
  } catch (e) {
    if (e.code === 'EEXIST') throw new Error(`${rel} već postoji — zapis pretrage se ne prepisuje`);
    throw e;
  }
  return rel;
}

/** Naslov ideje N iz tabele u docs/ideas.md (`| N | Naslov | …`). */
export function ideaTitle(text, n) {
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^\|\s*(\d+)\s*\|\s*([^|]+?)\s*\|/);
    if (m && Number(m[1]) === n) return m[2];
  }
  return null;
}

export const USAGE = `node tools/idea-scan.mjs --query "<upit>" [--query "<upit>" …] [--idea <broj ideje>]
  top 25 po relevantnosti (en, US) -> analytics/${SCAN_DIR.split('/')[1]}/<pečat>-<upit>.json (komituje se)
  --idea N   naslov ideje N iz docs/ideas.md ulazi u poređenje naslova; na kraju red beleške za karticu
Kvota: 102 jedinice po upitu (search.list 100). Ključ: isti kao yt-stats (docs/TECH.md §5.8).`;

export function parseArgs(argv) {
  const a = { queries: [], idea: null, help: false, error: null };
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i];
    if (x === '--query') {
      const q = argv[++i];
      if (!q || q.startsWith('--') || !q.trim()) { a.error = '--query traži tekst upita'; break; }
      a.queries.push(q.trim());
    } else if (x === '--idea') {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n < 1) { a.error = '--idea traži broj ideje iz docs/ideas.md'; break; }
      a.idea = n;
    } else if (x === '--help' || x === '-h') a.help = true;
    else { a.error = `nepoznat argument: ${x}`; break; }
  }
  if (!a.error && !a.help && !a.queries.length) a.error = 'bar jedan --query "<upit>"';
  return a;
}

async function main(argv) {
  const args = parseArgs(argv);
  if (args.help) { console.log(USAGE); return 0; }
  if (args.error) { console.error(`${args.error}\n\n${USAGE}`); return 2; }
  const key = loadKey();
  if (!key) { console.error(KEY_HELP); return 1; }
  if (!looksLikeKey(key)) console.error('upozorenje: ključ ne liči na Google API ključ (39 znakova, počinje sa AIza)');

  let title = null;
  if (args.idea) {
    title = ideaTitle(fs.readFileSync(path.join(ROOT, 'docs', 'ideas.md'), 'utf8'), args.idea);
    if (!title) { console.error(`ideja #${args.idea} nije u tabeli docs/ideas.md`); return 1; }
  }
  let calls = 0;
  const counted = (...x) => { calls++; return fetch(...x); };
  for (const query of args.queries) {
    const raw = await runSearch(query, key, { fetch: counted });
    const now = new Date();
    const record = buildRecord({ query, fetchedAt: now.toISOString(), idea: args.idea, ideaTitle: title, ...raw });
    record.summary = summarize(record);
    const file = writeScan(ROOT, record, fileStamp(now));
    console.log(`\n${formatSummary(record).join('\n')}\n  zapis: ${file}`);
    if (args.idea) console.log(`  beleška za karticu #${args.idea}:\n    ${ideaNote(record, file)}`);
  }
  const units = calls + args.queries.length * 99;
  console.log(`\nData API: ${calls} poziva ≈ ${fmtInt(units)} jedinica kvote (search.list 100 po upitu) od 10.000 dnevno`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (err) => {
    console.error(err.message ?? String(err));
    process.exitCode = 1;
  });
}
