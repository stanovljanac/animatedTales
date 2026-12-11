# Bot zna za novu epizodu od prvog dana — dizajn

> 11. dec 2026. Odluke vlasnika iz razgovora od 11. dec; moje odluke su obeležene **(predlog)** uz razlog.
> Nadovezuje se na `2026-12-09-yt-comment-bot.md`. Plan: `docs/superpowers/plans/2026-12-11-bot-nove-epizode.md`.

## 1. Namera

Vlasnik (11. dec): kad je publish paket gotov (naslov, opis, thumbnail, Shortovi), sve što se zna o videu treba odmah
da stigne i do bota, da bot od prve objave zna o čemu je video i ne preskače odgovore. Bez ručnog koraka posle objave.

Danas bot za svaki video traži tri stvari, i sve tri su zavisile od toga da se neko seti:

1. **Vezu video → epizoda** (`bot/videos.json`, ručno). Bez nje bot na tom videu zahvaljuje i odgovara o kanalu, ali
   ćuti na pitanja o priči. 10. dec su falila dva videa (Short 3 iz Greek Gods Part 4 i kompilacija).
2. **Fajlove epizode na `main`-u.** Noćni posao čita samo `main`; rad teče na `fix/gen-len-i-qa-greek-gods-1`, koja
   se 11. dec razišla sa `main`-om (2 commita prevoda tamo, 23 commita bota na `main`-u).
3. **Spisak epizoda u `bot/faq.md`** (ručno). Već zastareo (nema kompilacije), a FAQ kaže „ako tema nije na spisku,
   kanal nema video o tome", pa bi bot za novu epizodu odgovorio pogrešno.

Uspeh: posle novog publisha nijedan ručni korak za bota; bot na prvom komentaru novog videa ili Shorta zna epizodu,
a na „imate li video o X?" odgovara prema onome što je stvarno javno.

## 2. Ciljevi, ne-ciljevi, anti-ciljevi

- **Ciljevi:** (a) publish paket se završava proverom „šta će bot znati" i guranjem epizode na `main`; (b) bot sam
  prepoznaje nov video ili Short; (c) spisak epizoda pravi se iz javnih videa kanala.
- **Ne-ciljevi:** dopuna `shorts.md` za stare epizode (već su u ručnoj mapi); izmena sajta; opis Shortova u spisku.
- **Anti-ciljevi:** bot pogrešno spoji video sa epizodom (gore od tišine); bot najavi video koji još nije javan;
  novi ručni korak za vlasnika.

## 3. Ograničenja

Čist Node 22, bez zavisnosti; čisto jezgro + tanak CLI; svaka izmena sa testom; ugovor (`schemas.md` §8) menja se
zajedno sa kodom. YouTube kvota: prepoznavanje ne dodaje pozive (naslov i opis stižu istim `videos.list`), spisak
epizoda dodaje ~3 jedinice po noći. Noćni posao čita `main`; javni log nosi samo zbirne brojeve, a ID i naslov
neprepoznatog videa (oboje javno).

## 4. Pristupi

- **A, prepoznavanje u botu:** bot noću sam spaja video sa epizodom i pravi spisak iz kanala.
- **B, upis pri otpremanju:** `yt-publish` posle upload-a upisuje vezu i FAQ. Shortove vlasnik otprema ručno, pa ih
  ne bi pokrio; ID ne postoji dok se video ne otpremi.
- **C, samo upozorenje:** noćni log javlja šta fali, dopisuje se ručno. Ostaje ručni korak.

**Izabrano (vlasnik, 11. dec):** publish paket je trenutak kad epizoda „ide botu" (provera + `main`), a vezu i spisak
bot pravi sam (A), jer ID videa ne postoji u trenutku publisha. Spisak se ne piše pri publishu: bot bi najavio video
pre objave, a objava može da se odloži.

## 5. Kako radi

### 5.1 Prepoznavanje videa (`--fetch`)

Za svaki video sa komentarom u prozoru, redom; prvi pogodak važi:

1. `bot/videos.json` — ručni izuzetak (vrednost `null` = video nije epizoda, bez baze).
2. `episodes/<slug>/youtube.json` → `video_id` (upis `yt-publish`-a).
3. **Naslov tačno**, posle normalizacije **(predlog)**: mala slova, bez hashtagova (`#history`), iste crte i navodnici.
   Naslovi epizode: `episode.json` `title`, 5 iz `publish.md`, svi iz `short/shorts.md`.
