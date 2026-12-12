// tests/yt-bot-workflow.test.mjs
//
//   node --test tests/yt-bot-workflow.test.mjs
//
// Noćni posao .github/workflows/yt-bot.yml čita se kao tekst (repo nema YAML parser i nema zavisnosti). Testovi
// čuvaju granice tajni iz plana (Task 9): --fetch i --post vide samo YT_BOT_*, Claude samo svoj token i samo
// folder sa bot/ fajlovima, push stanja jedini dobija GITHUB_TOKEN, a ulazi ručnog pokretanja ulaze samo kroz env.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const YML = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'yt-bot.yml'), 'utf8').replace(/\r\n/g, '\n');
const LINES = YML.split('\n');

/** Koraci: od reda „- name:" do sledećeg na istom uvlačenju. Pre prvog koraka je zaglavlje (okidači, posao). */
function steps() {
  const starts = LINES.map((l, i) => (/^\s+- name:/.test(l) ? i : -1)).filter((i) => i >= 0);
  return starts.map((s, k) => ({ name: LINES[s].replace(/^\s+- name:\s*/, ''), text: LINES.slice(s, starts[k + 1] ?? LINES.length).join('\n') }));
}
const STEPS = steps();
const HEAD = LINES.slice(0, LINES.findIndex((l) => /^\s+- name:/.test(l))).join('\n');
const step = (needle) => {
  const found = STEPS.filter((s) => s.text.includes(needle));
  assert.equal(found.length, 1, `tačno jedan korak sadrži ${needle}`);
  return found[0];
};
const FETCH = step('--fetch');
const CLAUDE = step('claude -p');
const POST = step('--post');
const PUSH = step('HEAD:bot-state');

test('okidači: dva termina dnevno, ručno pokretanje sa dry_run i window_hours, nikad iz pull requesta', () => {
  // Dva termina na 12 sati (vlasnik, 12. dec 2026): zakazani prolaz ume da zakasni satima ili da ga GitHub ispusti.
  assert.deepEqual([...HEAD.matchAll(/^\s+- cron: "([^"]+)"/gm)].map((m) => m[1]), ['17 2 * * *', '17 14 * * *']);
  assert.match(HEAD, /workflow_dispatch:/);
  assert.match(HEAD, /\n\s+dry_run:\n/);
  assert.match(HEAD, /\n\s+window_hours:\n/);
  assert.doesNotMatch(YML, /pull_request|issue_comment|push:/, 'tuđ kod ne sme da dobije tajne');
});

test('posao: jedan u isto vreme, 20 minuta, ubuntu, pravo pisanja samo za stanje, checkout bez kredencijala', () => {
  assert.match(HEAD, /^concurrency: yt-bot$/m);
  assert.match(HEAD, /timeout-minutes: 20/);
  assert.match(HEAD, /runs-on: ubuntu-latest/);
  assert.match(HEAD, /permissions:\n\s+contents: write\n/);
  assert.match(YML, /actions\/checkout@v7/);
  assert.match(YML, /persist-credentials: false/);
  assert.match(YML, /node-version: 22/);
});

test('tajne žive samo u env-u svog koraka', () => {
  assert.doesNotMatch(HEAD, /secrets\.|github\.token/, 'nema tajni na nivou posla ili toka');
  for (const s of [FETCH, POST]) {
    for (const name of ['YT_BOT_CLIENT_ID', 'YT_BOT_CLIENT_SECRET', 'YT_BOT_REFRESH_TOKEN']) assert.match(s.text, new RegExp(`secrets\\.${name}\\b`), `${s.name}: ${name}`);
    assert.doesNotMatch(s.text, /CLAUDE_CODE_OAUTH_TOKEN|github\.token|GH_TOKEN/, s.name);
  }
  assert.match(CLAUDE.text, /secrets\.CLAUDE_CODE_OAUTH_TOKEN/);
  assert.doesNotMatch(CLAUDE.text, /YT_BOT_|github\.token|GH_TOKEN/);
  assert.match(PUSH.text, /github\.token/);
  assert.doesNotMatch(PUSH.text, /secrets\./);
  const withSecrets = STEPS.filter((s) => /secrets\./.test(s.text)).map((s) => s.name);
  assert.deepEqual(withSecrets, [FETCH.name, CLAUDE.name, POST.name]);
});

test('ulazi i izrazi ulaze u skriptu samo kroz env (bez ubacivanja u run:)', () => {
  for (const l of LINES.filter((x) => x.includes('${{'))) assert.match(l, /^\s+[A-Z][A-Z0-9_]*: \$\{\{ [^}]+ \}\}$/, l);
});

