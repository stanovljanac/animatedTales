# Template-i promptova

Dva šablona: jedan za startni frejm (`shot.image_prompt`), jedan za klip (`shot.animation_prompt`).
Redosled blokova nije preporuka — model čita s početka, pa ono što je front-loaded dobija najviše
težine. Zato identitet lika ide gore, a isključenja dole.

Dužine su BLOCKING: **P1 = 90–160 reči** za image (shema 1; shema 2 ima svoj plafon, niže) i
**P2 = 60–600 reči** za animation (obe sheme; **60–900** kad se klip generiše duže od 10s), po kanonskom brojaču iz `schemas.md` §0.6.
Od 2026-12-03 plafoni nisu budžet nego zaštita od greške (udvostručen tekst): prompt je onoliko dug
koliko treba da bude jednoznačan i ništa se ne skraćuje da bi stalo (odeljak ispod).

> **Namerno ponavljanje, tri dozvoljena izuzetka:** kanonski style string iz `style-string.md`,
> `locked_description` iz `episode.json` i fiksne `PRESERVE`/`FORBID` linije animation šablona
> stoje doslovno u svakom promptu — prva dva jer se po definiciji kopiraju neizmenjeni, treće jer
> su fiksne linije, ne šablon za popunjavanje. R4 sva tri izuzima iz provere ponavljanja n-grama
> (`schemas.md` §4.1 i §5.6 tačka 2). Sama `PRESERVE` linija nosi 13 reči, pa bi bez izuzeća
> obarala prag „>12" na svakom paru shotova.

## Jednoznačan prompt — tačno jedno, reč po reč

Vlasnik, 2026-12-03. Generator ne bira između ponuđenih mogućnosti dosledno nego svaki put
iznova, pa isti lik, kostim ili predmet izađe drugačiji od shota do shota, a u nastavku scene
ispadne drugi čovek. Važi za image i animation prompt, za sve sheme.

1. **Nikad „ovo ili ono".** U promptu nema `or`, `either` ni kose crte (`wolf hide/calf skin`).
   Odluči šta je u kadru i napiši samo to. I u `NOT IN FRAME` listi: `any text, any letters`, ne
   `any text or letters`. **R9** to meri; signal je ADVISORY jer ga završene epizode već nose, ali je
   na shotu koji pišeš ili prepisuješ nalaz.
2. **Ništa neodređeno što se može odrediti.** Ne `some animals`, `a few figures`, `something like`,
   `maybe`, `various`, `a disguise`: reci koja vrsta, koliko, koje boje, koja strana tela, kojom
   rukom, na kojoj trećini ekrana, u kom pravcu i kojom brzinom. Za tačan broj važi „Generator ne
   broji predmete" (`AGENTS.md` §3).
3. **Kostim i predmet su opisani do kraja**: materijal, boja, gde je na telu, kako se nosi, šta se
   vidi a šta ne. `a grey wolf hide over his back and shoulders, the wolf head worn as a hood low over
   his brow, his face visible under the snout`, ne `a wolf disguise`.
4. **Više reči je bolje od dvosmislene reči.** Plafoni (P1 1200, P2 600, a 900 preko 10s) su samo
   zaštita od greške. Prorez sme da ima i treću rečenicu kad mu treba da kaže tačno ko, čime, kuda
   i koliko brzo.
