# Shorts — buffalo-jump

Sve vezano za Shortove živi u ovom folderu (`episodes/buffalo-jump/short/`): `shorts.md` (tekst za YouTube),
`shorts.json` (ulaz za `tools/short.mjs`), `shortN.mp4` (samo montaže) i `shortN.srt`.

| Short | Šta | Fajlovi |
|---|---|---|
| 1 Trik izgubljenog teleta | **montaža**, 50,9s: pitanje iz uvoda, „They persuaded it", pa runneri, vučje kože, plač teleta, krave idu ka linijama | `short1.mp4`, `short1.srt` |
| 2 Nije bio stampedo | **montaža**, 49,1s: Brinkova teorija ispred, pa ljudi iza hrpa, strpljenje, trk niz padinu, „They fell." | `short2.mp4`, `short2.srt` |
| 3 Nijedan nije smeo da pobegne | **rez** za YouTube editor, 3:35.0 – 4:12.45 (37,5s): pravilo, „waste", razlog lovaca, žalfija u lobanjama | `short3.srt` |
| 4 Otkud ime Head-Smashed-In | **montaža**, 39,9s: „Today, Head-Smashed-In is a World Heritage Site", pa predanje Piikani i primedba starešina | `short4.mp4`, `short4.srt` |

Četiri Shorta, nijedna rečenica nije u dva: Short 1 = S01–S04, S15–S21 · Short 2 = S29, S30, S24–S28, S31–S34 ·
Short 3 = S42–S49 · Short 4 = S65 (do „Site"), S50–S57.
Preskočeno za long video: mesto, hrpe i vetar (S05–S14), zmija (S22–S23), rane i težina ulova (S35–S41) i sve od S58
(konji, Fidler, kraj lova, 1912, muzej, poslednja dva reda).
**Nijedan Short ne otkriva kraj long videa**: šta je okončalo lov (konji, „It ended when the hunters became faster") ostaje
samo u dugom videu. Short 4 uzima samo početak S65 („…is a World Heritage Site"), bez muzeja i bez S66–S67.

Izvor: `narration.mp3` i izvorni kadrovi iz `shots/` (montaže), `final.mp4` (rez). Vremena su iz `timing.json`, a rez 3 je
proveren prema stvarnom govoru (silencedetect): tišina 3:34.53–3:35.07 na početku i 4:12.25–4:12.81 na kraju.
Svaki Short: **Related video → buffalo-jump long video** (YouTube Studio → Short → Details → Related video).
Linkovi u opisu i komentarima Shortsa nisu klikabilni, pa opis i pin komentar kažu „linked on this Short" / „linked
video", bez URL-a. Chaptera nema: YouTube ih na Shortsima ne prikazuje.
Nijedan naslov Shorta ne ponavlja nijedan od pet naslova long videa (`publish.md`).

Redosled objave: **1 → 4 → 3 → 2.** Short 1 staje na kravama koje idu „toward the wide end of the lanes" (gde vode linije i
šta čeka na kraju ostaje za long video). Short 4 se završava primedbom starešina da priča pripada drugom skoku (otvoreno
pitanje). Short 3 je zaokružen („…so that the people themselves could continue."), a Short 2 je vrhunac lova sa poentom
„They fell.", pa ide poslednji.

**Deca:** Short 2 izgovara „Men, women and children." (S25), ali u kadru (shot 21) su samo odrasli, kao i u long videu
(Flow filter, `notes.md`). Mladić iz predanja (Short 4) je u kadrovima 43–44 mala figura s leđa i silueta.

## Ruta do Shorta

**Gotov 9:16 fajl (1, 2 i 4)** — `short1.mp4`, `short2.mp4`, `short4.mp4` (1080×1920, titlovi ugrađeni, prozor prati
likove). Studio → Create → Upload videos; YouTube ga sam prepozna kao Short. Titlove ne treba slati: već su u slici;
`.srt` je samo za CC (Studio → Short → Subtitles → Add language (English) → Upload file → With timing).

**Rez u editoru (3)** — Studio → Content → long video → Editor/Shorts → iseci komad iz „U EDITORU".
Ne renderujem ga jer editor to radi sam; ako hoćeš ugrađene titlove i izrez koji prati likove, kaži pa ga renderujem
(`node tools/short.mjs episodes/buffalo-jump short3`; `crops` po kadru su već u `shorts.json`).
`short3.srt` važi samo ako kreneš tačno od 3:35.0.

---

## 1. Trik izgubljenog teleta (montaža — objaviti prvi)

`short1.mp4` · 1080×1920 · 50.9s · **montaža, ne rez**: hook je pitanje iz uvoda (S01), pa „hunters solved it" (S02) i
„They did not chase the herd. They persuaded it." (S03–S04, sa predahom ispred); priča zatim skače na runnere (S15–S21,
u videu 1:15–1:49) i preskače mesto, hrpe i vetar (S05–S14). Kraj „…toward the wide end of the lanes." ostavlja pitanje
kuda vode linije.
Kadrovi: 01 (lovac sa kopljem mali, stado ogromno) → 02 (bikova glava blizu, prazna ruka) → 03 (basen odozgo, lovci u
koloni) → 04 (runner leži u vučjoj koži, stado u daljini) → 14 (runneri u dimu žalfije) → 15 (runner navlači vučju kožu)
→ 16 (puzi kao vuk kroz travu) → 17 (runner doziva, krava podiže glavu) → 18 (krave idu za runnerom između hrpa).
Cover frame: shot18 (runner u vučjoj koži ispred, krava i kolona iza), u Shortu 0:43–0:50.
Izmena ili ponovni render: `node tools/short.mjs episodes/buffalo-jump short1 --sheet`; sve se menja u `shorts.json`.

TRANSCRIPT (kako se čuje u Shortu):
How do you move a herd of animals that weigh ten times what you do, run much faster than you, and have horns, when you have no horse and no rifle? On the plains of what is now Alberta, hunters solved it for nearly six thousand years. They did not chase the herd. They persuaded it. The hunt began with ceremony, and with young men called buffalo runners. They put on wolf hides, or the skins of bison calves, and rubbed themselves with sage and fat to hide their scent. Then they crept toward the herd, staying downwind. They did not move like men. They moved like animals. Some of them cried out like a calf that has lost its mother, and a cow cannot ignore that sound. The cows raised their heads and followed the lost calves, one slow step at a time, toward the wide end of the lanes.

TITLE OPTIONS:
1. They Wore Wolf Skins and Cried Like a Lost Calf — the disguise
2. How Hunters Moved a Bison Herd Without Chasing It — the question
3. The Lost Calf Trick That Moved Whole Bison Herds — the trick
4. Why a Bison Cow Cannot Ignore This Sound — the instinct
5. Buffalo Runners: The Hunters Who Moved Like Animals — the people

DESCRIPTION:
How do you move a herd of animals ten times your weight, faster than you and armed with horns, with no horse and no rifle? On the plains of what is now Alberta, hunters did not chase the bison. They persuaded them.

Young buffalo runners put on wolf hides or the skins of bison calves, hid their scent with sage and fat, and cried like a calf that has lost its mother. The cows came looking.

Where the herd was led, and what waited at the end, is in the full video about Head-Smashed-In Buffalo Jump, linked on this Short. Subscribe to Animated Tales for more animated stories from history, mythology, legends and the way people lived long ago.

HASHTAGS:
#BuffaloJump #Bison #History #AnimatedTales

PINNED COMMENT:
A cow cannot ignore the cry of a lost calf, and the buffalo runners knew it. Which job would you rather have: crying like a calf in front of the herd, or waiting for it at the end? Full story in the linked video ▶️

SUBTITLES:
short1.srt — iz `timing.json`, vremena Shorta (montaža), od 0:00.

---

## 4. Otkud ime Head-Smashed-In (montaža — objaviti drugi)

`short4.mp4` · 1080×1920 · 39.9s · **montaža, ne rez**: hook je ime mesta iz S65, sečeno posle „Site"
(„Today, Head-Smashed-In is a World Heritage Site,"), jer delu S50–S57 inače fali engleski naziv; priča se zatim vraća na
predanje (S50–S55) i primedbu starešina (S56–S57, sa predahom ispred). Bez muzeja, Crowshoea i kraja long videa.
Kadrovi: 55 (muzej u litici, starešina na klupi) → 42 (starešina pokazuje litcu, pa litica) → 43 (mladić ide uz liticu,
pa sedi u udubljenju) → 44 (mladić u udubljenju s leđa, pa gomila ispred otvora) → 45 (lovci vuku užad) → 46 (starešine
pokazuju drugu liticu, arheolog sluša) → 47 (lice starešine).
Cover frame: shot42 (starešina pokazuje ka litici), u Shortu 0:04–0:10.
Izmena ili ponovni render: `node tools/short.mjs episodes/buffalo-jump short4 --sheet`; sve se menja u `shorts.json`.

TRANSCRIPT (kako se čuje u Shortu):
Today, Head-Smashed-In is a World Heritage Site. The place has a name with a story. In the Blackfoot language, it is called Estipah-skikikini-kots. According to a tradition of the Piikani, one of the Blackfoot peoples, a young man too young to join the hunt wanted to watch the herd fall. He hid under a ledge at the foot of the cliff. The animals piled up until they reached his hiding place. When the hunters pulled them away, they found him crushed against the rock. Today, some Blackfoot elders say the story is true, but belongs to another jump, and the name was given to the wrong place. "We always just called it the buffalo jump," they told Brink.

TITLE OPTIONS:
1. Why Is It Called Head-Smashed-In? — the question
2. The Blackfoot Story Behind Head-Smashed-In's Name — the tradition
3. A Young Man Hid Under the Cliff to Watch the Herd Fall — the scene
4. Head-Smashed-In: A True Story at the Wrong Cliff? — the twist
5. The Strangest Place Name on the Canadian Plains, Explained — the name

DESCRIPTION:
Today, Head-Smashed-In is a World Heritage Site. In the Blackfoot language it is called Estipah-skikikini-kots, and the name has a story.

According to a tradition of the Piikani, one of the Blackfoot peoples, a young man too young to join the hunt hid under a ledge at the foot of the cliff to watch the herd fall. When the hunters pulled the animals away, they found him crushed against the rock. Some Blackfoot elders say the story is true, but belongs to another jump.

How the hunt itself worked is in the full video, linked on this Short. Subscribe to Animated Tales for more animated stories from history, mythology, legends and the way people lived long ago.

HASHTAGS:
#HeadSmashedIn #Blackfoot #History #AnimatedTales

PINNED COMMENT:
Some elders say the story is true, but the name landed on the wrong cliff. Which do you find stranger: the story itself, or the mix-up? Full story in the linked video ▶️

SUBTITLES:
short4.srt — iz `timing.json`, vremena Shorta (montaža), od 0:00.

---

## 3. Nijedan nije smeo da pobegne (rez — objaviti treći)

REZ: 3:35.00 – 4:12.45 (37.45s) · frejm 5160 – 6059
U EDITORU: početak 3:35.0 (ne ranije: do 3:35.0 traje kadar 35 sa slojevima kostiju, a „One" kreće 3:35.07), kraj 4:12.4
(ne kasnije od 4:12.6: tada kreće kadar 42 i „The place has a name"; ne ranije od 4:12.3, tada se završava „continue").
Od „One rule drew the condemnation of many Europeans." do „…so that the people themselves could continue."
Cover frame: shot40 (izbeljena lobanja bizona sa žalfijom u očnim dupljama, ruka lovca), u Shortu 0:24–0:31.

TRANSCRIPT (ispravljen):
One rule drew the condemnation of many Europeans. Every animal driven to the cliff had to die, even when there was more meat than anyone could use. The Europeans called it waste. The hunters' reasoning was different. They believed that bison were aware, and remembered. An animal that escaped would carry the secret of the trap back to other herds, and the next hunt would fail. One traveler found bison skulls with sage stuffed into the eye sockets and nostrils, so that they could not warn the living herds. For the hunters, Brink writes, the killing continued so that the people themselves could continue.

TITLE OPTIONS:
1. Why No Bison Was Allowed to Escape the Cliff — the rule
2. Europeans Called It Waste. The Hunters Had a Reason — the two sides
3. Skulls With Sage in Their Eyes: A Hunting Belief — the image
4. An Escaped Bison Would Warn the Other Herds — the belief
5. The Bison Hunt Rule That Shocked European Travelers — the clash

DESCRIPTION:
One rule of the buffalo jump drew the condemnation of many Europeans: every animal driven to the cliff had to die, even when there was more meat than anyone could use. They called it waste.

The hunters believed that bison were aware and remembered, and that an animal that escaped would carry the secret of the trap back to other herds. One traveler found bison skulls with sage stuffed into the eye sockets and nostrils, so that they could not warn the living herds.

How the hunt at Head-Smashed-In Buffalo Jump worked, from the first step to the last, is in the full video, linked on this Short. Subscribe to Animated Tales for more animated stories from history, mythology, legends and the way people lived long ago.

HASHTAGS:
#BuffaloJump #Blackfoot #History #AnimatedTales

PINNED COMMENT:
The Europeans saw waste; the hunters saw a herd that remembers. Which detail surprised you more: the rule itself, or the sage in the skulls? Full story in the linked video ▶️

SUBTITLES:
short3.srt — iz `timing.json` (rečenice S42–S49), od 0:00. Važi samo ako Short kreće tačno od 3:35.0.

---

## 2. Nije bio stampedo (montaža — objaviti poslednji)

`short2.mp4` · 1080×1920 · 49.1s · **montaža, ne rez**: hook je Brinkova teorija (S29–S30: linija od dvesta bizona ne ubije
nijednog, zbijeno stado ubije sve), koja je u videu posle ljudi iza hrpa; priča se zatim vraća na skrivene ljude (S24–S26,
sa predahom ispred), „It was not a stampede" (S27–S28), trk niz padinu (S31–S32) i poentu „The bison did not jump. They
fell." (S33–S34, sa predahom ispred). Preskače zmiju (S22–S23) i lovce ispod litice (S35).
Kadrovi: 24 (razvučena linija bizona, prvi staje pred ivicom) → 25 (zbijeno stado na ivici) → 21 (ljudi čuče iza hrpa) →
22 (ustaju i mašu ogrtačima) → 23 (zbijeno stado u prolazu) → 26 (stado juri niz padinu) → 27 (vođa na ivici) → 28
(prašina nad ivicom litice, silueta bizona).
Cover frame: shot25 (zbijeno stado na samoj ivici litice), u Shortu 0:08–0:11.
Izmena ili ponovni render: `node tools/short.mjs episodes/buffalo-jump short2 --sheet`; sve se menja u `shorts.json`.

TRANSCRIPT (kako se čuje u Shortu):
The archaeologist Jack Brink describes a theory: if a straggling line of two hundred bison reaches the edge, you kill none of them. If a tight pack of two hundred does, you kill them all. Behind the cairns, people waited, hidden. Men, women and children. When the herd had passed, they stood up behind it, closing the way back, and along the lanes they waved robes to turn aside any animal that strayed. It was not a stampede. It was patience, in short bursts and long pauses, because the herd had to reach the cliff as one tight pack. Only at the very end did the hunters let the herd run: downhill, around a curve that hid the cliff. The leaders saw the edge too late, and the animals behind them pushed them over. The bison did not jump. They fell.

TITLE OPTIONS:
1. The Bison Did Not Jump. They Fell. — the line
2. It Wasn't a Stampede: How a Whole Herd Reached the Cliff — the method
3. Two Hundred Bison in a Line Kill None. In a Pack, All — the theory
4. Hidden Behind Stones: The Patience of the Buffalo Jump — the people
5. A Curve That Hid the Cliff: The Last Seconds of a Bison Drive — the edge

DESCRIPTION:
The archaeologist Jack Brink describes a theory: if a straggling line of two hundred bison reaches the edge of the cliff, you kill none of them; if a tight pack does, you kill them all. So the buffalo jump was not a stampede.

Men, women and children hid behind lines of stone cairns, stood up behind the herd and waved robes to keep it together. Only at the very end did the hunters let it run, downhill, around a curve that hid the cliff.

The whole story of Head-Smashed-In Buffalo Jump, from the wolf-hide runners to the place's strange name, is in the full video, linked on this Short. Subscribe to Animated Tales for more animated stories from history, mythology, legends and the way people lived long ago.

HASHTAGS:
#BuffaloJump #HeadSmashedIn #History #AnimatedTales

PINNED COMMENT:
A straggling line kills none, a tight pack kills them all. Which job would you have wanted: hiding behind the cairns, or turning the herd with a robe? Full story in the linked video ▶️

SUBTITLES:
short2.srt — iz `timing.json`, vremena Shorta (montaža), od 0:00.
