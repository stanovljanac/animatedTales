# Shorts — pompeii

Sve vezano za Shortove živi u ovom folderu (`episodes/pompeii/short/`): `shorts.md` (tekst za YouTube), `shorts.json` (ulaz za
`tools/short.mjs`), `shortN.mp4` (samo montaže) i `shortN.srt`.

| Short | Šta | Fajlovi |
|---|---|---|
| 1 Osamnaest sati | **montaža**, 46,8s: moglo se otići, a krov deluje sigurno | `short1.mp4`, `short1.srt` |
| 2 Plinijeva večera | **montaža**, 51,5s: brodovi ka planini, pa kupanje, večera i hrkanje | `short2.mp4`, `short2.srt` |
| 3 Zlatna narukvica | **montaža**, 43,9s: „majka i dete", gips, pa DNK | `short3.mp4`, `short3.srt` |
| 4 Uzeo ju je za ruku | **rez** za YouTube editor, 7:26.3 – 8:07.6 (41,3s): Plinije Mlađi i majka | `short4.srt` |

Četiri Shorta, nijedna rečenica nije u dva (S01–S04, S54–S63, S88 · S37, S45, S48, S68–S75, S78 · S133–S143 · S106–S115).
**Šta ostaje samo u dugom videu:** priča o pogrešnom datumu (S26–S34), šta se desilo sa Plinijem Starijim (S79–S87, S116–S121), jutro u
Pompeji i Herkulaneum (S89–S105), koliko je ljudi preživelo (S122–S128) i ceo odgovor na pitanje zašto su ostali (S144–S153).

Datum nije dobio Short: priča je na tabli sa karticama, koju prozor 9:16 seče usred teksta.

Izvor: `narration.mp3` i izvorne slike iz `shots/` (montaže), `final.mp4` (rez). **Natpisi iz `fx.json` nisu u montažama**, jer su nacrtani
za 16:9. Short 3 koristi desnu stranu Vox scena `dna` i `hollows`; njihov potpis „Drawings, not the actual casts" ostaje van
prozora, pa isto stoji u opisu. **Opis tog Shorta ne skraćivati.**

Svaki Short: **Related video → Pompeii long video** (YouTube Studio → Short → Details → Related video). Linkovi u opisu i
komentarima Shortsa nisu klikabilni, pa tekst kaže „linked on this Short" / „linked video", bez URL-a. Chaptera nema.
Plejliste iste kao za dugi video: Documentaries i Rome History.
Nijedan naslov Shorta ne ponavlja nijedan od pet naslova long videa (`publish.md`).

Redosled objave: **1 → 2 → 4 → 3.** Prva dva staju usred priče i vode u dugi video; 3 je zaokružen i ide poslednji.

## Ruta do Shorta

**Gotov 9:16 fajl (1, 2, 3)** — 1080×1920, titlovi ugrađeni, prozor prati likove. Studio → Create → Upload videos; YouTube ga sam
prepozna kao Short. `.srt` je samo za CC (Studio → Short → Subtitles → Add language (English) → Upload file → With timing).

**Rez u editoru (4)** — Studio → Content → long video → Editor/Shorts → iseci komad iz „U EDITORU". U tom delu nema natpisa, pa
ih izrez ne seče.

---

## 1. Osamnaest sati (montaža — objaviti prvi)

`short1.mp4` · 1080×1920 · 46,8s · **montaža, ne rez**: početak dugog videa (S01–S04), pa skok na izbor u gradu (S54–S63) i na kraj noći
(S88). Kraj „…the worst had not yet come." je cliffhanger.
Kadrovi: 01 (planina) → 02 (kamenje na ulici) → 03 (kapija) → 35 (čovek pod plaštom) → 36 (vrata iznutra) → 37 (sanduk na motki) → 38
(prevrnut sanduk) → 39 (porodica pod krovom) → 40 (krov popušta) → 58 (grad noću).
Cover frame: shot39 (troje uz lampu, gledaju u plafon), u Shortu 0:33–0:36.
Izmena ili ponovni render: `node tools/short.mjs episodes/pompeii short1 --sheet`.

TRANSCRIPT (kako se čuje u Shortu):
Vesuvius did not bury Pompeii in a single moment. First it rained stones on the town, for about eighteen hours. For much of that time, a person could still walk away. Many did. Imagine the choice. The sky is dark. The streets are filling up. Outside, rocks are dropping out of the air. Inside, there is a roof. Many people left. According to the historian Steven Tuck, one family carried off a strongbox full of their financial records, and then dumped it beside the road, about a mile outside the city. Others took shelter and waited for it to pass. It was a reasonable thing to do. But every hour, the weight on the roofs grew, and roofs began to fall in. In Pompeii, the night was ending, and the worst had not yet come.

