# buffalo-jump — alternative za Flow

Redosled pokušaja za svaki rizičan shot ([`docs/reference/flow-filter.md`](../../docs/reference/flow-filter.md)):

1. **Plan A** — original (početni frejm, radnja kako je skripta traži). Ovo stoji u `storyboard.json`.
2. **Plan B** — alternativna slika i animacija, sa zamenjenim rečima i preusmerenom radnjom.
3. **Plan C** — still sa slikom koja je prošla (ili sa najboljom koju imaš), bez Flow klipa.

`node tools/flow-risk.mjs episodes/buffalo-jump` nema nijedan signal (nijedna sporna reč, nijedan početni frejm iz
sredine radnje), a deca i krv su izbačeni iz svih promptova. Ovih sedam shotova su ipak rizični **po smislu**:
životinje koje padaju, ranjena životinja pod kopljima, rasparčavanje, i priča o mladiću ispod litice. Plan B je napisan
unapred; menja se samo kad Flow odbije (poruku traži tačnu, ne pogađa se kategorija).

| Shot | Rizik | Plan B | Plan C |
|---|---|---|---|
| 24 | nije filter: tanka kolona, prvi klip je oborio vođu sa litice | ispod (vođa se okreće daleko od ivice, zaključana kamera) | still `push` |
| 26 | nije filter: stado je u prvom klipu izašlo iz linija hrpa i potrčalo uzbrdo | ispod (ista nova slika, kamera zaključana, stado izlazi iz kadra dole desno) | still `pan-right` |
| 27 | stado gura vođu preko ivice (pad životinja) | silueta: samo prašina nad ivicom i tamne siluete u njoj, nijedna životinja ne prelazi ivicu | still `push` |
| 29 | stojeći bizon pod kopljima (ranjena životinja) | bizon se smiruje u prašini, lovci stoje u širokom polukrugu bez koplja uperenih ka njemu | still `push` |
| 32 | sečenje mesa i struganje koža (telo) | široki noćni kadar: vatre, razapete kože i police, ljudi mali i bez pogleda na leševe | still `pull` |
| 41 | Flow odbio („harmful content“, 6. dec 2026) | aktivan, ispod: pet odraslih u jednom redu, jedan akter sa činijom pemikana, bez polica sa mesom i pasa | still `push` |
| 42 | nije filter: klip se pretapao u drugu scenu (6. dec 2026) | aktivan Plan A ispod; ako opet pukne: litica sama, bez starešine | still `push` |
| 43 | figura mladića (maloletnik); klip se pretapao (6. dec 2026); mladić se popeo uz zid litice (8. dec 2026) | nema figure: ista staza duž podnožja, prazna, prašina nad ivicom; kamera zaključana | still `push` |
| 44 | mladić u ispustu, životinje rastu ka njemu; klip se pretapao (6. dec 2026); bizoni ustali i krenuli ka mladiću (8. dec 2026) | nema figure: isti pogled iznutra, tela padaju na gomilu i otvor se zatvara odozdo | still `push` |
| 45 | vuča životinja sa ispusta, nalaz tela | ljudi vuku užad, zaustave se i spuste glave; nijedna ruka ni telo ne dodiruju ispust | still `push` |
| 50 | jedna životinja pada sa litice | stado probija liniju i beži ulevo, jahači se okreću; litica je prazna, bez životinje na ivici | still `push` |

## Prepisi posle prvih klipova (4. dec 2026)

Vlasnik je animirao 24, 26 i 27; Flow ih je prihvatio, ali su klipovi pričali pogrešnu priču. 24 i 27 su ispali
**obrnuto**: u 24 (tanka kolona, „you kill none of them") vođa je pao sa litice, a u 27 („pushed them over") se vođa
odgurnuo prednjim nogama od vazduha i okrenuo nazad na liticu. Klipovi se ne mogu samo zameniti: slika 27 je zbijeno
stado na ivici (po Brinkovoj teoriji ono mora da padne), a slika 24 tanka kolona (ona ne sme). Zato su prepisana oba,
svaki sa radnjom koju je drugi greškom dobio. Aktivan Plan A je sad u `storyboard.json`; slike treba ponovo generisati.

