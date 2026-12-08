# emu-war — beleške produkcije

## Narracija i alignment

`narration.mp3` **210.913s** (3:31), 42 rečenice, `small.en`, 96.4% tokena poklopljeno (560/581). Četiri rečenice ispod
0.85 (S06, S22, S27, S37), nijedna nije interpolirana. **S37** (0.56): whisper je preskočio „Emu War, and a later
newspaper called", ali trajanje od 7.0s odgovara punoj rečenici, pa je merenje pouzdano. `outro_start` 198.56s (S40,
„A war of birds, bullets and bounties"). Skripta je zamrznuta, nijedna rečenica nije menjana.

Početke beatova sam proverio `silencedetect`-om nad mp3-om (−35 dB, 0.25s). Sva odstupanja su ≤0.13s osim dva, oba
bezopasna: **B03 (S04)** — whisper stavlja „After" na 12.26s, a zvuk počinje ~12.69s, pa se slika menja ~0.4s pre reči,
u pauzi; **B15 (S19)** — zvuk počinje ~93.40s, rez je 0.3s kasno. Smeh `[chuckles]` je stvaran zvuk u narraciji: pred S20 traje
od ~97.36s, pa upada u kraj shota 15, a B16 počinje tek na prvoj reči (98.10s). Isto pred S02 (smeh ~4.3–5.06s) — kraj shota 01.

Jedan beat se deli unutar rečenice, na granici reči iz `timing.json`: **B25** na 163.333s, pred „1943" (shot 25 je prazan
put i farmeri koji čekaju, shot 26 je odbijanje na šalteru).

## Režim: mešovit

**31 beat · 32 shota · prosek 6.59s · 28 klipova + 4 slike (87.5% / 12.5%).** Klipovi po dužini generisanja: 6s ×14,
7s ×1, 8s ×5, 10s ×8. Nijedan klip od 4s. Režim je biran iz kadra, ne iz kredita.

| Slika | Zašto |
|---|---|
| 06 tunika, kapa i fotografija na kuhinjskom stolu (push) | beat od 4.0s, držana tvrdnja „znali su šta mitraljez može"; sitni predmeti |
| 14 gomila potrošenih čaura uz top (push) | hiljade sitnih identičnih čaura nemaju šta da pokreću |
| 31 pero, pet čaura i pečatirana priznanica na ogradi (push) | zaključna držana tvrdnja „ptice, meci, nagrade" |
| 32 end kartica (hold) | uvek slika, `endcard_file: shots/shot32.jpeg` |

Klipovi koji su na ivici i prvo se proveravaju na slici: **01** (širok kadar preko ramena strelaca, pan udesno na emue koji trče kroz pšenicu; prepisan 28. nov 2026 jer je emu bio na metar od cevi), **09** (dolazak u vožnji: niko ne silazi i ne dodiruje topove; prepisan 30. nov jer je istovar umnožavao puške i provlačio ljude kroz kamion), **10** (Meredith podiže dogled ka praznom horizontu, kamera juri duž pogleda i tek tada se vide emui; prepisan 29. nov jer je gledao na jednu stranu a pokazivao na drugu), **04**
(četiri sitna emua na ivici šume koja se približavaju), **05** (gust tok emua kroz rupu u ogradi), **12** (top se zaglavi:
Plan B u `alternatives.md`), **13** (kamion juri dva emua), **17** (medalja na traci koja se njiše), **19** (šupa: jedan strelac svlači ceradu sa topa, četiri emua u vratima odšetaju; prepisan 1. dec 2026 jer je stara slika bila peti kamion sa topom, a klip je tražio da dva čoveka nose, postave i napune isti top za 6s), **20** (nivo puta: telegram pada, čizme odlaze, emu staje na telegram; prepisan 1. dec jer je stara slika bila gotovo isti kadar kao 16; 7s umesto 8s),
**21** (red od deset
čaura i pero ostaju mirni dok pero i pisaljka igraju), **24** (kolona od dvadesetak emua u jednom redu) i **28**
(kaskada priznanica preko ivice pulta). Ako slika ne drži broj (dva topa u 09, deset čaura u 21, pet u 31), ne ide u klip.

Nijedan `link_group`: svaki beat ima jedan shot osim B25, a između njegova dva rez je tvrd.

## Osa ekrana (zaključana pre pisanja promptova)

> **Ljudi (vojnici, farmeri) drže levu polovinu ekrana i gledaju/kreću se udesno, ka emuima. Emui drže desnu polovinu
> i gledaju/kreću se ulevo, ka ljudima. Povlačenje vojske ide ulevo, od emua; bežanje emua ide udesno, od ljudi.**

- **01, 09–13, 15, 19–20:** top i strelci (u 20 čizme) levo, emui desno (u 01 kamera panuje udesno za emuima koji beže); kamion juri 13 ulevo→udesno, emui beže udesno.
  U 19 emui u vratima odlaze udesno; u 20 čizme odlaze ulevo (povlačenje), a emu ide za njima ulevo.