TITLE OPTIONS:
1. Pompeii: Rocks Outside, a Roof Inside. What Would You Do? — the choice
2. It Rained Stones on Pompeii for About Eighteen Hours — the hook
3. The Family That Dumped Its Strongbox Outside Pompeii — the strongbox
4. Why Hiding Indoors in Pompeii Seemed Like a Good Idea — the roof
5. Vesuvius Did Not Bury Pompeii in a Single Moment — the correction

DESCRIPTION:
Vesuvius did not bury Pompeii in a single moment. First it rained stones on the town for about eighteen hours, and for much of that time a person could still walk away.

Many did. According to the historian Steven Tuck, one family carried off a strongbox full of financial records and dumped it beside the road, about a mile outside the city. Others took shelter and waited, while the weight on the roofs grew every hour.

What came at the end of that night, and who survived it, is in the full video, linked on this Short. Subscribe to Animated Tales for more animated stories from history, mythology and legends.

HASHTAGS:
#Pompeii #Vesuvius #AncientRome #AnimatedTales

PINNED COMMENT:
You can carry one thing out of Pompeii: the money, the papers or the food. Which one, and how far do you get before you drop it? The full story is in the linked video ▶️

SUBTITLES:
short1.srt — vremena iz montaže (ne iz long videa). Titlovi su ugrađeni u `short1.mp4`; fajl je samo za CC.

---

## 2. Plinijeva večera (montaža — objaviti drugi)

`short2.mp4` · 1080×1920 · 51,5s · **montaža, ne rez**: S37 je sečena na „Pliny the Elder was in command of the Roman fleet", da Short odmah
kaže ko je on. Kraj je hrkanje kroz vrata: gledalac ne zna da li će se probuditi na vreme.
Kadrovi: 24 (Plinije na pristaništu) → 30 (poruka) → 28 (galija) → 44 (kamenje na palubi) → 45 (kormilar, pa Plinije koji odbija) → 44 (pramac) → 47
(Pomponijan i brod) → 48 (kupatilo) → 49 (večera, pa uplašeni gosti) → 52 (vrata sobe).
Cover frame: shot49 (Plinije sa čašom na večeri), u Shortu 0:40–0:42.
Izmena ili ponovni render: `node tools/short.mjs episodes/pompeii short2 --sheet`.

TRANSCRIPT (kako se čuje u Shortu):
Pliny the Elder was in command of the Roman fleet. A woman named Rectina, whose house lay just beneath the mountain, was begging to be saved. He launched the galleys and sailed toward the place everyone else was fleeing. Ash and hot stones fell on the decks, and the sea had suddenly turned shallow. The helmsman advised turning back. The commander refused. "Fortune favours the bold," he said, and he turned for Stabiae, a town farther down the coast, where his friend Pomponianus lived. Pomponianus had already loaded his belongings on a ship. But the wind was blowing toward the land, and he could not leave. His visitor's answer to this was to take a bath. Then he sat down to dinner in good spirits, or at least he acted as if he were. Then he went to bed, and he slept so deeply that people outside the door could hear him snore.

TITLE OPTIONS:
1. Vesuvius Was Erupting. Pliny the Elder Took a Bath — the bath
2. Pliny the Elder Sailed Toward the Volcano Everyone Else Was Fleeing — the voyage
3. "Fortune Favours the Bold": The Roman Commander Who Refused to Turn Back — the quote
4. He Snored Through the Eruption of Vesuvius — the snore
5. Was Pliny the Elder Brave, or Just Pretending? — the question

DESCRIPTION:
When Vesuvius erupted in the year 79, Pliny the Elder was in command of the Roman fleet across the bay. A woman named Rectina, whose house lay just beneath the mountain, begged to be saved, so he launched the galleys and sailed toward the place everyone else was fleeing.

Ash and hot stones fell on the decks. "Fortune favours the bold," he said, and turned for Stabiae. There he took a bath, had dinner in good spirits, or acted as if he were, and slept so deeply that people outside the door could hear him snore.

What happened when they woke him is in the full video, linked on this Short. Subscribe to Animated Tales for more animated stories from history, mythology and legends.

HASHTAGS:
#PlinyTheElder #Vesuvius #AncientRome #AnimatedTales

PINNED COMMENT:
A bath, a good dinner and a nap under an erupting volcano. Courage, or a very good act for his frightened friends? What happened next is in the linked video ▶️

SUBTITLES:
short2.srt — vremena iz montaže (ne iz long videa). Titlovi su ugrađeni u `short2.mp4`; fajl je samo za CC.

---

## 4. Uzeo ju je za ruku (rez — objaviti treći)

