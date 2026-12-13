# Shorts — berlin-wall

Sve vezano za Shortove živi u ovom folderu (`episodes/berlin-wall/short/`): `shorts.md` (tekst za YouTube),
`shorts.json` (ulaz za `tools/short.mjs`), `shortN.mp4` (samo montaže) i `shortN.srt`.

| Short | Šta | Fajlovi |
|---|---|---|
| 1 „This nonsense" | **montaža**, 43,8s: Jägerova večera, pa 1961, pa poziv pukovniku i gomila na rampi | `short1.mp4`, `short1.srt` |
| 2 Zid oko slobodnog dela | **rez** za YouTube editor, 6:32.9 – 7:11.5 (38,5s): kako je zid radio | `short2.srt` |
| 3 Jedan tim, dva tima | **montaža**, 51,4s: jedna nacija i dve vlade, Olimpijske igre, Hamburg 1974, Sparwasser | `short3.mp4`, `short3.srt` |
| 4 Bernauer Strasse | **rez** za YouTube editor, 4:25.9 – 5:15.9 (50,0s): prozori, Ida Siekmann, Conrad Schumann | `short4.srt` |
| 5 Tabla o mesecu | **montaža**, 38,5s: lađar Michael Sendsitzky, od table do mosta | `short5.mp4`, `short5.srt` |

Pet Shortova, nijedna rečenica nije u dva (S01, S02, S05, S133–S138 · S82–S89 · S20, S104–S111 · S55–S64 · S92, S93, S132,
S144–S146).
**Šta ostaje samo u dugom videu:** ko diže rampu i kako (S139–S142), zašto je papir pročitan dan ranije (S123–S131), Jägerova
rečenica „I didn't open the wall" i ceo završetak (S147–S159). Short 5 otkriva poentu svoje male priče (mesec preko mosta), ali
ne i poentu videa; zato ide poslednji.

Izvor: `narration.mp3` i izvorne slike iz `shots/` (montaže), `final.mp4` (rezovi). Rezovi su provereni prema stvarnom govoru
(silencedetect), ne samo prema `timing.json`.
**Natpisi iz `fx.json` (datumi, imena) nisu u montažama**, jer su nacrtani za 16:9. Izuzetak je tabla uz reku u Shortu 5: poenta
je na njoj, pa kadar 90 koristi `short/shot90-sign.jpeg` (`file` u `shorts.json`), izvornu sliku sa istim natpisom koji dugi
video crta iz `.cache/fx/90.image.ass`.

Svaki Short: **Related video → Berlin Wall long video** (YouTube Studio → Short → Details → Related video). Linkovi u opisu i
komentarima Shortsa nisu klikabilni, pa tekst kaže „linked on this Short" / „linked video", bez URL-a. Chaptera nema.
Nijedan naslov Shorta ne ponavlja nijedan od pet naslova long videa (`publish.md`).

Redosled objave: **1 → 4 → 2 → 3 → 5.** Short 1 staje na gomili ispred spuštene rampe, pa vodi pravo u dugi video. Short 4 i 2
ostavljaju pitanje kako je takva granica uopšte pala. Short 3 i 5 su zaokružene priče i idu poslednje.

## Ruta do Shorta

**Gotov 9:16 fajl (1, 3, 5)** — 1080×1920, titlovi ugrađeni, prozor prati likove. Studio → Create → Upload videos; YouTube ga sam
prepozna kao Short. `.srt` je samo za CC (Studio → Short → Subtitles → Add language (English) → Upload file → With timing).

**Rez u editoru (2, 4)** — Studio → Content → long video → Editor/Shorts → iseci komad iz „U EDITORU".

