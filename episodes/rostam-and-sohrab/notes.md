# rostam-and-sohrab — beleške produkcije

## Narracija i alignment

`narration.mp3` **406.126s** (6:46), 88 rečenica, 1.118 reči, `small.en`, 98.6% tokena poklopljeno, nijedan gap duži od
1.5s. Pet rečenica ispod 0.85: S29 (0.73), S33 (0.75), S62 (0.76), S77 (0.81), S54 (0.84). Nijedna nije interpolirana.
`outro_start` 394.90s (S87). Skripta je zamrznuta (snimljena 22. dec 2026), nijedna rečenica nije menjana.

**Model: `small.en`, ne `medium.en`.** Probao sam oba. `medium.en` ima manje nesigurnih rečenica (2 ispod 0.85, 99.0%
tokena), ali `silencedetect` (početak rečenice = kraj tišine) pokazuje da stavlja početke 0.3–0.53s prerano, usred pauze, baš
na mestima reza: S52, S73, S74, S80, S84. `small.en` greši na S68 (0.59s prerano) i S85 (0.39s). Zbir odstupanja: small 8.71s,
medium 9.01s. Presuda je po tišini, ne po confidence-u, pa je ostao `small.en`; ponovni `align --model small.en --force` dao je
isti fajl kao prvi.

Beat plan je odobren pre upisa (vlasnik, 22. dec 2026). Dva reza padaju unutar rečenice na granici reči: **B01** na 6.0s
(„…on a battlefield, | and twice…") i **B26** na 277.42s („…so much strength that | the rock…"). Rep tišine od 0.41s posle
poslednje rečenice pripojen je end kartici (B40, `tail-absorbed`).

## Režim: mešovit

**40 beatova · 63 shota · prosek 6.45s · 48 klipova + 15 slika.** Klipovi po dužini generisanja: 5s ×5, 6s ×9, 7s ×10,
8s ×5, 9s ×14, 10s ×5; nijedan preko 10s. Ukupno 365 s generisanja, oko 1.095 kredita po Omni 1.2 cenovniku.

| Slika | Zašto |
|---|---|
| 03 Rakhsh pase kraj vatre (push) | beat od 3.3s |
| 09 Rostam odlazi kroz kapiju u zoru (pan-left) | beat od 3.5s, odlazak ulevo |
| 23 Rostam čita pismo (push) | beat od 4.0s, krupno lice |
| 25 gozba od tri dana (push) | beat od 3.2s, mnogo ruku i pehara |
| 39 Rostam odbija, šaka na buzdovanu (push) | beat od 3.4s |
| 44 Sohrab jaše ka Rostamu kod potoka (pan-left) | beat od 3.7s, pan prati jahača ulevo |
| 46 Sohrab na zemlji govori, Rostam od pozadi (hold) | tih kadar pred najvažnijom rečenicom; zaključana kamera da se razlikuje od 47 |
| 50 glasnik sa belom zastavicom ka Turanu (pan-right) | beat od 3.8s, jahač udesno |
| 52 Rostam drži Hudžira za okovratnik, bodež visoko (push) | više ruku na jednom telu i bodež: klip bi pao i na filteru i na rukama |
| 53 bodež uvis, plemići drže ruku (hold) | bodež protiv sebe: slika, nikad pokret oštrice |
| 56 grobnica u obliku kopita (push) | beat od 3.9s |
| 59 engleska radna soba, knjiga (push) | Arnold 1853, predmet bez ljudi |
| 61 dva otiska kopita jedan preko drugog (push) | beat od 3.4s, makro |
| 62 Rostam sam sa narukvicom (push) | beat od 3.3s, tih portret |
| 63 end kartica (hold) | uvek slika, `endcard_file: shots/shot63.jpeg` |

