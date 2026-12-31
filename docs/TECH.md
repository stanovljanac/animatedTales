# TECH — tehnička specifikacija

> Reverse-engineered iz koda i ugovora, 2026-11-22 (grana `fix/gen-len-i-qa-greek-gods-1`, HEAD `8afd6e7`
> + nekomitovan `tools/compile.mjs`). **Izvor istine po sloju:** oblik podataka → [`reference/schemas.md`](reference/schemas.md);
> izvršni oblik ugovora → [`tools/contract.mjs`](../tools/contract.mjs); ponašanje → kod i testovi.
> Šta i zašto: [PRD.md](PRD.md). Polja i fajlovi: [DB.md](DB.md).

---

## 1. Arhitektura u jednoj slici

Lanac je **timeline-first** i **file-based**: svaka faza čita fajlove prethodne i piše svoje. Nema servera,
baze ni procesa u pozadini (Task Scheduler za Medium je ukinut 23. nov 2026; objava je ručna). Između faza stoji ugovor, ne API.

```
 ideja ─► research ─► script.md ──(ljudski: ElevenLabs)──► narration.mp3
 (01)      (03)         (04)                                    │
        at-script: sources.mjs ─► claims.json ─► factcheck.mjs  │  (pre snimanja; BLOCKING 0 + pregled smisla)
                                                                ▼
                                          align.mjs ──► timing.json          (05, merena činjenica)
                                                                │
              beats.json ──► beatplan.mjs (timeline.mjs) ──► storyboard.json  (06, skelet)
                                                                │  Claude piše promptove (at-storyboard)
                         lint.mjs ◄── at-qa ◄───────────────────┤  (07)
                         render.mjs / shotlist.mjs ─────────────┤  storyboard.md, čeklista, Flow tabla
                         flow-images.mjs ──► Flow (4 slike/shot) ─► (ljudski: izbor + animacija klipova)
                                                                │  shots/partNN.mp4 · shots/shotNN.jpeg
                         assemble.mjs ──► final.mp4 + qc-report.md  (08)
                                                                │
        publish.mjs ─► subtitles.srt · publish.md ✓ · medium.md ✓ · community.md ✓
        community.mjs ─► community.jpeg + tekst posta (vlasnik objavljuje kad je video javan)
        short.mjs / short-edit.mjs ─► short/            (09)
        medium.mjs ─► Medium (kad je video u YouTube feedu)   (10)
        compile.mjs ─► compile.json → assemble.mjs      (compilation iz delova serije)
        yt-stats.mjs ─► analytics/ (snimak kanala po danu + report.md: šta publika gleda)
        yt-reply.mjs ─► bot/run/ → claude -p → odgovori na komentare (2× dnevno, GitHub Actions, §5.13)
```

**Tri principa koja se vide u svakom modulu:**

1. **Čisto jezgro, I/O na dnu.** Modul izvozi čiste funkcije (bez fajl-sistema) i ima tanak CLI na dnu
   (`main()` / `parseArgs()`), pa se testira bez ffmpeg-a i bez diska. Primeri: `timeline.mjs` (čist, bez CLI),
   `align.mjs` (`buildTiming` čist), `assemble.mjs` (`planCuts` čist, `build` radi I/O).
2. **Jedna definicija.** Helperi i rečnici (`countWords`, `normalize`, `q`, `GEN_TIERS`, `LIMITS`, `S2_BLOCKS`, …)
   žive samo u `contract.mjs`. Lint, timeline, beatplan i fixture-provera ih uvoze; niko ih ne piše ponovo.
3. **Izvedeno se ne menja ručno.** `storyboard.md`, `qa-report.md`, `qc-report.md`, `subtitles.srt` i
   `.cache/` su proizvodi alata (DO-NOT-EDIT, van gita).

## 2. Stek i okruženje

| Komponenta | Verzija / izvor | Uloga |
|---|---|---|
| **Node.js** | 22+ (razvijano na v24.21.0) | svi alati; ugrađeni `WebSocket` (CDP), `node:test` |
| **ffmpeg** | `imageio_ffmpeg` 7.1, putanja u `tools/config.json` → `ffmpegPath` | rezanje, enkodiranje, zvuk; **`ffprobe` ne postoji** |
| **Python 3.11** + `faster-whisper` | model `small.en` (rezerva `medium.en`) | `tools/whisper_words.py` — ASR sa vremenima po reči |
| **Google Chrome** | zaseban profil `%LOCALAPPDATA%\AnimatedTales\flow-chrome` | Flow (`flow-images.mjs`) i Medium (`medium.mjs`) kroz CDP |
| ~~Windows Task Scheduler~~ | `schtasks` | ukinut 23. nov 2026; `medium.mjs --post` pokreće se ručno |
| **YouTube Data API v3** | API ključ (bez billinga) u `%LOCALAPPDATA%\AnimatedTales\yt-api-key.txt` ili `YT_API_KEY` | `yt-stats.mjs` — javni brojevi kanala (§5.8) |
| **YouTube Analytics API** | OAuth „Desktop app" klijent + refresh token u `%LOCALAPPDATA%\AnimatedTales\yt-oauth-*.json` | `yt-stats.mjs` — privatni brojevi kanala (§5.9) |
| **YouTube Data API v3 (upis)** | isti OAuth klijent, zaseban token `yt-publish-token.json` (dozvola `youtube.force-ssl`) | `yt-publish.mjs` — upload, titlovi, lokalizacije, plejliste, thumbnail (§5.12) |
| **YouTube Data API v3 (bot)** | isti OAuth klijent, token **bot naloga** `yt-bot-token.json` (`youtube.force-ssl`); u Actions tajne `YT_BOT_*` | `yt-reply.mjs` — čitanje komentara i odgovori (§5.13) |
| **Claude Code CLI** (GitHub Actions) | `CLAUDE_CODE_OAUTH_TOKEN` iz `claude setup-token` (Pro pretplata) | `yt-bot.yml` — piše predloge odgovora (§5.13) |
| **rclone** | `winget install Rclone.Rclone`; remote `gdrive` sa **sopstvenim** client_id, scope `drive.file` | `disk.mjs --backup` → Google Drive vlasnika (§5.10) |
| **Claude Code** (subagenti, alat `Agent`) | pretplata vlasnika, bez API billinga | prevod es/pt/hi i povratni prevod; `localize.mjs` priprema zadatke i proverava (§5.11). Gemini ključ ukinut 11. dec 2026 |
| **Git** | `.gitignore` izbacuje sve medije | repo drži samo ugovore, alate, tekstove |

Nema `package.json`, `npm install`, bundlera ni CI-ja. Sve se pokreće sa `node tools/<alat>.mjs`.
OS je Windows (putanje u JSON-u su ipak uvek `/`, relativne na folder epizode).

## 3. Struktura repoa

```
CLAUDE.md     pokazivač: učitava docs/AGENTS.md u svaku Claude Code sesiju
tools/        alati (.mjs, tabela u §4) + whisper_words.py + config.json; scenes/ (stranica crtača scena, tri vrste, strokes.json)
tests/        po jedan <alat>.test.mjs + check-fixtures.mjs + fixtures/ (good, bad, linked, still, repetitive, factcheck-ok, factcheck-broken, scene-episode)
docs/
  reference/  UGOVORI: schemas.md (izvor istine), prompt-templates, style-string, camera-language,
              visual-devices, scoring-rubric, channel-bible, flow-filter, flow-images, flow-board,
              google-ai-plus, thumbnails
  prompts/    01-idea-discovery, 03-research, 04-script (promptovi za chat model)
  plan/       00-INDEX + C01…C15 (plan izgradnje i evidencija odstupanja)
  series/     greek-gods.md (registar zaključanih opisa, lanac outroa, plan compilationa)
  superpowers specs/plans: still-kadrovi, forma-image-prompta, medium-sweep-nedeljno
  ideas.md · publish.md · shorts.md · medium.md · community.md   (promptovi/pravila po fazama)
  PRD.md TECH.md DB.md AGENTS.md known_issues.md      (ovaj komplet)
episodes/<slug>/   po jedna epizoda (vidi DB.md)
analytics/    snimci kanala (snapshots/), map.json, idea-scan/ (uzorci pretrage); van gita: report.md, comments/, yt-analytics.json — yt-stats.mjs, idea-scan.mjs
bot/          faq.md, rules.md, videos.json (ručni izuzeci; bot za komentare, §5.13); van gita: run/, state.json (stanje na grani bot-state)
.github/      workflows/yt-bot.yml (zakazani posao bota)
assets/       banner, logo, audio (nije u gitu: medij)
.claude/      settings.json (dozvole) + skills/at-script, at-storyboard, at-qa, at-assemble
```

## 4. Alati (`tools/`)

Svi alati imaju `--help`. **Ulaz** je uvek folder epizode (`episodes/<slug>`, ili samo `<slug>` gde alat to ume).

