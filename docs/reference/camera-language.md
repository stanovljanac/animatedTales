# Kamera-jezik — pet obaveznih blokova

Ovaj fajl rešava „Sardis problem": kad se položaj u kadru opiše dubinskim jezikom („vojnici izlaze iz
Sardisa, grad iza njih"), model sam bira redosled dubine i redovno okrene likove leđima kameri ili
zalepi grad preko njih. Lek je da se **dubina nikad ne koristi kao poziciona instrukcija** — pozicija
se zadaje kao mesto na ekranu plus veličina plus atmosferska perspektiva.

Pet blokova ispod je obavezno u **svakom** `shot.image_prompt`. Nazivi su API prema linteru, ne stil:
provera **S2** radi `image_prompt.includes(NAZIV + ':')`, pa se pišu verzalom, engleski, sa dvotačkom,
tačno ovako.

| Blok | Šta upisuješ |
|---|---|
| `CAMERA:` | gde kamera fizički stoji u odnosu na subjekt \| eye / low / high / overhead \| wide / medium / close |
| `FRAME LAYOUT:` | šta zauzima koje mesto na ekranu: `left third: …` \| `center: …` \| `right third: …` \| `near-camera (large): …` \| `far (small, hazy): …` |
| `FACING:` | koju stranu tela kamera vidi za svaki subjekt i gde svako gleda |
| `SCREEN DIRECTION:` | kretanje preko kadra — `moving right→left`, `walking toward camera, growing larger` |
| `NOT IN FRAME:` | šta je namerno isključeno |

`FRAME LAYOUT` je jedini blok koji sme da govori o dubini, i to samo kroz par **veličina + izmaglica**
(`near-camera (large)` / `far (small, hazy)`), nikad kroz reč „pozadina".

---

## Četiri tvrda pravila

### 1. Dubinski jezik nije poziciona instrukcija

Nikad ne govori gde je nešto tako što kažeš da je iza nečega. Reci na kojoj je trećini ekrana, koliko
je veliko i koliko je zamućeno vazduhom.

- **Loše:** `the city walls in the background, soldiers in front of them`
- **Dobro:** `the city walls sit in the upper-right of the frame, small and hazy with distance`

### 2. Uvek reci koju stranu tela vidimo

Model ne zaključuje orijentaciju iz radnje. Ako to ne napišeš, dobićeš leđa tamo gde ti treba lice.

- **Loše:** `the soldiers march out of the gate`
- **Dobro:** `FACING: we see their faces and chests; they look ahead, past the camera` — ili, kad ti
  zaista treba pogled otpozadi, `FACING: we see their backs and the straps of their packs`

### 3. Pravilo ORIGIN / DESTINATION

Kad likovi napuštaju neko mesto ili mu prilaze, imaš tačno dve dozvoljene opcije. Treće nema.

- **(a)** Mesto je **van kadra** — iza kamere ili tik uz ivicu. Opisuješ samo likove i smer kretanja,
  a mesto ide u `NOT IN FRAME`.
- **(b)** Mesto je **na eksplicitnoj poziciji u kadru** i uz njega eksplicitno stoji da su likovi
  okrenuti leđima ka njemu, licem ka kameri.

Nikad ne prepuštaj modelu redosled dubine.

- **Loše:** `soldiers leaving Sardis, the city behind them`
- **Dobro:** `FRAME LAYOUT: right third — the Lydian gate, seen at three-quarter angle; center — the
  soldiers, near-camera and large. FACING: their backs are turned to the gate, their faces toward
  camera.`

### 4. Pogled stiže do onoga koga gleda

Bočni pogled sreće samo onoga ko je jednako daleko od kamere. Kako je veličina u `FRAME LAYOUT`-u
dubina (pravilo 1), lik `near-camera and large` levo i sagovornik `medium` desno stoje na dve
dubine: lik gleda udesno, popreko kroz kadar na svojoj dubini, i pogled mu prolazi **ispred**
sagovornika. Kralj „gleda" službenike koji su duboko iza njega u sceni. Isto važi za cara i
glasnika, službenika za pultom i seljake, i svaki razgovor na par koraka.

Kadar sa strane ima tačno dva rešenja:

- **(a) Ista dubina** (podrazumevano). Četiri bloka, sva zajedno:
  - `CAMERA`: kamera stoji uz bočni zid, objektiv pravo preko prostorije, **pod pravim uglom na
    liniju od jednog do drugog**;
  - `FRAME LAYOUT`: obe strane cele (od glave do stopala), **iste veličine** (`the same size as`),
    stopala na jednoj liniji poda preko kadra, zadnji zid paralelan kadru, `nobody near-camera`;
  - `FACING`: obe strane iz profila (`in side view`, `face in profile`), jedna prema drugoj, oči na
    istoj visini (podijum diže sedećeg kralja do očiju onih koji stoje);
  - `NOT IN FRAME`: `any person near-camera, any object near-camera, a view down the length of the hall`.