test('redosled: stanje → --fetch → Claude → --post → push stanja', () => {
  const at = (s) => STEPS.indexOf(s);
  const state = step('git show');
  assert.ok(at(state) < at(FETCH) && at(FETCH) < at(CLAUDE) && at(CLAUDE) < at(POST) && at(POST) < at(PUSH));
  assert.match(FETCH.text, /id: fetch/);
  assert.match(CLAUDE.text, /id: claude/);
});

test('Claude radi u zasebnom folderu sa samo bot/ fajlovima, bez mreže, shell-a i drugih fajlova za pisanje', () => {
  const t = CLAUDE.text;
  assert.match(t, /if: steps\.fetch\.outputs\.inbox != '0'/);
  assert.match(t, /\$RUNNER_TEMP\/bot-claude/);
  assert.match(t, /cp bot\/rules\.md bot\/faq\.md "\$work\/bot\/"/);
  assert.match(t, /cp bot\/run\/inbox\.json "\$work\/bot\/run\/"/);
  assert.match(t, /cp bot\/run\/episodes\.md "\$work\/bot\/run\/"/);
  assert.match(t, /cp -r bot\/run\/kb "\$work\/bot\/run\/kb"/);
  assert.match(t, /cd "\$work"/);
  assert.match(t, /--tools "Read,Write"/);
  assert.match(t, /--allowedTools "Edit\(bot\/run\/outbox\.json\)"/);
  assert.match(t, /--disallowedTools "Bash" "WebFetch" "WebSearch" "Agent"/);
  assert.match(t, /--permission-mode dontAsk/);
  assert.match(t, /--max-turns 40/);
  assert.match(t, /--no-session-persistence/);
  assert.match(t, /--no-session-persistence \\\n\s+--output-format json > "\$RUNNER_TEMP\/claude-out\.json"/, 'Claude-ov tekst ide u fajl, ne u javni log');
  assert.match(t, /cp "\$work\/bot\/run\/outbox\.json" bot\/run\/outbox\.json/);
  assert.doesNotMatch(t, /--add-dir|bypassPermissions|dangerously/);
  assert.match(t, /CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1"/);
});

// Bez --model posao bira podrazumevani model naloga. Na istom komentaru Sonnet ćuti, a Opus odgovara (proba 12. dec
// 2026), pa je model zadat punim imenom, a log ispisuje samo imena modela, nikad tekst.
test('Claude korak: model je zadat punim imenom i ispisan u logu, bez teksta', () => {
  assert.match(CLAUDE.text, /--model claude-opus-\d+-\d+ \\/);
  assert.match(CLAUDE.text, /--output-format json > "\$RUNNER_TEMP\/claude-out\.json"/);
  assert.match(CLAUDE.text, /modelUsage/);
  assert.doesNotMatch(CLAUDE.text, /cat "?\$RUNNER_TEMP\/claude-out/);
});

// Zakucana verzija (10. dec 2026, posle prvog zelenog prolaza u Actions sa 2.1.341): noćni posao sa tuđim
// tekstom i tokenom ne povlači sam novo izdanje paketa; nova verzija ide ručno, kroz suvi prolaz.
test('Claude CLI se instalira u zakucanoj verziji', () => {
  const t = step('npm install -g @anthropic-ai/claude-code').text;
  assert.match(t, /npm install -g @anthropic-ai\/claude-code@\d+\.\d+\.\d+\s*$/m);
});

test('--fetch dobija --window-hours samo kad je ulaz zadat', () => {
  assert.match(FETCH.text, /WINDOW_HOURS: \$\{\{ inputs\.window_hours \}\}/);
  assert.match(FETCH.text, /if \[ -n "\$WINDOW_HOURS" \]/);
});

test('--post radi i kad je inbox prazan (pomera prozor), a ne posle pada Claude-a; dry_run → --dry-run', () => {
  assert.match(POST.text, /if: steps\.fetch\.outputs\.inbox == '0' \|\| steps\.claude\.outcome == 'success'/);
  assert.match(POST.text, /DRY_RUN: \$\{\{ inputs\.dry_run \}\}/);
  assert.match(POST.text, /--post --dry-run/);
});

test('stanje: čita se sa bot-state, piše se uvek osim u suvom hodu i samo kad se promenilo', () => {
  const state = step('git show');
  assert.match(state.text, /git ls-remote --exit-code --heads origin bot-state/);
  assert.match(PUSH.text, /if: always\(\) && inputs\.dry_run != true/);
  assert.match(PUSH.text, /cmp -s bot\/state\.json/);
  assert.match(PUSH.text, /git add -f bot\/state\.json/);
  assert.match(PUSH.text, /chore: yt-bot stanje/);
  assert.doesNotMatch(PUSH.text, /--force|-f HEAD|\+HEAD/, 'stanje se nikad ne prepisuje silom');
});
