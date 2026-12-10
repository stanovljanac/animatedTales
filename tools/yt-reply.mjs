// tools/yt-reply.mjs
//
// Bot za komentare (9. dec 2026): jednom noću GitHub Actions pročita nove komentare na kanalu, Claude
// (Claude Code CLI, `bot/rules.md`) napiše utemeljene odgovore, a ovaj alat ih proveri i objavi sa naloga
// „Animated Tales Bot". Ono što bot ne zna, preskače. Dizajn: docs/superpowers/specs/2026-12-09-yt-comment-bot.md.
//
//   node tools/yt-reply.mjs --fetch [--window-hours N]   YouTube → filteri → bot/run/inbox.json + bot/run/kb/
//   node tools/yt-reply.mjs --post [--dry-run]           bot/run/outbox.json → provera → objava → stanje
//
// Granica poverenja: `--fetch` i `--post` imaju YouTube tajne, a Claude između njih nema mrežu ni tajne.
// Claude-ov outbox je samo predlog: kod proverava citat, dužinu, link i `@`, i sam dodaje potpis.
// Javni log i grana stanja nose samo zbirne brojeve i ID-jeve komentara, nikad autora ni razlog.

import fs from 'node:fs';
import path from 'node:path';

import { stripAudioTags } from './audio-tags.mjs';
import { BOT_DONE_CAP } from './contract.mjs';
import { CHANNEL, descriptionOf } from './medium.mjs';
import { API, ROOT, apiErrorMessage, errorReason } from './yt-stats.mjs';

// ------------------------------------------------------------------ konstante prolaza

/** Prozor bez stanja: „samo ono od pre 24h" (vlasnik, 9. dec). */
export const WINDOW_HOURS = 24;
/** Gornja granica prozora: bot koji danima nije radio ne odgovara na stare komentare (spec 5.1). */
export const WINDOW_CAP_HOURS = 72;
/** API nema filter po datumu; 5 stranica po 100 niti je daleko iznad dnevnih komentara kanala (5 jedinica). */
export const MAX_PAGES = 5;
/** Zaštita od petlje: više od 20 odgovora u jednoj noći znači da nešto nije u redu (spec 5.5). */
export const MAX_REPLIES = 20;
export const DONE_CAP = BOT_DONE_CAP;
/**
 * Najviše znakova komentara koje Claude vidi (YouTube dozvoljava 10.000). Pitanje gledaoca stane u
 * nekoliko rečenica; duži tekst samo troši Pro limit i daje više mesta za ubačena uputstva (9. dec).
 */
export const TEXT_MAX = 1500;
export const MAIN_CHANNEL = CHANNEL.id;

const HOUR = 3600_000;

// ------------------------------------------------------------------ prozor i filteri (spec 5.1, 5.3)

/**
 * Početak prozora. Od početka poslednjeg uspešnog prolaza, a ne strogo `sada − 24h`: GitHub cron kasni
 * od nekoliko minuta do sat vremena, pa bi fiksnih 24h gubilo komentare između dva prolaza. Ovako se
 * prozori dodiruju bez rupe i bez preklapanja. `windowHours` (ručno, za testove) zamenjuje oba pravila.
 * @param {{lastOk: string|null, now: Date, windowHours?: number|null}} a
 */
export function windowStart({ lastOk, now, windowHours = null }) {
  const t = now.getTime();
  if (windowHours !== null && windowHours !== undefined) return new Date(t - windowHours * HOUR);
  if (!lastOk) return new Date(t - WINDOW_HOURS * HOUR);
  return new Date(Math.max(Date.parse(lastOk), t - WINDOW_CAP_HOURS * HOUR));
}

/** commentThreads.list vraća najviše 5 odgovora po niti; ako ih ima više, odgovor kanala može biti među ostalima. */
export const needsAllReplies = (thread) =>
  (thread.snippet?.totalReplyCount ?? 0) > (thread.replies?.comments?.length ?? 0);

