---
name: at-storyboard
description: Use when turning a finished script.md + narration.mp3 into storyboard.json for an Animated Tales episode - stage 05-06. Covers forced alignment, the beat plan checkpoint, shot slicing, and writing the image/animation prompt pairs. Do NOT use for QA of an existing storyboard (that is at-qa) or for assembly (at-assemble).
---

# at-storyboard — stage 05–06

Od `script.md` + `narration.mp3` do `storyboard.json`. Ti donosiš kreativne odluke;
vremena dolaze iz alata i ne diraju se rukom.

**Pre ove faze je `at-script`.** Skripta je pre snimanja prošla proveru činjenica
(`claims.json`, `factcheck.mjs` BLOCKING 0, pregled smisla). Kad nova epizoda nema `claims.json`,
javi to vlasniku jednom rečenicom i nastavi; skriptu ne menjaš (pravilo ispod).

## Pravilo koje je iznad svih ostalih

> **Skripta je zamrznuta posle renderovanja narracije.**

Kad naiđeš na beat koji se teško vizualizuje, prirodni poriv je da prepraviš rečenicu.
Nemoj. `narration.mp3` je već renderovan iz te rečenice, a `timing.json` je izmeren nad tim
fajlom. Izmena teksta poništava oba i ruši ceo tajmlajn nizvodno — svaki `t_in`, svaki
`use_len`, svaki rez u montaži.

**Vizuelni problemi se rešavaju vizuelno**: drugim uređajem iz
`docs/reference/visual-devices.md`, drugim grupisanjem rečenica u beatove, drugim kadrom.
Izmena `script.md`-a je svesno vraćanje na početak lanca (novi ElevenLabs render, novi
`align.mjs`), a ne sitna popravka. Ako zaista treba — reci to korisniku i stani, ne uradi
sam.

Iz istog razloga alat ne dozvoljava da beat mapa nosi svoj tekst narracije:
`beatplan.mjs` uvek izvodi `narration_says` iz `timing.json`-a.

**Tagovi u zagradama nisu narracija.** `script.md` nosi ElevenLabs audio tagove
(`[thoughtful]`, `[chuckles]`, `[short pause]`) — režijske napomene glasu koje se ne
izgovaraju. `align.mjs` ih skida, pa ih `timing.json` nema. Kad citiraš skriptu (npr. u
`notes.md` ili u promptu), citiraj izgovoreni tekst bez tagova, a tagove ne diraj: oni su
deo zamrznute skripte. Ako `align.mjs` stane na zabranjen tag, to je greška skripte, ne alata —
reci korisniku, ne uklanjaj ga sam (to traži novi render narracije).

## Tok

Šest koraka. Checkpoint na trećem je jedino mesto gde se staje.

### 1. Alignment

Naracija snimljena u delovima (`narrationPart2.mp3`… u folderu) se prvo spaja:
`node tools/join-narration.mjs episodes/<slug>`.

```
node tools/align.mjs episodes/<slug>
```

Piše `episodes/<slug>/timing.json`. Izlaz javlja trajanje, broj rečenica, broj gapova >1.5s,
broj rečenica ispod `confidence 0.85`, procenat poklapanja tokena i `outro_start`.

Pročitaj taj red pre nego što nastaviš:

| Signal | Šta znači | Šta radiš |
|---|---|---|
| gapovi >1.5s | tišina u narraciji | proveri da nije greška u renderu narracije |
| mnogo rečenica ispod 0.85 | ASR nesiguran | rerun sa `--model medium.en` |
| `⚠ … rečenica koje whisper nije čuo` | vreme je **interpolirano**, ne izmereno | pogledaj te rečenice pojedinačno |
| `outro_start null` | skripta nema `## OUTRO` | end card u montaži nema odakle da krene — javi korisniku |

Opcije: `--model <small.en|medium.en>` · `--force` (ignoriši keš) · `--asr-only` ·
`--asr-script` (legacy epizode bez `script.md`).

Ako epizoda već ima `publish.md` ili `subtitles.srt`, novi `timing.json` ih čini zastarelim.
Pusti `node tools/publish.mjs episodes/<slug>` i prepravi chaptere po novoj listi rečenica.

### 2. Beat plan

