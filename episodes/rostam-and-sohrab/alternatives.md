# rostam-and-sohrab — alternative za Flow

Redosled pokušaja za svaki rizičan shot ([`docs/reference/flow-filter.md`](../../docs/reference/flow-filter.md)):

1. **Plan A**: original (početni frejm, radnja kako je priča traži).
2. **Plan B**: alternativna animacija (i slika, ako je okidač u slici), sa zamenjenim rečima i preusmerenom radnjom.
3. **Plan C**: still sa slikom koja je prošla, bez Flow klipa.

Aktivan plan je onaj koji stoji u `storyboard.json`. Kad padne, sledeći se prekopira odavde, pa se pokrene
`node tools/lint.mjs episodes/rostam-and-sohrab` i `node tools/render.mjs episodes/rostam-and-sohrab`. Plan C ne traži nove
promptove, samo izmenu polja (`render_mode: still`, `still_motion`, `source_file: shots/shotNN.jpeg`, `animation_prompt`,
`motion_budget` i `gen_len` na `null`).

`node tools/flow-risk.mjs episodes/rostam-and-sohrab` ne javlja nijedan signal: reči koje ruše klip (kill, strike, knock,
blood, wound, thrown, bedroom, embrace) su zamenjene još pri pisanju. Okidač ovde može biti sadržaj, ne reč: mač nad
čovekom na zemlji, udarac, bodež, vatra, junak u krevetu.

| Shot | Rizik | Plan A | Plan B | Plan C |
|---|---|---|---|---|
| 06 | Rostam spava, žena na vratima noću | **aktivan** (pokrivač do ramena, vidi se samo glava, sluškinja uz nju) | ispod | still `hold` |
| 30 | udarac pesnicom u vrat, ratnik pada | **aktivan** | ispod (senke na zidu šatora) | still `push` |
| 33 | Sohrab gura vezanog zarobljenika | **aktivan** | ispod (bez dodira) | still `pan-left` |
| 40 | Sohrab vadi mač nad Rostamom na zemlji | **aktivan** | ispod (vrh mača u prašini) | still `hold` |
| 41 | mač podignut nad ležećim | **aktivan** | ispod (mač već spušten) | still `push` |
| 45 | Rostam zamahuje mačem ka Sohrabu | **aktivan** (oštrica izlazi kroz donju ivicu, prašina pokriva) | ispod (senka na prašini) | still `push` |
| 49 | umirući sin u očevom krilu | **aktivan** | ispod (glava na kolenu, otac kleči uz njega) | still `hold` |
| 52 | bodež podignut, ruka na okovratniku | **slika** (već Plan C) | ispod (bodež u koricama) | — |
| 53 | bodež „protiv sebe" | **slika** (već Plan C) | ispod (prazna pesnica, bodež u prašini) | — |
| 55 | Rostam pali šator bakljom | **aktivan** | ispod (šator već gori) | still `pull` |
| 57 | Tahmina pali kuću bakljom | **aktivan** | ispod (zavesa već gori) | still `hold` |
| 63 | reč „KILLED" u naslovu kartice | **aktivan** | pitanje za vlasnika (ispod) | — |

Nijedan shot nije probao Flow, pa su sve „pretpostavka". Ako klip padne, traži tačnu poruku koju je Flow ispisao pre nego što
pređeš na Plan B (`flow-filter.md` §1).

---

## Shot 06: Rostam pod pokrivačem, Tahmina na vratima

**Plan A (aktivan).** Tahmina potpuno obučena i pokrivena velom stoji na pragu sa lampom, sluškinja korak iza nje; Rostam
spava na niskom kauču levo, tamnocrveni pokrivač do brade, vidi se samo glava.

**Plan B.** Menja se slika: Rostam spava u tamnoplavoj vunenoj odori, okrenut na bok licem ka zidu, pokrivač do ramena; kauč je
u polusenci u levoj trećini, a Tahmina i sluškinja stoje na pragu desno, na istoj liniji poda, i lampa osvetljava samo njih.
Animacija: Tahmina spušta lampu, sluškinja povlači zavesu na vratima, plamen treperi; nikakav korak ka kauču. **Plan C.**
Still `hold` iste slike.

## Shot 30: udarac u turanskom logoru

**Plan A (aktivan).** Prerušeni Rostam i krupan ratnik sa bakljom stoje na rastojanju ruke; pesnica, ratnik pada na travu.

**Plan B.** Menja se kadar: zid od filca preko celog kadra, a na njemu dve ogromne senke od baklje. Animacija: veća senka
zamahuje pesnicom, manja senka se zanosi i pada van donje ivice; baklja se kotrlja i senke poskoče. Ljudi se ne vide.
**Plan C.** Still `push` prve slike (pesnica još povučena uz kuk).

## Shot 33: Sohrab i vezani Hudžir

**Plan A (aktivan).** Sohrab gura Hudžira u grudi, Hudžir pada u travu, Sohrab uzjahuje i jaše niz padinu.

