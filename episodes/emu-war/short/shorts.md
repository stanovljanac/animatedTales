# Shorts — emu-war

Sve vezano za Shortove živi u ovom folderu (`episodes/emu-war/short/`): `shorts.md` (tekst za YouTube),
`shorts.json` (ulaz za `tools/short.mjs`), `shortN.mp4` (samo montaže) i `shortN.srt`.

| Short | Šta | Fajlovi |
|---|---|---|
| 1 Mitraljezi za farmere | **rez** za YouTube editor, 0:00.0 – 0:53.25 (53,3s): premisa, farmeri veterani, 20.000 emua, Pearce pristaje | `short1.srt` |
| 2 Zaglavljen top | **montaža**, 46,8s: brana i top koji se zaglavi ispred, pa dolazak, zaseda, kamion, 2.500 metaka, „dignity" | `short2.mp4`, `short2.srt` |
| 3 Deset metaka po ptici | **montaža**, 46,6s: Meredithov citat ispred, pa povlačenje, povratak topova, opoziv, izveštaj i Beyer | `short3.mp4`, `short3.srt` |

Tri Shorta, nijedna rečenica nije u dva (S01–S11 · S15, S16, S12–S14, S17–S20 · S31, S22–S30).
Preskočeno za long video: pitanje o medalji u parlamentu (S21) i sve od S32 (vojska se nije vratila, molbe 1934/1943/1948,
nagrade za emue, „So who won?", zaključak i outro).
**Nijedan Short ne otkriva kraj long videa**: šta je zaista zaustavilo emue (nagrada iz 1923, 57.034 zahteva) i „So who
won?" ostaju samo u dugom videu.

Izvor: `narration.mp3` i izvorni kadrovi iz `shots/` (montaže), `final.mp4` (rez). Vremena su iz `timing.json`, ali je
svaki rez proveren prema stvarnom govoru (silencedetect): whisper kasni 0.1–0.17s za stvarnim početkom reči.
Svaki Short: **Related video → Emu War long video** (YouTube Studio → Short → Details → Related video).
Linkovi u opisu i komentarima Shortsa nisu klikabilni, pa opis i pin komentar kažu „linked on this Short" / „linked
video", bez URL-a. Chaptera nema: YouTube ih na Shortsima ne prikazuje.
Nijedan naslov Shorta ne ponavlja nijedan od pet naslova long videa (`publish.md`); „No Casualties Except Their Dignity"
(naslov 4 long videa) je zato izbegnut u Shortu 2, koji se baš tom rečenicom završava.

Redosled objave: **1 → 3 → 2.** Short 1 staje na dogovoru sa ministrom (topovi tek treba da krenu), Short 3 na „highly
disputed and probably very inflated" (koliko ih je zaista palo i ko je pobedio ostaje otvoreno); Short 2 je zaokružena
prva nedelja rata sa poentom „except for their dignity", pa ide poslednji.

**Shot 12 (stari klip, emui polete 3,5–6,0s klipa).** Short 2 koristi samo čiste delove klipa: 0–2,7s (zid emua, top puca)
i 6,6–9,5s (nišandžija sa zaglavljenim topom), pa u Shortu nijedan emu ne leti (provereno frejm po frejm na 0,25s). Short 1
(0:00–0:53) shot 12 ne sadrži. Kad stigne novi klip za shot 12 (`shots/part12.mp4`): `node tools/short.mjs episodes/emu-war
short2 --sheet` i proveri dva prozora shota 12 na kontakt-listi; `"in": 6.6` je biran prema starom klipu.

## Ruta do Shorta

**Gotov 9:16 fajl (2 i 3)** — `short2.mp4`, `short3.mp4` (1080×1920, titlovi ugrađeni, prozor prati likove).
Studio → Create → Upload videos; YouTube ga sam prepozna kao Short. Titlove ne treba slati: već su u slici;
`.srt` je samo za CC (Studio → Short → Subtitles → Add language (English) → Upload file → With timing).

**Rez u editoru (1)** — Studio → Content → long video → Editor/Shorts → iseci komad iz „U EDITORU".
Ne renderujem ga jer editor to radi sam; ako hoćeš ugrađene titlove i izrez koji prati likove, kaži pa ga renderujem
(`node tools/short.mjs episodes/emu-war short1`, uz `crops` po kadru u `shorts.json`).
`short1.srt` važi samo ako kreneš tačno od 0:00.

---

## 1. Mitraljezi za farmere (rez — objaviti prvi)

REZ: 0:00.00 – 0:53.25 (53.25s) · frejm 0 – 1278
U EDITORU: početak 0:00.0, kraj 0:53.2 (ne kasnije od 0:53.4: tada kreće „On the second of November" i kadar 09 sa
kamionom; ne ranije od 0:52.8, tada se završava „food").
Od „Australia sent soldiers with machine guns to defeat a bird." do „…and the farmers would pay for the ammunition and food."
Long video nema animiran uvod, pa rez kreće od prvog kadra (strelci kod Lewis topa, emui beže kroz pšenicu).
Poslednja reč se završava 0:52.78, pa je ~0.5s tišine na kraju.
Cover frame: shot05 (reka emua kroz rupu u ogradi, farmer mali uz ivicu), u Shortu 0:28–0:34. Gusta masa emua popunjava i
središnji 9:16 izrez editora.

TRANSCRIPT (ispravljen):
Australia sent soldiers with machine guns to defeat a bird. The birds won. In 1932, farmers in Western Australia were in trouble. After the First World War, many veterans had been given land to farm, often poor land. Then came the Depression, and the price of wheat kept falling, despite the government's promised help. And then came the emus. By one count, there were as many as twenty thousand, moving across the wheat country around Campion and wrecking the crops and the fences. The farmers were veterans. They knew what a machine gun could do. A group of them went to the Minister of Defence, Sir George Pearce, and asked for some. He agreed, on conditions: soldiers would work the guns, the state would pay for their transport, and the farmers would pay for the ammunition and food.

TITLE OPTIONS:
1. Why Did Australian Farmers Ask the Army for Machine Guns in 1932? — the question
2. 20,000 Emus Against the Wheat Farmers of Western Australia — the numbers
3. The Farmers Were Veterans. They Knew What a Machine Gun Could Do — the line
4. How the Emu War Started: Veterans, Wheat and a Minister of Defence — the origin
5. Soldiers Would Work the Guns, the Farmers Would Pay for the Bullets — the deal

DESCRIPTION:
In 1932, wheat farmers in Western Australia were in trouble. Many were First World War veterans who had been given poor land to farm, the Depression kept pushing the price of wheat down, and then came the emus: by one count, as many as twenty thousand, wrecking crops and fences around Campion.

The farmers knew what a machine gun could do. A group of them went to the Minister of Defence, Sir George Pearce, and asked for some. He agreed, on conditions: soldiers would work the guns, the state would pay for their transport, and the farmers would pay for the ammunition and food.

What happened when the soldiers and their Lewis guns arrived is in the full video, linked on this Short. Subscribe to Animated Tales for more animated stories from history, mythology, legends and the strange true corners of the past.

HASHTAGS:
#EmuWar #AustralianHistory #History #AnimatedTales

PINNED COMMENT:
Twenty thousand emus by one count, and the farmers asked for machine guns. If you had been the Minister of Defence, would you have lent them the guns, or sent them something else? Full story in the linked video ▶️

SUBTITLES:
short1.srt — 16 titlova iz `timing.json` (rečenice S01–S11), od 0:00. Važi samo ako Short kreće tačno od 0:00.

---

## 3. Deset metaka po ptici (montaža — objaviti drugi)

`short3.mp4` · 1080×1920 · 46.6s · **montaža, ne rez**: hook je Meredithov citat (S31, od „Meredith", bez „And"), koji je
u videu tek posle izveštaja; priča se zatim vraća na povlačenje trupa (S22) i drugi pohod (S23–S27), pa ide izveštaj
(S28–S29) i Beyerova ograda (S30). Preskače pitanje o medalji (S21). Kraj „…probably very inflated." ima predah ispred i
petlja se nazad na „Meredith is quoted as saying…".
Kadrovi: 24 (Meredith na nasipu brane, kolona emua kao divizija na smotri) → 18 (kamion odlazi, emui pasu) → 19 (strelac
svlači ceradu sa topa u šupi) → 20 (telegram pada, emu staje na njega) → 21 (Meredith piše izveštaj, deset čaura i pero) →
22 (perje nad praznim poljem; „A historian," još na njemu) → 23 (lupa i olovka nad izveštajem, od „Greg").
Cover frame: shot24 (Meredith mirno stoji, kolona emua prolazi iza njega), u Shortu 0:04–0:08.
Izmena ili ponovni render: `node tools/short.mjs episodes/emu-war short3 --sheet`; sve se menja u `shorts.json`.

TRANSCRIPT (kako se čuje u Shortu):
Meredith is quoted as saying that a military division with the bullet-carrying capacity of these birds would face any army in the world. On the eighth, Pearce pulled the troops out. The emus kept eating, and the Premier of Western Australia asked for help. On the thirteenth, the guns went back. The first two days brought about forty emus. By the beginning of December, the soldiers were killing about a hundred a week. On the tenth, Meredith was recalled. His report claimed 986 birds killed with 9,860 rounds, exactly ten rounds for each one. He added that another 2,500 had died of their wounds. A historian, Greg Beyer, calls the figure highly disputed and probably very inflated.

TITLE OPTIONS:
1. "Would Face Any Army in the World": The Emu War Quote Attributed to Major Meredith — the quote
2. 986 Emus, 9,860 Rounds: The Report a Historian Calls Highly Disputed — the numbers
3. Exactly Ten Rounds Per Emu? Major Meredith's Report on the Emu War — the question
4. The Army Went Back to War With the Emus. Then the Major Was Recalled — the second campaign
5. A Division With the Bullet-Carrying Capacity of Emus — the phrase

DESCRIPTION:
Major Meredith is quoted as saying that a military division with the bullet-carrying capacity of these birds would face any army in the world. In November 1932, during the Emu War in Western Australia, his troops were pulled out once. The emus kept eating, the Premier of Western Australia asked for help, and on the thirteenth the guns went back. By the beginning of December the soldiers were killing about a hundred emus a week. On the tenth of December, Meredith was recalled.

His report claimed 986 birds killed with 9,860 rounds, exactly ten rounds for each one, and another 2,500 dead of their wounds. A historian, Greg Beyer, calls the figure highly disputed and probably very inflated.

What finally stopped the emus, and who really won, is in the full video, linked on this Short. Subscribe to Animated Tales for more animated stories from history, mythology, legends and the strange true corners of the past.

HASHTAGS:
#EmuWar #MilitaryHistory #Australia #AnimatedTales

PINNED COMMENT:
986 birds with 9,860 rounds, exactly ten each. Whose number would you go with: the major's report, or the historian who calls it probably very inflated? Full story in the linked video ▶️

SUBTITLES:
short3.srt — 13 titlova, vremena iz montaže (ne iz long videa). Titlovi su ugrađeni u `short3.mp4`; fajl je samo za CC.

---

## 2. Zaglavljen top (montaža — objaviti poslednji)

`short2.mp4` · 1080×1920 · 46.8s · **montaža, ne rez**: hook je brana i top (S15 od „Meredith", bez „Two days later", pa
S16 „The gun jammed after twelve birds."), a priča se zatim vraća na dolazak u Campion (S12), prvi pogled (S13), zasedu
(S14) i kamion (S17, čije „either" sada upućuje na top iz hooka). Kraj su brojevi (S18–S19) i „…except for their dignity."
(S20) sa predahom ispred; petlja se nazad na „Meredith set up near a dam". Editor to ne ume: S15–S16 su u videu iza S14.
Kadrovi: 12 (Meredith kleči kod topa) → 12 (zid emua, od 0s) → 12 (nišandžija sa zaglavljenim topom, od 6.6s) → 09 (kamion
ulazi u Campion, Meredith na sanduku) → 10 (dogled, pa linija emua na horizontu) → 11 (farmeri raširenih ruku, jato se
rasipa) → 13 (kamion sa topom juri dva emua) → 14 (gomila čaura, pa nišandžija koji istresa još jednu) → 15 (strelac sa
beležnicom, pa farmer koji pokazuje preko polja) → 16 (Meredith kod kamiona, emu šeta iza njega).
Cover frame: shot12 (zid emua ide na top, cev sa leve strane), u Shortu 0:02–0:04.
Izmena ili ponovni render: `node tools/short.mjs episodes/emu-war short2 --sheet`; sve se menja u `shorts.json`.

TRANSCRIPT (kako se čuje u Shortu):
Meredith set up near a dam, and more than a thousand emus walked toward him. The gun jammed after twelve birds. On the second of November, Major Meredith of the Royal Australian Artillery arrived at Campion with two soldiers, two Lewis guns, and ten thousand rounds. The first emus were sighted at once, about fifty of them, out of range. The farmers tried to drive them into an ambush, but the birds split into small groups and scattered. A gun mounted on a truck was no use either, because the truck could not catch the birds. By the eighth of November, six days in, the soldiers had fired twenty-five hundred rounds. Estimates of the birds killed run from fifty to five hundred. Meredith's men had suffered no casualties, he reported, except for their dignity.

TITLE OPTIONS:
1. The Gun Jammed After Twelve Birds: The First Week of the Emu War — the jam
2. More Than a Thousand Emus Walked Toward a Machine Gun — the dam
3. Why a Truck With a Machine Gun Could Not Catch the Emus — the truck
4. 2,500 Rounds in Six Days, and Nobody Agrees How Many Emus Fell — the numbers
5. Major Meredith Arrived With Two Lewis Guns and Ten Thousand Rounds — the arrival

DESCRIPTION:
On the second of November 1932, Major Meredith of the Royal Australian Artillery arrived at Campion, Western Australia, with two soldiers, two Lewis guns and ten thousand rounds. The first emus were out of range, and the farmers' ambush only scattered them. Two days later, at a dam, more than a thousand emus walked toward the gun, and it jammed after twelve birds. A gun mounted on a truck was no use either: the truck could not catch the birds.

Six days in, the soldiers had fired twenty-five hundred rounds, and estimates of the birds killed run from fifty to five hundred. Meredith's men had suffered no casualties, he reported, except for their dignity.

Why the guns came back, and who really won the Emu War, is in the full video, linked on this Short. Subscribe to Animated Tales for more animated stories from history, mythology, legends and the strange true corners of the past.

HASHTAGS:
#EmuWar #Emus #History #AnimatedTales

PINNED COMMENT:
A jammed gun at the dam, a truck that could not catch the birds, and 2,500 rounds in six days. What would you blame first: the gun, the truck, or the plan? Full story in the linked video ▶️

SUBTITLES:
short2.srt — 13 titlova, vremena iz montaže (ne iz long videa). Titlovi su ugrađeni u `short2.mp4`; fajl je samo za CC.
