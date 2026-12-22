# Scene preko slika i njihovo vezivanje za naraciju: dizajn

> 20. dec 2026, prepravljen 21. dec u dve faze. **Faza 1 odobrena za plan izrade** (vlasnik, 21. dec 2026); faza 2 se ne
> planira dok Pompeja ne izađe. Prva primena: Pompeja (`episodes/pompeii`, #51).
> Probe izgleda: `episodes/pompeii/proba/` (`tabla.mp4`, `mapa.mp4`, `vox.mp4`).
> Plan izrade: `docs/superpowers/plans/2026-12-21-scene-faza-1.md`.
> **Faza 1 izrađena 22. dec 2026, grana `feat/scene-faza-1`** (čeka pregled i spajanje u `main`).

## 1. Namera

Dokumentarci samo od slika treba da budu življi nego berlin-wall. Uz obične kadrove (slika, spori zum, natpis) dolaze
**scene**: tabla sa dokazima, Vox objašnjenje i satelitska mapa sa letom kamere. Detaljni 2D stil ne.

Scena objašnjava nešto što jedna slika ne može: zašto je datum pogrešan, kuda je flota skrenula, koliko je duboko kamenje.
Svaki pokret u njoj kreće na izgovorenu reč.

**Cilj**
- Scena se piše kao podatak: šta se pojavi i **na koju reč**. Sekunde računa alat iz `timing.json`.
- Gotova scena je običan klip koji montaža ubaci na svoje mesto, bez ručnog poravnavanja.
- Isti alat radi za sledeće dokumentarce; nova epizoda piše podatke, ne nov kod (osim za crtež koji postoji samo u njoj).

**Nije cilj**
- Zvučni efekti (pad papira, marker). Scene su neme, kao i slike.
- Uspravna verzija za Shorts. Posledica: središnji izrez seče Vox scenu, pa Short od nje traži poseban raspored.
- Scene u epizodama sa Flow klipovima. Ništa ih ne sprečava, ali ih ovaj dizajn ne planira.

**Promašaj bi bio** i kad sve radi: scena koja otkrije odgovor pre glasa, pokret bez razloga u rečenici, ili toliko scena da
video liči na prezentaciju.

### 1.1 Dve faze (vlasnik, 21. dec 2026)

Ovo je tek drugi dokumentarac u podkategoriji koja je još u probi. Zato **faza 1** pravi samo ono što Pompeji stvarno treba,
plus zaštite od tihih grešaka. **Faza 2** (§9) je spisak stvari koje se dodaju tek kad zatrebaju drugi put, svaka sa
okidačem. Pravilo: ništa iz faze 2 se ne pravi unapred.

Dizajn je u prvoj verziji prevideo koliko već postoji: na berlin-wall je `fx.json` imao efekte na 96 kadrova (linija, krug,
pin, datum, brojač, citat reč po reč), vezane za reč kroz istu funkciju `cueTime`. Zato arhivska fotografija i papirna mapa
**nisu vrste scene**, nego obični still kadrovi sa `fx.json` (§4.4). Nov crtač se pravi samo za ono što still ne ume.

## 2. Pristupi

**Čime se crta** (vlasnik izabrao B, 20. dec 2026)

| | Dobro | Loše |
|---|---|---|
| A. proširiti ffmpeg i natpise | najmanje koda | kruto kretanje, bez senki i leta kamere |
| **B. sopstveni crtač: web stranica, Chrome bez prozora** | slojevi, kamera, tekst; 0 kredita; isti ulaz daje istu sliku | najviše posla unapred |
| C. stil već u Flow slici | skoro bez koda | delovi se ne kreću odvojeno, kvari slova i mape |

**Kako se scena piše** (izbor: 2)

1. Posebna HTML stranica po sceni, kao u probama. Najslobodnije, ali svaka epizoda kreće od nule, izgled se razilazi, a alat ne
   može da proveri ni reči ni licence.
2. **Tri gotove vrste scena i jedan JSON sa sadržajem.** Reči, natpisi i izvori se proveravaju pre rendera. Za crtež koji
   postoji samo u jednoj epizodi (presek kamenja) vrsta `vox` prima mali fajl sa crtežom.
3. Sve kroz JSON, i crteži. Jezik za opis crteža bio bi veći od samih crteža.

**Kako ulazi u montažu** (izbor: treći režim kadra, `scene`). Scena predstavljena kao Flow klip tražila bi prompt, dužinu
generisanja i kredite kojih nema. Scena preko postojećeg still kadra tražila bi sliku koju niko ne vidi.

## 3. Vezivanje za naraciju

### 3.1 Jedna scena = jedan beat = jedan shot

Scena pokriva **cele rečenice**. U `beats.json` beat dobija `"scene": "date-2"`, a `beatplan` od njega pravi tačno jedan shot i
nikad ga ne seče. Dužina scene je dužina tih rečenica, od **3 do 30 s**. Druga dužina znači drugo grupisanje rečenica, nikad
ubrzavanje.

### 3.2 Reč pokreće pokret

Svaki element nosi `cue`: reči iz naracije te scene, kao u `fx.json`. Koristi se ista funkcija (`cueTime` iz `fx.mjs`).
Svako polje koje se završava na `_cue` (`write_cue`, `text_cue`, `to_cue`…) računa se isto.

| Šta | Kad kreće |
|---|---|
| kartica, natpis, figura, oznaka na mapi | na početak prve reči iz `cue`, ulazak najviše 0,45 s |
| ispisivanje, linija, ruta | na početak `cue`; traje do `to_cue` ili zadato `dur` |
| kamera | 0,3 s **pre** reči, da stigne dok se element spušta |
| precrtavanje, marker, krug, „MALE" | na reč koja nosi zaključak, nikad ranije |
| ono što je na ekranu od prvog frejma | `start: 0` umesto `cue` |
| potpis izvora, „crtež, nije pravi odlivak" | zajedno sa elementom kome pripada |

Pravila:

1. **Slika ne otkriva pre glasa.** Zaključak se vezuje za reč koja ga izgovara („a man"), ne za početak rečenice.
2. **Šta nema reč, ne ulazi u scenu.** Zato sa table iz probe ispadaju tri fotografije (Vezuv, Hram, odlivci).
3. **`cue` mora da postoji tačno jednom** u toj sceni. Ako ga nema ili se ponavlja, alat staje i ispiše mesta; rešenje je duži
   `cue`. Isto pravilo od sada važi i u `fx.json` (na berlin-wall je svih 149 `cue`-ova jedinstveno, pa se ništa ne lomi).
4. **Poslednji pokret se završava bar 0,25 s pre reza.** Izmereno na tri epizode: od početka poslednje reči do sledeće rečenice u 90% slučajeva
   ima bar 0,78 s, pa ulazak od 0,45 s staje i kad je `cue` poslednja reč.
5. **Kadar nikad ne stoji mrtav**: kamera ima spor pomak do samog reza. Taj pomak ne potpada pod pravilo 4.

### 3.3 Scena koja se nastavlja

Kad scena kreće tamo gde je ranija stala (`date-2` posle `date-1`, `voyage-2` posle `voyage-1`), druga scena **ponavlja** elemente
prve sa `start: 0`, a prvi zapis njene kamere je mesto gde je prva stala. Između njih smeju da budu obične slike. Polje
`continues` je u fazi 2: za dve upotrebe ponavljanje u JSON-u je jeftinije od koda koji računa kraj druge scene.

### 3.4 Kad se naracija promeni

Posle novog `align`-a vremena se računaju sama, ali stari klip ostaje na disku. Faza 1 to hvata sa dve jeftine provere, obe u
montaži, koja tada **staje** uz komandu koju treba pustiti:

1. **Klip scene ima tačno onoliko frejmova koliko shot** (±1 frejm). Nov snimak naracije menja dužine rečenica, pa ova provera
   pukne sama. `lint` F1 meri isto.
2. **Klip nije stariji od `scenes.json` ni od `timing.json`.** Isti obrazac kao `storyboard.md` naspram `storyboard.json`
   (AGENTS §5). Izmena jedne scene u `scenes.json` traži nov render svih; to je nekoliko minuta.

Šta ovo ne hvata: promenjenu sliku u `scenes/media/`, crtež epizode ili kod vrste bez izmene `scenes.json`. Tada agent sam pušta
`scene.mjs --only <id>`. Pun otisak zavisnosti je u fazi 2.

## 4. Podaci

### 4.1 `episodes/<slug>/scenes.json` (piše agent, komituje se)

```json
{
  "schema_version": 1,
  "media": {
    "sat-bay": { "file": "scenes/media/sat-bay.jpg", "url": "https://tiles.maps.eox.at/wms?…", "license": "CC BY 4.0",
      "credit": "Sentinel-2 cloudless by EOX (Copernicus Sentinel data 2016 & 2017)", "on_screen": true },
    "adult": { "file": "scenes/media/adult.png", "origin": "flow", "key": "green" }
  },
  "scenes": {
    "date-2": {
      "kind": "board",
      "items": [
        { "id": "letter", "type": "card", "paper": "paper", "at": [0.22, 0.30], "rotate": -2.4, "start": 0,
          "title": "THE LETTER", "text": "“On the {date|24th of August}, about the seventh hour…”" },
        { "id": "wall", "type": "card", "paper": "plaster", "at": [0.59, 0.24], "rotate": 1.8, "cue": "The writing",
          "caption": "Charcoal on a wall, found 2018 (redrawn)", "write": "XVI K NOV", "write_cue": "the sixteenth day",
          "crumble_cue": "does not last" },
        { "id": "oct17", "type": "stamp", "text": "= 17 OCTOBER", "at": [0.59, 0.47], "cue": "October 17th" },
        { "id": "verdict", "type": "card", "paper": "note", "title": "PROBABLY", "at": [0.79, 0.73], "cue": "many experts",
          "text": "24 OCTOBER", "text_cue": "October 24th", "caption": "inferred from the charcoal, not written" }
      ],
      "strings": [ { "from": "wall", "to": "verdict", "cue": "many experts" } ],
      "marks": [ { "type": "circle", "on": "verdict.text", "cue": "October 24th" },
        { "type": "strike", "on": "letter.date", "cue": "wrong by two months" } ],
      "camera": [ { "start": 0, "to": "letter" }, { "cue": "The writing", "to": "wall" },
        { "cue": "October 24th", "to": "verdict" }, { "cue": "wrong by two months", "to": "all" } ]
    }
  }
}
```

Primer pokazuje oblik; tačan spisak polja po vrsti ide u `schemas.md` §10 tokom izrade. `at` su udeli kadra 0–1, kao u `fx.json`.
Slika koju smo sami napravili nema `url`, licencu ni potpis, nego `"origin": "flow"`; isečena figura nosi `"key": "green"`.

| `kind` | Šta ume | Stilovi vlasnika |
|---|---|---|
| `board` | kartice, pečati, ispisivanje ugljem, konac, precrtavanje, krug, kamera po tabli | tabla sa dokazima |
| `map` | satelitska podloga u slojevima, let kamere, oznake, prave rute i strelice, oblak pepela, citat, okvir sa brojem | animirana mapa, satelit |
| `vox` | levo crveno polje sa rečima po stranama, desno isečene figure, oznake i krug, ili `drawing`: fajl sa crtežom te epizode | Vox objašnjenje |

### 4.2 Shot u `storyboard.json`

`render_mode: "scene"`, `scene: "date-2"`, `source_file: "shots/scene-date-2.mp4"`. Fajl nosi ime scene, ne broj shota, pa ga
prenumerisanje ne kvari. `image_prompt`, `animation_prompt`, `gen_len`, `motion_budget` i `still_motion` su `null`; `use_in` je 0;
`link_group` je `null`. Šest osa `tags` ostaje. `schema_version` ostaje 2, iz istog razloga kao kod still kadra. `fx.json` na sceni
ostaje greška, jer scena sama crta svoj tekst.

### 4.3 Fajlovi

| Fajl | Git |
|---|---|
| `tools/scene.mjs`, `tools/scenes/` (stranica, zajednički deo, tri vrste) | da |
| `episodes/<slug>/scenes.json`, `scenes/*.js` (crteži samo te epizode), `scenes/cutouts.md` | da |
| `episodes/<slug>/scenes/media/`, `shots/scene-*.mp4` | ne (medij) |

### 4.4 Arhivska fotografija i papirna mapa: still + `fx.json`

- **Arhivska fotografija** je still kadar čiji je `source_file` prava fotografija (licenca u `research.md` i u opisu), a godina,
  „WHICH CITY?" i potpis su `date`, `typed` i `label` iz `fx.json`. Zrno i izranjanje iz mraka su faza 2.
- **Papirna mapa** je slika iz `map.mjs` kao i na berlin-wall, sa `pin`, `line` i `label` iz `fx.json`.
- Still traje najviše 9 s (T2). Mesto duže od toga se pri planu kadrova deli na dva kadra, sa dve različite slike, jer isti
  zum koji krene ispočetka nad istom slikom izgleda kao trzaj.

## 5. Alat i tok rada

```
node tools/scene.mjs episodes/<slug> --check              # bez Chrome-a: reči, vremena, slike, licence
node tools/scene.mjs episodes/<slug> [--only id,id]       # shots/scene-<id>.mp4
```

Redosled: naracija → `align` → `beats.json` sa scenama → **vlasnik odobrava plan** → `beatplan --write` → `scenes.json` → `--check` →
render → pregled → `lint` → `assemble`. Na odobrenju vlasnik vidi i ukupno trajanje scena i njihov udeo u videu (red u checkpointu
`beatplan`-a). Za pregled pojedinačnih trenutaka agent vadi frejm iz gotovog klipa (ffmpeg), jer render traje minute.

**`--check` zaustavlja kad:** shot traži scenu koje nema; scena nije između 3 i 30 s; `cue` fali ili se ponavlja; element nema ni
`cue` ni `start`, ili ima oba; pokret se ne završi 0,25 s pre reza; slika nema fajl, ili nema ni `origin` ni pun `url`, licencu i
potpis; crtež iz `drawing` ne postoji; ispisivanje ugljem traži slovo kojeg nema u tabeli poteza.
**Ne meri:** da li natpis pokriva glavu ili drugu karticu. To se gleda na frejmovima gotovog klipa, pre montaže.

**Crtanje.** Scena je čista funkcija vremena: isti trenutak daje istu sliku bez obzira na redosled crtanja. Klip ima tačno onoliko
frejmova koliko shot, 24 fps, 1920×1080, bez zvuka. Boja ide u `yuv420p`, ograničen opseg bt709: probe su izašle u punom opsegu
(`yuvj420p`), što je ista greška koju je montaža već jednom imala (schemas §5.13/6). Privremeni Chrome profil, port koji Chrome sam
izabere, sve se gasi na kraju i kad render pukne. Na probama je 48 frejmova trajalo 7–8 s sa paljenjem Chrome-a; gruba procena za
9 scena Pompeje je nekoliko minuta.

**Montaža** tretira scenu kao nem klip tačne dužine. Kad scena fali, ne odgovara dužini ili je starija od `scenes.json` /
`timing.json`, montaža staje (pravilo 5), bez zamene.

**Alati koji moraju da znaju za `scene`:** `contract`, `beatplan`/`timeline` (beat se ne seče), `lint` (provere prompta, kredita i
animacije je preskaču; T2 je 3–30 s; F1 traži klip tačne dužine), `assemble`, `render`, `shotlist`, `flow-images` i `flow-risk`
(preskaču je). Danas bi je svi oni pročitali kao Flow klip. `fx.mjs` dobija proveru jedinstvenog `cue`-a.

**Isečene figure.** Promptovi su u `scenes/cutouts.md`, istog oblika kao `thumbnails.md`. Za Pompeju ih je oko pet, pa ih vlasnik
generiše ručno u Flow-u (slike su 0 kredita) i čuva u `scenes/media/`. Pozadina je ravna zelena; stranica scene je skida pri
učitavanju i dodaje belu ivicu. Režim `flow-images --cutouts` je faza 2.

## 6. Izgled

- **Jedna paleta i dva fonta** iz `fx.mjs` (krem, mastilo, crvena; Barlow Condensed, Courier Prime), uz žuti marker u `vox`. Na
  satelitu je crvena svetlija da bi se videla.
- **Crvena linija je prava** (pravilo 26), i ruta na mapi i konac na tabli. Krug ostaje rukom nacrtan.
- **Marker**: najviše jedan po rečenici. Scene ne koriste `underline`, pa ne troše onih pet po epizodi.
- **Tekst koji se čita** ima bar 36 px, potpis izvora bar 22 px.
- **Rukopis ugljem se crta potezima** iz male tabele velikih slova (za Pompeju I, V, X, K, N, O i tačka). Proba koristi Windows
  font Ink Free, koji nije među fontovima repoa. Slovo koje fali u tabeli je greška u `--check`, ne tiha zamena.

**Istorijska tačnost važi i za natpise.** Svaki podatak na ekranu mora biti u skripti ili u `claims.json`. Nacrtano se potpisuje
kao nacrtano („redrawn", „drawing, not the actual cast"), približno kao približno, a fotografija nosi godinu snimanja. Potpis sa
`on_screen` stoji u sceni; spisak izvora za opis videa agent piše ručno u `publish.md` (za Pompeju četiri izvora).

## 7. Pompeja: 9 scena i 3 still kadra sa efektima

Vremena su procena iz broja reči (160,6 reči u minuti, brzina berlin-wall): video oko 10:52, scene **oko 1:46, to jest 16%**, plus
oko 29 s still kadrova sa efektima. Tačna daje tek naracija. Ostalo su Flow slike, oko 100 kadrova.

| Mesto | Oblik | Rečenice | Oko | Reč → šta se dešava |
|---|---|---|---|---|
| `bay` | scena `map` | S09–S10 | 6 s | početak: Italija odozgo · „the town" → spuštanje ka zalivu · „11,500" → broj stanovnika, uz „estimates" · „people lived" → POMPEII |
| `date-1` | scena `board` | S26–S28 | 11 s | „the date" → pada Plinijevo pismo · „August 24th" → kamera prilazi datumu · „many copies" → još dva prepisa istog pisma · „not all copies" → na jednom je umesto datuma znak pitanja |
| `date-2` | scena `board`, nastavak | S30–S34 | 21 s | početak: pismo i prepisi već stoje · „The writing" → komad zida · „the sixteenth day" → ispisuje se XVI K NOV · „October 17th" → pečat · „does not last" → ugalj se kruni · „shortly before" → kamera prilazi natpisu · „many experts" → konac do kartice PROBABLY · „October 24th" → datum i krug · „wrong by two months" → precrtan avgust, cela tabla |
| `voyage-1` | scena `map` | S47–S48 | 7 s | početak: zaliv, Mizen, Vezuv, pepeo · „launched the galleys" → brod · „sailed toward" → ruta ka planini · „everyone else" → strelice u suprotnom smeru |
| `pumice` | scena `vox`, crtež | S50–S53 | 13 s | „pumice" → kamen · „full of holes" → šupljine · „an inch" → lenjir · „did not stop" → sloj raste pored čoveka · „nine feet" → prelazi mu glavu, mera 9 FT |
| `who-stayed` | scena `vox`, crtež | S66 | 10 s | početak: 100 figura · „a third" → 38 pocrveni, jedna po jedna, do reči „recovered" · „fallen stone" → sloj kamenja · „inside buildings" → krov, MOST OF THEM INDOORS |
| `voyage-2` | scena `map`, nastavak | S71 | 8 s | početak: ruta i brod stoje ispred obale · „Fortune favours the bold" → citat reč po reč · „turned for" → ruta skreće · „Stabiae" → oznaka |
| `survivors` | still + `fx.json`, mapa iz `map.mjs` | S124–S125 | 13 s, dva kadra | „Pompeii and Herculaneum" → dva pina · „Naples", „Cumae", „Ostia" → po jedna prava linija i ime · „probably survived" → MOST PROBABLY SURVIVED, uz ime istoričara |
| `ruins` | still + `fx.json`, arhivska fotografija | S130–S131 | 10 s, dva kadra | Hram Jupitera, potpis PHOTOGRAPHED 1851 · „1748" → godina · „which city" → WHICH CITY? · drugi kadar: „1763" → godina · „the name" → POMPEII |
| `hollows` | scena `vox`, crtež | S134–S135 | 7 s | početak: telo u preseku pepela · „rotted away" → ostaje šupljina · „plaster poured" → puni se gipsom · „empty spaces" → puna figura |
| `casts` | still + `fx.json`, arhivska fotografija | S136–S137 | 6 s | odlivci, potpis „c. 1875" na „real people" |
| `dna` | scena `vox` | S138–S143 | 23 s | „stories" → marker · „An adult" → figura · „golden bracelet" → krug · „holding a child" → dete · „a mother" → MOTHER? · „ancient DNA" → spirala · „a man" → precrtano MOTHER, A MAN · „not related" → dete se odvaja · „two sisters" → par · „one was male" → jedna figura pocrveni, MALE |

**Raspored je nameran.** Između `voyage-2` (oko 5:00) i `survivors` (oko 8:40) nema scena. To su noć, jutro i smrt ujaka: tu priču nose
ilustracije, a dijagram bi je ohladio. Pred kraj (`hollows`, `casts`, `dna`) idu zaredom, jer su jedan dokaz u tri koraka.

**Promene u odnosu na probe**
1. Sa table odlaze tri stare fotografije: nemaju reč u naraciji, a odlivci bi otkrili kraj osam minuta ranije.
2. Ruta flote je iz dva prava dela (ka planini, pa ka Stabiji) umesto krive. Skretanje pada na reč „turned", a tačan put ionako
   nije poznat; natpis „route approximate" ostaje.
3. Crtane figure iz Vox probe menjaju Flow ilustracije u stilu kanala. Odrasla figura je u ogrtaču, bez vidljivog pola, da slika ne
   otkrije odgovor.
4. Tabla je iz dva dela, sa običnom slikom kuće između njih (S29), jer bi cela trajala oko 40 s.

**Izvori slika**

| Slika | Izvor | Licenca |
|---|---|---|
| satelit (tri isečka) | EOX Sentinel-2 cloudless, izdanje 2016 | CC BY 4.0, potpis obavezan; novija izdanja ne smeju komercijalno |
| odlivci, oko 1875, Giorgio Sommer | The Met, 299472 | javno vlasništvo (provereno 20. dec) |
| Hram Jupitera, 1851, A.-N. Normand | The Met, 785777 | javno vlasništvo (provereno 20. dec); uzeti veliku verziju, proba ima 599 px |
| mapa za `survivors` | Natural Earth kroz `map.mjs` | javno vlasništvo |

Druga slika za `ruins` bira se pri planu kadrova, iz istog javnog vlasništva.

**Otvoreno pre scene `dna`:** studija je čitana samo preko NPR-a. Dok se rad ne pročita i ne uđe u `claims.json`, potpis je
„Source: Current Biology, 2024", bez imena autora koje sada stoji u probi.

## 8. Provera da je gotovo (faza 1)

- Testovi čistog dela, bez Chrome-a: traženje reči, ponovljen i nepostojeći `cue`, kraj pokreta, `start` naspram `cue`, licence,
  crteži, slova ugljem, i svaki alat iz §5 nad novim fixture-om sa scenom, slikom i klipom u istoj epizodi.
- Sa Chrome-om: isti trenutak daje iste bajtove bez obzira na redosled; klip ima tačan broj frejmova i `yuv420p` u ograničenom
  opsegu; element se ne vidi pre svog `cue`-a, a vidi posle.
- Postojeće epizode prolaze `lint` i `--dry-run` montaže kao i pre.
- `assemble --to NN` nad Pompejom: pokreti padaju na reči, a vlasnik gleda uzorak pre ostalih scena.
- U istoj izmeni sa kodom: `schemas.md` (§3.3 i novi §10), `TECH.md`, `AGENTS.md` (uloge i postupak) i skil `at-storyboard`.

Alat može da se pravi pre naracije, nad fixture-om. `scenes.json` za Pompeju čeka `align` i odobren plan kadrova.
Folder `proba/` ostaje dok prave scene ne budu odobrene.

## 9. Faza 2: tek kad zatreba

| Stvar | Zamena u fazi 1 | Okidač |
|---|---|---|
| `continues` | ponavljanje elemenata sa `start: 0` | treći par scena koje se nastavljaju, ili nastavak koji se razišao sa originalom |
| pun otisak zavisnosti (slike, crteži, kod vrste) | broj frejmova + datum fajla (§3.4) | prvi put kad stara scena prođe u montažu |
| vrsta `archive` (zrno, izranjanje iz mraka) | still + `fx.json` | vlasnik traži arhivski izgled koji still ne daje |
| papirna mapa kao vrsta scene | `map.mjs` + still + `fx.json` | mapa duža od 9 s koja se ne da podeliti |
| `--sheet` (kontakt-lista po `cue`-ovima) | frejm iz gotovog klipa | render postane spor, ili vlasnik traži pregled pre rendera |
| `flow-images --cutouts` | vlasnik ručno generiše oko pet figura | epizoda traži više od desetak figura |
| spisak izvora za opis iz `scenes.json` | ručno u `publish.md` | više od pet izvora po epizodi |
| upozorenja „5 s bez pokreta", „dve iste vrste zaredom" | udeo scena u checkpointu | vlasnik prijavi mrtvu ili ponovljenu scenu |
| uspravni raspored Vox scene za Shorts | Short bira druge kadrove | Short koji mora da nosi Vox scenu |

## 10. Prepušteno izradi

Krive pokreta, raspored elemenata u kadru, format međufajla i podela koda unutar `tools/scenes/`. Tačna polja po vrsti zadaje plan
izrade, a upisuju se u `schemas.md` §10.