| Alat | Ulaz → izlaz | Čist deo |
|---|---|---|
| `ffmpeg.mjs` | jedina tačka pristupa ffmpeg-u: `run`, `probe` (parsira stderr), `ffmpegPath` | — |
| `contract.mjs` | rečnici + helperi ugovora (`countWords`, `normalize`, `q`, `GEN_TIERS`, `LIMITS`, `GEN_COST`, …) | ceo |
| `audio-tags.mjs` | `[tag]` u skripti: skidanje, zabranjeni oblici (`sigh*`) | ceo |
| `sources.mjs` | URL ili fajl → doslovan tekst u `.cache/sources/Sn.txt` + izvor u `claims.json` (`fetch`, `add`, `mark`, `list`); 403 → `curl`, PDF → pypdf | `htmlToText`, `toText`, `upsertSource` |
| `factcheck.mjs` | `script.md` + `claims.json` + `.cache/sources/` → `factcheck-report.md`, exit 1 na BLOCKING (V1–V6); ADVISORY A1–A6. Meri vezu, ne smisao (schemas.md §6) | `checkEpisode`, `findElements`, `renderReport` |
| `join-narration.mjs` | `narrationPart1.mp3` + `narrationPart2.mp3` + … → `narration.mp3` (šav = razmak između pasusa, 0,7 s); `narration.mp3` koji nije njegov izlaz čuva kao prvi deo | `findParts`, `edgeSilence`, `seamPads` |
| `align.mjs` | `narration.mp3` + `script.md` → `timing.json` | `parseScript`, `needlemanWunsch`, `buildTiming` |
| `timeline.mjs` | beat mapa → shotovi (`sliceBeat`, `planTimeline`) | ceo (bez CLI) |
| `beatplan.mjs` | `timing.json` + `beats.json` → checkpoint; `--write` skelet `storyboard.json` (`--still`) | da |
| `lint.mjs` | `storyboard.json` + `episode.json` → `qa-report.md`, exit 1 na BLOCKING | pravila |
| `render.mjs` | `storyboard.json` → `storyboard.md` (+ režijska tabla) | determinističan |
| `shotlist.mjs` | `storyboard.json` → čeklista za Flow, budžet kredita, `--board` | da |
| `flow-risk.mjs` | rizične reči za filter + „sredina scene" u image promptu | da |
| `cdp.mjs` | minimalan Chrome DevTools Protocol klijent (bez zavisnosti) | — |
| `flow-images.mjs` | `storyboard.json` → Flow → `flow/index.html`, `flow/flow.json`; `--thumbnails`: `thumbnails.md` → `flow/thumbnails.html`, `flow/thumbnails.json` | `planShots`, hash prompta, `parseThumbnails` |
| `map.mjs` | `map/maps.json` + geopodaci → `shots/shot<id>.jpeg` (3840×2160, Chrome headless) i `map/<id>.geo.json` za efekte (schemas §9.2) | `projector`, `buildGroups`, `renderMap` |
| `fx.mjs` | `fx.json` + `timing.json` → efekti preko still kadra kao ASS slojevi; zove ga `assemble.mjs`, nema svoj CLI (§5.3a, schemas §9.1) | ceo osim `writeFx` |
| `scene.mjs` | `scenes.json` + `timing.json` + `storyboard.json` (+ `scenes/media/`, `scenes/*.js`) → `shots/scene-<id>.mp4` (Chrome bez prozora + ffmpeg); `--check` bez Chrome-a (§5.3b, schemas §3.3.3 i §10) | `resolveScene`, `checkScenes`, `scenePayload`, `parseSpans`, `sceneEncodeArgs` |
| `assemble.mjs` | storyboard + klipovi + narracija + end kartica (+ `fx.json`) → `final.mp4`, `qc-report.md`; `--to NN` → `sample.mp4` | `planCuts`, filteri, recepti |
| `compile.mjs` | `compile.json` (rečenice i kadrovi delova) → montažni storyboard/timing/titlovi | planiranje prozora |
| `publish.mjs` | `timing.json` → `subtitles.srt`; provera chaptera, naslova, `medium.md`, `community.md` | da |
| `community.mjs` | `community.md` → provera, `community.jpeg` (kadar iz videa), tekst za paste sa linkom (`medium.json` ili feed), `posted:` | provera, `image:`, `posted:` |
| `short.mjs` / `short-edit.mjs` | `final.mp4` → Short 9:16 (rez ili montaža) | izrez, titlovi |
| `medium.mjs` | `medium.md` → Medium editor (CDP); feed kanala; sweep | provera, feed, stanje |
| `disk.mjs` | izveštaj o veličini (+ kolona backup); čišćenje `.cache` javnih epizoda; `--backup` → `rclone copy` na Drive (§5.10) | da (`backupArgs`, filteri, stanje) |
| `yt-stats.mjs` | YouTube Data API → `analytics/snapshots/<datum>.json`; YouTube Analytics (OAuth, `--login`) → `analytics/yt-analytics.json`; sve + epizode + `ideas.md` → `analytics/report.md`; `--comments` | snimak, spoj, PKCE, izvedene veličine, Spearman, izveštaj |
| `idea-scan.mjs` | upit → top 25 YouTube pretrage → `analytics/idea-scan/<pečat>-<upit>.json` + ispis brojeva za M7 (§5.8) | zapis, izvedene veličine, slični naslovi |
| `localize.mjs` | naslov N iz `publish.md` + opis + `subtitles.srt` → zadaci za Claude agente (`--prepare`) → provera nacrta (`--check`) → `localize/` (es/pt/hi, povratni prevod) (`--import`) (§5.11) | zadaci, provere nacrta, brojeva/chaptera/rečnika, SRT, ceo tok nad privremenom epizodom |
| `yt-publish.mjs` | epizoda → YouTube: nov video (privatan, AI oznaka) ili dopuna postojećeg; stanje u `youtube.json` (§5.12) | telo inserta, snippet po allowlisti, plan titlova, delovi upload-a |
| `yt-reply.mjs` | `--fetch`: komentari → `bot/run/` (inbox, baza znanja, pečat); `--post`: outbox → provera → odgovori sa bot naloga, stanje (§5.13) | prozor, filteri, baza, citati, linkovi, pečat, stanje |
| `whisper_words.py` | wav → JSON sa rečima; **na stdout samo jedna linija** | — |

### 4.1 Redosled komandi

```
node tools/sources.mjs    fetch <url> --id S1 --kind tertiary <folder> | add --file f --id S2 … | mark --id S3 --status not_read … | list <folder>
node tools/factcheck.mjs  episodes/<slug> [--no-write]
node tools/join-narration.mjs episodes/<slug> [--pause 0.7]      # samo naracija iz delova
node tools/align.mjs      episodes/<slug> [--model medium.en] [--force] [--asr-only] [--asr-script]
node tools/beatplan.mjs   episodes/<slug> --beats episodes/<slug>/beats.json [--still] [--write]
node tools/lint.mjs       episodes/<slug> [--no-media] [--no-write]
node tools/render.mjs     episodes/<slug> [--stdout]
node tools/shotlist.mjs   episodes/<slug> [--only 07,12] [--board]
node tools/flow-risk.mjs  episodes/<slug> [--only 23,26]
node tools/flow-images.mjs episodes/<slug> [--only 07,12] [--count 4] [--login] [--download] [--thumbnails]
node tools/map.mjs        episodes/<slug> [--only 13,15]
node tools/scene.mjs      episodes/<slug> --check | [--only proba,date-2]     # scene: --check bez Chrome-a, inače render
node tools/assemble.mjs   episodes/<slug> [--dissolve 8] [--res 1080p] [--out f.mp4] [--force] [--to 16]
node tools/compile.mjs    episodes/<slug> [--dry-run] [--no-audio] [--no-link]
node tools/publish.mjs    episodes/<slug>
node tools/short.mjs      episodes/<slug> <id> [--sheet] [--srt-only] [--no-captions] [--out f.mp4]
node tools/medium.mjs     episodes/<slug> --check | --post | --watch      ·  --sweep | --login | --profile | --install-task
node tools/disk.mjs       --report | --clean [slug] [--yes] | --backup [slug ...] [--dry-run]
node tools/yt-stats.mjs   [--comments] [--no-analytics] | --report | --check-key | --login [--client f.json]
node tools/idea-scan.mjs  --query "<upit>" [--query …] [--idea N]
node tools/localize.mjs   episodes/<slug> --title all|N --prepare [--force] | --check [text|es|pt|hi] | --import
node tools/localize.mjs   episodes/<slug> --title N --pick
node tools/yt-publish.mjs episodes/<slug> --title N --thumb <putanja> [--at <ISO>] [--dry-run] [--new-upload]
node tools/yt-publish.mjs episodes/<slug> --video <ID> [--thumb <putanja>] [--dry-run] | --inspect <ID> | --login
node tools/yt-reply.mjs   --fetch [--window-hours N] | --post [--dry-run]   [--state bot/state.json]
node tools/yt-reply.mjs   --login [--client f.json] | --export-token | gh secret set YT_BOT_REFRESH_TOKEN
node --test "tests/*.test.mjs"        node tests/check-fixtures.mjs
```

## 5. Ključni algoritmi

### 5.1 Alignment (`align.mjs`, C05)

