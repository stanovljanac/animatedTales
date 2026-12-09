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

import { BOT_DONE_CAP } from './contract.mjs';
import { CHANNEL } from './medium.mjs';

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
    inbox.push({
      comment_id: top.id,
      video_id: videoId,
      video_title: ctx.titles?.[videoId] ?? '',
      slug: ctx.videos[videoId] ?? null,
      text: s.textDisplay || s.textOriginal || '',
      published_at: s.publishedAt,
    });
  }
  return { inbox, counts };
}