**Plan B.** Bez dodira: Sohrab se prezrivo okreće od Hudžira, Hudžir pada na kolena u travu sam, Sohrab skače u sedlo i
jaše niz padinu ulevo. **Plan C.** Still `pan-left` iste slike.

## Shot 40: mač nad Rostamom

**Plan A (aktivan).** Sohrab stoji nad Rostamom sa rukom na balčaku; u klipu kleči i diže mač vrhom nadole.

**Plan B.** Animacija bez podignutog mača: Sohrab izvlači mač i zabada vrh u prašinu tik uz Rostamovo rame, oslanja se na
balčak i gleda ga odozgo; Rostam podiže otvoren dlan i govori. **Plan C.** Still `hold` iste slike.

## Shot 41: Rostam govori, Sohrab spušta mač

**Plan A (aktivan).** Krupno odozgo: Rostam na leđima govori, Sohrab kleči sa podignutim mačem, spušta ga, ustaje.

**Plan B.** Menja se slika: mač je već spušten, vrh u prašini pored Sohrabovog kolena, a obe Sohrabove ruke na balčaku.
Animacija: Rostam govori, Sohrab sluša, vraća mač u korice, ustaje i odstupa; Rostam se diže na koleno. **Plan C.** Still
`push` iste slike.

## Shot 45: poslednji udarac

**Plan A (aktivan).** Rostam stoji nad Sohrabom sa rukom na balčaku; u klipu vadi mač, diže ga i spušta kroz donju ivicu
kadra, oblak prašine sakrije Sohraba. Nema rane ni krvi.

**Plan B.** Menja se slika: kadar odozgo na prašinu, u njoj samo **duga senka** Rostama od niskog sunca i senka Sohraba koji
leži; ljudi su van kadra. Animacija: senka izvlači mač i diže ga visoko, senka mača se spušta preko prašine, vetar podiže
prašinu preko obe senke i one nestaju u njoj. **Plan C.** Still `push` prve slike (ruka na balčaku, mač u koricama).

## Shot 49: umirući Sohrab u Rostamovom krilu

**Plan A (aktivan).** Rostam sedi u prašini, Sohrab leži preko njegovih kolena i podiže ruku ka turanskom logoru.

**Plan B.** Menja se slika: Sohrab leži na zemlji, glava mu je na Rostamovom kolenu, Rostam kleči uz njega sa rukom na
njegovom ramenu; manje dodira, isti pogled. Animacija ista (ruka ka logoru, Rostam klima). **Plan C.** Still `hold`.

## Shot 52: Hudžir (slika)

**Aktivna slika.** Rostam drži Hudžira za okovratnik, bodež visoko iznad svih glava, dva plemića vuku mu ruku.

**Plan B (ako Flow odbije sliku).** Bodež ostaje u koricama, Rostamova desna ruka je na balčaku, a plemići ga hvataju za
podlakticu; Hudžir je podignut za okovratnik kao i pre.

## Shot 53: bodež uvis (slika)

**Aktivna slika.** Bodež u pesnici visoko uvis, vrh ka nebu, plemići drže zglob i ruku; oštrica daleko od tela.

**Plan B (ako Flow odbije sliku).** Pesnica je prazna i podignuta, plemići je drže, a bodež leži u prašini kod Rostamovih
stopala; lice isto, oči zatvorene.

## Shot 55: Rostam pali svoj šator

**Plan A (aktivan).** Rostam sa bakljom pred zelenim šatorom, gomila (sedlo, kožni ogrtač, oklop) na ulazu još ne gori; u
klipu baklja dotakne gomilu i vatra se širi.

**Plan B.** Menja se slika: šator već gori od ulaza do vrha, Rostam kleči pred vatrom sa praznim rukama. Animacija: plamen raste
uz platno, iskre se dižu, Rostam spušta glavu. **Plan C.** Still `pull` iste slike.

## Shot 57: Tahmina pali kuću

**Plan A (aktivan).** Tahmina drži baklju pred crvenom zavesom kuće, dve sluge iznose kovčege ulevo.

**Plan B.** Menja se slika: zavesa već gori, Tahmina stoji korak dalje sa praznim rukama na grudima; sluge odlaze ulevo.
Animacija: vatra se širi uz dovratak, Tahmina se okreće i odlazi. **Plan C.** Still `hold`.

## Shot 63: end kartica, reč „KILLED"

Naslov je iz `episode.json` (`title`) i ide doslovno. Ako Flow odbije sliku zbog reči „KILLED", to nije izmena koju agent
pravi sam, jer menja javni izgled kartice. Dve opcije za vlasnika: **(a)** poster bez `TITLE` bloka i naslov dodat u editoru
istim slovima (izuzetak od pravila „nikad kartica bez naslova", samo uz odobrenje), ili **(b)** kartica sa kraćom linijom
o priči umesto celog naslova („A NAME NOBODY SAID" velikim slovima).