const authorOf = (c) => c?.snippet?.authorChannelId?.value ?? null;

/** Tekst komentara za Claude-a: bez kontrolnih znakova (osim novog reda i taba), najviše TEXT_MAX znakova. */
const cleanText = (s) => Array.from(String(s).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, ''))
  .slice(0, TEXT_MAX).join('');

/**
 * Niti → inbox (spec 5.3). Redosled provera je i redosled brojanja: obrađen ID se broji kao `obrađen`
 * i kad je bot u niti već odgovorio, pa ponovljen prolaz nad istim prozorom kaže „obrađen: N" (plan,
 * Task 11 Step 5). Inbox stavka nema autora: manje prostora za ubacivanje uputstava i ništa lično ne
 * ide Claude-u. Vlasnikovi test nalozi su obični gledaoci (vlasnik, 9. dec), pa liste preskakanja nema.
 * @param {object[]} threads stavke commentThreads.list (part=snippet,replies)
 * @param {{since: Date, now: Date, botId: string, done: Set<string>, videos: Record<string, string|null>,
 *   titles?: Record<string, string>}} ctx
 * @param {Map<string, object[]>} repliesById pun spisak odgovora niti iz comments.list (dopuna)
 */
export function selectInbox(threads, ctx, repliesById = new Map()) {
  const counts = { vreme: 0, autor: 0, odgovoreno: 0, 'obrađen': 0, zatvoreno: 0 };
  const inbox = [];
  const needReplies = [];
  const since = ctx.since.getTime();
  const now = ctx.now.getTime();
  const ours = new Set([MAIN_CHANNEL, ctx.botId]);
  for (const t of threads) {
    const top = t.snippet?.topLevelComment;
    const s = top?.snippet ?? {};
    const at = Date.parse(s.publishedAt);
    const videoId = s.videoId ?? t.snippet?.videoId ?? null;
    if (!(at >= since && at <= now)) { counts.vreme++; continue; }
    if (ours.has(authorOf(top))) { counts.autor++; continue; }
    if (ctx.done.has(top.id)) { counts['obrađen']++; continue; }
    const replies = repliesById.get(t.id) ?? t.replies?.comments ?? [];
    if (replies.some((r) => ours.has(authorOf(r)))) { counts.odgovoreno++; continue; }
    // Komentar bez videa (stara diskusija kanala) nema gde da dobije odgovor u okviru bota.
    if (t.snippet?.canReply !== true || !videoId) { counts.zatvoreno++; continue; }
    // Fail-closed: nit sa više odgovora nego što je API vratio ne ulazi u inbox dok pozivalac ne donese
    // pun spisak (comments.list); odgovor kanala može biti baš među nevraćenima (bezbednosna provera, 9. dec).
    if (needsAllReplies(t) && !repliesById.has(t.id)) { needReplies.push(t.id); continue; }
    inbox.push({
      comment_id: top.id,
      video_id: videoId,
      video_title: ctx.titles?.[videoId] ?? '',
      slug: ctx.videos[videoId] ?? null,
      text: cleanText(s.textDisplay || s.textOriginal || ''),
      published_at: s.publishedAt,
    });
  }
  return { inbox, counts, needReplies };
}

// ------------------------------------------------------------------ YouTube Data API (spec 5.2)

/** Jedini endpointi koje bot zove: čitanje niti, odgovora, svog kanala i naslova; upis odgovora. */
export const YT_ENDPOINTS = ['commentThreads', 'comments', 'channels', 'videos'];

/**
 * Jedan poziv Data API-ja sa OAuth tokenom bot naloga (zaglavlje `Authorization`, nikad ključ u URL-u,
 * jer je log Actions-a javan). Greška nosi `status` i `reason` kao `api()` u yt-stats.mjs.
 * @param {'GET'|'POST'} method
 */