`narration.mp3` → ffmpeg 16 kHz mono wav → `whisper_words.py` → reči sa vremenima (keš `.cache/asr-words.json`)
→ **Needleman–Wunsch** (match +1, mismatch −1, gap −1) između tokena skripte i ASR-a → `timing.json`.
Tekst u `timing.json` je **iz skripte, ne iz ASR-a** (ground truth); ASR daje samo vremena. Audio tagovi se skidaju
pre segmentacije. Upozorenja: pauza > 1.5 s, rečenica sa `confidence < 0.85` (preporuka `--model medium.en`),
rečenica koju whisper nije čuo (vreme interpolirano). **Nula tajmlajna je prvi dekodirani sempl** — nikad
`-copyts`, `-itsoffset` ni oduzimanje `probe().start` (schemas §5.4).

### 5.2 Sečenje beata (`timeline.mjs`, C04)

Rez pada na `start` **sledeće** rečenice (pauza pripada shotu koji se završava); beatovi popločavaju tajmlajn od `0.0`.
Broj shotova se ne zadaje: rešava se `min Σ(use_len − targetShot)²` uz `minShot ≤ use_len ≤ maxShot`
(`config.json`: 3 / 8 / 10). Četiri nivoa kandidata za rez (rečenica → reč → mreža 0.25 s → jednaka podela)
sa upozorenjima `intra-sentence-cut`, `blind-cut`, `forced-split`. Rep tišine se pripaja poslednjem shotu
(`tail-absorbed`). **`maxShot` ostaje 10** i posle Omni 1.2 (iznad 10 s sekunda košta duplo).

### 5.3 Montaža (`assemble.mjs`, C09–C10 + still)

1. **Validacija**: svaki shot ima izvor ≥ `use_out` (still: slika čitljiva); pada pre rendera.
2. **Segmenti na disku** (`.cache/seg/NN.mp4` + recept `NN.json`): `-ss` posle `-i`, `-frames:v round(len·fps)`,
   `scale`+`fps`, CRF 18; izmena jednog klipa regeneriše samo taj segment, a vraćanje originala daje **isti md5**.
3. **Konkatenacija**: hard cut svuda osim u `link_group` (cross-dissolve `--dissolve N`, podrazumevano 8 frejmova;
   kompenzacija po granici, ne po shotu).
4. **Zvuk**: narracija od `t=0`; zvuk klipova ispod nje na `CLIP_VOLUME = 0.105` (10,5%), odvojeni ambijentalni
   trag sempl-tačno uz frejmove; `INTRO_VOLUME 0.2`, `INTRO_FADE 0.3`.
5. **End kartica** je slika **nad** outro delom narracije + `TAIL = 1.5 s`; shotovi iza `outro_start` otpadaju,
   onaj koji granicu prelazi se krati (ispisuje se). Meri se **pokrivenost**, ne ukupno trajanje (schemas §5.8).
6. **Still**: `perspective` filter, ne `zoompan` (koji trza celim pikselima); zum `STILL_ZOOM = 1.06`, supersample ×2;
   `push · pull · pan-left · pan-right · hold`. End kartica dobija `format=yuv420p` (`recipe.v: 2`) da ne izlazi u punom opsegu boje.
7. **Zaštite**: `final.mp4` se prepisuje samo ako `.cache/assemble.json` ima pečat da ga je alat napravio
   (inače `--out`/`--force`); `episode.json` ključevi `freeze_tail` / `freeze_split` (samo uz odobrenje vlasnika),
   `clip_volume`, `intro_file`, `intro_volume`, `endcard_file`.
8. **`qc-report.md`**: prekratki izvori, zamrznuti repovi, shotovi odsečeni outro-m, iskorišćenost (`REGEN_SHARE 0.5`),
   drift protiv `DRIFT_TOL 0.2`.
9. **Scena** (`render_mode: "scene"`, §5.3b) je nem klip tačne dužine: bez zuma, bez freeze-a, bez zvuka klipa. Montaža staje kad
   `shots/scene-<id>.mp4` fali, ima drugi broj frejmova (±1) ili je stariji od `scenes.json` / `timing.json`, uz komandu
   `node tools/scene.mjs <dir> --only <id>`; zamene nema (pravilo 5).

### 5.3a Efekti i mape (`fx.mjs`, `map.mjs`, 13. dec 2026)

Za epizode samo od slika (prva: berlin-wall). Efekti su ASS titlovi koje libass iz istog ffmpeg-a peče u segment:
svaki frejm pokreta je izračunat u `fx.mjs`, pa nema nove zavisnosti i isti ulaz daje isti izlaz.

1. **Vreme iz naracije.** Efekat nosi `cue` (reči iz tog shota), a sekundu čita alat iz `timing.json`. Reč koja nije u shotu
   zaustavlja montažu, uz ostale greške.
2. **Dva sloja.** Linija, krug, okrug i natpis na mapi se peku **pre** `perspective`-a, na 2× platnu, pa se zumiraju sa slikom.
   Datum, ime, mesto, brojač i citat se peku **posle**, pa stoje mirno. Citat (`quote`) pušta reč po reč kad je izgovorena i ne
   prima reč koje nema u naraciji tog shota.
3. **Keš.** Otisak efekata ulazi u recept segmenta samo kad efekata ima, pa stare epizode zadržavaju svoj keš.
4. **Mapa** se crta iz GeoJSON-a (Lambertova projekcija jednakih površina), a grupe oblasti se spajaju po zajedničkim ivicama, pa
   dva susedna okruga dele istu liniju. `geo.json` nosi iste oblike u udelima kadra: zato `"geo": "15#Pankow"` oboji tačno taj okrug.
5. **Prava linija je prava.** Podrhtavanje i šetnja debljine su izbačeni 13. dec 2026, jer su u videu izgledali kao krzava linija.
   `underline` je deblja crta ispod najvažnijih natpisa, najviše 5 po epizodi.
6. **`--to NN`** pravi uzorak: naracija i slike do tog shota, bez end kartice. Ne dira pečat `final.mp4` ni `qc-report.md`.

### 5.3b Scene (`scene.mjs`, `tools/scenes/`, 22. dec 2026)

Treći režim kadra pored klipa i stilla, za dokumentarce: tabla sa dokazima (`board`), Vox strana (`vox`) i satelitska mapa
(`map`). Ceo beat je jedna scena od 3 do 30 s; svaki pokret kreće na izgovorenu reč. Spec:
`docs/superpowers/specs/2026-12-20-scene-i-naracija.md`; ugovor: schemas §3.3.3 (shot) i §10 (`scenes.json`).

1. **Tok podataka.** `beats.json` sa `scene` → `beatplan --write` (shot `render_mode: "scene"`, bez prompta) → agent piše
   `scenes.json` → `resolveScene` pretvara svaki `cue`/`<x>_cue` u sekundu od početka shota (`cueTime` iz `fx.mjs`) → payload
   (scena sa vremenima + samo mediji i crteži koje scena koristi, kao `file://` URL) → `tools/scenes/page.html` u Chrome-u →
   `renderAt(t)` za svaki frejm → `Page.captureScreenshot` (JPEG 95) → ffmpeg `image2pipe` → `shots/scene-<id>.mp4`.
2. **Vrste.** `board.js` (plutana tabla, kartice papir/malter/beleška, pečati, ugalj iz `strokes.json`, konac od čiode do čiode (sa pečata: sa ivice okrenute ka drugom kraju),
   precrt i krug, kamera koja prilazi stavci), `vox.js` (crveno polje sa stranama reči, marker i precrt, isečene figure sa
   zelenom pozadinom koja se skida pri učitavanju, pločice, krugovi mastilom jer je crveno sve ostalo, crteži epizode `episodes/<slug>/scenes/<ime>.js`, blagi zum 2% do reza
   kao na tabli i mapi), `map.js`
   (ekvidistantna projekcija, let kamere sa širinom u logaritmu, slojevi od grubog ka finom, oznake, prave rute i strelice, pepeo,
   citat reč po reč, okvir, potpis medija sa `on_screen`). Zajednički deo je `runtime.js` (`window.AT`: paleta, krive, tekst, linije,
   zrno, vinjeta, potpisi, `keyed`, `hash`).
3. **Provere.** `scene.mjs --check` (bez Chrome-a) staje kad shot traži scenu koje nema, scena nije 3–30 s, `cue` fali ili se
   ponavlja (isto pravilo važi od sada i u `fx.json`), element nema ni `cue` ni `start` ili ima oba, pokret se ne završi 0,25 s pre
   reza (`END_GAP`), medij nema fajl ili poreklo i licencu, crtež ne postoji, ugalj traži slovo kojeg nema u `strokes.json`. `lint`
   preskače prompt, kredite i animaciju za scenu (M1, T2 3–30 s, F1 klip tačne dužine); montaža staje na zastareloj sceni (§5.3/9).
   Ne meri se da li natpis pokriva glavu ili drugu karticu: to se gleda na frejmu izvađenom iz gotovog klipa.
