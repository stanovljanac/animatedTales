# Shorts — el-dorado

Sve vezano za Shortove živi u ovom folderu (`episodes/el-dorado/short/`): `shorts.md` (tekst za YouTube),
`shorts.json` (ulaz za `tools/short.mjs`), `shortN.mp4` (samo montaže) i `shortN.srt`.

| Short | Šta | Fajlovi |
|---|---|---|
| 1 Šest godina u pećini | **rez** za YouTube editor, 0:30.0 – 1:25.9 (55,9s): post, splav, zlato u jezero, „He was lord." | `short1.srt` |
| 2 Pozlaćeni Indijanac | **rez** za YouTube editor, 1:40.8 – 2:15.4 (34,6s): Belalcázar, ime koje putuje po mapama, Raleigh | `short2.srt` |
| 3 Zlatni splav iz Pasce | **rez** za YouTube editor, 2:34.9 – 3:05.8 (30,9s): seljak 1969, splav izliven u jednom komadu | `short3.srt` |
| 4 Sveštenik koji je pao | **montaža**, 39,3s: Freyleovo priznanje, zlatni kajmani, sveštenik ničice na obali | `short4.mp4`, `short4.srt` |

Četiri Shorta, nijedna rečenica nije u dva (S07–S19 · S24–S31 · S36–S40 · S48, S03, S42–S47, S49).
Preskočeno za long video: premisa i izvor priče (S01–S02, S04–S06), dar i trgovina (S20–S23), isušivanje jezera
(S32–S35), ograda o ceremoniji (S41) i sve od S50 (poenta o jezeru gde se zlato daje, outro). **Nijedan Short ne otkriva
kraj long videa**: „a lake where it was given away" i „the legend went around the world" ostaju samo u dugom videu.
Premisa „El Dorado was not a city. It was a man" nije hook nijednog Shorta, jer je to naslov 1 long videa (SHORT TEST).

Izvor: `final.mp4` i `narration.mp3`. Vremena su iz `timing.json`, ali je svaki rez proveren prema stvarnom govoru
(silencedetect): whisper kasni 0.1–0.17s za stvarnim početkom reči. Alat nije prijavio nijedan rez usred reči.
Svaki Short: **Related video → El Dorado long video** (YouTube Studio → Short → Details → Related video).
Linkovi u opisu i komentarima Shortsa nisu klikabilni, pa opis i pin komentar kažu „linked on this Short" / „linked
video", bez URL-a. Chaptera nema: YouTube ih na Shortsima ne prikazuje.
Naslov Shorta ne ponavlja nijedan od pet naslova long videa (`publish.md`).