Grupiši rečenice iz `timing.json`-a u beatove. Beat je **jedinica kreativne odluke**: jedna
misao, jedna lokacija, jedan vizuelni potez. Trajanje beata je zbir njegovih rečenica i
ispada tačno iz izmerenih vremena — ne procenjuje se.

Zapiši mapu u `episodes/<slug>/beats.json`:

```json
[
  { "beat_id": "B01",
    "sentences": ["S01", "S02"],
    "device": "animated-map",
    "viewer_sees": "ANIMATED MAP — granice se šire, trgovačke rute se iscrtavaju",
    "tags": { "location": "via-flaminia", "time_light": "dawn-overcast" } }
]
```

- `sentences` mora da pokrije **sve** rečenice iz `timing.json`, svaku tačno jednom, u
  redosledu (invarijanta 4). Alat javlja `beat-coverage` kad ne pokriva.
- `beat_id` sme da izostane i tada se izvodi iz redosleda; kad stoji, mora da bude `B01…Bnn`
  bez rupa.
- `device` je slug iz kataloga u `docs/reference/visual-devices.md`, ili `null` kad je beat
  konkretan i ilustruje se doslovno. Uređaj je **obavezan** kad je narracija apstraktna ili
  zbirna — prosperitet, decenije, trgovina, rast, opadanje, sistem, poređenje.
- `viewer_sees` je ono što se **vidi**. Kod apstraktnih beatova ne sme da bude preslikavanje
  imenica iz narracije.
- `tags` je opcion i gazi samo navedene ose. `location` i `time_light` su po pravilu
  osobine beata, ne pojedinačnog shota, pa ih je najjeftinije postaviti ovde.
- `scene` (dokumentarac, od 22. dec 2026) je ime scene (`mala-slova-crtice`) koju crta
  `tools/scene.mjs`. **Scena = ceo beat**: beat sa `scene` postaje tačno jedan shot koji se ne
  seče, a traje od 3 do 30 s. Druga dužina znači drugo grupisanje rečenica, nikad ubrzavanje
  (`scene-length` u checkpointu). Ime se ne ponavlja u dva beata. Checkpoint ispisuje
  `→ scena <ime>` i red `scene: <n> · <zbir>s · <udeo>% narracije` — udeo vidi i vlasnik.

`narration_says` **ne pišeš** — izvodi se iz `timing.json`-a.

**Prvih 30 sekundi: nov kadar na 3–5 s** (vlasnik, 28. dec 2026). Splitter cilja 8 s (5 s uz
`--still`), pa se brži početak dobija grupisanjem: do 00:30 beat nosi jednu kratku rečenicu ili
dve vrlo kratke. Rečenica duža od 5 s ostaje ceo kadar; ne seče se usred reči zbog ovog pravila i
skripta se ne menja. U checkpointu navedi koliko kadrova pada u prvih 30 s i koji su duži od 5 s.
Razlog: u proseku 79% gledalaca je tu u 10. sekundi, a 54% u 30. Veza sa dužinom kadra je
pretpostavka koja se proverava, ne izmeren uzrok.

### 3. ⏸ CHECKPOINT — podrazumevano uključen

```
node tools/beatplan.mjs episodes/<slug> --beats episodes/<slug>/beats.json
```

Bez `--write` alat ne dodiruje disk. Ispiši izlaz korisniku **doslovno** i sačekaj odobrenje.

```
B03  [00:41.2–01:04.6]  23.4s  → 3 shota
     NARRATION SAYS: "Under Caesar, Rome prospered as never before…"
     VIEWER SEES:    ANIMATED MAP — granice se šire, trgovačke rute se iscrtavaju,
                     luke se množe duž obale
```

Ispod plana dolaze zbirni redovi (broj beatova i shotova, prosečan `use_len`, udeo u
ciljnom opsegu 7–9s, upotrebljeni uređaji) i upozorenja splittera.

**Zašto se staje baš ovde.** Beat plan je pravo usko grlo sistema, ne linter. Sve nizvodno
se izvodi iz grupisanja rečenica. Ako je grupisanje pogrešno, matematika je savršena a video
je i dalje loš — i to se otkriva tek posle 30 napisanih promptova. Korisnik odobrava ili
prepravlja za ~2 minuta, **i tek onda se piše ijedan prompt.**

