# Shorts — mansa-musa

Sve vezano za Shortove živi u ovom folderu (`episodes/mansa-musa/short/`): `shorts.md` (tekst za YouTube),
`shorts.json` (ulaz za `tools/short.mjs`), `shortN.mp4` (samo montaže) i `shortN.srt`.

| Short | Šta | Fajlovi |
|---|---|---|
| 1 Poljubi zemlju | **montaža**, 41,0s: emir, tumač, odbijanje, „How may this be?", naklon Bogu | `short1.mp4`, `short1.srt` |
| 2 Dvadeset pet i dvadeset dva | **montaža**, 38,3s: brojevi al-Umarija, zlato po Kairu, „Whether it is true…" | `short2.mp4`, `short2.srt` |
| 3 Najbogatiji čovek bez novca | **rez** za YouTube editor, 2:18.8 – 3:06.9 (48,2s): put nazad, dug, Katalonski atlas | `short3.srt` |

Tri Shorta, nijedna rečenica nije u dva (S12, S05, S07–S10, S13–S18 · S25, S26, S20–S24, S27, S28 · S32–S40).
Preskočeno za long video: uvod i premisa (S01–S04), al-Umari kao izvor (S06), „The emir understood." (S11),
„Then he began to give." (S19), sumnja u brojeve (S29–S31) i sve od S41 (poenta o priči koja je ostala, outro).
**Nijedan Short ne otkriva kraj long videa**: odgovor na „da li je cena zlata stvarno pala" (Schultz, al-Maqrizi) i
„the story of the king who gave it away stayed" ostaju samo u dugom videu.