4. **Zašto platno i Chrome.** Scena je čista funkcija vremena: `renderAt(t)` briše platno i crta sve iz `t`, pa isti trenutak daje
   isti frejm bez obzira na redosled (test meri `AT.hash()`). DOM animacije bi zavisile od toka vremena u pregledaču. Stranica
   nosi dnevnik `AT.log` (šta je na ekranu i koliko je odmaklo), pa testovi mere vreme, ne izgled. Chrome se pali sa privremenim
   profilom (`at-scene-*` u TEMP) i `--remote-debugging-port=0`, a port čita iz `DevToolsActivePort` u profilu: nema sudara sa
   Flow profilom ni portom 9333, i sve se gasi u `finally`, i kad render pukne (AGENTS pravilo 31). Klip se piše u `.part.mp4` i
   preimenuje tek na uspehu; izlaz je `yuv420p`, ograničen opseg bt709 (probe su izašle u punom opsegu, schemas §5.13).
5. **Šta faza 1 svesno ne hvata** (spec §3.4): promenjenu sliku u `scenes/media/`, crtež epizode ili kod vrste bez izmene
   `scenes.json`. Tada agent sam pušta `scene.mjs --only <id>`. Pun otisak zavisnosti, `continues` između scena, `flow-images
   --cutouts` i zrno/izranjanje fotografije su faza 2.

### 5.4 Compilation (`compile.mjs`)

`compile.json` navodi `runs` (`episode`, `prefix`, `from`..`to` rečenice, opciono `visual`, `chapter`, `tail`).
Alat gradi montažni `storyboard.json`/`timing.json`/titlove iz delova (rez zvuka na stvarnoj tišini, ne na
alignmentu), povezuje medije (`linkOrCopy`), a **montažu radi običan `assemble.mjs`** — svi delovi dobijaju isti
template bez obzira kad su prvi put sklopljeni. Rekap nastavaka i outro/end kartica otpadaju.

### 5.5 Shortovi (`short.mjs`, `short-edit.mjs`)

Dva tipa u `short/shorts.json`: **rez** (neprekinut komad `final.mp4`, `from`/`to` na granici kadra, `crops` po `shot_id`
kao središte 9:16 prozora, smoothstep klizanje) i **montaža** (`"type": "edit"`: `lines` iz rečenica sa `from`/`before` i `caption` (samo interpunkcija u titlu),
`visuals` sa prozorima `[cx, cy, z]` i opcionim `file`, slikom umesto izvora shota). Samo montaža se renderuje; rez ostaje na vlasniku (YouTube editor). Izlaz 1080×1920, 24 fps,
ugrađeni titlovi, zvuk klipova 10,5%, rez slike 0.08 s pre glasa. Kadrovi se čitaju po ugovoru **montaže**
(`assertAssemblable`: `shot_id`, `source_file`, vremena), ne prikaza: Short je rez iz istih izvora iz kojih `assemble.mjs`
sklapa video, pa radi i nad montažnim storyboardom compilationa, koji nema promptove (3. dec 2026).

### 5.6 Medium (`medium.mjs`)

Medium više ne izdaje API tokene → članak se **piše u pravi editor** kroz CDP, u istom Chrome profilu kao Flow.
Javnost videa se čita iz **RSS feeda kanala** (poslednjih 15); epizoda se prepoznaje po naslovu jedne od 5 opcija iz
`publish.md`. Stanje je u `medium.json` (`drafting → publishing → published | failed`, `attempts`). `--sweep` je jedan prolaz
kroz sve neobjavljene epizode; `--install-task` registruje nedeljni zadatak (pon 21:00, bez prozora); neuspeo članak
se ne ponavlja u nedogled. Placeholderi `{{VIDEO_URL}}` i `{{THUMBNAIL}}` se popunjavaju u trenutku objave.

### 5.7 Flow slike (`flow-images.mjs`, `cdp.mjs`)

Pravi Chrome sa `--remote-debugging-port` i zasebnim profilom (Chrome 136+ ne dozvoljava debug port na podrazumevanom;
Google odbija prijavu u automatizovan pregledač). Klikovi i kucanje idu kroz `Input.*` (isTrusted događaji);
`Runtime.enable` se namerno ne zove. Stanje po shotu: `status`, `prompt_hash`, `images[]` (media ID, naslov, ime). Izmenjen
prompt → shot se ponovo generiše (`planShots`). Slike se ne skidaju (osim `--download`); skidaju se samo konačni videi.

`--thumbnails` (26. nov 2026) vozi isti krug nad `thumbnails.md`: svaki prompt (1A…5B) kao „shot", zaseban projekat
`<SLUG> THUMBNAILS`, imena `thumb1A-k`, stanje `flow/thumbnails.json`, pregled `flow/thumbnails.html` sa kopijom svake
slike na 168×94 px. Ovde se slike **skidaju** podrazumevano (`--no-download` isključuje) i pretvaraju u JPEG 1280×720: izbor je poređenje svih kandidata,
a izabrani ide na YouTube sa diska. Prazan red u promptu je greška parsera (doslovnost u ProseMirror polju).

### 5.8 Statistika kanala (`yt-stats.mjs`, 28. nov 2026)