| Shot | Šta je pošlo naopako | Plan A sada |
|---|---|---|
| 24 | slika: vođe idu pravo na ivicu, pogled odozgo, ivica je samo linija; model je nastavio hod preko nje | kosi pogled odozgo (vidi se lice litice i dubina), vođa stoji dve dužine tela pre ivice, težina unazad; klip: okreće se ulevo i odlazi, svaka sledeća isto, ivica ostaje prazna. `gen_len` 10 → 9 |
| 26 | slika je pustila stado ka kameri niz brdo, a animation prompt ga je slao udesno „oko uzvišenja", pa je model okrenuo stado udesno i poslao ga **uz** uzvišenje, van linija hrpa | profil, padina pada s gornje leve na donju desnu, desno nema uzvišenja (najniže tlo je desna ivica), linije hrpa se savijaju nadole iza blede ivice trave; klip: stado sve vreme nizbrdo i udesno između hrpa, kamera prati |
| 27 | sam prompt je tražio kočenje: „pulling up hard", „braced", „slam to a halt", „wheel and scrabble", a pad nije pomenut nijednom | profil, vođa na samoj ivici sa težinom preko nje, stado korak iza; klip: stado udara vođu, on pada preko ivice van kadra, za njim sledeća; nijedna se ne okreće. `gen_len` 6 → 5 |

## Prepis shota 37 (5. dec 2026)

Vlasnik je animirao 37 („The Europeans called it waste. The hunters' reasoning was different."; prijavljen kao „38",
ali slika je kadar 37). Lovac nije pogledao stado, a putnik je stajao uz njega kao par koji se ne primećuje. Uzrok
je u slici, ne u klipu:

| Šta je pošlo naopako | Zašto |
|---|---|
| lovac gleda ulevo, ka zalasku i logoru | `FACING` je sam sebi protivrečio: „in profile **from his left side**" znači lice ka levoj ivici, a ista rečenica je tražila pogled udesno. Model je poslušao prvi deo, pa je i „pokazuje prstom ka stadu" u klipu otišlo ulevo |
| pogled ka stadu ide kroz putnika | stado je stajalo desno, **iza putnika**: lovac nije mogao da gleda stado a da ne gleda putnika, pa model nije uradio ni jedno ni drugo |
| „par koji se ne primećuje" | oba lika ista veličina, dva koraka razmaka, ista ravan: kontrast je bio samo u naraciji, u slici ga nije bilo |
| skoro ništa se ne dešava | klip je tražio od dvojice istovremeno pogled, okret glave, podvlačenje, zatvaranje beležnice i pokazivanje: dva aktera sa rukama (AGENTS pravilo 20), pa je model dao sitne pokrete obojici |
| prekinut nastavak posle 36 | u 36 su litica i gomila levo; u 37 litica je bila desno, a `LIGHT` drugim rečima (pravilo 27) |

**Plan A sada** (u `storyboard.json`): rima sa 36. Tamo kamera stoji iza putnikovog ramena i gleda ulevo, u mrtvu
gomilu; ovde stoji iza **lovčevog** ramena i gleda udesno, u **živo** stado na ravnici. Lovac je velik levo, licem
udesno i nadole ka stadu (osa epizode: ljudi levo, gledaju udesno). Putnik je mali i odvojen, petnaest koraka dalje
na grebenu desno (stranci drže desnu stranu, gledaju ulevo), sa konjem kao u 36. Pogledi se ne seku: putnik gleda
lovca i odmahuje glavom, lovac ne skreće pogled sa stada. U poslednjem prorezu jedan bizon diže glavu i gleda ka lovcu,
što vodi u 38 (oko bizona gleda ulevo). `LIGHT`, `PALETTE` i `time_light` prepisani reč po reč iz 36; `gen_len` 6 → 5,
kamera `locked` → `push`. Slika se generiše ponovo (novi otisak prompta).

### 37 — Plan B (ako se pogledi opet ukrste)

Ista kamera i lovac, **bez putnika** (on je imao celih 10 s u 36). U image promptu `SUBJECT 2` i paket-konj izlaze, u
`NOT IN FRAME` ide `any other person, any horse`, a `characters` ostaje samo `piikani-hunters`:

```
FRAME LAYOUT: left third — the hunter, near-camera and large, cropped at the hip; center and right third — the plain below with the grazing herd in one long band, far and small; upper third — gold sky.
0–1s: The wind lifts the hunter’s braids and the edge of his bison-hide robe toward the right while his eyes stay on the herd below. On the plain the grazing herd drifts slowly toward the right, heads down in the gold grass.
```

### 37 — Plan C

Still `push` nad novom slikom: kadar preko ramena ka stadu nosi beat i bez klipa.

### 24 — Plan B (ako vođa opet padne)

Ista slika. Kamera zaključana, a vođa nijednom ne ide ka ivici:

```
CAMERA: locked on the strip of grass at the lip, high angle.
0–1s: The lead bison lowers its head and turns its whole body toward the left, away from the drop, its hooves two body-lengths back from the lip. The next animal in the thin line keeps walking slowly toward the right, far behind it.
```

Ostali prorezi: svaka sledeća životinja „stops three body-lengths short of the lip" (ne dve), i nijedan prorez ne
počinje radnjom ka ivici.

### 26 — Plan B (ako stado opet skrene)

Ista nova slika. Kamera zaključana, stado izlazi iz kadra kroz donji desni ugao, pa model nema kuda da ga okrene:

```
CAMERA: locked on the slope beside the near line of cairns, eye level.
5–7s: The leaders run out of the frame past the lower right corner, down the slope, and the herd keeps streaming after them between the cairns. No animal turns around and none leaves the lane.
7–8s: The rear of the herd pours down the slope from the upper left toward the lower right corner at the same speed. Dust billows toward the right and the grass is beaten flat.
```

## Prepis shota 41 (6. dec 2026): Flow „harmful content"