Kad je skil pozvan sa `--no-review` (argument **skila**, ne alata), preskoči pauzu i idi
pravo na korak 4. Nijedan drugi razlog ne preskače checkpoint.

Upozorenja splittera su **podaci, ne prekršaji sheme** — storyboard sa rezom unutar rečenice
i dalje prolazi BLOCKING:

| Kod | Šta znači |
|---|---|
| `intra-sentence-cut` | rez pada na granicu reči jer nijedna podela po rečenicama ne staje u 3–10s |
| `blind-cut` | za tu rečenicu nema vremena po rečima; tačka reza je pogođena, ne izmerena — proveri je |
| `forced-split` | jednaka podela bez obzira na granice |
| `beat-coverage` | mapa ne pokriva sve rečenice tačno jednom i u redosledu |
| `tail-absorbed` | rep tišine posle poslednje rečenice pripojen je poslednjem shotu — normalan ishod, samo pogledaj koliko ga ima |
| `narration-tail` | rep tišine ostaje bez slike i T1 (±0.2s) će pasti — posle C13 samo ako je `timelineEnd: null` prosleđen svesno |

`tail-absorbed` ne traži nikakvu akciju. Popravka za ostala je ista: **prepravi beat mapu**, ne
splitter. Beat kraći od 3.0s spaja se sa
susedom; beat koji stalno traži `blind-cut` je prevelik i deli se.

### 4. Upis skeleta

Posle odobrenja:

```
node tools/beatplan.mjs episodes/<slug> --beats episodes/<slug>/beats.json --write
```

**Epizoda od slika** (`--still`) je odluka koja se donosi **ovde, pre upisa** — ne kasnije,
jer menja granice reza i time ceo tempo epizode:

```
node tools/beatplan.mjs episodes/<slug> --beats episodes/<slug>/beats.json --still --write
```

Sa `--still` rez je 2.5–9.0s (cilj 5s) umesto 3.0–10.0s (cilj 8s), pa epizoda od četiri minuta
dobija ~40–50 kadrova umesto 27. Svaki shot izlazi kao `render_mode: "still"`,
`still_motion: "hold"`, `animation_prompt: null`, `source_file: shots/shotNN.jpeg`. Razlog je
budžet: slika je u Flow-u besplatna, klip nije, pa cela epizoda može da stane u nula kredita
(`docs/reference/google-ai-plus.md`). Mešanje je dozvoljeno — pojedinačni shot se posle ručno
prebaci u clip kad kadar stvarno traži animaciju.

Piše `storyboard.json` na **shemi 2** (`schema_version: 2`), sa popunjenim vremenima i **praznim
promptovima**: `image_prompt` i `animation_prompt` su `""`, `characters` i `visual_priority` su
`[]`, `ingredient_image` i `link_group` su `null`, a tagovi su placeholder
(`location`/`time_light` = `tbd`) osim onih iz beat mape.

To je namerno vidljivo nedovršeno stanje — `lint.mjs` nad ovakvim skeletom prijavljuje P1/P2/S2
na svakom shotu. Skelet ne sme da izgleda gotovo.

Ponovni upis traži `--force`, jer gazi promptove.

Shot iz beata sa `scene` izlazi kao `render_mode: "scene"`, `scene: <ime>`,
`source_file: shots/scene-<ime>.mp4`, a `image_prompt`, `animation_prompt`, `gen_len` i
`motion_budget` su `null`: **scena nema prompt**. Ono što se vidi piše se u
`episodes/<slug>/scenes.json` (schemas.md §10), ne u storyboardu.

### 5. Promptovi