**Šta meri.** YouTube Data API v3 (javni podaci, API ključ): za svaki javni video naslov, opis, tagove, thumbnail,
trajanje, preglede, lajkove i broj komentara; za kanal pretplatnike i ukupne preglede. Short = video do 180 s (API nema
polje „Short"; dugi videi kanala traju 5–16 min). Ceo snimak kanala košta ~3–5 jedinica od 10.000 dnevno; komentari
1 jedinicu na 100, i skidaju se samo za videe kojima se broj komentara promenio.

**Zašto snimci.** API daje samo današnji zbir, pa se rast (Δ) i pregledi u istoj starosti (d7, d28) dobijaju samo iz
ranije sačuvanih snimaka: pokretati **jednom nedeljno** (ručno, bez Task Schedulera). Interpolacija ide samo između dva
snimka razmaknuta ≤ 7 dana; tačka objave (0 pregleda) nije oslonac, jer su pregledi nagomilani na početku.

**Spoj sa epizodama** (`matchVideos`): `analytics/map.json` → `medium.json` → naslov (episode.json + 5 iz `publish.md`)
→ početak description-a. Nepovezani videi su na dnu `report.md`, sa uputstvom šta upisati u `map.json`.

**Rubrika naspram rezultata.** Spearmanov ρ između ocena iz `docs/ideas.md` (ukupno i M1–M10) i pregleda na dan / d28.
Ispod 15 videa ρ je pretežno šum: rubrika se ne menja zbog njega bez vlasnika (AGENTS §2, faza 01).

**Šta NE meri.** Zadržavanje, izvore saobraćaja i publiku daje YouTube Analytics (§5.9). CTR i impresije thumbnaila
ne daje nijedan od dva API-ja (spisak metrika proveren 28. nov 2026): za njih ostaje CSV izvoz iz YouTube Studija (Advanced mode).

**Kako se pravi API ključ** (jednom, bez billinga i bez kartice):

1. <https://console.cloud.google.com/> → prijava Google nalogom → *Select a project* → *New project* (npr. `animated-tales-stats`).
   Ako konzola traži billing nalog — stani: YouTube Data API ga ne traži.
2. *APIs & Services → Library* → „YouTube Data API v3" → **Enable**.
3. *APIs & Services → Credentials → Create credentials → API key*. Zatim *Edit API key* → *API restrictions* →
   *Restrict key* → samo **YouTube Data API v3** → *Save* (*Application restrictions* ostaje *None*: alat radi iz komandne linije).
4. Ključ u fajl van repoa: `notepad "$env:LOCALAPPDATA\AnimatedTales\yt-api-key.txt"` (PowerShell), nalepi, sačuvaj.
   Može i promenljiva okruženja `YT_API_KEY`. Ključ se nikad ne komituje i ne lepi u chat.
5. `node tools/yt-stats.mjs --check-key` → „ključ radi: Animated Tales — N pretplatnika".

Greške API-ja alat prevodi u uputstvo (neispravan ključ, API nije uključen, ključ ograničen na drugi API, kvota).
Ključ ide u zaglavlje `X-Goog-Api-Key`, ne u URL, pa ga nema u porukama o grešci.

**Uzorak pretrage za M7** (`idea-scan.mjs`, 7. dec 2026). Isti ključ; `search.list` (type=video, order=relevance,
relevanceLanguage=en, regionCode=US, maxResults=25) + `videos.list` + `channels.list` = **102 jedinice po upitu**.
Svaka pretraga ide u `analytics/idea-scan/<GGGG-MM-DDTHHMMSS>-<upit>.json` (tačan upit, parametri, ID-jevi po redu,
brojevi) i **komituje se**: isti rezultat se kasnije ne može ponovo dobiti. Alat ne prepisuje postojeći zapis. Ispis
počinje rečenicom „uzorak: top 25 po relevantnosti, nije cela niša", pa: broj videa > 100k pregleda, medijana top 10,
starost najnovijeg u top 10, udeo kanala > 1M pretplatnika (skriveni brojevi se ne računaju), 5 najsličnijih naslova.
**Bez ocene**: M7 dodeljuje agent po sidrima rubrike. `--idea N` ubacuje naslov ideje N u poređenje i na kraju ispiše
red beleške koji agent prepisuje u karticu u `ideas.md` (alat ne piše u `ideas.md`). Tuđi naslovi se pre ispisa čiste
(`safeLine`: kontrolni znakovi, novi red, dužina).

### 5.9 YouTube Analytics (`yt-stats.mjs --login`, 28. nov 2026)

**Šta čita** (po videu, od dana objave do danas, po pacifičkom vremenu kao i YouTube): pregledi, minuti gledanja,
lajkovi, komentari, deljenja i pretplatnici **po danu** (pa su d1/d7/d28 tačni i za stare videe), **krivu zadržavanja**
(`elapsedVideoTimeRatio` → `audienceWatchRatio`; izveštaj vadi „posle 30 s"), **izvore saobraćaja**
(`insightTrafficSourceType`) i, kad ima pregleda iz pretrage, **reči iz pretrage** (top 25). Za kanal: uzrast/pol i
top 15 zemalja. ~4 upita po videu, 4 u paraleli; greška jednog izveštaja se beleži na dnu `report.md`, a greška
prijave (401/403) prekida čitanje — javni snimak i izveštaj se ipak napišu, izlazni kod je 1.

**Zašto OAuth.** Privatni brojevi traže prijavu vlasnika; API ključ tu ne važi. Dozvola je samo
`yt-analytics.readonly`. Kanal se zadaje ID-jem (`channel==UC…`), ne `MINE`: prijava pogrešnim nalogom daje 403, a ne
tiho čitanje drugog kanala. Prijava je PKCE preko lokalnog servera na `127.0.0.1` (slučajan port); alat link ispisuje,
ne otvara pregledač sam (AGENTS §3/27).

**Kako se povezuje** (jednom; isti Cloud projekat kao ključ, YouTube Analytics API mora biti *Enabled*):

1. *APIs & Services → OAuth consent screen* (u novijoj konzoli **Google Auth Platform**) → *Get started*: App name
   (npr. `Animated Tales Stats`), User support email = tvoj, **Audience: External**, Contact email = tvoj → *Create*.
2. *Audience* → **Publish app** → *In production*. Zašto: u režimu *Testing* Google gasi prijavu posle **7 dana**
   (zvanična dokumentacija), pa bi `--login` morao pred svako nedeljno pokretanje. Verifikacija nije potrebna za
   ličnu upotrebu; cena je ekran „Google hasn't verified this app" pri prijavi. (Ako ostaneš u *Testing*: *Audience →
   Test users → Add users* = tvoj email, i `--login` svake nedelje.)
3. *Data Access → Add or remove scopes* → filtriraj `yt-analytics.readonly` → čekiraj → *Update* → *Save*.
4. *Clients → Create client* → Application type **Desktop app** → ime `yt-stats` → *Create* → **Download JSON** odmah u
   tom prozoru (`client_secret_….json` u Downloads).
5. `node tools/yt-stats.mjs --login` — nađe najnoviji `client_secret_*.json` u Downloads (ili `--client <fajl>`), kopira ga
   u `%LOCALAPPDATA%\AnimatedTales\yt-oauth-client.json` i ispiše link. U pregledaču: nalog → **kanal Animated Tales** (ako
   pita) → *Advanced → Go to … (unsafe)* → čekiraj dozvolu → *Continue*. Tab kaže „Prijava uspela"; refresh token ide u
   `%LOCALAPPDATA%\AnimatedTales\yt-oauth-token.json`, a alat proveri prijavu jednim upitom (pregledi poslednjih 28 dana).
6. Odsad svako `node tools/yt-stats.mjs` čita i Analytics (`--no-analytics` preskače). Prijava traje dok se ne opozove
   (myaccount.google.com/permissions) ili dok se ne koristi 6 meseci.

**„Access blocked: … has not completed the Google verification process" / `Error 403: access_denied`** (desilo se
28. nov 2026, i ranije na drugom kanalu): aplikacija je još u *Testing*, a nalog kanala nije među test korisnicima.
Rešenje: *Audience → Test users → Add users* sa nalogom kanala (`animatedtales1503@gmail.com`), ili korak 2. **Publish app
je zaključan** dok *Branding* nema homepage URL i privacy policy URL (i domen u *Authorized domains*). Stranica postoji od
7. dec 2026 u repou sajta (`public/privacy/index.html`, link „Privacy" u footeru; **objavljuje vlasnik**, posle upisa kontakt
adrese). Posle objave: *Branding* → homepage `https://animatedtales.mihailobuilds.com/`, privacy
`https://animatedtales.mihailobuilds.com/privacy/` (sa kosom crtom, bez preusmerenja), *Authorized domains*
`mihailobuilds.com` (nalog mora biti vlasnik Cloud projekta), **bez logoa** (logo traži verifikaciju brenda) →
*Audience* → **Publish app → In production** → `node tools/yt-stats.mjs --login` jednom i `rclone config reconnect gdrive:`.
Provera: posle ≥ 8 dana `yt-stats.mjs` čita Analytics bez nove prijave. Do tada važi Testing + `--login` jednom nedeljno. Zatim Ctrl+C
na `--login` koji čeka (Google ne vraća grešku alatu, pa bi on čekao 5 minuta) i `--login` ponovo. Ispravno stanje je
ekran „Google hasn't verified this app" sa *Advanced → Go to …*, ne „Access blocked".

Nijedan od ovih fajlova nije u repou, i ne lepe se u chat. Agent ih ne otvara.

### 5.10 Backup medija (`disk.mjs --backup`, 7. dec 2026)

**Zašto.** `episodes/` ima ~21,7 GB, od toga `.cache` 7,4 GB: ~14 GB nezamenljivog medija (klipovi, narracija, slike)
bilo je bez ijedne kopije. Cilj je Google Drive vlasnika (5 TB uz AI Pro), kroz rclone.

**Šta radi.** Po jedan `rclone copy episodes/<slug> <remote>/episodes/<slug>` po folderu (bez sluga: sve epizode +
`assets/`), sa `--backup-dir <remote>/_stare/<pečat>/<folder>`: fajl koji se na Drive-u menja ili prepisuje prvo se
premesti u `_stare/`. **`copy`, nikad `sync`**: brisanje na disku ne briše na Drive-u. Pečat (`GGGG-MM-DDTHHMMSS`, bez
dvotačke zbog Windowsa) je po pokretanju, ne po danu: rclone prepisuje fajl iste putanje i u backup folderu, pa bi drugi
backup istog dana pojeo staru verziju prvog. Izuzeto (sidreno na koren foldera, `/…`): sve iz `CACHE_ALLOW`
(`video.mp4`, `seg`, `ambient.wav`, alat ih pravi ponovo) + `.cache/concat.txt` + `medium/*.png`.

Stanje poslednjeg uspeha po folderu: `%LOCALAPPDATA%\AnimatedTales\backup.json` (`{at, stamp, files, bytes}`), upisuje se
posle svakog foldera; `--report` ga prikazuje kao kolonu „backup". `--dry-run` ne zove rclone: ispisuje komande i
lokalni zbir (7. dec 2026: 25 foldera, 14.652 MB). Slug mora biti postojeća epizoda, a remote ime po rclone gramatici
(ne sme da počne crtom), da nijedan argument ne postane rclone opcija. Remote: `config.json` → `backup.remote`
(`gdrive:AnimatedTales`).

**Kako se povezuje** (vlasnik, jednom, ~10 min):

1. Cloud konzola, isti projekat kao yt-stats: *Enable* **Google Drive API**; *Data Access* → `drive.file` (nije
   osetljiv); *Clients* → Desktop client `rclone` → JSON.
2. `winget install Rclone.Rclone` → `rclone config`: remote `gdrive`, tip `drive`, **sopstveni client_id/secret**
   (deljeni rclone client_id se gasi tokom 2026), scope `drive.file`, prijava nalogom **koji nosi AI Pro (5 TB)**. Dok
   je aplikacija u *Testing*, taj nalog mora biti test korisnik, a prijava traje 7 dana.
3. Posle *Publish app* (§5.9): `rclone config reconnect gdrive:` jednom. `drive.file` vidi samo fajlove koje je napravio
   **isti client_id**: client se bira jednom; nov client ne vidi stari backup.

**Vraćanje:** `rclone copy gdrive:AnimatedTales/episodes/<slug> <folder>/<slug>` → `node tools/assemble.mjs <folder>/<slug>
--dry-run`. Provera kopije: `rclone check --one-way episodes/<slug> gdrive:AnimatedTales/episodes/<slug>` (uz iste
`--exclude`). Ni vraćanje ni `_stare/` nisu provereni na pravom Drive-u (rclone nije instaliran, 7. dec 2026).

### 5.11 Prevodi naslova, opisa i titlova (`localize.mjs`, 7. dec 2026; Claude agenti od 11. dec 2026)

**Jezici** es, pt, hi (odluka vlasnika, 6. dec 2026). YouTube kod `pt` je „Portuguese", a `pt-PT` je zaseban, pa se `pt`
piše kao brazilski portugalski.