export async function ytRequest(method, endpoint, params, token, { fetch: f = fetch, body } = {}) {
  // Token bot naloga sme da ode samo na endpointe koje bot koristi (bezbednosna provera, 10. dec): putanja
  // ili pun URL bi preko `new URL(endpoint, API)` poslao zaglavlje Authorization na drugi host.
  if (!YT_ENDPOINTS.includes(endpoint)) throw new Error(`nedozvoljen endpoint "${endpoint}" (dozvoljeno: ${YT_ENDPOINTS.join(', ')})`);
  const url = new URL(endpoint, API);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
  const init = { method, headers, signal: AbortSignal.timeout(20_000) };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const res = await f(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(apiErrorMessage(res.status, data, endpoint));
    err.status = res.status;
    err.reason = errorReason(data);
    throw err;
  }
  return data;
}

/**
 * Niti sa svih videa kanala, najnovije prve. API nema filter po datumu, pa se čita stranica po
 * stranica i staje se posle prve stranice na kojoj nijedan top-level komentar nije u prozoru; posle
 * toga su sve starije (`order=time`). Jedna jedinica po stranici.
 */
export async function fetchThreads({ channelId, since, token, fetch: f = fetch, maxPages = MAX_PAGES }) {
  const threads = [];
  let pageToken;
  for (let p = 0; p < maxPages; p++) {
    const res = await ytRequest('GET', 'commentThreads', {
      part: 'snippet,replies', allThreadsRelatedToChannelId: channelId, order: 'time', maxResults: 100,
      textFormat: 'plainText', pageToken,
    }, token, { fetch: f });
    const items = res.items ?? [];
    threads.push(...items);
    pageToken = res.nextPageToken;
    const anyNew = items.some((t) => Date.parse(t.snippet?.topLevelComment?.snippet?.publishedAt) >= since.getTime());
    if (!pageToken || !anyNew) break;
  }
  return threads;
}

/** Svi odgovori jedne niti (comments.list), kad ih nit ima više nego što commentThreads vraća. */
export async function fetchReplies(parentId, token, { fetch: f = fetch } = {}) {
  const all = [];
  let pageToken;
  for (let p = 0; p < 100; p++) {
    const res = await ytRequest('GET', 'comments', {
      part: 'snippet', parentId, maxResults: 100, textFormat: 'plainText', pageToken,
    }, token, { fetch: f });
    all.push(...(res.items ?? []));
    pageToken = res.nextPageToken;
    if (!pageToken) break;
  }
  return all;
}

/** ID kanala naloga čiji je token: bot ne odgovara sam sebi, a ID se ne čuva u repou. */
export async function botChannelId(token, { fetch: f = fetch } = {}) {
  const res = await ytRequest('GET', 'channels', { part: 'id', mine: true }, token, { fetch: f });
  const id = res.items?.[0]?.id;
  if (!id) throw new Error('nalog tokena nema YouTube kanal — prijavi se bot nalogom (node tools/yt-reply.mjs --login)');
  return id;
}

/**
 * Naslovi videa (videos.list, 50 ID-jeva po pozivu, 1 jedinica). commentThreads ne nosi naslov, a
 * Claude-u naslov govori o čemu je video kad video nije u `bot/videos.json`.
 * @returns {Promise<Record<string, string>>}
 */
export async function fetchTitles(ids, token, { fetch: f = fetch } = {}) {
  const titles = {};
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += 50) {
    const res = await ytRequest('GET', 'videos', { part: 'snippet', id: unique.slice(i, i + 50).join(','), maxResults: 50 },
      token, { fetch: f });
    for (const v of res.items ?? []) titles[v.id] = v.snippet?.title ?? '';
  }
  return titles;
}

// ------------------------------------------------------------------ baza znanja po epizodi (spec 5.4)

export const KB_HEADER = '<!-- generisano: yt-reply --fetch; ne menjati -->';

/**
 * Narracija iz `script.md` kako je izgovorena: bez HTML komentara (glas, ALT outro, beleške), audio tagova
 * (isti `stripAudioTags` kao `align.mjs`) i markdown naslova (`## OUTRO` nije izgovoren, tekst ispod jeste).
 */
