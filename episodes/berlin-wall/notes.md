# berlin-wall: beleške produkcije

## Režim

Samo slike (`--still`), prva epizoda formata `documentary` (AGENTS pravilo 10). Preko slika idu efekti; plan po slici je u
`beats.json` (`shots[].fx`), a `beatplan.mjs` ga prikazuje kroz `viewer_sees`. Izvršni oblik je `fx.json` (schemas §9.1).

## Uzorak 01–16 (13. dec 2026)

`assemble.mjs --to 16` -> `sample.mp4`, 75,667 s. Vlasnik je potvrdio mape iz `map.mjs`, potpuno prave crvene linije i izbor
slika: 01-4, 02-2, 03-2, 04-7, 05-4, 06-2, 07-4, 08-3, 09-1, 10-6, 11-1, 12-2, 14-4, 16-2. Raniji uzorci sa mapama su obrisani.
Ako se slika za 05, 08, 10, 14 ili 16 ipak zameni, koordinate u `fx.json` se mere ponovo. U završnoj montaži su iste
slike u 2K.

**Podvučeno (predlog, 5 od 5):** 01 NOVEMBER 9, 1989 · 39 AUGUST 13, 1961 · 67 CHECKPOINT CHARLIE · 131 BORNHOLMER STRASSE ·
143 OCTOBER 3, 1990. Raniji plan je imao 7 podvlačenja (05 i šest citata); citati ostaju bez crte.

- 05: na listu piše NOVEMBER 10, 1989 (dan za koji je objava bila predviđena, `claims.json`), a ne fraza „a day too early" iz plana.
- 04 ponovljen (1–4 imaju na šapci znak nalik na orla), 10 ponovljen (1–4 su plan Londona); važe 5–8.
- 08 i 16: linija je merena na slici (sredina žleba; sredina između unutrašnjih šina), po dve tačke.

## Promptovi 17–152 (13. dec 2026)

Napisani svi (360–791 reči), lint BLOCKING 0. Odstupanja od `beatplan.md`:

- **110:** plan je tražio pogled „iza govornika ka zidu". Regan je govorio leđima okrenut zidu, pa je kadar iz zadnjih redova
  publike; lice je premalo da se prepozna.
- **113:** kanal je uzak i crn, sa tankim ledom samo uz ivice.
- **123, 124, 134:** list, kalendar i pečat su na slici prazni; reči dopisuje efekat.
- **140, 142:** kule mosta Oberbaum su bez krovova, kakve su bile 1989. (krovovi su vraćeni u obnovi devedesetih).
- **152:** na kartici piše THE BERLIN WALL i UP IN ONE NIGHT, DOWN BY MISTAKE, pa važi uz koji god naslov vlasnik izabere.
- **30, 49, 56, 62** prepravljeni posle pregleda slika; važe kandidati 5–8. Na 62 je skok sada senka na zidu kuće, ne na kaldrmi
  (na kaldrmi je ličila na telo).
- Slike: svih 146 kadrova iz Flow-a ima 4 kandidata, skinuti su u `flow/` (1376×768).
- R4 (isti nizovi reči) je nameran: ista scena nosi isti opis (AGENTS pravilo 27).

## Izbor slika 17–152 (13. dec 2026)

