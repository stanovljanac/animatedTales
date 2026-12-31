---
name: at-script
description: Use when writing or checking research.md and script.md for an Animated Tales episode - stages 03-04, after the owner picks a topic and before narration is recorded. Also use when asked "is this accurate", "proveri činjenice", "check the facts", when a script changes before narration, or when a research.md lists sources as "Not read" or "cited from memory". Do NOT use once narration.mp3 exists - the script is frozen (AGENTS rule 1); for storyboard prompts use at-storyboard, for prompt QA at-qa.
---

# at-script — stage 03–04: research → skripta → provera

Agent piše research i skriptu i **sam ih proverava pre predaje**. Greška nađena posle snimanja
košta novi ElevenLabs render i novi `align` (pravilo 1), zato provera ide ovde.

> Tvrdnja ulazi u skriptu samo kroz `claims.json`. Stavka važi samo za ono što stoji doslovno u
> sačuvanom tekstu izvora. Sažetak fetch alata nije izvor.

Provera ima dva sloja i nijedan ne zamenjuje drugi. **Mašina** (korak 4) meri vezu skripta →
stavka → citat → pročitan izvor. **Protivnik** (korak 5) meri smisao. `BLOCKING 0` znači da je
veza cela, **ne** da je skripta tačna.

> **Predanje nije zapis.** Mit, legenda i usmena priča nemaju zvanične podatke — postoje samo
> kao prepričavanje, sa kolena na koleno. Za `TRADITION` se ne traži dokaz da se desilo ni drugi
> izvor; traži se da je verzija iz skripte zaista viđena u nekom prepričavanju (ne izmišljena) i
> da je u glasu ograđena („the story says“, „in one telling“). Strogost je za `RECORD`.

## Kad

| Stanje epizode | Šta radiš |
|---|---|
| tema izabrana, nema research-a | koraci 1–6 |
| skripta postoji, `narration.mp3` ne postoji | koraci 4–6, pa popravke |
| `narration.mp3` postoji | **ne menjaš skriptu**: prijavi nalaz vlasniku i stani |

## Tok

### 1. Izvori: tekst, ne sažetak

```
node tools/sources.mjs fetch <url> --id S1 --kind <primary|secondary|tertiary> episodes/<slug>
node tools/sources.mjs add --file <txt|html|pdf> --id S2 --kind primary --title "…" [--url <url>] episodes/<slug>
node tools/sources.mjs mark --id S3 --status <summary|not_read> --kind secondary --title "…" episodes/<slug>
node tools/sources.mjs list episodes/<slug>
```

`fetch` i `add` čuvaju doslovan tekst u `.cache/sources/Sn.txt` i upisuju izvor u
`claims.json.sources` kao `status: full`. Samo oni smeju `full`; `mark` sme `summary` i `not_read`.

- WebFetch i `web-fetch` agent vraćaju **sažetak**: izvor viđen samo tako je `summary`.
- 403 (sacred-texts): `fetch` sam prelazi na `curl`. Ako ni to ne ide: mirror, Gutenberg, ili
  Chrome `get_page_text` → sačuvaj u fajl → `add --file`.
- PDF ide kroz pypdf (`fetch` ili `add --file x.pdf`). `Read` nad PDF-om ovde ne radi.
- Posle `fetch`-a pogledaj broj znakova: stotinak znači JS stranicu ili blokadu, ne tekst.
- Ništa ne radi → `mark --status not_read`. Takav izvor sam ne nosi nijednu stavku iz skripte (V5).

### 2. Research (03) i knjiga tvrdnji

`research.md` piši po `docs/prompts/03-research.md` i `channel-bible.md` §3. Svaku tvrdnju koja
može da uđe u skriptu upiši u `claims.json.claims` (ugovor: `docs/reference/schemas.md` §6):

```json
{ "id": "C05", "category": "RECORD", "weight": "E",
  "text": "Meredith claimed 986 kills with 9,860 rounds",
  "support": [{ "source": "S1", "quote": "he claimed 986 confirmed kills with 9,860 rounds" }],
  "variants": [],
  "script_says": ["His report claimed 986 birds killed with 9,860 rounds"] }
```