export function scriptToNarration(md) {
  const noComments = String(md).replace(/<!--[\s\S]*?-->/g, ' ');
  return stripAudioTags(noComments).replace(/^#{1,6}\s.*$/gm, ' ').replace(/\s+/g, ' ').trim();
}

/** Narracija starih epizoda bez skripte: rečenice iz `timing.json` (ASR prepis, `align.mjs --asr-script`). */
export const timingToNarration = (timing) => (timing?.sentences ?? []).map((s) => s.text).join(' ');

const readIf = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/^﻿/, '') : null);

/**
 * Baza znanja jedne epizode, iz komitovanih fajlova, pri svakom prolazu (nikad ručno). Citat odgovora tipa a
 * mora doslovno da stoji ovde, pa baza nosi samo ono što epizoda zaista kaže: naslov, opis videa, narraciju,
 * ceo research i tvrdnje iz `claims.json`. Šta fali piše se u zaglavlje, da se vidi koja epizoda je slaba.
 * @param {string} slug
 * @param {{root?: string, dir?: string}} [o] `dir` zamenjuje `root/episodes/<slug>` (fixture-i)
 * @returns {{text: string, missing: string[]}}
 */
export function buildKb(slug, { root = ROOT, dir = path.join(root, 'episodes', slug) } = {}) {
  const missing = [];
  const sections = [];
  const episode = JSON.parse(readIf(path.join(dir, 'episode.json')) ?? '{}');

  const desc = descriptionOf(readIf(path.join(dir, 'publish.md')) ?? '');
  if (desc) sections.push(['Description', desc]);
  else missing.push('publish.md');

  const script = readIf(path.join(dir, 'script.md'));
  const timing = readIf(path.join(dir, 'timing.json'));
  if (script === null) missing.push('script.md');
  if (script !== null) sections.push(['Narration', scriptToNarration(script)]);
  else if (timing !== null) sections.push(['Narration', timingToNarration(JSON.parse(timing))]);
  else missing.push('timing.json');

  const research = readIf(path.join(dir, 'research.md'));
  if (research !== null) sections.push(['Research', research.trim()]);
  else missing.push('research.md');

  const claimsText = readIf(path.join(dir, 'claims.json'));
  let claims = null;
  try { claims = claimsText === null ? null : JSON.parse(claimsText); } catch { claims = null; }
  if (claims?.claims?.length) sections.push(['Claims', claims.claims.map((c) => `- (${c.category}) ${c.text}`).join('\n')]);
  else missing.push('claims.json');

  const head = [KB_HEADER];
  if (missing.length) head.push(`<!-- nedostaje: ${missing.join(', ')} -->`);
  const body = sections.map(([h, t]) => `## ${h}\n\n${t}\n`).join('\n');
  return { text: `${head.join('\n')}\n# ${episode.title ?? slug}\n\n${body}`, missing };
}

// ------------------------------------------------------------------ provera odgovora (spec 5.5)

/** Potpis svakog odgovora; dodaje ga kod, pa ga Claude ne može izostaviti (tekst vlasnika, 9. dec). */
export const SIGNATURE = '\n\n🤖 This is an automatically generated answer based on Animated Tales FAQ rules.';
/** Najviše znakova odgovora bez potpisa: činjenica traži dve-tri rečenice, zahvalnica jednu. */
export const REPLY_MAX = { a: 400, b: 400, c: 200, d: 200 };
/** Najkraći citat koji dokazuje odgovor: kraći se slučajno nađe bilo gde u bazi. */
export const EVIDENCE_MIN = 20;

/** Oblik teksta za poređenje citata: NFKC, tipografski navodnici i crte u ASCII, sažeti razmaci, mala slova. */
export const normalizeForMatch = (s) => String(s).normalize('NFKC')
  .replace(/[‘’‛ʼ]/g, "'").replace(/[“”„]/g, '"').replace(/[‒–—―−]/g, '-')
  .replace(/\s+/g, ' ').trim().toLowerCase();

