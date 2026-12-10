# Poznati problemi

Lagana lista **stvarno otvorenih** stavki, stanje 2026-12-11. Zatvoreno → obriši red (istorija je u git-u).
Šire odluke i odstupanja: [`plan/00-INDEX.md`](plan/00-INDEX.md) · ugovor: [`reference/schemas.md`](reference/schemas.md) §5.

## Uraditi

| ID | Problem | Sledeći korak |
|---|---|---|
| KI-01 | `main` zaostaje za radnom granom `fix/gen-len-i-qa-greek-gods-1` (broj: `git rev-list --count main..HEAD`; bilo 52 na dan 2026-11-22) | odluka vlasnika: merge ili PR |
| KI-03 | `tools/config.json` → `ffmpegPath` je apsolutna putanja (`C:\Python311\…`); alati ne rade na drugoj mašini | detekcija: PATH → `imageio_ffmpeg` |
| KI-04 | `plan/00-INDEX.md`: C13–C15 nisu štiklirani, a suvi hod je odrađen (tyr-and-fenrir, pa antikythera-mechanism) | ažurirati statuse |
| KI-12 | Backup i upload (7. dec 2026) nisu pušteni na pravim servisima: nema rclone-a ni `youtube.force-ssl` prijave (prevod radi: greek-gods-compilation 10. dec 2026); `/privacy` je komitovan u repou sajta, ali nije objavljen (fali kontakt adresa) | koraci vlasnika: TECH §5.9 (Branding, Publish app), §5.10 (rclone), §5.12 (`--login`, `--inspect` → blok `youtube` u `config.json`); zatim `disk --backup` + vraćanje emu-war, prevod (`localize --prepare`) + `yt-publish --video T1dXXCCkmfI --dry-run` |
| KI-14 | Prevod Claude agentima (`localize.mjs --prepare/--check/--import`, 11. dec 2026) još nije pušten na pravoj epizodi; potrošnja limita pretplate je samo procena (TECH §5.11) | prva sledeća epizoda sa izabranim naslovom: ceo tok sa tri subagenta, izmeriti i upisati u TECH §5.11 |
| KI-13 | Pilot provere klipova Geminijem (plan Faza 7) nije pokrenut, a Gemini ključ je ukinut 11. dec 2026 (vlasnik). U skupu „pravi loši" su buffalo-jump 41/42, a buffalo-jump nije javan (emu-war 08/12 jesu, u objavljenom videu) | vlasnik bira: pilot preko Claude-a (frejmovi klipa) ili odustajanje od Faze 7; tek onda pilot |

## Poznata ograničenja (svesno, ne popravlja se bez odluke)

| ID | Ograničenje | Zaobilaženje |
|---|---|---|
| KI-05 | **BLOCKING ne proverava** `beat.dur`, `beat.sentences`, `narration_says`, `viewer_sees` (INDEX #12); `render.mjs` ih traži pri prikazu | `lint` + `render` uvek zajedno |
| KI-06 | **C2** (multi-visual klipovi) je uvek 0: šablon animation prompta nema multi-visual oblik | ignoriši C2 dok se šablon ne proširi |
| KI-07 | **Medium** ide kroz UI editor: krhko prema promenama Medium-a; link je na opisu slike, ne na slici; neuspeo članak se ne ponavlja u nedogled (`status: "failed"`) | `medium.mjs --dump <url>`, ručna objava |
| KI-08 | **Flow** nema API-ja: klipovi i izbor slike su ručni; filter odbija klip pa treba Plan B/C | `flow-risk.mjs`, `alternatives.md`, `flow-filter.md` |
| KI-09 | Nema CI-ja ni `package.json`; testovi se pokreću ručno | `node --test "tests/*.test.mjs"` pre svakog commita |
| KI-10 | Ručno održavani spisci mogu da odlutaju: `config.json` → `disk.published[]`, `data.js` sajta (ledger, Series, shortsOrder), „Top 5" u `ideas.md` | proveri pri svakoj objavi |
| KI-11 | Legacy epizode (`night-when-rome-almost-fell`, `polynesian-navigation`, `croesus`, `marathon`) nemaju skriptu ni `timing.json`; starije epizode drže `shorts.md` u korenu | ne migrirati bez zahteva |

## Nepotvrđeno

- **Krediti**: rok obnove 1.000 kr/mes posle prelaska na Google AI Pro i cena dokupa u Srbiji nisu potvrđeni (`reference/google-ai-plus.md` §1–2).
- **Flow-ov 1080p upscale** za Omni 1.2: cena nije proverena, a ni da li je bolji od lanczos-a u `assemble.mjs` (`google-ai-plus.md` §2).
- **Community post na Google-u**: da post kanala rangira za reči iz prve rečenice je zapažanje SEO praktičara, ne YouTube dokumentacija; posle prvog objavljenog posta (mansa-musa) proveri pretragu za njegovu liniju za pretragu. Ograničenje dužine teksta posta i to da li je link u postu klikabilan nisu potvrđeni u YouTube pomoći (`docs/community.md`).
- Planovi `plan/C01–C15` navode Veo i „max 10 s po shotu" — istorijski; važi `schemas.md` §5.14 (3–15 s, 3/6 kr/s).
- **`yt-publish`**: da lista otpremanja kanala vraća vlasniku i privatne videe (zaštita od duplog upload-a posle istekle sesije) i
  da odgovor na insert vraća `containsSyntheticMedia` nije provereno na pravom nalogu; cene kvote nisu izmerene (TECH §5.12).