Klipovi koje prvo treba proveriti na slici: **12** (mapa Turana i Irana, linija vojske), **14** (dve figure konjanika na stolu,
jedna ruka), **37** (dvoboj odozgo, polomljeno oružje u prašini), **42–43** (stena puca pod kolenima), **48** (makro: jedna
ruka i narukvica, nijedna druga), **56** (oblik kopita mora da se čita), **60** (prazna ravnica, nikoga).

Nijedan `link_group`.

## Osa ekrana (zaključana pre pisanja promptova)

> **Iran (Rostam, persijski logor, dvor Kej Kavusa, Bela tvrđava) drži levu polovinu ekrana i gleda/kreće se udesno.
> Turan (Sohrab, Afrasijab, turanski logor, Samangan) drži desnu polovinu i gleda/kreće se ulevo. Na mapi je Iran zapad
> levo, Turan istok desno.**

- Rostam ka Samanganu jaše sleva udesno, odlazi zdesna ulevo (09). Sohrabova vojska maršira zdesna ulevo.
- U dvoboju je Rostam uvek levo, Sohrab desno, i kad jedan leži (40–41 Rostam na leđima levo; 45–46 Sohrab na leđima desno).
- U scenama samo sa iranske strane (dvor 21, 26–28; šator 54) Rostam i glasnik su levo, Kej Kavus desno.
- **Izuzeci bez ose:** 08, 10, 14, 48, 56, 58–59, 61 (predmeti, mesto, pesnici).

## Lockovi i kontinuitet

- 13 likova (`rostam`, `sohrab`, `rakhsh`, `tahmineh`, `afrasiab`, `kay-kavus`, `hujir`, `gordafarid`, `samangan-king`,
  `messenger`, `nobles`, `turan-riders`, `persian-army`), 7 lokacija (`samangan-palace`, `white-castle`, `kavus-court`,
  `persian-camp`, `turan-camp`, `afrasiab-hall`, `rostam-house`), 1 rekvizit (`armband`). `scale_critical`: Rostam i Rakhsh,
  pa svaki njihov kadar nosi `SCALE`.
- **Bez locka, opisani u kadru:** Tahmininin brat u 30 (krupan turanski ratnik sa bakljom), stari vitez na zidu u 18, Kej
  Kavusov šator u 54, Rostamova ruka u 48, pesnik u 58, stražari, sluge, glasnik sa belom zastavicom u 50 (lock `messenger`).
- **Kostimi kao kanonski tekst** (prvi shot scene ga postavlja, ostali ga prepisuju reč po reč, pravilo 27): Rostam u lovu
  03–09, kod kuće 22–25, na dvoru 26–28, prerušen 29–30, u bici 01–02 i 34–41, bez šlema 42–43 i 51–53, sa koricama mača
  44–49, u žalosti 55 i 62; Sohrab u bici 01–38 i 44, sa mačem 40–41, bez šlema na zemlji 45–49, kod kuće 11 (narukvica na
  ruci); Gordafarid sa šlemom 16–17, bez šlema 18–20. Svetlo dvoboja je jedno za 01–02 i 34–37, kasno svetlo za 44–52.
- **Sohrab nikad nije dete.** Kod Warnera ima „najviše dva puta po sedam" godina; crta se kao mladić od oko dvadeset bez
  brade, visok i širok kao odrastao junak (lock). U 10 (vremenska linija) se vidi samo dovratak i zarezi visine.
- **Bez krvi i rana.** Udarac u 45 ide van kadra kroz donju ivicu i prašina ga pokriva; u 30 udarac pesnicom pa pad; bodež u
  52–53 je visoko iznad svih glava i nikad ne dodiruje telo. U 06 je Rostam pod pokrivačem do ramena, vidi se samo glava.
- **Mitski registar:** Rostam i Rakhsh su veći od svih ljudi i konja u kadru (SCALE), Rostamova snaga kod potoka je zlatna
  svetlost koja ulazi u njega i stena koja puca pod kolenima (42–43).
- **Brojevi iz narracije u promptu:** tri pitanja o zelenom šatoru (32: tri prsta), tri karneola na narukvici (lock).

