# Shorts — greek-gods-compilation

Sve vezano za Shortove živi u ovom folderu (`episodes/greek-gods-compilation/short/`): `shorts.md` (tekst za YouTube),
`shorts.json` (ulaz za `tools/short.mjs`), `short1.mp4` i `short1.srt`.

| Short | Šta | Fajlovi |
|---|---|---|
| 1 Svih dvanaest | **montaža**, 42.8s | `short1.mp4`, `short1.srt` |

**Jedan Short, ne više.** Svaka samostalna celina iz četiri dela već ima svoj Short (Part 1: 5 zapisanih rezova, Part 2: 3,
Part 3: 4, Part 4: 3). Short koji bi ponovio jednu od tih celina jeo bi postojeći. Compilation ima samo jednu celinu koje nema
nigde drugde: **svih dvanaest bogova odjednom**, sa novim uvodom („Twelve gods. Four stories. One family.") i po jednom
rečenicom za svakog boga, redom kojim dolaze u priči.

**Šta se ponavlja, iskreno:** od 18 rečenica, 15 je već bilo u nekom ranijem Shortu serije, po jedna ili tri iz svakog:
tri brata (S037–S039) iz Part 1 Short 1 („The Greek Gods Divided Universe…"), prva rečenica sva tri Part 2 Shorta (S066, S076,
S095), Atina (S121, S123) iz Part 3 Short 3, „It was Apollo." (S143) iz Part 3 Short 2, Artemida (S146) iz Part 3 Short 4,
Hefest (S162 od „Hephaestus", S163, S164) iz Part 4 Short 1 i Ares (S178) iz Part 4 Short 2. Nove su S001–S003 (uvod
compilationa) i S176 (Hefest se ženi Afroditom). To je cena prozivke: svaki bog dobija svoju najjaču rečenicu, a ona je
po pravilu već otvorila njegov Short. Celina, hook i kraj su novi. Nijedna celina iz ranijeg Shorta se ne ponavlja: najduži
zajednički komad su tri Hefestove rečenice (~9s).

**Kraj nije kraj long videa.** Short staje na „Aphrodite loved another: Ares, the god of war." (S178, u long videu 13:02),
a pitanje šta je Hefest uradio odgovara tek mreža. Prestoli sa kraja compilationa (S211–S213) nisu u Shortu, osim slike
dvanaest prestola ispod uvoda.

Izvor: `narration.mp3` compilationa i izvorni kadrovi iz `shots/<1-4>/` (tvrdi linkovi na delove). Svaka rečenica je
sečena na stvarnu tišinu (silencedetect); alat nije prijavio rez usred reči.
**Related video → compilation** (YouTube Studio → Short → Details → Related video), čim je compilation javan.
Linkovi u opisu i komentarima Shortsa nisu klikabilni, pa opis i pin komentar kažu „linked on this Short" / „linked video",
bez URL-a. Chaptera nema: YouTube ih na Shortsima ne prikazuje.
Naslov Shorta ne ponavlja nijedan od pet naslova long videa (`publish.md`).

## Ruta do Shorta

**Gotov 9:16 fajl** — `short1.mp4` (1080×1920, titlovi ugrađeni, prozor prati lika). Studio → Create → Upload videos;
YouTube ga sam prepozna kao Short (vertikalan, ispod 60s). `.srt` je samo za CC (Studio → Short → Subtitles → Add language
(English) → Upload file → With timing). YouTube editor iz long videa ovde ne pomaže: rečenice su iz celog videa, od 0:00 do 13:02.

---

## 1. Svih dvanaest (montaža)

`short1.mp4` · 1080×1920 · 42.8s · **montaža, ne rez**: 18 rečenica iz celog compilationa, jedna do tri po bogu.
Ritam je prozivka: tri brata u tri kratke rečenice, tri sestre u tri, pa Atina, Apolon, Artemida, Hefest, Afrodita i Ares.
Petlja se nazad na početak: „…Ares, the god of war." → „Twelve gods."

Zašto je renderovan, a ne rez:
- **Rečenice nisu jedna do druge:** S001 je na 0:00, S178 na 13:02; između njih je 15 skokova.
- **Pauze:** razmak između rečenica 0.24s; pred „Poseidon drew the sea." 0.4s (posle uvoda), pred „This was Athena." 0.3s.
- **Početak usred rečenice:** S162 od „Hephaestus" (bez „She bore a son of her own, without Zeus —").
- **Slika:** 16 kadrova iz izvornih fajlova, po jedan portret za svakog boga; prozor 9:16 prati lika (Hera → Zevs na prestolima,
  vatra → Hestija, Artemida → Apolon, Hera na ogradi → pokrivač koji pada). Rez slike je 0.08s pre glasa. Zvuk klipova ispod
  narracije na 10,5%.
