# Bot zna za novu epizodu od prvog dana — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Posle publish paketa nijedan ručni korak za bota: bot sam prepoznaje nov video i Short, spisak epizoda pravi
iz javnih videa kanala, a publish se završava proverom `--check` i pushom na `main`.

**Architecture:** `tools/yt-reply.mjs` dobija indeks epizoda sa diska i prepoznavanje videa (ručni izuzetak →
`youtube.json` → naslov → opis → udeo reči), spisak epizoda `bot/run/episodes.md` iz liste otpremanja (zapečaćen kao
ostatak `bot/run/`) i komandu `--check <dir>`. Claude čita spisak; provera citata za `b` prihvata `faq.md` + spisak.

**Tech Stack:** Node 22+ (`node:test`, bez zavisnosti), YouTube Data API v3, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-11-bot-nove-epizode.md` (nadovezuje se na `2026-12-09-yt-comment-bot.md`)

## Global Constraints

- Redosled prepoznavanja, prvi pogodak važi: `bot/videos.json` (i `null`) → `episodes/<slug>/youtube.json` `video_id` → naslov tačno posle `titleKey` → početak opisa ≥ 60 znakova → udeo istih reči ≥ 0,6, bar 3 zajedničke reči i bar 0,2 ispred druge epizode.
- Pogodak je jedinstven slug; dva sluga = nema pogotka; prazan ključ (naslov samo od hashtagova i emodžija) ne poklapa ništa.
- Naslovi epizode: `episode.json` `title`, svih 5 iz `publish.md`, svi iz svake sekcije `short/shorts.md`. Opisi: `publish.md` (`descriptionOf`) i prvi red posle `DESCRIPTION:` u svakoj sekciji `shorts.md`.
- Reči za udeo: posle `titleKey`, duže od 2 slova; udeo = presek / manji od dva skupa. *Posle pregleda grane (11. dec 2026): bez reči koje ne nose temu (`the`, `and`, `for`, `part`…), a video sa „Part N" se poredi samo sa naslovima istog dela.*
- Dug video: trajanje > `SHORT_MAX_S` (180 s, `tools/yt-stats.mjs`).
- Zaglavlje spiska, tačno: `These are all full episodes on the channel. If a topic is not on this list, the channel has no full episode about it yet.` *Zamenjeno posle pregleda grane (11. dec 2026, vlasnik): zaglavlje ne dozvoljava tvrdnju „nema videa", red nosi i glavne likove; tačan tekst u `schemas.md` §8.1a.*
- Javni log: zbirni brojevi; za neprepoznat video ID i naslov (javni podaci), nikad autor ni tekst komentara.
- `--check`: BLOCKING (izlaz 1) = nema nijednog naslova za prepoznavanje, ili fajlovi epizode nisu komitovani i isti kao na lokalnom refu `origin/main`; ADVISORY = nema `research.md`, nema `short/shorts.md`.
- Komentari u kodu na srpskom, sa razlogom i datumom (11. dec 2026); deljeni helperi u `tools/contract.mjs`.

## Review Focus

1. Vlasnik toliko izmeni naslov Shorta da ne prolazi nijedno pravilo → inbox `slug: null`, log navodi ID i naslov; bot i dalje zahvaljuje (test u Task 3).
2. Kompilacija i deo serije dele reči u naslovu → nema pogotka umesto pogrešnog (test „dve epizode" u Task 2).
3. Naslov samo od hashtagova ili emodžija daje prazan ključ → ne sme da poklopi sve epizode (test u Task 2).
4. Privatan ili zakazan video ne sme u spisak → bot ga vidi kao tuđ nalog; proverava se uživo (Task 7 Step 4).
5. `playlistItems` vrati grešku → `--fetch` pada pre pisanja `bot/run/`, Claude ne radi (test u Task 4).

---

### Task 1: Spajanje radne grane

**Files:** nema novih; merge `fix/gen-len-i-qa-greek-gods-1` u `feat/yt-comment-bot` (radno stablo `.claude/worktrees/yt-comment-bot`).

- [ ] **Step 1:** `git merge --no-ff fix/gen-len-i-qa-greek-gods-1`. Sukobi (`docs/AGENTS.md`, `docs/TECH.md`, `docs/known_issues.md`): ostaje i jedno i drugo (red prevoda subagentima i red bota).
- [ ] **Step 2:** `node --test "tests/*.test.mjs"` i `node tests/check-fixtures.mjs` → fail 0, „OK".
- [ ] **Step 3:** Commit merge-a (poruka: `chore: spajanje fix/gen-len-i-qa-greek-gods-1 u granu bota`).

### Task 2: Indeks epizoda i prepoznavanje (čisto jezgro)

**Files:** Modify `tools/contract.mjs`, `tools/yt-reply.mjs`; Test `tests/contract.test.mjs`, `tests/yt-reply.test.mjs`

**Interfaces:**
- Consumes: `parseTitles` (`tools/publish.mjs`), `descriptionOf` (`tools/medium.mjs`).
- Produces (`contract.mjs`): `titleKey(s: string): string` — NFKC, mala slova, bez `#reč`, `‘’`→`'`, `“”`→`"`, `-–—` sa razmacima → ` - `, ostali znaci osim slova, cifara, `'`, `"`, `-` → razmak, sažeti razmaci.
- Produces (`yt-reply.mjs`):
  - `shortSections(text: string): {name: string, titles: string[], description: string}[]` — sekcije `## N. …` iz `shorts.md`; `titles` kroz `parseTitles`, `description` = prvi red posle `DESCRIPTION:`.
  - `episodeEntry(dir: string, slug: string): {slug, videoId: string|null, titles: string[], descHeads: string[]}` — jedna epizoda.
  - `episodeIndex(root: string): {slug, videoId: string|null, titles: string[], descHeads: string[]}[]` — `titles` i `descHeads` već kroz `titleKey`; `descHeads` samo dužine ≥ 60, odsečeni na 80; `episodeIndex` = `episodeEntry` za svaki folder sa `episode.json`.
  - `matchVideo(video: {id, title, description}, index, overrides: Record<string, string|null>): {slug: string|null, how: 'mapa'|'youtube.json'|'naslov'|'opis'|'reči'|null}`

