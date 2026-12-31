# AGENTS — pravila rada za AI agente u ovom repou

> Za Claude Code i svakog drugog agenta. Čita se **pre prve izmene**. Kratko: repo je produkcioni lanac YouTube kanala
> *Animated Tales*; agent je **pisac i recenzent** (research, skripta, promptovi, publish komplet), a **mašina** su alati u
> `tools/`. Agent ne računa vremena, ne ispravlja merene fajlove i ne troši kredite na svoju ruku.
>
> Pravila ispod su destilovana iz skilova (`.claude/skills/`), README-a, ugovora i radnih dogovora sa vlasnikom (Mihailo).
> Kad vlasnik izda novo trajno pravilo, **upiši ga ovde** (odeljak 3 ili 4) u istoj sesiji.
>
> Ostali dokumenti: [PRD.md](PRD.md) · [TECH.md](TECH.md) · [DB.md](DB.md) · [known_issues.md](known_issues.md)

---

## 1. Redosled čitanja

| Kad | Pročitaj |
|---|---|
| Svaka sesija | ovaj fajl, [known_issues.md](known_issues.md), `git status` (radno stablo može biti nekomitovano) |
| Bilo šta oko podataka | [DB.md](DB.md) → [`reference/schemas.md`](reference/schemas.md) |
| Pišeš promptove | `reference/prompt-templates.md`, `style-string.md`, `camera-language.md`, `visual-devices.md`, skil `at-storyboard` |
| QA | skil `at-qa`, `qa-report.md` |
| Montaža | skil `at-assemble`, `qc-report.md` |
| Skripta / research / ideje | skil `at-script` (izvori, `claims.json`, provera činjenica), `docs/prompts/01·03·04`, `reference/channel-bible.md`, `reference/scoring-rubric.md`, `docs/ideas.md` |
| Publish / Shortovi / Medium / community post | `docs/publish.md`, `docs/shorts.md`, `docs/medium.md`, `docs/community.md`, `reference/thumbnails.md` |
| Greek Gods serija | `docs/series/greek-gods.md` (registar lockova) |
| Flow odbija klip | `reference/flow-filter.md`, `tools/flow-risk.mjs` |
| Krediti / budžet | `reference/google-ai-plus.md` |
| Statistika kanala / šta publika gleda | `analytics/report.md` (posle `yt-stats.mjs`), `TECH.md` §5.8 |
| Scene u dokumentarcu (tabla, Vox, satelit) | spec `superpowers/specs/2026-12-20-scene-i-naracija.md`, `reference/schemas.md` §3.3.3 i §10, `TECH.md` §5.3b, skil `at-storyboard` |
| Upload, prevodi, backup | `TECH.md` §5.10–5.12, `reference/schemas.md` §7 |
| Bot za komentare | `TECH.md` §5.13, `bot/rules.md`, `bot/faq.md`, `reference/schemas.md` §8 |

## 2. Uloge: ko radi šta