- **(b) Preko ramena.** Bliži lik je `near-camera`, ali **viđen otpozadi** (`from behind`, rame i
  potiljak), a dalji spreda, licem ka kameri. Pogled tada ide u dubinu i stiže.

Nikad bliži krupno spreda ili iz profila, a sagovornik `medium` na suprotnoj strani. Pogled na nešto
daleko (krdo `small and hazy`, grad na horizontu) nije ovaj slučaj: daljina čita ispravno.

- **Loše** (ashoka-kalinga 02, 22. dec 2026): `CAMERA: camera stands at the end of the hall … FRAME
  LAYOUT: left third — Ashoka on the throne, near-camera and large, cropped at the knee; right third —
  the officials and the fan-bearer, medium … FACING: we see Ashoka from the front in three-quarter
  view, his eyes toward screen-right and the court`
- **Dobro** (isti shot, 4 od 4 slike ispravno; 21 isto): `CAMERA: camera stands against the side wall
  of the hall … the lens pointing straight across the hall at a right angle to the line from the
  throne to the officials. FRAME LAYOUT: left third — Ashoka on the throne and the dais, full figure
  from turban to feet, the same size as the officials; right third — the six officials and the
  fan-bearer in one row, full figures from turbans to feet, the same size as Ashoka; … lower third —
  … every official's feet on one floor line across the frame; … across the whole frame — the far wall
  with its pillars and lattice windows, parallel to the frame; nobody near-camera. FACING: we see
  Ashoka and the throne in side view, his face in profile … toward screen-right and
  the officials; the officials stand in side view …, faces in profile toward screen-left and the
  throne; the raised dais lifts Ashoka's eyes level with the officials' eyes`

Bok koji kamera vidi sledi iz pravca: lik okrenut ka `screen-right` pokazuje desni bok. Ne piši
`from his left side` uz `toward screen-right`; proba 02 i 21 je nosila tu protivrečnost i prošla jer
je model pratio pravac, ali prompt kaže tačno jedno (AGENTS pravilo 28). Najsigurnije je bez boka:
`in side view, his face in profile turned toward screen-right`.

**R11** (ADVISORY) meri ovo pravilo: `near-camera` na jednoj strani, `medium` na suprotnoj, `FACING`
sa `screen-left` i `screen-right`, a niko viđen otpozadi. Ne meri end karticu.

---

## Zlatni primer (verbatim)

Ovaj prompt-isečak je referentni uzorak i za ljude i za testove — prolazi S1 i S2 bez izmena:

> *CAMERA: camera stands on the road outside the gate, eye level, wide. FRAME LAYOUT: right third — the arched Lydian gate seen at three-quarter angle, its shadow falling toward camera; center and left third — a column of soldiers; near-camera — two soldiers large in the lower-left, cropped at the knee. FACING: we see the soldiers' faces and the fronts of their bronze scale armor; they look ahead, past the camera. SCREEN DIRECTION: the column moves from the right edge toward the left edge and slightly toward camera. NOT IN FRAME: the city interior, the acropolis.*

Obrati pažnju šta ovde **ne** piše: nijednom „iza", nijednom „u pozadini". Kapija je locirana
trećinom ekrana i uglom, vojnici veličinom i isečkom, a odnos kapije i kolone je rešen `FACING`
linijom, ne dubinom.

---

## Liste koje provera S1 konzumira

### A. Zabranjene fraze

Traže se nad `normalize(image_prompt + ' ' + animation_prompt)` (`schemas.md` §0.7), doslovno ove
četiri i nijedna više:

```
in the background
behind them
in the distance behind
in front of
```

### B. Screen-position tokeni koji ih otključavaju

Bez ove druge liste S1 se ne može implementirati bez lažnih pozitiva: `in front of` je obična
engleska konstrukcija i pojavljuje se u savršeno ispravnim kadrovima. Zabranjena fraza je dozvoljena
**samo ako u istoj rečenici stoji bar jedan token iz ove liste**:

```
upper-right      upper-left       lower-right      lower-left
left third       right third      center           centre
mid-frame        near-camera      far
left edge        right edge       upper edge       lower edge
screen-left      screen-right     cropped at
```

Primer koji **prolazi** uprkos zabranjenoj frazi:
`the herald stands in front of the altar, center, near-camera and large`.
Primer koji **pada**: `the herald stands in front of the altar` — nema nijedan token iz liste B.

### C. Izvršni oblik — **zatvoreno u C06**

Obe liste se **čitaju iz ovog fajla u vreme izvršavanja** (`loadCameraLanguage()` u
`tools/contract.mjs`): parsiraju se blokovi koda iz pododeljaka A i B ovog odeljka. Pravilo se
zato menja ovde, u dokumentu, i nigde više — ni `lint.mjs` ni `check-fixtures.mjs` ne drže kopiju.
Oba potrošača od C06 sprovode isto pravilo, sa listom B; raniji stroži oblik (lista A kao
bezuslovna zabrana) više ne postoji.

