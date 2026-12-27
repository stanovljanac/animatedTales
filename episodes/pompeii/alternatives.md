# pompeii — alternative za Flow

Epizoda je od slika: nema Flow klipova, pa je rizik samo da Flow odbije **sliku**. Redosled pokušaja za svaki rizičan shot
([`docs/reference/flow-filter.md`](../../docs/reference/flow-filter.md)):

1. **Plan A** — original, prompt kako stoji u `storyboard.json`.
2. **Plan B** — nova slika sa zamenjenim rečima i preusmerenim kadrom (opis ispod).
3. **Plan C** — drugi kadar bez lika: predmet ili prazno mesto koje nosi istu rečenicu naracije.

Aktivan plan je onaj u `storyboard.json`. Kad padne, prompt se prepiše po Planu B, pa `node tools/lint.mjs episodes/pompeii --no-media`
i `node tools/render.mjs episodes/pompeii`.

`node tools/flow-risk.mjs episodes/pompeii` posle izmena od 23. dec 2026 javlja još dve grupe, i nijedna nije rizik:

- `violence` na 10 je „wound" (lanac namotan kroz rešetke), a na 02 kamenčići koji „strike" kamen za prelaz i „knock" u
  `SCREEN DIRECTION`. Lažni signali na „Stabiae" i „several" su ispravljeni u alatu 24. dec 2026.
- `prvi frejm` (02, 12, 17, 22, 26, 28, 38, 44, 47, 50, 70) važi za početni frejm klipa; still kadar prikazuje sam trenutak
  iz naracije i nema animation prompt.

Deca su iz promptova izbačena pri pisanju (07, 14, 65: mladići umesto dečaka; 78: „their families"; `any child` nigde u
`NOT IN FRAME`). Krevet se ne pojavljuje: 52 i 53 pokazuju samo zatvorena vrata sobe za goste.

| Shot | Rizik | Plan A | Plan B | Plan C |
|---|---|---|---|---|
| 13 | stado mrtvih ovaca | **aktivan** (ovce na boku, bez rane i krvi) | ispod | prazna livada sa maglom i ispuštenim pastirskim štapom |
| 81 | Plinije umire, teško diše | **aktivan** (leži na čaršavu, sluga nudi vodu) | ispod | čaršav na pesku, vrč i čaša, baklje |
| 82 | Plinije se diže uz dva roba, plamen i sumpor | **aktivan** | ispod | ugaženi čaršav i tragovi bega ka levoj ivici, žuti dim |
| 83 | Plinijevo telo dva dana posle | **aktivan** (na boku, lice okrenuto moru, „as if asleep") | ispod | crveni ogrtač preko čaršava pod tankim slojem pepela |

Nijedan shot još nije prošao kroz Flow, pa su sve stavke pretpostavka. Kad Flow odbije sliku, prvo zapiši tačnu poruku
(`flow-filter.md` §1).

---

## Shot 13 — mrtve ovce (62. godina)

**Plan A (aktivan).** Stotine ovaca leže mlitavo na boku u niskoj livadi, glave u travi, nad najnižim delom bela magla.

**Plan B.** Ovce dalje i sitnije: kamera stoji na ivici livade, `wide`, stado je bela mrlja u udolini pod maglom, nijedna
ovca nije bliža od trećine kadra. Izbaci „dead" iz `SUBJECT`-a: „hundreds of sheep lying motionless in the grass of a low
meadow, all on their sides". Zadrži ispušten pastirski štap u prvom planu.

**Plan C.** Ista livada bez ovaca: magla u udolini, ispušten štap, prazno pojilo. Naracija nosi broj ovaca.

## Shot 81 — Plinije traži hladnu vodu

**Plan A (aktivan).** Leži na leđima na belom čaršavu, glava na presavijenom platnu, desna ruka podignuta ka slugi sa vrčem.

**Plan B.** Kamera iza njegovog ramena (`from behind`, preko ramena): vidi se crveni ogrtač i potiljak, sluga spreda
naginje vrč. Izbaci „chest heaving" i „struggling"; ostaje „resting on the sheet, asking for water".

**Plan C.** Krupno: čaršav na pesku, glineni vrč i čaša, dve baklje zabodene u pesak, more iza.

## Shot 82 — diže se uz dva roba

**Plan A (aktivan).** Napola ustao, ruke preko ramena dva mlada roba, desno plamen i žuti sumporni dim, ostali beže levo.

**Plan B.** Tri figure kao siluete prema žutom dimu, kamera dalje (`LS`), bez lica: „three dark figures, the heavy one in
the middle held up by the other two". Plamen postaje „a low orange glow along the shore".

**Plan C.** Prazan čaršav, tragovi stopala u pesku ka levoj ivici, žuti dim sa desne strane.

## Shot 83 — dva dana kasnije

**Plan A (aktivan).** Leži na desnom boku na čaršavu, kolena malo privučena, lice okrenuto moru, ogrtač preko ramena, tanak
sloj pepela; dva čoveka prilaze niz plažu.

**Plan B.** Kamera daleko niz plažu iza dva čoveka koji prilaze (`from behind`); Plinije je mala bela mrlja na pesku, bez
detalja tela. `SUBJECT` počinje od dvojice ljudi, Plinije prelazi u `SUBJECT 2` (lock ostaje doslovan).

**Plan C.** Krupno: crveni ogrtač i beli čaršav na pesku pod tankim slojem pepela, mirno more iza. Naracija („as if asleep")
nosi ostalo.