| Faza | Izvršilac | Agent sme | Agent **ne** sme |
|---|---|---|---|
| 01 ideje | agent | bodovati po rubrici, ažurirati `ideas.md` | menjati rubriku usput |
| 02 izbor | **vlasnik** | predložiti; za *still* epizode agent bira temu (ne Greek Gods, ne top-5), faze 01→04 (03–04 kroz skil `at-script`) pa **stop** | tiho nastaviti dalje od skripte |
| 03–04 research, skripta | agent | pisati po promptovima; tagovi `[thoughtful]`, `[chuckles]`, `[short pause]`; `sources.mjs`, `claims.json`, `factcheck.mjs` i pregled smisla (skil `at-script`, od 6. dec 2026) | **`[sighs]`** i srodne oblike; izmišljati činjenice; predati skriptu sa BLOCKING > 0 ili predstaviti BLOCKING 0 kao potvrdu tačnosti |
| narracija | **vlasnik** (ElevenLabs) | — | — |
| 05 align | alat | pokrenuti, pročitati signale | ručno menjati `timing.json` |
| 06 beat plan | agent + alat | grupisati rečenice, birati uređaje, `beatplan --write` | računati vremena; menjati `script.md` |
| 07 promptovi + QA | agent + alat | pisati promptove, popravljati **pale** shotove | „usput doterati" shotove koji prolaze |
| scene (dokumentarac, od 22. dec 2026) | agent + alat; plan kadrova sa udelom scena odobrava **vlasnik**, isečene figure generiše **vlasnik** ručno u Flow-u | pisati `scenes.json` i `scenes/cutouts.md`; `scene.mjs --check` pa render; izvaditi frejmove iz gotovog klipa i pogledati ih pre montaže | menjati tekst na ekranu mimo skripte i `claims.json` (svaki podatak na ekranu je u jednom od njih); nacrtano predstaviti kao fotografiju (potpis „redrawn", „drawing, not the actual cast"); generisati figure u Flow-u; puštati montažu na zastareloj sceni |
| 07+ slike | alat (agent pokreće posle QA) | `flow-images.mjs` | birati najbolju sliku (to je vlasnik) |
| klipovi | **vlasnik** u Flow-u | pripremiti čeklistu, `--board`, Plan B/C | generisati klipove, trošiti kredite |
| 08 montaža | alat | `assemble.mjs`, čitati `qc-report.md`, imenovati shotove za regeneraciju | renderovati kad nešto fali |
| publish komplet | agent + alat | `publish.md`, `medium.md`, `community.md`, `viewer-notes.md`, `thumbnails.md`; `publish.mjs`; `flow-images --thumbnails` | birati konačni thumbnail i naslov (predlaže, bira vlasnik) |
| prevodi (es/pt/hi) | agent + tri subagenta + alat (od 11. dec 2026; vlasnik je odobrio subagente za svaki prevod, bez posebnog zahteva) | uz publish paket, pre izbora naslova (vlasnik, 25. dec 2026): `localize.mjs --title all --prepare`, rečnik + svi naslovi i opis (`text.json`), tri subagenta paralelno za titlove i povratni prevod, `--import`; pročitati povratni prevod svih naslova i sva tri opisa; posle izbora samo `--title N --pick` (TECH §5.11) | prevoditi kroz spoljni API (Gemini ključ ukinut 11. dec 2026); stavljati skriptu ili research u zadatke; ručno menjati `localize/` mimo `--import` |
| YouTube upload | **vlasnik**, ili agent na izričit zahtev za tu epizodu (od 7. dec 2026); prijavu (`--login`) radi vlasnik | `yt-publish.mjs --dry-run` i pokazati plan; posle OK-a vlasnika `yt-publish.mjs`; `--inspect` | činiti video javnim (alat otprema privatno, javnim ga čini vlasnik); otpremati bez zahteva; ručni `videos.update` mimo alata; otvarati `yt-publish-token.json` |
| backup medija | agent + alat (od 7. dec 2026); rclone remote podešava **vlasnik** | `disk.mjs --backup [slug] [--dry-run]` posle upload-a | `rclone sync`, brisanje na Drive-u, menjanje client_id-ja |
| community post | **vlasnik** objavljuje ručno kad video postane javan (od 27. nov 2026, za svaki video) | napisati `community.md` uz publish, `community.mjs` (provera, `--image`, `--print`, `--posted` kad vlasnik javi link) | objaviti ili zakazati post |
| Medium | **vlasnik** pokreće objavu ručno (posle javnog videa); Task Scheduler ukinut 23. nov 2026 | `--check`, `--status`; `--post` samo na izričit zahtev | `--sweep`, `--install-task` (ne vraćati zadatak bez zahteva) |
| Shortovi | agent + alat | posle thumbnailova, bez zahteva: `shorts.md`/`shorts.json`, renderovati **montažu** | renderovati običan rez (radi vlasnik u editoru) |
| sajt kanala | **vlasnik** | pripremiti unos za `data.js` | menjati zaseban repo bez zahteva |
| YouTube bot (odgovori na komentare) | alat + GitHub Actions, dva puta dnevno; bot sam objavljuje kategorije a–d sa naloga „Animated Tales Bot" (vlasnik, 9. dec 2026); prijavu bota (`--login`) i tajne radi **vlasnik** | menjati `bot/faq.md`, `bot/rules.md`, `bot/videos.json`; lokalno `yt-reply.mjs --fetch`, `--post --dry-run` i `--check`; čitati zbirni log posla | otvarati ili ispisivati tokene (`yt-bot-token.json`, tajne); širiti kategorije; dodavati linkove ili `@`; upisivati ime vlasnika ili obećanje u njegovo ime u `bot/`; pravi `--post` sa računara mimo testa koji je vlasnik zatražio |
| statistika kanala | agent + alat (od 28. nov 2026); OAuth prijavu za Analytics (`--login`) radi **vlasnik** | `yt-stats.mjs` (`--comments`, `--report`, `--check-key`), dopuniti `analytics/map.json`, pročitati izveštaj i komentare, predložiti šta iz toga sledi; `idea-scan.mjs` za M7 (zapis se komituje, beleška u karticu ideje) | menjati težine rubrike zbog ρ bez vlasnika; otvarati ili ispisivati API ključ i `yt-oauth-*.json`; komitovati `yt-analytics.json` |