> **Pazi na natpise.** Ovaj video ima datume i imena uz ivice kadra, pa ih središnji izrez 9:16 seče usred reči: u Shortu 4
> kadrovi 61 („THE THIRD DAY" → „AY"), 62 („CONRAD SCHUMANN" → „NN") i 63; u Shortu 2 kadrovi 79, 81 i 84
> („THE DEATH STRIP" → „STRIP"). Provereno na frejmovima `final.mp4`. Ako to smeta, oba mogu da se renderuju iz izvornih slika,
> bez natpisa i sa prozorom koji prati lik, kao Short 1, 3 i 5.

`short2.srt` i `short4.srt` važe samo ako rez krene tačno od zapisanog vremena.

---

## 1. „This nonsense" (montaža — objaviti prvi)

`short1.mp4` · 1080×1920 · 43,8s · **montaža, ne rez**: počinje kao dugi video (S01, S02, S05), pa skače preko 28 godina istorije
na Bornholmer Strasse (S133–S138). Kraj „It only fired up the rest." je cliffhanger: rampa je još spuštena.
Kadrovi: 01 (most noću) → 02 (Jäger s leđa, pa televizor) → 03 (stražari na rampi) → 06 (mladići kliču, 1961) → 131 (Jäger na
telefonu) → 132 (pukovnik viče u slušalicu) → 131 (prvih deset, dvadeset ljudi kroz prozor) → 133 (hiljade na rampi) → 134
(pečat) → 135 (ruke na rampi).
Cover frame: shot133 (gomila iza crveno-bele rampe), u Shortu 0:30–0:33.
Izmena ili ponovni render: `node tools/short.mjs episodes/berlin-wall short1 --sheet`.

TRANSCRIPT (kako se čuje u Shortu):
On the evening of November 9, 1989, an East German border officer named Harald Jäger was eating dinner when a man on television opened the Berlin Wall. Nobody had told the border guards. Twenty-eight years before that, when the wall went up, Jäger had cheered. At the Bornholmer Strasse crossing, Harald Jäger called his boss. "You are calling me because of this nonsense?" the colonel said, and told him to send the people away. At first there were ten or twenty. Soon there were thousands, shouting "Open the gate!" To ease the tension, Jäger was ordered to let some of the rowdier ones through, with their passports stamped invalid, so that they could not come back. It only fired up the rest.

TITLE OPTIONS:
1. "You Are Calling Me Because of This Nonsense?" The Night the Berlin Wall Opened — the quote
2. Nobody Told the Guards That the Berlin Wall Was Open — the hook
3. Harald Jäger Was Eating Dinner When the Berlin Wall Opened on Television — the dinner
4. First Ten People, Then Thousands: One Officer at the Berlin Wall, 1989 — the crowd
5. What Would You Do With Thousands of People Shouting "Open the Gate"? — the question

DESCRIPTION:
On the evening of November 9, 1989, an East German border officer named Harald Jäger was eating dinner when a man on television opened the Berlin Wall. Nobody had told the border guards. Twenty-eight years earlier, when the wall went up, Jäger had cheered.

He called his boss from the Bornholmer Strasse crossing, and the colonel told him to send the people away. At first there were ten or twenty of them. Soon there were thousands, shouting "Open the gate!"

What Jäger did next, and why the wall was opened on television a day too early, is in the full video, linked on this Short. Subscribe to Animated Tales for more animated stories from history, mythology and legends.

HASHTAGS:
#BerlinWall #ColdWar #History #AnimatedTales

PINNED COMMENT:
Your boss says send them away, and thousands of people are shouting "Open the gate!" Do you follow the order, call again, or raise the barrier? What Jäger did is in the linked video ▶️

SUBTITLES:
short1.srt — 12 titlova, vremena iz montaže (ne iz long videa). Titlovi su ugrađeni u `short1.mp4`; fajl je samo za CC.

---

## 4. Bernauer Strasse (rez — objaviti drugi)