- **Titlovi** ugrađeni, aktivna reč zlatna.

Gde je šta u long videu: S001–S003 0:00 · S037–S039 2:02 · S066 4:10 · S076 5:04 · S095 6:37 · S121 8:25 · S123 8:37 ·
S143 10:25 · S146 10:38 · S162 (od „Hephaestus") 11:54 · S163 12:02 · S164 12:06 · S176 12:52 · S178 13:02.
Kadrovi: 443 (dvanaest prestola) → 123 Posejdon → 127 Had → 120 Zevs → 209 Hera i Zevs → 217 Demetra → 233 Hestija → 312 i 314
Atina → 331 Apolon → 344 Artemida i Apolon → 408 Hefest → 404 Hera sa detetom → 405 Hera na ogradi → 414 Afrodita → 416 Ares.
Cover frame: Atina u skoku sa štitom i kopljem (kadar 312), u Shortu oko 0:15.
Izmena ili ponovni render: `node tools/short.mjs episodes/greek-gods-compilation short1 --sheet` (~2 min); sve se menja u `shorts.json`.

TRANSCRIPT (kako se čuje u Shortu):
Twelve gods. Four stories. One family. Poseidon drew the sea. Hades drew the mist and the dark. Zeus drew the wide sky. Hera married the winner. Demeter got the grain. Hestia got the fire. Out leapt a grown woman in golden armour, shaking a spear. This was Athena. It was Apollo. In a later telling, his twin sister Artemis was born first — and helped her mother deliver him. Hephaestus, who would become the greatest craftsman among the gods. But he was born lame, and Hera was ashamed of him. She threw him off Olympus. He married Aphrodite, the most beautiful of the goddesses. Aphrodite loved another: Ares, the god of war.

TITLE OPTIONS:
1. Poseidon Drew the Sea, Hades the Dark, Zeus the Sky. Then Came the Other Nine — the roll call
2. All 12 Greek Gods in One Family, From the Three Brothers to Ares — the whole family
3. The 12 Greek Gods: Who Got the Sea, Who Got the Fire, Who Got Thrown Off Olympus — what each one got
4. Which of the 12 Greek Gods Had the Hardest Start? — the question
5. Three Brothers, Three Sisters and Six More: The Greek Gods in Under a Minute — the count

DESCRIPTION:
Twelve gods, four stories, one family. Three brothers drew lots for the sea, the dark and the sky. Three sisters got the marriage, the grain and the fire. Then came Athena, Apollo and Artemis, Hephaestus, Aphrodite and Ares, the god of war.

What Hephaestus did when his wife loved his brother, and how all twelve got their places, is in the full story of the 12 Greek Gods, linked on this Short. Subscribe to Animated Tales for more animated stories from mythology, legends, history and the ancient world.

HASHTAGS:
#GreekMythology #GreekGods #Zeus #Athena

PINNED COMMENT:
Twelve gods, one family. Which of them would you trust least: Zeus, Hera or Ares? Full story in the linked video ▶️

SUBTITLES:
short1.srt — 19 titlova, vremena iz montaže (ne iz long videa). Titlovi su ugrađeni u `short1.mp4`; fajl je samo za CC.