Vlasnik je izbor za 17–152 prepustio agentu („izaberi ti slike za 17–152"). Broj iza crte je kandidat u `flow/`:

17-1 · 18-4 · 19-4 · 21-4 · 22-1 · 23-1 · 24-3 · 25-4 · 26-2 · 27-3 · 28-4 · 29-4 · 30-6 · 31-2 ·
32-3 · 33-2 · 34-1 · 35-4 · 36-3 · 37-1 · 38-3 · 39-1 · 40-3 · 41-1 · 42-4 · 44-4 · 45-1 · 46-3 ·
47-4 · 48-4 · 49-6 · 50-1 · 51-1 · 52-3 · 53-2 · 54-1 · 55-3 · 56-5 · 57-1 · 58-4 · 59-3 · 60-1 ·
61-1 · 62-7 · 63-4 · 64-4 · 65-4 · 66-1 · 67-3 · 68-3 · 69-1 · 70-3 · 71-3 · 72-4 · 73-1 · 74-2 ·
75-4 · 76-3 · 77-2 · 78-1 · 80-1 · 81-2 · 82-1 · 83-1 · 84-1 · 85-1 · 86-1 · 87-4 · 88-1 · 89-2 ·
90-4 · 91-3 · 92-2 · 93-2 · 94-2 · 95-2 · 96-2 · 97-4 · 98-2 · 99-3 · 100-3 · 101-4 · 102-3 · 103-4 ·
104-2 · 105-2 · 106-3 · 107-4 · 108-4 · 109-4 · 110-1 · 111-2 · 112-1 · 113-4 · 114-1 · 115-2 · 116-1 · 117-3 ·
118-3 · 119-1 · 120-4 · 121-3 · 122-2 · 123-2 · 124-2 · 125-4 · 126-4 · 127-1 · 128-3 · 129-2 · 130-3 · 131-2 ·
132-8 · 133-3 · 134-3 · 135-3 · 136-4 · 137-4 · 138-2 · 140-4 · 141-3 · 142-2 · 143-3 · 144-1 · 145-4 · 146-3 ·
147-4 · 148-3 · 149-4 · 150-1 · 151-1 · 152-3

- Mape (13, 15, 20, 43, 79, 139) crta `map.mjs`. Sve ostalo je skinuto iz Flow-a u 2K (2752×1536, 0 kredita), osim 50 i 71.
- **50:** kandidat 2 ima modernu čašu sa poklopcem, pa važi 50-1; slika je 1376×768 uvećana na 2752×1536.
- **71:** kandidati 1, 2 i 4 imaju plan Londona na stolu. Važi 71-3 (grad bez prepoznatljivog plana), uvećana kao 50; dva kratka
  repa linije koja su prelazila preko ivice mape na sto su retuširana susednim drvetom. Prompt za 71 je prepravljen da opisuje
  Berlin, ali novo generisanje nije prošlo: Flow je vratio `PUBLIC_ERROR_UNUSUAL_ACTIVITY`, verovatno zbog 146 automatskih
  preuzimanja zaredom. Dalje nije pokušavano. Slika u videu je zato po starom promptu, a `flow/flow.json` za 71 nosi `failed`.
- **132:** vlasnik je u videu video da pukovnik ima tri ruke (132-3). Prompt je rekao samo „his other hand"; sada kaže tačno dve ruke
  i koja šta radi. Napravljena su 4 nova kandidata (132-5 do 132-8), važi 132-8. Posle generisanja je u promptu samo mesto fioke
  opisano drugačije (lint S1), pa se tekst na tom mestu razlikuje od onog kojim je slika napravljena.

## Pregled celog videa posle prijave za 132 (13. dec 2026)

Pregledana su sva 152 kadra (kontakt-liste, uvećani grupni kadrovi). Uz 132 su, po odluci vlasnika (14. dec), zamenjena još tri,
postojećim kandidatima, bez novog generisanja:

- **06** (0:24): 06-4 → **06-2**; mladić u plavoj košulji je imao tri ruke.
- **73** (6:07): 73-2 → **73-1**; dva policajca pored merdevina su imala pet ruku.
- **38** (2:58): 38-1 → **38-3**; viljuška je lebdela ispred usta.

Ostavljeno kako jeste (rečeno vlasniku): **68** (5:39) treća ruka sa cigaretama dole desno, po promptu je drugova; **70** (5:50)
moderna papirna čaša u 1961; **97** (8:09) šešir u vazduhu iza čoveka; **19** (1:25) natpis dodiruje glavu dečaka.

## Efekti (13. dec 2026)

`fx.json` pokriva 96 shotova; 01–16 su nepromenjeni. Novo u `fx.mjs`: `quote` (reč se pojavi kad se izgovori), `lights` (svetla duž
linije) i `to_cue` za `count` (schemas §9.1). Koordinate su merene na slikama iz spiska gore: kad se slika zameni, mere se ponovo.

- **43:** 81 svetlo, pa 12. Dvanaest koja ostaju su prelazi navedeni u S341 bez Brandenburške kapije (zatvorena 14. avg 1961). Njihov
  položaj je uklopljen na najbliže od 81 ravnomernog mesta na liniji; nekoliko koordinata je moja procena po ulici, ne izvor. Ostalih
  69 su šematski raspoređena.
- **139:** 7 svetala, prelazi na unutrašnjoj granici 1989. iz istog izvora; broj ne piše na ekranu.
- **44:** crvena linija prati donju, ravnu bodljikavu žicu.
- **100:** Istočna Nemačka 133, Zapadna 134 (S53).
- **110:** ime RONALD REAGAN stoji iznad govornika na bini; dole levo je delovalo kao natpis za čoveka u prvom planu.
- **148:** piše samo 2018. Narracija kaže februar, a sva četiri kandidata imaju olistalo drvo.
- Iz `beatplan.md` nije urađeno: crvena linija koja klizi (25), citat koji se u tom kadru ne izgovara (77), male mape (116, 143; ide
  samo datum).

## Montaža (13. dec 2026)

`final.mp4`: 797 s (13:17), 1920×1080, 24 fps, 152 kadra, 96 sa efektima, 516 MB. `qc-report.md` bez primedbi. Posle prvog rendera ispravljeni su
110 i 148, a zatim je ponovo sklopljen sa novim slikama 132 (13. dec) i 06, 38, 73 (14. dec). Prazan rep posle narracije je 1,5 s, na end kartici.

## Publish i Shortovi (14. dec 2026)

- `publish.md`, `medium.md`, `community.md`, `viewer-notes.md` i `thumbnails.md` su napisani; 20 thumbnailova je u `flow/`
  (izbor u „Preporučeni test"). Naslov, thumbnail i novu plejlistu „History Documentaries" bira vlasnik.
- `short/`: pet Shortova. 1, 3 i 5 su renderovane montaže, 2 i 4 su rezovi za editor. Natpisi dugog videa su uz ivice, pa ih
  središnji izrez editora seče; to pogađa samo 2 i 4 (spisak kadrova u `short/shorts.md`).
- Short 5, kadar 90: `short/shot90-sign.jpeg` je izvorna slika sa natpisom iz `.cache/fx/90.image.ass`. Fajl nije u gitu; ako
  nestane, pravi se iz te dve stvari (frejm 125, kad su sva tri reda napisana).

## Narracija i alignment

Dva snimka (630,99 s + 164,13 s) spojena sa `join-narration.mjs`, šav 0,7 s (medijana razmaka između pasusa je 0,68 s).
`narration.mp3` **795.485s** (13:15), 159 rečenica, `small.en`, poklapanje 97,6%, nula rupa preko 1,5 s. `outro_start` 783.24s.

- 16 rečenica ispod 0.85: imena, brojevi i datumi koje Whisper piše drugačije.
- **S103 je izgovorena „it took longer to become two"**, a u skripti stoji „it had taken longer". Čuju je isto i `small.en` i
  `medium.en`. Značenje je isto; titl nosi tekst skripte.

## Osa ekrana

> **Istok je uvek desno, Zapad uvek levo, kao na karti. Ko beži ili prelazi, kreće se ulevo.**

Američki tenkovi levo, sovjetski desno (67); masa na mostu ide ulevo (137); u preseku tunela Zapad je levo (92).

## Kadrovi koji se namerno ponavljaju

Isto mesto i isti ugao, da se vidi promena: 16 → 44 (ulica bez linije, ista ulica sa žicom) · 31 → 77 (zidari grade stanove, pa
zid) · 43 → 139 (svetla prelaza se gase, pa se neka opet pale) · 147 → 148 (zid, pa drvo). Crvena linija je isti znak od 10 do 150.

## Stvarne osobe

Nijedno prepoznatljivo lice: leđa, ruke, uniforma, predmet. Ida Siekmann i Peter Fechter: bez pada, bez tela i bez krvi (59–60 prozor
i spomenik, 72–74 cipele, policajci, zavoj). Skok Conrada Schumanna je senka na zidu kuće, sa fotografom ispred (62), ne kopija poznate fotografije.

## Mape

13, 15, 20, 43, 79, 139. Sve ih crta `map.mjs` (odluka vlasnika 13. dec 2026; nacrtano svih šest, `map/maps.json`), iz pravih podataka: linija zida (gdi.berlin.de,
WFS `berlinermauer`), delovi grada (WFS `alkis_ortsteile`), nemačke pokrajine (Natural Earth). Berlinski servisi nose licencu
Datenlizenz Deutschland Zero 2.0, bez uslova.

- **20:** Saarska ima svoju granicu i ne boji se ni sa jednom državom; Saveznoj Republici je pripojena tek 1957.
- **43 i 139:** isti list i isti kadar. Svetla na prelazima su efekat `lights` (odeljak „Efekti"); tačan položaj svih 81 nemamo
  u izvorima, pa je raspored na liniji šematski, a tačan je broj (81 → 12).
- **79:** `79#wall` je linija zida spojena u jedan prsten oko Zapadnog Berlina, spremna da se povuče kao crvena linija.