Dve posledice za pisanje ovog fajla:

- **Format je API.** Lista A je jedna fraza po liniji; lista B je više tokena po liniji,
  razdvojenih sa **dva ili više razmaka** — jedan razmak je unutar tokena (`cropped at`,
  `left third`). Naslovi `### A.` / `### B.` i naslov odeljka `## Liste koje provera S1 konzumira`
  su tačke oslonca parsera. Prazna lista bi tiho ugasila S1, pa je to greška koja se baca, ne
  prećutkuje.
- **„Ista rečenica" ima izvršnu definiciju** (`segments()`): prelom reda **ili** rečenična
  interpunkcija (`.` `!` `?` `…`) iza koje sledi belina. Promptovi su blokovski, po jedan blok u
  liniji, pa je prelom reda jednako jaka granica kao tačka — klauzula iz `FRAME LAYOUT` linije ne
  otključava frazu iz `ACTION` linije. Tačka bez beline iza sebe (`6.5s`, `B.C.`) ne deli.
  `image_prompt` i `animation_prompt` se gledaju odvojeno, nikad spojeni.

### D. Prazne `SCREEN DIRECTION` formulacije — signal **R6**

`SCREEN DIRECTION` postoji da imenuje **šta se kreće preko kadra**. Popunjen negacijom je formalno
ispravan i informaciono prazan: model iz njega ne dobija ništa, a blok je potrošen.

```
nothing crosses the frame
no movement across the frame
nothing moves across the frame
nothing moves
no motion
static frame
```

Pravilo nije „kadar ne sme da bude miran". Zaključan kadar je legitiman i čest. Pravilo je da se i u
mirnom kadru **imenuje najsitniji živi element** — pramen dlake, ivica plašta, kap koja klizi, senka
oblaka, para daha, mreškanje vode. To zadržava istu kompoziciju, a bloku vraća sadržaj.

- **Loše:** `SCREEN DIRECTION: nothing crosses the frame.`
- **Dobro:** `SCREEN DIRECTION: one loose strand of fur whips across the lower-left; nothing else moves.`

R6 je **ADVISORY** — ne obara exit code. Meri se nad sadržajem `SCREEN DIRECTION` linije
`image_prompt`-a, po `normalize` (`schemas.md` §0.7). Format bloka koda je isti kao kod liste A:
jedna fraza po liniji.

---

## Osa ekrana — jedna po epizodi

Pet kamera-blokova drže **jedan kadar** konzistentnim. Ništa u njima ne drži konzistentnim
**rez između dva kadra**, a tu se gubi orijentacija gledaoca: ako u jednom kadru progonitelj
gleda udesno a u sledećem ulevo, gledalac ne vidi dva ugla iste scene nego dve različite scene.
U filmu je to pravilo ose (180°); ovde ne postoji snimanje, pa osu ne čuva postavka kamere nego
**tekst prompta** — i mora da je čuva svesno, jer image model svaki kadar generiše od nule i
nema pojma šta je bilo u prethodnom.

Pravilo je jedno i tvrdo:

> **Epizoda ima jednu osu. Dve strane sukoba dobijaju svaka svoju polovinu ekrana i drže je od
> prvog do poslednjeg kadra.** Ko drži levu stranu, gleda udesno i kreće se udesno; ko drži desnu,
> gleda ulevo i kreće se ulevo.

Osa se bira jednom, pre pisanja ijedne `FRAME LAYOUT` linije, i zapisuje se u `notes.md` epizode.
Podrazumevana podela, kad nema razloga za drugu: **strana sa kojom gledalac ide drži levu polovinu**
(zapadni smer čitanja čini kretanje nalevo otporom, a nadesno napredovanjem).

Osa se ne poštuje u tri bloka, nego u pet:

| Blok | Šta osa traži |
|---|---|
| `FRAME LAYOUT` | ista strana za istu stranu sukoba u svakom kadru |
| `FACING` | pogled ide **preko** ose, ka suprotnoj polovini |
| `SCREEN DIRECTION` | kretanje ide ka suprotnoj polovini, ne nasumično |
| `CAMERA` | kamera ostaje na istoj strani ose; prelazak je rez u nerazumljivo |
| `NOT IN FRAME` | isključenje ne sme da izbaci stranu koju `FACING` gleda |

**Namerni prelazak ose** je legitiman, ali samo kao događaj: kadar u kome se odnos snage obrne
sme da obrne i osu, i tada je to informacija, ne greška. Uslov je da bude jedan po epizodi i da
stoji u `notes.md` uz obrazloženje — inače je nerazlikovan od previda.

Osa se **ne meri linterom**. Merenje bi tražilo da alat razume ko je ko u sceni, što je isti
kreativni sud koji `visual-devices.md` ostavlja `at-storyboard`/`at-qa` skilu. Ovaj odeljak je
zato kontrolna lista za pisca prompta, a ne još jedan kod provere.