**Ko prevodi.** Claude agenti u Claude Code-u: glavni agent i tri subagenta (alat `Agent`), po jedan za jezik. Odluka
vlasnika od 11. dec 2026: do tada je prevodio besplatan Gemini API ključ, ali je na greek-gods-compilation prošao tek iz
šestog pokušaja posle 14 neuspelih. Besplatan nivo je često vraćao HTTP 503, jer prednost imaju plaćeni korisnici,
ponekad i neispravan JSON, a rečnik imena mu je odlutao od sopstvenog prevoda. Gemini ključ je obrisan i Gemini se više
ne koristi. Na pretplati prevod ne košta novac, troši samo limit: procena je ~10–15 hiljada izlaznih tokena za epizodu
od 5–8 minuta i ~25–35 hiljada za compilation od 16 minuta, plus hladan start svakog subagenta.

**Tok uz publish paket** (od 25. dec 2026; agent ga vodi sam, bez posebnog zahteva). Opis i titlovi ne zavise od
izbora naslova, pa se prevode odmah, zajedno sa svim naslovima iz TITLE OPTIONS. Koraci su isti kao niže, sa
`--title all` umesto `--title N`; nacrti su u `.cache/localize-all/`, a `--import` piše `localize/pack.json` i titlove.
Kad vlasnik izabere naslov, `--title N --pick` iz paketa pravi `localize/meta.json`, koji čita `yt-publish`; novog prevoda
nema, i izbor sme da se promeni.

- Paket zastareva samo kad se promeni opis ili `subtitles.srt`. Pin komentar, plejliste i redosled naslova ga ne diraju,
  ali posle svake izmene `publish.md` treba ponoviti `--pick`, jer `meta.json` pamti otisak celog fajla.
- Vlasnik izmenio tekst naslova (la-navidad: dodato „- La Navidad"): upiši ga u `publish.md`, pa `--title all --prepare`.
  Nacrti ostaju, pada samo taj naslov: dopuni `titles_en` i prevode u `text.json`, a `back.titles.N` u tri
  `cues.<lang>.json` neka upiše jedan subagent koji nije prevodio; zatim `--import` i `--pick`.

**Tok za jedan naslov** (epizode bez paketa, kad je naslov već izabran):

1. `node tools/localize.mjs episodes/<slug> --title N --prepare` → `episodes/<slug>/.cache/localize/task-text.md`.
2. Glavni agent napravi **rečnik imena** i prevede naslov i opis na sva tri jezika → `text.json`
   (`--check text` dok ne prođe). Rečnik pravi jedan agent, da sva tri jezika imaju ista imena.
3. Ponovo `--prepare` → `task-es.md`, `task-pt.md`, `task-hi.md` sa gotovim rečnikom.
4. **Tri subagenta paralelno**, svaki sa uputstvom „pročitaj `task-<lang>.md` i uradi zadatak". Subagent prevodi titlove
   kao niz `{i, text}` (vremena se ne šalju, vraćaju se iz originala) i radi **povratni prevod** naslova i opisa svog
   jezika na engleski. Povratni prevod tako radi neko ko nije prevodio, pa je nezavisna provera smisla. Subagent sam
   proveri svoj fajl (`--check <lang>`) i javi samo rezultat provere i greške koje je povratni prevod otkrio.
5. `node tools/localize.mjs episodes/<slug> --title N --import` → sve provere, pa upis u `localize/`. Kad ijedan deo
   fali ili padne, ništa se ne upisuje, a ponavlja se samo taj deo.
6. Glavni agent pročita povratni prevod sva tri opisa. Kad nađe grešku u smislu, ispravlja `text.json` i ponavlja
   korake 3–5.

**Provere** (BLOCKING za alat): isti broj i indeksi titlova, bez praznih; granice YouTube-a (naslov 100 znakova, opis
**5000 bajtova** zajedno sa hashtagovima koje `yt-publish` dodaje i prevodu — hindi je 3 bajta po slovu, tagovi 500);
iste `m:ss` linije chaptera; rečnik dosledan; svaki broj
zapisan ciframa u originalu postoji u prevodu po vrednosti (9,860 = 9.860 = 9 860; devanagari cifre se svode na 0–9);
model upisan; povratni prevod postoji. Smisao rečenice alat ne proverava: to je povratni prevod, za agenta i vlasnika.
Zadaci nose i dva pravila iz grešaka Gemini prevoda (10. dec 2026): ime se prevodi kao ime, a ne kao slična reč
(hindi „ओलंपिक" = Olimpijske igre umesto Olimpa), i jednostavne reči umesto idioma (pt „tirar a sorte grande" = dobiti
glavni zgoditak).

**Šta zadaci nose:** samo izabrani naslov, opis (bez hashtagova) i tekst titlova. Prevodiocu ne trebaju skripta ni
research, jer tekst titlova već nosi sve što se kaže.

**Izlaz:** `localize/pack.json` (svi naslovi, samo uz `--title all`; schemas §7.2) i `localize/meta.json` (`source_hash`, `model`, `prompt_version` (2 = Claude agenti), `title_n`, `title_en`,
`glossary`, `langs`) + `localize/subtitles.<lang>.srt` (najviše 42 znaka u redu), komituju se. Nacrti i zadaci u
`.cache/localize/` se ne komituju. `source_hash` je sha256 nad naslovom N, `publish.md` i `subtitles.srt` (CRLF → LF):
kad se ijedno promeni, prevod je zastareo i `yt-publish` odbija upis. `--prepare` posle promene izvora briše stare
nacrte, jer su prevod nečeg drugog. Svež prevod se ne pravi ponovo bez `--force`.

### 5.12 YouTube upload i dopuna (`yt-publish.mjs`, 7. dec 2026)

**Zašto sad.** Google je 2. nov 2026 ukinuo zaključavanje uploada iz neverifikovanog projekta na „privatno" (YouTube
revision history), a vlasnik je 6. dec 2026 odobrio automatski upload uz AI oznaku *Yes*.

**Nov video** (`episodes/<slug> --title N --thumb <putanja> [--at <ISO>]`): resumable upload u delovima od 8 MiB;
sesija se čuva u `.cache/upload.json` i ponovno pokretanje nastavlja od bajta koji je server potvrdio (adresa sesije
mora biti tačno YouTube upload videa, inače se odbacuje). Video ide **privatan** (javnim ga čini samo vlasnik: u Studiju
ili zakazano kroz `--at`), sa `containsSyntheticMedia: true` i `selfDeclaredMadeForKids: false` (`madeForKids` je samo za
čitanje). Opis = DESCRIPTION iz `publish.md` sa chapterima + hashtagovi; tagovi = hashtagovi + `protagonists`. AI oznaka
se potvrđuje **samo iz odgovora na insert** (`videos.list` je ne vraća); bez nje `youtube.json` nosi `ai_disclosure:
null` i alat kaže da se proveri u Studiju. Posle upload-a ide isti put kao dopuna. Kada je istekla sesija, a na kanalu je
video istog naslova iz poslednja 24 h, alat staje (moguć dupli upload). `youtube.json` sa `video_id` odbija drugi upload
bez `--new-upload`.

**Dopuna postojećeg videa** (`--video <ID>`): lokalizacije es/pt/hi (naslov i opis), titlovi en/es/pt/hi, plejliste iz
`PLAYLISTS:` u `publish.md` (stavka bez ID-ja se preskače uz poruku), thumbnail kad je dat `--thumb`. Naslov, opis,
tagovi i `status` se **ne menjaju**; `status` se uopšte ne šalje.

**Zamka `videos.update`:** svako postojeće polje poslatog dela (`part`) koje se ne pošalje — briše se (opis, tagovi…).
Zato se snippet gradi po allowlisti `YT_SNIPPET_WRITABLE` (contract.mjs) iz odgovora `videos.list`, nikad kao kopija
odgovora; jedina namerna izmena je `defaultLanguage: en` kad fali (bez nje YouTube odbija lokalizacije). Lokalizacije se
čitaju, spajaju i pišu: tuđi jezik (npr. ručno dodat `de`) ostaje.

**Ponavljanje je bezbedno**, jer je YouTube izvor istine: titl istog jezika sa istim sha se preskače, drugi sadržaj ide
kroz `captions.update`, a dva standard traka istog jezika zaustavljaju alat (višak se briše u Studiju); `en` se poklapa
i sa `en-*`. Plejlista se gleda kroz `playlistItems.list`, thumbnail po sha. Sva čitanja i svi stopovi (živi naslov ≠
preveden naslov, zastareo prevod, chapteri, granice) dolaze **pre prvog upisa**; `youtube.json` se piše posle svakog
koraka. **Alat nema nijednu putanju za brisanje.** `--dry-run` čita i ispisuje plan sa povratnim prevodom, bez upisa.

**Prijava** (vlasnik, jednom): *Data Access* → dodati `youtube.force-ssl` (titlovi traže baš nju) → `node
tools/yt-publish.mjs --login` → token `%LOCALAPPDATA%\AnimatedTales\yt-publish-token.json`, odvojen od tokena za
statistiku, koji ostaje samo za čitanje; isti OAuth klijent. `--inspect <ID poslednjeg videa>` ispiše `categoryId`,
`license`, `embeddable`, `publicStatsViewable` za blok `"youtube"` u `config.json`; bez tog bloka nov upload staje.

