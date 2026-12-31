# Data ugovori — `episode.json`, `timing.json`, `storyboard.json`, `claims.json`, `youtube.json`, `localize/`, `scenes.json`

**Status:** zaključano u C01. Svaka izmena ovog fajla je izmena ugovora između alata i mora
da prođe kroz sve potrošače.

**Potrošači:** `tools/lint.mjs`, `tools/render.mjs`, `tools/shotlist.mjs`, `tools/assemble.mjs`,
`tools/timeline.mjs`, `tools/align.mjs`, `tools/factcheck.mjs`, `tools/sources.mjs`, `tools/localize.mjs`,
`tools/yt-publish.mjs`, `tools/scene.mjs`, i skilovi `at-storyboard`, `at-qa`,
`at-assemble`, `at-script`.

Ovaj fajl je **jedini izvor istine za oblik podataka**. `docs/reference/*.md` (C02) su izvor istine
za *sadržaj* promptova; ovde se opisuje samo kako taj sadržaj stoji u JSON-u i koja polja postoje.

---

## 0. Opšte konvencije

Važe za sva tri fajla.

**Ugovor je izvršan.** `tests/check-fixtures.mjs` implementira svaku invarijantu iz ovog dokumenta
i svaku BLOCKING proveru iz sekcije 4, pa ih pušta nad `tests/fixtures/`:

```bash
node tests/check-fixtures.mjs
```

Kanonski helperi (`countWords`, `normalize`, `q`, `isFrameAligned`) i rečnici (enumeracije tagova,
katalog uređaja, nazivi S2 blokova, S3 reči, pragovi) žive u **`tools/contract.mjs`** — jedna
definicija za ceo lanac. Uvoze ih `check-fixtures.mjs`, `lint.mjs` i `timeline.mjs`; nijedan
potrošač ih ne piše ponovo (vidi 5.5, tačka 1). Kad se ovaj dokument promeni, menja se taj modul.

### 0.1 Vreme

- Sve vremenske vrednosti su **sekunde**, kao JSON `number`, **nikad string** i nikad `mm:ss`.
- Zapisuju se zaokružene na **3 decimale** (`4.62`, `217.213`). Više decimala nema smisla —
  jedan frejm na 24fps je 0.0417s.
- `dur` / `use_len` su uvek `end - start` odnosno `use_out - use_in`, izračunate a ne nezavisno
  upisane. Kad se razilaze, merodavan je par `start`/`end` i to je greška koju linter prijavljuje.

### 0.2 Frejm-poravnanje

`timing.json` **nije** frejm-poravnan — to su merene vrednosti iz audia i zaokruživanje bi
uništilo tačnost alignmenta.

`storyboard.json` polja `use_in`, `use_out`, `use_len`, `t_in`, `t_out` **jesu** frejm-poravnana,
jer se od njih pravi `ffmpeg -ss/-t` rez. Kanonska kvantizacija na `fps` iz `tools/config.json`:

```js
const q = (t, fps) => Math.round(Math.round(t * fps) / fps * 1000) / 1000;
```

Provera poravnanja (zbog zaokruživanja na 3 decimale ne sme da bude stroga jednakost):

```js
const isFrameAligned = (t, fps) => Math.abs(t * fps - Math.round(t * fps)) <= 0.02;
```

Na 24fps: `q(4.7) === 4.708`, `isFrameAligned(4.708, 24) === true`.

### 0.3 Identifikatori

| Tip | Oblik | Regex | Primer |
|---|---|---|---|
| slug epizode | kebab-case | `^[a-z0-9]+(-[a-z0-9]+)*$` | `night-when-rome-almost-fell` |
| `id` lika / lokacije / rekvizita | kebab-case | `^[a-z0-9]+(-[a-z0-9]+)*$` | `brennus`, `capitoline-hill` |
| `sentence.id` | `S` + 2+ cifre, od `S01` | `^S\d{2,}$` | `S01`, `S147` |
| `beat_id` | `B` + 2+ cifre, od `B01` | `^B\d{2,}$` | `B03` |
| `shot_id` | 2+ cifre sa vodećom nulom, od `01` | `^\d{2,}$` | `07`, `31` |

`shot_id` je **string a ne broj** — vodeća nula je deo imena fajla (`shots/part07.mp4`,
`images/shot07.jpeg`) i mora da preživi round-trip kroz JSON. Numeracija je globalna po epizodi,
kontinuirana, u redosledu tajmlajna.

### 0.4 Putanje

Sve putanje u JSON-u su **relativne u odnosu na folder epizode** (`episodes/<slug>/`), sa
`/` kao separatorom čak i na Windowsu: `shots/part07.mp4`, ne `shots\part07.mp4`.

### 0.5 `null` naspram odsutnog polja

Obavezna polja su **uvek prisutna**. Kad vrednost nije poznata ili ne postoji, upisuje se `null` —
polje se ne izostavlja. Potrošači zato smeju da rade `obj.field === null`, a ne moraju da
razlikuju „nema ključa" od „ključ je prazan". Jedini izuzetak su nizovi: prazan niz je `[]`, nikad `null`.

### 0.6 Kanonsko brojanje reči — **odluka C01**

Tri provere zavise od brojanja reči: **P1** (image prompt; shema 1: 90–160, shema 2: 90–1200),
**P2** (animation prompt 60–600, preko 10s generisanja 60–900) i pravilo da `locked_description` ima 25–40 reči. Bez jedne definicije te provere nikad ne bi bile
stabilne, pa je ovde zakucana.

```js
export const countWords = (text) =>
  String(text)
    .split(/\s+/)
    .filter((t) => /[A-Za-z0-9]/.test(t))
    .length;
```

Pravilo u rečima: **reč je svaki niz znakova između belina koji sadrži bar jedno slovo ili cifru.**

Posledice, namerne:

- **Nazivi blokova se broje.** `CAMERA:` je 1 reč, `FRAME LAYOUT:` su 2, `SCREEN DIRECTION:` su 2.
  Razlog: oni se zaista lepe u Flow i troše pažnju modela kao i svaka druga reč, a svako pravilo
  koje ih izuzima traži parser blokova — a parser se raspada čim se format prompta malo pomeri.
- **Vezice se broje kao jedna reč.** `three-quarter` = 1, `right→left` = 1, `eye-level` = 1.
- **Vremenske oznake se broje kao jedna reč.** `0–1s:` = 1, `1–4.2s:` = 1.
- **Novi red je belina.** Prompt u više linija se broji isto kao da je u jednoj.
- **Samostalna interpunkcija se ne broji.** Crtica kao marker liste (`-`), samostalno `|`, `—`
  daju 0 jer nemaju alfanumeričkih znakova.
- Brojanje se radi nad **celim stringom polja**, uključujući `STYLE` blok i `locked_description`.

Kontrolni primer (mora da vrati 12):

```
CAMERA: eye level, wide.
FACING: we see their faces — not their backs.
```

`CAMERA:` `eye` `level,` `wide.` `FACING:` `we` `see` `their` `faces` `not` `their` `backs.` = 12
(`—` otpada).

### 0.7 Kanonsko poređenje teksta — **odluka C01**

Provera **C1** traži da `locked_description` stoji „doslovno" u promptu. Poređenje bajt-po-bajt
bi palo na svakom prelomu reda, pa je „doslovno" definisano ovako:

```js
export const normalize = (s) => String(s).replace(/\s+/g, ' ').trim().toLowerCase();
// C1 prolazi kada:
normalize(image_prompt).includes(normalize(locked_description))
```

Dakle: **belina se sažima, veličina slova se ignoriše, sve ostalo mora da se poklopi** — jedna
promenjena reč, dodat zarez ili izbačena crtica ruše proveru. To je i namera: opis se kopira, ne prepričava.

**C1 se proverava nad `image_prompt`, ne nad `animation_prompt`.** Identitet lika se uspostavlja
u slici; animation prompt umesto opisa nosi `PRESERVE` liniju (šablon 2c iz izvornog plana).
Ponavljanje 25–40 reči i tamo bi na svakom shotu sa dva lika pojelo deo P2 budžeta (60–600
reči) — reči koje pripadaju opisu pokreta.

---

## 1. `episode.json`

**Piše:** ručno / `at-storyboard` na početku epizode. **Čita:** svi alati i svi skilovi.
**Putanja:** `episodes/<slug>/episode.json`

Manifest epizode i **registar zaključanih opisa**. Njegov najvažniji posao je da bude jedino mesto
gde je zapisano kako lik izgleda, tako da se taj tekst kopira u svaki prompt i lik prestane da se
redizajnira između shotova.

### 1.1 Polja

| Polje | Tip | Obavezno | Opis |
|---|---|---|---|
| `slug` | string (kebab) | da | Mora da se poklapa sa imenom foldera. |
| `title` | string | da | Ljudski naslov epizode. |
| `protagonists` | array\<string \| array\<string\>\> | pre `publish.md` | Likovi o kojima je **ceo** video (svi, kad ih je dvoje-troje), tačno kako ih naslovi pišu; nepoznat lik je niz ravnopravnih oblika (`["Erra-imitti", "Gardener"]`). Iz njega `tools/publish.mjs` proverava naslove — `docs/publish.md` → WHOLE VIDEO, WHOLE CAST. |
| `status` | enum | da | `draft` \| `in-progress` \| `done` |
| `format` | enum | ne | `documentary` = istorijski dokumentarac samo od slika (`EPISODE_FORMATS`, od 2026-12-12). Nema granicu dužine, pa `factcheck.mjs` za njega ne daje A5 (od 2026-12-31). Bez polja važi plafon od 8 minuta. |
| `voice` | string \| null | da | ElevenLabs glas, npr. `"Nathaniel - Engaging, British and Calm"`. `null` kad nije zabeležen. |
| `narration_file` | string \| null | da | Relativna putanja, obično `"narration.mp3"`. |
| `final_file` | string \| null | da | Relativna putanja gotovog videa; `null` dok ne postoji. |
| `endcard_file` | string \| null | da | Slika end carda za montažu. |
| `characters` | array\<Entity\> | da | Može biti prazan. |
| `locations` | array\<Entity\> | da | Može biti prazan. |
| `key_props` | array\<Entity\> | da | Može biti prazan. |
| `notes` | string | da | Slobodan tekst; `""` kad nema šta da se kaže. |

`status` je nezavisan od `status` polja u `docs/ideas.md` (C03) — tamo je vokabular
`idea / scored / done / rejected` i opisuje *ideju*, ovde opisuje *produkciju*.
Jedina veza je: ideja sme da bude `done` samo ako postoji epizoda sa `status: "done"`.

### 1.2 Tip `Entity`

Isti oblik za `characters`, `locations` i `key_props`.

| Polje | Tip | Obavezno | Opis |
|---|---|---|---|
| `id` | string (kebab) | da | **Jedinstven preko sva tri niza zajedno**, ne samo unutar svog. `shot.characters[]` referiše ovaj `id`. |
| `name` | string | da | Ime za ljudski prikaz (`render.mjs`, `shotlist.mjs`). Za lokacije/rekvizite kratak naziv. |
| `locked_description` | string | da | **25–40 reči** po `countWords` (0.6). Kopira se doslovno u `image_prompt` svakog shota gde entitet učestvuje — proverava C1. |
| `scale_critical` | boolean | ne | Shema 2. `true` kad je veličina entiteta deo njegovog identiteta (Fenrir, div, brod, građevina). Svaki shot koji ga nosi mora da ima blok `SCALE` — proverava S4. Podrazumevano `false`. |