- `category`: vrsta tvrdnje, tačno jedna: `RECORD` · `TRADITION` · `INTERPRETATION`.
- `weight`: trijaža iz research-a (`E` · `S` · `O`). Snagu dokaza **ne upisuješ**, alat je računa
  iz `support` (broj pročitanih izvora i njihov `kind`).
- `support[].quote`: prepiši iz `.cache/sources/Sn.txt`, reč po reč. Oznake `[12]` možeš izostaviti.
- `variants`: broj koji se razlikuje između izvora ili prevoda, svaki sa svojim izvorom.
- Predanje (`TRADITION`) sme da stoji na jednom prepričavanju, pa i na sažetku (`status: summary`)
  kad se tekst ne može sačuvati. Verzije se razlikuju: izaberi jednu i upiši izvor te verzije.
- `terms`: ime koje se ponavlja → stavka koja ga uvodi (`"Meredith": "C02"`).
- Kad se biblija serije i izvor razlikuju, važi izvor; ispravi bibliju (pravilo 9).

### 3. Skripta (04)

Skriptu piši po `docs/prompts/04-script.md`. Rečenica koja nosi **broj (ciframa ili rečima),
datum, navod ili ime** mora imati stavku čiji `script_says` sadrži taj deo doslovno, bez audio
tagova. Ime koje se ponavlja ide u `terms`. `TRADITION` i `INTERPRETATION` nose ogradu u istoj
rečenici („tradition says", „by one count", „historian X calls").

**Prvih 30 sekundi** (vlasnik, 28. dec 2026) piše se po odeljku „The first 30 seconds" u
`04-script.md`. Pre koraka 4 izdvoji prvih ~75 izgovorenih reči i proveri ih rečenicu po rečenicu:
nema objašnjavanja izvora, godine ni porekla; nov događaj na ~12 reči; pitanje ili ulog do ~25. reči;
najviše jedno novo ime do ~37. reči. Alat ovo ne meri.

**Ko, šta, zašto** (vlasnik, 31. dec 2026) piše se po odeljku „Say who, what and why“ u `04-script.md`. Skripte su
ispadale apstraktne jer pisac gleda u research i zna na koga se misli, a slušalac čuje rečenicu jednom. Pre koraka 4
pročitaj celu skriptu kao neko ko o temi ne zna ništa i za svaku rečenicu pitaj *ko? šta tačno? zbog čega?* Gde tekst ne
odgovara, dopiši ime, stvar ili uzrok (uzrok samo ako ga izvor nosi, uz stavku). Kad skraćuješ: izbaci **celu sporednu
epizodu**, nikad spojnice i imena.

### 4. Provera: mašina

```
node tools/factcheck.mjs episodes/<slug>
```

Alat piše `factcheck-report.md` (DO-NOT-EDIT) i vraća exit 1 kad postoji BLOCKING nalaz.

| Nalaz | Šta je pokvareno | Popravka |
|---|---|---|
| **V1** | broj, datum ili ime usred rečenice bez stavke | dodaj stavku sa citatom ili izbaci element |
| **V2** | citat nije doslovno u tekstu izvora | prepiši ga iz `.cache`; ako je bio iz sažetka, ponovi `fetch` |
| **V3** | `script_says` nije u skripti | skripta je promenjena: uskladi stavku **i proveri da li je promena tačna** |
| **V4** | navod („…") bez stavke | stavka sa izvorom ili prepričaj bez navodnika |
| **V5** | stavka iz skripte nema pročitan izvor (`full` + tekst); `TRADITION` sme i na sažetku (tada A3) | pročitaj izvor ili izbaci tvrdnju; `not_read` ne nosi ni predanje |
| **V6** | outro van 30–42 reči, `[sighs]`, `claims.json` van ugovora, deo naracije preko 10.000 znakova | po `04-script.md` i `schemas.md` §6; predugačak deo podeli redom `--WARNING - 10k characters limit --` na granici pasusa |
| A1 | `TRADITION`/`INTERPRETATION` bez ograde u rečenici | dodaj jednu ogradu |
| A2 | izvori se razilaze (`variants`), a rečenica daje jedan broj | raspon ili „by one count" |
| A3 | `RECORD` sa `weight: E` na jednom pročitanom izvoru ili samo `tertiary`; `TRADITION` samo kroz sažetak | `RECORD`: otvori izvor na koji fusnota vodi (`sources.mjs fetch`, sme i u koraku 5); ne ide → „Nije provereno“. `TRADITION`: samo u „Nije provereno“ |
| A4 | superlativ (first, only, largest, never…) | obavezno u koraku 5.2 |
| A5 | telo i outro preko ~1.160 reči (dokumentarac od slika, `format: "documentary"`, nema granicu i ne dobija A5) | procena; meri se trajanje snimka (pravilo 10). Izbaci celu sporednu epizodu, ne sabijaj rečenice |
| A6 | pasus ili tri rečenice zaredom počinju zamenicom bez ijednog imena | upiši ko ili šta; ostaje samo kad je jasno iz prethodne rečenice |

**Alat ne vidi:** ime na početku rečenice, ime malim slovom, naziv događaja kao opštu imenicu
(„the mutiny"), uzrok koji fali između dva događaja, i smisao. Outro (formula kanala) je izuzet od V1, V4 i A4.

### 5. Provera: protivnik

Pročitaj skriptu kao recenzent koji **traži grešku**, ne kao pisac. Za svaku stavku iz tabele
„Stavke sa weight E“ u `factcheck-report.md` (i one sa V3) i svaki nalaz A1–A4 otvori
`.cache/sources/Sn.txt` na mestu citata, pročitaj i rečenicu pre i posle, pa zapiši presudu
`ista` · `ispravljena` · `izbačena`. Kad stavka stoji na jednom tertiary izvoru (A3), pročitaj i
izvor koji on navodi u fusnoti: tu se vidi ko je zaista rekao šta i kada.

1. **Ista tvrdnja?** Tvrdnja izvora nije činjenica: „Meredith claimed 986" ne postaje „986 were
   killed". Reči „approximately", „claimed", „reported" ne smeju da nestanu.
2. **Premisa i hook.** „Prvi", „jedini", „najveći": izvor mora to da kaže izričito
   (la-navidad: „first European settlement" je bilo netačno).
3. **Uzrok.** Izvor kaže „posle", skripta ne sme da kaže „zbog".
4. **Ko, gde i kada.** Navod pripada pravoj osobi, pravom dokumentu i pravom vremenu: citat iz
   novina 1953. nije „his official report". Zvanje govornika („historian“) proveri u njegovom
   tekstu, ne u Wikipediji.
5. **Izostavljeno.** Da li skraćivanje menja smisao?
6. **Ono što alat ne vidi.** Imena na početku rečenice, nazivi događaja, rečenice bez ijednog
   broja i imena („It was a war on birds").

Za `TRADITION` pitanja 1–5 glase drugačije. Ne pitaš da li se desilo, nego da li skripta prepričava
verziju koju izvor zaista nosi i da li je jasno da je to priča, a ne zapis. Greška je legenda
izrečena kao istorija („He was born in 1200 BC“ bez „tradition says“) ili detalj koji ne postoji
ni u jednom prepričavanju. Različite verzije nisu greška.

Ispravi skriptu ili stavku, pa ponovi korak 4. Nalaz se nikad ne zatvara izmišljenim izvorom:
tvrdnja bez izvora se izbacuje ili dobija ogradu.

### 6. Predaja vlasniku

Izveštaj u tri odvojena dela, pa **stani** (narraciju snima vlasnik):

- **Strukturne provere:** `factcheck.mjs` BLOCKING 0, ADVISORY N. Napiši da ovo nije potvrda tačnosti.
- **Pregled smisla:** svaka `E` stavka sa presudom iz koraka 5; šta je ispravljeno i zašto.
- **Nije provereno:** izvori `not_read` i `summary` i rečenice koje od njih zavise (pravilo 34).
  Reči: N / ~1.160.

Uz izveštaj navedi i prvih ~75 reči skripte, sa presudom za svako od četiri pravila otvaranja.

## Šta ovaj skil ne radi

- ne menja skriptu kad `narration.mp3` postoji
- ne dotera prozu usput dok popravlja nalaz
- ne bira temu i ne nastavlja na storyboard (`at-storyboard` ide posle snimanja)
- ne komituje `.cache/` (tuđ tekst ostaje van gita, pravilo 8)
