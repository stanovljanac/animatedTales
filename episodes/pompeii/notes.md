# pompeii: beleške produkcije

## Režim

Dokumentarac od slika (`--still`, `format: "documentary"`), drugi posle berlin-wall i prvi sa scenama
(`scene.mjs`, faza 1). Plan za odobrenje je `beatplan.md`, iz `beats.json`; scene su opisane u spec-u
`docs/superpowers/specs/2026-12-20-scene-i-naracija.md` §7.

## Naracija i poravnanje (23. dec 2026)

Naracija je snimljena u dva dela (`narrationPart1.mp3` 601,73 s + `narrationPart2.mp3` 44,83 s), spojena alatom
`join-narration.mjs` u `narration.mp3`, 646,79 s (10:47).

Zadržan je **`medium.en`**. Presudio je `silencedetect` (−35 dB, 0,08 s), jer tačan početak rečenice pada na kraj tišine:

- `small.en`: 12 početaka dalje od 0,3 s od kraja tišine, greška 0,34–0,93 s; početak stavlja na kraj prethodne reči, pre pauze
  (S50, S82, S101, S107, S120, S133, S136, S139). Odjavu (S154–S155) nije čuo, pa su joj vremena bila interpolirana.
- `medium.en`: 11 takvih početaka, greška 0,35–0,47 s; početak stavlja na početak pauze (S15, S22, S52, S63, S73, S83, S87,
  S118, S125, S131, S136). Odjavu je čuo (S154 na 638,64 s, tačno na kraju tišine), poklapanje 99,2% tokena, 2 rečenice ispod 0,85.

Posledica za plan: end kartica (S154–S155) traje 8,1 s i staje u jednu sliku (sa `small.en` bilo je 9,03 s, preko granice od 9 s).

## Plan kadrova (odobren 23. dec 2026)

86 beatova, 105 kadrova: 90 Flow slika, 3 mape iz `map.mjs` (85–87), 3 arhivske fotografije iz javnog vlasništva (91, 92, 96)
i 9 scena (108,3 s, 17% naracije). Druga fotografija za `ruins` (spec §7 je ostavio izbor za plan kadrova): F.-E. Le Dien,
„Pompeii, Pompey's Lane, Tomb Monument of Mamia", oko 1853, The Met 629811, javno vlasništvo.

Podvlačenje (odobreno, 5 od 5): 12 · 5 FEBRUARY 62 · 20 · 2018 · 23 · MISENUM · 47 · STABIAE · 71 · HERCULANEUM.

## Stil slika

Kanonski `STYLE` kanala, kao na berlin-wall. Vlasnik je 20. dec 2026 uveo stilove sa referentne slike „osim detailed 2D
stila", a „Detailed 2D" na toj slici je ravan motion-graphics stil sa avatarima, ne ilustracija kanala. Tabla, Vox i satelit
su scene; Flow slike ostaju u stilu kanala.

## Osa ekrana

Jedna za celu epizodu, u svakom promptu (`FRAME LAYOUT`, `FACING`, `SCREEN DIRECTION`):

- planina drži **desnu polovinu** kadra kad je u kadru sa gradom ili zalivom;
- Plinije Stariji, galija i spasioci gledaju i idu **ka desnoj ivici** (ka planini, ka Stabiji);
- svi koji beže od planine, i oni iz Mizena, idu **ka levoj ivici**.

## Promptovi (23. dec 2026)

96 still promptova, `lint --no-media` BLOCKING 0. ADVISORY: R4 je nameran (isti `LIGHT`, `PALETTE` i opis pada plovućca reč po reč
u svakoj sceni, pravilo 27), R5 na kadrovima kraćim od 360 reči, R1 na 15→16, 69→70 i 86→87.

- **Mape 85–87 i arhivske 91, 92, 96 imaju prompt samo zato što ga lint traži za still.** Flow ih ne pravi: mape crta `map.mjs`
  (posle izbora slika, `map/maps.json`), a fotografije se skidaju iz izvora (Normand 785777, Le Dien 629811, Sommer 299472).
- Flow slike se zato puštaju sa listom, ne za celu epizodu:
  `node tools/flow-images.mjs episodes/pompeii --only 01,02,03,04,05,07,08,09,10,11,12,13,14,15,16,17,18,20,22,23,24,25,26,27,28,29,30,31,33,35,36,37,38,39,40,41,42,44,45,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,88,89,90,93,94,98,99,100,101,102,103,104,105`
- `fx.json` (natpisi, datumi, podvlačenja) ide posle izbora slika, jer se koordinate mere na izabranoj slici.
- Flow rizik i Plan B za 13, 81, 82, 83: `alternatives.md`.

## Odstupanja od plana (`beatplan.md`)

- 03: porodica od troje odraslih (otac, majka, baka), bez deteta; 07, 14, 65: mladići umesto dečaka; 78: „their families"
  umesto nabrajanja dece. Razlog: dete u slici je najčešći razlog odbijanja u Flow-u.
- 52, 53: „guest room" umesto „bedroom" (ista vrata, ista radnja).
- 67 (a): presek vrta sa slojem plovućca do vrha zida umesto motke za merenje; natpis ABOUT 12 FEET ostaje u `fx.json`.
- 105: end kartica „POMPEII" + „WHY DID THEY STAY?", kao „THE BERLIN WALL" na berlin-wall; konačni naslov bira vlasnik.

## Izbor slika (24. dec 2026)