4. **Početak opisa** (≥ 60 znakova) prema opisu iz `publish.md` ili `DESCRIPTION:` Shorta u `shorts.md`.
5. **Udeo istih reči** u naslovu (reči duže od 2 slova) ≥ 0,6, a najbolja epizoda bar 0,2 ispred druge **(predlog:
   pragovi iz probe 11. dec; uhvatili su ručno izmenjen naslov Emu War Shorta, nijedan pogrešan)**, uz bar 3 zajedničke
   reči (dodato u izvođenju: „The King …" je ličio 2/3 na „The Substitute King").

Pogodak mora biti jedinstven slug; dva sluga = nema pogotka. Neprepoznat video ide u inbox sa `slug: null` (kao do
sad: zahvalnica i FAQ, bez pitanja o priči), a log ga navodi ID-jem i naslovom, da se dopiše izuzetak.

**Proba (11. dec, 44 videa iz ručne mape):** 30 prepoznato, **0 pogrešno**, 14 neprepoznato. Svih 14 su stare
epizode bez `shorts.md` ili sa naslovom van `publish.md` (pravljene pre tih fajlova) i ostaju u ručnoj mapi.

### 5.2 Spisak epizoda (`bot/run/episodes.md`)

`--fetch` čita listu otpremanja glavnog kanala (`playlistItems`, nov endpoint na allowlisti `YT_ENDPOINTS`; bot nije
vlasnik, pa vidi samo javne videe — proveriti uživo) i trajanja (`videos.list`). Greška pri čitanju obara `--fetch`
kao i svaka druga greška API-ja **(predlog: bez spiska bot ne sme da tvrdi „nemamo video o tome")**. Dugi videi (> 180 s), po datumu: naslov bez hashtagova i prva rečenica YouTube opisa.
Zaglavlje: „These are all full episodes on the channel. If a topic is not on this list, the channel has no full episode
about it yet." **Izmena 11. dec 2026, posle pregleda grane (vlasnik):** prva rečenica opisa je udica, pa spisak nije
imenovao Mansa Musu, Fenrira ni Persijance; uz takvo zaglavlje bot bi javno rekao „nema videa". Red sada nosi i glavne
likove (`protagonists`) koje naslov ne imenuje, a zaglavlje i `rules.md` (pravilo 12) zabranjuju tvrdnju da video ne
postoji: tema koje nema na spisku je predlog (c). Tačan tekst zaglavlja je u `schemas.md` §8.1a. Fajl ulazi u pečat `bot/run/`. U `bot/faq.md` se brišu ručni spisak i pitanje „not on this list".
Claude ga čita (rules.md, workflow ga kopira u svoj folder), a provera citata za `b` traži citat u `faq.md` ili u
`episodes.md`.

### 5.3 Provera na kraju publisha (`yt-reply --check episodes/<slug>`)

Lokalno, bez mreže. Ispisuje šta će bot znati: naslove po kojima prepoznaje video i svaki Short, odeljke baze znanja
(postojeći `buildKb` sa listom `nedostaje`) i da li je epizoda komitovana i ista kao na `origin/main` (lokalni ref, osvežava ga `push`). BLOCKING (izlaz 1):
nema nijednog naslova za prepoznavanje, ili fajlovi epizode nisu na `origin/main`. ADVISORY: nema `research.md`,
nema `short/shorts.md`.

### 5.4 Postupak i grana

- AGENTS §4 „Publish": posle Shortova `yt-reply --check` → commit → push na `main`. Red „Objavljen video → dopuni
  `bot/videos.json`" postaje „noćni log javi neprepoznat video → izuzetak u `bot/videos.json`".
- **Rad prelazi na `main` (vlasnik, 11. dec):** `fix/gen-len-i-qa-greek-gods-1` se spaja u `main` (merge commit; grana
  je već na GitHub-u), glavni folder prelazi na `main`. Sukobi (`AGENTS.md`, `TECH.md` menjani na obe strane) rešavaju se tako da
  ostane i jedno i drugo. Izvodi se kad nijedna druga sesija ne radi u glavnom folderu;
  nekomitovani fajlovi drugih sesija se ne diraju.

## 6. Ostavljeno izvođaču

Gde žive normalizacija i prepoznavanje (pravilo: deljeni helperi u `contract.mjs`; `yt-stats` `matchVideos` se može
proširiti umesto dupliranja); tačan tekst loga; da li `--check` poziva `git` kroz `child_process` ili čita refove.
