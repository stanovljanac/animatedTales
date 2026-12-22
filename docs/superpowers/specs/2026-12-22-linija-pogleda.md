# Pogled stiže do onoga koga gleda — kratak dizajn

> 22. dec 2026. Vlasnik je odobrio predlog istog dana, posle probe na ashoka-kalinga 02 i 21 (8 od 8 slika ispravno).

**Namera.** Kadar „sa strane" (kralj na prestolu i službenici, car i glasnik, službenik za pultom i seljaci) skoro uvek
izlazi pogrešno: glavni lik je krupno blizu kamere, a oni kojima se obraća stoje duboko u prostoriji, pa njegov pogled
prolazi ispred njih. Vlasnik je to krpio izmenom slike u Flow-u (Nano Banana), a svaka izmena gubi kvalitet. Cilj je da
prompt sam da ispravnu sliku iz prve.

**Uzrok** (ashoka-kalinga 02, stari prompt). Prompt je naručio grešku:
- `CAMERA: … at the end of the hall` — kamera gleda niz dvoranu, pa prostorija ide u dubinu;
- `FRAME LAYOUT: Ashoka … near-camera and large … the officials … medium` — razlika u veličini je kod nas instrukcija
  za dubinu (`camera-language.md`): krupan je blizu, srednji je dalje;
- `FACING: … from the front in three-quarter view, his eyes toward screen-right` — bočni pogled ide popreko kroz kadar
  na njegovoj dubini, ispred službenika.

Geometrija: bočni pogled sreće samo onoga ko je jednako daleko od kamere.

**Proba** (Flow, Nano Banana 2.1, 0 kredita): novi prompt za 02 i 21, po 4 slike. Svih 8 ima kralja i sagovornike na
istoj liniji poda, iste veličine, iz profila, sa zadnjim zidom paralelnim kadru. Reči koje su to dale, sve četiri zajedno
(sa dva primera ne znamo koja je presudna):
1. `CAMERA`: uz bočni zid, objektiv pravo preko prostorije, pod pravim uglom na liniju od jednog do drugog;
2. `FRAME LAYOUT`: obe strane cele, iste veličine (`the same size as`), stopala na jednoj liniji poda, zadnji zid
   paralelan kadru, `nobody near-camera`;
3. `FACING`: obe strane iz profila (`in side view`, `face in profile`), jedna prema drugoj, oči na istoj visini;
4. `NOT IN FRAME`: `any person near-camera, any object near-camera, a view down the length of the hall`.

**Šta se menja.**
1. AGENTS §3 Promptovi, novo pravilo 30 „Pogled stiže do onoga koga gleda"; Ponašanje se prenumeriše (30–33 → 31–34),
   sa svim pozivima na te brojeve.
2. `camera-language.md`: četvrto tvrdo pravilo, sa shotom 02 pre i posle; `prompt-templates.md`: red u obe kontrolne liste.
3. Lint **R11** (ADVISORY): u `FRAME LAYOUT` je na jednoj strani (leva/desna trećina, ivica, ugao) lik `near-camera`, a na
   suprotnoj neko `medium` bez `near-camera`; `FACING` ima i `screen-left` i `screen-right`; `FACING` ne kaže da je neko
   viđen otpozadi (`from behind`, `back`, `backs`, `over the shoulder`). Meri se samo image prompt clip i still shota.
   Na repou 22. dec: 24 shota u 8 epizoda; novi 02 i 21 ćute.
4. Test u `tests/lint-advisory.test.mjs`: stari 02 pada; novi 02, preko ramena i pejzaž (`small and hazy`) prolaze.
5. `schemas.md` §4.1, `TECH.md`, skilovi `at-qa` i `at-storyboard`, memorija.
6. ashoka-kalinga 22 i 33 prepisani po pravilu (vlasnik ih je imenovao).

**Ne-ciljevi.** Prepisivanje ostalih 22 shota koje R11 nađe u gotovim epizodama (AGENTS pravilo 4); merenje ose između
kadrova (`camera-language.md` ostaje bez lintera za osu).

**Pristupi.**
- **Pravilo + R11 kao signal (izabrano):** pisac dobija recept, a at-qa vidi kandidate. Signal, ne nalaz, jer
  „da li je ovo razgovor na par koraka" nije jednoznačno merljivo (lik koji gleda krdo u daljini je legitiman).
- **R11 kao BLOCKING:** obarao bi ispravne kadrove preko ramena koji ne kažu `from behind`; protiv §6 („novo pravilo je
  BLOCKING samo ako je jednoznačno merljivo").
- **Samo pravilo, bez lintera:** isti tekst, ali bez provere na gotovom storyboardu; obrazac je bio i u šablonu, pa ga
  pisac ne bi primetio sam.

**Ostavljeno graditelju.** Tačan oblik R11 poruke i legende; da li R11 meri i end karticu (ne meri: poster ima namerno
dva velika lika na ivicama).