**Ko pokreće:** vlasnik, ili agent na izričit zahtev za tu epizodu (AGENTS §3, „Ne objavljuj ništa spolja"). Naslov (`--title N`) i thumbnail bira
vlasnik. Kvotu (10.000 jedinica dnevno) najviše troše upload i četiri titla; tačne cene su u YouTube quota calculator-u
i nisu izmerene na nalogu (7. dec 2026).

### 5.13 Bot za komentare (`yt-reply.mjs`, `.github/workflows/yt-bot.yml`, 10. dec 2026)

**Šta radi.** Dva puta dnevno (02:17 i 14:17 UTC, GitHub Actions; GitHub ume da zakasni satima ili da ispusti termin, pa je drugi
dodat 12. dec 2026) odgovara na nove komentare glavnog kanala sa naloga „Animated
Tales Bot", samo kad zna: **a** pitanje o priči iz epizode, **b** opšte pitanje iz FAQ-a, **c** zahtev za temu, **d**
pohvala ili prijateljska reakcija na priču („nisam znao za ovo"; bez činjenica u odgovoru; vlasnik, 27. dec 2026). Sve ostalo je tišina. Spec: `docs/superpowers/specs/2026-12-09-yt-comment-bot.md`; ugovor: `schemas.md` §8.

**Tok posla:**
1. Stanje `bot/state.json` sa grane `bot-state` (kad grane nema, prazno stanje).
2. `--fetch`: niti iz prozora (`commentThreads.list`, do 5 stranica), dopuna niti kojoj fali deo odgovora
   (`comments.list`), naslov i opis videa (`videos.list`). Filteri idu redom vreme → autor (glavni kanal, bot) → obrađen →
   odgovoreno → zatvoreno. Epizodu videa bot prepoznaje sam (schemas §8.1): `bot/videos.json` → `youtube.json` →
   naslov → početak opisa → udeo reči (bez reči koje ne nose temu; video sa „Part N" samo prema naslovima istog dela).
   Spisak epizoda pravi iz liste otpremanja kanala (`playlistItems`, samo javni i emitovani dugi videi), sa glavnim
   likovima prepoznate epizode (`episode.json` `protagonists`) koje naslov ne imenuje. Spisak pokazuje šta kanal ima,
   nikad šta nema: bot ne tvrdi da video o temi ne postoji, nego temu koje nema na spisku vodi kao predlog (c).
   Epizoda sa neispravnim JSON-om se preskače uz red u logu. Izlaz je `bot/run/`: `inbox.json`, `episodes.md`, `kb/<slug>.md` (opis iz `publish.md`,
   beleška za gledaoce iz `viewer-notes.md`, narracija iz
   `script.md` ili `timing.json`, `research.md`, `claims.json`), `meta.json` i HMAC pečat `seal.json`.
3. `claude -p` radi u zasebnom privremenom folderu u kome su samo `bot/rules.md`, `bot/faq.md`, inbox, spisak
   epizoda i baza, pa piše `outbox.json`. Kad je inbox prazan, korak se preskače. Model je zadat punim imenom
   (`--model claude-opus-5-5`, 12. dec 2026): na istom komentaru o 12 bogova Sonnet je u lokalnoj probi ćutao, a Opus
   odgovarao. Nov model ide ručno, kroz suvi prolaz, kao i nova verzija CLI-ja.
4. `--post`: proverava pečat i ugovor outbox-a, pa svaki odgovor kroz `checkReply`. Uslovi: kategorija a–d, dužina
   (a/b do 400, c/d do 200 znakova), bez linka, `@` i niza nalik tokenu; za a i b citat od 20+ znakova doslovno iz baze
   tog videa (a) ili iz `bot/faq.md` ili `bot/run/episodes.md` (b). Kod dodaje potpis i objavljuje (`comments.insert`), najviše 20 po prolazu.
5. Novo stanje ide na `bot-state`, osim u suvom hodu.

**Prozor.** Počinje od `last_ok_started_at` poslednjeg potpuno uspešnog prolaza. Bez stanja je 24 h, a nikad više od 72 h.
`--window-hours N` zamenjuje oba pravila. Prolaz u kome je neka objava pala ili je dostignut plafon od 20 ne pomera
prozor. Od duplih odgovora čuva `done`, poslednjih 1.000 ID-jeva sa `posted`.

**Šifre odbijanja** (u logu samo zbirno, nikad po komentaru): `nepoznat-id`, `odluka`, `kategorija`, `bez-sluga`,
`duzina`, `tajna`, `link`, `pominjanje`, `nema-videa` (odgovor tvrdi da kanal nema video o temi, rules.md pravilo 12:
c i d fail-closed — rečenica sa negacijom i rečju video/epizoda/Short/kanal ili glagolom „obraditi/napraviti", ili
koja počinje golim „ne" ili kaže „još ne", na en/es/pt/hi; a i b samo izričit oblik („nema videa o …", „there is no …
episode", „the channel has not covered …"), da odgovor o priči i FAQ ne padnu; drugi jezici nemaju proveru u kodu;
12. dec 2026), `bez-citata`, `citat-nije-u-bazi`.

**Tajne i granice:**
- `YT_BOT_CLIENT_ID`, `YT_BOT_CLIENT_SECRET` i `YT_BOT_REFRESH_TOKEN` dobijaju samo koraci `--fetch` i `--post`.
- `CLAUDE_CODE_OAUTH_TOKEN` dobija samo Claude korak, a `GITHUB_TOKEN` samo push stanja.
- Claude ne vidi YouTube tajne ni ostatak repoa: nema shell, mrežu ni Edit, a piše samo `bot/run/outbox.json`.
- Inbox, spisak epizoda i bazu Claude ne može neprimećeno da promeni: ključ pečata je refresh token bota.
- Token bota ide samo na `commentThreads`, `comments`, `channels`, `videos` i `playlistItems` (`YT_ENDPOINTS`).
- Javni log nosi zbirne brojeve, ID i naslov neprepoznatog videa (javni podaci), imena modela i broj odluka po
  kategoriji (`odluke: a 1, ćutanje other 2`), nikad autora ni tekst komentara; Claude-ov tekst ostaje u
  `$RUNNER_TEMP` i ne ispisuje se.

**Trošak.** Po prolazu najviše oko 1.015 jedinica od 10.000 dnevnih, koje dele i `yt-stats` i `yt-publish`:
- `commentThreads.list`: 1 jedinica po stranici, najviše 5;
- dopuna niti: 1 jedinica;
- `videos.list`: 1 jedinica na 50 ID-jeva;
- spisak epizoda: `playlistItems.list` i `videos.list`, oko 3 jedinice;
- `comments.insert`: 50 jedinica po odgovoru.

Claude se poziva najviše jednom po prolazu, i to kad ima komentara, iz Pro pretplate.

**Ručno:**
- Lokalno: `node tools/yt-reply.mjs --fetch [--window-hours N]`. Zatim agent u sesiji prati `bot/rules.md` i piše
  `bot/run/outbox.json`, pa `node tools/yt-reply.mjs --post --dry-run`. Ništa se ne objavljuje i stanje se ne piše.
- U Actions: `gh workflow run yt-bot.yml -f dry_run=true -f window_hours=48`.
- Prijava (vlasnik, jednom): `node tools/yt-reply.mjs --login` bot nalogom. Token ide u
  `%LOCALAPPDATA%\AnimatedTales\yt-bot-token.json`, a `--login` odbija token glavnog kanala.
- Tajna (vlasnik): `node tools/yt-reply.mjs --export-token | gh secret set YT_BOT_REFRESH_TOKEN`; alat piše samo u pipe.

**Nova epizoda** (11. dec 2026). Bot zna o videu kroz fajlove epizode na `main`, a nov video i Short prepoznaje sam.
Zato se publish završava sa `node tools/yt-reply.mjs --check episodes/<slug>`, pa commit i push na `main`, pa ponovo
`--check` (AGENTS §4). `--check` je lokalan i bez mreže: ispisuje naslove po kojima bot prepoznaje video i svaki Short
i šta fali u bazi znanja. BLOCKING (izlaz 1): nijedan naslov za prepoznavanje, ili fajlovi koje bot čita nisu
komitovani i isti kao na `origin/main`. Pre pusha je drugi BLOCKING očekivan; BLOCKING 0 dolazi tek posle pusha.
ADVISORY: nema `research.md`, nema `viewer-notes.md`, nema `short/shorts.md`. Glavne likove za spisak epizoda bot uzima iz `episode.json`
`protagonists`, koje `publish.mjs` već traži. Spisak epizoda se ne piše pri publishu: bot
uzima samo ono što je javno, pa ne najavljuje video čija je objava odložena. Kad noćni log javi `neprepoznat video`,
ID ide u `bot/videos.json` kao izuzetak. Neprepoznat video dobija samo b, c ili d.

## 6. Sistem provera

### 6.1 BLOCKING (obara exit code)

| ID | Šta proverava | Prag |
|---|---|---|
| **M1** | `render_mode` / `still_motion` / `ingredient_image` dosledni (izveštaj ga stavlja prvog) | — |
| **T1** | pokrivenost tajmlajna: gapovi, preklapanja, `Σuse_len` vs `narration_duration` | ±0.2 s |
| **T2** | `use_len` granice (+ `use_in = 0` na still) | clip 3.0–15.0 s · still 2.5–9.0 s |
| **T3** | `motion_budget` prisutan kad `use_len < 9.0`; null na still | — |
| **T4** | `gen_len` ∈ `GEN_TIERS`, ≥ `use_len`, ista brojka u promptu; null na still | cela sekunda 3–15 |
| **S1** | zabranjene prostorne fraze bez screen-position klauzule | — |
| **S2** | obavezni blokovi: `CAMERA`, `FRAME LAYOUT`, `FACING`, `SCREEN DIRECTION`, `NOT IN FRAME` (+ `SUBJECT`, `DETAIL` na shemi 2) | — |
| **S3** | reči koje impliciraju rez u klipu (`then`, `later`, `cuts to`, `meanwhile`…) | — |
| **S4** | blok `SCALE` kad shot nosi `scale_critical` entitet (shema 2) | — |
| **S5** | PRIMARY lock u `SUBJECT`, ≤ 3 locka, `visual_priority` 3–5 stavki | — |
| **P1** | dužina image prompta | shema 1: 90–160 · shema 2 i end kartica: 90–1200 |
| **P2** | dužina animation prompta | 60–600 · 60–900 kad `gen_len` > 10 s · null na still |
| **C1** | `locked_description` doslovno (`normalize`) u `image_prompt` svakog shota gde lik učestvuje | — |
| **F1** | izvor postoji i traje ≥ `use_out` (`probe()`); still: slika se čita | `--no-media` preskače |

### 6.2 ADVISORY (meri, ne obara)

`R1` pravilo razlike (6 osa) · `R2` miks tipova · `R3` uređaji · `R4` n-gram > 12 reči (uz tri izuzeća: `locked_description`,
style string, fiksne `PRESERVE`/`FORBID`) · `R5` prekratak prompt (image < 360, anim < 150/200) · `R6` `SCREEN DIRECTION`
negacijom · `R7` `still_motion` ≠ `camera_motion` · `R8` **cena** (klip > 10 s, višak `gen_len`) · `R9` dvosmislena reč (`or`, `either`, `/`) · `R10` glagol pokreta koji model čita doslovno (gomila koja `rises`, `climbs along`) · `R11` pogled preko dubine (`near-camera` ↔ `medium`) · `C2` multi-visual klipovi
(danas uvek 0 — šablon nema multi-visual oblik).

## 7. Konfiguracija

`tools/config.json`:

| Ključ | Vrednost | Značenje |
|---|---|---|
| `ffmpegPath` | apsolutna putanja do `ffmpeg-win-x86_64-v7.1.exe` | vezano za mašinu (vidi known_issues) |
| `fps` | 24 | kvantizacija svih vremena shota |
| `minShot` / `targetShot` / `maxShot` | 3 / 8 / 10 | planer reza |
| `disk.published` | spisak slugova | epizode čiji se `.cache` sme čistiti |
| `backup.remote` | `gdrive:AnimatedTales` | rclone remote i folder za `disk.mjs --backup` (§5.10) |
| `youtube` | `categoryId`, `license`, `embeddable`, `publicStatsViewable` (+ `selfDeclaredMadeForKids: false`) | podrazumevane vrednosti novog upload-a; upisuje se iz `yt-publish.mjs --inspect` (§5.12) |

Cene i dužine generisanja žive u kodu (`contract.mjs`: `GEN_TIERS` = 3…15 s, `GEN_COST` = 3 kr/s do 10 s, 6 kr/s iznad),
ne u konfigu — da bi ih lint i čeklista čitali iz iste definicije.

## 8. Test strategija

- **Jedinični testovi** (`node --test "tests/*.test.mjs"`): čiste funkcije bez ffmpeg-a; CLI sa pravim fajlovima samo gde mora.
- **Izvršni ugovor** (`node tests/check-fixtures.mjs`): svaka invarijanta iz `schemas.md` i svaka BLOCKING provera nad `tests/fixtures/`
  — `good-episode`, `bad-episode`, `linked-episode`, `repetitive-episode`, `still-episode` (+ `storyboard.sample.json`).
- **Fixture klipovi su u gitu** (16×16 testsrc, ~14 KB; slike 64×36) — izuzetak u `.gitignore`, jer F1 bez njih ne može da se pusti.
- **Audio tagovi**: `audio-tags.test.mjs` skenira sve `script.md` u `episodes/` (zabranjen `[sighs]`, i u HTML komentarima).
- **Fixture marathon** (`tests/make-marathon-storyboard.mjs`) deterministički gradi sintetički storyboard legacy epizode.
- Pravilo: svaka izmena ugovora menja `contract.mjs` + `schemas.md` + fixture u istoj izmeni.

## 9. Arhitekturne odluke (sažetak ADR-a)

Pun tekst je u `schemas.md` §5 i `plan/00-INDEX.md`; ovde samo odluka → razlog.

| Odluka | Razlog | Izvor |
|---|---|---|
| **Timeline-first** | nijedan kadar ne sme da „pojede" tuđe vreme; zbir = narracija ±0.2 s | README, C04 |
| **Skripta se zamrzava posle narracije** | izmena teksta poništava `narration.mp3` i `timing.json` i ruši sve nizvodno | `at-storyboard` |
| **`ffprobe` ne postoji → `probe()` parsira stderr** | `imageio_ffmpeg` isporučuje samo ffmpeg | INDEX #1 |
| **Git bez medija** | 1.7 GB, uglavnom mp4 | INDEX #3, `.gitignore` |
| **Dve ose vremena** (`t_in/t_out` vs `use_in/use_out`) | bez `t_in` se gap ne vidi | schemas §3.3 |
| **Shema 2** (plafon 160 → 280 → 360 → 720; PRIMARY/SECONDARY lock; `SCALE`; `visual_priority`) | plafon je brisao sadržaj; shema 1 ostaje validna | INDEX #24, §3.3.1 |
| **`render_mode: "still"`** | slika je besplatna, klip nije; zatvoren enum umesto izvođenja iz `camera_motion` | spec 2026-09-09, §5.13 |
| **`perspective`, nikad `zoompan`** | `zoompan` seče celim pikselima pa trza | `assemble.mjs` |
| **End kartica = rekapitulacija cele priče, poslednji shot** | CTA se vidi dok se čuje | §5.8, `prompt-templates.md` |
| **Prompt se piše prema `gen_len`, ne `use_len`** | prorezi do kraja generisanja; nikad „hold" | T4, `prompt-templates.md` „Pravila proreza" |
| **Pomera se plafon, ne proza** (P1/P2/R5) | preciznost pre kratkoće (12 prestola, `SCALE`) | §3.3.1 |
| **Hard reset klipova** | kontinuitet kroz `locked_description`, ne kroz `extend` | channel-bible §4 |
| **Omni 1.2 Flash: 3–15 s, 3/6 kr/s** (21. nov) | planer ostaje na 10 s; 11–15 s je izuzetak (R8) | §5.14 |
| **Medium kroz editor, ne API** | tokeni se više ne izdaju | `docs/medium.md` |
| **Compilation je rez, ne novo generisanje** | nula kredita; isti template kroz `assemble.mjs` | series §8 |
| **ADVISORY ne obara** | šumni linter se uči da se ignoriše; kvote tek posle 3 epizode podataka | C07 |
| **`videos.update` po allowlisti, `status` nikad u dopuni** | neposlato polje poslatog dela se briše | §5.12, schemas §7.3 |
| **Prevode Claude agenti, ne spoljni API** (od 11. dec 2026) | besplatan Gemini je bio nepouzdan (503, rečnik); povratni prevod radi subagent koji nije prevodio | §5.11 |
| **Backup = `rclone copy` + `_stare/<pečat>/`** (nikad `sync`) | greška na disku ne sme da obriše kopiju | §5.10 |

## 10. Kako se proširuje

| Zadatak | Koraci |
|---|---|
| **Nova provera lintera** | pravilo u `lint.mjs` + rečnik/prag u `contract.mjs` + red u `schemas.md` §4 + fixture u `tests/fixtures/` + test; BLOCKING samo ako je merljivo sa jednoznačnim da/ne |
| **Novo polje u storyboard-u** | `schemas.md` + `contract.mjs` + `check-fixtures.mjs`; opciono sa podrazumevanom vrednošću (stari fajlovi ostaju validni), `schema_version` raste samo kad se ugovor probija |
| **Novi alat** | čist modul + CLI na dnu, `--help`, test u `tests/<alat>.test.mjs`, red u README tabeli i ovde |
| **Nova epizoda** | folder `episodes/<slug>/` → `episode.json` (slug, title, protagonists, lockovi) → faze 03→08 → publish komplet → sajt |
| **Promena cenovnika/modela** | `GEN_TIERS`/`GEN_COST` u `contract.mjs`, `google-ai-plus.md` §2, `channel-bible.md` §2, `schemas.md` §5.14; nijedan alat ne hardkoduje cenu |