- **16, 18, 24, 29:** emu desno, ljudi levo; kamion odlazi ulevo (18, 29); kolona emua u 24 ide zdesna ulevo mimo Meredithe.
- **05:** emui kroz rupu u ogradi zdesna, farmer levo. **11:** farmeri s leđa uz donju ivicu, emui beže od kamere u tri grupe
  (prepisan 30. nov; bez topa i nasipa, jer je brana tek u 12).
- **Službenici** (Pearce 07–08, činovnik 26–28) drže desnu stranu stola i gledaju ulevo, ka farmerima.
- **Izuzeci bez ose** (nisu deo sukoba): 02–04 (farma, još bez emua), 06 (kuhinja), 17 (parlament), 21 (šator), 22–23
  (pera, arhiv), 25 (put), 30–31 (ograda).

## Lockovi i kontinuitet

- 5 likova (`meredith`, `gunners`, `farmers`, `pearce`, `emus`), 4 lokacije (`wheatbelt`, `campion-dam`,
  `minister-office`, `parliament-chamber`), 3 rekvizita (`lewis-gun`, `army-truck`, `bounty-ledger`). Nijedan
  `scale_critical`. Lokacije se ne navode u `characters[]` (ne traži se S5), nego stoje doslovno na početku `SETTING`
  linije; likovi i rekviziti su u `SUBJECT` blokovima.
- **Emui su realni, ne crtani:** visoki skoro kao čovek, čupavo sivo-smeđe perje, gola plavosiva vrata. Humor izlazi iz
  kompozicije i mirnoće (16, 18, 24, 29; u 01 iz toga što cev ne stiže ptice), nikad iz karikature. Vojnici i farmeri se tretiraju ozbiljno.
- **Nema krvi ni leševa.** Ubijeni emui nikad nisu u kadru; posledica je prazan pašnjak i pero (22).
- **Brojevi iz naracije stoje u promptu i u slici:** dva vojnika i dva Lewis topa i deset sanduka municije (09),
  linija od oko pedeset emua (10), zid od preko hiljadu (12), deset čaura i jedno pero (21), pet čaura i jedna
  priznanica (31, simbolično, ne broji pet). „Dvadeset hiljada" je gust tok (05), ne broj. 986/9.860/2.500/57.034 se ne crtaju.
- **Meredith i Pearce su opisani, ne portreti.** Beyer nije u kadru (23 je samo ruke i dokument bez čitljivog teksta).
- **Tačnost:** 1932, kaki uniforme sa podignutim obodom šešira, Lewis top sa okruglim šaržerom, kamion sa otvorenim
  sandukom, farmeri u radnim košuljama, pojas pšenice Zapadne Australije (crvena zemlja, mallee, sivi žičani plotovi).
  Parlament je House of Representatives iz 1932 (zelene kožne klupe).
- **Plan B:** top u 12 puca u kadru; alternativa bez pucnjave je u `alternatives.md`. `flow-risk.mjs` ne javlja signal.

## Montaža i publish (2. dec 2026)

`final.mp4` **212.42s** (3:32 sa repom end kartice), 1080p 24 fps, odstupanje 0 frejmova; `qc-report.md` bez nalaza. Klipovi su isporučeni u
`shots/` kao `shotNN.mp4`/`.jpg` i iskopirani pod storyboard imenima (`partNN.mp4`, `shotNN.jpeg`); originali netaknuti. Kontakt-lista
je upoređena sa SUBJECT-om: svih 32 su pravi kadrovi, end kartica ima naslov, liniju i SUBSCRIBE.

- **Shot 12 (1:13–1:22): nekoliko emua poleti** od ~3.5s do ~6s klipa (u videu ~1:17–1:20). Emui ne lete; okidač je verovatno
  „wings flaring“ u prorezu `0–1s:`. Na zahtev vlasnika (2. dec) animation prompt je prepisan: bez „wings flaring“
  i „bursts apart“, jato beži na nogama, jedan emu se saplete i trči dalje (bez sudara dve ptice); slika ostaje ista. 216 reči, BLOCKING 0.
- **Shot 08:** Pearce za treći uslov diže četiri prsta, i srednji farmer usred klipa dobija šešir na glavu. Sitno.
- **Shot 31:** na ogradi su četiri čaure, ne pet (naracija ih ne broji).

`protagonists` su dve strane rata, **Australia** i **Emus**; `publish.md`, `medium.md`, `community.md` i `thumbnails.md` su napisani.

## Šta ostaje

1. **Vlasnik:** odluka o shotu 12 (posle novog klipa: kopija u `shots/part12.mp4` i ponovo `assemble.mjs`), izbor thumbnaila.
2. **Shortovi** (3. dec 2026): tri u `short/` — 1 rez 0:00–0:53.25 (S01–S11), 2 montaža 46,8s (brana i zaglavljen top
   ispred, S12–S20), 3 montaža 46,6s (Meredithov citat ispred, S22–S31); redosled objave 1 → 3 → 2. Short 2 koristi
   stari shot 12 samo van prozora u kome emui polete (0–2,7s i 6,6–9,5s klipa); posle novog klipa ponovo `short.mjs … short2 --sheet`.
3. **Posle objave:** community post (`community.mjs --print`), Medium (`--post` na zahtev), sajt (nova regija Australia; epoha Modern Era).
