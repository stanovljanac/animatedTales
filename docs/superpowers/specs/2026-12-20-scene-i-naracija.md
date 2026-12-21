# Scene preko slika i njihovo vezivanje za naraciju: dizajn

> 20. dec 2026. **Čeka odobrenje vlasnika.** Prva primena: Pompeja (`episodes/pompeii`, #51).
> Probe izgleda: `episodes/pompeii/proba/` (`tabla.mp4`, `mapa.mp4`, `vox.mp4`).

## 1. Namera

Dokumentarci samo od slika treba da budu življi nego berlin-wall. Uz obične kadrove (slika, spori zum, natpis) dolaze
**scene**: tabla sa dokazima, animirana mapa, satelit, arhivska fotografija i Vox objašnjenje. Detaljni 2D stil ne.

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

## 2. Pristupi

**Čime se crta** (vlasnik izabrao B, 20. dec 2026)

| | Dobro | Loše |
|---|---|---|
| A. proširiti ffmpeg i natpise | najmanje koda | kruto kretanje, bez senki i leta kamere |
| **B. sopstveni crtač: web stranica, Chrome bez prozora** | slojevi, kamera, tekst; 0 kredita; isti ulaz daje istu sliku | najviše posla unapred |
| C. stil već u Flow slici | skoro bez koda | delovi se ne kreću odvojeno, kvari slova i mape |

**Kako se scena piše** (moj izbor: 2)

1. Posebna HTML stranica po sceni, kao u probama. Najslobodnije, ali svaka epizoda kreće od nule, izgled se razilazi, a alat ne
   može da proveri ni reči ni licence.
2. **Četiri gotove vrste scena i jedan JSON sa sadržajem.** Reči, natpisi i izvori se proveravaju pre rendera. Za crtež koji
   postoji samo u jednoj epizodi (presek kamenja) vrsta `vox` prima mali fajl sa crtežom.
3. Sve kroz JSON, i crteži. Jezik za opis crteža bio bi veći od samih crteža.

**Kako ulazi u montažu** (moj izbor: treći režim kadra, `scene`). Scena predstavljena kao Flow klip tražila bi prompt, dužinu
generisanja i kredite kojih nema. Scena preko postojećeg still kadra tražila bi sliku koju niko ne vidi.

## 3. Vezivanje za naraciju

### 3.1 Jedna scena = jedan beat = jedan shot

Scena pokriva **cele rečenice**. U `beats.json` beat dobija `"scene": "date-2"`, a `beatplan` od njega pravi tačno jedan shot i
nikad ga ne seče. Dužina scene je dužina tih rečenica, od **3 do 30 s**. Druga dužina znači drugo grupisanje rečenica, nikad
ubrzavanje.

### 3.2 Reč pokreće pokret

Svaki element nosi `cue`: reči iz naracije te scene, kao u `fx.json`. Koristi se ista funkcija (`cueTime` iz `fx.mjs`).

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
3. **`cue` mora da postoji tačno jednom** u toj sceni. Ako ga nema ili se ponavlja, alat staje i ispiše mesta; rešenje je duži `cue`.
4. **Poslednji pokret se završava bar 0,25 s pre reza.** Izmereno na tri epizode: od početka poslednje reči do sledeće rečenice u 90% slučajeva
   ima bar 0,78 s, pa ulazak od 0,45 s staje i kad je `cue` poslednja reč.
5. **Kadar nikad ne stoji mrtav**: kamera ima spor pomak do samog reza.

### 3.3 Scena koja se nastavlja

`"continues": "date-1"` znači da scena kreće od poslednjeg frejma one ranije: svi njeni elementi su već na mestu, kamera je tamo
gde je stala. Između njih smeju da budu obične slike. Obe scene moraju biti iste vrste.

### 3.4 Kad se naracija promeni

Posle novog `align`-a vremena se računaju sama. Scena pamti otisak svega od čega zavisi (sadržaj, frejmovi reči, slike, kod vrste).
Montaža poredi otisak i **staje** ako je scena starija od naracije, uz komandu koju treba pustiti. Scena sa starim vremenima ne može
tiho da uđe u video.

## 4. Podaci

### 4.1 `episodes/<slug>/scenes.json` (piše agent, komituje se)

```json
{
  "schema_version": 1,
  "media": {
    "sat-bay": { "file": "scenes/media/sat-bay.jpg", "url": "https://tiles.maps.eox.at/wms?…", "license": "CC BY 4.0",
      "credit": "Sentinel-2 cloudless by EOX (Copernicus Sentinel data 2016 & 2017)", "on_screen": true }
  },
  "scenes": {
    "date-2": {
      "kind": "board",
      "continues": "date-1",
      "items": [
        { "id": "wall", "type": "card", "paper": "plaster", "at": [0.59, 0.24], "rotate": 1.8, "cue": "The writing",
          "caption": "Charcoal on a wall, found 2018 (redrawn)", "write": "XVI K NOV", "write_cue": "the sixteenth day" },
        { "id": "oct17", "type": "stamp", "text": "= 17 OCTOBER", "at": [0.59, 0.47], "cue": "October 17th" },
        { "id": "verdict", "type": "card", "title": "PROBABLY", "at": [0.79, 0.73], "cue": "many experts",
          "text": "24 OCTOBER", "text_cue": "October 24th", "ring": true,
          "caption": "inferred from the charcoal, not written" }
      ],
      "strings": [ { "from": "wall", "to": "verdict", "cue": "many experts" } ],
      "marks": [ { "type": "strike", "on": "letter.date", "cue": "wrong by two months" } ],
      "camera": [ { "cue": "The writing", "to": "wall" }, { "cue": "October 24th", "to": "verdict" },
        { "cue": "wrong by two months", "to": "all" } ]
    }
  }
}
```

Primer pokazuje oblik; tačan spisak polja po vrsti ide u `schemas.md` §10 tokom izrade. `at` su udeli kadra 0–1, kao u `fx.json`.
Slika koju smo sami napravili nema `url`, licencu ni potpis, nego `"origin": "flow"` ili `"origin": "map"`. I jedna i druga stoje u
`scenes/media/`, pa `map.mjs` za scenu piše tamo, a ne u `shots/`.

| `kind` | Šta ume | Stilovi vlasnika |
|---|---|---|
| `board` | kartice, pečati, fotografije, ispisivanje, konac, precrtavanje, krug, kamera po tabli | tabla sa dokazima |
| `map` | podloga `satellite` ili `paper` (iz `map.mjs`), let kamere, oznake, rute, strelice, oblak pepela, citat | animirana mapa, satelit |
| `archive` | jedna prava fotografija: zrno, spor pomak, godina, potpis | arhivski izgled |
| `vox` | levo crveno polje sa rečima, desno isečene figure i oznake, ili `drawing`: fajl sa crtežom te epizode | Vox objašnjenje |

### 4.2 Shot u `storyboard.json`

`render_mode: "scene"`, `scene: "date-2"`, `source_file: "shots/scene-date-2.mp4"`. Fajl nosi ime scene, ne broj shota, pa ga
prenumerisanje ne kvari. `image_prompt`, `animation_prompt`, `gen_len`, `motion_budget` i `still_motion` su `null`; `use_in` je 0;
`link_group` je `null`. Šest osa `tags` ostaje. `schema_version` ostaje 2, iz istog razloga kao kod still kadra. `fx.json` na sceni
ostaje greška, jer scena sama crta svoj tekst.

### 4.3 Fajlovi

| Fajl | Git |
|---|---|
| `tools/scene.mjs`, `tools/scenes/` (zajednički deo i četiri vrste) | da |
| `episodes/<slug>/scenes.json`, `scenes/*.js` (crteži samo te epizode), `cutouts.md` | da |
| `episodes/<slug>/scenes/media/`, `shots/scene-*.mp4` | ne (medij) |
| `.cache/scenes/` (otisci, kontakt-liste) | ne |

## 5. Alat i tok rada

```
node tools/scene.mjs episodes/<slug> --check              # bez Chrome-a: reči, vremena, slike, licence
node tools/scene.mjs episodes/<slug> --sheet [--only id]  # po jedna slika posle svakog cue-a, na jednoj kontakt-listi
node tools/scene.mjs episodes/<slug> [--only id]          # shots/scene-<id>.mp4, samo zastarele
```

Redosled: naracija → `align` → `beats.json` sa scenama → **vlasnik odobrava plan** → `beatplan --write` → `scenes.json` → `--check` →
`--sheet` i pregled → render → `lint` → `assemble`. Na odobrenju vlasnik vidi i ukupno trajanje scena i njihov udeo u videu.

**`--check` zaustavlja kad:** beat traži scenu koje nema; `cue` fali ili se ponavlja; element nema ni `cue` ni `start`; pokret se ne
završi na vreme; slika nema fajl, ili nema ni `origin` ni pun `url`, licencu i potpis; `continues` ne pokazuje na raniju scenu iste vrste.
**Samo upozorava kad:** duže od 5 s nema novog pokreta; scene zauzimaju više od 30% videa; dve scene iste vrste idu jedna za drugom.
**Ne meri:** da li natpis pokriva glavu ili drugu karticu. To se gleda na kontakt-listi, pre punog rendera.

**Crtanje.** Scena je čista funkcija vremena: isti trenutak daje istu sliku bez obzira na redosled crtanja. Klip ima tačno onoliko
frejmova koliko shot, 24 fps, 1920×1080, bez zvuka. Boja ide u `yuv420p`, ograničen opseg bt709: probe su izašle u punom opsegu
(`yuvj420p`), što je ista greška koju je montaža već jednom imala (schemas §5.13/6). Privremeni Chrome profil, slobodan port, sve
se gasi na kraju i kad render pukne. Na probama je 48 frejmova trajalo 7–8 s sa paljenjem Chrome-a, a tri probe uporedo 8,5 s;
gruba procena za svih 12 scena Pompeje je nekoliko minuta.

**Montaža** tretira scenu kao nem klip tačne dužine. Kad scena fali ili je zastarela, montaža staje (pravilo 5), bez zamene.

**Alati koji moraju da znaju za `scene`:** `contract`, `beatplan`/`timeline` (beat se ne seče), `lint` (provere prompta, kredita i
animacije je preskaču; T2 je 3–30 s; F1 traži fajl), `assemble`, `render`, `shotlist`, `flow-images` i `flow-risk` (preskaču je).
Danas bi je svi oni pročitali kao Flow klip.

**Isečene figure.** Promptovi su u `cutouts.md`, istog oblika kao `thumbnails.md`, a pravi ih `flow-images.mjs --cutouts` (0 kredita).
Pozadina je ravna zelena, alat je skida i dodaje belu ivicu. Vlasnik bira sliku, kao i za kadrove.

## 6. Izgled

- **Jedna paleta i dva fonta** iz `fx.mjs` (krem, mastilo, crvena; Barlow Condensed, Courier Prime), uz žuti marker u `vox`. Na
  satelitu je crvena svetlija da bi se videla.
- **Crvena linija je prava** (pravilo 26), i ruta na mapi i konac na tabli. Krug ostaje rukom nacrtan.
- **Marker**: najviše jedan po rečenici. Scene ne koriste `underline`, pa ne troše onih pet po epizodi.
- **Tekst koji se čita** ima bar 36 px, potpis izvora bar 22 px.
- **Rukopis ugljem se crta potezima.** Proba koristi Windows font Ink Free, koji nije među fontovima repoa.

**Istorijska tačnost važi i za natpise.** Svaki podatak na ekranu mora biti u skripti ili u `claims.json`. Nacrtano se potpisuje
kao nacrtano („redrawn", „drawing, not the actual cast"), približno kao približno, a fotografija nosi godinu snimanja. Potpis sa
`on_screen` stoji u sceni, a svi izvori idu i u opis videa; alat ispiše gotov spisak.

## 7. Pompeja: 12 scena

Vremena su procena iz broja reči (160,6 reči u minuti, brzina berlin-wall): video oko 10:52, scene **oko 2:16, to jest 21%**. Tačna
daje tek naracija. Ostalo su Flow slike, oko 100 kadrova.

| Scena | Vrsta | Rečenice | Oko | Reč → šta se dešava |
|---|---|---|---|---|
| `bay` | map, satelit | S09–S10 | 6 s | početak: Italija odozgo · „the town" → spuštanje ka zalivu · „11,500" → broj stanovnika, uz „estimates" · „people lived" → POMPEII |
| `date-1` | board | S26–S28 | 11 s | „the date" → pada Plinijevo pismo · „August 24th" → kamera prilazi datumu · „many copies" → još dva prepisa istog pisma · „not all copies" → na jednom je umesto datuma znak pitanja |
| `date-2` | board, nastavak | S30–S34 | 21 s | „The writing" → komad zida · „the sixteenth day" → ispisuje se XVI K NOV · „October 17th" → pečat · „does not last" → ugalj se kruni · „shortly before" → kamera prilazi natpisu · „many experts" → konac do kartice PROBABLY · „October 24th" → datum i krug · „wrong by two months" → precrtan avgust, cela tabla |
| `voyage-1` | map, satelit | S47–S48 | 7 s | početak: zaliv, Mizen, Vezuv, pepeo · „launched the galleys" → brod · „sailed toward" → ruta ka planini · „everyone else" → strelice u suprotnom smeru |
| `pumice` | vox, crtež | S50–S53 | 13 s | „pumice" → kamen · „full of holes" → šupljine · „an inch" → lenjir · „did not stop" → sloj raste pored čoveka · „nine feet" → prelazi mu glavu, mera 9 FT |
| `who-stayed` | vox, crtež | S66 | 10 s | početak: 100 figura · „a third" → 38 pocrveni, jedna po jedna, do reči „recovered" · „fallen stone" → sloj kamenja · „inside buildings" → krov, MOST OF THEM INDOORS |
| `voyage-2` | map, nastavak | S71 | 8 s | početak: brod stoji ispred obale · „Fortune favours the bold" → citat reč po reč · „turned for" → ruta skreće · „Stabiae" → oznaka |
| `survivors` | map, papir | S124–S125 | 13 s | „Pompeii and Herculaneum" → dva pina · „Naples", „Cumae", „Ostia" → po jedna prava linija i ime · „probably survived" → MOST PROBABLY SURVIVED, uz ime istoričara |
| `ruins` | archive | S130–S131 | 10 s | početak: Hram Jupitera, potpis PHOTOGRAPHED 1851 · „1748" → godina · „which city" → WHICH CITY? · „1763" → godina · „the name" → POMPEII |
| `hollows` | vox, crtež | S134–S135 | 7 s | početak: telo u preseku pepela · „rotted away" → ostaje šupljina · „plaster poured" → puni se gipsom · „empty spaces" → puna figura |
| `casts` | archive | S136–S137 | 6 s | „the people returned" → prava fotografija izranja iz mraka · „real people" → potpis „c. 1875" |
| `dna` | vox | S138–S143 | 23 s | „stories" → marker · „An adult" → figura · „golden bracelet" → krug · „holding a child" → dete · „a mother" → MOTHER? · „ancient DNA" → spirala · „a man" → precrtano MOTHER, A MAN · „not related" → dete se odvaja · „two sisters" → par · „one was male" → jedna figura pocrveni, MALE |

**Raspored je nameran.** Između `voyage-2` (oko 5:00) i `survivors` (oko 8:40) nema scena. To su noć, jutro i smrt ujaka: tu priču nose
ilustracije, a dijagram bi je ohladio. Tri scene pred kraj (`hollows`, `casts`, `dna`) idu zaredom, jer su jedan dokaz u tri koraka.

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

**Otvoreno pre scene `dna`:** studija je čitana samo preko NPR-a. Dok se rad ne pročita i ne uđe u `claims.json`, potpis je
„Source: Current Biology, 2024", bez imena autora koje sada stoji u probi.

## 8. Provera da je gotovo

- Testovi čistog dela, bez Chrome-a: traženje reči, ponovljen i nepostojeći `cue`, kraj pokreta, `continues`, otisak, licence, i svaki
  alat iz §5 nad novim fixture-om sa scenom, slikom i klipom u istoj epizodi.
- Isti ulaz dva puta daje isti klip. Postojeće epizode prolaze `lint` i `--dry-run` montaže kao i pre.
- `assemble --to NN` nad Pompejom: pokreti padaju na reči, a vlasnik gleda uzorak pre ostalih scena.
- U istoj izmeni: `schemas.md` (§3.3 i novi §10), `TECH.md`, `AGENTS.md` (uloge i postupak) i skil `at-storyboard`.

Alat može da se pravi pre naracije, nad fixture-om. `scenes.json` za Pompeju čeka `align` i odobren plan kadrova.
Folder `proba/` ostaje dok prave scene ne budu odobrene.

## 9. Prepušteno izradi

Tačna polja po vrsti, krive pokreta, raspored elemenata u kadru, broj uporednih rendera, format međufajla i podela koda unutar
`tools/scenes/`.