Redosled objave: **4 → 3 → 2 → 1.** Short 4 staje na pitanju („He does not say why the man fell."), Short 3 na sporu
naučnika, Short 2 na Freyleovom citatu o ceni imena, a Short 1 je zaokružena priča („He was lord."), pa ide poslednji.
Short 1 je najjači hook: ako objaviš samo jedan, neka bude on.

## Ruta do Shorta

**Gotov 9:16 fajl (4)** — `short4.mp4` (1080×1920, titlovi ugrađeni, prozor prati likove).
Studio → Create → Upload videos; YouTube ga sam prepozna kao Short. Titlove ne treba slati: već su u slici;
`.srt` je samo za CC (Studio → Short → Subtitles → Add language (English) → Upload file → With timing).

**Rez u editoru (1, 2 i 3)** — Studio → Content → `final.mp4` → Editor/Shorts → iseci komad iz „U EDITORU".
Ne renderujem ih jer editor to radi sam; ako hoćeš ugrađene titlove i izrez koji prati likove, kaži pa ih renderujem
(`node tools/short.mjs episodes/el-dorado short1`). `short1.srt`, `short2.srt` i `short3.srt` važe samo ako kreneš tačno
od navedenog početka.

---

## 4. Sveštenik koji je pao (montaža — objaviti prvi)

`short4.mp4` · 1080×1920 · 39.3s · **montaža, ne rez**: hook je Freyleov citat iz pred kraj videa (S48), pa se priča
vraća na to ko je Freyle (S03 iz početka videa, S42) i ide redom do pada sveštenika. Editor to ne ume: rečenice su iz tri
dela videa. „I left him there," he wrote… daje „he" koga da imenuje: odmah sledeća rečenica kaže da je to Juan Rodríguez
Freyle. Kraj („He does not say why the man fell.") se petlja nazad na „I left him there".
Kadrovi: 34 → 02 → 30 → 31 (mula, pa zlatni odsjaj u jezeru) → 32 (od Freylea do sveštenika) → 33 → 34 (nastavak, od 3.8s).
Cover frame: shot33 (sveštenik ničice na obali, Freyle kleči pored njega), u Shortu 0:29–0:36.
Izmena ili ponovni render: `node tools/short.mjs episodes/el-dorado short4 --sheet`; sve se menja u `shorts.json`.

TRANSCRIPT (kako se čuje u Shortu):
"I left him there," he wrote, "and went back with nothing." The best-known account was written in 1636 by Juan Rodríguez Freyle, a chronicler from Bogotá. He wrote it a century after the conquest, and the Spaniards who came hunting never saw it. Freyle went hunting himself, and he confesses it. He wanted one of two golden caimans said to lie in another sacred lake, Teusacá. He flattered a priest who had once kept that shrine, and the priest led him there. When the water came into view, the priest fell face down on the ground. Freyle could not raise him, and never got another word out of him. He does not say why the man fell.

TITLE OPTIONS:
1. The Man Who Wrote Down El Dorado Went Hunting for Gold Himself — the chronicler
2. "I Left Him There, and Went Back With Nothing" — the confession
3. A Priest Fell Face Down at a Sacred Lake and Never Said Another Word — the priest
4. The Golden Caimans of Lake Teusacá — the caimans
5. Why Did the Priest Fall? A Chronicler's Strange Confession From 1636 — the question

DESCRIPTION:
"I left him there," he wrote, "and went back with nothing." Juan Rodríguez Freyle, the chronicler from Bogotá who wrote the best-known account of El Dorado in 1636, went hunting for gold himself, and he confesses it.

He wanted one of two golden caimans said to lie in a sacred lake, Teusacá. He flattered a priest who had once kept that shrine, and the priest led him there. When the water came into view, the priest fell face down on the ground. Freyle could not raise him, and never got another word out of him. He does not say why the man fell.

What Freyle wrote about El Dorado itself, the gilded man on a raft, is in the full video, linked on this Short. Subscribe to Animated Tales for more animated stories from mythology, legends, history and the ancient world.

HASHTAGS:
#ElDorado #Legends #Colombia #AnimatedTales

PINNED COMMENT:
Freyle never says why the priest fell. Fear of the sacred lake, grief for a shrine he once kept, or a refusal to lead a stranger to the gold: which do you think it was? Full story in the linked video ▶️

SUBTITLES:
short4.srt — 11 titlova, vremena iz montaže (ne iz long videa). Titlovi su ugrađeni u `short4.mp4`; fajl je samo za CC.

---

## 3. Zlatni splav iz Pasce (rez — objaviti drugi)

REZ: 2:34.92 – 3:05.83 (30.9s) · frejm 3718 – 4460
U EDITORU: početak 2:34.9, kraj 3:05.8 (ne kasnije od 3:05.9: tada počinje „And whether the ceremony"; ne ranije od
2:34.88, to je početak kadra 24, a „bury him" se završava 2:34.77).
Od „A clue turned up in a cave." do „…it was found at Pasca, not by that lake." Govor kreće 2:35.38, poslednja reč se
završava 3:05.47, pa je ~0.4s tišine na oba kraja. Short je samo 0.9s iznad donje granice od 30s, pa ga ne skraćuj.
Staje na sporu naučnika: ostaje pitanje šta je ta ceremonija, a odgovor je u dugom videu.
Cover frame: shot25 (zlatni splav, poglavica sedi u sredini, deset manjih figura oko njega), u Shortu 0:08–0:13.

TRANSCRIPT (ispravljen):
A clue turned up in a cave. In 1969 a farmer at Pasca found gold and pottery and told his priest. Among it was a gold raft twenty centimeters long: a seated chief, ten smaller figures around him, some masked, all cast in one pour. Charcoal from its mold dates it to about 1300 to 1400, before Columbus. Whether it shows Guatavita, scholars argue; it was found at Pasca, not by that lake.

TITLE OPTIONS:
1. A Farmer Found a Gold Raft in a Cave in 1969 — the find
2. A Gold Raft Cast in One Pour, a Century Before Columbus — the casting
3. Does This Gold Raft Show the Ceremony Behind El Dorado? — the question
4. Ten Small Figures Around a Seated Chief, All in Gold — the figures
5. The Clue to El Dorado That Turned Up in a Cave — the clue

DESCRIPTION:
A clue turned up in a cave. In 1969 a farmer at Pasca, in Colombia, found gold and pottery and told his priest. Among it was a gold raft twenty centimeters long: a seated chief, ten smaller figures around him, some masked, all cast in one pour.

Charcoal from its mold dates it to about 1300 to 1400, before Columbus. Whether it shows the ceremony on Lake Guatavita, the one behind the legend of El Dorado, scholars argue: it was found at Pasca, not by that lake.

What that ceremony was, as the chronicler Juan Rodríguez Freyle tells it, is in the full video, linked on this Short. Subscribe to Animated Tales for more animated stories from mythology, legends, history and the ancient world.

HASHTAGS:
#ElDorado #Muisca #Archaeology #AnimatedTales

PINNED COMMENT:
Cast in one pour, about 1300 to 1400, found at Pasca and not by Lake Guatavita. Does the gold raft show the El Dorado ceremony itself, or only a raft like it? Full story in the linked video ▶️

SUBTITLES:
short3.srt — 6 titlova iz `timing.json` (rečenice S36–S40), od 0:00. Važi samo ako Short kreće tačno od 2:34.92.

---

## 2. Pozlaćeni Indijanac (rez — objaviti treći)

REZ: 1:40.79 – 2:15.38 (34.6s) · frejm 2419 – 3249
U EDITORU: početak 1:40.8, kraj 2:15.4 (ne kasnije od 2:15.5: tada počinje „The lake kept most of its secrets"; ne
ranije od 1:40.79, to je početak kadra 17, a pre njega je kraj kadra 16).
Od „Let us go and find this gilded Indian" do „…has cost so many lives and fortunes." Govor kreće 1:40.84, poslednja reč
se završava 2:15.00. Ime „El Dorado" se u Shortu ne izgovara („The name soon left the man"), pa ga nose naslov i opis.
Cover frame: shot19 (mapa iz 17. veka, ikonica pozlaćenog čoveka koja postaje grad i jezero Parime), u Shortu 0:14–0:23.

TRANSCRIPT (ispravljen):
"Let us go and find this gilded Indian," said the conquistador Sebastián de Belalcázar. Three Spanish captains reached the highlands. They found gold and emeralds. They did not find a golden city. The name soon left the man. It became a place, then a city, then a lake called Parime, drawn on European maps for two hundred years. Walter Raleigh sailed after it twice; the second time his son died, and the king had Raleigh executed. Freyle called it a name that "has cost so many lives and fortunes."

TITLE OPTIONS:
1. "Let Us Go and Find This Gilded Indian": How the Hunt for El Dorado Began — the quote
2. How El Dorado Moved From a Man to a City to a Lake on European Maps — the map
3. Walter Raleigh Sailed After El Dorado Twice, and the King Had Him Executed — Raleigh
4. Three Spanish Captains Went Looking for a Golden City. They Found Gold and Emeralds — the captains
5. The Name That "Has Cost So Many Lives and Fortunes" — the cost

DESCRIPTION:
"Let us go and find this gilded Indian," said the conquistador Sebastián de Belalcázar, once the Spaniards had heard of El Dorado in Quito. Three Spanish captains reached the highlands. They found gold and emeralds. They did not find a golden city.

The name soon left the man. It became a place, then a city, then a lake called Parime, drawn on European maps for two hundred years. Walter Raleigh sailed after it twice; the second time his son died, and the king had Raleigh executed. The chronicler Juan Rodríguez Freyle called it a name that "has cost so many lives and fortunes."

Who the gilded man really was, and what he did on his lake, is in the full video, linked on this Short. Subscribe to Animated Tales for more animated stories from mythology, legends, history and the ancient world.

HASHTAGS:
#ElDorado #Conquistadors #History #AnimatedTales

PINNED COMMENT:
First a gilded man, then a city, then a lake on the map that no one ever reached. Which version of El Dorado would have lured you: the man, the city or the lake? Full story in the linked video ▶️

SUBTITLES:
short2.srt — 11 titlova iz `timing.json` (rečenice S24–S31), od 0:00. Važi samo ako Short kreće tačno od 1:40.79.

---

## 1. Šest godina u pećini (rez — objaviti poslednji)

REZ: 0:30.00 – 1:25.88 (55.9s) · frejm 720 – 2061
U EDITORU: početak 0:30.0, kraj 1:25.9 (ne kasnije od 1:26.0: tada počinje „It was not treasure being hoarded"; ne
ranije od 0:29.8, tada se završava „That was the custom, Freyle writes", koja bez videa ne znači ništa).
Od „An heir spent six years in a cave." do „He was lord." Govor kreće 0:30.25, poslednja reč se završava 1:25.51, pa je
~0.4s tišine na kraju. Početak pada usred kadra 05 (pogled iz pećine, nepomična kamera), pa se rez ne vidi.
Zaokružena celina, od posta do „He was lord.", i petlja se na početak. Ime „El Dorado" se u Shortu ne izgovara, pa ga
nose naslov i opis.
Cover frame: shot10 (pozlaćeni naslednik stoji na splavu, gomila zlata i smaragda kod nogu), u Shortu 0:34–0:39.

TRANSCRIPT (ispravljen):
An heir spent six years in a cave. No women, no meat, no salt, no chili. He came out only at night, to look at the moon and the stars. Then came the lake. On Lake Guatavita the people built a great raft of reeds and set four braziers on it, burning incense until the smoke dimmed the daylight. Crowds ringed the shore in feathers and gold crowns. They stripped the heir, smeared him with sticky earth, and dusted him with powdered gold until he was covered from head to foot. He stood on the raft with a heap of gold and emeralds at his feet and four chiefs beside him. Horns sounded and the shore roared until they reached the middle of the lake. Then a flag went up for silence, and he threw the gold into the water. The chiefs threw theirs. When the flag came down, the noise began again. He was lord.

TITLE OPTIONS:
1. Before He Became El Dorado, He Spent Six Years in a Cave — the cave
2. No Women, No Meat, No Salt, No Chili: The Six-Year Fast of a Muisca Heir — the fast
3. They Dusted Him in Powdered Gold, and He Threw the Gold Into the Lake — the raft
4. How a Muisca Heir Became Lord on Lake Guatavita — the ceremony
5. The Gold-Covered Man on the Raft: The Ceremony Behind El Dorado — the man

DESCRIPTION:
An heir of the Muisca spent six years in a cave: no women, no meat, no salt, no chili. He came out only at night, to look at the moon and the stars.

Then came the lake. On Lake Guatavita, in what is now Colombia, the people built a great raft of reeds with four braziers burning incense. They stripped the heir, smeared him with sticky earth and dusted him with powdered gold until he was covered from head to foot. In the middle of the lake a flag went up for silence, and he threw the gold into the water. When the flag came down, he was lord.

How this ceremony became the legend of El Dorado, and who went hunting for it, is in the full video, linked on this Short. Subscribe to Animated Tales for more animated stories from mythology, legends, history and the ancient world.

HASHTAGS:
#ElDorado #Muisca #Legends #AnimatedTales

PINNED COMMENT:
Six years in a cave, one day on the raft, and all the gold went into the lake. Which would be harder for you: the six-year fast, or throwing the gold away? Full story in the linked video ▶️

SUBTITLES:
short1.srt — 16 titlova iz `timing.json` (rečenice S07–S19), od 0:00. Važi samo ako Short kreće tačno od 0:30.00.