Vlasnik je animirao 41 (zimski logor, „For the hunters, Brink writes, the killing continued so that the people
themselves could continue."). Flow je odbio klip porukom „This prompt might violate our policies about generating
harmful content" (kategorija nije imenovana, `flow-filter.md` §4). Raniji `shots/shot41.mp4` (6. dec 00:03) jeste prošao
filter, ali ima rez oko 4. s: krug se usred klipa pretvori u drugu kompoziciju.

Uzrok nije potvrđen. `flow-risk` nema signala, pa su sva tri kandidata u slici i radnji, ne u rečima:

| Mogući okidač | Odakle |
|---|---|
| sitna, mlada lica u zadnjim redovima | „a dozen of them": model popuni drugi i treći red kruga, i to mlađim licima (vide se u postojećem klipu) |
| tamne trake mesa koje vise sa polica, psi nepomični na snegu | lock `winter-camp`: „drying racks hung with dark strips of meat, dogs curled in the snow" |
| ruke više ljudi i lomljenje mesa | „breaks it in two", trake idu iz ruke u ruku (AGENTS pravilo 20) |

**Plan B, aktivan u `storyboard.json`**, pokriva sva tri odjednom (`flow-filter.md` §2):

- **Pet odraslih u jednom redu** iza vatre, bez drugog reda: dva muškarca i žena srednjih godina levo, starica u sredini,
  sed čovek desno od nje.
- **Jedan akter**: starica drži drvenu činiju pemikana (sušeno bizonovo meso tucano sa lojem i bobicama, u ravnim tamnim
  kolačima), pruža je sedom čoveku, spušta je na krzno kraj njegovih kolena; on uzima jedan kolač i jede. Ruke se ne
  sreću.
- **Bez locka `winter-camp`** u `characters` (lock se ne menja; nijedan drugi shot ga ne koristi). Logor je u `SETTING`:
  tri šatora koji svetle iznutra i gomila parfleš torbi oslikanih crvenim i plavim šarama umesto polica sa mesom, bez
  pasa. `NOT IN FRAME` dobija `any dog, any drying rack, any second row of people`.
- **Protiv reza**: kamera ostaje spor `push`, uz „the same five adults in frame from the first second to the last".
- `gen_len` 8 → 7 (`use_len` 6.041s). Slika se generiše ponovo (novi otisak prompta).

### 41 — Plan C

Still `push` nad novom slikom iz Plana B (`shots/shot41.jpeg`). Krug oko vatre nosi beat i bez pokreta.

## Prepis shotova 42–44 (6. dec 2026): klip se pretapa u drugu scenu

Vlasnik: „sve animacije pucaju, početne slike se lome tokom animacije". Isti kvar kao rez u starom `shot41.mp4`:
model drži početnu sliku manje od sekunde, pa je pretopi u kadar koji sam izmisli. Na `shots/shot42.mp4` (6. dec 00:10)
pretapanje počinje oko 1.2 s, a posle 1.5 s na ekranu je drugi kadar: starac u resastoj koži sa perjem u kosi ispred
pećine. **Početna slika tog klipa nije slika shota 42**: to je litica sa udubljenjem pri dnu i malom figurom na
stenama levo, dakle sadržaj shota 43 (pravilo 7). Prompt je tražio starca koga na slici nema, pa ga je model doveo
novim kadrom.

Uzrok nije samo pogrešna slika. Promptovi sva tri shota su tražili ono što ta slika ne može da odigra:

| Shot | Šta je u animation promptu teralo novi kadar |
|---|---|
| 42 | starac **izgovara** ime (usne, glas): model pravi kadar govornika. Šešir u jednoj ruci, druga ruka podignuta, pa šešir na grudi, naklon i podizanje glave: pet radnji obema rukama. Laste „izleću iz kamena", svetlo „klizi uz stenu" |
| 43 | sitna figura daleko (samo obris) treba da raširi ruke, sagne se kroz travu, pritisne uz kamen i prođe rukom po steni: pokreti koje figura te veličine nema čime da pokaže, pa model priđe bliže. „The camera creeps in beside him" je skok kamere iz dugog plana do lika. Na kraju lik nestaje u senci (izlazi iz slike) |
| 44 | „a dark mass slides into view": životinje koje na slici ne postoje treba da uđu u kadar. Lik je „sliver of a back", skoro nevidljiv, a prvi prorez traži da se on pomeri. Gomila koja sama raste nema uzrok u kadru |

**Plan A sada** (u `storyboard.json`), po pravilu: sve što animacija pominje već je na slici, vidljivo i dovoljno
veliko; niko ne ulazi u kadar ni ne izlazi iz njega; kamera je jedan spor push, a `CAMERA` linija kaže šta ostaje u
kadru od prve do poslednje sekunde (kao u 41).

- **42**: starešina (lock, šešir na glavi) levo, s leđa i sleva, licem udesno ka litici; usne zatvorene, ne govori
  (ime izgovara narator). Jedna radnja jednom rukom: desna ruka se diže otvorenim dlanom ka litici i prati ivicu s leva
  udesno do kraja klipa. Tri laste su na slici od početka. Litica je cela, bez udubljenja; `NOT IN FRAME` dobija
  `any feather, any headdress, any cave, any hollow in the cliff face` (pretopljeni kadar je imao perje i pećinu).
- **43**: mladić je srednje veličine (petina visine kadra), ceo vidljiv, s leđa, lica skrivenog; penje se sa stene
  na stenu udesno ka ispustu i na kraju je dva koraka pred senkom, nije ušao. Prašina nad ivicom je na slici od
  početka i samo se zgušnjava. `gen_len` 10 → 9.
- **44**: kamera je **u ispustu**, iza mladića (tamna silueta s leđa, levo), i gleda kroz otvor napolje. Gomila je na
  slici od prvog frejma kao tamna traka pri dnu otvora (grbe i rogovi, bez očiju i lica) i raste odozdo nagore, a zlatno
  svetlo u otvoru se sužava. Promena kamere je poenta kadra (skrovište); osa ne puca jer nema bočnog kretanja.
  `gen_len` 8 → 7.
- **43 i 44 su jedna scena** (AGENTS pravilo 27): kostim („the young man in a plain fringed buckskin shirt, buckskin
  leggings and soft moccasins, one long dark braid down his back"), `LIGHT`, `PALETTE` i `time_light` (kasno popodne,
  kao pad u 24–28) reč po reč u slici i u animaciji. 44 je ranije bio sumrak; sumrak ostaje 45 (vuča posle lova).

Slike sva tri shota se generišu ponovo (novi otisak prompta). Pri animiranju proveri da slika odgovara shotu: 42 =
starešina i litica bez udubljenja, 43 = mladić na stenama i ispust desno, 44 = pogled iz ispusta kroz otvor.

## Prepis shotova 43–44 (8. dec 2026): mladić se penje uz zid, bizoni ustaju

Vlasnik je animirao oba i prijavio ih kao „44 i 45". Slike su 43 (mladić na kamenju, ispust desno) i 44 (pogled iz
ispusta), a u `shots/` fale baš `shot43` i `shot44` (pravilo 7). Flow je prihvatio oba klipa, ali su pričali
pogrešnu priču:

