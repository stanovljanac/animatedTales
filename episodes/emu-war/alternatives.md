# emu-war — alternative za Flow

Redosled pokušaja za svaki rizičan shot ([`docs/reference/flow-filter.md`](../../docs/reference/flow-filter.md)):

1. **Plan A** — original (početni frejm, radnja kako je priča traži).
2. **Plan B** — alternativna animacija (i slika, ako je okidač u slici), sa zamenjenim rečima i preusmerenom radnjom.
3. **Plan C** — still sa slikom koja je prošla, bez Flow klipa.

Aktivan plan je onaj koji stoji u `storyboard.json`. Kad padne, sledeći se prekopira odavde (ili iz
`node tools/shotlist.mjs episodes/emu-war --only NN`), pa se pokrene `node tools/lint.mjs episodes/emu-war` i
`node tools/render.mjs episodes/emu-war`. Plan C ne traži nove promptove, samo izmenu polja ispod.

`node tools/flow-risk.mjs episodes/emu-war` ne javlja nijedan signal. Okidač je ovde radnja, ne reč: ni jedan kadar ne
prikazuje pogodak, ranu ni telo, ali dva kadra uključuju top koji puca ili juri životinju. Shot 19 je prepisan 1. dec 2026 (top na klupi u šupi, bez nišanjenja), pa je ostao samo zbog Plana C.

| Shot | Rizik | Plan A | Plan B | Plan C |
|---|---|---|---|---|
| 12 | top puca u zid emua (pretpostavka: oružje uperen u životinje) | **aktivan** (rafal u golu zemlju, jato beži, zaglavljenje) | ispod (samo zaglavljenje, bez rafala) | still `push` |
| 13 | kamion sa topom juri emue | **aktivan** (top na sanduku, bez pucnjave) | ispod (kamion juri bez topa u kadru) | still `track`→`push` |
| 19 | top miruje na klupi, cev okrenuta ka vratima sa emuima (mali rizik) | **aktivan** (svlačenje cerade, emui odšetaju) | ispod (bez emua u klipu) | still `push` |
| 20 | bez rizika za filter; tri radnje zaredom u 7s | **aktivan** (telegram pada, čizme odlaze, emu staje) | ispod (bez gaženja telegrama) | still `push` |

Nijedan shot nije probao Flow, pa su sve tri „pretpostavka". Ako klip padne, traži poruku koju je Flow ispisao pre nego što
pređeš na Plan B (`flow-filter.md` §1).

---

## Shot 12 — jato beži od topa, top se zaglavi

**Plan A (aktivan, prepisan 30. nov 2026).** Stara verzija je pustila emue da mirno hodaju ka topu dok puca. Sada: slika je ista
(zid emua hoda ka brani), a u klipu rafal diže prašinu sa gole zemlje ispod nasipa, jato se okreće i beži od topa na sve strane,
jedan emu se saplete o žbun i trči dalje; top se zaglavi dok ptice odmiču. Nijedna nije pogođena. **2. dec 2026:** prvi klip je
pustio emue da polete (okidači „wings flaring“ i „bursts apart“), pa je prompt prepisan: emui samo trče, bez reči o krilima,
bez sudara dve ptice.

**Plan B.** Slika ista, bez rafala: emue plaši škljocaj i dim topa. U animation promptu se zamenjuju prorez `0–1s:` i `6–8s:`:

```
0–1s: the major drops his hand and the gunner hauls the cocking handle, the gun giving a loud clack and a puff of smoke. The front emus jolt to a stop, heads jerking up.
6–8s: the gunner yanks the stuck cocking handle again and again. The stumbling emu sprints after the fleeing flock.
```

Ako je okidač saplitanje (Flow ga čita kao ranu), iz `3–6s:` i `6–8s:` izbaci rečenice o emuu koji se saplete.

**Plan C.**

```
"source_file": "shots/shot12.jpeg",
"motion_budget": null,
"gen_len": null,
"animation_prompt": null,
"render_mode": "still",
"still_motion": "push",
"tags.camera_motion": "push"
```

## Shot 13 — kamion juri emue

**Plan A (aktivan).** Kamion sa Lewis topom na sanduku juri dva emua preko pšenice; strelac se drži za top. Nema paljbe ni
pogotka, samo hajka.

**Plan B.** Top ostaje u slici kao teret, ali strelac se drži za ivicu sanduka umesto za top (`the gunner clutches the
tray rail`); u animation promptu se „the gunner clutches the gun" menja u „the gunner clutches the tray rail". Ostalo
isto.

**Plan C.** Still, `still_motion: "push"`, `tags.camera_motion: "push"`, isti niz polja kao gore.

## Shot 19 — cerada sa topa u šupi

**Plan A (aktivan, prepisan 1. dec 2026).** Jedan strelac svlači ceradu sa Lewis topa na klupi; četiri emua u otvorenim vratima
gledaju, okrenu se i odšetaju udesno. Niko ne nišani i ne diže top.

**Plan B.** Ista slika, emui ostaju mirni u daljini. Prorezi `2.5–4.5s:` i `4.5–6s:` postaju:

```
2.5–4.5s: the gunner drops the canvas and wipes the dust from the round magazine with his forearm; the sunbeam slides slowly along the barrel.
4.5–6s: he leans both hands on the bench and looks out toward the doorway; dust keeps turning in the light.
```

**Plan C.** Still, `still_motion: "push"`, `tags.camera_motion: "push"`, isti niz polja kao kod shota 12.

## Shot 20 — telegram na putu

**Plan A (aktivan, prepisan 1. dec 2026).** Telegram ispada iz ruke, čizme odlaze ulevo, emu staje na telegram.

**Plan B.** Ako se stopalo i papir slepe, emu samo prelazi pored telegrama: u `4.5–6s:` se
`and plants one three-toed foot squarely on the telegram` menja u `and strides past the telegram, its feet kicking up red dust`.

**Plan C.** Still, `still_motion: "push"`, `tags.camera_motion: "push"`, isti niz polja kao kod shota 12.