Po paru na shot, po šablonima iz `docs/reference/prompt-templates.md`: image prompt po
**odeljku „Shema 2"**, animation prompt po **odeljku „Animation template"** (zajednički za obe
sheme, sa „Pravilima proreza").
**Ne prepisuj taj fajl ovde** — otvori ga i radi po njemu. Ukratko: P1 = 90–720 reči (meki cilj
360–520, R5), P2 = 60–220 reči (meki cilj 150–210), kanonskim brojačem iz `schemas.md` §0.6, koji
broji i nazive blokova. Plafoni su 2026-10-10 udvostručeni zato da bi promptovi bili **opisniji**:
image prompt troši višak na `ACTION`, `SETTING`, `LIGHT` i `DETAIL`, animation prompt na proreze.

**Image prompt je prvi frejm klipa, ne sredina scene.** `ACTION` opisuje pozu neposredno **pre**
ključne radnje (predmet miruje, nema kontakta, nema ishoda), a radnju i ishod nosi animation
prompt. Pravila i tabela „loše / dobro" su u `prompt-templates.md` → „Početni frejm, ne sredina
scene". Kadrovi koji bi mogli da padnu na Flow filteru (dete, gola koža, rana, odsečen deo tela,
skok u vatru) dobijaju još pri pisanju **Plan B** — alternativnu sliku i animaciju sa
zamenjenim rečima — u `episodes/<slug>/alternatives.md`, a Plan C je still
(`docs/reference/flow-filter.md`). `node tools/flow-risk.mjs episodes/<slug>` ih nalazi.