Izvor: `narration.mp3` i izvorni kadrovi iz `shots/` (montaže), `final.mp4` (rez). Vremena su iz `timing.json`, ali je
svaki rez proveren prema stvarnom govoru (silencedetect): whisper kasni 0.1–0.17s za stvarnim početkom reči.
Svaki Short: **Related video → Mansa Musa long video** (YouTube Studio → Short → Details → Related video).
Linkovi u opisu i komentarima Shortsa nisu klikabilni, pa opis i pin komentar kažu „linked on this Short" / „linked
video", bez URL-a. Chaptera nema: YouTube ih na Shortsima ne prikazuje.
Naslov Shorta ne ponavlja nijedan od pet naslova long videa (`publish.md`); naslov 3 long videa („…Refused to Kiss the
Ground, Then Filled Cairo With Gold") je zato izbegnut u Shortu 1, koji je baš o toj sceni.

Redosled objave: **2 → 3 → 1.** Short 2 staje na pitanju („Whether it is true is another matter.") na koje odgovara tek
long video; Short 3 se završava poentom o mapi, ali ostavlja dug otvoren („though other sources disagree"); Short 1 je
zaokružena scena („sat him by his own side"), pa ide poslednji.

## Ruta do Shorta

**Gotov 9:16 fajl (1 i 2)** — `short1.mp4`, `short2.mp4` (1080×1920, titlovi ugrađeni, prozor prati likove).
Studio → Create → Upload videos; YouTube ga sam prepozna kao Short. Titlove ne treba slati: već su u slici;
`.srt` je samo za CC (Studio → Short → Subtitles → Add language (English) → Upload file → With timing).

**Rez u editoru (3)** — Studio → Content → `final.mp4` → Editor/Shorts → iseci komad iz „U EDITORU".
Ne renderujem ga jer editor to radi sam; ako hoćeš ugrađene titlove i izrez koji prati likove, kaži pa ga renderujem
(`node tools/short.mjs episodes/mansa-musa short3`; alat tada pusti zvuk 1 frejm pre slike, v. niže).
`short3.srt` važi samo ako kreneš tačno od navedenog početka.

---

## 2. Dvadeset pet i dvadeset dva (montaža — objaviti prvi)

`short2.mp4` · 1080×1920 · 38.3s · **montaža, ne rez**: hook su brojevi (S25–S26, „never worth less than twenty-five…
Afterward, never more than twenty-two"), a priča se zatim vraća na Musino darivanje (S20–S23) i na al-Umarija (S24, S27).
Preskače „Then he began to give." (S19), koja bez prethodne scene visi. Kraj „Whether it is true is another matter." ima
predah ispred i petlja se nazad na „Before Musa…".
Kadrovi: 19 (terazije, od 1.8s) → 20 → 15 → 16 → 17 → 18 → 07 → 19 (al-Umari piše, od 0s) → 31 (terazije koje se ne smiruju).
Cover frame: shot15 (Musa sipa zlato u ruke gomile na ulici Kaira), u Shortu 0:10–0:13.
Izmena ili ponovni render: `node tools/short.mjs episodes/mansa-musa short2 --sheet`; sve se menja u `shorts.json`.

TRANSCRIPT (kako se čuje u Shortu):
Before Musa, a mithqal of gold, a standard weight, was never worth less than twenty-five silver dirhams. Afterward, never more than twenty-two. "He flooded Cairo with his benefactions," the emir said. "He left no court emir, nor holder of a royal office, without the gift of a load of gold." The people of Cairo bought and sold with Musa and his men, and made incalculable profits. They exchanged gold, the emir said, until its value in Egypt fell. Al-Umari had numbers. That had been so, he wrote, "for about twelve years until this day." Whether it is true is another matter.

TITLE OPTIONS:
1. Before Mansa Musa, Gold Was Worth 25 Silver Coins. Afterward, Never More Than 22 — the numbers
2. "He Left No Court Emir Without a Load of Gold" — the quote
3. How Many Silver Coins Was Gold Worth in Cairo After Mansa Musa? — the question
4. The Medieval Historian Who Counted What Mansa Musa's Gold Did to Cairo — al-Umari
5. Twelve Years of Cheap Gold in Cairo, According to One Chronicler — the twelve years

DESCRIPTION:
Before Mansa Musa, a mithqal of gold, a standard weight, was never worth less than twenty-five silver dirhams. Afterward, never more than twenty-two. So wrote the historian al-Umari, and he said it had been so "for about twelve years until this day."

In 1324 the ruler of Mali stopped in Cairo on his way to Mecca. "He flooded Cairo with his benefactions," an emir of the sultan said. "He left no court emir, nor holder of a royal office, without the gift of a load of gold." The people of Cairo bought and sold with Musa and his men, and exchanged gold until its value in Egypt fell.

Whether it is true is another matter. What the other sources say is in the full video, linked on this Short. Subscribe to Animated Tales for more animated stories from history, mythology, legends and the medieval world.

HASHTAGS:
#MansaMusa #MaliEmpire #MedievalHistory #AnimatedTales

PINNED COMMENT:
Twenty-five dirhams before, twenty-two after, for twelve years, by one historian's count. Would you trust a single chronicler's numbers, or wait for a second source? Full story in the linked video ▶️

SUBTITLES:
short2.srt — 12 titlova, vremena iz montaže (ne iz long videa). Titlovi su ugrađeni u `short2.mp4`; fajl je samo za CC.

---

## 3. Najbogatiji čovek bez novca (rez — objaviti drugi)

REZ: 2:18.79 – 3:06.96 (48.2s) · frejm 3331 – 4487
U EDITORU: početak 2:18.8, kraj 3:06.9 (ne kasnije od 3:07.0: tada kreće „So nobody can say for certain"; ne ranije od
2:18.79, to je početak kadra 24, a pre njega je kraj kadra 23).
Od „What the gold did cost was Musa himself." do „The mapmaker said something smaller: richest of those lands."
Kadar 24 i prva reč počinju skoro zajedno: govor kreće 2:18.75, rez slike je 2:18.79, pa rez u editoru odseče ~0.04s
mekog početka „What". To se ne čuje kao greška; ako ti zasmeta, render alatom pušta zvuk pre slike i to rešava.
Poslednja reč se završava 3:06.59, pa je ~0.4s tišine na kraju.
Cover frame: shot29 (Katalonski atlas izbliza: kralj sa krunom i grumenom zlata u ruci), u Shortu 0:34–0:39.

TRANSCRIPT (ispravljen):
What the gold did cost was Musa himself. On the road back from Mecca, many of his pilgrims died of cold, hunger and bandits, and much of his baggage was lost. With his money gone, he borrowed from Cairo's merchants and sold what he had bought there. Al-Umari and Ibn Khaldun both say the lenders were never repaid, or only in part, though other sources disagree. The story kept traveling. Around 1375, a mapmaker on Majorca drew him in the Catalan Atlas, with gold in his hand. The caption calls him "the richest and noblest of all these lands." Today he is called the richest man who ever lived. The mapmaker said something smaller: richest of those lands.

TITLE OPTIONS:
1. The "Richest Man Who Ever Lived" Ran Out of Money on the Way Home — the debt
2. Mansa Musa Borrowed From Cairo's Merchants, and Some Say He Never Paid Them Back — the lenders
3. What the Catalan Atlas Really Says About Mansa Musa — the map
4. Richest Man Who Ever Lived? The Mapmaker Who Drew Mansa Musa Said Something Smaller — the caption
5. A King Drawn With Gold in His Hand: Majorca, Around 1375 — the atlas

DESCRIPTION:
Mansa Musa is called the richest man who ever lived. Yet on the road back from Mecca, many of his pilgrims died of cold, hunger and bandits, and much of his baggage was lost. With his money gone, he borrowed from Cairo's merchants and sold what he had bought there. Al-Umari and Ibn Khaldun both say the lenders were never repaid, or only in part, though other sources disagree.

Around 1375, a mapmaker on Majorca drew him in the Catalan Atlas, with gold in his hand. The caption calls him "the richest and noblest of all these lands": richest of those lands, not of all time.

How Musa's gold arrived in Cairo, and what it did to the price of gold there, is in the full video, linked on this Short. Subscribe to Animated Tales for more animated stories from history, mythology, legends and the medieval world.

HASHTAGS:
#MansaMusa #CatalanAtlas #MedievalHistory #AnimatedTales

PINNED COMMENT:
Gold in his hand on the map, debts behind him in Cairo. Which picture of Mansa Musa is closer to the truth: the king on the map, or the borrower on the road home? Full story in the linked video ▶️

SUBTITLES:
short3.srt — 13 titlova iz `timing.json` (rečenice S32–S40), od 0:00. Važi samo ako Short kreće tačno od 2:18.79.

---

## 1. Poljubi zemlju (montaža — objaviti poslednji)

`short1.mp4` · 1080×1920 · 41.0s · **montaža, ne rez**: hook „At court, Musa would have to kiss the ground." (S12) ide
ispred, pa se priča vraća na emira koji ga dočekuje (S05). Preskače al-Umarija kao izvor (S06) i „The emir understood."
(S11): posle hooka je jasno šta je emir razumeo, a bez nje S10 → S13 teče. Editor to ne ume.
Zaokruženo: od dočeka do „The sultan half rose and sat him by his own side."
Kadrovi: 11 (dvorani ljube pod, od 1.4s) → 06 → 08 → 09 → 10 (od emira do Muse) → 12 → 13 (Musa, pa tumač koji šapuće) → 14
(naklon, pa sultan).
Cover frame: shot14 (Musa se klanja čelom do mermernog poda, sultan na prestolu), u Shortu 0:33–0:37.
Izmena ili ponovni render: `node tools/short.mjs episodes/mansa-musa short1 --sheet`; sve se menja u `shorts.json`.

TRANSCRIPT (kako se čuje u Shortu):
At court, Musa would have to kiss the ground. The sultan, al-Nasir, sent an emir to meet him. Musa spoke to him only through an interpreter, though his Arabic was perfect. He sent many loads of raw gold to the sultan's treasury. But when the emir urged him to visit the sultan himself, he refused. "I came for the pilgrimage and nothing else," he said. The emir kept pressing, and at last Musa agreed. In the sultan's presence they told him: kiss the ground. "How may this be?" said Musa. A man beside him whispered something. "I make obeisance to God who created me," he said, and bowed. The sultan half rose and sat him by his own side.

TITLE OPTIONS:
1. "How May This Be?" Mansa Musa Before the Sultan of Cairo — the question
2. The King of Mali Was Told to Kiss the Ground. He Bowed to God Instead — the bow
3. Mansa Musa Spoke Through an Interpreter, Though His Arabic Was Perfect — the interpreter
4. "I Came for the Pilgrimage and Nothing Else": Mansa Musa in Cairo, 1324 — the refusal
5. The Sultan Half Rose and Sat the King of Mali by His Side — the ending

DESCRIPTION:
In 1324 Mansa Musa, the ruler of Mali, reached Cairo on his way to Mecca. At court, he would have to kiss the ground before the sultan. The sultan, al-Nasir, sent an emir to meet him. Musa spoke to him only through an interpreter, though his Arabic was perfect, and refused to visit the sultan: "I came for the pilgrimage and nothing else."

When at last he came, they told him: kiss the ground. A man beside him whispered something. "I make obeisance to God who created me," Musa said, and bowed. The sultan half rose and sat him by his own side.

What Musa did in Cairo next, and what one chronicler says it did to the price of gold, is in the full video, linked on this Short. Subscribe to Animated Tales for more animated stories from history, mythology, legends and the medieval world.

HASHTAGS:
#MansaMusa #MaliEmpire #History #AnimatedTales

PINNED COMMENT:
Told to kiss the ground, he bowed to God instead, and the sultan sat him by his side. Who handled that moment better: Musa, or the sultan? Full story in the linked video ▶️

SUBTITLES:
short1.srt — 12 titlova, vremena iz montaže (ne iz long videa). Titlovi su ugrađeni u `short1.mp4`; fajl je samo za CC.