/** Domeni koji se pišu rečju („example dot xyz"); spisak samo za taj oblik, jer je „dot" i obična reč. */
const SPELLED_TLDS = 'com|net|org|io|be|co|tv|me|info|xyz|ru|de|uk|us|ly|gg|ai|app|dev|site|online|shop|link';
/**
 * Fail-closed (bezbednosna provera, 10. dec): svaka reč, tačka i bar dva slova je domen, a ne samo spisak
 * poznatih završetaka, jer domena ima na hiljade. Lažni pogodak („EE.UU.", „Node.js") samo utiša odgovor;
 * propušten link bi bio javan. Skraćenice sa jednim slovom posle tačke (e.g., a.m., U.S., Ph.D.) prolaze.
 */
const LINK_RES = [
  /https?:\/\//i,
  /\bwww\s*\./i,
  /youtu\.?be/i,
  /[\p{L}\p{N}_-]\.\p{L}{2,}/u,
  /[\p{L}\p{N}]\s*[[(]\s*(?:\.|dot)\s*[\])]\s*\p{L}{2,}/iu,
  /[\p{L}\p{N}]\s+\.\s+\p{L}{2,}/u,
  new RegExp(String.raw`\bdot\s+(?:${SPELLED_TLDS})\b`, 'i'),
];

/**
 * Da li tekst nosi link, i prerušen (`WWW.Example.com`, `example [.] com`, `example dot com`, puna širina
 * slova, ideografska tačka). Bot nikad ne šalje link: link u odgovoru je najčešći oblik spama i jedini način da
 * ubačeno uputstvo nekog nekud odvede.
 */
export const hasLink = (s) => {
  const t = String(s).normalize('NFKC').replace(/[。｡]/g, '.');
  return LINK_RES.some((re) => re.test(t));
};

const no = (why) => ({ ok: false, why });

/**
 * Sme li odgovor iz outbox-a na YouTube. Claude-ov outbox je predlog, a ovo je granica: komentar iz inbox-a,
 * kategorija a–d, dužina, bez linka i `@`, a za a i b svaki citat doslovno u bazi tog videa (a) ili u FAQ-u
 * (b), i bar jedan od EVIDENCE_MIN znakova. Jedan izmišljen citat obara ceo odgovor: znak je da odgovor nije
 * iz baze (ono što bot ne zna, preskače). `why` je kratka šifra za zbirni log.
 * @returns {{ok: true, text: string} | {ok: false, why: string}}
 */
export function checkReply(entry, { inboxById, kbBySlug, faq }) {
  const item = inboxById.get(entry?.comment_id);
  if (!item) return no('nepoznat-id');
  if (entry.decision !== 'reply') return no('odluka');
  if (!Object.hasOwn(REPLY_MAX, entry.category)) return no('kategorija');
  const kb = item.slug ? kbBySlug.get(item.slug) : undefined;
  if (entry.category === 'a' && !kb) return no('bez-sluga');
  const reply = String(entry.reply ?? '').trim();
  const len = [...reply].length;
  if (len < 1 || len > REPLY_MAX[entry.category]) return no('duzina');
  if (hasLink(reply)) return no('link');
  if (reply.normalize('NFKC').includes('@')) return no('pominjanje');
  if (entry.category === 'a' || entry.category === 'b') {
    const source = normalizeForMatch(entry.category === 'a' ? kb : faq);
    const quotes = (Array.isArray(entry.evidence) ? entry.evidence : []).map((e) => normalizeForMatch(e?.quote ?? ''));
    if (!quotes.some((q) => [...q].length >= EVIDENCE_MIN)) return no('bez-citata');
    if (!quotes.every((q) => q && source.includes(q))) return no('citat-nije-u-bazi');
  }
  return { ok: true, text: `${reply}${SIGNATURE}` };
}