- [ ] **Step 1: Testovi.** U `contract.test.mjs`: `titleKey('The Battle of Marathon - The Battle Won #history #greece')` === `titleKey('the battle of marathon — the battle won')`; `titleKey('#shorts 😱')` === `''`. U `yt-reply.test.mjs`, helper `writeEpisode(root, slug, { episode, publish, shorts, youtube })` piše fajlove u tmp `episodes/<slug>/`; testovi:
  - `'mapa pobeđuje youtube.json i naslov'`: `overrides` `{ V: 'b' }`, epizoda `a` sa `youtube.json` `V` → `{slug:'b', how:'mapa'}`; `{ V: null }` → `{slug:null, how:'mapa'}`.
  - `'youtube.json'`, `'naslov iz publish.md'`, `'naslov Shorta iz shorts.md (druga sekcija)'`, `'početak opisa Shorta'` → očekivani slug i `how`.
  - `'udeo reči: ručno izmenjen naslov'`: opcija `Why Did Australian Farmers Ask the Army for Machine Guns in 1932?`, video `Why did Australian Farmers Ask the Army for Machine Guns Campaign in 1932` → `{slug:'emu-war', how:'reči'}`.
  - `'dve epizode sa istim naslovom → nema pogotka'` i `'udeo bez razmaka od 0,2 → nema pogotka'` → `slug: null`.
  - `'prazan ključ ne poklapa ništa'`: naslov `#shorts 😱`, prazan opis → `slug: null`.
- [ ] **Step 2:** `node --test tests/contract.test.mjs tests/yt-reply.test.mjs` → FAIL (funkcije ne postoje).
- [ ] **Step 3:** Implementirati `titleKey`, `shortSections`, `episodeEntry`, `episodeIndex` (folder bez `episode.json` se preskače) i `matchVideo` po Global Constraints. Test `'shortSections: tri sekcije greek-gods-part-4'` nad pravim `episodes/greek-gods-part-4/short/shorts.md` → 3 sekcije po 5 naslova.
- [ ] **Step 4:** Isti testovi → PASS; ceo suite zelen.
- [ ] **Step 5:** Commit `feat: yt-reply — prepoznavanje videa po epizodama sa diska`.

### Task 3: `--fetch` koristi prepoznavanje

**Files:** Modify `tools/yt-reply.mjs`, `docs/reference/schemas.md` (§8.1: `videos.json` je ručni izuzetak; redosled prepoznavanja); Test `tests/yt-reply.test.mjs`

**Interfaces:**
- Consumes: `episodeIndex`, `matchVideo` (Task 2).
- Produces: `fetchVideoInfo(ids: string[], token, { fetch }): Promise<Record<string, {title: string, description: string}>>` (zamenjuje `fetchTitles`; isti `videos.list part=snippet`, 50 po pozivu). `fetchCommand` vraća i `unmatched: {id, title}[]`.