**Odstupanja od odobrenog plana (samo slika, ne priča):** B20 „knocks him to the ground" je u 33 guranje i pad u travu
(reč „knock" ruši Flow); B28 „Rostam's face goes still" je u 47 „boja nestaje sa lica", jer model reč „still" čita
doslovno; B38 „the green tent far behind" je u 60 pocrnela konstrukcija izgorelog šatora sa ostacima zelenog platna, jer je
Rostam šator spalio u 55 (S79).

**Lint ADVISORY koji ostaju namerno:** R1 eskalacija na 15–17, 22–24, 31–33 i 51–53 (tri uzastopna shota iste scene, isto
mesto i svetlo; nastavak scene po pravilu 27), R4 između shotova iste scene (kanonski kostim), C2 (nijedan klip nije
multi-visual).

## QA (23. dec 2026)

Lint BLOCKING 0 i flow-risk bez signala i pre i posle pregleda. Narativni pregled je našao greške koje linter ne meri;
ispravljeni su samo ti kadrovi, beat mapa, vremena i režimi nisu dirani:

- **47**: Rostam je reagovao (bledi, ispušta mač, pada) od prve sekunde, a „My father is Rostam" pada na 6.9–8.6s klipa.
  Sad sluša tvrdog lica, podiže pogled ka zvezdi na „a star in the sky", a lice mu bledi i mač ispada tek na imenu; slika
  je početni frejm pre promene.
- **27**: Rostam krupno spreda gledao je kralja malog i dalekog u dvorani (pravilo 30). Sad je kadar preko kraljevog ramena
  sa vrha podijuma: kralj otpozadi desno, Rostam spreda levo, a odlazi od kamere kroz dvoranu ka vratima. Svetlo i paleta su
  kanonski iz 26; ugao `eye`.
- **08**: gestovi su išli obrnuto od naracije (ruka pa kosa); sad kosa na „daughter… hair", ruka na „son, on his arm".
- **04**: tri jahača bacala su tri laso-a na istog konja (pravilo 20). Sad baca samo prvi jahač, jedan konopac.
- **20**: sunce je prešlo sa leve strane (19) na desnu u istom popodnevu; svetlo prepisano iz 19.
- **40**: Rostam je bio oslonjen na levi lakat a dizao levu ruku; oslonac je sad desni lakat.
- **44**: „and asked for it again" nije bilo na slici; zlatni sjaj iz 42–43 se vraća oko ramena.
- **35** („still" u animaciji), **28** („unfolds his arms" bez prekrštenih ruku), **14** (figura klizi sama, sad je guraju
  prsti), **05** (kamera uz zid, „push along the street" → „across"), **03** („a long way off" protiv „near-camera").
- Pravilo 28, „a few" → tačan broj: 11, 14, 15, 39, 48, 50, 56, 60, 61.

Namerno ostavljeno: 24 („midday overhead" posle „late-morning" u 22–23) jer je istok na slici desno, pa bi prepisano „upper
left" stavilo jutarnje sunce na zapad; ostale razlike u formulaciji svetla unutar scene ne menjaju pravac ni doba dana.

## Šta ostaje

1. **Slike:** `flow-images.mjs` za svih 63 shota (posle `flow-risk`, koji ne javlja nijedan signal); vlasnik bira i animira
   48 klipova. Slike za 12, 14, 37, 48, 56 prvo pogledaj.
2. **Plan B / C** za rizične kadrove (06, 30, 33, 40, 41, 45, 49, 52, 53, 55, 57, 63) su u [`alternatives.md`](alternatives.md).
3. **Pre montaže** otvori `shots/shot63.jpeg` i potraži naslov „THE HERO WHO KILLED HIS OWN SON WITHOUT KNOWING IT", liniju
   „A NAME NOBODY SAID" i SUBSCRIBE dugme.
4. **Publish komplet** tek posle montaže.
