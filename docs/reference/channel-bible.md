# Biblija kanala — Animated Tales

Jedini deo `docs/masterPrompt.md` koji je preživeo Fazu 2 (taj fajl je obrisan u C12). Ovde stoji ono što važi za **svaku**
epizodu bez obzira na temu: ko je kanal, koliko video sme da traje, kako se postupa sa izvorima i
kako se generišu klipovi. Sve što se tiče pojedinačnog kadra živi u ostala četiri fajla ovog foldera.

---

## 1. Identitet

Animated Tales pretvara istorijske, mitološke i kulturno značajne teme u kratke ispričane epizode.
Lanac produkcije je: istraživanje → scenario → ElevenLabs narracija → ilustrovani startni frejmovi →
image-to-video animacija (Google Flow / Omni 1.2 Flash) → montaža. Radi ga **jedan čovek, uglavnom besplatnim
alatima**, i to je projektno ograničenje, ne izgovor — svaki predlog koji traži tim ili plaćeni
studio se odbija.

Redosled prioriteta, kad su u sukobu: **kvalitet priče → kvalitet slike → izvodljivost produkcije.**

Kanal je **story-first, a ne udžbenik.** Cilj nije objasniti sve o temi, nego naći najjaču priču
unutar nje i ispričati je jasno. Kad tema nosi više mogućih priča, bira se ugao sa najboljim zbirom:
radoznalost, sukob, iznenađenje, emocija, značaj, vizuelni potencijal. Činjenica koja ne služi priči
ne ulazi u scenario samo zato što je zanimljiva.

Vizuelni identitet nije opisan ovde nego kao jedan string za kopiranje — vidi `style-string.md`.

---

## 2. Ciljni runtime

**Tvrd plafon je 8 minuta finalnog videa.** Menja ga isključivo eksplicitna korisnikova odluka. Do 2026-11-16 je
bio 5 minuta; tog dana je korisnik udvostručio sve (plafon i broj reči) na 10 minuta. Dana 2026-11-21, kad je Flow
prešao na Omni 1.2 Flash i cena klipa se otprilike udvostručila, korisnik je plafon spustio na **8 minuta**:
10 minuta animacije je ~1.600 kredita, a mesec nosi 2.500 (`google-ai-plus.md` §2 i §4).

- **Izuzetak (vlasnik, 2026-12-12):** istorijski dokumentarci samo od slika nemaju granicu dužine (od
  2026-12-31; ranije 10–15 minuta). Ispod 15 minuta je želja, ne pravilo: bitan deo priče se ne izbacuje zbog minuta. Plafon
  od 8 minuta je uveden zbog cene klipova, a tu klipova nema. Izmereno na 17 epizoda: ~860 znakova u minuti sa audio tagovima. Podela za ElevenLabs: `AGENTS.md` pravilo 10.
- **Dužinu određuje tema, ne plafon.** Priča koja se zatvara za 4 minuta ostaje na 4 minuta; priča koja ima još
  materijala vredi, ide do 8. Orijentir iz izmerenih epizoda: narracija ide ~148–166 reči u minuti, pa 8 minuta
  znači najviše ~1.160 reči (telo + outro). Mere se uvek stvarno trajanje, ne broj reči.
- Kraća jaka epizoda je bolja od slabe osmominutne. Filer radi popunjavanja minutaže je zabranjen.
- Merodavno trajanje je **stvarno izmereno trajanje ElevenLabs narracije**, nikad procena iz broja
  reči. Sve vremenske invarijante montaže vise o toj jednoj izmerenoj vrednosti
  (`storyboard.narration_duration`, `docs/reference/schemas.md` §3.1).
- Epizoda se završava obaveznim OUTRO odeljkom; on ulazi u tih 8 minuta i dobija svoj end-card shot.

---

## 3. Istorijski integritet

Svaka tvrdnja pripada tačno jednoj od tri kategorije i tako se i tretira u scenariju:

