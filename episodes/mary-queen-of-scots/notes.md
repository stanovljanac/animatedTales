# Beleške — mary-queen-of-scots

## Predlog custom figura i crteža (31. dec 2026, pre snimanja)

Vlasnik je tražio više figura kao čovek pod kamenjem iz Pompeje (`pumice.js`), i van rasporeda „levo tekst, desno figura",
i preko generisane slike. Ovo je **predlog**: vremena i udeo scena određuju se posle snimka i `align`-a, a udeo odobrava vlasnik.
Važi odluka od 26. dec 2026: figure i slike se ne pomeraju. Pokret nose crteži (hartija, mastilo, pivo, plamen), kao kamenje u Pompeji.

„Preko slike" = generisana slika pokriva ceo kadar, a crtež epizode (`scenes/<ime>.js`) se crta preko nje. Vox scena crta figure pre crteža,
pa sliku, a preko nje i figure, mora da iscrta sam crtež (kao `hollows.js` sa `src`); izmena alata nije potrebna.

| # | Ime | Naracija (početak) | Raspored | Šta se vidi |
|---|---|---|---|---|
| 1 | `gallows` | „Then one of them drew a little gallows" | preko slike: sto sa pismom, ceo kadar | pero crta vešala potez po potez; zatim se na dnu pisma ispisuju dodati redovi, drugom bojom mastila |
| 2 | `barrel` | „A brewer from the town of Burton" | preko slike: podrum | bure postaje presek: pivo unutra, kroz otvor klizne cev sa zapušačem i smotanim pismom |
| 3 | `chain` | „But follow one of her letters" | figure u nizu preko celog kadra, bez teksta sa strane | sekretar, pivar, Paulet, Gifordov čovek, Phelippes stoje; crvena putanja pisma ide od ruke do ruke i dvaput svraća kod Pauleta |
| 4 | `cipher` | „Phelippes worked out what the letter said" | ceo kadar je list hartije | izmišljeni znaci se redom pretvaraju u engleska slova; potpis „redrawn, invented symbols" |
| 5 | `postscript` | „So a few lines were added" | list iz scene 1, bliže | red po red se ispisuje „I would be glad to know the names…"; nastavak izgleda scene 1 |
| 6 | `buried` | „The letters between Mary and Babington were read out" | Marija sama u sredini kadra | **parnjak čoveka pod kamenjem**: prepisana pisma padaju i zatrpavaju je do ramena, lice ostaje vidljivo |
| 7 | `original` | „The original letter could settle this question" | crna pozadina | jedan list gori od ivice ka sredini, ostaje prazan obris |
| 8 | `freedom` | „The codebreakers began to work out" | ceo kadar, bez figure | polje znakova; prvo se otvori „Walsingham", na samom kraju „ma liberté" |

Najjače za prvu probu: `buried`, `chain` i `barrel`. Isečene figure za generisanje (vlasnik, zelena pozadina, bez zelene odeće):
Marija, sekretar, pivar, Paulet, Gifordov čovek, Phelippes. Tačni promptovi idu u `scenes/cutouts.md` posle odobrenog plana.

Oznaka uz svako novo lice pri prvom pojavljivanju (vlasnik, 31. dec 2026), jer imena ima mnogo: Walsingham „THE SPYMASTER" ·
Paulet „THE JAILER" · Gifford „THE DOUBLE AGENT" · Phelippes „THE CODEBREAKER" · Babington „THE CONSPIRATOR". Na sredini
(od bureta do Babingtonovog pisma) slika prati pismo, ne niz portreta. Presretanje je radnja u šest koraka, svaki svoj kadar ili scena:
1. pismo izlazi iz bureta · 2. pivar ga daje Pauletu, i ono mu se vraća još jednom preko Gifordovog čoveka · 3. od Pauleta stiže kod Phelippesa · 4. šifra se pretvara u čitljiv
tekst · 5. pečat se vraća na pismo · 6. pismo ide dalje, a primalac ne zna da je pročitano.

Perika: kadar je riđa kosa u dželatovoj ruci ili na podu, bez lica i bez krvi.

Thumbnail: misterija presretnutog pisma (Marija sa šifrovanim pismom i špijun u senci; ili pismo prelazi u ruku izdajnika),
ne portret sa zamkom.

Pazi:
- Tekst na ekranu samo iz `script.md` i `claims.json`. Dodati redovi su falsifikat (C03, C27) i scena to mora da kaže.
- Znaci šifre su izmišljeni osim ako se ne nađe snimak sa slobodnom licencom; nacrtano se ne predstavlja kao original.
- Scena 6 ne sme da sugeriše presudu: pisma padaju, ali se ne piše „guilty" pre glasa.
- Pogubljenje: bez krvi i bez odsečene glave; kadar je prazna sala ili pas.