## 3. Tvrda pravila (bez izuzetka dok vlasnik ne kaže drugačije)

### Podaci i tokovi

1. **Skripta je zamrznuta posle renderovanja narracije.** Vizuelni problem se rešava vizuelno (drugi uređaj, grupisanje, kadar). Izmena
   teksta = novi ElevenLabs render + novi `align`; reci vlasniku i stani.
2. **`timing.json` se nikad ne piše ni ispravlja ručno.** Generisani fajlovi (`storyboard.md`, `qa-report.md`, `qc-report.md`,
   `subtitles.srt`, `.cache/`) se ne diraju rukom — nose DO-NOT-EDIT ili su regenerabilni.
3. **JSON i `.md` parnjaci se osvežavaju u istoj sesiji.** `storyboard.json` → `lint.mjs` + `render.mjs` (+ `notes.md` ručno);
   `timing.json` → `publish.mjs` + chapteri. Sesija se ne završava sa JSON-om novijim od parnjaka.
4. **Menjaj samo shotove koje je korisnik naveo ili koji su pali.** Korisnik generiše redom i zna šta prolazi; ne nagađaj
   neprijavljene shotove, ne prepisuj ceo storyboard.
5. **Nema montaže bez svih delova.** Kad ijedan deo fali ili je pogrešan (fajl, sadržaj, oblik, prekratak izvor) — samo obaveštenje
   šta nije urađeno. Nikad slate, placeholder, still umesto klipa, usporavanje ni pozajmljen susedni kadar.
6. **`freeze_tail` / `freeze_split` samo uz izričito odobrenje za taj shot**; pri kratkom manjku ponudi opciju, ne primenjuj je.
7. **Proveri sadržaj fajla, ne samo ime.** Brojevi u imenima klize; poredi kontakt-listu sa SUBJECT shota. Isporuka: fajlovi u korenu kao
   `shotNN`, poslednja slika = subscribe end kartica.
8. **Medij i generisane artefakte ne komituj** (`.gitignore`); ne komituj tajne.
9. **Kad se serijska biblija i antički izvor razlikuju, važi izvor** — ispravi bibliju.

### Sadržaj