// ------------------------------------------------------------------ objava i stanje (spec 5.5, 5.6)

/** Odgovor u niti (comments.insert, 50 jedinica). Vraća ID novog komentara. */
export async function postReply({ parentId, text, token, fetch: f = fetch }) {
  const res = await ytRequest('POST', 'comments', { part: 'snippet' }, token,
    { fetch: f, body: { snippet: { parentId, textOriginal: text } } });
  return res.id;
}

/**
 * Novo stanje: `done` dopunjen i skraćen na DONE_CAP najnovijih; prozor (`last_ok_started_at`) se pomera
 * samo posle potpuno uspešnog prolaza, inače sledeći prolaz ponovo čita isti prozor, a `done` ga čuva od
 * duplih odgovora.
 */
export function nextState(state, { startedAt, ok, done }) {
  return {
    version: 1,
    last_ok_started_at: ok ? startedAt : (state.last_ok_started_at ?? null),
    done: [...(state.done ?? []), ...done].slice(-DONE_CAP),
  };
}

/**
 * Objava po outbox-u, redom. Komentar čiji je ID već u stanju se preskače bez poziva (ponovljen `--post`,
 * ručni prolaz posle crona). Svaki obrađen komentar iz inbox-a ide u `done`: objavljen sa `posted: true`,
 * preskočen, odbijen i neuspeo sa `false`, pa se isti komentar ne procenjuje ponovo; neuspela objava se ne
 * ponavlja, jer je odgovor možda ipak stigao (timeout) i ponovljen bi bio dupli. Posle MAX_REPLIES objava
 * ostatak ostaje neobrađen, a prozor se ne pomera. Log dobija samo zbirne brojeve; u `--dry-run` i
 * predložene odgovore (tekst bota, bez autora i ID-ja), a stanje se ne menja.
 * @returns {Promise<{state: object, posted: number, rejected: number, skipped: number, failed: number,
 *   reasons: Record<string, number>}>}
 */
export async function runPost({ inbox, outbox, kbBySlug, faq, state, token, fetch: f = fetch, dryRun = false,
  startedAt, log = console.log, now = () => new Date() }) {
  const inboxById = new Map(inbox.map((i) => [i.comment_id, i]));
  const seen = new Set((state.done ?? []).map((d) => d.id));
  const done = [];
  const reasons = {};
  let posted = 0; let rejected = 0; let skipped = 0; let failed = 0; let capped = false;
  const mark = (id, ok) => {
    if (!inboxById.has(id) || seen.has(id)) return;
    seen.add(id);
    done.push({ id, at: now().toISOString(), posted: ok });
  };
  for (const e of outbox) {
    if (seen.has(e?.comment_id)) { skipped++; continue; }
    if (e?.decision !== 'reply') { skipped++; mark(e?.comment_id, false); continue; }
    const r = checkReply(e, { inboxById, kbBySlug, faq });
    if (!r.ok) {
      rejected++;
      reasons[r.why] = (reasons[r.why] ?? 0) + 1;
      mark(e.comment_id, false);
      continue;
    }
    if (posted >= MAX_REPLIES) { capped = true; skipped++; continue; }
    if (dryRun) {
      posted++;
      log(`--- predlog ${posted} (${e.category}) ---\n${r.text}`);
      continue;
    }
    try {
      await postReply({ parentId: e.comment_id, text: r.text, token, fetch: f });
      posted++;
      mark(e.comment_id, true);
    } catch {
      // Ni razlog ni ID ne idu u javni log; zbirni broj `failed` kaže da treba pogledati ručno.
      failed++;
      mark(e.comment_id, false);
    }
  }
  if (dryRun) return { state, posted, rejected, skipped, failed, reasons };
  const ok = failed === 0 && !capped;
  return { state: nextState(state, { startedAt, ok, done }), posted, rejected, skipped, failed, reasons };
}