REZ: 7:26.29 – 8:07.58 (41,3s)
U EDITORU: početak 7:26.3, kraj 8:07.6 (ne kasnije od 8:07.9: tada kreće „His uncle never came home.").
Od „At Misenum, the young Pliny found that his quiet evening did not last." do „…everything lay under deep ash, like snow."
Cover frame: shot77 (mladić vuče majku za ruku, crni oblak iza njih), u Shortu 0:18–0:24. Središnji izrez drži majku i ruke, a Plinije
je delom van kadra; ako editor dozvoljava, pomeri izrez malo ulevo.

TRANSCRIPT:
At Misenum, the young Pliny found that his quiet evening did not last. The night shocks grew so violent that he and his mother moved out into the courtyard. At dawn, they finally fled the town with a terrified crowd. Behind them, a black cloud was rolling over the ground. His mother begged him to run on without her. He took her hand and made her walk faster. In the darkness, he says, people called out for their parents, their children, their wives. Some were certain there were no gods left, and that this night would never end. It did end. When the light came back, everything lay under deep ash, like snow.

TITLE OPTIONS:
1. His Mother Begged Him to Run Without Her: Pliny the Younger, 79 AD — the plea
2. "No Gods Left": What Pliny the Younger Heard in the Dark — the voices
3. The Black Cloud That Chased Pliny the Younger and His Mother — the cloud
4. An Eyewitness Describes the Morning After Vesuvius Erupted — the witness
5. Would You Leave Her Behind? Pliny's Choice Under Vesuvius — the question

DESCRIPTION:
Across the bay from Vesuvius, at Misenum, the young Pliny and his mother sat out the night in a courtyard while the ground shook. At dawn they fled the town with a terrified crowd, and a black cloud came rolling over the ground behind them.

His mother begged him to run on without her. He took her hand and made her walk faster. In the darkness, he wrote, people called out for their parents, their children and their wives.

What happened in Pompeii that same morning is in the full video, linked on this Short. Subscribe to Animated Tales for more animated stories from history, mythology and legends.

HASHTAGS:
#PlinyTheYounger #Vesuvius #AncientRome #AnimatedTales

PINNED COMMENT:
She told him to run and save himself. He took her hand instead. Which of the two was braver? The full story is in the linked video ▶️

SUBTITLES:
short4.srt — iz `timing.json` (rečenice S106–S115). Važi samo ako Short kreće od 7:26.29.

---

## 3. Zlatna narukvica (montaža — objaviti poslednji)

`short3.mp4` · 1080×1920 · 43,9s · **montaža, ne rez**: hook je S139 („…long believed to be a mother"), pa kako je gips nastao, pa DNK.
Kraj „Naturally, we gave them stories." se petlja u početak.
Kadrovi: scena `dna` (odlivak, narukvica u krugu) → 94 (Fiorelli) → scena `hollows` (telo, šupljina, gips) → 96 (fotografija odlivaka, oko
1875) → scena `dna` (MOTHER? → A MAN → NOT RELATED → dve figure → MALE) → 98 (gipsana ruka).
Cover frame: scena `dna` sa natpisom „A MAN", u Shortu 0:33–0:34.
Izmena ili ponovni render: `node tools/short.mjs episodes/pompeii short3 --sheet`.

TRANSCRIPT (kako se čuje u Shortu):
An adult with a golden bracelet, holding a child, was long believed to be a mother. Giuseppe Fiorelli, who took charge of the excavations in 1863, understood what the strange hollows in the ash were. Bodies had been sealed there and had slowly rotted away. So he had plaster poured into the empty spaces. And the people returned. Not statues, but the shapes of real people, caught where they fell. In 2024, scientists studied ancient DNA from bones inside the casts. The adult with the bracelet was a man. He and the child were not related at all. And in a pair often called two sisters, at least one was male. Naturally, we gave them stories.

TITLE OPTIONS:
1. The "Mother" With the Golden Bracelet at Pompeii Was a Man — the twist
2. DNA Tested the Plaster Casts of Pompeii, and the Old Stories Fell Apart — the DNA
3. How the Hollows in Pompeii's Ash Became People Again — the plaster
4. Pompeii's "Two Sisters": At Least One Was Male — the pair
5. Who Was the Adult Holding the Child in Pompeii? — the question

DESCRIPTION:
In Pompeii, an adult with a golden bracelet, holding a child, was long believed to be a mother. In 2024, scientists studied ancient DNA from bones inside the plaster casts. The adult was a man, and he and the child were not related at all.

The casts exist because Giuseppe Fiorelli, who took charge of the excavations in 1863, understood what the strange hollows in the ash were, and had plaster poured into them.

The white figures in this Short are drawings, not the actual casts. The photograph is from about 1875 (The Met, public domain).

Why so many people were still in Pompeii is in the full video, linked on this Short. Subscribe to Animated Tales for more animated stories from history, mythology and legends.

HASHTAGS:
#Pompeii #Archaeology #AncientRome #AnimatedTales

PINNED COMMENT:
Not his child, not his family, and he was still holding on. A stranger, a neighbour or a friend: who do you think he was? Nobody knows. The full story is in the linked video ▶️

SUBTITLES:
short3.srt — vremena iz montaže (ne iz long videa). Titlovi su ugrađeni u `short3.mp4`; fajl je samo za CC.