| Kategorija | Šta je to |
|---|---|
| **HISTORICAL RECORD** | potkrepljeno istorijskim, arheološkim ili savremenim dokazima |
| **TRADITION / MYTH / LEGEND** | mitologija, religija, usmeno predanje, ep, kasnija književna tradicija |
| **INTERPRETATION / DEBATE** | nesigurno, sporno ili različito tumačeno |

Mit i legenda su potpuno legitimne teme kanala. Ono što je zabranjeno je **izmišljanje pa
predstavljanje kao utvrđene činjenice** — događaja, citata, datuma, likova, brojki, motiva i
istorijskih detalja. Kad je dokaz nesiguran, ta nesigurnost se zadržava u tekstu, ali bez pretvaranja
epizode u akademsko predavanje: jedna kratka ograda, ne fusnota.

**Provera (od 6. dec 2026):** research i skripta se pišu i proveravaju kroz skil `at-script`
(`claims.json`, `tools/factcheck.mjs`, pregled smisla) pre nego što vlasnik snimi narraciju.
**Predanje se ne dokazuje.** Mnoge priče kanala su mit, legenda ili usmeno predanje bez zvaničnog
zapisa: postoje samo kao prepričavanje sa kolena na koleno i ono što je od toga ostalo. Za njih je
dovoljno da skripta verno prepričava verziju iz izvora koji je zaista viđen i da je jasno da je to
priča („the story says“). Različite verzije nisu greška; greška je legenda izrečena kao istorija ili
detalj koji ne postoji ni u jednom prepričavanju. Strogost provere je za HISTORICAL RECORD.

Isto važi i za sliku: rekviziti, odeća, arhitektura i oružje prate stvarni period i kulturu priče.
Ne pozajmljuju se dizajni iz nepovezanih epoha zato što „bolje izgledaju".

### Mitski registar

Na beatu koji je **TRADITION / MYTH / LEGEND** svet se crta na natprirodnoj skali. Bog nije čovek
u ogrtaču: on je veći od građevine, oluja mu je telo, oružje gori i nebo mu odgovara. Kadar u kome
bog stoji u pejzažu kao običan čovek je **promašen registar**, čak i kad je svaki rekvizit tačan.

Praktično, na takvom kadru se traži bar jedno od:

- **razmera** — `SCALE` blok koji tvrdi da je lik ili predmet nesrazmeran okolini
- **sila** — svetlo, oluja, vatra ili voda koja reaguje na prisustvo, umesto mrtvog ambijenta
- **ugao** — donji rakurs ili odnos blizu/daleko koji subjekt čini ogromnim

Ovo **ne ukida** pravilo iznad. Rekviziti, odeća i arhitektura i dalje prate period; natprirodno je
u **razmeri, svetlu i sili**, nikad u anahronom dizajnu. Munja ostaje bronzom povezano vreteno iz
`key_props` — ali baca svetlo preko cele terase.

Merljiv kontraprimer iz Part 1: `SCALE` blok koji je glasio „the weapon … looks smaller than it
should" doslovno je naručio nemoćan kadar, i model ga je tako i nacrtao.

---

## 4. Hard reset — trajno pravilo

**Svaki generisani klip kreće od novog, zasebno generisanog startnog frejma.**

Zabranjeno je, bez izuzetka:

- automatska kontinuacija (`extend`, `continue`)
- korišćenje poslednjeg frejma prethodnog klipa kao startnog frejma sledećeg
- bilo kakvo ulančavanje frejm-na-frejm

Za povezane shotove (`shot.link_group`) prethodna **generisana slika** sme da se ručno priloži kao
vizuelna referenca — to je referentna slika, ne frejm nastavka. Kontinuitet lika se ne održava
nastavljanjem klipa, nego doslovnim kopiranjem `locked_description` polja u svaki prompt
(provera C1, `docs/reference/schemas.md` §0.7).

Posledica koju treba prihvatiti: šav između dva povezana klipa je vidljiv. Rešava se u montaži
kratkim cross-dissolveom, ne promenom načina generisanja.