**Pre prvog prompta odluči osu ekrana** (`camera-language.md`, „Osa ekrana — jedna po epizodi") i
upiši je u `notes.md`. Osa ulazi u `FRAME LAYOUT`, `FACING`, `SCREEN DIRECTION`, `CAMERA` i
`NOT IN FRAME` svakog kadra; posle 27 napisanih promptova njena promena znači 27 prepravki.

Uz njega idu, i svaki nosi svoj deo:

| Fajl | Šta uzimaš odatle |
|---|---|
| `docs/reference/style-string.md` | kanonski `STYLE:` string, doslovno u svaki image prompt |
| `docs/reference/camera-language.md` | pravila za pet kamera-blokova i lista zabranjenih prostornih fraza (S1) |
| `docs/reference/visual-devices.md` | katalog uređaja i kada se koji koristi |
| `episodes/<slug>/episode.json` | `locked_description` svakog lika/lokacije/rekvizita, doslovno (C1) |

Popuni i `characters[]` (`id`-jevi iz `episode.json`), `visual_priority` (3–5 stavki, `[0]`
imenuje PRIMARY lock), `tags` (šest osa, `schemas.md` §3.5) i `link_group` tamo gde shotovi
jednog beata čine A/B/C lanac istog kadra.

**`characters[0]` je PRIMARY lock i njegov opis mora da stoji u `SUBJECT` bloku** — ne bilo gde u
promptu (to bi prošlo C1, ali pada na S5). PRIMARY je entitet koji je vizuelni subjekt kadra na
veličini na kojoj mu se opis vidi; ostali idu u `SUBJECT 2` i dalje.

Budžet: 16 reči na `STYLE` + 25–40 po `locked_description`-u + 30–40 na `SCALE` kad je entitet
`scale_critical`. Izmereno na prvoj epizodi, dok je plafon bio 360: **dva locka su bila stvarna
granica**, ne tri koliko dozvoljava `LIMITS.maxLocks`. Na 720 tri locka staju, ali svaki pojede
25–40 reči koje bi išle na opis kadra, pa su dva i dalje podrazumevana. Opis se nikad ne skraćuje
(skraćivanje ruši C1).

**Poslednji shot je end kartica — uvek.** Shot nad `## OUTRO` delom narracije dobija prompt po
odeljku „End kartica" u `prompt-templates.md`: `TITLE:` sa naslovom epizode i kratkom linijom o
priči, `BUTTON:` sa SUBSCRIBE dugmetom na sredini kadra, i poster koji **rekapitulira celu
priču** — piše se iz cele skripte (ko pokreće priču, predmet želje, ključni rekvizit, druga
strana, put između), ne iz poslednjeg beata. Plafon je 1200 reči i do tri locka. Nikad
`NOT IN FRAME: text` na tom shotu — tako je nastala kartica bez naslova i dugmeta.

**Promptove ne kucaj lock po lock.** `locked_description`-e i `STYLE` čitaj iz `episode.json` i
`style-string.md` programski i ubacuj doslovno — ručno prepisivanje istog opisa u 9 kadrova je
tačno ono što C1 i S5 hvataju, i najskuplje je da se otkrije na kraju.

### 6. Render i provera

```
node tools/lint.mjs episodes/<slug> --no-media
node tools/render.mjs episodes/<slug>
```

`--no-media` preskače F1 (klipovi još ne postoje — ovo je storyboard faza).

> **`storyboard.md` se nikad ne piše ni menja ručno.** Nastaje isključivo kroz `render.mjs` i
> nosi `DO-NOT-EDIT` zaglavlje. Jedini source of truth je `storyboard.json`.

**Svaka izmena `storyboard.json`-a ide sa svojim `.md` parnjacima, u istoj sesiji:** `lint.mjs`
i `render.mjs` posle svake izmene, ne samo na kraju skila. Kad se promeni broj beatova ili
shotova, `render_mode` ili `gen_len`, ručno se ispravlja i `notes.md`. Cela tabela parova je u
`README.md` → „JSON i njegovi `.md` parnjaci".

Kad BLOCKING padne na nulu, produkciona čeklista za Flow:

```
node tools/shotlist.mjs episodes/<slug>
```

## Vizuelni modovi

Alat za izbor, ne obavezne kategorije. Uzmi najjednostavnije rešenje koje radi.

| Mod | Kada |
|---|---|
| **narrative visualization** | doslovno pokazuje šta se dešava |
| **narrative extension** | širi ideja, posledica, kontekst ili proces umesto ponavljanja narracije |
| **environmental storytelling** | sama sredina nosi informaciju — arhitektura, teren, naselja, brodovi, putevi, alati |
| **visual journey / montage** | jedan klip postupno prolazi kroz nekoliko povezanih vizuelnih stanja |
| **still image montage** | niz nezavisnih statičnih slika kad animacija ne dodaje mnogo |

**Still montage** je legitiman kad narracija postane refleksivna, kad treba sažeti više
lokacija, kad prelaz dobija na statičnoj slici ili kad zaključak dobija na vizuelnim pauzama.
Nije podrazumevana zamena za animaciju.

### Still kadar — mašinski oblik

Still montage ima parnjak u ugovoru (`schemas.md` §3.3.2): shot sa `render_mode: "still"` je
jedna slika kojoj pokret kamere daje **montaža**, ne Flow. Po takvom shotu:

| Polje | Vrednost |
|---|---|
| `still_motion` | `push` · `pull` · `pan-left` · `pan-right` · `hold` |
| `animation_prompt`, `motion_budget`, `ingredient_image` | `null` |
| `source_file` | `shots/shotNN.jpeg` |
| `use_in` | `0.0`, a `use_len` u 2.5–9.0s |

`image_prompt`, S2 blokovi, lockovi i `visual_priority` rade **potpuno isto** — still kadar je i
dalje kadar.

**`still_motion` se bira u istom dahu sa `tags.camera_motion`**, i to dvoje mora da se slaže:
`push`↔`push`, `pull`↔`pull`, `pan-left`/`pan-right`↔`pan`, `hold`↔`locked`. R7 prijavljuje
neslaganje. `track`, `parallax` i `reveal` nad jednom slikom nemaju parnjaka — ako kadar zaista
traži jedan od njih, on traži klip, ne sliku.

Smer panovanja **mora da prati `SCREEN DIRECTION`**: to je jedino mesto u promptu na kome piše
šta se kreće preko kadra, i pokret kamere koji ide protiv njega vidi se kao greška. Iznos zuma
se ne bira — konstanta je u rendereru, da bi cela epizoda imala jedan izgled.

`hold` je pun izbor, ne izostanak izbora: postoji da bi rez imao gde da stane. Niz od pet
identičnih zumova je isto tako umoran kao slajdšou.

### Scena — mašinski oblik

Treći režim za dokumentarac: tabla sa dokazima (`board`), Vox strana (`vox`) i satelitska mapa
(`map`), crtane iz `scenes.json` alatom `node tools/scene.mjs episodes/<slug>` (`--check` bez
Chrome-a). Shot je opisan u `schemas.md` §3.3.3, a scena u §10; tok i provere su u `TECH.md`
§5.3b. Spec: `docs/superpowers/specs/2026-12-20-scene-i-naracija.md`.

- **Slika ne otkriva pre glasa.** Svaki element nosi `cue` — reči iz naracije tog shota, tačno
  jednom (ponovljen `cue` je greška; rešenje je duži `cue`). Zaključak (precrt, marker, krug,
  „A MAN") vezuje se za reč koja ga izgovara, ne za početak rečenice.
- **Šta nema reč, ne ulazi u scenu.** Ono što je na ekranu od prvog frejma nosi `start: 0` umesto
  `cue`; svaki element ima tačno jedno od njih.
- Svaki podatak na ekranu je u skripti ili u `claims.json`; nacrtano se potpisuje kao nacrtano
  („redrawn", „drawing, not the actual cast").
- Poslednji pokret se završava bar 0,25 s pre reza; kamera kreće 0,3 s pre reči.
- Posle rendera izvadi frejm iz gotovog klipa (ffmpeg `-ss`) i pogledaj ga: alat ne meri da li
  natpis pokriva glavu ili drugu karticu.

**Arhivska fotografija i papirna mapa nisu scena**: to je still kadar sa `fx.json` (`date`,
`typed`, `label`; mapa iz `map.mjs` sa `pin`, `line`, `label`). Still traje najviše 9 s, pa se
mesto duže od toga pri planu kadrova deli na **dva kadra sa dve različite slike**, jer isti zum
koji krene ispočetka nad istom slikom izgleda kao trzaj.

## Early motion

**Važi za clip shotove.** Still kadar nema animation prompt — njegov pokret je `still_motion`.

Osim kad je kadar **namerno miran ili refleksivan**, smislen pokret počinje u prve 2–3 sekunde.

Izbegavaj klipove kojima je prvih nekoliko sekundi u suštini statična slika sa sitnim
ambijentalnim pomeranjem. Pokret sme da dođe od lika, objekta, sredine, kamere, otkrivanja
(reveal) ili kretanja kroz prostor — bilo šta od toga, ali nešto.

Praktično: prvi vremenski prorez animation prompta (`0–1s:`) mora da nosi stvarnu radnju, ne
atmosferu. `at-qa` ovo meri.

## Pokret do kraja generisanja

**Važi za clip shotove.** Early motion kaže kad pokret počinje; ovo pravilo kaže da ne sme da
stane. Pune odredbe su u `prompt-templates.md`, „Pravila proreza" — ovde je samo ono što se
najlakše zaboravi:

- **Prorezi idu do `gen_len`, ne do `use_len`.** Na 8s generisanju poslednji prorez se završava
  na `8s`, i kad je rez na 6.5s. `gen_len` je **najmanja cela sekunda 3–15** koja pokriva `use_len`
  (Omni 1.2: 4.62s → 5s, ne 6s); `beatplan.mjs` je upisuje sam, a broj proreza raste sa njom
  (3s → 3, 8s → 4–5, 13–15s → 6–7).
- **Nijedan prorez nije duži od 2.5s** i svaki ima dve rečenice: glavna radnja (ko, čime, kuda,
  kojom brzinom) i šta se u istom trenutku još pomera.
- **Poslednji prorez nastavlja radnju istim ritmom.** Nikad `hold`, `holds still`, `goes still`,
  `settles`, `comes to rest`, `freezes`, `nothing moves`, `the scene stays the same` — model to
  čita bukvalno i zamrzne klip pre kraja naracije. Isto važi za `MOTION BUDGET` liniju: šablon
  kaže `everything keeps moving … through the end of the <gen_len>s generation`.
- **Tih kadar se piše usporenim pokretom**, ne odsustvom pokreta: dah, plamen, prašina u svetlu,
  spor push kamere.

## Glagol pokreta — model ga čita doslovno

**Važi za clip shotove.** Pune odredbe i rečnik zamena su u `prompt-templates.md`, „Glagol
pokreta" (AGENTS pravilo 29). Buffalo-jump 8. dec 2026: „the heap rises" je podiglo mrtve bizone
na noge, a „climbs on along the foot of the cliff" je mladića popelo uz zid litice. Ukratko:

- **Svaka rečenica proreza kaže ko se kreće, šta ga pokreće i po čemu ide.** Glagol se bira tako
  da ima samo jedno fizičko čitanje za taj subjekat.
- **Neživo i mrtvo samo pada, klizi, sipa se ili ga neko vuče**: `falls`, `drops`, `lands`,
  `slides down`, `is dragged`. Nikad `rises`, `climbs`, `shifts`, `stirs`, `walks`, `reaches`
  (R10). Rast gomile ima uzrok u kadru, a mrtvo telo je mlitavo već na slici, glave oborene.
- **Lik ide kuda su mu okrenuti telo i stopala, po podlozi koja je nacrtana.** Hod duž zida:
  telo niz stazu, `walks along the level path`, stopala ravno na zemlji. `climb` samo za stvarno
  penjanje, uz hvat i cilj. Kamera je `locked` kad je geometrija poenta, jer push preko kamenja
  tera model da dopisuje teren.
- **Glagol iz naracije se ne prepisuje u prompt** („reached his hiding place" → `the top of the
  heap is level with the mouth of the ledge`).

## Kadar sa strane — pogled stiže do onoga koga gleda

**Važi za clip i still shotove.** Pravilo 30 u AGENTS, recept u `camera-language.md`, tvrdo
pravilo 4. Kralj i službenici, car i glasnik, pult i seljaci: bočni pogled sreće samo onoga ko je
jednako daleko od kamere, a veličina u `FRAME LAYOUT`-u je dubina. Lik `near-camera and large`
levo i sagovornik `medium` desno daju kralja koji gleda pored službenika duboko u dvorani
(ashoka-kalinga 02, 22. dec 2026).

- **Ista dubina** (podrazumevano), sva četiri bloka: `CAMERA` uz bočni zid, objektiv pod pravim
  uglom na liniju između njih; `FRAME LAYOUT` obe strane cele, `the same size as`, stopala na
  jednoj liniji poda, zadnji zid paralelan kadru, `nobody near-camera`; `FACING` obe strane iz
  profila jedna prema drugoj, oči na istoj visini; `NOT IN FRAME` `any person near-camera, any
  object near-camera, a view down the length of the hall`.
- **Preko ramena**: bliži lik `near-camera`, ali `from behind`; dalji spreda.
- Animation prompt drži istu geometriju: prilazak ide **preko kadra** (`toward screen-left`), ne
  ka kameri ni u dubinu. R11 meri obrazac; na shotu koji pišeš to je nalaz.

## Dužina klipa i cena (Omni 1.2)

Flow generiše svaku celu sekundu od 3 do 15. Cena je **3 kr/s do 10s, 6 kr/s iznad** — klip od
15s košta 60, koliko dva od 10s (`docs/reference/google-ai-plus.md` §2).

- **Rez se bira prema priči, ne prema ceni.** Do 10s cena zavisi samo od ukupnih sekundi, ne od
  toga kako su podeljene, pa kratak klip nije skuplji po sekundi (`3s` je dozvoljen; pravilo „4s
  skoro nikad" iz Omni 1.1 je ukinuto). Granice reza ne treba ravnati na 4/6/8/10.
- **Planer ne pravi shot duži od 10s** (`maxShot` u `tools/config.json`). Klip od 11–15s je
  izuzetak koji uvodiš ručno samo kad scena traži **jedan neprekinut pokret** koji bi rez
  pokvario. Svaki takav klip lint prijavljuje kao **R8** sa cenom iste dužine u dva klipa.
  Teži je i za animaciju (6–7 proreza, veća šansa da kraj zamrzne).
- **Sekunda viška je 3 kr.** Ne ostavljaj `gen_len` veći od potrebnog; R8 to javlja.
- Epizoda od ~200s klipova je oko 600 kredita (stari cenovnik ~340), pa saopšti broj klipova jednom,
  u jednoj liniji, bez tabele troška — kao i do sada.

## Šta ovaj skil ne radi

- **Ne menja `script.md`.** Nikad, ni pod kojim uslovom. Vidi pravilo na vrhu.
- **Ne piše `storyboard.md`.** To radi `render.mjs`.
- **Ne dira `timing.json`.** Merena činjenica; jedini način izmene je novi `align.mjs` run
  nad novim `narration.mp3`.
- **Ne računa vremena.** `t_in`, `use_len`, `motion_budget` i granice beatova dolaze iz
  `beatplan.mjs`/`timeline.mjs`. Ručno upisano vreme u `storyboard.json` je bug.
- **Ne popravlja pale shotove posle QA.** To je `at-qa`.