5. **Narracija koja nabraja varijante nije uputstvo za prompt.** „Wolf hides, or the skins of
   bison calves" znači da je bilo i jednog i drugog, ne da kadar sme da bude bilo šta. Prompt bira
   jednu varijantu i drži je kroz celu scenu („Nastavak scene" niže).

---

## Image template

```
STYLE:            <kanonski string iz style-string.md, doslovno>
SUBJECT:          <ime lika>, <locked_description iz episode.json, doslovno, 25–40 reči>
WEARING/PROPS:    <samo ono što ovaj kadar zaista pokazuje, a nije u locked_description>
ACTION:           <početni frejm: poza neposredno PRE ključne radnje — vidi „Početni frejm, ne sredina scene">
SETTING:          <mesto, period, materijali>
CAMERA:           <gde kamera stoji | eye/low/high/overhead | wide/medium/close>
FRAME LAYOUT:     <šta je na kojoj trećini ekrana, sa near-camera / far parovima>
FACING:           <koju stranu tela vidimo, gde ko gleda>
SCREEN DIRECTION: <kretanje preko kadra>
LIGHT:            <izvor, doba dana, tvrdoća senke>
PALETTE:          <tri do četiri boje, ne više>
NOT IN FRAME:     <šta je namerno isključeno>
```

### Početni frejm, ne sredina scene

`image_prompt` je **prvi frejm klipa**: Flow ga uzima kao početnu sliku i od njega animira ostatak.
Zato slika prikazuje trenutak **pre** ključne radnje, a radnju i njen ishod nosi `animation_prompt`.
Prompt koji u `ACTION` opiše sam događaj (predmet je već u letu, udarac je već pao, kuća već gori)
daje sliku iz sredine scene: klip ili nema šta da animira, ili vrati radnju na početak i odigra je
ponovo, a dobar deo kvarova (udvostručen pokret, predmet koji iskoči iz ruke) vodi odatle.

Pravila za `ACTION` i blokove koji ga prate (`FRAME LAYOUT`, `FACING`, `SCREEN DIRECTION`):

1. **Poza spremnosti, ne čin.** Ko gde stoji, šta drži, u šta gleda, kuda je okrenuto telo. Ruka koja
   se zamahuje je povučena unazad, ne u zamahu; noga je oslonjena, ne u skoku.
2. **Predmet miruje.** Lopta je u ruci ili na tlu, strela je na tetivi, baklja u šaci. Nikad „in the
   air", „in flight", „mid-leap", „sails".
3. **Nema kontakta.** Udarac, dodir, sudar, pad i lom su radnja, ne početak. U slici ostaje razmak
   između onoga što deluje i onoga na šta deluje.
4. **Nema ishoda.** Ono što se desi na kraju (kuća gori, lik ustaje, lordovi se raspadaju u prah,
   riba-ljudi izranjaju) u slici ne postoji. Slika ima uzrok ili polazno stanje (kuća cela, lik leži,
   lordovi stoje, mutna voda).
5. **Smer je namera, ne pokret.** `FACING` i `SCREEN DIRECTION` kažu kuda su pogled, telo i težina
   okrenuti („his drawn-back arm and gaze point toward the left"), ne kuda je nešto već poletelo.
6. **Meta je vidljiva.** Kad radnja ide ka nečemu (zid, jama, reka, drugi lik), ono je u kadru i
   na stranu ekrana na koju je radnja okrenuta, da animation prompt ima kuda da vodi pokret.
7. **Telo i stopala su okrenuti tamo kuda će lik ići.** Model pomera lik „napred" od poze. Lik
   koji treba da ide duž zida ne stoji licem ka zidu, nego telom niz stazu; podloga po kojoj ide
   je nacrtana i imenovana (`a level footpath of packed earth`). Vidi „Glagol pokreta" 5–7.
8. **Nepokretno i mrtvo se na slici čita kao takvo.** Mrtva životinja leži mlitavo na boku,
   glave oborene u prašinu; podignuta glava je stado koje se odmara, i klip ga podiže na noge.
   Vidi „Glagol pokreta" 4.

Provera: ako bi se slika zamrznula tačno ovde, da li klip posle nje ima šta da pokaže u svih
`gen_len` sekundi? Ako je odgovor „skoro ništa, sve se već desilo", slika je iz sredine.

| Iz sredine scene (loše) | Početni frejm (dobro) |
|---|---|
| the lord strikes the ball and it sails across the court | the lord holds the ball drawn back at his hip, his eyes on the far wall |
| a small thatched house bursts into flame | a lit torch in the dancer's raised hand, the small thatched house whole |
| the wanderer rises from under the cloth | the wanderer lies under the cloth, the other raises a hand above it |
| the twins strike the lords who collapse in dust | the twins raise their open hands, the lords step toward them smiling |
| two fish-men rise from the ash | grey ash sinking through green water, the riverbed empty |
| the twins leap into the oven | the twins stand hand in hand, facing the fire at the lip of the pit |

U `animation_prompt` se zato prvi prorez (`0–1s:`) uvek vezuje na ono što slika već pokazuje:
radnja kreće iz poze spremnosti, a ishod stiže u poslednjim prorezima.

Početni frejm i filter ([`flow-filter.md`](flow-filter.md)) idu zajedno: slika bez kontakta,
rane, leta ili skoka retko je ona koju Flow odbije, pa je ovo i prva linija odbrane.

### Nastavak scene — isti izgled, nova radnja

Kad shot nastavlja prethodni (isti lik na istom mestu, radnja samo teče dalje), gledalac ga čita
kao isti kadar posle reza. Lock čuva lice i osnovnu odeću. Sve ostalo (prerušavanje, ogrtač,
rekvizit u ruci, doba dana, strana ekrana) model crta iz reči ovog prompta, pa svaka nova reč daje
novi izgled, a isti lik ispadne drugi čovek.

1. **Pre pisanja pročitaj image i animation prompt prethodnog shota** i prepiši **reč po reč** kostim i
   rekvizite van locka, `LIGHT`, `PALETTE`, `CAMERA`, stranu ekrana na kojoj lik stoji i tag
   `time_light`. Bez parafraze: `grey wolf hide` ne postaje `wolf pelt`, `low golden sun from the
   left` ne postaje `warm evening light`. Svaka nova reč je novi crtež.
1a. **Prvi shot scene postavlja kanonski tekst** kostima i rekvizita; svaki sledeći shot iste scene
   ga nosi neizmenjen, kao `locked_description`, i u image i u animation promptu. Scena je niz
   uzastopnih shotova sa istim likom u istoj radnji ili na istom mestu, i kad se kadar menja (širi,
   bliži, odozgo): buffalo-jump 15–18 je jedna scena trkača. `CAMERA` i strana ekrana se menjaju samo kad
   je promena kadra sama poenta shota, i tada se pazi na osu: buffalo-jump 18 vodi trkača i krave pravo
   ka kameri, kao most između 17 (krava ide ulevo, ka trkaču) i 22–23 (stado ide udesno).
2. **Menja se samo radnja**: nova poza spremnosti u `ACTION`, po potrebi bliži ili širi kadar, i ono
   što radnja uvodi u kadar (krava koja tek diže glavu, ne nov kostim).
3. **Narracija koja nabraja varijante ne menja kostim istom liku.** „Wolf hides, or the skins of bison
   calves" ne znači da trkač između dva nastavka presvlači kožu. Drugu varijantu nosi drugi lik koji
   je vidljivo drugi (stoji u kadru pored prvog), ili je u kadru nema.
4. **Varijantu koju model sam nudi stavi u `NOT IN FRAME`** (`any calf skin, any horns on the runner`).
5. **R1 (pet od šest istih osa) i R4 (ponovljeno svetlo i kostim) su kod nastavka očekivani** i nisu
   nalaz. To je cena kontinuiteta, kao kod `link_group`-a.

Primer (buffalo-jump, 3. dec 2026): shot 16 je trkač pod vučjom kožom u zlatnom satu. Shot 17 je
isti lik (isti lock), ali mu je prompt dao „tawny bison calf skin with small horn nubs", kasno
popodne i drugu stranu tela, pa je slika ispala drugi čovek u žutoj koži. Popravka: 17 preuzima
vučju kožu, svetlo i kameru iz 16 i menja samo radnju (doziva kao izgubljeno tele, krava diže glavu).


Četiri bloka od `CAMERA` do `SCREEN DIRECTION` plus `NOT IN FRAME` su ono što meri **S2**; njihova
pravila i primeri su u `camera-language.md`, ne ovde.

### Primer — 156 reči, prolazi P1, S1, S2, C1

```
STYLE: detailed hand-drawn 2D historical animation illustration, clean dark outlines, expressive stylized characters, layered environments, 16:9.
SUBJECT: Hanno, a lean Carthaginian clerk of about fifty, close-cropped grey hair, a short curled beard, an undyed linen tunic belted with rope, a wax tablet under one arm.
WEARING/PROPS: worn sandals, a bronze stylus.
ACTION: he holds the stylus above the wax, ready to cut one more mark.
SETTING: a stone quay of fitted limestone, crates along the edge.
CAMERA: camera stands two paces from him on the quay, eye level, medium.
FRAME LAYOUT: left third — Hanno, near-camera and large; center — the open tablet; right third — a moored hull, far and hazy.
FACING: we see his face and chest three-quarter on; his eyes stay down.
SCREEN DIRECTION: dockhands cross from the right edge toward the left.
LIGHT: flat morning haze off the water.
PALETTE: sand ochre, weathered timber, sea green.
NOT IN FRAME: the city walls, the open sea.
```

`SUBJECT` blok nosi `locked_description` entiteta `hanno` (27 reči) doslovno — to je ono što
provera **C1** traži kao podstring posle normalizacije.

Računica koju vredi imati u glavi: 16 (`STYLE`) + 29 (`SUBJECT`) + 66 (pet kamera-blokova) =
**111 reči** je potrošeno pre nego što si napisao išta o radnji, svetlu i boji. Ovaj primer staje
na **156**, četiri reči ispod plafona, a nema nijedan suvišan pridev. Sa dva lika u kadru
(dva `locked_description`-a) plafon se probija — tada se skraćuje `SETTING` i `WEARING/PROPS`,
nikad kamera-blokovi.

---

## Animation template

Zajednički za obe sheme — shema 2 menja samo image prompt. Klip se piše kao **neprekidan opis
svake sekunde generisanja**, ne kao tri natuknice.

```
MOTION BUDGET: key action lands by <use_len>s; everything keeps moving at the same natural pace through the end of the <gen_len>s generation.
0–1s:           <radnja koja kreće odmah>; <šta se još pomera u istom trenutku>
1–<a>s:         <razvoj glavne radnje>; <sporedni pokret>
<a>–<b>s:       <radnja napreduje, ne razrešava se u mirovanje>; <šta se menja u okolini>
<b>–<gen_len>s: <radnja traje istim ritmom do poslednje sekunde>; <šta se i dalje pomera>
CAMERA:      <jedan kontinuiran potez sa smerom i brzinom, ceo klip — ili zaključana kamera nad scenom koja se kreće>
ENVIRONMENT: <ambijentalni pokret od prve do poslednje sekunde>
PRESERVE:    same characters, clothing, props, architecture, palette and composition as the source image
FORBID:      cuts, scene changes, new characters, on-screen text, camera teleports, style shifts
```

`PRESERVE` i `FORBID` su fiksne linije, ne šablon za popunjavanje — direktan fiks za „gube se
elementi, jedni se menjaju drugima, scena se seče". `MOTION BUDGET` mora da nosi isti broj kao
`shot.motion_budget`, koji je jednak `shot.use_len` (provera T3), i dužinu generisanja
`shot.gen_len` (provera T4).

Prorezi moraju da pokriju ceo klip bez rupe. Zbog toga animation prompt ne sme da sadrži reči koje
impliciraju rez **unutar** klipa — `then`, `later`, `afterwards`, `cuts to`, `meanwhile` — to meri
**S3**. Napredovanje se izražava vremenskim prorezom, ne veznikom.

### Pravila proreza

Model ne izmišlja ono što mu nije rečeno. Prorez od četiri reči („the crowd moves") daje klip u
kome se skoro ništa ne dešava, a prorez koji kaže da se ništa ne dešava daje **zamrznut kadar**:
model ga čita bukvalno, zaustavi scenu i pretvori klip u sliku mnogo pre kraja naracije
(prijavljeno 2026-10-10). Ranija verzija ovog šablona je to sama tražila — višak preko `use_len`
bio je „izričito zadržan kadar" (`hold to the end`), a poslednji prorez je bio „gde se sleže".

1. **Prorezi pokrivaju ceo `gen_len`, ne `use_len`.** Poslednji prorez se završava brojem
   `gen_len` (`6.5–8s:` na 8s generisanju). Sekunde posle `use_len` montaža odseca, ali ih model
   generiše — i kad za njih nema opisa, popuni ih mirovanjem koje počne ranije, pre reza.
2. **Prvi prorez je `0–1s:`, nijedan nije duži od 2.5s.** Okvirno (Omni 1.2, svaka cela sekunda
   3–15): 3s → 3 proreza od ~1s, 4–5s → 3, 6–7s → 3–4, 8–9s → 4–5, 10s → 5, 11–12s → 5–6,
   13–15s → 6–7. Pravilo je isto na svakoj dužini; samo broj proreza raste sa njom.
3. **Svaki prorez ima najmanje dve rečenice, ~20–40 reči**, a sme i treću kad mu treba da bude jednoznačan. Prva: glavna radnja — ko ili šta, kojim delom
   tela ili kojim predmetom, u kom smeru ekrana, kojom brzinom. Druga: šta se u istom trenutku još
   pomera — drugi likovi, tkanina, kosa, plamen, dim, voda, svetlo.
4. **Poslednji prorez je nastavak, ne razrešenje.** Radnja traje istim ritmom: hod se nastavlja,
   kamera i dalje klizi, dim i dalje kulja. Rez u montaži pada usred pokreta, i to je dobar rez.
5. **Mirovanje se nikad ne propisuje** — ni u prorezu, ni u `MOTION BUDGET` liniji, ni u
   `CAMERA`. Ne pišu se: `hold`, `holds still`, `goes still`, `stays still`, `settles`,
   `comes to rest`, `freezes`, `motionless`, `nothing moves`, `stays the same`, `no movement`.
   Zaključana kamera je `CAMERA: locked on <šta>`, bez „no movement".
6. **Tih kadar nije zamrznut kadar.** Refleksivan kadar i dalje kaže šta se sporo kreće: dah,
   plamen, prašina u snopu svetla, senka oblaka, spor push kamere. Tišina je usporen pokret, ne
   odsustvo pokreta.
7. **Promena svetla ili vremena je proces sa smerom**, ne stanje: `the light on the facade slides
   from gold to deep orange`, ne `the light changes`.

Dužina: `MOTION BUDGET` 22 reči, četiri-pet proreza po ~25–40, `CAMERA` i `ENVIRONMENT` ~30,
`PRESERVE` i `FORBID` 25 — obično **200–300**. Plafon je 600 (P2), a R5 javlja samo prompt kraći
od 150. Ništa se ne skraćuje da bi stalo: jednoznačan prorez je važniji od kratkog.

**Dugo generisanje (11–15s)** ima šest-sedam proreza, pa za `gen_len` preko 10s važi **P2 60–900**
(R5 javlja ispod 200). Plafon se podiže, prompt se ne skraća. Kratko generisanje (3s) ima tri proreza od ~1s i staje u
običan raspon: jedna radnja i jedan sporedni pokret po prorezu, i dalje bez mirovanja.

### Glagol pokreta — doslovno, sa nosiocem, silom i podlogom

Vlasnik, 2026-12-08. Video model ne čita nameru rečenice. Glagolu daje **najčešće značenje za
subjekat koji ga nosi** i izvodi ga fizički, od poze na slici. Buffalo-jump, isti dan:

- **44** („The animals piled up until they reached his hiding place"): prompt je tražio da se
  gomila „shifts and rises" i „climbs" uz otvor. Za model je `bison … rises` bizon koji ustaje.
  Mrtve životinje su ustale, oživele i krenule ka mladiću u pećini.
- **43** (mladić ide ka ispustu): prompt je rekao „climbs on along the foot of the cliff, from
  boulder to boulder" i „his hand touching the stone", a na slici je mladić stajao licem ka zidu.
  Jedini put „napred" bio je uz zid. Popeo se uz vertikalnu liticu kao da je pod, prešao preko
  pećine, a kamera u pokretu je otkrivala novo kamenje koje je model dopisivao.

Pravila, za svaki prorez:

1. **Svaki pokret ima nosioca, silu i podlogu.** Rečenica kaže **ko ili šta** se kreće, **šta ga
   pokreće** (sopstvene noge, gravitacija, vetar, uže, ruka drugog lika) i **po čemu ide** (ravna
   staza, padina nizbrdo, vazduh pri padu, voda). Ne „the band of humps climbs up the opening",
   nego „a dark bison drops from the top edge of the opening and lands on top of the heap".
2. **Neživo i mrtvo dobija samo glagole gravitacije i spoljne sile**: `falls`, `drops`,
   `tumbles`, `lands`, `slides down`, `rolls down`, `spills`, `scatters`, `pours`, `sifts`,
   `is dragged`, `is pushed`, `is lifted by <ko>`. **Nikad glagol živog bića**: `rises`,
   `climbs`, `stands up`, `gets up`, `shifts`, `stirs`, `wakes`, `walks`, `crawls`,
   `moves toward`, `reaches`, `comes alive`, `lifts its head`, `turns its head`. **R10** to meri.
3. **Rast i nagomilavanje imaju uzrok u kadru.** Gomila, voda, plamen ni gužva ne rastu sami od
   sebe. Napiši šta se dodaje, odakle dolazi i gde završava: „a body drops from the top edge …
   lands on the heap; the top of the heap is higher after each landing". Odakle dolazi, mora da
   se vidi ili nasluti na slici (prašina koja pada sa ivice, mlaz iz kanala). Rast bez uzroka
   model popuni nečim što samo ulazi u kadar, najčešće živim bićem.
4. **Mrtvo telo izgleda mrtvo već na slici i ostaje mlitavo kroz ceo klip.** Image prompt:
   `lies limp on its side, legs folded against the belly, head hanging down in the dust and turned
   away from the camera, pale dust caked on the flank`, a `NOT IN FRAME: any standing animal, any
   raised head, any animal walking`. Životinja koja leži podignute glave je za model stado koje se
   odmara, pa je klip podiže na noge. U animaciji je telo `lies limp where it landed`. Nikad
   `motionless`, `still` ni `settles` (zamrzavaju klip, „Pravila proreza" 5), i nikad `dead`
   (filter, `flow-filter.md`).
5. **Lik ide samo tamo kuda su mu okrenuti telo i stopala.** Model pomera lik „napred" od poze sa
   slike, a hod u stranu ne pravi pouzdano. Lik koji treba da ide duž zida stoji na slici
   **telom i stopalima okrenut niz stazu**, i to `FACING` kaže izričito (`his body and both feet
   pointed along the path toward the ledge`). Kamera tada gleda duž zida (lik s leđa ide od
   kamere) ili je lik u profilu. Lik s leđa okrenut licem ka zidu ide samo uz zid.
6. **Hod po tlu je izgovoren, penjanje se piše samo kad je stvarno.** Hod: `walks along the level
   path`, `both moccasins landing flat on the packed earth with every step`, a zid je `upright at
   his right side an arm's length away`. Penjanje (`climb`, `clamber`, `scramble`, `from boulder to
   boulder`, ruka na steni) ide samo kad lik zaista treba da se penje. Tada se imenuju čime se drži,
   po čemu ide i dokle: `grips the rope with both hands and pulls himself up the ladder rung by rung
   toward the hatch at the upper edge`. Vertikalni glagol uz horizontalan pravac (`climbs along`,
   `climbs across`) je uvek greška; R10 ga meri.
7. **Podloga je nacrtana u slici, ne samo pomenuta u animaciji.** Lock sa „steep slope of
   boulders" vuče lik na kamenje (43: na jednoj slici stoji na krovu pećine). `SETTING` i
   `FRAME LAYOUT` imenuju podlogu po kojoj lik ide i njen odnos prema cilju (`a level footpath of
   packed earth … the ledge, its floor level with the path`). `NOT IN FRAME` dobija ono što bi mu
   se isprečilo (`any boulder on the path`).
8. **Kamera ne otkriva teren koji slika ne pokazuje kad je geometrija poenta** (litica, ispust,
   staza, stepenište, zid). Tada je `CAMERA: locked on …`. Push ili track preko kamenja tera model
   da dopisuje novo kamenje, nove pećine i nove ivice.
9. **Glagol iz naracije nije glagol prompta.** „The animals piled up until they **reached** his
   hiding place": `reached` u promptu znači da životinje prilaze mladiću. Naracija se prevodi u
   fizički uzrok i vidljivo stanje: `the top of the heap is level with the mouth of the ledge, an
   arm's length from his feet`.

**Rečnik**: šta hoćeš da se vidi, šta model čuje, šta pišeš.

| Hoćeš da se vidi | Ne piši (model čuje) | Piši |
|---|---|---|
| gomila tela raste | `the heap rises`, `shifts`, `climbs`, `grows` bez uzroka (životinje ustaju i hodaju) | `a dark bison drops from the top edge of the opening and lands on top of the heap; the top of the heap is higher after each landing` |
| gomila stiže do lika | `the animals reach him`, `come up to the ledge` (prilaze mu) | `the top of the heap is level with the mouth of the ledge, an arm's length from his feet` |
| mrtvo telo | `lies still`, `motionless` (zamrzava klip), `dead` (filter), `lying with its head up` (odmara se, pa ustaje) | `lies limp on its side, legs folded, head hanging down in the dust` |
| telo pada | `the bison jumps`, `leaps` (živa odluka) | `pitches forward over the edge and drops out of the frame below the lip, its legs trailing` |
| lik ide duž zida ili litice | `climbs on along the foot of the cliff`, `from boulder to boulder`, `hand touching the stone` (penje se uz zid) | `walks along the level path at the foot of the vertical face, both feet landing flat on the ground with every step` |
| lik se zaista penje | `climbs up` (bez hvata i cilja) | `grips the rope with both hands and pulls himself up the ladder rung by rung toward the hatch at the upper edge` |
| lik ustaje | `rises` (lebdi, uzdiže se) | `pushes himself up onto his feet, both hands on his knees` |
| predmet se diže | `the bowl rises` (sam od sebe) | `the old woman lifts the bowl from her lap with both hands` |
| predmet se pomera | `the cart moves forward` (bez sile) | `the ox leans into the yoke and drags the cart forward` |
| svetlo i senka napreduju | `the light changes` (stanje) | `the band of gold light narrows from below`, `the light slides up the wall` |
| dim, para, iskre | ovde je `rises` u redu: nema živog čitanja | `smoke rises from the fire and drifts toward the right` |

Provera pre upisa: za svaki glagol u prorezima pitaj **„šta bi ovo značilo da ga čita neko ko
vidi samo sliku i ovu rečenicu?"** Ako je odgovor „životinja ustaje", „lik se penje uz zid"
ili „nešto ulazi u kadar bez razloga", glagol se menja po rečniku. Važi i kad je shot prošao Flow
filter: 43 i 44 su prošli, a pričali su pogrešnu priču.

### Dužina generisanja (Omni 1.2)

`gen_len` je **najmanja cela sekunda 3–15 koja pokriva `use_len`** (4.62s → 5s). Svaka sekunda
viška je 3 kredita bačena na deo koji montaža odseca; R8 to javlja. Do 10s je cena ravna
(3 kr/s), pa kratak klip nije skuplji po sekundi, i zato se dužina bira prema kadru, ne prema ceni.

**Iznad 10s je svaka sekunda duplo skuplja (6 kr), i takav klip je izuzetak.** Klip od 15s košta
60, koliko dva od 10s. Piši ga samo kad je kadar **jedan neprekinut pokret** koji bi rez pokvario
(dug hod kroz grad, spora panorama, jedna radnja bez prekida). Teži je i za animaciju: što je klip
duži, to je veća šansa da model zamrzne kraj, pa prorezi moraju da nose pokret baš do poslednje
sekunde. Kad se kadar može podeliti na dva klipa od ≤10s a da rez bude na mestu gde se ionako
menja radnja, podeli se. R8 uz klip preko 10s ispisuje i cenu iste dužine u dva klipa.

### Loše i dobro — isti kadar

Crkva na trgu i narod ispred nje; `use_len` 7.2s, generiše se 8s.

**Loše — 70 reči.** Ovakav prompt daje klip koji se zamrzne posle pete sekunde:

```
MOTION BUDGET: key motion completes within 7.2s; hold to the end of an 8s generation.
0–2s: the crowd moves.
2–5s: they walk into the church; the light slowly changes.
5–7.2s: the scene stays the same, nothing moves.
CAMERA: locked, no movement.
ENVIRONMENT: a light breeze.
PRESERVE: same characters, clothing, props, architecture, palette and composition as the source image.
FORBID: cuts, scene changes, new characters, on-screen text, camera teleports, style shifts.
```

Tri greške: prorezi od 4–10 reči ne kažu ko se kreće, kako ni kuda; `5–7.2s:` propisuje mirovanje
pa ga model i daje, a sekunde 7.2–8 nemaju nijedan opis; `hold to the end` u prvom redu je isto
naređenje drugim rečima.

**Dobro — 205 reči.** Svaka sekunda ima radnju, poslednja kao i prva:

```
MOTION BUDGET: key action lands by 7.2s; everything keeps moving at the same natural pace through the end of the 8s generation.
0–1s: the crowd in the square starts toward the church at once; a woman in a red shawl lifts her child onto her hip.
1–3s: the crowd flows up the stone steps toward the open doors at frame center, shoulders jostling; pigeons burst off the steps toward the upper-right corner.
3–5s: the first villagers pass through the arched doorway into the candlelit interior as the rest keep climbing; the bell above the doors starts to swing and toll.
5–7s: the last of the crowd squeezes inside; the light on the facade slides from gold to deep orange and long shadows stretch across the emptying steps.
7–8s: an old man hurries up the last steps holding his hat and slips in as the heavy doors begin to swing shut; dusk deepens over the tower.
CAMERA: one continuous slow push toward the church doors for the full 8 seconds.
ENVIRONMENT: dust drifts in the low sunlight; swallows cross the sky.
PRESERVE: same characters, clothing, props, architecture, palette and composition as the source image.
FORBID: cuts, scene changes, new characters, on-screen text, camera teleports, style shifts.
```

### Primer — 202 reči, prolazi P2, S1, S3, T4

```
MOTION BUDGET: key action lands by 6.5s; everything keeps moving at the same natural pace through the end of the 8s generation.
0–1s: Hanno presses the bronze stylus into the wax and drags it down in one short, firm stroke; a curl of wax lifts off the tip.
1–3s: he raises the tablet toward the light and runs his thumb down the marks, lips moving as he counts; the nearest dockhand shoulders a crate and walks in from the right edge.
3–5s: Hanno nods once and turns the tablet against his chest; the dockhand crosses between him and the moored hull, the crate swaying.
5–6.5s: he tucks the tablet under his left arm and walks toward screen-left along the quay, his tunic swinging with each stride.
6.5–8s: he keeps walking at the same pace as the dockhand drops the crate onto a stack and the planks jolt.
CAMERA: one continuous slow push toward Hanno for the full 8 seconds.
ENVIRONMENT: haze drifts over the water; a mooring rope sways against the quay; small waves slap the stones.
PRESERVE: same characters, clothing, props, architecture, palette and composition as the source image.
FORBID: cuts, scene changes, new characters, on-screen text, camera teleports, style shifts.
```

Primetićeš da lik ovde nije ponovo opisan. To je namerno: identitet se uspostavlja u slici, a
`locked_description` bi na svakom shotu sa dva lika pojeo trećinu P2 budžeta. `PRESERVE` linija je
njegova zamena (`schemas.md` §0.7). Rez je na 6.5s, a prorez `6.5–8s:` i dalje opisuje hod — to je
pravilo 1 na delu.

---

## Kontrolna lista pre upisa u `storyboard.json`

1. Prebroj obe dužine kanonskim brojačem, ne na oko — 90–160 i 60–600 (60–900 kad je `gen_len` preko 10s).
2. Pet naziva blokova stoji u image promptu, verzalom i sa dvotačkom.
3. Nijedna zabranjena prostorna fraza (lista A u `camera-language.md`).
4. Nijedna od pet reči koje impliciraju rez, u animation promptu.
5. `locked_description` svakog lika iz `shot.characters[]` stoji doslovno u image promptu.
   `ACTION` je početni frejm, ne sredina scene (`node tools/flow-risk.mjs` to meri).
6. Prorezi animation prompta idu do `gen_len`, svaki nosi najmanje dve rečenice pokreta, i nijedan ne
   propisuje mirovanje („Pravila proreza").
7. Svaki glagol pokreta ima nosioca, silu i podlogu; neživo i mrtvo dobija samo glagole
   gravitacije i spoljne sile, rast ima uzrok u kadru, a lik ide kuda su mu okrenuti telo i
   stopala („Glagol pokreta", R10).
8. Dva lika koji se gledaju stoje na istoj dubini (kamera uz bočni zid, obe strane cele i iste
   veličine na jednoj liniji poda, profil, niko blizu kamere) ili je kadar preko ramena, sa bližim
   viđenim otpozadi; nikad `near-camera` ka nekome `medium` na drugoj strani (`camera-language.md`,
   tvrdo pravilo 4, R11).

---

# Shema 2 — image template sa hijerarhijom vizuelne težine

> Sve iznad opisuje **shemu 1** i važi za epizode koje nose `schema_version: 1`. Linter bira
> pravila po tom broju, pa postojeće epizode ostaju validne bez prepravke. Nove epizode se pišu
> po ovom odeljku. Obrazloženje promene je u `schemas.md` §3.3.1.

Tri stvari se menjaju: plafon je **90–1200 reči** (R5 javlja ispod 360), uvode se blokovi
`SCALE` i `DETAIL`, i redosled blokova prestaje da bude preporuka — **`SUBJECT` i `SCALE` idu pre
kamera-blokova**, jer je to jedino mesto na kome front-loading nešto znači.

Plafon je 2026-10-10 udvostručen (bio je 90–360, meki cilj 180–260) da bi kadar bio **opisan**,
ne da bi se ponavljao. Dodatne reči idu u blokove koji nose sadržaj slike: `ACTION` (šta tačno
radi svaka figura, kojom rukom, sa kojim predmetom), `SETTING` (materijali, istrošenost, šta stoji
gde), `LIGHT` (izvor, smer, boja, šta je osvetljeno a šta u senci) i `DETAIL`. Kamera-blokovi
ostaju kratki i tačni, a lockovi se kopiraju, ne prepričavaju.

```
STYLE:            <kanonski string iz style-string.md, doslovno>
SUBJECT:          <PRIMARY lock — characters[0], locked_description doslovno>
SCALE:            <3–4 tvrdnje o veličini; obavezan kad je entitet scale_critical>
SUBJECT 2:        <SECONDARY lock, ako postoji; najviše dva>
ACTION:           <početni frejm: poza neposredno PRE ključne radnje — vidi „Početni frejm, ne sredina scene">
SETTING:          <mesto, period, materijali>
CAMERA:           <gde kamera stoji | eye/low/high/overhead | wide/medium/close>
FRAME LAYOUT:     <šta je na kojoj trećini ekrana, sa near-camera / far parovima>
FACING:           <koju stranu tela vidimo, gde ko gleda>
SCREEN DIRECTION: <kretanje preko kadra — nikad negacija, vidi listu D>
LIGHT:            <izvor, doba dana, tvrdoća senke>
PALETTE:          <tri do četiri boje, ne više>
DETAIL:           <gustina koju ova veličina kadra uopšte može da pokaže — style-string.md>
NOT IN FRAME:     <šta je namerno isključeno>
```

**S2 na shemi 2** traži sedam naziva: pet kamera-blokova plus `SUBJECT` i `DETAIL`. `SCALE` je
uslovan i nosi ga **S4**. `SUBJECT` mora da sadrži PRIMARY lock doslovno — **S5**; C1 bi ga našao
bilo gde u promptu, pa bi lock zaključan u `SETTING` liniji prošao, a upravo to se dogodilo u prvoj
epizodi na tri shota.

## `SCALE` — zašto se ista stvar tvrdi četiri puta

Ovo je jedini blok u kome je ponavljanje **namerno i obavezno**. Difuzioni model raspoređuje težinu
po učestalosti i poziciji, ne po tome koliko je rečenica elegantna. Jedna precizna tvrdnja o veličini
na 40. reči prompta gubi od pet raspoređenih tvrdnji.

- **Loše (jedna tvrdnja, i to unutar locka):** `…always drawn larger than the gods around him`
- **Dobro:** `SCALE: Fenrir is monumental, drawn far larger than any figure near him; his shoulder rises above the gods' heads; the gods read as small dark shapes beside his ribs; strong size contrast carries the frame.`

Odnos prema drugim likovima ide **ovde**, nikad u `locked_description` — inače prompt tvrdi odnos
prema bogovima u kadru iz kog ih `NOT IN FRAME` izbacuje.

**R4 izuzima `SCALE` i `DETAIL`** iz provere ponavljanja n-grama, iz istog razloga iz kog izuzima
style string i `locked_description`: to su blokovi čiji je posao da se ponavljaju.

## `visual_priority` se ne upisuje u prompt

Rangirana lista od 3 do 5 stavki živi u `storyboard.json` i služi da se PRIMARY lock može mašinski
proveriti (S5). U prompt **ne ide**: model ne čita meta-instrukcije o važnosti, pa bi lista trošila
30-ak reči ne menjajući sliku. Prioritet se modelu saopštava pozicijom i učestalošću — dakle
`SUBJECT` blokom, `SCALE` blokom i redosledom — a ne tako što mu se napiše da je nešto prioritet.

## Primer — shot sa dva locka, PRIMARY je lik a ne rekvizit

```
STYLE: detailed hand-drawn 2D historical animation illustration, clean dark outlines, expressive stylized characters, layered environments, 16:9.
SUBJECT: Fenrir, a colossal grey-black wolf with a lean muscular frame, amber eyes, coarse shaggy fur along the shoulders, scarred muzzle and heavy jaws.
SCALE: Fenrir is monumental, drawn far larger than any figure near him; his shoulder rises above the gods' heads; the gods read as small dark shapes beside his ribs; strong size contrast carries the frame.
SUBJECT 2: Drómi, a massive black iron chain with links twice the thickness of ordinary forgework, riveted bands and reinforced collars, oily dark sheen, with the mass to sag under its own weight.
ACTION: he stands braced against the collar as four gods take hold of the slack.
SETTING: black rock, standing water, cold northern shore.
CAMERA: camera stands twelve paces off on the rock, low, wide.
FRAME LAYOUT: center — the wolf, near-camera and large; left third — the gods, small; right third — a ridge, far and hazy.
FACING: we see the wolf's flank and head three-quarter on, eyes toward screen-left; the gods stand half-turned from camera.
SCREEN DIRECTION: the gods haul from center toward the left edge; loose grit skitters toward camera.
LIGHT: hard storm light under a black sky, one break of pale light on the wet flank.
PALETTE: oiled black, storm slate, cold white.
DETAIL: coarse individual fur strands catch the light, hammer marks and rivet seams read on every link.
NOT IN FRAME: the far mountains, the ribbon.
```

Isti kadar je na shemi 1 bio nemoguć: lock je morao da bira između vuka i lanca, izabrao je lanac,
i vuk — `center, near-camera and large` — dobijao je četiri reči.

## End kartica — poslednji shot, nad `## OUTRO`

Shot koji stoji nad outro delom narracije („…leave a like and subscribe to Animated Tales. Until
next time.") **nije običan kadar nego end kartica**: slika sa naslovom epizode i SUBSCRIBE
dugmetom, koja postaje `endcard_file` u montaži. Prompt koji tu napiše `NOT IN FRAME: text`
daje lep kadar bez naslova i dugmeta, i kartica mora da se radi ponovo.

Uzor su postojeće kartice (`greek-gods-part-1`, `antikythera-mechanism`,
`night-when-rome-almost-fell`, `tyr-and-fenrir` — `endKartica.*`). Izgled je isti na svima.

**Kartica je rekapitulacija cele priče, ne poslednja scena.** Piše se iz cele `script.md`, ne
iz outro rečenice ni iz poslednjeg beata. Prva verzija za `heavenly-horses` je nacrtala samo kraj
(konj galopira kući) i korisnik ju je vratio: dobra slika, ali ne priča. Pre pisanja izvuci iz
skripte po jedno za svaku ulogu:

| Uloga | heavenly-horses |
|---|---|
| ko pokreće priču | car Wu |
| šta je predmet želje ili sukoba | nebeski konj |
| ključni rekvizit ili početak | zlatni konj i zlato koje je ponuđeno |
| druga strana / cilj na karti | Dajuan pod planinama, reka uz zidine |
| put ili sukob između njih | vojska sa volovima i kamilama kroz pustinju, od Žadne kapije |

Kompozicija je filmski poster:

- **dva velika lika na ivicama**, near-camera i sečena grudima ili ivicom kadra, po osi ekrana
  epizode (strane sukoba ostaju gde su bile ceo film);
- **cela geografija priče u sredini**, daleko i sitno — polazište na jednoj strani, cilj na
  drugoj, put i vojska između;
- **simboli priče u prvom planu** uz donju ivicu (zlatnici, oružje, mapa, polomljeni predmet);
- `SHOT:` linija na početku jednom rečenicom kaže da je ovo poster cele priče i nabroji uloge.
Uz to:

- **`TITLE:` blok** — naslov iz `episode.json` → `title`, verzalom i pod navodnicima, preko
  gornje trećine, u slovima koja nose materijal priče (bronza, drvo sa runama, kamen, lak);
  ispod njega tanka ornamentna linija i **jedna kraća linija o priči**, 3–6 reči, iz skripte.
- **`BUTTON:` blok** — uvek isto dugme: `at the exact center of the frame, a red rounded
  pill-shaped button with a thin gold rim, "SUBSCRIBE" in bold cream capitals, a small gold
  diamond on each side.`
- `FRAME LAYOUT` imenuje `upper third` za naslov, `center` za dugme, i po jednu trećinu za
  svaki veliki lik, tako da im glave ostaju slobodne od naslova i dugmeta.
- `DETAIL` traži čitka slova (`crisp lettering with every letter spelled right`), a
  `NOT IN FRAME` zabranjuje **ostali** tekst (`logos, any other words or letters`), ne tekst
  uopšte.
- `still_motion: hold`, `tags.camera_motion: locked`, `tags.location: end-card`.

**Plafon je 1200** (`LIMITS.endCardWords`, P1 na poslednjem shotu; R5 ga ne meri), od 2026-12-03 isti kao za običan shot.
Uveden je kao 600 dok je obični plafon bio 360 — tri locka (~130 reči) + `TITLE` + `BUTTON` (~70)
+ raspored po trećinama nisu stajali u 360, a skraćivanje bi izbacilo baš uloge koje karticu čine
rekapitulacijom — i udvostručen je zajedno sa ostalim plafonima 2026-10-10. Glavni likovi i ključni rekvizit idu kao
lockovi (najviše tri); mesta u dubini idu kratkim opisom u `FRAME LAYOUT`. Primer:
`heavenly-horses`, shot 51 (562 reči).

## Kontrolna lista pre upisa (shema 2)

1. Prebroj obe dužine kanonskim brojačem: **90–1200** i **60–600** (60–900 za
   `gen_len` preko 10s; R5 javlja ispod 360, 150, odnosno 200). Cilj je pokrivenost, ne broj.
1a. Nijedan `or`, `either` ni kosa crta (R9), ni neodređena reč koja se može odrediti
   („Jednoznačan prompt" na vrhu).
2. Sedam naziva blokova stoji u image promptu, plus `SCALE` kad je entitet `scale_critical`.
3. `characters[0]` je vizuelni subjekt kadra i njegov lock stoji **u `SUBJECT` bloku**.
4. `visual_priority` ima 3–5 stavki i `[0]` imenuje PRIMARY lock.
5. Nijedna zabranjena prostorna fraza (lista A), nijedna prazna `SCREEN DIRECTION` (lista D).
6. Nijedna od pet reči koje impliciraju rez, u animation promptu.
7. `locked_description` nosi identitet — ako u njemu piše poza, greška je u `episode.json`.
   `ACTION` je početni frejm (nema leta, kontakta ni ishoda), `node tools/flow-risk.mjs` ne javlja rizik.
8. Animation prompt po „Pravilima proreza": prorezi do `gen_len`, nijedan duži od 2.5s, svaki sa
   najmanje dve rečenice pokreta, poslednji nastavlja radnju — nigde `hold`, `still`, `settles`, `freezes`.
9. Glagol pokreta po „Glagolu pokreta": nosilac, sila i podloga u svakoj rečenici; gomila i telo
   samo `falls`, `drops`, `lands`, `slides down`, `is dragged`, nikad `rises`, `climbs`, `shifts`,
   `walks`, `reaches` (R10); rast ima uzrok u kadru; mrtvo telo je mlitavo već na slici; lik ide
   kuda su mu okrenuti telo i stopala, po podlozi koja je nacrtana; kamera `locked` kad je
   geometrija poenta.
10. Kadar sa strane po „Pogled stiže do onoga koga gleda" (`camera-language.md`, tvrdo pravilo 4):
   ista dubina iz profila (kamera uz bočni zid, `the same size as`, jedna linija poda, zadnji zid
   paralelan kadru, `nobody near-camera`) ili preko ramena sa bližim `from behind` (R11).