- [ ] **Step 1: Testovi** (`routeFetch`, tmp root sa `writeEpisode`):
  - `'--fetch: nov video bez mape dobija slug po naslovu'` → `inbox[0].slug === 'emu-war'`, `kb/emu-war.md` postoji.
  - `'--fetch: neprepoznat video → slug null, log navodi ID i naslov, bez teksta komentara'` → log sadrži `neprepoznat` + ID + naslov, ne sadrži tekst komentara.
  - Postojeći testovi sa `fetchTitles` prelaze na `fetchVideoInfo`.
- [ ] **Step 2:** Testovi → FAIL.
- [ ] **Step 3:** U `fetchCommand`: posle drugog `selectInbox` → `fetchVideoInfo` za videe iz inbox-a → `matchVideo` za svaki → treći `selectInbox` sa `videos` = rezultat i `titles` iz info. Stari brojač „videa van bot/videos.json" ustupa mesto `neprepoznato N` u zbirnom redu i jednom redu po videu (`neprepoznat video <ID> „<naslov>" — izuzetak u bot/videos.json`). §8.1 u `schemas.md`.
- [ ] **Step 4:** Testovi → PASS; suite zelen.
- [ ] **Step 5:** Commit `feat: yt-reply — --fetch sam prepoznaje nov video i Short`.

### Task 4: Spisak epizoda iz kanala

**Files:** Modify `tools/yt-reply.mjs`, `docs/reference/schemas.md` (§8: `bot/run/episodes.md`, pečat, izvor citata za `b`); Test `tests/yt-reply.test.mjs`

**Interfaces:**
- Produces:
  - `YT_ENDPOINTS` + `'playlistItems'`.
  - `fetchUploads(token, { fetch }): Promise<{id, title, description, published_at, duration_s}[]>` — `playlistItems.list` (`playlistId` = `'UU' + MAIN_CHANNEL.slice(2)`, `part=snippet,contentDetails`, `maxResults=50`, sve stranice) pa `videos.list part=snippet,contentDetails` (50 po pozivu), trajanje kroz `parseDuration` iz `yt-stats.mjs`.
  - `episodesList(uploads): string` — zaglavlje iz Global Constraints, pa za svaki dug video po `published_at` rastuće red `- "<naslov bez #reči>": <prva rečenica opisa>`.
  - `bot/run/episodes.md` ulazi u `runDigest`; `postCommand` daje `checkReply`-u `faq` = `faq.md` + `\n\n` + `episodes.md` kad postoji.

- [ ] **Step 1: Testovi:**
  - `'episodesList: samo dugi, po datumu, bez hashtagova, prva rečenica'` (Short od 60 s izostaje; `El Dorado was not a city. It was a man.` → `El Dorado was not a city.`).
  - `'pečat: izmena episodes.md posle --fetch obara --post'`.
  - `'b: citat iz episodes.md prolazi proveru'` i `'b: citat ni iz faq.md ni iz episodes.md ne prolazi'`.
  - `'--fetch pada kad playlistItems vrati grešku i ne piše bot/run/'` (stari `bot/run/inbox.json` ostaje netaknut).
  - Test allowlist-e endpointa dopunjen za `playlistItems`.
- [ ] **Step 2:** Testovi → FAIL.
- [ ] **Step 3:** Implementirati; `fetchUploads` se zove pre `fs.rmSync(runDir)`, da greška ne obriše prethodni folder.
- [ ] **Step 4:** Testovi → PASS; suite zelen.
- [ ] **Step 5:** Commit `feat: yt-reply — spisak epizoda iz javnih videa kanala`.

### Task 5: Claude čita spisak; FAQ bez ručnog spiska

**Files:** Modify `bot/rules.md` (§2 izvori, §3 `b`, §5 `file`), `bot/faq.md`, `.github/workflows/yt-bot.yml`; Test `tests/bot-files.test.mjs`, `tests/yt-bot-workflow.test.mjs`

- [ ] **Step 1: Testovi:** `'faq.md nema ručni spisak epizoda'` (nema `### Which full episodes are on the channel?` ni `### Do you have a video about a topic that is not on this list?`); `'rules.md imenuje bot/run/episodes.md kao izvor za b'`; u testu Claude koraka: `assert.match(t, /cp bot\/run\/episodes\.md "\$work\/bot\/run\/"/)`.
- [ ] **Step 2:** Testovi → FAIL.
- [ ] **Step 3:** `rules.md`: izvori znanja su `kb/<slug>.md`, `bot/faq.md` i `bot/run/episodes.md` („which full episodes the channel has"); `b` se odgovara iz FAQ-a ili spiska; `file` u `evidence` sme biti i `bot/run/episodes.md`. `faq.md`: obrisati dva pitanja. Workflow: kopirati `episodes.md` u Claude-ov folder.
- [ ] **Step 4:** Testovi → PASS; suite zelen.
- [ ] **Step 5:** Commit `feat: bot — Claude čita spisak epizoda, FAQ bez ručnog spiska`.

### Task 6: `--check` na kraju publisha

**Files:** Modify `tools/yt-reply.mjs` (`parseArgs`, `USAGE`, CLI), `docs/AGENTS.md` (§4 „Publish", red bota), `docs/TECH.md` (§5.13), `docs/publish.md`; Test `tests/yt-reply.test.mjs`

**Interfaces:**
- Consumes: `episodeEntry`, `shortSections` (Task 2), `buildKb` (postojeći, `missing`).
- Produces: `checkEpisode(dir: string, { root, git }): {titles: string[], shorts: {name: string, titles: string[]}[], missing: string[], blocking: string[], advisory: string[]}` gde je `git(args: string[]) → {code: number, stdout: string}` (u CLI-ju `child_process.spawnSync('git', …)`, u testu lažan). Komitovano i isto: `git ls-files --error-unmatch -- <dir>` i `git diff --quiet origin/main -- <dir>` oba sa izlazom 0.

- [ ] **Step 1: Testovi:** `'checkEpisode: kompletna epizoda na main-u → bez blocking'`; `'bez naslova → blocking'`; `'nije na origin/main → blocking'` (lažan `git` vraća 1 za `diff`); `'bez shorts.md i research.md → samo advisory'`; `parseArgs(['--check', 'episodes/emu-war'])` → `{cmd:'check', dir:'episodes/emu-war'}`; `--check` bez putanje → greška.
- [ ] **Step 2:** Testovi → FAIL.
- [ ] **Step 3:** Implementirati; ispis: naslovi videa, naslovi po Shortu, odeljci baze (`missing`), BLOCKING/ADVISORY; izlaz 1 samo uz BLOCKING. Docs: AGENTS §4 „Publish" posle Shortova `node tools/yt-reply.mjs --check episodes/<slug>` → commit → push na `main`; red „Objavljen video → dopuni bot/videos.json" postaje „noćni log javi neprepoznat video → izuzetak u bot/videos.json"; isto u TECH §5.13 i `docs/publish.md`.
- [ ] **Step 4:** Testovi → PASS; suite zelen; `node tools/yt-reply.mjs --check episodes/emu-war` i `episodes/greek-gods-compilation` ispisuju naslove bez BLOCKING-a za naslove (BLOCKING „nije na origin/main" je očekivan dok se ne pushuje).
- [ ] **Step 5:** Commit `feat: yt-reply — --check, šta će bot znati o epizodi`.

### Task 7: `main`, glavni folder i provera uživo

- [ ] **Step 1:** Ponovo `git merge fix/gen-len-i-qa-greek-gods-1` (druge sesije su možda dodale commitove), suite zelen.
- [ ] **Step 2:** **Uz vlasnikov OK:** `git branch -f main feat/yt-comment-bot` (fast-forward) i `git push origin main`. Pre toga provera tajni u diffu kao 10. dec.
- [ ] **Step 3:** **Kad nijedna druga sesija ne radi u glavnom folderu (vlasnik potvrđuje):** u `F:\AI\Animated Tales` `git switch main` (nekomitovani fajlovi drugih sesija ostaju); `git status` čist osim njih. AGENTS §7 dobija red: „radna grana je `main`".
- [ ] **Step 4:** Lokalno `node tools/yt-reply.mjs --fetch --window-hours 720`: zbirni red bez greške; `bot/run/episodes.md` ima sve javne duge videe (uporediti sa kanalom; nema privatnih ni zakazanih); neprepoznati su samo stari videi iz ručne mape ili nijedan.
- [ ] **Step 5:** `gh workflow run yt-bot.yml -f dry_run=true -f window_hours=48` → zeleno; log bez teksta komentara.
- [ ] **Step 6:** Ledger i memorija; kratak izveštaj vlasniku.