Vlasnik je izbor prepustio agentu („odaberi sam slike"). Izabrane slike (`shotNN-k`) preuzete su iz Flow-a u 2K, jer still traži
najmanje 2208 px širine, a kandidati u `flow/` imaju 1376:

01-1 02-4 03-2 04-1 05-2 07-2 08-1 09-2 10-2 100-3 101-2 102-2 103-1 104-2 105-4 11-3 12-1 13-4
14-2 15-2 16-2 17-3 18-2 20-2 22-2 23-1 24-3 25-2 26-2 27-1 28-3 29-2 30-1 31-4 33-2 35-2
36-2 37-1 38-1 39-1 40-2 41-1 42-3 44-2 45-1 47-1 48-3 49-3 50-2 51-4 52-3 53-2 54-3 55-4
56-1 57-1 58-2 59-3 60-3 61-2 62-3 63-3 64-3 65-2 66-3 67-2 68-3 69-2 70-2 71-3 72-2 73-3
74-3 75-4 76-4 77-3 78-3 79-4 80-3 81-3 82-1 83-3 84-4 88-3 89-1 90-2 93-3 94-3 98-3 99-3

## Mape i arhivske fotografije (24. dec 2026)

- 85–87: `map/maps.json`, Natural Earth (javno vlasništvo; 87 je prerađena 26. dec). Obala je današnja; to nije obala iz 79. godine.
- 91: Alfred-Nicolas Normand, 1851, The Met 785777. 92: F.-E. Le Dien, oko 1853, The Met 629811. 96: Giorgio Sommer, oko 1875,
  The Met 299472. Sve tri su kod Met-a označene kao javno vlasništvo (Open Access); isečene su na 16:9.

## Natpisi (`fx.json`, 24. dec 2026)

32 kadra sa natpisima, svih 5 odobrenih podvlačenja (12, 20, 23, 47, 71). Na 86 su Napulj i Kuma označeni krugom, jer im se
linije iz Pompeje i Herkulaneuma na toj razmeri skoro poklapaju.

## Stanje montaže (24. dec 2026)

- 64 je imala tanke crne trake na vrhu i dnu; isečena je na 2650×1480. Svih 96 slika je pregledano na kontakt-listi.
- Nacrtano je 6 od 9 scena. `pumice` (34), `hollows` (95) i `dna` (97) čekaju figure iz `scenes/media/`, pa `final.mp4` ne postoji.
- `sample.mp4`: kadrovi 01–33, 203,92 s, za pregled.
- `who-stayed`: potpis je skraćen da ostane na crvenom polju (preko papira se nije čitao).
- Kad figure stignu: `scene.mjs --only pumice,hollows,dna` → frejmovi za pogled → `assemble.mjs` (render uzorka od 33 kadra trajao je 10 min).

## Isečene figure i preostale scene (25. dec 2026)

- Figure su izabrane (`scenes/cutouts.md`, „Izabrano"), pa su `pumice`, `hollows` i `dna` nacrtane; svih 9 scena postoji.
- `dna` je posle pregleda frejmova popravljena: krug je na narukvici, dete je veće i ispod ruku odrasle figure, odrasla figura
  ne dodiruje crveno polje, potpis je skraćen da stane na njega.
- `sister-2` ima punđu i liči na ženu; vlasnik ju je izabrao posle te napomene.
- `final.mp4` je montiran 25. dec 2026: 648,25 s (10:48), 104 kadra + end kartica, drift 0; čeka pregled vlasnika. Beleška „Stanje montaže" od 24. dec je prevaziđena.

## Izmene posle pregleda vlasnika (26. dec 2026)

- **21 (`date-2`):** „= 17 OCTOBER" stoji odmah ispod natpisa ugljem i vidi se na svoju reč; 17. je zapisan datum, a 24. je zaključak
  iz njega, pa konac sada ide 17 → 24.
- **67:** ABOUT 12 FEET je crven i veći.
- **87:** mapa zaliva sa Pompejom i Herkulaneumom, bez linije (bila je cela Italija sa jednim pinom i linijom ka Ostiji).
- **95 (`hollows`):** cela animacija kreće ranije; gotov gipsani lik se vidi oko 1,5 s (bilo je ispod pola sekunde).
- **97 (`dna`):** odrasla figura i dete su jedna slika (`adult-child`), bez pomeranja; trzaj figura je ukinut u `vox.js` za sve Vox scene.
- **99 i 103:** nove slike, izbor agenta `99-5` i `103-8`. Ista porodica kao na 39: na 99 stoji na pragu dok susedi odlaze, na 103 je u
  istoj sobi kad popuste i vrata i krov. Ranije: prazna vrata (99) i sunčani sat (103), oba nejasna. Zamenjuje izbor 99-3 i 103-1.

## Publish paket (27. dec 2026)

- Preporuka: naslov 1 uz thumbnail `2B-2`. Bira vlasnik (`publish.md`, `thumbnails.md` „Preporučeni test").
- Članak, community post i beleška za bota koriste i nekoliko podataka iz sačuvanih izvora epizode kojih nema u skripti.
- Prevodi es/pt/hi su u `localize/`. Portugalski titlovi pretvaraju stope u metre, a natpis na slici ostaje „ABOUT 12 FEET".
- Hindi za „plaster casts" je „प्लास्टर की आकृतियाँ" (figure), jer „साँचे" znači kalupe.
- Short 2: rečenica o kormilaru (S69) je vraćena, bez nje se ne zna šta zapovednik odbija; zarez iza „Elder" je sklonjen iz titla
  (`caption` u `shorts.json`). Short 3: okvir je pomeren da se natpisi „NOT RELATED" i „MALE" ne seku.