**`locked_description` nosi identitet, nikad pozu ni stanje.** „Coiled in a loose pile" i „coiled
small" su poze; kad shot iste te predmete pokaže rasprsnute ili zategnute, C1 doslovno ubaci pozu
koja protivreči kadru, u istoj rečenici. Poza pripada blokovima `ACTION` i `FRAME LAYOUT`, koji se
pišu po kadru. Isto važi za relacione instrukcije („always drawn larger than the gods around him"):
odnos zadaje `SCALE`, a ne opis entiteta — inače prompt tvrdi odnos prema nečemu što `NOT IN FRAME`
istovremeno izbacuje iz kadra.

`locked_description` piše se kao **imenička fraza bez tačke na kraju**, tako da se uklapa u
`SUBJECT:` blok prompta bez prepravke:

```json
{
  "id": "brennus",
  "name": "Brennus",
  "locked_description": "a broad-shouldered Gallic chieftain in his forties, long red-blond hair in a thick braid, drooping moustache, a bronze torc at his throat, chainmail over a red woollen tunic"
}
```

(taj primer ima 28 reči po `countWords`)

### 1.3 Pun primer

```json
{
  "slug": "example-episode",
  "title": "The Night Rome Nearly Lost Everything",
  "status": "in-progress",
  "voice": "Nathaniel - Engaging, British and Calm",
  "narration_file": "narration.mp3",
  "final_file": null,
  "endcard_file": "endcard.jpeg",
  "characters": [
    { "id": "brennus", "name": "Brennus", "locked_description": "a broad-shouldered Gallic chieftain in his forties, long red-blond hair in a thick braid, drooping moustache, a bronze torc at his throat, chainmail over a red woollen tunic" }
  ],
  "locations": [
    { "id": "capitoline-hill", "name": "The Capitoline Hill", "locked_description": "a steep rocky outcrop above the Forum, its flank a sheer pale cliff, crowned by a squat temple with a red-tiled roof and a low defensive wall of rough tufa blocks" }
  ],
  "key_props": [
    { "id": "bronze-scales", "name": "The bronze scales", "locked_description": "a set of heavy bronze balance scales with two shallow dished pans hanging on chains from a plain crossbeam, the metal dull and scratched from long use" }
  ],
  "notes": ""
}
```

### 1.4 Legacy manifesti (4 migrirane epizode)

Četiri postojeće epizode nose isti oblik sa `status: "done"`, praznim `characters` / `locations` /
`key_props` i `notes` koji beleži da je epizoda proizvedena pre ovog pipeline-a
(nema `script.md`, `timing.json` ni `storyboard.json`, fajlovi nisu u `shots/` i `images/`).
Prazni nizovi su tačni, ne rupa: za te epizode zaključani opisi nikad nisu ni postojali.

---

## 2. `timing.json`

**Piše:** `tools/align.mjs`. **Čita:** `timeline.mjs`, `at-storyboard`, `lint.mjs` (T1), `assemble.mjs` (end card).
**Putanja:** `episodes/<slug>/timing.json`

Merena činjenica o narraciji. **Nikad se ne piše ni ispravlja ručno** — jedini način da se promeni
je novi `align.mjs` run nad novim `narration.mp3`.

### 2.1 Koren

| Polje | Tip | Obavezno | Opis |
|---|---|---|---|
| `duration` | number | da | Trajanje narracije u sekundama, izmereno nad fajlom (ne zbir rečenica), na osi tajmlajna — vidi 5.4 tačku 1. |
| `model` | string | da | Whisper model koji je proizveo vremena: `"small.en"` ili `"medium.en"`. |
| `sentences` | array\<Sentence\> | da | Bar jedan element, u rastućem redosledu. |
| `words` | array\<Word\> | da | Sve reči, u rastućem redosledu. |
| `outro_start` | number \| null | da | Početak `## OUTRO` odeljka. `null` kad skripta nema outro. |

### 2.2 `Sentence`

| Polje | Tip | Obavezno | Opis |
|---|---|---|---|
| `id` | string | da | `S01`, `S02`, … redom, bez rupa. |
| `start` | number | da | Sekunde od početka fajla. |
| `end` | number | da | `end > start`. |
| `dur` | number | da | `end - start`. |
| `text` | string | da | **Tekst iz `script.md`, ne iz ASR-a.** Ground truth; ASR daje samo vremena. Bez ElevenLabs audio tagova (`[thoughtful]`, `[short pause]`) — `align.mjs` ih skida pre segmentacije (`tools/audio-tags.mjs`), pa ih nema ni u titlovima ni u `narration_says`. |
| `confidence` | number | da | 0–1, prosek po rečima rečenice. `< 0.85` je upozorenje i predlog za `medium.en` rerun. |

### 2.3 `Word`

| Polje | Tip | Obavezno | Opis |
|---|---|---|---|
| `sentence_id` | string | da | Kojoj rečenici reč pripada. |
| `word` | string | da | Tekst reči iz skripte. |
| `start` | number | da | |
| `end` | number | da | |
| `confidence` | number | da | 0–1, direktno iz ASR-a. |

### 2.4 Invarijante (proverava `align.mjs`, pa onda `lint.mjs` T1)

1. `sentences[i].end <= sentences[i+1].start` — monotono, bez preklapanja.
2. Nijedan gap između uzastopnih rečenica veći od **1.5s**.
3. `sentences[0].start >= 0` i `sentences[last].end <= duration`.
4. `abs(sum(sentences[].dur) - duration)` je informativan, **ne** mora da bude nula —
   pauze između rečenica su realne i nisu ničija greška.
5. Kad `outro_start` nije `null`, poklapa se sa `start` neke rečenice.

**Napomena o nuli:** `narration.mp3` epizode *night-when-rome-almost-fell* počinje na
`0.025057s`, ne na nuli. **Zatvoreno u C05, vidi 5.4 tačku 1:** ofset se ne oduzima ni ne
dodaje — nula tajmlajna je prvi dekodirani sempl, a `duration` je trajanje na toj istoj osi.
C09 je vezan istom konvencijom (nikad `-copyts` nad narracijom).

### 2.5 Primer

```json
{
  "duration": 217.213,
  "model": "small.en",
  "sentences": [
    { "id": "S01", "start": 0.0, "end": 4.62, "dur": 4.62,
      "text": "History is full of moments where everything almost changed in a single night.",
      "confidence": 0.98 },
    { "id": "S02", "start": 4.62, "end": 9.1, "dur": 4.48,
      "text": "This is one of them.", "confidence": 0.96 }
  ],
  "words": [
    { "sentence_id": "S01", "word": "History", "start": 0.0, "end": 0.42, "confidence": 0.99 },
    { "sentence_id": "S01", "word": "is", "start": 0.42, "end": 0.55, "confidence": 0.98 }
  ],
  "outro_start": 205.4
}
```

---

## 3. `storyboard.json`

**Piše:** `at-storyboard` — skelet kroz `beatplan.mjs` (koji seče kroz `timeline.mjs`), promptove sam; popravlja `at-qa`.
**Čita:** `lint.mjs`, `render.mjs`, `shotlist.mjs`, `assemble.mjs`, `at-qa`, `at-assemble` — **pet potrošača**.
**Putanja:** `episodes/<slug>/storyboard.json`

Jedini source of truth za sve nizvodno. `storyboard.md` je **izvedeni prikaz** koji pravi
`render.mjs` i koji se nikad ne menja ručno.

Izvorni plan ovaj fajl nigde ne definiše iako ga pet alata čita — zato je ovde definisan u celini.

### 3.1 Koren

| Polje | Tip | Obavezno | Opis |
|---|---|---|---|
| `schema_version` | number | da | `1` ili `2`. Raste kad se ugovor probije nekompatibilno. **Shema 2** uvodi `SCALE`/`DETAIL` blokove, PRIMARY/SECONDARY lockove, `visual_priority` i viši plafon P1 (danas 1200 reči, 3.3.1). Linter bira pravila po ovom broju, pa epizode na shemi 1 ostaju validne bez prepravke. |
| `episode` | string (kebab) | da | Slug; mora da odgovara `episode.json.slug`. |
| `generated_at` | string | da | ISO 8601 UTC, npr. `"2026-09-04T15:22:31Z"`. |
| `narration_duration` | number | da | Prepisano iz `timing.json.duration`. Referenca za T1. |
| `fps` | number | da | fps na kojem su kvantizovana vremena; iz `tools/config.json`. |
| `beats` | array\<Beat\> | da | Bar jedan, u redosledu tajmlajna. |

`fps` i `schema_version` nisu u izvornom nabrajanju iz C01 — dodati su namerno: bez `fps`
frejm-poravnanje se ne može proveriti bez čitanja globalnog konfiga (koji se u međuvremenu
mogao promeniti), a bez `schema_version` prva izmena ugovora tiho lomi stare fajlove.

### 3.2 `Beat`

Beat je grupa uzastopnih rečenica i **jedinica kreativne odluke** — checkpoint u `at-storyboard`
prikazuje upravo ovaj nivo.

| Polje | Tip | Obavezno | Opis |
|---|---|---|---|
| `beat_id` | string | da | `B01`, `B02`, … redom, bez rupa. |
| `sentences` | array\<string\> | da | `sentence.id` iz `timing.json`, **uzastopne i u rastućem redosledu**. Bar jedna. |
| `start` | number | da | `= timing.sentences[prva].start`, osim prvog beata: `0.0` (5.12) |
| `end` | number | da | `= timing.sentences[sledeća].start`, osim poslednjeg beata: `timing.duration` (5.12) |
| `dur` | number | da | `end - start` |
| `device` | string \| null | da | Slug vizuelnog uređaja iz kataloga (3.6), ili `null` za doslovan/konkretan beat. |
| `narration_says` | string | da | Tekst rečenica beata, spojen. Ono što gledalac **čuje**. |
| `viewer_sees` | string | da | Šta se **vidi**. Kod apstraktnih beatova ne sme da bude preslikavanje imenica iz `narration_says`. |
| `shots` | array\<Shot\> | da | Bar jedan. |

### 3.3 `Shot`

| Polje | Tip | Obavezno | Opis |
|---|---|---|---|
| `shot_id` | string | da | `"01"`, `"07"`, … globalno po epizodi, kontinuirano, u redosledu tajmlajna. |
| `beat_id` | string | da | Redundantno u odnosu na ugnežđenost, ali potrošači shotove često obrađuju ravno. Mora da se poklapa sa roditeljem. |
| `link_group` | string \| null | da | `null` za samostalan shot; inače `beat_id` čije shotove treba spojiti dissolve-om. Vidi 3.4. |
| `t_in` | number | da | Pozicija na **tajmlajnu epizode**, sekunde od početka narracije. Frejm-poravnato. |
| `t_out` | number | da | `= t_in + use_len`. Frejm-poravnato. |
| `use_in` | number | da | Pozicija **unutar generisanog klipa** (`source_file`), sekunde. Frejm-poravnato. |
| `use_out` | number | da | `= use_in + use_len`. Frejm-poravnato. |
| `use_len` | number | da | Trajanje reza, 3.0–15.0s (T2). Frejm-poravnato. **Iznad 10.0s** sekunda košta duplo (Omni 1.2, `google-ai-plus.md` §2) i R8 prijavljuje klip sa cenom; planer reza ne pravi shot duži od 10s sam. |
| `motion_budget` | number \| null | da | Sekunda do koje ključna radnja mora da se vidi; ide u `MOTION BUDGET:` liniju animation prompta. **Nije kraj pokreta** — posle nje scena se kreće istim ritmom do kraja `gen_len`-a. Obavezan (`!== null`) kad `use_len < 9.0` (T3); tada `= use_len`. |
| `gen_len` | number \| null | da | **Dužina koja se stvarno generiše u Flow-u**, iz `GEN_TIERS` (svaka cela sekunda 3–15; do 2026-11-21 samo 4 · 6 · 8 · 10): najmanja koja pokriva `use_len` (4.62s → 5s). `null` na still shotu. T4 proverava da je cela sekunda 3–15, da nije kraća od `use_len` i da je ista brojka u promptu; da li je baš najmanja meri R8 (plaćena sekunda viška je 3 kr). Animation prompt opisuje svih `gen_len` sekundi; višak preko `use_len` je nastavak pokreta koji montaža odseca, nikad zadržan kadar (`prompt-templates.md`, „Pravila proreza"). |
| `source_file` | string | da | `"shots/part07.mp4"` — klip iz Flow-a. F1 traži da postoji i da traje ≥ `use_out`. |
| `ingredient_image` | string \| null | da | `"images/shot07.jpeg"` — slika koja u Flow ide kao *ingredient*. `null` kad se shot generiše bez nje. |
| `characters` | array\<string\> | da | `id`-jevi iz `episode.json` (bilo kog od tri niza) koji se u shotu vide. Ulaz za C1. Prazan niz je legitiman. **Shema 2: redosled nosi značenje** — `characters[0]` je PRIMARY lock i mora doslovno da stoji u bloku `SUBJECT`; ostali su SECONDARY. Najviše `LIMITS.maxLocks` (3). Proverava S5. |
| `visual_priority` | array\<string\> | shema 2 | Rangirana lista od **3 do 5** stavki: šta model sme da promaši poslednje. Stavka `[0]` mora da imenuje PRIMARY lock. **Ne ulazi u prompt** — vidi 3.3.1. Proverava S5. |
| `image_prompt` | string | da | Shema 1: 90–160 reči. **Shema 2: 90–1200 reči** po `countWords` (P1); R5 (ADVISORY) javlja samo prompt kraći od 360. Bez `or`, `either` i kose crte (R9). Sadrži blokove iz S2. |
| `animation_prompt` | string \| null | da | 60–600 reči po `countWords` (P2), **60–900 kad je `gen_len` preko 10s**; na shemi 2 R5 (ADVISORY) javlja samo prompt kraći od 150, odnosno 200. Bez `or`, `either` i kose crte (R9). Neživo i mrtvo bez glagola živog bića, `climb` samo za stvarno penjanje (R10, `prompt-templates.md` „Glagol pokreta"). Prorezi pokrivaju ceo `gen_len` i nijedan ne propisuje mirovanje (`prompt-templates.md`, „Pravila proreza"). **`null` na still shotu** — nema šta da se animira (3.3.2). |
| `tags` | Tags | da | Šest osa, vidi 3.5. |
| `render_mode` | `"clip"` \| `"still"` | ne | Odsutno ili `null` znači `"clip"`. `"still"` znači: shot nije klip nego jedna slika kojoj montaža daje pokret. Vidi 3.3.2. |
| `still_motion` | string | still | `push` · `pull` · `pan-left` · `pan-right` · `hold`. Obavezan na still shotu, odsutan ili `null` na clip shotu. Vidi 3.3.2. |

**Dve vremenske ose se ne smeju mešati.** `t_in`/`t_out` su gde shot stoji u finalnom videu;
`use_in`/`use_out` su koji deo desetosekundnog Flow klipa se seče. `use_in` je najčešće `0.0`, ali
ne mora da bude — kad prva sekunda generisanog klipa ima artefakt, seče se od `use_in: 0.5`.
`t_in`/`t_out` nisu u izvornom nabrajanju iz C01; bez njih T1 (gapovi i preklapanja) ne može da se
proveri, jer bi linter morao da rekonstruiše poziciju sabiranjem — a onda gap po definiciji ne postoji.

### 3.3.1 Hijerarhija vizuelne težine (shema 2)

**Zašto je plafon podignut sa 160 na 280, pa na 360, pa na 720, pa na 1200.** Broj 90–160 je postavljen pre
nego što je ijedna epizoda postojala i nikad nije bio ograničenje modela. Prva merena epizoda pokazala je šta je
stvarno kupio: 16 reči `STYLE` + 30–35 reči `locked_description` + pet kamera-blokova (~66) troše
~112 reči pre nego što se napiše išta o radnji, svetlu i boji, a **17 od 27 shotova sedelo je na
≤5 reči od plafona**. Posledica nije bila sažetost nego gubitak sadržaja: iz plafona je izvedeno
„pravilo" jednog zaključanog entiteta po shotu, pa je u tri kadra u kojima je vuk bio
`center, near-camera, large` lock potrošen na lanac, a glavni lik epizode dobio četiri reči.

**Zaobilaženje ograničenja ne sme da postane princip.** Otud tri polja umesto jednog broja:

1. **PRIMARY / SECONDARY lock** (`characters[]`, redosled). PRIMARY je vizuelni subjekt kadra
   na veličini na kojoj mu se opis vidi, i stoji u `SUBJECT` bloku — najranije mesto u promptu
   posle stila. SECONDARY (najviše dva) idu u `SUBJECT 2` i dalje. Poredak nije kozmetika:
   `PRIMARY: Fenrir / SECONDARY: Gleipnir` i obrnuto daju dve različite slike.
2. **`SCALE` blok** (S4), obavezan kad je entitet `scale_critical`. Njegov posao je da **više puta**
   tvrdi istu stvar o veličini. To nije ponavljanje koje treba skratiti — za difuzioni model je
   učestalost težina, i to je jedini način da se kaže „ovo je važnije od ostalog".
3. **`visual_priority`** (S5), rangirana lista od 3 do 5 stavki. Živi u `storyboard.json` i
   **nikad se ne upisuje u prompt**: model ne čita meta-instrukcije o važnosti, pa bi lista
   trošila budžet ne menjajući sliku. Njena vrednost je što je mašinski uporediva sa PRIMARY
   lockom — kad `visual_priority[0]` kaže „Fenrirova veličina", a `characters[0]` je `laeding`,
   S5 to prijavi. Isti nesklad je u prvoj epizodi prošao neprimećen kroz ceo BLOCKING sloj.

**Meki opseg umesto novog tvrdog.** P1 blokira samo na donjoj i gornjoj granici, a ciljni opseg
(R5) je ADVISORY, zato što se generator prema tvrdom pragu ponaša isto kao ranije — puni prompt do
plafona. Cilj nije popuniti broj reči nego pokriti vizuelne prioritete; kadar kome je dovoljno
nešto ispod mekog opsega ne treba da se razvlači, a R5 čuva da to bude odluka, a ne previd.

**Drugo podizanje, 280 → 360.** Plafon od 280 je pao na kadru koji mora da **prebroji** nešto
što narracija izgovara kao broj — dvanaest olimpijaca, svaki sa svojim amblemom (`greek-gods-part-1`,
shot 28). Lock od 40 reči plus pet kamera-blokova plus dvanaest imenovanih amblema ne staju u 280,
a jedino što se tu moglo skratiti bila je baš lista koja sliku čini tačnom: model koji ne dobije
dvanaest kotvi nacrta „krug bogova", to jest petnaest ili osamnaest figura. Pravilo je isto kao kod
`SCALE`-a — preciznost se modelu saopštava učestalošću i nabrajanjem, ne elegancijom. Plafon zato
prati sadržaj, a ne obrnuto. Meki opseg 180–260 ostaje nepromenjen: kadar preko njega i dalje pali
R5, i to je dobro — takav kadar treba da bude odluka koja se vidi u izveštaju.

**Treće podizanje, 360 → 720, zajedno sa P2 110 → 220 (2026-10-10).** Korisnik je tražio da
promptovi budu znatno opisniji i da se plafoni udvostruče. Povod je bio animation prompt: prorezi
od četiri do deset reči („the crowd moves") i poslednji prorez koji propisuje mirovanje dali su
klip koji se zamrzne posle pete sekunde, dok naracija nad njim još traje. Novi oblik animation
prompta (`prompt-templates.md`, „Pravila proreza") opisuje svaki prorez sa dve rečenice do kraja
`gen_len`-a i ne staje u 110; image prompt dobija isti odnos. Udvostručeni su i meki opsezi —
180–260 → **360–520** za image — a animation prompt dobija svoj, **150–210**, jer bez donje
granice ništa ne meri telegrafski prompt. End kartica ide 600 → **1200**.

**Četvrto podizanje, 720 → 1200, zajedno sa P2 220 → 600 i 330 → 900 (2026-12-03).** Vlasnik:
„ne postoji limit, što bolje objasnimo, dobićemo sigurniji model". Plafon od 220 je i dalje
skraćivao prozu (buffalo-jump 17 je izgubio pola proreza da bi stao), a nastavak scene
(`prompt-templates.md`, „Nastavak scene") traži da se kostim, svetlo i kamera prethodnog shota
prepišu doslovno, što košta reči. Image dobija plafon end kartice, koja u Flow-u radi; P2 preko
10s zadržava odnos 15/10. Meki opsezi R5 dobijaju gornju granicu jednaku tvrdom plafonu, pa
R5 javlja samo prekratak prompt: duži i precizniji prompt više nije signal. Plafon ostaje samo
kao zaštita od slučajno udvostručenog teksta.

**End kartica: poseban plafon, uveden kao 600, od 2026-10-10 1200.** Poslednji shot je end
kartica (`prompt-templates.md`, „End kartica") — poster koji rekapitulira celu priču: tri locka, `TITLE` i `BUTTON` blok, i cela
geografija priče po trećinama. To je ~560 reči sadržaja koji ne može da se skrati a da kartica
ne postane poslednja scena umesto priče (`heavenly-horses`, 2026-09-27). P1 na poslednjem shotu
sheme 2 zato meri `LIMITS.endCardWords` (90–1200), a R5 ga preskače. Pravilo je isto kao gore:
plafon prati sadržaj.

### 3.3.2 Still kadrovi — epizoda od slika

Slika je u Flow-u besplatna, klip nije, pa video budžet — ne pisanje i ne montaža — određuje
koliko epizoda mesečno može da postoji (`docs/reference/google-ai-plus.md`). Still kadar je
odgovor na to: jedna slika kojoj **montaža** daje pokret kamere, umesto klipa koji pokret nosi
u sebi. Epizoda sme da bude cela od slika, cela od klipova, ili mešana — režim je po shotu.

Od 21. dec 2026 postoje **tri režima**: `clip`, `still` i `scene` (3.3.3).

**`schema_version` ostaje 2.** Režim rendera i oblik prompta su dve nezavisne ose: shema
opisuje kako prompt izgleda, `render_mode` šta se renderuje. Oba nova polja su opciona sa
podrazumevanom vrednošću koja opisuje zatečeno stanje, pa svaki postojeći `storyboard.json`
ostaje validan bez ijedne izmene.

**Zašto zatvoren enum a ne izvođenje iz `tags.camera_motion`.** Izvođenje bi puklo na `pan` i
`track`: tag kaže da se kamera pomera bočno, ali ne i na koju stranu, a ta informacija postoji
jedino kao proza u bloku `SCREEN DIRECTION:`. Parsiranje engleskog unutar mašinskog ugovora radi
na 25 shotova i tiho pogrešno renderuje 26. Objekat `{kind, amount, direction}` bi dao punu
kontrolu, ali bi uveo treće mesto na kome živi namera kamere i tražio da neko po svakom shotu
bira brzinu zuma — 27 malo različitih brzina umesto jednog izgleda epizode. Otud jedan string
iz zatvorene liste, a neslaganje sa `tags.camera_motion` prijavljuje R7 (ADVISORY).

Šta na still shotu mora da stoji drugačije:

| Polje | Vrednost | Zašto |
|---|---|---|
| `source_file` | `shots/shot<shot_id>.jpeg` | Izvor shota je slika. Svaki potrošač već čita `source_file` kao „medij iz kog shot nastaje". |
| `ingredient_image` | `null` | Ingredient postoji da bi ušao u Flow klip; klipa nema. |
| `animation_prompt` | `null` | Nema šta da se animira. `null`, ne prazan string (0.5). |
| `motion_budget` | `null` | Budžet pokreta je instrukcija video modelu koliko sekundi ima; nema modela. |
| `use_in` | `0.0` | Slika nema unutrašnji tajmlajn u koji bi se ušlo od 0.5s. |
| `use_out` | `= use_len` | Posledica prethodnog. |
| `use_len` | **2.5–9.0s** | Uži raspon od klipa (T2). Obrazloženje ispod. |

`tags` (svih šest osa), `characters`, `visual_priority`, `image_prompt` i S2 blokovi rade
**potpuno isto**. Still kadar je i dalje kadar: subjekt, veličina, ugao, svetlo i zaključani
opisi važe nepromenjeno. `link_group` je dozvoljen — dissolve između dve slike radi isto kao
između dva klipa, jer `xfade` radi nad segmentima, ne nad izvorima.

**Zašto 2.5–9.0 a ne 3.0–10.0.** Raspon klipa (3.0–10.0s u planeru) za sliku ne znači ništa. Uži raspon sa nižim podom
drži tempo reza dovoljno visoko da niz slika čita kao film a ne kao slajdšou: epizoda od četiri
minuta pada na ~40–50 slika umesto 27. To je najveća poluga na to da li format radi, pa je i
jedini broj ovde koji se očekuje da se menja posle prve merene epizode. Pod je 2.5 zbog
splittera: rez kraći od toga ne može da padne na granicu rečenice u prosečnoj naraciji, pa bi
`forcedSplit` počeo da seče na proizvoljnim mestima (5.3).

**Pokret je konstanta, ne polje.** Iznos zuma (`STILL_ZOOM`, 1.15) živi u `assemble.mjs` iz
istog razloga iz kog je `still_motion` enum: jedna konstanta daje jedan prepoznatljiv izgled
epizode, a per-shot brojka daje 45 malo različitih. Izvođenje pokreta je u 5.13.

### 3.3.3 Scena — klip koji crta `scene.mjs` (od 2026-12-21)

Scena je tabla sa dokazima, Vox objašnjenje ili satelitska mapa, nacrtana iz `scenes.json` (§10) alatom
`tools/scene.mjs`, sa svakim pokretom vezanim za izgovorenu reč. U montažu ulazi kao nem klip tačne
dužine. Dizajn: `docs/superpowers/specs/2026-12-20-scene-i-naracija.md`.

| Polje | Vrednost | Zašto |
|---|---|---|
| `render_mode` | `"scene"` | Treći režim. Kao Flow klip scena bi tražila prompt, `gen_len` i kredite; preko still kadra, sliku koju niko ne vidi. |
| `scene` | ime scene, `SLUG` | Ključ u `scenes.json.scenes` i deo imena fajla. |
| `source_file` | `shots/scene-<scene>.mp4` | Fajl nosi ime scene, ne broj shota, pa ga prenumerisanje ne kvari. |
| `image_prompt`, `animation_prompt`, `gen_len`, `motion_budget`, `ingredient_image` | `null` | Nema Flow-a ni modela. |
| `still_motion` | odsutno ili `null` | Scenu ne pomera montaža; kamera je u samoj sceni. |
| `use_in` | `0.0` | Klip scene počinje sa shotom. |
| `use_len` | **3.0–30.0s** | Scena pokriva cele rečenice jednog beata i nikad se ne seče (`LIMITS.sceneUseLen`). |
| `link_group` | `null` | Scena ima sopstveni beat, pa nema s kim da se pretapa. |

Šest osa `tags` ostaje (R1–R3 ih čitaju kao i za svaki kadar). **`schema_version` ostaje 2**, iz istog
razloga kao kod still kadra: polje je opciono, a zatečeni storyboard ostaje validan. `fx.json` na
sceni je greška: scena sama crta svoj tekst.

Klip ima tačno onoliko frejmova koliko shot (±1 frejm, `lint` F1 i montaža), i nije stariji od
`scenes.json` ni od `timing.json` (montaža). Obe provere hvataju scenu koja je ostala od stare naracije.
Sadržaj scene (vrste, kolekcije, vreme, mediji) je u §10.

### 3.4 `link_group`

`null` znači samostalan shot: rez ka susedu je **hard cut**.

Kad je postavljen, vrednost je `beat_id` sopstvenog beata. Svi shotovi jednog beata sa istim
`link_group` čine A/B/C lanac koji se u montaži spaja cross-dissolve-om (podrazumevano 8 frejmova).
Posledice:

- `link_group`, kad nije `null`, **mora** da bude jednak `beat_id` tog shota. Linkovanje preko
  granice beata nije dozvoljeno — između beatova rez ostaje tvrd.
- Shotovi u istom `link_group` su **izuzeti iz R1** (pravilo razlike): namerno dele lokaciju,
  svetlo i subjekt, jer su nastavak istog kadra.
- Beat sa jednim shotom ima `link_group: null`.

### 3.5 `Tags` — šest osa pravila R1

Tačno šest ključeva, svi obavezni, svi `string`. Ovo su ose po kojima R1 meri razliku između
uzastopnih shotova, pa se **porede na jednakost** — slobodan tekst ubija pravilo.

| Ključ | Dozvoljene vrednosti |
|---|---|
| `subject_type` | `character` · `group` · `environment` · `object` · `map-diagram` · `crowd` · `architecture` |
| `shot_size` | `XLS` · `LS` · `MS` · `CU` · `ECU` · `aerial` |
| `angle` | `eye` · `low` · `high` · `overhead` · `profile` |
| `camera_motion` | `locked` · `push` · `pull` · `pan` · `track` · `parallax` · `reveal` |
| `location` | slobodan, ali **normalizovan slug** — `capitoline-hill`, `via-flaminia` |
| `time_light` | slobodan, ali **normalizovan slug** — `dawn-overcast`, `night-torchlit`, `midday-hard-sun` |

Četiri zatvorene ose su enumeracije i linter ih odbija van liste. `location` i `time_light` su
otvorene, ali moraju da poštuju `^[a-z0-9]+(-[a-z0-9]+)*$`. Bez toga bi „the Capitoline hill at
dawn" i „capitoline hill" bile dve različite vrednosti za istu stvar, pa bi R1 ćutao tamo gde
treba da laje.

**Vrednosti se biraju iz kanona epizode:** `location` treba da bude `id` iz `episode.json.locations`
kad takva lokacija postoji.

### 3.6 Katalog `device`

Slugovi su mašinski parnjak kataloga iz `docs/reference/visual-devices.md` (C02). Kad se katalog
tamo promeni, **menja se i ova lista** — to su dva prikaza iste stvari.

`animated-map` · `ledger-accumulation` · `process-cutaway` · `before-after` ·
`timeline-seasons` · `macro-object` · `silhouette` · `crowd-as-texture` · `empty-aftermath`

`null` je ispravna vrednost i znači „beat je konkretan, ilustruje se doslovno". Uređaj je obavezan
tek kad je narracija apstraktna ili zbirna (prosperitet, decenije, trgovina, rast, opadanje,
sistem, poređenje) — ta procena je kreativna i pripada `at-storyboard`/`at-qa`, ne linteru.
R3 samo **izlistava** koji su uređaji korišćeni.

### 3.7 Invarijante

Struktura:

1. `episode` odgovara imenu foldera i `episode.json.slug`.
2. `beat_id` su `B01…Bnn` bez rupa; `shot_id` su `01…nn` bez rupa, globalno, u redosledu tajmlajna.
3. `shot.beat_id` odgovara beatu u kojem shot stoji.
4. `beat.sentences` pokrivaju **sve** rečenice iz `timing.json`, svaku tačno jednom, u redosledu.

Vreme. Sve jednakosti ispod porede se sa tolerancijom `EPS = 0.0011` — vrednosti su zaokružene
na 3 decimale (0.1), pa stroga jednakost pada na zaokruživanju, ne na grešci.

5. `beat.start` / `beat.end` prepisani iz `timing.json` **neizmenjeni** (nisu frejm-poravnati),
   `dur = end - start`. Na krajevima tajmlajna to su `0.0` i `timing.duration` — i dalje vrednosti
   iz `timing.json`, samo ne iz `sentences` (5.12).
6. Beat na tajmlajnu zauzima `[q(beat.start), q(beat.end)]`: prvi shot ima `t_in = q(beat.start)`,
   poslednji `t_out = q(beat.end)`, a unutar beata `shots[i].t_out === shots[i+1].t_in`.
   Zbir `use_len` shotova beata je zato `q(beat.end) - q(beat.start)`, a **poslednji shot upija
   ostatak** kvantizacije — to je isto pravilo koje splitter iz izvornog plana već primenjuje.
7. Preko granice beatova: `poslednji_shot(Bn).t_out === prvi_shot(Bn+1).t_in`. Tajmlajn je
   neprekidan od `0.0` do `q(poslednji beat.end)`, bez rupa i preklapanja.
8. `use_out === use_in + use_len`, `t_out === t_in + use_len`.
9. `3.0 <= use_len <= 15.0` (do 2026-11-21 `10.0`; planer reza i dalje ne prelazi 10.0, vidi 5.3).
10. Sva vremenska polja shota frejm-poravnata na `fps` (0.2).
11. `abs(sum(use_len) - narration_duration) <= 0.2` (T1). Razlika nije greška: `narration_duration`
    je trajanje celog mp3 fajla, a poslednji beat se završava na kraju poslednje rečenice.

Referencijalno:

12. `shot.characters[]` sadrži samo `id`-jeve koji postoje u `episode.json`.
13. `shot.source_file` je `shots/part<shot_id>.mp4`; `ingredient_image`, kad nije `null`,
    `images/shot<shot_id>.jpeg`.
14. `link_group` je `null` ili jednak sopstvenom `beat_id`.

Režim rendera (3.3.2):

15. `render_mode` je odsutno, `null`, `"clip"`, `"still"` ili `"scene"`. Nepoznata vrednost je razlog da
    alat stane, ne nalaz — prikaz bi tiho svrstao shot u `clip`.
16. Na still shotu: `still_motion` je jedna od pet vrednosti; `animation_prompt`,
    `motion_budget` i `ingredient_image` su `null`; `use_in` je `0.0`; `source_file` je
    `shots/shot<shot_id>.jpeg`; `2.5 <= use_len <= 9.0`.
17. Na clip shotu: `still_motion` je odsutno ili `null`; ostalo kao u 13 i 9.
18. Mešanje režima unutar epizode je dozvoljeno; beat sme da nosi i still i clip shotove.
19. Scena (3.3.3) ima sopstveni beat sa tačno jednim shotom i nikad nije u `link_group`-u;
    `3.0 <= use_len <= 30.0`, `use_in` je `0.0`, `source_file` je `shots/scene-<scene>.mp4`.

### 3.8 Primer

Kanonski primer živi u `tests/fixtures/` i **on je merodavan** — kad se ovaj dokument i fixture
raziđu, prvo se proverava da nije shema ta koja je ostala nedorečena, pa se tek onda popravlja fixture.

| Fajl | Sadržaj |
|---|---|
| `tests/fixtures/storyboard.sample.json` | 2 beata, 3 shota, jedan `link_group` par (B01 A/B), jedan samostalan shot sa `device: "macro-object"` |
| `tests/fixtures/episode.sample.json` | manifest koji ide uz njega — jedan lik, jedna lokacija, jedan rekvizit, sva tri sa `locked_description` |

`episode.sample.json` nije tražen u C01, ali bez njega `storyboard.sample.json` ne može da zatvori
**C1** ni invarijantu 12 — `locked_description` i spisak dozvoljenih `id`-jeva žive u manifestu.
Fixture par je provereno usklađen sa ovom shemom; izmerene vrednosti:

```
locked_description  brennus 28 · capitoline-hill 31 · bronze-scales 27 reči   (25–40 ✓)
shot 01  P1=152  P2=93  use_len=7.25   t=0.000 → 7.250
shot 02  P1=135  P2=91  use_len=7.375  t=7.250 → 14.625
shot 03  P1=146  P2=86  use_len=8.5    t=14.625 → 23.125
T1: sum(use_len)=23.125  narration_duration=23.18  drift=0.055s  (≤0.2 ✓)
```

---

## 4. Pokrivenost BLOCKING tabele

Obaveza iz C01: svaka provera iz BLOCKING tabele izvornog plana mora da ima polje u kojem živi.
Tabela je prođena red po red.

| # | Provera | Prag | Polja koja je nose | Pokriveno |
|---|---|---|---|---|
| **M1** | režim rendera: `still_motion` važeći na still shotu, odsutan na clip shotu, `ingredient_image` prazan na still shotu; **na sceni: `scene` je slug, `source_file` je `shots/scene-<scene>.mp4`, a `still_motion`, `ingredient_image`, `gen_len`, `image_prompt`, `animation_prompt` i `link_group` su `null`** | — | `shot.render_mode`, `shot.still_motion`, `shot.ingredient_image`, `shot.scene` | da |
| **T1** | pokrivenost tajmlajna: gapovi / preklapanja / `sum(use)` vs trajanje narracije | ±0.2s | `shot.t_in`, `shot.t_out`, `shot.use_len`, `beat.start`, `beat.end`, `storyboard.narration_duration` | da |
| **T2** | `use_len` u granicama; na still shotu i sceni i `use_in = 0` | clip 3.0–15.0s (iznad 10.0 javlja R8); **still 2.5–9.0s**; **scena 3.0–30.0s** | `shot.use_len`, `shot.use_in`, `shot.render_mode` | da |
| **T3** | `motion_budget` prisutan kad `use_len < 9.0`; **na still shotu mora da bude `null`** | — | `shot.motion_budget`, `shot.use_len`, `shot.render_mode` | da |
| **S1** | zabranjene prostorne fraze bez screen-position klauzule; na still shotu samo image prompt | — | `shot.image_prompt`, `shot.animation_prompt` | da |
| **S2** | obavezni blokovi `CAMERA`, `FRAME LAYOUT`, `FACING`, `SCREEN DIRECTION`, `NOT IN FRAME`; **shema 2 uz njih `SUBJECT` i `DETAIL`** | — | `shot.image_prompt` | da |
| **S3** | reči koje impliciraju rez unutar klipa (`then`, `later`, `afterwards`, `cuts to`, `meanwhile`); na still shotu se ne meri | — | `shot.animation_prompt` | da |
| **S4** | blok `SCALE` kad shot nosi `scale_critical` entitet (shema 2) | — | `shot.characters[]` → `episode.json.*.scale_critical`, `shot.image_prompt` | da |
| **S5** | hijerarhija lockova (shema 2): PRIMARY u `SUBJECT`, najviše 3 locka, `visual_priority` 3–5 stavki sa PRIMARY na vrhu | — | `shot.characters[]`, `shot.visual_priority`, `shot.image_prompt` | da |
| **P1** | dužina image prompta | shema 1: 90–160; **shema 2: 90–1200** reči, i poslednji shot (end kartica) | `shot.image_prompt` + `countWords` (0.6) | da |
| **P2** | dužina animation prompta; **na still shotu prompta ne sme biti** | 60–600 reči; 60–900 kad je `gen_len` > 10s | `shot.animation_prompt` + `countWords` (0.6), `shot.render_mode` | da |
| **T4** | `gen_len` je član `GEN_TIERS` i ne kraći od `use_len`; **na still shotu `null`**; animation prompt imenuje istu brojku (`… the <gen_len>s generation`). Da li je **najmanji** koji pokriva `use_len` je R8, ne T4 | cela sekunda 3–15s | `shot.gen_len`, `shot.use_len`, `shot.render_mode`, `shot.animation_prompt` | da |
| **C1** | `locked_description` doslovno u svakom shotu gde lik učestvuje | — | `shot.characters[]` → `episode.json.{characters,locations,key_props}[].locked_description`, traži se u `shot.image_prompt` po `normalize` (0.7) | da |
| **F1** | svaki shot ima svoj `shots/partNN.mp4`, izvor ≥ `use_out`; **na still shotu: `shots/shotNN.jpeg` postoji i čita se**; **na sceni: klip traje koliko shot, ±1 frejm, inače „pusti node tools/scene.mjs … --only <scene>"** | — | `shot.source_file`, `shot.use_out`, `shot.render_mode` (+ `probe()` iz `ffmpeg.mjs`) | da |

**Grananje ide po shotu, ne po shemi.** `schema_version` bira P1 plafon i S2 blokove;
`render_mode` bira granu u M1, T2, T3, S3, P2 i F1. Scena (3.3.3) ide svojom granom: meri se samo M1, T2, T3 i F1, a ADVISORY R4–R11 i C2 je ne vide (nema prompt ni cenu). To su dve nezavisne ose i namerno se ne
mešaju — inače bi svaka kombinacija tražila novu verziju sheme. Sedam provera (T1, S1, S2, S4,
S5, P1, C1) ne zna ni za jednu od te dve.

**M1 je jedina provera dodata posle C06.** Bez nje `still_motion` nema pravilo koje ga meri:
pogrešna vrednost bi pala tek u montaži, a `still_motion` na clip shotu ne bi pao nikad — slika
bi mirno stajala, a niko ne bi znao zašto. Stoji **prva** u redosledu izveštaja, jer režim
odlučuje po kojim su se pravilima merila ostala.

Tri stvari koje je ovaj prolaz otkrio i koje su zbog toga u shemi:

- **T1 bez `t_in`/`t_out` ne postoji.** Izvorno nabrajanje shot polja imalo je samo `use_*`, koja su
  koordinate *unutar Flow klipa*. Gap na tajmlajnu se iz njih ne vidi. Otud dve odvojene vremenske ose (3.3).
- **F1 traži `source_file` po shotu, ne izvedeno ime.** Zato je putanja upisana, a invarijanta 13
  samo zahteva da prati konvenciju — kad shot mora da se regeneriše pod drugim imenom, ugovor se ne lomi.
- **C1 mora da zna gde da traži.** `shot.characters[]` nosi `id`-jeve iz **sva tri** niza
  `episode.json`-a, ne samo iz `characters` — lokacije i ključni rekviziti se zaključavaju istim mehanizmom.

### 4.1 ADVISORY sloj — gde polja stoje

Ne blokira montažu, ali čita iste podatke.

| # | Signal | Polja |
|---|---|---|
| R1 | pravilo razlike (šest osa) | `shot.tags.*`, izuzeće preko `shot.link_group` |
| R2 | miks tipova shotova | `shot.tags.subject_type` |
| R3 | korišćeni vizuelni uređaji | `beat.device` |
| R4 | ponavljanje n-grama > 12 reči | `shot.image_prompt`, `shot.animation_prompt`, **minus** svi `locked_description` iz `episode.json`, kanonski style string iz `docs/reference/style-string.md` i fiksne `PRESERVE`/`FORBID` linije iz `docs/reference/prompt-templates.md` |
| R5 | prekratak prompt: image ispod 360 (bez end kartice), animation ispod 150, a ispod 200 kad je `gen_len` > 10s (bez still shotova); gornja meka granica je od 2026-12-03 jednaka tvrdom plafonu; shema 2 | `shot.image_prompt`, `shot.animation_prompt` + `countWords` |
| R6 | `SCREEN DIRECTION` popunjen negacijom (shema 2) | `shot.image_prompt`, lista D iz `docs/reference/camera-language.md` |
| R7 | `still_motion` se ne slaže sa `tags.camera_motion` (samo still shotovi) | `shot.still_motion`, `shot.tags.camera_motion` |
| R8 | cena generisanja (Omni 1.2): klip čiji je `use_len` preko 10s (6 kr/s umesto 3, uz cenu iste dužine u dva klipa) i `gen_len` veći od najmanjeg koji pokriva `use_len` (bačene sekunde × 3 kr) | `shot.use_len`, `shot.gen_len`, `shot.render_mode`, `GEN_COST` iz `tools/contract.mjs` |
| R9 | dvosmislena reč: `or`, `either` ili kosa crta u promptu (od 2026-12-03). `locked_description` se iz prompta briše i meri jednom, kao `lock <id>`; nazivi blokova (`WEARING/PROPS:`) se ne mere. Signal, ne nalaz, jer ih završene epizode već nose; na shotu koji se piše ili prepisuje at-qa ga čita kao nalaz | `shot.image_prompt`, `shot.animation_prompt`, `locked_description` iz `episode.json` |
| R10 | glagol pokreta koji video model čita doslovno (od 2026-12-08): neživ subjekat (`heap`, `pile`, `mound`, `bodies`, `carcass`, `corpse`, `statue`, `skeleton`, `the dead`) iza koga u istoj klauzi stoji glagol živog bića (`rises`, `climbs`, `shifts`, `stirs`, `walks`, `reaches`, `stands up`, `comes alive`, `lifts its head`…), i vertikalni glagol uz horizontalan pravac (`climbs along`, `climbs across`, `boulder to boulder`; svetlo, senka i dim su izuzeti). Liste su u `contract.mjs` (`R10_*`). Meri se samo animation prompt, bez fiksnih `PRESERVE`/`FORBID` linija. Signal, ne nalaz, jer smisao rečenice nije jednoznačno merljiv; na shotu koji se piše ili prepisuje at-qa ga čita kao nalaz | `shot.animation_prompt` |
| R11 | pogled preko dubine (od 2026-12-22): u `FRAME LAYOUT` liniji je na jednoj strani (prefiks segmenta: leva ili desna trećina, ivica, ugao) segment sa `near-camera`, a na suprotnoj segment sa `medium` bez `near-camera`; `FACING` linija ima i `screen-left` i `screen-right`, a nema `from behind`, `back`, `backs` ni `over the shoulder`. Liste su u `contract.mjs` (`R11_*`). Meri se image prompt clip i still shota, ne end kartica (poslednji shot). Signal, ne nalaz, jer „razgovor na par koraka" nije jednoznačno merljiv; na shotu koji se piše ili prepisuje at-qa ga čita kao nalaz (`camera-language.md`, tvrdo pravilo 4) | `shot.image_prompt` |
| C2 | broj multi-visual klipova; **imenilac su samo klipovi** | **nema polje**; meri se iz `shot.animation_prompt` — vidi 5.6 tačka 11 |

**R4 protiv C1.** C1 *zahteva* da isti blok od 25–40 reči stoji u svakom shotu gde se lik pojavljuje;
R4 kažnjava >12 uzastopnih identičnih reči. Bez izuzeća bi R4 lajao na svaki ispravan storyboard.
Zato R4 pre poređenja izbacuje `locked_description` stringove i kanonski style string iz teksta.
C07 je našao i **treći** izvor iste vrste: fiksne `PRESERVE`/`FORBID` linije animation šablona, od
kojih `PRESERVE` sama nosi tačno 13 reči. Sva tri izvora su izuzeta; vidi 5.6 tačke 2–4.

---

## 5. Odluke i otvorene stavke

### 5.1 Odluke donete u C01 (obavezujuće)

1. **Brojanje reči** (0.6) — belinom razdvojeni tokeni sa bar jednim alfanumeričkim znakom;
   **nazivi blokova se broje**. Važi za P1, P2 i za 25–40 reči `locked_description`-a.
2. **„Doslovno" za C1** (0.7) — sažeta belina, ignorisana veličina slova, poređenje kao podstring
   **`image_prompt`-a**, ne `animation_prompt`-a.
3. **Dve vremenske ose** — `t_in`/`t_out` (tajmlajn) uz `use_in`/`use_out` (klip). Dodato u odnosu
   na izvorno nabrajanje.
4. **`schema_version` i `fps` u korenu** `storyboard.json`-a. Dodato.
5. **`endcard_file` u `episode.json`** — četiri postojeće epizode drže end card pod tri različita
   imena (`endKartica.jpeg`, `endCard.jpeg`, `endKartica.png`); `assemble.mjs` mora da ga nađe iz manifesta.
6. **`shot_id` je string sa vodećom nulom**, ne broj.
7. **`link_group` ne prelazi granicu beata.**
8. **Frejm-poravnanje važi samo za `storyboard.json`**, nikad za `timing.json`.

### 5.2 Otvorene stavke, svesno prosleđene dalje

- ~~**C2 (broj multi-visual klipova) nema polje**~~ — **zatvoreno u C07**, vidi 5.6 tačka 11.
  Izabrana je druga mogućnost: linter ga izvodi iz `animation_prompt`-a, po deklaraciji iz
  `visualPromptEngine.md`. Novo polje se ne dodaje, `schema_version` ostaje 1.
- ~~**Konvencija ofseta nule u narraciji**~~ (`0.025057s`) — **zatvoreno u C05**, vidi 5.4.
  C09 nasleđuje odluku, ne bira je ponovo.
- ~~**Ivica algoritma sečenja beata**~~ — **zatvoreno u C04**, vidi 5.3.
- **Katalog uređaja (3.6) i lista blokova u S2** dupliraju sadržaj koji je izvor istine u
  `docs/reference/` (C02). Kad se tamo promene, menjaju se i ovde.

### 5.3 Odluke donete u C04 (obavezujuće) — ponašanje splittera

Izvor istine je `tools/timeline.mjs`; ovde stoji ono što ostatak lanca sme da pretpostavi.

**1. Gde tačno pada rez između dve rečenice.** Rez je uvek `start` **sledeće** rečenice, nikad
`end` prethodne. Pauza između dve rečenice time pripada shotu koji se završava, a novi shot
počinje tačno na prvoj reči. Razlog je invarijanta 5 (granice su vrednosti prepisane iz
`timing.json` neizmenjene — `start` sledeće rečenice to jeste, sredina pauze nije) i invarijanta 7
(tajmlajn bez rupa, pa pauza mora nekom da pripadne).

**2. Beatovi popločavaju tajmlajn.** Ista konvencija važi i na granici beatova:
`beat.end` je `start` prve rečenice **sledećeg** beata, a poslednji beat se završava na `end`
svoje poslednje rečenice. Prvi beat počinje na `0.0`, ne na `sentences[0].start` — narracija
epizode *night-when-rome-almost-fell* počinje na `0.025057s`, a tajmlajn mora da krene od nule;
ta tišina se pripaja prvom shotu. (Da li se ofset oduzima pri lepljenju audia i dalje je odluka
C05/C09 — ovde se samo ne pravi rupa.)

**3. Izbor broja shotova.** Umesto petlje `n = ceil(D/9)` pa „smanji n ako je grupa < 3.0s",
splitter rešava jednu optimizaciju nad podelama na granicama rečenica:

```
minimizuj  Σ (use_len_i − targetShot)²    uz   minShot ≤ use_len_i ≤ maxShot
```

`maxShot` ostaje **10** i posle Omni 1.2 (generisanje do 15s): iznad 10s sekunda kosta duplo, pa
planer sam ne pravi klip skuplji od dva kraća. Epizoda kojoj scena zaista traži jedan kadar od
11–15s podiže `maxShot` u `tools/config.json` (najviše `LIMITS.useLen.max`); svaki takav klip posle
prijavljuje R8.

Broj shotova nije zadat unapred nego ispada iz rešenja. Ishod je isti kao verbatim algoritam na
svim slučajevima iz izvornog plana (4.6s → 1; 23.4s → 3; 11.5s → 2×5.75; 20s → 3×6.67, ne 2×10),
ali „grupe najbliže jednake" i „najmanje odstupanje od 8s" postaju jedan kriterijum umesto dva
koja mogu da se posvađaju, a `minShot` je tvrdo ograničenje pa se podela sa prekratkom grupom
nikad ne razmatra. **`minShot` je jači od „rez na granici rečenice"**: podela `(2.5)(8)(8)` se
odbija i radije se seče unutar rečenice.

**4. Beat koji se ne može iseći na granicama rečenica** (30.5s / dve rečenice; jedna rečenica od
12s). `sliceBeat` **nikad ne baca** zbog trajanja — spušta se niz četiri nivoa i diže upozorenje:

| Nivo | Kandidati za rez | Upozorenje |
|---|---|---|
| 1 | granice rečenica | — |
| 2 | granice reči iz `timing.json.words` | `intra-sentence-cut` |
| 3 | mreža od 0.25s unutar rečenice (kad za nju nema reči) | `blind-cut` |
| 4 | jednaka podela, bez obzira na granice | `forced-split` |

Niži nivo se koristi samo kad viši nema rešenje — kazna po rezu je za red veličine iznad najgore
kvadratne kazne, pa nivoi ne mogu da se pomešaju.

**5. Upozorenja nisu prekršaji sheme.** Storyboard nastao rezom unutar rečenice i dalje zadovoljava
invarijantu 9 (svi shotovi ostaju u 3.0–15.0s; planer ih drži u 3.0–10.0s) i prolazi BLOCKING. Upozorenja su podaci
(`{ code, message, beat_id, sentence_id, at }`) koje `at-storyboard` prikazuje korisniku da odluči
hoće li da prepravi beat mapu. Jedini izuzetak je **`beat-too-short`**: beat kraći od `minShot`
dobija jedan shot ispod 3.0s, T2 će ga s pravom prijaviti, a popravka je spajanje beatova u beat
mapi — ne u splitteru.

**6. Dva upozorenja koja diže `planTimeline`, ne `sliceBeat`.** `beat-coverage` — beat mapa ne
pokriva sve rečenice iz `timing.json` tačno jednom i u redosledu (invarijanta 4). `narration-tail` —
`timing.duration` je više od 0.2s duži od kraja poslednjeg beata, pa rep tišine u `narration.mp3`
ostaje bez slike i invarijanta 11 (T1) pada. ~~Splitter tu ne sme sam da odluči… pripada C09.~~ —
**zatvoreno u C13, vidi 5.12**: rep se pripaja poslednjem beatu isto kao što se tišina na početku
pripaja prvom, `narration-tail` ostaje sa nepromenjenim značenjem, a normalan ishod je novo
upozorenje `tail-absorbed`.

### 5.4 Odluke donete u C05 (obavezujuće) — alignment i nula na tajmlajnu

Izvor istine je `tools/align.mjs`; ovde stoji ono što ostatak lanca sme da pretpostavi.

**1. Nula na tajmlajnu je prvi dekodirani sempl. Ofset se ne oduzima.** `narration.mp3`
epizode *night-when-rome-almost-fell* ima `start: 0.025057` u kontejneru (mp3 encoder delay).
ffmpeg pri dekodovanju u wav (align.mjs) i pri lepljenju audia u montaži (C09) oba počinju od
prvog sempla i oba odbacuju taj ofset, pa je konvencija ista na oba kraja lanca i drifta nema.
Iz toga slede dve obaveze:

- **C09 nikad ne koristi `-copyts`** nad narracijom, niti sam dodaje/skida ofset.
- `timing.duration` je trajanje **na toj istoj osi**: `probe().duration − probe().start`, a kad
  je ASR run izmerio dekodirano trajanje, uzima se ono (tačnije je od dve decimale koje ffmpeg
  ispisuje) — uz proveru da se dve vrednosti slažu u granici od 0.5s. Za Rome: kontejner kaže
  217.21s uz start 0.025057, dekodirano je 217.182s, i u `timing.json` ide 217.182.

Tišina pre prve reči ostaje deo tajmlajna i pripada prvom shotu (5.3, tačka 2).

**2. Tekst je iz skripte, vreme iz ASR-a.** Poravnanje ide Needleman–Wunsch-om nad
normalizovanim tokenima, skorovi `match +1 / mismatch −1 / gap −1`. Bitan je odnos: zamena
košta −1, a par brisanje+umetanje −2, pa se pogrešno čuta reč poravna sa reči iz skripte i time
ipak dobije vreme, umesto da se raspadne na dve rupe. `sentence.text` i `word.word` uvek dolaze
iz skripte; ASR ne prepisuje ništa.

**3. Normalizacija tokena.** Mala slova; sve što nije slovo ili cifra otpada (`Rome,` → `rome`,
`B.C.` → `bc`, apostrof otpada bez deljenja reči: `don't` → `dont`); crtica, en/em crta, kosa
crta i donja crta **dele** reč (`eye-level` → `eye`, `level`); `&` → `and`, `%` → `percent`;
ceo broj se **širi u reči** (`390` → `three hundred ninety`, `3.5` → `three point five`,
`1st` → `first`). Širenje se primenjuje na obe strane, pa se `390` i „three hundred ninety"
poklapaju bez obzira ko je koji oblik napisao. Poznato ograničenje: godine izgovorene u
parovima („fourteen fifty three") poklapaju se samo delimično sa kardinalom.

**4. Segmentacija skripte.** Naslovi (`#`…`######`) nisu narracija i izbacuju se, ali **jesu
granica pasusa**; sve ostalo je izgovoreni tekst. Rečenica se prekida na `.` `!` `?` `…` (uz
opciono zatvaranje navodnika) kad iza sledi belina pa veliko slovo ili cifra — zato decimale
(`3.5`), skraćenice pred malim slovom (`390 B.C. the Gauls`) i `...` pred malim slovom ne dele.
Za skraćenicu pred velikim slovom postoji lista (`Mr.`, `Dr.`, `B.C.`, `U.S.`, …) plus pravilo
da je jedno slovo uvek inicijal (`J. R. Smith`). Prazan red deli rečenice i bez interpunkcije.

**5. `confidence`.** Reč dobija ASR verovatnoću kad se njen normalizovani token poklopi sa
skriptom, inače **0** — i kad je whisper čuo drugu reč i kad je nije čuo uopšte. Rečenica je
prosek po svojim rečima (2.2). Prag 0.85 time znači „bar 85% reči je prepoznato tačno onako
kako piše u skripti", što je i mera koliko se sme verovati njenim granicama.

**6. Reč bez ijednog ASR parnjaka** dobija vreme **linearnom interpolacijom** kroz rupu između
susednih poznatih vremena. Kad je rupa nulte dužine (whisper je preskočio celu rečenicu bez
pauze), reči dobijaju po 1ms i tajmlajn se pomera unapred — 1ms je ispod frejma (41ms na 24fps),
a rečenica je ionako prijavljena upozorenjem.

**7. `outro_start`** je `start` prve rečenice ispod naslova `## OUTRO`; bez tog naslova je
`null`. Legacy epizoda bez `script.md` se poravnava na sopstveni transkript
(`align.mjs --asr-script`) i tada je `outro_start` uvek `null`.

**8. Upozorenja `align.mjs`-a nisu prekršaji sheme**, isto kao kod splittera (5.3, tačka 5):
`gap` (pauza između rečenica preko 1.5s), `low-confidence` (rečenica ispod 0.85, uz predlog
`--model medium.en`) i `unheard` (rečenica koju whisper nije čuo, pa joj je vreme interpolirano).

**9. Keš ASR-a je obavezan.** `episodes/<slug>/.cache/asr-words.json` (gitignorisan) drži reči,
model i izmereno trajanje. Keš snimljen drugim modelom se ne koristi; `--force` ga preskače uvek.
Whisper izlaz se nikad ne štampa u konzolu — samo agregati.

**Mereno na epizodi Rome (217.182s, small.en, CPU int8, beam 5):** whisper run **48.4s**
(~4.5× brže od realnog vremena), 479 reči, 43 rečenice, poklapanje sa sopstvenim transkriptom
100%, nijedan gap preko 1.5s, nijedna rečenica ispod 0.85. Zbir trajanja rečenica je 179.3s —
razlika do 217.2s su stvarne pauze između rečenica (invarijanta 4), ne greška alignmenta.

### 5.5 Odluke donete u C06 (obavezujuće) — BLOCKING linter

Izvor istine je `tools/lint.mjs` (provere) i `tools/contract.mjs` (helperi i rečnici); ovde stoji
ono što ostatak lanca sme da pretpostavi. Linter je autoritet za tehničku ispravnost i **ništa
više** — ADVISORY sloj je C07 i u izveštaju stoji kao prazna sekcija.

**1. Kanonski helperi žive u `tools/contract.mjs`, ne u `tests/check-fixtures.mjs`.** §0 je tražio
da ih `lint.mjs` preuzme odatle; doslovno to nije izvodljivo, jer `check-fixtures.mjs` radi ceo
posao na uvozu (čita fixture, štampa, zove `process.exit`) pa bi `import` iz njega oborio linter —
a `tools/` bi zavisio od `tests/`. Namera (jedna definicija, ne dve) ispunjena je novim modulom:
`countWords`, `normalize`, `q`, `isFrameAligned`, `round3`, `EPS`, `TAGS`, `DEVICES`, `SLUG`,
`S2_BLOCKS`, `S3_WORDS` i `LIMITS` su tamo, a `check-fixtures.mjs`, `lint.mjs` i `timeline.mjs`
ih uvoze. Vrednosti su nepromenjene — konsolidacija, ne redefinicija.

**2. S1 liste se čitaju iz `camera-language.md` u vreme izvršavanja.** `loadCameraLanguage()`
parsira blokove koda iz odeljka „Liste koje provera S1 konzumira". Pravilo se time menja na jednom
mestu — u dokumentu. Format tog odeljka je zato API, a ne stil (`camera-language.md` §C).
Prazna ili nepročitana lista **baca**, nikad ne prolazi tiho: nečujno ugašen S1 je gori ishod od
pada alata.

**3. „Ista rečenica" za S1 je izvršno definisana.** Segment je tekst između preloma reda **ili**
rečenične interpunkcije (`.` `!` `?` `…`) iza koje sledi belina. Prelom reda je granica sam za
sebe, jer se blokovi prompta ne pišu uvek sa tačkom na kraju; tačka bez beline (`6.5s`) ne deli.
`image_prompt` i `animation_prompt` se segmentiraju **odvojeno** — klauzula na početku animation
prompta ne otključava frazu sa kraja image prompta. Poređenje ide po granici reči, pa `far` u
„farmers" ne otključava ništa.

**4. T3 proverava i broj u promptu.** `prompt-templates.md` traži da `MOTION BUDGET:` linija nosi
isti broj kao `shot.motion_budget`, i to pripisuje proveri T3. Linter to sprovodi: kad
`motion_budget !== null`, animation prompt mora da ima tu liniju i broj mora da se poklopi.
Kad je `motion_budget` `null` (`use_len >= 9.0`), linija se ne proverava.

**5. F1 meri na osi prvog dekodiranog sempla.** Dostupno trajanje klipa je
`probe().duration − probe().start`, ista konvencija kao za narraciju u 5.4 tačka 1 — `ffmpeg -ss`
nad izvorom računa odatle, pa kontejnerski ofset ne sme da se broji kao materijal. Tolerancija je
**jedan frejm** na `storyboard.fps`. Nedostajući fajl, nečitljiv fajl i fajl bez prijavljenog
trajanja su nalazi, ne padovi alata.

**6. `--no-media` preskače F1.** Linter se pušta i pre nego što ijedan klip postoji (posle
`at-storyboard`, pre Flow-a); tada bi F1 dao po jedan nalaz na svaki shot i zatrpao stvarne
nalaze. Zastava to isključuje i **piše u izveštaj** da je F1 preskočen. Ostalih devet provera su
čista funkcija dva JSON-a i uvek rade.

**7. Pokvaren oblik ulaza nije nalaz nego pad.** `assertShape` prvo proverava da su obavezna polja
prisutna i baca sa spiskom svih problema odjednom. Bez toga bi linter pao na `undefined` usred T1
i prijavio nešto što nema veze sa stvarnim problemom. Nalaz je uvek izjava o **sadržaju**, ne o
obliku.

**8. Nalaz nosi izmerenu i očekivanu vrednost** kao zasebna polja
(`{ code, where, message, measured, expected }`), ne samo u tekstu poruke. Izveštaj bez izmerene
vrednosti ne može da se iskoristi za popravku. Nalazi se sortiraju redosledom BLOCKING tabele
(T1 → F1), pa unutar koda po `where`.

**9. `qa-report.md` je generisan artefakt** — gitignorisan i za epizode i za fixture-e. Prepisuje
se pri svakom pokretanju; nikad se ne menja ručno, isto pravilo kao za `storyboard.md`.

**10. Fixture-i su folderi epizoda, ne pojedinačni JSON-ovi.** `tests/fixtures/good-episode/` i
`bad-episode/` nose `episode.json`, `storyboard.json` i `shots/partNN.mp4`, jer je definicija
gotovog u C06 komanda nad folderom (`node tools/lint.mjs tests/fixtures/bad-episode`). Klipovi su
16×16 crni `testsrc`, ~2 KB po fajlu (~14 KB ukupno) i **jesu u gitu**, uz izuzetak u
`.gitignore` — bez njih se F1 ne može pustiti iz komandne linije, a fixture koji traži korak
generisanja pre upotrebe nije fixture. Prava medija ostaje van gita.

**11. Loš fixture obara tačno četiri provere** — S1, S2, T2, C1 — po jednu na svakom od četiri
shota, i nijednu drugu; dobar fixture prolazi svih deset sa nula nalaza i u shotu 01 nosi
izbrojane primere promptova iz `prompt-templates.md` **doslovno** (151 / 90 reči). Ako ti primeri
ikad obore P1 ili S1, greška je u linteru ili u template-u, ne u fixture-u — test to i tvrdi.
Shot 02 dobrog fixture-a namerno nosi zabranjenu frazu **otključanu** listom B, da se lista B vidi
i na primeru koji prolazi, ne samo na onom koji pada.

**12. `use_len` od 1.2s nije predstavljiv na 24fps.** Plan traži shot od 1.2s kao okidač za T2;
`1.2 × 24 = 28.8`, pa bi takav shot razbio frejm-poravnanje (invarijanta 10) i povukao lažne T1
nalaze na granicama beata. Fixture zato koristi najbližu frejm-poravnatu vrednost, **1.208s**
(29 frejmova). Provera koja se time demonstrira je ista.

### 5.6 Odluke donete u C07 (obavezujuće) — ADVISORY linter

Izvor istine je `tools/lint.mjs` (signali) i `tools/contract.mjs` (rečnici i izuzeća). Ovaj sloj
meri i prikazuje; **ne menja exit code ni u jednom slučaju**. Vodeće načelo izvornog plana:
šumni linter koji stalno laje naučiš da ignorišeš.

**1. ADVISORY ne ulazi u `findings`.** `lintEpisode` vraća `{ findings, signals }` kao dva
odvojena niza, a `main()` računa exit code isključivo iz `findings`. Signal nema polje `expected`:
R2/R3/C2 su mere bez praga, a „očekivana vrednost" za R1 i R4 bila bi režiserska odluka, ne
činjenica. Nosi `{ code, where, message, measured }`.

**2. R4 izuzima tri izvora, ne dva.** Plan imenuje `locked_description` (C1) i kanonski style
string. Treći je nađen na kanonskom primeru iz `prompt-templates.md`: fiksne `PRESERVE` i `FORBID`
linije. Šablon ih zove „fiksne linije, ne šablon za popunjavanje", a `PRESERVE` sama nosi **tačno
13 reči** — dakle sama obara prag „>12" — i stoji doslovno u svakom animation promptu. Bez tog
izuzeća R4 laje na svaki ispravan storyboard, iz istog razloga kao kod `locked_description`-a.
Provereno na `good-episode` fixture-u: bez njega par shot 01 ↔ shot 02 daje nalaz od 25 reči.

**3. Izuzeća se čitaju iz `docs/reference/` u vreme izvršavanja**, isto kao S1 liste (5.5 tačka 2).
Style string dolazi iz `style-string.md` (prvi blok koda koji počinje sa `STYLE:`), fiksne linije
iz `prompt-templates.md` (odeljak „Animation template"). Promena stringa u dokumentu automatski
menja ono što R4 briše. Nepročitan izvor ili izvor promenjenog oblika **baca**, nikad ne prolazi
tiho — tiho izgubljeno izuzeće ne gasi proveru nego je pretvara u lajanje.

**4. Rez izuzeća deli tekst, ne spaja ga.** Kad se fraza izbaci, ostatak se ne slepljuje: na mesto
reza ide barijera, pa n-gram ne može da nastane od reči pre i posle izuzete fraze. Bez toga bi
brisanje 28-rečnog opisa samo po sebi proizvodilo lažne nalaze.

**5. R4 poredi promptove različitih shotova.** Image i animation prompt istog shota idu dvama
različitim generatorima i nikad se ne vide zajedno, pa njihovo preklapanje ništa ne košta; kroz
shotove je ono od čega epizoda izgleda isto od početka do kraja. Po paru se prijavljuje **najduži**
niz, jedan signal; prikaz se skraćuje na 20 reči, izmerena vrednost ostaje puna.

**6. R4 meri tok tokena celog prompta — prelome reda i nazive blokova uključivo.** Segmenti se
prave isključivo na mestima izuzetih fraza. Posledica: identična linija od 14 reči koju u oba
prompta prati obavezni blok `CAMERA:` broji se kao 15, jer je naziv bloka stvarno ponovljena reč.
Barijera na svakom prelomu reda bi tu jedinicu skinula, ali bi sakrila stvaran slučaj — dve
uzastopne identične linije od po osam reči jesu šesnaest ponovljenih reči, a razdvojene bi obe
pale ispod praga.

**7. `r4Tokens` skida interpunkciju sa ivica tokena.** `image.` i `image` su ista reč. Bez toga bi
izuzeće promašilo svaku liniju koju prompt završava tačkom, a šablon ne — `prompt-templates.md`
piše `PRESERVE` bez tačke, `good-episode` sa njom.

**8. R1 izuzima linkovane shotove i iz para i iz lanca.** Isti `link_group` (3.4) prekida lanac
eskalacije, inače bi A/B/C lanac sam sebe eskalirao. `link_group: null` na oba shota **nije** isti
link_group — `null === null` bi izuzeo ceo storyboard.

**9. R1 eskalacija ide preko granice beata.** „Uzastopni shotovi" znači redosled tajmlajna, ne
ugnežđenost u beat. Dva praga su nezavisna: par se flag-uje na ≤1 različitu osu **od šest**,
eskalacija na 3+ uzastopna shota koji dele **tri** ose (`subject_type` + `location` + `time_light`).
Eskalacije se u izveštaju štampaju pre parova.

**10. R2 prikazuje i vrednosti sa nulom**, i to slugovima iz 3.5, ne prevodom — slug je ono što
stoji u JSON-u i što autor menja. Nepoznata vrednost se prikazuje na kraju liste umesto da nestane
u zbiru; time se tipfeler u tagu vidi bez nove BLOCKING provere.

**11. C2 nema polje u shemi; meri se iz `animation_prompt`-a.** Zatvara otvorenu stavku iz 5.2.
Klip je multi-visual kad prompt to **deklariše** rečnikom iz `visualPromptEngine.md` §16/§30/§37
(fajl je obrisan u C12; lista ispod je njegova cela sadržina za ovu proveru) —
`OPENING VISUAL`, `MIDDLE VISUAL`, `FINAL VISUAL`, `VISUAL TRANSITION`, `VISUAL SEQUENCE`,
`TRANSITION 1`, `TRANSITION 2`, `CINEMATIC TRANSITION` — verzalom, istim mehanizmom kao S2 blokovi.
Samodeklarisani `multi_visual: boolean` bi merio samo to šta je autor upisao (5.2 to i kaže), a uz
to bi dizao `schema_version` zbog signala koji prikazuje broj. **`schema_version` ostaje 1.**
Napomena koja ide uz brojku: aktuelni animation template u `prompt-templates.md` **nema**
multi-visual oblik, pa je danas tačan odgovor uvek 0. Kad ga C11 doda, brojač počinje da radi bez
ijedne izmene u linteru.

**12. `assertShape` sada traži i `shot.link_group`, `shot.tags` (svih šest osa kao stringove) i
`beat.device`.** ADVISORY ih čita. Kad `tags` nedostaje, `undefined === undefined` znači „shotovi
dele osu" — R1 bi merio ništa i ćutao. Tiho ugašen signal je gori ishod od pada alata, isto pravilo
kao za S1 liste. Polja su ionako obavezna po 3.2 i 3.3; C06 ih nije tražio samo zato što ih nijedna
BLOCKING provera nije čitala.

**13. Izveštaj se grupiše po kodu, ne po shotu.** Svih pet pododeljaka je uvek prisutno; prazan
kaže „Nema signala." R4 i C2 nose red legende — bez njega se broj ne može ispravno pročitati
(šta je izuzeto, odnosno šta se uopšte meri).

**14. Fixture-i za C07 prolaze BLOCKING sloj sa nula nalaza.** `repetitive-episode` (4 shota, dva
beata: eskalacija 01–04, par 01→02 i jedan namerni R4 od 15 reči) i `linked-episode` (3 linked
shota istog beata koji dele sve tri ose eskalacije, R1 mora da ćuti). Da fixture pada na BLOCKING,
ne bi se videlo ono što se njime dokazuje — da ADVISORY ne menja exit code. Kontra-test ide korak
dalje: isti fixture sa obrisanim `link_group`-om **mora** da eskalira, inače tišina dokazuje samo
da podataka nema.

### 5.7 Odluke donete u C08 (obavezujuće) — formateri

Izvor istine je `tools/render.mjs` (`storyboard.md`) i `tools/shotlist.mjs` (čeklista za Flow).
Oba su prikaz i ništa više: nemaju nijednu odluku, nijedan prag i nijedan izlaz osim teksta.

**1. Formater otvara samo `storyboard.json`.** Zamka iz plana („ne dodavati u `storyboard.md`
ništa čega nema u izvoru") sprovedena je doslovno: nijedan od dva alata ne čita `episode.json`,
`timing.json` ni `docs/reference/`. Posledica koju treba znati pri čitanju: u prikazu stoji
`likovi: hanno`, ne ime i `locked_description` — to su polja drugog dokumenta. Ko hoće opis,
otvara manifest; ko hoće da vidi kako je opis upotrebljen, čita `image_prompt` koji je tu ceo.

**2. Izvedena vrednost nije dodata informacija.** Zbir `use_len`, razlika prema
`narration_duration`, broj reči prompta i sat-format vremena su funkcije polja iz istog
dokumenta, pa se ne mogu razići sa izvorom. Broj reči ide kroz kanonski `countWords` (0.6), isti
kojim P1/P2 mere — prikaz i linter tu ne smeju da daju dva broja.

**3. Determinizam znači: nigde `new Date()`, nigde redosled ključeva.** Vreme u zaglavlju je
prepisano `generated_at`; šest osa se ispisuje po `R1_AXES`, nikad po `Object.keys(tags)`. Test to
proverava dokumentom kojem su svi ključevi obrnuti — izlaz mora da bude identičan.

**4. `storyboard.md` je generisan artefakt i ne ide u git**, isto kao `qa-report.md`
(`.gitignore`). Fajl počinje DO-NOT-EDIT redom; ručna izmena bi preživela do sledećeg pokretanja
render-a i to je jedini razlog zašto taj red postoji.

**5. Prikaz ima svoj spisak obaveznih polja, odvojen od linterovog.** `assertDisplayable` +
`DISPLAY_FIELDS` u `contract.mjs` traže sve što se ispisuje; `assertShape` u `lint.mjs` traži ono
što se meri. Spiskovi se **ne poklapaju**, i to je namerno — ali otkriva stvarnu rupu: `beat.dur`,
`beat.sentences`, `beat.narration_says`, `beat.viewer_sees` i `shot.ingredient_image` su obavezni
po 3.2/3.3, a nijedna BLOCKING provera ih ne čita, pa ih `lint.mjs` ne bi ni primetio da fale.
Od C08 ih hvata bar prikaz, i to padom, ne ispisom `undefined` u sredini dokumenta.

**6. `--only` prima i `07` i `7`.** `shot_id` je string sa vodećom nulom (5.1 tačka 6), a
verifikacija iz plana traži `--only 1,3` — bez normalizacije bi sopstvena komanda iz plana
ispisala prazno. Poredi se i doslovno, zbog `shot_id`-jeva koji nisu broj. Nepoznat broj **pada**
i izlistava postojeće: alat koji postoji da bi ti dao baš taj prompt ne sme da ćuti kad ga nema.

**7. Lanac preživljava filtriranje.** Kad `--only` izvuče jedan shot iz A/B/C lanca, zaglavlje
lanca i dalje izlazi, sa naznakom koji su shotovi sakriveni i koje je mesto izvučenog u lancu
(`B od 3`). Dissolve prema susedu i dalje traži istu lokaciju i svetlo — regenerisanje jednog
shota bez tog podatka je najlakši način da se lanac raspadne.

**8. Podsetnik „sačuvaj sliku" prati `ingredient_image` kad ga ima, inače konvenciju iz
invarijante 13.** `image_prompt` je obavezan i kod shota sa `ingredient_image: null`, dakle slika
se ipak generiše; `null` znači samo da se ne vraća u Flow kao ingredient. Čeklista to i kaže tim
rečima umesto da izostavi korak.

### 5.8 Odluke donete u C09 (obavezujuće) — montaža, jezgro

Izvor istine je `tools/assemble.mjs`. Dissolve i `qc-report.md` nisu ovde — to je C10.

**1. End card drži outro, ne dolazi posle njega.** Plan (korak 5) kaže da se end card drži
„koliko traje outro deo narracije + 1.5s repa", a izvorni plan da outro „dobija zaseban end-card
shot u montaži". Dakle end card je slika **nad** outro delom narracije: CTA se vidi dok se čuje,
pa se rep od 1.5s prelije preko kraja narracije. Posledica koja se mora znati: splitter pokriva
**sve** rečenice, pa i outro (3.7 tačka 4), pa shotovi iza `outro_start` u montaži otpadaju, a
onaj koji granicu prelazi se krati. Oba se ispisuju, nikad tiho. Alternativa (end card zalepljen
posle svega) daje ~11s tišine preko slike na kraju i odbačena je zbog toga.

**2. Ukupno trajanje je za rep duže od narracije, i to nije drift.** Jedini broj koji se poredi
sa `narration_duration` je **pokrivenost** (`coverage` = trajanje do kraja narracije). Za Marathon:
pokrivenost 293.75s prema narraciji 293.72s (razlika 0.03s), ukupno 295.25s. Prihvatanje iz
izvorne verifikacije 5 („293.7s ±0.2s") meri se na pokrivenosti — ukupno trajanje ga po definiciji
premašuje za `tail`.

**3. `outro_start` ima tri izvora, tim redom:** `--outro-start` (eksplicitno), `timing.json`
(kanonski, 2.1), pa `outro_start` u korenu `storyboard.json`-a. Treći postoji samo zbog legacy
epizoda bez `timing.json`-a i nije deo sheme storyboard-a; alat ispisuje iz kog izvora je uzeo
vrednost. Bez ijednog izvora end card je samo rep od 1.5s — ista formula, jedna grana manje.

**4. Nula tajmlajna se ne pomera ni ovde.** Nigde `-copyts`, nigde `-itsoffset`, nigde ručnog
oduzimanja `probe().start` — obaveza iz 5.4 tačke 1. Isto važi i za merenje izvornog materijala:
dostupno trajanje klipa je `duration − start`, isto kao u F1.

**5. `-ss` ide posle `-i`.** Pre `-i` je brže ali seče na keyframe; pošto se zbog `scale`+`fps`
ionako re-enkodira, tačno sečenje ne košta ništa dodatno. **Mereno na Marathonu:** 34 segmenta
(33 shota + end card), 1280×720 → 1920×1080, CRF 18, preset medium — **133.3s ukupno**, ~3.5s po
shotu. Ponovno pokretanje bez izmena: 9.1s (sve iz keša), izlaz bajt-identičan.

**6. Broj frejmova je zakucan, `-t` je samo prozor.** Segment se traži sa `-frames:v round(len·fps)`,
a prozor čitanja je za dva frejma duži. `-t` sam ume da isporuči frejm više ili manje na granici, a
33 takve greške se saberu u drift koji T1 vidi. Mereno: očekivano 7086 frejmova, izmereno 7086.

**7. Segmenti na disku, ne jedan `filter_complex`.** Svaki shot je fajl u `.cache/seg/NN.mp4` uz
recept (`NN.json`: izvor + veličina i vreme izmene, `use_in`, broj frejmova, rezolucija, fps, CRF,
preset). Zamena jednog `partNN.mp4` regeneriše tačno taj segment; sve ostalo dolazi iz keša.
Idempotentnost je zahtev iz plana i provereno je da drži i u povratku: zamenjen klip → drugi
`final.mp4`, vraćen original → **isti md5 kao pre zamene**.

**8. Izlaz se ne prepisuje naslepo.** `final.mp4` legacy epizode je ručna montaža koju niko ne može
da vrati. Alat prepisuje samo fajl za koji u `.cache/assemble.json` ima pečat (ime, veličina, vreme)
da ga je sam napravio; sve drugo traži `--out` ili `--force`. Otud i `--out final-new.mp4` u
verifikaciji 5 — zaštita je u kodu, ne u pamćenju onoga ko pokreće.

**9. Montaža čita `episode.json`, za razliku od formatera iz 5.7 tačke 1.** Razlog je konkretan:
Marathon end card se zove `endKartica.jpeg`, a ne `endcard.jpeg`. Uzimaju se `narration_file` i
`endcard_file`; konvencija iz plana ostaje rezerva kad manifesta nema. `endcard_file: null` znači
da epizoda nema end card i tada nema ni repa.

**10. Treći spisak obaveznih polja.** `ASSEMBLE_FIELDS` nije ni linterov `SHOT_FIELDS` ni
`DISPLAY_FIELDS`: montaža ne meri reči i ne prikazuje promptove, ali bez `t_in`/`t_out` ne zna
gde pada outro. Uz oblik se traži i vremenska konzistentnost (invarijante 6–8) — kad se `use_len`
i `t_out − t_in` raziđu, montaža bi tiho isporučila pomeren video, pa umesto toga pada i upućuje
na `lint.mjs`.

**11. Sintetički `storyboard.json` Marathona je fixture, ne primer.** Legacy epizoda nema
`script.md` ni `timing.json`, pa su sva kreativna polja popuna; pravi ga
`tests/make-marathon-storyboard.mjs`, deterministički. Dva svesna odstupanja od sheme: `source_file`
je `part7.mp4` (klipovi stoje u korenu foldera i bez vodeće nule — legacy raspored iz
`episode.json.notes`, a ne `shots/part07.mp4` iz invarijante 13), i `outro_start` u korenu (tačka 3).
Granice rezova su birane tako da broj frejmova bude deljiv sa 3: `n/24` je tačno na tri decimale
(0.1) samo tada, pa se `use_len` i `t_out − t_in` inače raziđu za 0.001 i invarijanta 8 padne na
zaokruživanju umesto na grešci.

### 5.9 Odluke donete u C10 (obavezujuće) — dissolve i QC izveštaj

Izvor istine je `tools/assemble.mjs`. Nastavak 5.8; sve odluke odatle važe nepromenjene.

**1. Kompenzacija trajanja je opcija (a), ali se računa po granici, a ne po shotu.** Plan traži da
se `use_len` svakog linked shota produži „za pola trajanja prelaza". To se poklapa samo za lanac od
dva: lanac od **tri** traži 2·N frejmova viška, a ne 3·N/2. Zato višak dobija **levi deo svake
preživele granice**, ceo, i zbir viška je tačno `(broj delova − 1) · N`. Marathon lanac B05
(shotovi 13/14/15) posle toga ima 221 + 221 + 213 frejmova ulaza i 639 frejmova izlaza — tačno
3 × 213, koliko su i pre bili.

**2. Višak se uzima sa repa, ne simetrično oko granice.** Simetrična varijanta (N/2 sa svake
strane, prelaz centriran na rez) traži `use_in ≥ N/2` u desnom delu. U praksi je `use_in` nula —
sva tri shota lanca B05 imaju `use_in: 0`, pa sa simetrijom Marathon ne bi dobio **nijedan**
prelaz. Rep je jedina varijanta koja radi na zatečenom materijalu, a obe podjednako čuvaju početke:
`offset` prelaza pada na kraj **baznog** dela, pa desni deo počinje tačno tamo gde bi ga i hard cut
ostavio.

**3. Ukupan broj frejmova je isti sa zastavom i bez nje.** To nije procena nego uslov: Marathon
daje 7086 frejmova u oba slučaja, izmereno dekodiranjem, a bez `--dissolve` je izlaz **bajt-identičan**
onome iz C09 (isti md5, provereno i u povratku — posle dissolve prolaza pa nazad). Zbog toga T1
prihvatanje od ±0.2s uz `--dissolve` nije ni pod pritiskom: drift je 0.

**4. Prelaz koji se ne može izvesti otpada u hard cut, ne u pad alata.** Dva razloga i oba se
zapisuju u `dissolve.skipped` i u `qc-report.md`: deo kraći ili jednak prelazu (prelaz bi pojeo ceo
kadar), i izvor bez N frejmova rezerve iza svog reza. Prekinuta granica **deli** lanac, ne ruši ga
ceo — lanac A/B/C sa neupotrebljivim A ostaje lanac B/C. Alternativa (pad sa porukom „skrati
--dissolve") bila bi grublja nego što nedostatak nice-to-have zasluži.

**5. Dissolve ide isključivo unutar `link_group`-a, preko `linkChains` iz `contract.mjs`.** To je
ista funkcija kojom R1 izuzima linkovane shotove (§3.4), pa je grupisanje na jednom mestu.
Između beatova hard cut ostaje, namerno: rez na granici beata prati rez u priči.

**6. Lanac je jedan segment u kešu, sastavljen od keširanih delova.** Delovi ostaju `NN.mp4` sa
svojim receptima, lanac je `chain-NN.mp4` (NN = prvi deo) čiji recept nosi recepte svih delova i
dužinu prelaza. Zamenjen `partNN.mp4` regeneriše taj deo **i** lanac, a ne ostale delove.

**7. `qc-report.md` se piše uvek** — i kad je sve u redu, i uz `--dry-run`, i **pre** pada
validacije. Poslednje je i najvažnije: kad montaža stane, izveštaj je jedini fajl koji kaže šta
tačno fali, dok poruka u terminalu ode sa istorijom.

**8. ERROR je rezervisan za ono što montažu obara ili pomera.** ERROR: nedostajući ili nečitljiv
klip, izvor kraći od reza, drift pokrivenosti preko ±0.2s, izmereno trajanje koje se od plana
razilazi za više od jednog frejma. WARN: kandidati za regeneraciju i preskočeni prelazi — savet,
ne kvar. Ispravna epizoda nema nijedan ERROR i to je uslov gotovog iz plana; Marathon ga ispunjava.

**9. Iskorišćenje se meri baznim delom, a odsečen shot se označava.** Produženje za prelaz se
potroši unutar prelaza i ne sme da prikaže shot kao bolje iskorišćen nego što jeste. Shot koji je
outro skratio troši malo svog klipa iz sasvim drugog razloga nego shot kome je rez od početka bio
kratak; savet je isti (regeneriši sa kraćim pokretom), uzrok nije, pa se u tabeli razdvajaju.

**10. `--dissolve` je u frejmovima, ne u sekundama.** 8 frejmova na 24 fps je 0.333…s i po §0.2
nije predstavljivo; prelaz mora da padne na frejm.

**11. Jedan `probe()` po klipu za ceo prolaz.** `inspectSources` meri svaki izvor jednom, a plan
dissolve-a, validacija i QC izveštaj čitaju iste izmerene vrednosti. Nepostojeći fajl i probe koji
pukne su **podaci**, ne izuzetak — izveštaj postoji da ih izlista, a ne da stane na prvom.

**12. Mereno na Marathonu (`--dissolve 8`, jedan lanac, dva prelaza).** Prelaz je stvaran i
simetričan: PSNR sredine prelaza prema oba izvora je 18.05 i 18.08 dB, a prema 42.1 dB neposredno
pre i 42.3 dB neposredno posle — dakle mešanje, a ne rez. Prosečna luma preko osam frejmova
prelaza raste monotono 140.5 → 149.2 bez preskoka iznad odredišta, pa „bleštanja" iz plana
objektivno nema. Poravnanje se ne pomera: korelacija envelope-a izlaza prema `narration.mp3` je
r = 0.99999 pri pomaku 0 ms. Subjektivnu glatkoću 8 frejmova ovim nije procenjena — to i dalje
traži pogled u plejer.


### 5.10 Odluke donete u C11 (obavezujuće) — outro kao mašinski ugovor

Promptovi su prešli u `docs/prompts/` (`01-idea-discovery.md`, `03-research.md`, `04-script.md`).
Samo jedan njihov deo je mašinski ugovor: `## OUTRO` odeljak koji `align.mjs` (5.4, tačka 7)
pretvara u `timing.outro_start`, a `assemble.mjs` (5.8, tačka 3) koristi da zadrži end card.
Sve ostalo u tim fajlovima je kreativno uputstvo i ne obavezuje nijedan alat.

**1. Raspon outro-a je 30–42 reči (~11–16s)**, kanonsko brojanje po 0.6. Izvorni plan je tražio
18–28, ali referentni uzorak koji isti plan propisuje kao obavezan ima 37 reči — raspon je bio
neproverena procena, uzorak je isporučena epizoda. Formula ima četiri dela i reprodukuje uzorak
doslovno (jednakost po `normalize()`, 0.7): most 13 + poziv 13 + like/subscribe 8 + odjava 3.

**2. `## OUTRO` mora biti poslednji naslov u fajlu.** `parseScript` ulazi u outro sekciju i
**nikad iz nje ne izlazi** — nema grane koja vraća `section` na `body`. Sve ispod tog naslova,
pa i naredni naslov druge teme, postaje outro narracija.

**3. Nijedan drugi naslov ne sme počinjati rečju „outro".** Poređenje je `/^outro/i` nad
tekstom naslova, pa `## OUTRO OPTIONS` i `## Outro variants` pale isti prekidač i tiho progutaju
ostatak skripte. Provereno: `## OUTRO OPTIONS` na sredini dokumenta obeleži i sve što sledi kao
outro i postavi `outroIndex` na pogrešnu rečenicu.

**4. Varijante outro-a stoje u HTML komentaru.** `parseScript` briše `<!-- ... -->` pre parsiranja,
pa dve neizabrane varijante mogu ostati u fajlu za čoveka a da nikad ne postanu narracija.
To je jedini bezbedan način da tri ponuđene varijante prežive u istom fajlu; svaki drugi oblik
pada na tačku 2. Provereno end-to-end: skripta sa izabranim outro-om i dve alternative u
komentaru daje `outroIndex` na prvoj outro rečenici, bez ijednog traga alternativa.

**5. `masterPrompt.md` i `visualPromptEngine.md` su obrisani u C12.** U C11 su dobili `DEPRECATED`
u prvoj liniji i ostali na disku samo kao ulaz za vizuelni sloj; kad je taj sloj usvojio tri sekcije
`masterPrompt.md`-a bez kopije igde (12 VISUAL MODES, 22 EARLY MOTION, 25 STILL IMAGE MONTAGE — sada
u `.claude/skills/at-storyboard/SKILL.md`), oba fajla su nestala. Razlog i rok su u odstupanju 21
(`docs/plan/00-INDEX.md`). Citati na `§` tih fajlova po repou su **provenijencija, ne pokazivač** —
sadržaj na koji se pozivaju prepisan je na mesto citata pre brisanja.

### 5.11 Odluke donete u C12 (obavezujuće) — beat plan i skilovi

Skilovi `at-storyboard` / `at-qa` / `at-assemble` žive u `.claude/skills/<ime>/SKILL.md` i
**dokumentuju stvarni CLI**, ne plan. Ovde stoji samo ono što obavezuje alate.

**1. `timeline.mjs` je ostao čist modul; most je `tools/beatplan.mjs`.** C12 je zatekao prazninu:
§3 je tvrdio da `storyboard.json` piše „at-storyboard (kroz timeline.mjs)", ali `timeline.mjs` nema
CLI ni fajl I/O, pa u repou nije postojalo ništa što od `timing.json`-a i grupisanja rečenica pravi
fajl. Umesto dodavanja I/O u modul (čije zaglavlje eksplicitno tvrdi suprotno), dodat je tanak alat
iznad njega. Podela: **vremena** iz `planTimeline`, **kreativne odluke** iz beat mape, **prompti,
tagovi, likovi, `visual_priority` i `link_group`** se ne popunjavaju — to je C14.

**1a. Skelet se od C14 piše sa `schema_version: 2`** i nosi prazan `visual_priority` uz prazan
`characters`. Razlog za prazno polje umesto izostavljenog: polje koje se ne vidi u skeletu se ne
popunjava ni kasnije — isto pravilo po kom `ingredient_image` stoji kao `null` umesto da nedostaje.
Zatečene epizode na shemi 1 ostaju validne; broj bira pravila, i u linteru i u `check-fixtures.mjs`.

**2. Beat mapa je ulazni fajl `episodes/<slug>/beats.json`.** Niz beatova, ili `{ "beats": [...] }`:

| Polje | Obavezno | Opis |
|---|---|---|
| `sentences` | da | `sentence.id` iz `timing.json`, uzastopni, u redosledu |
| `beat_id` | ne | `B01…Bnn` bez rupa; kad izostane, izvodi se iz redosleda |
| `device` | ne | slug iz kataloga 3.6 ili `null` (podrazumevano `null`) |
| `viewer_sees` | ne | šta se vidi; podrazumevano prazan string |
| `tags` | ne | gazi samo navedene ose placeholder-a iz tačke 4 |

**3. `narration_says` se izvodi iz `timing.json`-a i beat mapa ne sme da ga prepiše.** Ovo je
mašinski oblik pravila „skripta je zamrznuta posle rendera narracije": kad bi mapa smela da ponese
svoj tekst, prvo doterivanje rečenice tiho bi razišlo `storyboard.json` i `narration.mp3`, a to se
otkriva tek na montaži. Polje `narration_says` u beat mapi se **ignoriše**, ne prijavljuje.

**4. Skelet je vidljivo nedovršen, i to je zahtev.** Prompti su `""`, `characters` je `[]`,
`ingredient_image` i `link_group` su `null`, a tagovi su `PLACEHOLDER_TAGS` — strukturno ispravni
(prolaze enumeracije 3.5, pa `render.mjs` i `shotlist.mjs` rade nad skeletom odmah), ali identični
na svim shotovima, sa `location`/`time_light` = `tbd`. Posledica je namerna: `lint.mjs` nad
skeletom prijavljuje P1/P2/S2 na svakom shotu i R1 na svakom paru. Skelet koji prolazi linter bio
bi gori ishod — izgledao bi kao gotov storyboard.

**5. Checkpoint je podrazumevano stanje, upis je zaseban korak.** Bez `--write` alat ne dodiruje
disk. Ponovni upis traži `--force`, jer skelet gazi promptove. Format checkpoint bloka je ugovor
prema korisniku i pokriven je doslovnim testom (`tests/beatplan.test.mjs`) — beat plan je usko grlo
sistema, pa se odobrava pre nego što nastane ijedan artefakt.

**6. Vreme u checkpointu se ispisuje `MM:SS.d` sa dvocifrenim minutom** (`00:41.2`, `01:04.6`), što
nije isto kao `clock()` u `render.mjs` (`0:41.2`). Kolona brojeva koju čovek skenira mora da bude
poravnata; `storyboard.md` nema kolonu, nego rečenicu. Dve funkcije, dva namenska formata.

**7. `beat.start` prvog beata i dalje pada na nulu tajmlajna** (5.3 tačka 2), pa prvi beat nikad ne
može da počne na `sentences[0].start`. Primer iz plana (`B03 [00:41.2–01:04.6]`) je zato treći beat,
ne prvi — što je i jedini način da se format uopšte reprodukuje u testu.

### 5.12 Odluke donete u C13 (obavezujuće) — rep narracije

Otvorena stavka iz 5.3 tačke 6, prosleđena C09-u i tamo nedodirnuta. Epizoda *tyr-and-fenrir* je
prva koja je na nju naletela: poslednja rečenica se završava na `199.96s`, narracija traje
`200.438s`, pa je `0.478s` repa ostajalo bez slike i T1 (±0.2s) bi pao na gotovom storyboard-u.

**1. Rep tišine pripada poslednjem shotu, simetrično glavi.** `planTimeline` je od početka
apsorbovao tišinu na **početku** (prvi beat kreće od `timelineStart = 0.0`, ne od
`sentences[0].start`), a na **kraju** nije — asimetrija koja nije bila odluka nego propust.
Poslednji beat se sada završava na `timelineEnd`, podrazumevano `timing.duration`. Obe granice
su i dalje vrednosti iz `timing.json` (invarijanta 5), samo ne iz `sentences`.

Razmatrana alternativa je bila skraćivanje audia u montaži. Odbijena: `assemble.mjs` bi morao da
seče fajl koji je `align.mjs` izmerio, pa bi `timing.json` i `final.mp4` prestali da govore o istoj
osi — a rep tišine je ionako korisna slika, jer end card na njemu i stoji (5.10).

**2. Produžetak ulazi u `sliceBeat` kao `beatEnd`, ne dodaje se gotovom shotu.** Zato rep ne može
da probije `maxShot`: optimizacija ga vidi kao deo beata i po potrebi ga iseče na jedan shot više.
Time otpada jedini razlog zbog kojeg je odluka uopšte bila odložena montaži.

**3. `narration-tail` zadržava značenje, uz novo `tail-absorbed`.** Rep se posle ovoga prijavljuje
kao normalan ishod (`tail-absorbed`, sa izmerenom dužinom), a `narration-tail` — rep koji **niko
nije pokrio** — može da se digne još samo kad se `timelineEnd: null` prosledi svesno. Prag oba
upozorenja je `LIMITS.t1Drift` (0.2s): ispod njega rep nije problem ni da ga niko nije pripojio,
pa nema šta ni da se prijavi.

**4. Staro ponašanje je dostupno kroz `opts.timelineEnd: null`.** Ne zato što ga neko koristi, nego
zato što je bez njega upozorenje `narration-tail` postalo mrtav kod koji nijedan test ne može da
dosegne.

### 5.13 Odluke donete uz still kadrove (obavezujuće) — epizoda od slika

Spec: `docs/superpowers/specs/2026-09-09-still-kadrovi.md`. Povod je budžet: slika je u Flow-u
besplatna, klip nije, pa video budžet — ne pisanje i ne montaža — određuje koliko epizoda
mesečno može da postoji.

**1. `schema_version` ostaje 2.** Oba nova polja (`render_mode`, `still_motion`) su opciona sa
podrazumevanom vrednošću koja opisuje zatečeno stanje, pa nijedan postojeći `storyboard.json`
nije morao da se dira. Režim rendera i oblik prompta su nezavisne ose; da su spojene u jedan
broj, svaka buduća kombinacija bi tražila novu verziju sheme.

**2. Zatvoren enum od pet vrednosti, ne izvođenje iz taga i ne objekat.** Izvođenje iz
`tags.camera_motion` puca na `pan` i `track` — tag ne kaže na koju stranu, a to piše jedino kao
proza u `SCREEN DIRECTION`. Objekat `{kind, amount, direction}` bi uveo treće mesto na kome živi
namera kamere i tražio per-shot brzinu zuma koju niko ne može dobro da proceni. Neslaganje
enuma i taga meri R7, i to je **signal, ne nalaz**: `reveal` izveden kao spor zum je legitiman.

**3. Iznos zuma je konstanta u rendereru** (`STILL_ZOOM = 1.15`), ne polje. Jedna vrednost daje
jedan prepoznatljiv izgled epizode; 45 pojedinačno biranih brzina daje 45 malo različitih.
Isti broj otvara i marginu po kojoj `pan-*` putuje.

**4. Still kadar se popunjava, ne uokviruje.** Klip putanja ostaje `decrease` + `pad` (Veo klip
je 16:9, pa je `pad` no-op); still putanja je `increase` + `crop`. Flow slika je 2752×1536, to
jest 43:24, pa bi `pad` na 1920×1080 dodao 4 px crne trake gore i dole **na svakoj slici**.

**5. `zoompan` sa `d=1` nad `-loop 1` ulazom, na dvostrukom međukanvasu.** `d=1` daje po jedan
izlazni frejm na svaki ulazni, pa `on` broji od 0 do N−1 i pokret je ravnomeran. Međukanvas
postoji jer `zoompan` računa `x`/`y` u celim pikselima **ulaza**: na ulazu jednakom izlazu
pokret trza za ceo piksel po frejmu. Provereno na ffmpeg 7.1 — sva četiri pokreta daju 24 od 24
različita frejma u sekundi, a `pan-left` prvi frejm je bajt-identičan `pan-right` poslednjem.

**6. Opseg boje je bio pokvaren i pre still kadrova.** JPEG se dekodira kao `yuvj420p` (pun
opseg) i bez konverzije izlazi takav iz filter lanca, pa ga libx264 i tagira punim opsegom —
dok Veo klipovi izlaze kao `yuv420p`. Posle `concat -c copy` zaglavlje toka nosi tag prvog
segmenta, pa end card dobija ugašeno crno i spaljeno belo: siva RGB 20 je čuvana kao Y=20
umesto Y≈31. Popravka je `format=yuv420p` na kraju `videoFilter`-a plus
`-color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709` na enkodiranju, uz
`recipe.v: 2` da se keširani segmenti regenerišu. Nad klip putanjom ne menja nijedan sempl
(provereno `framemd5` poređenjem).

**7. T2 granice za still su 2.5–9.0s, cilj 5.0s.** Obrazloženje je u 3.3.2; ovo je jedini broj
ovde koji se očekuje da se menja posle prve merene epizode.

**8. Rezolucija slike se meri u montaži, ne u linteru.** Linter ne zna sa kojim `--res` će se
renderovati, pa bi prag bio izmišljen. `qc-report.md` ima sekciju „Still kadrovi" koja traži bar
`STILL_ZOOM × width` piksela širine i prijavljuje WARN, ne ERROR — `--res` se bira posle
generisanja slika.

**9. Budžet kredita broji samo klipove.** „45 klipova po 0 kredita" i „45 slika" nisu ista
rečenica pred Flow-om; epizoda bez ijednog klipa ne dobija ni račun kredita. Račun stoji na `gen_len`-u svakog klipa (3 kr/s do 10s, 6 kr/s iznad), ne na broju klipova. Iz istog razloga
C2 ima klipove u imeniocu, a „Kandidati za regeneraciju" u QC izveštaju ne vide still kadrove —
slika nema udeo iskorišćenja i izašla bi kao 0%.

**10. Fixture je `tests/fixtures/still-episode/`, a `storyboard.sample.json` se ne dira.** Sample
je kanonski clip primer sa izmerenim brojevima citiranim u 3.8; still ugovor se izvršno
proverava nad fixture folderom kroz lint testove, tačno kao što `linked-episode` nosi ugovor
lanaca. Fixture ima šest shotova — pet still sa svih pet pokreta i jedan clip, koji dokazuje da
se režimi mešaju u istoj epizodi.

### 5.14 Odluke donete uz Omni 1.2 Flash (obavezujuće) — lestvica 3–15s i cena po sekundi

Izvor istine je `tools/contract.mjs` (`GEN_TIERS`, `genLen`, `genCost`, `LIMITS`, `animLimits`).
Cenovnik i računica su u `docs/reference/google-ai-plus.md` §2 i §4.

**1. Flow od 2026-11-21 generiše svaku celu sekundu od 3 do 15** (do tada samo 4, 6, 8 i 10).
`GEN_TIERS` je `[3 … 15]`; `genLen(use_len)` je najmanja cela sekunda koja pokriva rez, pa se
4.62s generiše kao 5s, ne kao 6s. Najkraći klip je 3s (bilo 4), najduži 15s (bilo 10).

**2. Cena je 3 kr/s do 10s, 6 kr/s iznad** (3s = 9 … 10s = 30, 11s = 36 … 15s = 60). Klip od 15s
košta koliko dva od 10s. Cena zato zavisi od ukupnih generisanih sekundi, a ne od broja klipova
— pravilo „klip od 4s se izbegava jer je skupa sekunda" iz Omni 1.1 više ne važi.

**3. 11–15s je izuzetak, ne podrazumevano.** T2 propušta `use_len` do 15.0s, ali planer reza
(`maxShot`) ostaje 10, a svaki klip preko 10s prijavljuje **R8** sa cenom i cenom iste dužine
u dva klipa. Duži klip se uvodi samo kad kadar traži jedan neprekinut pokret. Argument nije
samo novac: što je klip duži, to je teže animirati ga do poslednje sekunde (13–15s traži 6–7
proreza), a zamrznut kraj je ista greška kao „hold to the end".

**4. T4 više ne traži „najmanje" generisanje.** BLOCKING je samo ono što kvari klip: `gen_len`
van lestvice, kraći od `use_len`, ili prompt koji imenuje drugu dužinu od one koja se generiše.
Da li je `gen_len` najmanji koji pokriva `use_len` prešlo je u R8, jer je to pitanje novca (3 kr po
sekundi viška), a ne ispravnosti. Razlog je kompatibilnost: storyboardi pisani za lestvicu
4/6/8/10 (6s za `use_len` 4.62) i dalje su ispravni, samo plaćaju sekundu-dve viška; da je T4
ostao strog, svaki nedovršen storyboard bi pao na stotinak shotova zbog pravila koje je tek
promenjeno. Novi storyboardi dobijaju najmanju dužinu iz `genLen`, pa R8 na njima ćuti.

**5. P2 i R5 prate dužinu generisanja.** Do 10s je 60–600, preko 10s 60–900 (od 2026-12-03; bilo
60–220 i 60–330). Pravilo proreza daje 6–7 proreza na 13–15s, pa duže generisanje dobija srazmerno
viši plafon. R5 javlja prompt kraći od 150, odnosno 200 reči. Plafon se podiže, prompt se ne
skraćuje (isto obrazloženje kao pri udvostručenju od 2026-10-10).

**6. Račun kredita u `shotlist.mjs` stoji na `gen_len`-u svakog klipa.** Zaglavlje čekliste i
Flow table ispisuje sekunde generisanja, ukupne kredite, dane od dnevnih 50 i klipove preko 10s.
Mesečni budžet je 1.000 (Google AI Pro), plafon 2.500; stari Veo tierovi su uklonjeni.

---

## 6. `claims.json` — knjiga tvrdnji i registar izvora (od 2026-12-06)

Stage 03–04, skil `at-script`. Do sada je research → skripta imao jedan mašinski ugovor (`## OUTRO`,
5.10), pa je provera činjenica bila ručna. `claims.json` povezuje svaki proverljiv element skripte sa
doslovnim citatom u sačuvanom tekstu izvora. Izvor istine za oblik je `tools/contract.mjs`
(`claimsErrors`, rečnici); potrošači su `tools/factcheck.mjs`, `tools/sources.mjs` i
`tests/check-fixtures.mjs`. Fixture: `tests/fixtures/factcheck-ok/`.

### 6.1 Koren

| Polje | Tip | Napomena |
|---|---|---|
| `sources` | `Source[]` | registar izvora |
| `claims` | `Claim[]` | knjiga tvrdnji |
| `terms` | `{ [ime]: claim_id }` | ime koje se ponavlja → stavka koja ga uvodi; prazan je `{}` |

Sva tri polja su uvek prisutna (0.5).

### 6.2 `Source`

| Polje | Tip | Napomena |
|---|---|---|
| `id` | `S<broj>` | jedinstven |
| `title` | string | |
| `url` | string \| null | |
| `kind` | `primary` · `secondary` · `tertiary` | tertiary = Wikipedia, popularni sajtovi |
| `status` | `full` · `summary` · `not_read` | kako je izvor pročitan |
| `cache` | string \| null | `.cache/sources/<id>.txt`, sa `/`; obavezan kad je `status: full` |

### 6.3 `Claim`

| Polje | Tip | Napomena |
|---|---|---|
| `id` | `C<broj>` | jedinstven |
| `category` | `RECORD` · `TRADITION` · `INTERPRETATION` | vrsta tvrdnje (channel-bible §3), tačno jedna |
| `weight` | `E` · `S` · `O` | trijaža iz `03-research.md` (Essential / Supporting / Optional) |
| `text` | string | tvrdnja, rečima agenta |
| `support` | `{source, quote}[]`, bar jedan | `quote` doslovno iz teksta izvora |
| `variants` | `{value, source}[]` | broj koji se razlikuje između izvora ili prevoda; prazan je `[]` |
| `script_says` | string[] | doslovni delovi `script.md`, bez audio tagova; prazan je `[]` |

### 6.4 Odluke (obavezujuće)

**1. `weight` nije snaga dokaza.** Snaga dokaza nema polje: `factcheck.mjs` je računa iz `support`
(broj pročitanih izvora i njihov `kind`, A3). Da je polje postojalo, upisivao bi ga isti agent koji
je tvrdnju i napisao.

**2. `full` važi samo kad tekst postoji.** Ugovor traži `cache` putanju uz `full`; `factcheck.mjs`
(V5) proverava i da fajl postoji. `full` upisuju samo `sources.mjs fetch` i `add`, tj. samo kad je
tekst sačuvan; `mark` sme `summary` i `not_read`.

**3. Tekst izvora stoji samo pod `.cache/sources/`.** `.cache/` je u `.gitignore`-u, pa tuđ tekst
nikad ne ulazi u git (pravilo 8). Jedini izuzetak su fixture-i `tests/fixtures/factcheck-*/.cache/`,
čiji je tekst sastavljen za test.

**4. Veza skripta → stavka ide kroz podniz, ne kroz oznake u `script.md`-u.** Skripta ostaje jedan
izvor za ElevenLabs i `align` (audio-tags.mjs), bez markera koje bi trebalo skidati pre lepljenja.
Poređenje je po `canon` obliku: tipografski navodnici, crtice i razmaci svedeni na ASCII, veličina
slova ignorisana. Za citat (V2) se dodatno brišu oznake referenci (`[12]`, `[citation needed]`).

**5. Šta `factcheck.mjs` meri, a šta ne.** Meri element skripte koji se prepoznaje bez jezičkog
modela: broj ciframa ili rečima, datum (mesec, era, vek), ime usred rečenice, navod pod navodnicima.
Ne meri ime na početku rečenice, ime malim slovom, naziv događaja kao opštu imenicu, ni smisao —
to je korak 5 skila. **BLOCKING 0 zato nije potvrda tačnosti**, i izveštaj to piše u prvom pasusu.
Outro je izuzet od V1, V4 i A4 (formula kanala); meri ga samo V6.

**6. Outro 30–42 reči (5.10) postaje mašinska provera** (`SCRIPT_LIMITS.outroWords`, V6).
~1.160 reči je samo ADVISORY (A5): meri se trajanje snimka, nikad broj reči (pravilo 10). Za
`episode.json.format = "documentary"` granice nema (vlasnik, 2026-12-31; ranije ~2.340 reči): A5 se ne javlja.

**7. Predanje se ne dokazuje (vlasnik, 2026-12-06).** Mit, legenda i usmena priča nemaju zvaničan
zapis, samo prepričavanje. Zato za `TRADITION`: A3 ne važi (jedno prepričavanje je normalno), a
stavka sme da stoji i na `summary` izvoru: umesto V5 dobija A3 i ide u „Nije provereno". `not_read`
ostaje V5 i za predanje, jer bi to bila priča koju niko nije video. A3 za jedan izvor važi samo za
`RECORD`; `INTERPRETATION` je po prirodi mišljenje jednog autora.

**8. Podela naracije na 10.000 znakova (vlasnik, 2026-12-12).** ElevenLabs prima najviše 10.000 znakova
odjednom (`SCRIPT_LIMITS.partChars`). Duža skripta nosi zaseban red `--WARNING - 10k characters limit --`
(`NARRATION_SPLIT_MARK`, doslovno) na granici pasusa, što bliže granici a ne preko nje. Red nije narracija:
`parseScript` i bot (`scriptToNarration`) ga preskaču. Deo preko granice je V6. Broje se znakovi onoga što se
lepi: sa audio tagovima, bez HTML komentara i naslova (`narrationParts`).
Snimljeni delovi su `narrationPart1.mp3`, `narrationPart2.mp3`, … pored `narration.mp3`; `narration.mp3` iz njih pravi
`tools/join-narration.mjs` (nosi `comment=at-join-narration`, pa ga alat prepoznaje i sme da ga prepiše), a svi ostali alati čitaju samo njega.

**9. A6: zamenica bez imena (vlasnik, 2026-12-31).** ADVISORY za prvu rečenicu pasusa i za tri ili više rečenica zaredom koje
počinju zamenicom (`He`, `She`, `They`, `It`, `This`…) a nemaju nijedno ime (`vagueSentences`). Outro je izuzet. Uzrok koji
fali između dva događaja alat ne vidi; to je čitanje iz koraka 3 skila.

---

## 7. `youtube.json` i `localize/` — upload i prevodi (od 2026-12-06)

Upload na YouTube (`tools/yt-publish.mjs`) i prevodi naslova, opisa i titlova na es/pt/hi
(`tools/localize.mjs`; prevode Claude agenti, od 11. dec 2026). Izvor istine za oblik je `tools/contract.mjs`
(`youtubeStateErrors`, `localizeMetaErrors`, `localizePackErrors`, `ytTextErrors`, `YT_LANGS`, `YT_LIMITS`,
`YT_SNIPPET_WRITABLE`); fixture-i: `tests/fixtures/youtube.sample.json`,
`tests/fixtures/localize-meta.sample.json`, `tests/fixtures/localize-pack.sample.json`; proverava ih `tests/check-fixtures.mjs`.

### 7.1 `episodes/<slug>/youtube.json` — stanje upload-a (komituje se)

| Polje | Tip | Napomena |
|---|---|---|
| `video_id` | string (11) | postoji → nov upload se odbija bez `--new-upload` |
| `privacy` | `private` · `unlisted` · `public` · null | null kod dopune postojećeg videa (`--video`): alat ne šalje `status` |
| `publish_at` | ISO vreme · null | samo uz `--at`, samo u budućnosti |
| `title_n` | ceo broj ≥ 1 · null | broj izabranog naslova iz `publish.md` TITLE OPTIONS |
| `thumbnail` | putanja sa `/` · null | relativno prema folderu epizode |
| `thumbnail_sha` | sha256 hex · null | isti sha → `thumbnails.set` se preskače |
| `ai_disclosure` | bool · null | `true` tek kad ga vrati **odgovor na insert**; `videos.list` ga ne vraća |
| `captions` | `{ [en·es·pt·hi]: {id, sha} }` | id titl-traka na YouTube-u + sha poslatog SRT-a; prazan je `{}` |

### 7.2 `episodes/<slug>/localize/` — prevodi (komituju se)

`localize/meta.json`:

| Polje | Tip | Napomena |
|---|---|---|
| `source_hash` | sha256 hex | `publish.md` + `subtitles.srt` + izabrani `title_n` (`localizeSourceHash`): promena naslova ili izvora = zastareo prevod |
| `title_n` | ceo broj ≥ 1 | koji engleski naslov je preveden |
| `title_en` | string | taj naslov doslovno; `yt-publish --video` ga poredi sa živim naslovom |
| `model` | string | model koji je preveo (`text.json` → `model`, npr. `claude-opus-5-5`); prevodi od 7. do 10. dec 2026 nose `gemini-2.5-flash` |
| `prompt_version` | ceo broj ≥ 1 | 1 = Gemini, 2 = Claude agenti, 3 = Claude agenti, svi naslovi odjednom; promena modela ili verzije ne obara stare prevode |
| `glossary` | `{ [ime]: {es, pt, hi} }` | rečnik imena koji pravi glavni agent uz naslov i opis; prazan je `{}` |
| `langs` | `{ es, pt, hi }` | po jeziku: `title`, `description` (sa chapterima), `cues` (broj titlova), `back` (povratni prevod `{title, description}` za oko vlasnika; radi ga subagent tog jezika, ne onaj ko je preveo opis) |

`localize/pack.json` (od 25. dec 2026, `--title all`): prevod pre izbora naslova. Iz njega `--title N --pick` pravi
`meta.json`; `yt-publish` čita samo `meta.json`.

| Polje | Tip | Napomena |
|---|---|---|
| `content_hash` | sha256 hex | samo opis + `subtitles.srt` (`localizeContentHash`); izmena naslova ga ne menja |
| `model`, `prompt_version`, `glossary` | | kao u `meta.json` |
| `titles_en` | `{ [broj]: string }` | engleski naslovi doslovno; `--pick` traži izabrani naslov po tekstu |
| `langs` | `{ es, pt, hi }` | po jeziku: `titles` (`{ [broj]: { title, back } }`), `description`, `back_description`, `cues` |

`localize/subtitles.<lang>.srt`: isti broj titlova, isti indeksi i ista vremena kao `subtitles.srt`;
menja se samo tekst.

### 7.3 Odluke (obavezujuće)

**1. Payload snippet-a se gradi po allowlisti, nikad kao kopija odgovora.** `videos.update` briše svako
postojeće polje poslatog dela (`part`) koje se ne pošalje; odgovor `videos.list` nosi i polja samo za
čitanje. Jedna lista (`YT_SNIPPET_WRITABLE`) važi za insert i update.

**2. Dopuna ne šalje `status`.** Deo koji nije u `part` ostaje netaknut, pa privatnost, AI oznaka i
„za decu" postojećeg videa ne mogu da se promene slučajno.

**3. Opis se meri u bajtovima.** YouTube prima 5000 bajtova; hindi je 3 bajta po slovu. Meri se opis kakav se šalje:
DESCRIPTION sa hashtagovima u poslednjem redu (`buildDescription` u `contract.mjs`), i za prevode, pa `localize.mjs`
prevodu ostavlja `descriptionBytesFor(hashtags)` bajtova (11. dec 2026).

**4. `youtube.json` nikad ne ide u `medium.json`.** Tamo `video_id` znači „video je javan"
(`disk.mjs`, `community.mjs`, `medium.mjs`); privatan upload bi ga lažno objavio.

**5. Zadaci prevoda nose samo ono što ionako postaje javno:** naslovi, opis i `subtitles.srt`
epizode koja se objavljuje. Skripta i research ne idu u zadatke, jer prevodiocu ne trebaju. Od 11. dec 2026
prevode Claude agenti, a ne spoljni API (Gemini ključ ukinut).

## 8. `bot/` — odgovori na komentare (od 2026-12-09)

Noćni bot (`tools/yt-reply.mjs` + Claude Code + `bot/rules.md`, posao `.github/workflows/yt-bot.yml`)
odgovara na komentare sa naloga „Animated Tales Bot". Dizajn: `docs/superpowers/specs/2026-12-09-yt-comment-bot.md`.
Izvor istine za oblik je `tools/contract.mjs` (`botVideosErrors`, `botInboxErrors`, `botOutboxErrors`,
`botStateErrors`, `BOT_CATEGORIES`, `BOT_DONE_CAP`); fixture-i `tests/fixtures/bot-*.sample.json`
proverava `tests/check-fixtures.mjs`. Svi ugovori su **zatvoreni**: nepoznato polje je greška.

| Fajl | Piše | Čita | Gde živi |
|---|---|---|---|
| `bot/videos.json` | agent, ručno (izuzetak: video koji `--fetch` nije prepoznao) | `--fetch` | `main`, komituje se |
| `bot/faq.md`, `bot/rules.md` | agent, ručno | Claude | `main`, komituje se |
| `episodes/<slug>/viewer-notes.md` | agent, ručno, uz publish | `--fetch` (baza znanja), `--check` | `main`, komituje se |
| `bot/run/inbox.json` | `--fetch` | Claude, `--post` | nikad se ne komituje (`.gitignore`) |
| `bot/run/kb/<slug>.md` | `--fetch` (generisano, ne menja se) | Claude, `--post` | nikad se ne komituje |
| `bot/run/episodes.md` | `--fetch` (javni dugi videi kanala, od 11. dec 2026) | Claude, `--post` (citat za b) | nikad se ne komituje |
| `bot/run/meta.json` | `--fetch` (`started_at` prolaza) | `--post` | nikad se ne komituje |
| `bot/run/seal.json` | `--fetch` (`{hmac}` nad inbox, meta, `episodes.md` i `kb/`) | `--post` (bez poklapanja nema objave) | nikad se ne komituje |
| `bot/run/outbox.json` | Claude | `--post` | nikad se ne komituje |
| `bot/state.json` | `--post` | `--fetch` | grana `bot-state` (javna), nikad `main` |

### 8.1 `bot/videos.json` i prepoznavanje videa

Objekat: ključ je YouTube ID videa ili Shorta (11 znakova), vrednost slug epizode iz `episodes/` ili
`null` (video kanala koji nije epizoda). Short nosi slug epizode iz koje je isečen.

Od 11. dec 2026 mapa je **ručni izuzetak**: `--fetch` sam prepoznaje epizodu (`matchVideo` u `yt-reply.mjs`).
Redom, i prvo pravilo koje nešto nađe odlučuje:

1. `bot/videos.json`, i kad je vrednost `null`;
2. `video_id` iz `episodes/<slug>/youtube.json`;
3. naslov tačno, posle `titleKey` (`contract.mjs`): `title` iz `episode.json`, svih 5 iz `publish.md`, svi iz
   svake sekcije `short/shorts.md`;
4. početak opisa, bar 60 znakova: opis iz `publish.md` ili prvi red posle `DESCRIPTION:` u sekciji `shorts.md`;
5. udeo istih reči u naslovu ≥ 0,6 (reči duže od 2 slova, bez reči koje ne nose temu: `the`, `and`, `for`, `part`…;
   prema kraćem naslovu), uz bar 3 zajedničke reči i bar 0,2 ispred druge epizode. Video čiji naslov ima „Part N"
   poredi se samo sa naslovima istog dela, pa nov deo serije čiji fajlovi još nisu na disku ne ide starom delu
   (11. dec 2026, posle pregleda grane).

Kad pravilo nađe dve epizode, ne bira se nijedna: pogrešan spoj daje netačan javni odgovor, a neprepoznat video
samo tišinu. Komentar na videu koji je `null` ili neprepoznat sme da dobije samo odgovor b, c ili d, a log
neprepoznat video navodi ID-jem i naslovom, da se upiše izuzetak.

### 8.1a `bot/run/episodes.md`

Spisak celih epizoda koji `--fetch` pravi svake noći iz liste otpremanja kanala (`playlistItems`, pa `videos.list`):
samo javni i emitovani (`liveBroadcastContent: "none"`, ne zakazana premijera) videi duži od 180 s, po datumu objave.
Prvi red je tačno zaglavlje `EPISODES_HEADER` („These are the full episodes on the channel, built from its public
videos. A topic can be inside an episode without being named here, so this list never proves that the channel has no
video about something."), pa prazan red, pa po red `- "<naslov bez hashtagova>" (main characters: <imena>): <prva
rečenica opisa>`. Imena su prvi oblik svakog lika iz `protagonists` prepoznate epizode (§8.1) koga naslov ne imenuje ni
u jednom obliku; bez takvih imena deo u zagradi izostaje, a bez opisa i deo posle dvotačke. Spisak pokazuje šta kanal
ima, nikad šta nema (11. dec 2026, posle pregleda grane: prva rečenica opisa je udica i nije imenovala Mansa Musu,
Fenrira ni Persijance). Kad lista nema nijedan javan dug video, kad ima više stranica od granice (1.000 videa) ili API
vrati grešku, `--fetch` pada pre brisanja `bot/run/`.

### 8.1b `episodes/<slug>/viewer-notes.md` (od 12. dec 2026)

Javna beleška na engleskom o onome što video otvara, a ne rešava: ko je u priči, ko je izostavljen, gde se izvori
razilaze. Jedan red `# Viewer notes`, zatim `## <pitanje>?` i kratak odgovor ispod; izvori idu u HTML komentar. U
bazu znanja ulazi kao `## Viewer notes` odmah posle opisa, sa pitanjima kao `###`, bez naslova fajla i bez komentara.
Nema linkova, `@`, hashtagova ni imena vlasnika (`tests/bot-files.test.mjs`). Fajl nije obavezan: kad fali,
`--check` daje ADVISORY. Pravila pisanja: `docs/publish.md`, VIEWER NOTES.

### 8.2 `bot/run/inbox.json`

Niz stavki, `comment_id` jedinstven:

| Polje | Tip | Napomena |
|---|---|---|
| `comment_id` | string | ID top-level komentara (roditelj odgovora) |
| `video_id` | string (11) | |
| `video_title` | string | iz `videos.list`; prazan kad naslov nije poznat |
| `slug` | slug · null | prepoznata epizoda (§8.1) |
| `text` | string | doslovan tekst komentara (`textFormat=plainText`) |
| `published_at` | ISO vreme | |

Autor komentara (ime, ID kanala) **ne postoji** u inbox-u: manje prostora za ubacivanje uputstava i
ništa lično ne ide Claude-u.

### 8.3 `bot/run/outbox.json`

Niz, po jedna stavka za svaki komentar iz inbox-a, `comment_id` jedinstven:

| Polje | Tip | Napomena |
|---|---|---|
| `comment_id` | string | iz inbox-a |
| `decision` | `reply` · `skip` | |
| `category` | `a` · `b` · `c` · `d` · `other` | a epizoda, b FAQ, c zahtev za temu, d pohvala ili prijateljska reakcija na priču; `other` je tišina |
| `reply` | string | tekst bez potpisa (potpis dodaje kod); prazan tačno kad je `skip` |
| `evidence` | `{file, quote}[]` | za a doslovan citat iz `kb/<slug>.md`, za b iz `faq.md` ili `bot/run/episodes.md`; inače `[]` |
| `reason` | string | kratko obrazloženje; ostaje u `bot/run/`, nikad u logu ni na grani stanja |

### 8.4 `bot/state.json`

| Polje | Tip | Napomena |
|---|---|---|
| `version` | `1` | |
| `last_ok_started_at` | ISO vreme · null | početak poslednjeg potpuno uspešnog prolaza; odatle počinje sledeći prozor |
| `done` | `{id, at, posted}[]` | najviše `BOT_DONE_CAP` (1.000) najnovijih; ID se ne procenjuje ponovo |

### 8.5 Odluke (obavezujuće)

**1. Grana stanja je javna**, pa nosi samo ID komentara, vreme i `posted`. Nikad autora, tekst ni
razlog preskakanja.

**2. Kod dodaje potpis** (`SIGNATURE` u `yt-reply.mjs`) i proverava citat, dužinu, link i `@` pre
svake objave; Claude ne može da ga zaobiđe sadržajem outbox-a.

**3. Claude korak nema ni YouTube tajne ni `GITHUB_TOKEN`**; `--fetch` i `--post` nemaju Claude token.

**4. `bot/run/` je zapečaćen.** `--fetch` potpisuje `inbox.json`, `meta.json`, `episodes.md` i sve u `kb/` HMAC-om
(ključ je refresh token bota, koji Claude korak nema). `--post` ne objavljuje ništa kad potpis ne
odgovara: izmenjen inbox bi značio odgovor u tuđoj niti, izmenjena baza lažan citat (10. dec 2026).

---

## 9. `fx.json` i `map/`: efekti preko slike i mape (od 2026-12-13)

Oba su opciona. Epizoda bez njih radi kao i pre.

### 9.1 `episodes/<slug>/fx.json`

Piše agent, ručno. Čita `tools/fx.mjs` kroz `assemble.mjs`.

```json
{ "schema_version": 1, "shots": { "01": [ { "kind": "date", "top": "NOVEMBER 9", "year": "1989", "cue": "November", "year_cue": "1989" } ] } }
```

Ključ je `shot_id`, vrednost niz efekata. Svaki efekat ima `kind` i **tačno jedno** od `cue` (reči iz naracije tog shota) i
`start` (sekunde od početka shota, kad efekat prethodi rečima). `delay` je pomeraj u sekundama. Efekat traje do kraja shota.
Efekti rade samo na `render_mode: "still"`. Koordinate i poluprečnici su udeli kadra 0–1 (`rx`/`ry` oba u udelu **širine**), a
veličine slova i debljine pikseli na 1920×1080.

| `kind` | Sloj | Obavezno | Opciono |
|---|---|---|---|
| `date` | ekran | `year` | `top`, `year_cue`, `pos`, `underline`, `line_cue` |
| `name` | ekran | `text` | `sub`, `size`, `pos`, `underline`, `line_cue` |
| `place` | ekran | `text` | `pos`, `row: 2` (ispod datuma), `underline`, `line_cue` |
| `count` | ekran | `from`, `to` | `to_cue`, `sub`, `prefix`, `suffix`, `dur`, `color`, `halo`, `scrim`, `size`, `dy`, `pos` |
| `quote` | ekran | `text` | `marks`, `size`, `color`, `halo`, `scrim`, `dy`, `pos` |
| `line` | slika | `points` ili `geo` | `dur`, `width` (broj, ili `[početak, kraj]` za perspektivu) |
| `circle` | slika | `at` ili `geo`, `rx`, `ry` | `dur`, `width` |
| `pin` | slika | `at` ili `geo` | `size` |
| `area` | slika | `rings` ili `geo` | `color`, `opacity` |
| `label` | slika | `at` ili `geo`, `text` | `size`, `spacing`, `color`, `halo`, `rotate` |
| `typed` | slika | `at`, `text` | `size`, `rotate`, `dur`, `underline`, `line_cue` |
| `list` | slika | `at`, `lines`, `step` | `size`, `every` |
| `lights` | slika | `at` (niz tačaka), ili `geo` linije + `n` | `only` ili `except` (redni brojevi od 0), `every`, `off_cue`, `off_dur`, `size` |

`pos`: `upper-left` · `upper-right` · `lower-left` · `lower-right`. Boje: `cream` · `ink` · `red` · `blue`.
`geo` je `"<mapa>#<ime>"` iz `map/<mapa>.geo.json`.

**`underline: true`** povlači crvenu crtu ispod natpisa kad natpis stigne, ili na `line_cue`. Crta je 16 px (na papiru, `typed`,
11 px; `width` menja oba), deblja od linija na slici (8–9 px). Najviše **5 u celoj epizodi** (`MAX_UNDERLINES`), samo za
najvažnije događaje, godine i mesta; šesta zaustavlja montažu, a vrsta koja ne ume `underline` je greška (vlasnik, 13. dec 2026).

**Prava linija ima tačno dve tačke.** Alat ne dodaje podrhtavanje, pa je svaka tačka između početka i kraja skretanje. Linija
koju nešto zaklanja (berlin-wall 08, kalem žice) su dva efekta sa iste prave. Kriva linija se uzima iz mape (`geo`).

**`quote`** nema ni `cue` ni `start`: svaka reč izlazi kad je izgovorena. `text` zato mora da bude neprekinut niz reči iz naracije
tog shota (veličina slova i interpunkcija ne smetaju), a red se prelama samo na `\n`. Znak bez slova između reči (crtica, tri tačke)
nije izgovoren: izlazi zajedno sa prethodnom rečju (prvi znak sa sledećom). Isto važi za `quotes` na mapi (§10.2). `marks: false` skida navodnike, za natpis koji
nije ničiji citat (naslov vesti, „THE DEATH STRIP").

**`to_cue`** drži početni broj brojača do druge reči: „eighty-one … only twelve" je `from: 81`, `cue: "eighty-one"`, `to: 12`,
`to_cue: "twelve"`.

**`lights`** raspoređuje `n` svetala ravnomerno po liniji iz mape; `only` i `except` dele isti raspored na dva efekta, pa neka
svetla gore do kraja, a ostala se gase redom od `off_cue` za `off_dur` sekundi.

Koordinate pripadaju **jednoj izabranoj slici**. Kad vlasnik izabere drugu sliku za shot sa linijom, krugom ili kucanim tekstom,
koordinate tog shota se mere ponovo.

### 9.2 `episodes/<slug>/map/`

| Fajl | Piše | Git |
|---|---|---|
| `maps.json` | agent: `sources` (`file`, `url`, `license`) i `maps.<id>` (`view`, `layers`, `points`, `folds`) | da |
| `data/*.geojson` | `map.mjs` skida sam kad fali | ne |
| `<id>.geo.json` | `map.mjs`: `areas.<ime>.{center, rings}`, `lines.<ime>`, `points.<ime>` u udelima kadra | da |
| `../shots/shot<id>.jpeg` | `map.mjs`, pravo u kadar montaže (`<id>` je `shot_id`) | ne (medij) |

Izvor ulazi u `maps.json` samo sa licencom koja dozvoljava komercijalnu upotrebu. Slojevi (redom kojim su napisani): `sea`,
`outline`, `groups`, `water`, `rivers`, `lines`, `text`. `view.km` je **visina** kadra u kilometrima.

## 10. `scenes.json`: scene preko slika (od 2026-12-21)

Opciono. Epizoda bez scena radi kao i pre. Dizajn i razlozi: `docs/superpowers/specs/2026-12-20-scene-i-naracija.md`
(faza 1). Shot koji nosi scenu je u 3.3.3; crta je `tools/scene.mjs`.

### 10.1 `episodes/<slug>/scenes.json`

Piše agent, ručno, posle `align`-a i odobrenog plana kadrova. Komituje se.

```json
{
  "schema_version": 1,
  "media": {
    "sat-bay": { "file": "scenes/media/sat-bay.jpg", "url": "https://tiles.maps.eox.at/wms?…", "license": "CC BY 4.0",
      "credit": "Sentinel-2 cloudless by EOX (Copernicus Sentinel data 2016 & 2017)", "on_screen": true },
    "adult": { "file": "scenes/media/adult.png", "origin": "flow", "key": "green" }
  },
  "scenes": {
    "date-2": { "kind": "board", "items": [ { "id": "letter", "type": "card", "at": [0.22, 0.30], "start": 0,
      "title": "THE LETTER", "text": "On the {date|24th of August}" } ],
      "marks": [ { "type": "strike", "on": "letter.date", "cue": "wrong by two months" } ] }
  }
}
```

**`media`** — svaka slika koju scena koristi (`src`). `file` je relativna putanja sa `/` i fajl mora da postoji (medij se ne
komituje). Tuđa slika nosi `url` (`https://`), `license` i `credit`; naša slika iz Flow-a umesto toga nosi `"origin": "flow"`.
`"key": "green"` znači ravnu zelenu pozadinu koju stranica skida pri učitavanju (isečena figura, bela ivica). `"on_screen": true`
ispisuje `credit` u sceni (traži `credit`). Spisak izvora za opis videa agent piše ručno u `publish.md`.

**`scenes`** — ključ je ime scene (`SLUG`, isto kao `shot.scene`), vrednost `{ "kind": …, <kolekcije> }`. Jedna scena je u
tačno jednom shotu; nastavak (`date-2` posle `date-1`) je nova scena koja ponavlja elemente prve sa `start: 0`.

### 10.2 Vrste i kolekcije (`KIND_SPEC` u `tools/scene.mjs`)

Zatvoren spisak: nepoznata vrsta, kolekcija, ključ ili `type` je greška u `--check`. „Vremenska" znači tačno jedno od `cue` i
`start`. Ključ `<x>_cue` je pod-radnja istog elementa: alat upiše `<x>_t` i `<x>_dur` (trajanje `<x>_dur` ako je zadato, inače
iz `ACTION_DUR`, inače ulazak 0,45 s). `to_cue` je kraj glavne radnje (`dur = to_t − t`).

| Vrsta | Kolekcija | Vremenska | Obavezno | Dozvoljeno još | Radnja za `dur` |
|---|---|---|---|---|---|
| sve | `captions` | da | `text` | — | `enter` |
| `board` | `items` (`type`: `card`, `stamp`) | da | `id`, `type`, `at` | `w`, `rotate`, `paper` (`paper`, `plaster`, `note`), `title`, `text` (raspon `{ime\|tekst}`), `text_cue`, `caption`, `write`, `write_cue`, `crumble_cue` | `enter` |
| | `strings` | da | `from`, `to` (id stavke) | — | `string` |
| | `marks` (`type`: `strike`, `circle`) | da | `type`, `on` | — | po `type` |
| | `camera` | da | `to` (id, `all` ili tačka table `[x, y]` u udelima kadra; od 23. dec 2026) | `zoom` (za tačku podrazumevano 1), `dur` | `camera` |
| `vox` | `pages` | da | `lines` | — | `enter` |
| | `pages[].lines` | da | `text` | `size` (`big`, `normal`), `marker_cue`, `strike_cue` | `enter` |
| | `figures` | da | `id`, `src`, `at`, `h` | `flip`, `tint_cue`, `off_cue`, `moves` | `enter` |
| | `figures[].moves` | da | `to` | `dur` | `move` |
| | `tags` | da | `text`, `at` | `style` (`cream`, `red`), `size` (`big`, `normal`), `rotate`, `off_cue` | `enter` |
| | `circles` | da | `at`, `rx`, `ry` | `off_cue` | `circle` |
| | `drawings` | da | `name` (fajl `scenes/<name>.js`) | bilo šta; svaki `<x>_cue` se rešava | `enter` |
| `map` | `layers` | ne | `src`, `bounds` (`[w, s, e, n]`) | `flat_sea` | — |
| | `camera` | da | `center` (`[lon, lat]`), `width` (stepeni) | `dur` | `camera` |
| | `labels` | da | `text`, `at` (`[lon, lat]`) | `offset` (px), `size` | `enter` |
| | `routes` | da | `points` (≥ 2 `[lon, lat]`) | `to_cue`, `dur`, `ship`, `dashed` | `route` |
| | `arrows` | da | `from`, `to` (`[lon, lat]`) | `dur` | `route` |
| | `ash` | da | `vent`, `toward` | `dur` | `ash` |
| | `quotes` | ne; reči nose vreme | `text`, `at` (udeli ekrana) | — | `word` po reči |
| | `callouts` | da | `text`, `at` (udeli ekrana) | `sub` | `enter` |

`ACTION_DUR` (s): `enter` 0.45 · `text` 0.45 · `write` 1.1 · `crumble` 1.2 · `circle` 0.7 · `strike` 0.5 · `marker` 0.45 ·
`string` 0.8 · `route` 1.2 · `ash` 4.0 · `tint` 0.4 · `move` 0.7 · `off` 0.3 · `camera` 1.0 · `word` 0.35.

`at` na tabli i u Vox sceni su udeli kadra 0–1, kao u `fx.json` (i `rx`/`ry` kruga su udeli širine i visine kadra, a `rotate` je u stepenima); na mapi su `[lon, lat]`, osim `quotes` i `callouts` (udeli ekrana).

**`on`** na oznaci table pokazuje na `<id>` (cela stavka), `<id>.title`, `<id>.text`, `<id>.write` ili `<id>.<ime>` za raspon
`{ime|tekst}` iz teksta te stavke. Raspon se crta kao običan tekst, a pamti se njegov pravougaonik. Pečat crta samo svoj tekst, pa
oznaka na pečatu ide na `<id>`, `<id>.text` ili raspon; `<id>.title` i `<id>.write` na pečatu su greška u `--check`.

### 10.3 Vreme (spec §3.2)

- `cue` su reči iz naracije **tog shota** i moraju da postoje **tačno jednom**; ponovljen ili nepostojeći `cue` je greška, a rešenje
  je duži `cue` (isto pravilo važi i u `fx.json`). Vreme je sekunda od početka shota (`cueTime` iz `fx.mjs`).
- `start: 0` bez `dur` znači „stoji od prvog frejma" (`dur: 0`); sa `dur` se animira od nule.
- Kamera kreće 0,3 s **pre** reči (`CAMERA_LEAD`), da stigne dok se element spušta.
- Svaki pokret (glavna radnja, pod-radnja, kamera, poslednja reč citata) se završava bar **0,25 s pre reza** (`END_GAP`);
  inače greška nosi kraj pokreta i rez. Spori pomak kamere do samog reza (drift) ne potpada pod ovo pravilo.
- Scena traje 3–30 s (dužina shota, 3.3.3).

### 10.4 `tools/scenes/strokes.json`

Rukopis ugljem se crta potezima, ne fontom: `{ "unit": 100, "glyphs": { "<slovo>": { "w": <širina>, "strokes": [[[x, y], …], …] } } }`,
kutija visine 100 (0 = vrh), potezi redom kojim se pišu. Za Pompeju: I, V, X, K, N, O i `·`. Slovo iz `write` kojeg nema u tabeli
je greška u `--check`, ne tiha zamena; razmak je dozvoljen.

### 10.5 Fajlovi

| Fajl | Git |
|---|---|
| `tools/scene.mjs`, `tools/scenes/` (stranica, zajednički deo, tri vrste, `strokes.json`) | da |
| `episodes/<slug>/scenes.json`, `scenes/*.js` (crteži samo te epizode), `scenes/cutouts.md` | da |
| `episodes/<slug>/scenes/media/`, `shots/scene-*.mp4` | ne (medij) |