REZ: 4:25.92 – 5:15.96 (50,04s)
U EDITORU: početak 4:25.9 (ne ranije od 4:25.5: tada se završava „different"), kraj 5:15.9 (ne kasnije od 5:16.0: tada kreće
„In October, the tanks came.").
Od „The houses stood in the East, but the sidewalk in front of them belonged to the West." do „…eighty-five border policemen fled
to the West."
Cover frame: shot62 (Schumannov skok kao silueta), u Shortu 0:38–0:44. Silueta je u sredini, pa prolazi i u izrezu editora.
Ton: Short govori o stvarnoj smrti (Ida Siekmann), pa naslov i komentar ne prave šalu.

TRANSCRIPT:
The houses stood in the East, but the sidewalk in front of them belonged to the West. Within days, the doors were nailed or walled shut, so people left through the windows. They climbed down ropes. They jumped, and West Berlin firemen tried to catch them in nets. On the morning of August 22, Ida Siekmann jumped from her third-floor window, and the firemen had no chance to catch her. She died on the way to the hospital, one day before her fifty-ninth birthday. Even the guards were leaving. On the third day, at a corner of that same street, a nineteen-year-old East German policeman, Conrad Schumann, waited until the others were looking away, and jumped over the wire. A photographer caught him in the air. In the first six weeks, eighty-five border policemen fled to the West.

TITLE OPTIONS:
1. The Berlin Street Where the Houses Were East and the Sidewalk Was West — the street
2. They Left East Berlin Through the Windows: Bernauer Strasse, 1961 — the windows
3. Ida Siekmann and Conrad Schumann: Two Jumps in the First Days of the Berlin Wall — the two people
4. Even the Guards Were Leaving: The First Six Weeks of the Berlin Wall — the guards
5. Who Was the Policeman in the Famous Berlin Wall Photograph? — the question

DESCRIPTION:
On Bernauer Strasse in Berlin, the houses stood in the East, but the sidewalk in front of them belonged to the West. In August 1961 the doors were nailed or walled shut, so people left through the windows. On August 22, Ida Siekmann jumped from her third-floor window and died on the way to the hospital, one day before her fifty-ninth birthday.

On the third day, at a corner of the same street, a nineteen-year-old East German policeman, Conrad Schumann, jumped over the wire, and a photographer caught him in the air. In the first six weeks, eighty-five border policemen fled to the West.

How a city was cut in half in one night, and how that border opened 28 years later, is in the full video, linked on this Short. Subscribe to Animated Tales for more animated stories from history, mythology and legends.

HASHTAGS:
#BerlinWall #ColdWar #History #AnimatedTales

PINNED COMMENT:
One street, with a front door in one country and the sidewalk in another. Which stays with you more: Ida Siekmann's window or Conrad Schumann's jump? Full story in the linked video ▶️

SUBTITLES:
short4.srt — 15 titlova iz `timing.json` (rečenice S55–S64). Važi samo ako Short kreće od 4:25.92.

---

## 2. Zid oko slobodnog dela (rez — objaviti treći)

REZ: 6:32.96 – 7:11.50 (38,54s)
U EDITORU: početak 6:32.9 (ne ranije od 6:32.5: tada se završava „after all"), kraj 7:11.5 (ne kasnije: tada kreće „On the
western side").
Od „And the wall did not surround the people it was built to stop." do „…an 'anti-fascist protective rampart.'"
Cover frame: shot82 (crna senka trkača na belom zidu), u Shortu 0:21–0:26. Središnji izrez editora seče senku na pola, pa cover
pogledaj pre objave.

TRANSCRIPT:
And the wall did not surround the people it was built to stop. It ran around West Berlin, one hundred fifty-five kilometers of it, with the free part of the city on the inside. In time it became two walls, with a strip between them that was lit all night. There were dogs, and a watchtower about every two hundred fifty meters. The inner sides were painted white, so that the shadow of a person running would show. The guards had orders to shoot if they could not stop an escape any other way. The West called it the death strip. East Germany called the wall an "anti-fascist protective rampart."

TITLE OPTIONS:
1. The Berlin Wall Did Not Surround the People It Was Built to Stop — the paradox
2. Why Were the Inner Sides of the Berlin Wall Painted White? — the question
3. 155 Kilometers, Two Walls, One Lit Strip: How the Berlin Wall Worked — the numbers
4. The Free Part of the City Was on the Inside of the Berlin Wall — the map
5. Death Strip or "Protective Rampart": Two Names for the Same Wall in Berlin — the two names

DESCRIPTION:
The Berlin Wall did not surround the people it was built to stop. It ran around West Berlin, 155 kilometers of it, with the free part of the city on the inside.

In time it became two walls with a strip between them that was lit all night, with dogs and a watchtower about every 250 meters. The inner sides were painted white, so that the shadow of a person running would show. The West called it the death strip. East Germany called the wall an "anti-fascist protective rampart."

How a border like that ended by mistake is in the full video, linked on this Short. Subscribe to Animated Tales for more animated stories from history, mythology and legends.

HASHTAGS:
#BerlinWall #ColdWar #History #AnimatedTales

PINNED COMMENT:
Two walls, a strip lit all night, and white paint to show a running shadow. Which detail did you not know: the white paint, or that the wall ran around the West? Full story in the linked video ▶️

SUBTITLES:
short2.srt — 10 titlova iz `timing.json` (rečenice S82–S89). Važi samo ako Short kreće od 6:32.96.

---

## 3. Jedan tim, dva tima (montaža — objaviti četvrti)

`short3.mp4` · 1080×1920 · 51,4s · **montaža, ne rez**: hook je S20 („One nation now had two governments and two names."), koji je u
videu sedam minuta ranije i daje zamenici „they" (S104) na koga se odnosi. Kraj „…and stayed there." zatvara priču o Sparwasseru.
Kadrovi: 100 (dve zastave) → 102 (zajednički tim, zastava sa krugovima) → 103 (pobednik, pa orkestar) → 104 (dva bloka, ista
zastava) → 105 (dve zastave) → 106 (Hamburg po kiši) → 107 (lopta u mreži, Sparwasser) → 108 (kafana na Istoku) → 109 (trenerka na
hotelskom krevetu).
Cover frame: shot107 (lopta u mreži i igrač u plavom), u Shortu 0:37–0:40.
Izmena ili ponovni render: `node tools/short.mjs episodes/berlin-wall short3 --sheet`.

TRANSCRIPT (kako se čuje u Shortu):
One nation now had two governments and two names. From 1956 to 1964, they sent one team to the Olympic Games. They already had two anthems, so when a German won, the band played Beethoven's "Ode to Joy." In 1968, they were two teams, still with the same flag and the same Beethoven. From 1972, each had its own flag and its own anthem. Then, at the 1974 World Cup, East and West met in Hamburg, the only time their senior national teams ever played each other. In the seventy-seventh minute, Jürgen Sparwasser scored for the East, and it ended one to nothing. West Germany won the whole tournament, but in the East, Sparwasser was a national hero. In 1988, he traveled to a veterans' tournament in West Germany, and stayed there.

TITLE OPTIONS:
1. East Germany Beat West Germany Once. Then the Scorer Stayed in the West — the twist
2. The Only Time East and West Germany Played Each Other at Football — the match
3. Why Did Germans Win Olympic Gold to Beethoven's "Ode to Joy"? — the question
4. One Team, Then Two: German Sport During the Cold War — the arc
5. Jürgen Sparwasser, Minute 77, Hamburg 1974 — the goal

DESCRIPTION:
One nation had two governments and two names, but from 1956 to 1964 East and West Germany sent one team to the Olympic Games. They already had two anthems, so when a German won, the band played Beethoven's "Ode to Joy."

At the 1974 World Cup they met in Hamburg, the only time their senior national teams ever played each other. Jürgen Sparwasser scored for the East in the seventy-seventh minute, and it ended one to nothing. In 1988 he traveled to a veterans' tournament in West Germany, and stayed there.

How Germany was split, and how the wall between the two halves opened by mistake, is in the full video, linked on this Short. Subscribe to Animated Tales for more animated stories from history, mythology and legends.

HASHTAGS:
#WorldCup1974 #ColdWar #Germany #AnimatedTales

PINNED COMMENT:
One team with Beethoven for an anthem, or two teams and one famous goal in Hamburg. Which part of this story would you watch a whole video about? The story of the wall between them is in the linked video ▶️

SUBTITLES:
short3.srt — 13 titlova, vremena iz montaže (ne iz long videa). Titlovi su ugrađeni u `short3.mp4`; fajl je samo za CC.

---

## 5. Tabla o mesecu (montaža — objaviti poslednji)

`short5.mp4` · 1080×1920 · 38,5s · **montaža, ne rez**: dva dela iste priče koja su u videu pet minuta razdvojena. Počinje na reči
„on" (S92, bez „And"), tabla (S93) ide odmah na vest u osam (S132), pa prelaz preko mosta (S144) i mesec (S146) sa predahom ispred.
Kadrovi: 88 (kormilar na barži, zid na obali) → 89 (čamac sa stražarima kroz prozor kabine) → 90 (obala, pa tabla sa natpisom) → 130
(plavi ekrani u prozorima) → 140 (zagrljaj na mostu) → 141 (neonska ulica) → 142 (mesec nad mostom).
Cover frame: shot90 (tabla „IT'S QUICKER TO GET TO THE MOON" i bled mesec iznad nje), u Shortu 0:15–0:16.
Izmena ili ponovni render: `node tools/short.mjs episodes/berlin-wall short5 --sheet`.

TRANSCRIPT (kako se čuje u Shortu):
On the river Spree, an East German named Michael Sendsitzky steered a barge of coal and sand along the wall, often followed by guards with machine guns, in case he was tempted to flee. Every day he passed a sign on the riverbank: "It's quicker to get to the moon." At eight o'clock, West German television led the news with it: East Germany opens its border. That same month, Michael Sendsitzky squeezed through the crossing on the Oberbaum Bridge. He saw the lights of the West, got his first packet of real coffee, and forgot all about the sign by the river. The moon had been across the bridge the whole time.

TITLE OPTIONS:
1. "It's Quicker to Get to the Moon": The Sign a Berlin Bargeman Passed Every Day — the sign
2. Michael Sendsitzky Steered His Barge Along the Berlin Wall, Followed by Guards — the bargeman
3. His First Packet of Real Coffee Was Across One Bridge in Berlin — the coffee
4. What Did the Sign by the Berlin Wall Say About the Moon? — the question
5. Coal, Sand and Machine Guns: A Bargeman on the River Spree — the river

DESCRIPTION:
An East German named Michael Sendsitzky steered a barge of coal and sand along the Berlin Wall on the river Spree, often followed by guards with machine guns, in case he was tempted to flee. Every day he passed a sign on the riverbank: "It's quicker to get to the moon."

On November 9, 1989, West German television led the news with the words that East Germany was opening its border. That same month he squeezed through the crossing on the Oberbaum Bridge, saw the lights of the West and got his first packet of real coffee.

Who opened the wall, and why it happened a day too early, is in the full video, linked on this Short. Subscribe to Animated Tales for more animated stories from history, mythology and legends.

HASHTAGS:
#BerlinWall #Berlin #History #AnimatedTales

PINNED COMMENT:
He passed that sign every day, and the moon turned out to be one bridge away. What would you do first on the other side: look at the lights, or find the coffee? Full story in the linked video ▶️

SUBTITLES:
short5.srt — 11 titlova, vremena iz montaže (ne iz long videa). Titlovi su ugrađeni u `short5.mp4`; fajl je samo za CC.