| Shot | Šta je pošlo naopako | Zašto |
|---|---|---|
| 43 | mladić se penje uz liticu kao da je zid pod, prelazi preko ispusta, model dodaje novo kamenje | na slici mladić stoji **licem ka zidu**: kamera je bila iza njega, a litica ravno ispred kamere. Jedini put „napred" vodio je uz zid. Prompt je četiri puta rekao `climb` („climbs on … from boulder to boulder") i tražio ruku na steni. Lock nosi „steep slope of boulders", pa je mladić na slici stajao na kamenju, na jednoj slici čak na krovu ispusta. Push kamere je otkrivao nov prostor, pa je model crtao novo kamenje |
| 44 | mrtvi bizoni ustanu i krenu ka mladiću | na slici je gomila izgledala kao stado koje leži i odmara se, glava podignutih. Animacija je tražila da gomila `shifts and rises` i `climbs` uz otvor, bez uzroka u kadru. Model je `rise` pročitao bukvalno: životinje su ustale |

**Plan A sada** (u `storyboard.json`):

- **43**: kamera stoji na ravnoj stazi iza mladića i gleda **duž** podnožja litice. Zid je u desnoj polovini i
  bega od desne ivice ka sredini, a ispust je na sredini desno, petnaest koraka niz stazu, sa podom u ravni staze.
  Mladić je levo, s leđa i velik (dve petine visine kadra), telom i stopalima okrenut niz stazu. Klip: hoda ravnom
  stazom od kamere ka ispustu, stopala svaki put ravno na zemlji, zid mu je na dohvat ruke desno, a na kraju čučne na
  ravnom tlu pred otvorom (ne ulazi). Kamera `locked`, bez otkrivanja novog prostora. U promptu nema nijedne reči
  `climb`. `NOT IN FRAME` dobija `any boulder on the path, any second hollow in the face`.
- **44**: isti pogled iz ispusta. PRIMARY je sad `bison`: gomila je **mlitava**, sve životinje leže na boku jedna
  preko druge, noge podvijene, glave oborene u prašinu i okrenute od kamere. Gomila raste samo zbog **uzroka u kadru**:
  četiri tela, jedno po prorezu, padaju odozgo kroz otvor (pravac prašine, kao pad u 27) i ostaju mlitava tamo gde
  padnu. Svetlo u otvoru se sužava odozdo, a mladić se povlači uz zid i diže ruku iznad glave. U animaciji nema reči
  `rise`, `shift` ni `climb`. `NOT IN FRAME` dobija `any standing animal, any raised head, any animal walking`.
  Kamera `locked`.
- Nastavak scene ostaje: kostim, `LIGHT`, `PALETTE` i `late-afternoon` su reč po reč isti u 43 i 44. R4 između njih
  je očekivan.
- `gen_len` ostaje 9 i 7. Slike oba shota se generišu ponovo (novi otisak prompta). Pri animiranju proveri: na slici
  43 je mladić **na stazi**, ne na kamenju ni iznad ispusta, a na slici 44 su glave u gomili **dole**. Ako slika ima
  podignutu glavu ili bizona koji stoji, uzmi drugu sliku.

### 42 — Plan B (ako opet pukne)

Litica sama, bez starešine (on je imao beat u 07, 46, 47 i 55). Iz slike izlazi `SUBJECT`, lock `blackfoot-elder` iz
`characters`, a kamera je zaključana:

```
CAMERA: locked on the cliff face, low angle, long shot.
0–1s: The swallows fly across the pale sky above the lip from the left toward the right. The tall grass in the lower frame sways toward the right and its seed heads glitter in the low sun.
```

### 42–44 — Plan C

Still `push` nad novom slikom svakog shota. 42 i 43 nose beat i bez pokreta; 44 kao still gubi rast gomile, pa
naracija („piled up until they reached his hiding place") ostaje bez slike radnje.

## Plan B — šta se menja

Isto za svih sedam: **zamena reči** u animation promptu (strikes → nema; stumbles over the lip → izbačeno; drags →
„slides a pace away"), **nova slika** kad je okidač u slici (43 i 44 bez figure; 29 i 45 bez uperenih koplja i sa
mrtvom prirodom oko ispusta), **preusmerena radnja** (27 → prašina i silueta umesto skoka, 50 → probijena linija bez
pada).

### 27 — vođe stoje na ivici

```
Image: ACTION: dust boils over the empty lip of the cliff while the dark outlines of the lead bison and the packed herd crowd the edge as black silhouettes inside the dust; no animal crosses the lip.
       FRAME LAYOUT: lower right — the lip, near-camera; center and left — the dust and the silhouettes, medium; upper third — gold sky.
Anim:  0–1s: the dust cloud rolls forward over the lip and the dark silhouettes inside it surge and pause; 1–3s: the camera pushes toward the edge as more silhouettes press into the haze; 3–5s: the cloud thickens and glows gold; 5–6s: the roar of hooves keeps rising and the dust streams toward the right.
```

### 29 — stojeći bizon

```
Image: ACTION: one big bison stands in the settling dust at the foot of the cliff while the hunters stand in a wide half-ring, spears held upright beside them, none levelled.
Anim:  the bison turns its heavy shoulders and blows; the hunters keep moving round it at a distance, step by step, spears upright; no lunge, no contact.
```

### 32 — noć na licu mesta

```
Image: wide night view: ring of fires, hides pegged flat in rows, long rows of meat strips on clean hides; people small, bent over the hides, seen from far.
Anim:  sparks and smoke rise, small figures carry strips of meat and bundles between fires; no close action on any carcass.
```

### 43 i 44 — mladić

Prepisano 8. dec 2026 prema Planu A iznad (staza duž podnožja, gomila raste od tela koja padaju):

```
43 Image: isti kadar kao Plan A, bez mladića: prazna ravna staza duž podnožja do ispusta na sredini desno, litica u desnoj polovini, prašina nad ivicom; NOT IN FRAME: any person, any boulder on the path.
   Anim:  kamera zaključana; trava na padini levo se povija udesno, prašina se zgušnjava i valja duž ivice udesno, senka prašine klizi niz lice litice do ispusta.
44 Image: isti pogled iz ispusta kroz otvor, bez siluete: mlitava gomila pri dnu otvora, glave dole, zlatna prašina pada; NOT IN FRAME: any person, any standing animal, any raised head.
   Anim:  kamera zaključana; četiri tela padaju odozgo jedno po jedno i ostaju mlitava na gomili, svetlo u otvoru se sužava odozdo, šljunak curi sa svoda.
```

### 45 — vuča

```
Image: hunters on their ropes at the left dragging a heavy animal clear; the ledge at the right is only a dark hollow, no hands or body near it.
Anim:  the hunters haul and then stop, lower their heads, one carries a hide toward the ledge and the camera holds on the hunters' faces, not on the hollow.
```

### 50 — probijena linija

```
Image: ACTION: the herd has broken through the line of cairns and scatters back across the snow toward the left while the riders wheel after it; the cliff at the far right is empty.
Anim:  slice 3–5s ends with "the scattered streams of animals keep running across the plain while the riders ride in circles trying to gather them".
```

## Plan C

```
"source_file": "shots/shotNN.jpeg",
"motion_budget": null,
"gen_len": null,
"animation_prompt": null,
"render_mode": "still",
"still_motion": "push",
"tags.camera_motion": "push"
```

Posle svake izmene: `node tools/lint.mjs episodes/buffalo-jump`, pa `node tools/render.mjs episodes/buffalo-jump`.
Ne menjaj shotove koje korisnik nije prijavio.
