---
name: at-assemble
description: Use when cutting a finished Animated Tales episode into final.mp4 - runs tools/assemble.mjs, reads qc-report.md, and names the shots that must be regenerated before final review. Do NOT use for building a storyboard (that is at-storyboard) or for prompt QA (that is at-qa).
---

# at-assemble — montaža

`storyboard.json` + klipovi + narracija + end card → `final.mp4` + `qc-report.md`.

## Pravilo broj jedan: nema montaže bez svih delova

> **Video se ne renderuje dok ne postoji svaki deo u obliku koji storyboard traži.** Kad nešto
> fali, jedini izlaz ovog skila je **obaveštenje** šta nije urađeno — nikakav video.

Odluka korisnika (greek-gods-part-1, 2026-09-23), posle montaže u kojoj je rupa premošćena
slate-om: „nikada ne pravi video ukoliko nemaš sve delove, već mi daj samo obaveštenje šta nije
urađeno".

Šta se računa kao deo koji fali — svaki od ovih slučajeva zaustavlja montažu:

- **fajla nema** — ni pod storyboard imenom ni u korenu epizode
- **pogrešan sadržaj** — fajl nosi broj shota, a na kontakt-listu se vidi drugi kadar (brojevi
  u imenima kližu; vidi korak 0)
- **pogrešan oblik** — slika tamo gde storyboard traži klip
- **prekratak izvor** — klip kraći od `use_len` (sekcija „Prekratki izvori" u `qc-report.md`)

Zabranjeno bez izričitog odobrenja korisnika **za taj shot**: slate i placeholder, still pokret
umesto klipa, usporavanje ili zamrznut frejm da se dobije trajanje, i pozajmljivanje susednog
kadra.

**Zamrznut poslednji frejm, kad ga korisnik odobri.** Odobrenje za prekratak klip upisuje se
u `episode.json` → `"freeze_tail": ["09", "12"]` (samo shotovi koje je korisnik imenovao). Tada
`assemble.mjs` drži poslednji frejm do reza (`tpad`), zvuk tog repa je tišina, a `qc-report.md`
ima sekciju „Zamrznut poslednji frejm". Shot koji nije na spisku i dalje zaustavlja montažu.
U greek-gods-part-2 (2026-10-16) korisnik je ovo odobrio za manjkove od 0.2 do 0.55s, jer duže
generisanje troši kredite. Zato u obaveštenju uz kratak manjak ponudi i ovu opciju, ali nikad
je ne primeni bez odobrenja.

**Manjak podeljen na pola** (`"freeze_split": ["01"]`, odobrio korisnik za el-dorado shot 01,
2026-11-18, manjak 1.7s). Prvi frejm se drži ispred klipa, poslednji iza njega, svaki za pola
manjka, a pokret ide u sredini. Dugačak rep od jednog zamrznutog frejma se vidi kao zastoj, pa za
veći manjak ovo je druga opcija koju treba ponuditi uz regenerisanje. Isto važi: samo shotovi koje
je korisnik imenovao, zvuk zamrznutih delova je tišina (klip kreće posle početka), a `qc-report.md`
ima sekciju „Zamrznut prvi i poslednji frejm“. Shot u oba spiska se deli.

Obaveštenje je tabela, po shotu: broj · vreme u videu (m:ss–m:ss) · šta fali · dužina
generisanja (cela sekunda 3–15) · komanda `node tools/shotlist.mjs episodes/<slug> --only NN`.
`--dry-run` i kontakt-list smeju da se puste. Render ne sme.

## Tok

### 0. Predaja materijala i kontakt-list

Korisnik predaje materijal u **koren epizode** kao `shotNN.mp4` / `shotNN.jpeg`, a storyboard
traži `shots/partNN.mp4` / `shots/shotNN.jpeg`. Kopiraj u `shots/` pod storyboard imenima,
originale ne diraj. `shotNN.jpeg` pored `shotNN.mp4` je početni frejm klipa, ne still. Poslednja
numerisana slika je subscribe end kartica i ide u `endcard_file`.

Pre montaže napravi kontakt-list (frejm iz sredine svakog shota) i uporedi ga sa `SUBJECT`
blokom svakog `image_prompt`-a. Tako je u greek-gods-part-1 otkriveno da je `shot13.mp4` bio
kadar 14.

### 1. Montaža

```
node tools/assemble.mjs episodes/<slug> --dissolve 8
```

Hard cut svuda osim, uz `--dissolve`, između linked shotova istog beata.

| Opcija | Značenje |
|---|---|
| `--dissolve 8` | cross-dissolve od N frejmova unutar `link_group`-a; `0` isključuje |
| `--res 1080p` | `720p` · `1080p` · `1440p` · `2160p` (podrazumevano `1080p`) |
| `--out final.mp4` | ime izlaznog fajla u folderu epizode |
| `--outro-start 281.7` | odakle end card preuzima sliku (inače iz `timing.json`) |
| `--force` | dozvoli prepisivanje izlaza koji ovaj alat nije napravio |
| `--dry-run` | samo validacija, plan rezova i `qc-report.md`, bez rendera |

**Pusti prvo `--dry-run`.** Daje `qc-report.md` i plan rezova bez čekanja na render, pa se
nedostajući ili prekratki klipovi vide odmah.

### 2. Čitanje `qc-report.md`

Alat piše `episodes/<slug>/qc-report.md`. Tabela na vrhu je rezime; ispod nje je po sekcija na
proveru.

| Provera | Šta znači kad nije OK |
|---|---|
| **Nedostajući partovi** | shot iz storyboard-a nema klip na disku — montaža ga ne može ubaciti |
| **Prekratki izvori** | klip ne traje do kraja svog reza; sa `--dissolve` treba i višak za prelaz |
| **Ukupni drift** | pokrivenost naspram narracije, prihvatanje ±0.2s. Rep end carda **nije** drift — poredi se pokrivenost, ne ukupno trajanje. |
| **Kandidati za regeneraciju** | vidi dole — ovo je glavni posao ovog skila. **Still kadrovi se ovde ne pojavljuju** — slika nema trajanje, pa ni udeo iskorišćenja. |
| **Still kadrovi** | sekcija postoji samo kad epizoda ima slika. WARN znači da je slika uža od `1.15 × širina izlaza`, pa je zum dovlači naviše i to se vidi. Popravka je regenerisati sliku u većoj rezoluciji ili montirati na nižem `--res`, ne menjati pokret. |
| **Primenjeni prelazi** | koliko dissolve-ova je stvarno primenjeno i koliko preskočeno |
| **Izostavljeni i skraćeni shotovi** | shot koji prelazi `outro_start` end card skraćuje ili izbacuje. Nije greška, ali se ne prećutkuje. |

### 3. Javi šta treba ponovo generisati — pre finalnog reviewa

Ovo je razlog zbog kog skil postoji.

Sekcija **Kandidati za regeneraciju** izlistava shotove kod kojih je iskorišćeno **manje od
50%** generisanog klipa. To je bačeno generisanje i, po pravilu, pokret sabijen u premalo
vremena — klip od 10s čiji se koristi 3s skoro uvek izgleda kao da je presečen na pola poteza.

```
| Shot | Klip | Generisano | Iskorišćeno | Udeo |
|---|---|---|---|---|
| 33 (skraćen outrom) | `part33.mp4` | 10.01s | 3.125s | 31.2% |
```

Imenuj te shotove korisniku **pre finalnog reviewa**, ne posle. Uz svaki reci i udeo — 31%
i 48% nisu isti slučaj.

Za regeneraciju uputi na:

```
node tools/shotlist.mjs episodes/<slug> --only 33
```

`--only` prima i `7` i `07`, više brojeva razdvojenih zarezom (`--only 07,12,18`). Ispisuje
promptove doslovno i korake generisanja za baš te shotove.

**Popravka je kraći pokret, ne duži klip.** Prompt se prepravlja tako da `MOTION BUDGET` i tri
vremenska proreza stanu u `use_len` koji shot zaista koristi. Menjanje `use_len`-a da bi se
poklopio sa klipom je pomeranje tajmlajna i pripada `at-storyboard`-u.

Shot označen `(skraćen outrom)` je poseban slučaj: njega je skratio end card, ne loš rez.
Regeneracija ima smisla samo ako se i dalje jasno vidi da je pokret presečen.

**Still kadar se ne regeneriše zbog iskorišćenja.** Slika nema trajanje koje bi se bacilo, pa
jedini razlog da se pravi ponovo jeste WARN o rezoluciji ili sam sadržaj kadra. `--only` radi
isto — ispisuje image prompt i dva koraka umesto tri.

### 4. Finalni render

Tek kad pravilo broj jedan prolazi (svaki deo postoji, u pravom obliku i sadržaju) i kad su
kandidati regenerisani (ili svesno prihvaćeni), pusti montažu bez `--dry-run`.

### Template (antikythera-mechanism, prihvaćen 2026-09-15)

Ovako izgleda svaki video, a ne slideshow:

- **Still pokret je gladak.** `stillFilter` koristi `perspective` (float prozor, `eval=frame`) na
  2× kanvasu, zum `STILL_ZOOM = 1.06`, ease-in-out. **Nikad `zoompan`** — iseca u celim
  pikselima i slika trza/treperi (to je bila greška prve verzije, zum 1.15 linearno).
- **Uvod je animiran.** `episode.json` → `intro_file` (npr. `shots/video1.mp4`) zamenjuje prvi
  shot; zvuk klipa ide ispod narracije na `intro_volume` (0.2) sa fade-om 0.3s pred rez.
- **Zvuk klipova se čuje (od 2026-09-23).** Klipovi se ne mutiraju skroz: ambijent iz scene ide
  ispod narracije na **10,5%** (`CLIP_VOLUME = 0.105`). Bilo je 15%, ali je u nekim scenama
  prenaglasilo narraciju, pa je 2026-11-18 smanjeno za 30% (0.15 × 0.7). Ako i ta jačina negde
  pređe narraciju, prvo proveri taj klip, pa tek onda spuštaj podrazumevanu vrednost za sve.
  `episode.json` → `clip_volume` nadjačava, a `0` je stari nemi režim. Still kadrovi i end card daju tišinu. Trag se slaže na sempl tačno uz
  frejmove (`ambientArgs`), pa ne može da se raziđe sa slikom. `qc-report.md` ima red
  „Zvuk klipova" sa brojem klipova koji uopšte imaju zvuk.
- **End kartica je poslednji shot.** `endcard_file` (npr. `shots/endKartica.jpeg`) preuzima
  sliku na `t_in` poslednjeg shota i drži do kraja narracije + 1.5s. `--outro-start` nadjačava.

### 5. Publish komplet

Kad je video spreman za objavu:

1. `node tools/publish.mjs episodes/<slug>` — piše `subtitles.srt` (YouTube ne prima JSON) i
   štampa rečenice sa m:ss vremenima.
2. Napravi `episodes/<slug>/publish.md` po `docs/publish.md`: 5 različitih TITLE OPTIONS
   (rangirano, 1 = preporuka; konkretni — ime glavne/poznate ličnosti i događaj koji se desio,
   nikad „the Pharaoh" / „the Emperor" umesto imena), DESCRIPTION sa Chapters blokom (prvi 0:00, najmanje 3, svaki
   ≥10s, vremena samo iz liste rečenica), HASHTAGS i PINNED COMMENT. Naslov dopunjuje
   thumbnail, ne ponavlja njegov tekst.
3. Napravi `episodes/<slug>/medium.md` po `docs/medium.md` — **uvek uz publish.md, u istoj sesiji**:
   članak za Medium drugačiji od skripte (nove reči, dubina iz `research.md`), naslov ispod kog je
   thumbnail linkovan na video (`{{THUMBNAIL}}` / `{{VIDEO_URL}}`, popunjava ih alat), 1 link ka videu
   do 800 reči, 2 od 800, podnožje sa kanalom i sajtom. Video u tom trenutku još nije javan.
4. Napravi `episodes/<slug>/community.md` po `docs/community.md` — **uvek uz publish.md, u istoj sesiji**:
   YouTube community post; prva rečenica je linija za pretragu (jedna rečenica, ≤100 znakova, svi
   `protagonists`, nije nijedan od 5 naslova), 50–150 reči, `{{VIDEO_URL}}` u redu pred 2–3 hashtaga
   (`#AnimatedTales`), `image:` = kadar iz videa sa glavnim likom (`final.mp4 @ m:ss`).
   `node tools/community.mjs episodes/<slug> --image` pa **pogledaj** `community.jpeg`.
   Uz to napiši `episodes/<slug>/viewer-notes.md` po `docs/publish.md`, odeljak VIEWER NOTES (javna beleška koju bot
   za komentare citira: ko nedostaje, gde se izvori razilaze).
5. Ponovo `node tools/publish.mjs episodes/<slug>` — mora da javi da chapteri, naslovi, medium.md **i community.md**
   prolaze (isto možeš sa `node tools/medium.mjs episodes/<slug> --check`).
6. Kad korisnik objavi video na YouTube-u, `node tools/community.mjs episodes/<slug> --print` daje tekst posta sa
   pravim linkom i sliku; post objavljuje korisnik, a `--posted <link>` upisuje da je objavljen. Članak ide na Medium:
   `node tools/medium.mjs episodes/<slug> --watch` čeka da se video pojavi u feedu kanala i objavi
   ga; `node tools/medium.mjs --sweep` je jedan prolaz kroz sve epizode (Task Scheduler:
   `--install-task`). Rezultat je u `episodes/<slug>/medium.json`; isti članak se nikad ne
   objavljuje dvaput. Prvi put: `--login` (prijava jednom) i `--profile` (bio i About stranica).

## Šta ovaj skil ne radi

- **Ne menja `storyboard.json`.** Ni promptove, ni vremena. Prompt pale provere popravlja
  `at-qa`; vremena i beat mapu `at-storyboard`.
- **Ne piše `storyboard.md`** — to radi isključivo `render.mjs`, i taj fajl se nikad ne menja
  ručno.
- **Ne generiše klipove.** Izlistava ih i upućuje na `shotlist.mjs`.
- **Ne premošćuje rupe.** Nema slate-a, still-a umesto klipa, usporavanja ni zamrznutog frejma
  bez izričitog odobrenja za taj shot — vidi pravilo broj jedan.
- **Ne prećutkuje skraćene shotove**, ni kad je skraćenje ispravno.