10. **Plafon 8 minuta** (~1.160 reči) je tvrd; dužinu bira tema. Meri se izmereno trajanje narracije, nikad broj reči.
    **Izuzetak: istorijski dokumentarci samo od slika** (podkategorija u probi, prva tema Berlinski zid) **nemaju granicu dužine**,
    ni u minutima ni u rečima (vlasnik, 31. dec 2026; ranije „10 do 15, nikad preko 15"). Ispod 15 minuta je želja, ne pravilo:
    15:30 ili 16:30 je u redu, i bitan deo priče se ne izbacuje zbog minuta. Izbacuje se samo ono što priči ne treba.
    ElevenLabs prima najviše 10.000 znakova odjednom: kad je tekst za lepljenje (sa audio
    tagovima, bez komentara i naslova) duži, deli se na granici pasusa, tako da prvi deo bude što bliži 10.000 a ne preko, i na to
    mesto u `script.md` ide zaseban red `--WARNING - 10k characters limit --`. `factcheck.mjs` meri delove (V6); `episode.json` nosi `format: "documentary"`.
    **Prvih 30 sekundi** (vlasnik, 28. dec 2026; u proseku 79% gledalaca u 10. sekundi, 54% u 30.): (1) bez objašnjavanja izvora,
    godine i porekla do 0:30, osim kad je to sama udica; (2) nov događaj na ~5 s, vezan sa „ali" ili „zato"; (3) pitanje ili ulog do
    ~0:10; (4) najviše jedno novo ime u prvih 15 s; (5) nov kadar na 3–5 s. Pravila 1–4 su u `docs/prompts/04-script.md`, 5 u skilu
    `at-storyboard`. Važe za nove skripte, prva je Meduza; snimljene se ne diraju. Cilj: bar 60% gledalaca u 30. sekundi.
11. **Istorijski integritet**: svaka tvrdnja je HISTORICAL RECORD / TRADITION / INTERPRETATION; nesigurnost ostaje u tekstu kao jedna kratka ograda.
    Research i skripta se pišu i proveravaju **samo kroz skil `at-script`**: skripta ide vlasniku na snimanje tek sa
    `factcheck.mjs` BLOCKING 0 i pregledom smisla, a BLOCKING 0 se nikad ne predstavlja kao potvrda tačnosti.
    **Predanje se ne dokazuje**: mit, legenda i usmena priča nemaju zvaničan zapis, pa je dovoljno verno prepričavanje
    iz viđenog izvora, ograđeno u glasu; strogost je za RECORD (vlasnik, 6. dec 2026).
    **„Lame" nikad ne stoji samo** (skripta, naslov, opis, Short): danas ga mnogi čitaju kao sleng za „glup". Piše se telesno
    („born with a limp", „a bad leg") ili se objasni u istoj rečenici („born lame, unable to walk without a limp"). Gotovi
    videi se ne menjaju (vlasnik, 12. dec 2026; komentar na Short „Svih dvanaest").
    **Ko, šta, zašto** (vlasnik, 31. dec 2026): skripta je konkretna, ne apstraktna. Ime ili stvar umesto zamenice i zamene
    („Mary", ne „she" ili „a captive queen"), a uzrok izgovoren vezivnom rečju (*because, so, after*) umesto zareza ili tačke:
    kad neko umre, ode ili bude uhapšen, čuje se zbog čega. Te reči nisu višak. Kad se skraćuje, izbacuje se cela sporedna
    epizoda, a ne spojnice. Pravilo i primeri: „Say who, what and why" u `docs/prompts/04-script.md`; A6 meri zamenice.
    Važi za nove skripte; snimljene se ne diraju.
12. **Mitski registar**: bog je veći od pejzaža, oružje gori, nebo odgovara. Kadar u kome bog stoji kao čovek u ogrtaču je promašen registar.
    Natprirodno je u razmeri/svetlu/sili, nikad u anahronom dizajnu.
13. **Hard reset**: svaki klip od novog zasebnog startnog frejma; nikad `extend`/`continue` ni zadnji frejm kao startni.
    Kontinuitet = doslovan `locked_description` u svakom image promptu.
14. **Naslovi** prodaju ceo video i imenuju **sve** glavne likove (ili nijednog, grupno); nikad jedan + „deo". `protagonists` u `episode.json`.
15. **Krevet-scene**: pokrivač do ramena, vide se samo glave, nikad golo telo. **Maloletnik ili polugoli lik veliki u kadru** u izvornoj slici
    ruši klip — popravka je nova slika (veo, silueta, širi kadar, odeća van locka), ne samo prompt.
16. **Pomera se plafon, ne proza**: brojevi iz naracije (12 prestola, 5 progutanih) idu u prompt; preciznost pre kratkoće.
17. **Režim shota se bira vizuelno**, ne prema kreditima; kanal je Animated Tales pa je podrazumevano mešovito (klip + still).
    Nezadovoljstvo sličnim slikama nije zabrana montaže — razlikuj tip kadra.

### Promptovi (sažetak; pun šablon u `prompt-templates.md`)

18. **Image prompt = prvi frejm**: `ACTION` je poza *neposredno pre* radnje; ishod ide u animation prompt. Ne diraj shotove sa gotovim klipom.
19. **Animation prompt**: prorezi do `gen_len`, svaki **najmanje dve rečenice**, nikad hold/still/settles; pokret traje do kraja klipa. Prompt se piše
    prema dužini generisanja (`gen_len`), ne `use_len`.
20. **Sitni identični predmeti i ruke više osoba ruše klip**: jedan akter, uzročni pokret, različite boje.
21. **Generator ne broji predmete**: tačan broj → sati na satu, pogled odozgo, znak iznad svakog, zabrana sličnog; kopije kao rezerva u editoru.
22. **Ulazak u grad**: kapija = ishodište na ivici kadra, grad/pijaca = odredište ispred lika.
23. **End kartica** = poster-rekapitulacija cele priče iz cele skripte + naslov + SUBSCRIBE u sredini (plafon 1200); poslednji shot.
24. **Rekap prethodnih delova** serije: najviše 2–3 kadra / 15–20 s / 2–4 rečenice, pisan prema starim klipovima koji se kopiraju.
25. **Klip 11–15 s** je izuzetak (sekunda iznad 10 s košta duplo); planer ostaje na 10 s, lint prijavljuje R8.
26. **Video template**: perspective zum 1.06 (nikad `zoompan`), zvuk klipova 10,5%, animiran uvod, end kartica = poslednji shot.
    **Dokumentarac od slika** (vlasnik, 13. dec 2026): mape crta `map.mjs`, ne Flow. Crvena linija je potpuno prava (dve tačke,
    merene na izabranoj slici). Deblja crta ispod natpisa (`underline`) ide najviše **5 puta po epizodi**, samo za najvažnije
    događaje, godine i mesta gde su se desili.
27. **Nastavak scene nosi isti izgled.** Uzastopni shotovi iste scene (isti lik u istoj radnji ili na istom mestu, i kad se kadar
    menja) nose iste detalje **reč po reč**, u image i u animation promptu: kostim i prerušavanje, rekvizite, `LIGHT`, `PALETTE`
    i `time_light`. Prvi shot scene postavlja kanonski tekst, ostali ga prepisuju bez parafraze. `CAMERA` i strana ekrana ostaju
    iste osim kad je promena kadra sama poenta shota; tada pazi na osu (buffalo-jump 18 ide ka kameri između 17 i 22). Menja se
    samo radnja. Narracija koja nabraja varijante („wolf hides, or calf skins") ne menja kostim istom liku;
    drugu varijantu nosi vidljivo drugi lik ili je nema. R1/R4 između takva dva shota su očekivani. Detalj: „Nastavak scene"
    u `prompt-templates.md` (buffalo-jump 16→17, 3. dec 2026).
28. **Jednoznačan prompt, bez plafona proze.** Nikad „ovo ili ono": u promptu nema `or`, `either` ni kose crte, ni neodređene
    reči koja se može odrediti (`some`, `a few`, `a disguise`). Odluči šta je u kadru i opiši to do kraja: materijal, boja,
    strana tela, trećina ekrana, pravac, brzina. Više reči je bolje od dvosmislene reči; plafoni (P1 1200, P2 600, a 900
    preko 10s) su samo zaštita od greške i prompt se ne skraćuje da bi stao. R9 meri `or`/`either`/kosu crtu (vlasnik, 3. dec 2026).
29. **Glagol pokreta se čita doslovno.** Video model glagolu daje najčešće značenje za subjekat i izvodi ga od poze na
    slici. Zato svaka rečenica proreza kaže ko se kreće, šta ga pokreće (noge, gravitacija, vetar, uže) i po čemu ide.
    Neživo i mrtvo (gomila, tela, statua) dobija samo `falls`, `drops`, `lands`, `slides down`, `is dragged`, a nikad
    `rises`, `climbs`, `shifts`, `stirs`, `walks`, `reaches`. Rast gomile ima uzrok u kadru (telo pada odozgo i padne na
    gomilu). Mrtvo telo je mlitavo već na slici: leži na boku, glava oborena u prašinu. Lik ide samo kuda su mu okrenuti
    telo i stopala, po podlozi koja je nacrtana; `climb` se piše samo za stvarno penjanje, uz hvat i cilj, a kamera je
    `locked` kad je geometrija poenta. Glagol iz naracije („reached his hiding place") se prevodi u vidljivo stanje, ne
    prepisuje. Rečnik zamena: „Glagol pokreta" u `prompt-templates.md`; R10 meri gomilu sa glagolom živog bića i
    `climbs along` (vlasnik, 8. dec 2026; buffalo-jump 44: mrtvi bizoni su ustali, 43: mladić se popeo uz zid).

30. **Pogled stiže do onoga koga gleda.** Bočni pogled sreće samo onoga ko je jednako daleko od kamere. Razlika u
    veličini u `FRAME LAYOUT`-u je dubina: lik `near-camera and large` na jednoj strani i sagovornik `medium` na drugoj
    stoje na dve dubine, pa kralj „gleda" službenike koji su duboko iza njega u sceni. Kadar sa strane (audijencija,
    glasnik, pult, razgovor na par koraka) ima jedno od dva rešenja. **Ista dubina:** kamera uz bočni zid, objektiv pod
    pravim uglom na liniju između njih; obe strane cele i iste veličine (`the same size as`), stopala na jednoj liniji
    poda, zadnji zid paralelan kadru, profil jedno prema drugom, oči na istoj visini, `nobody near-camera`, a u
    `NOT IN FRAME` niko i ništa blizu kamere i pogled niz dužinu prostorije. **Preko ramena:** bliži lik viđen otpozadi
    (`from behind`), dalji spreda. Nikad bliži krupno spreda ili iz profila ka nekome dublje u prostoriji. Recept i primer:
    tvrdo pravilo 4 u `camera-language.md`; R11 meri `near-camera` ↔ `medium` (vlasnik, 22. dec 2026; ashoka-kalinga 02
    i 21, proba 8 od 8 slika bez izmene u Flow-u).

### Ponašanje

31. **Zatvori svaki prozor/tab koji otvoriš** (Playwright, CDP, Chrome) na kraju posla; proveri `Get-Process chrome` i port 9333.
32. **Ne objavljuj ništa spolja** (YouTube, community post, Medium, sajt) i ne troši kredite bez izričitog zahteva; Medium se objavljuje ručno na zahtev vlasnika (`--post`), bez Task Schedulera.
    YouTube upload (`yt-publish.mjs`) pokreće vlasnik, ili agent na izričit zahtev za tu epizodu, i to tek posle `--dry-run`
    koji je vlasnik video; naslov (`--title N`) i thumbnail bira vlasnik; video se otprema privatan, a **javnim ga čini samo
    vlasnik** (7. dec 2026). Izuzetak: odgovori bota na komentare po §2 (noćni posao `yt-bot`, vlasnik, 9. dec 2026).
33. **Slike u Flow-u moraju imati ime `shotNN-k`** (k = 1–4): vlasnik filtrira `shotN` i animira redom. `imena 0/4` u logu `flow-images`
    je kvar — prekini, popravi, proveri `flow/flow.json` (sve `renamed`) pre nego što javiš „gotovo". Ne gasi ni jedan prolaz lančano
    (`a; b`): kad prekineš prvi, drugi krene sam.
34. **Izveštaj iskreno**: pad testa, preskočen korak ili nepotvrđena činjenica se navode, ne glade.

## 4. Radni postupak za tipične zadatke

| Zadatak | Koraci |
|---|---|
| **Nova epizoda** (do skripte) | skil `at-script`: `episodes/<slug>/episode.json` → izvori (`sources.mjs`) → `research.md` + `claims.json` (03) → `script.md` (04) → `factcheck.mjs` + pregled smisla → izveštaj u tri dela → stani; registruj u `ideas.md` |
| **Storyboard** | `align` → `beatplan` (checkpoint, pokaži vlasniku) → `beatplan --write` → promptovi → `lint --no-media` → `render` |
| **QA** | `lint` → pročitaj BLOCKING/ADVISORY → popravi **samo pale** shotove → `lint` → `render` |
| **Slike** | posle QA: `flow-risk` → `flow-images` (Chrome, jedan profil) → vlasnik bira i animira → zatvori prozor |
| **Montaža** | proveri sve delove (kontakt-lista) → `assemble` → `qc-report.md` → navedi shotove za regeneraciju |
| **Publish** | `publish.md` + `medium.md` + `community.md` + `viewer-notes.md` (javna beleška za bota: ko nedostaje, gde se izvori razilaze; `publish.md` VIEWER NOTES) + `thumbnails.md` po `docs/` (thumbnail = **glavna slika videa**: junak velik i obučen kao obećanje + ime/najveća udica, nikad sporedna scena; prvo kontakt-lista kadrova; community post = prva rečenica je linija za pretragu sa svim glavnim likovima, slika je kadar iz videa: `community.mjs --image` pa pogledaj sliku) → `publish.mjs` dok ne prođe → **prevodi** es/pt/hi za opis, titlove i svih pet naslova (`localize.mjs episodes/<slug> --title all`, TECH §5.11), bez posebnog zahteva; publish nije gotov bez `localize/pack.json` → **kraj:** `flow-images.mjs --thumbnails` (4 slike po promptu, pregled `flow/thumbnails.html`, provera `imena` i `flow/thumbnails.json`) → vlasnik bira → **posle thumbnailova: Shortovi** (red ispod), bez posebnog zahteva; publish nije gotov dok epizoda nema `short/` → **kraj: bot** `node tools/yt-reply.mjs --check episodes/<slug>` (naslovi i baza; pre pusha je BLOCKING „nije komitovano / nije na `origin/main`" očekivan) → commit → push na `main` → ponovo `--check` = BLOCKING 0 (noćni bot čita samo `main`; TECH §5.13) |
| **Upload i prevodi** | vlasnik izabrao naslov N i thumbnail → `localize.mjs episodes/<slug> --title N --pick` (prevod već postoji iz publish paketa; kad je vlasnik izmenio tekst naslova, prvo ga upiši u `publish.md` i prevedi samo njega, TECH §5.11) → `yt-publish.mjs … --title N --thumb <putanja> --dry-run` (pokaži plan i povratni prevod) → OK vlasnika → `yt-publish.mjs` (agent samo na izričit zahtev, §3 „Ne objavljuj ništa spolja") → `disk.mjs --backup <slug>`. Postojeći video: `--video <ID>` (dopuna titlova, lokalizacija, plejlista; naslov, opis i status se ne diraju). TECH §5.10–5.12 |
| **Osigurač za prevode** | kad vlasnik javi da je video objavljen, ili traži Medium, community post ili sajt za epizodu: **prvo** proveri da `episodes/<slug>/youtube.json` ima titlove `es`, `pt` i `hi` u `captions`. Ako nema: `--title all` ako fali `localize/pack.json`, živi naslov kroz `yt-publish.mjs --inspect <ID>`, `--pick`, pa `yt-publish.mjs … --video <ID> --dry-run` i pokaži plan; upis tek posle OK-a vlasnika (25. dec 2026: la-navidad je bila javna bez prevoda, a nijedan korak to nije proverio) |
| **Neprepoznat video** | bot sam prepoznaje nov video i Short (od 11. dec 2026); kad noćni log javi `neprepoznat video <ID> „<naslov>"`, upiši izuzetak u `bot/videos.json` (ID → slug epizode; video koji nije epizoda → `null`; schemas §8.1); `node --test tests/contract.test.mjs` |
| **Short** | odmah posle thumbnailova: `shorts.md` + `shorts.json` u `short/`; `short.mjs --sheet`; renderuje se samo montaža (el-dorado i mansa-musa su ostali bez Shortova jer je publish stao na thumbnailovima, 27. nov 2026) |
| **Scene (dokumentarac)** | `beats.json` sa `scene` (ceo beat, 3–30 s) → checkpoint sa udelom scena, vlasnik odobrava → `beatplan --write` → `scenes.json` (+ `scenes/cutouts.md`; figure vlasnik čuva u `scenes/media/`) → `scene.mjs --check` → `scene.mjs` → frejmovi iz gotovog klipa za pogled (ffmpeg `-ss`) → `lint` → `assemble --to NN` za uzorak vlasniku. Promena `scenes/media/`, crteža epizode ili koda vrste bez izmene `scenes.json`: `scene.mjs --only <id>` ručno (TECH §5.3b) |
| **Compilation** | `compile.json` → `compile --dry-run` → `compile` → `assemble` (nula kredita) |
| **Statistika kanala** | `yt-stats.mjs --comments` (jednom nedeljno, ručno) → `analytics/report.md` → nepovezane videe upiši u `analytics/map.json` → `--report` → kratak nalaz vlasniku (šta raste, šta stoji, šta traže komentari); snimak se komituje, izveštaj ne |
| **Izmena ugovora** | `schemas.md` + `contract.mjs` + fixture + test u istoj izmeni; sve potrošače proveri |
| **Flow odbio klip** | tačna poruka → `flow-filter.md` → Plan B (`alternatives.md`) → Plan C (still) |

## 5. Provera pre kraja sesije

```
node --test "tests/*.test.mjs"          # sve zeleno (broj testova se ne prepisuje u dokumenta)
node tests/check-fixtures.mjs           # ugovor nad fixture-ima
node tools/lint.mjs episodes/<slug>     # BLOCKING 0 (ako si dirao storyboard)
node tools/factcheck.mjs episodes/<slug>  # BLOCKING 0 (ako si pisao research ili skriptu; skil at-script)
ls -l --time-style=full-iso episodes/<slug>/storyboard.*   # .md nije stariji od .json
git status                              # šta je zaista promenjeno
```

## 6. Konvencije koda

- **Čist Node 22+**, bez `package.json` i zavisnosti; ffmpeg samo kroz `tools/ffmpeg.mjs`.
- **Čisto jezgro + tanak CLI na dnu**; helperi i rečnici samo u `tools/contract.mjs`.
- **Svaka izmena ima test** (`tests/<alat>.test.mjs`); ugovor menja `contract.mjs` + `schemas.md` + fixture zajedno.
- **Komentari na srpskom**, sa **obrazloženjem odluke** (zašto, ne šta) i datumom kad se prag menja.
- **Determinizam**: bez `new Date()` u prikazima; isti ulaz → isti izlaz.
- **ADVISORY nikad ne obara exit code**; novo pravilo je BLOCKING samo ako je jednoznačno merljivo.
- **Commit poruke**: `feat:` · `fix:` · `docs:` · `chore:` + kratak opis na srpskom, jedan commit po zaokruženoj celini;
  na kraju atribucija koju zadaje okruženje.

## 7. Zamke okruženja

| Zamka | Posledica / rešenje |
|---|---|
| `ffprobe` ne postoji | koristi `probe()` iz `tools/ffmpeg.mjs` |
| `node --test tests` (folder) ne radi u Node 22+ | uvek glob: `node --test "tests/*.test.mjs"` |
| Chrome 136+ ne dozvoljava debug port na podrazumevanom profilu | alati koriste zaseban profil `…\AnimatedTales\flow-chrome`; prijava jednom (`--login`) |
| Google odbija prijavu u automatizovan pregledač | ne koristi Playwright Chromium za Flow/Medium |
| Flow nema API | generisanje klipova ostaje ručno |
| `sacred-texts.com` vraća 403 | radi neonvagabond mirror, Gutenberg cache/epub i `curl`; PDF = `curl` + `pypdf` u venv-u; brojke se razlikuju između prevoda |
| Windows putanje | u JSON-u uvek `/`; u shell-u pazi na PowerShell vs Bash sintaksu |
| `ffmpegPath` je apsolutan u `tools/config.json` | vezan za ovu mašinu (vidi known_issues) |
| Pretplata je Google AI Pro (naziv fajla `google-ai-plus.md` je ostao) | 1.000 kr/mes + 50/dan; rok obnove nepotvrđen |
| Subagent prevoda kreće hladan (nema kontekst sesije) | sve što mu treba je u `task-<lang>.md`; uputstvo mu je samo „pročitaj `task-<lang>.md` i uradi zadatak", a odgovor je rezultat `--check`, ne prevod |
| Deljeni rclone client_id se gasi tokom 2026 | remote `gdrive` sa sopstvenim client_id (`drive.file`); client se ne menja, jer nov ne vidi stari backup |
| Radna grana je `main` (od 11. dec 2026; ranije `fix/gen-len-i-qa-greek-gods-1`) | noćni bot čita samo `main`, pa epizoda koja nije pushovana ne postoji za bota; komit i push na `main` su kraj publisha (§4) |
| `videos.update` briše svako neposlato polje poslatog dela (opis, tagovi…) | menja se samo kroz `yt-publish.mjs` (allowlista `YT_SNIPPET_WRITABLE`); nikad ručni update kopijom odgovora |

## 8. Kad nisi siguran

Ne pogađaj ugovor — pročitaj `schemas.md` i `contract.mjs`. Ne pogađaj kreativnu odluku koja menja narraciju, plafon, cenu ili javni
izgled — pitaj vlasnika jednim konkretnim pitanjem sa preporukom. Sve ostalo (konvencija imena, redosled komandi, format izveštaja)
radi se po ovom dokumentu bez pitanja.
