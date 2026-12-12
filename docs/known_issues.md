# Poznati problemi

Lagana lista **stvarno otvorenih** stavki, stanje 2026-12-11. Zatvoreno → obriši red (istorija je u git-u).
Šire odluke i odstupanja: [`plan/00-INDEX.md`](plan/00-INDEX.md) · ugovor: [`reference/schemas.md`](reference/schemas.md) §5.

## Uraditi

| ID | Problem | Sledeći korak |
|---|---|---|
| KI-03 | `tools/config.json` → `ffmpegPath` je apsolutna putanja (`C:\Python311\…`); alati ne rade na drugoj mašini | detekcija: PATH → `imageio_ffmpeg` |
| KI-04 | `plan/00-INDEX.md`: C13–C15 nisu štiklirani, a suvi hod je odrađen (tyr-and-fenrir, pa antikythera-mechanism) | ažurirati statuse |
| KI-12 | Backup i upload (7. dec 2026) nisu pušteni na pravim servisima: nema rclone-a; upload još nije otpremio nijedan video (prijava `youtube.force-ssl` i blok `youtube` u `config.json` urađeni 11. dec 2026, dry-run greek-gods-compilation prolazi); `/privacy` je komitovan u repou sajta, ali nije objavljen (fali kontakt adresa) | koraci vlasnika: TECH §5.9 (Branding, Publish app), §5.10 (rclone); zatim prvi upload (greek-gods-compilation), pa `disk --backup` + vraćanje emu-war, prevod (`localize --prepare`) + `yt-publish --video T1dXXCCkmfI --dry-run` |
| KI-14 | Prevod Claude agentima (`localize.mjs --prepare/--check/--import`, 11. dec 2026) još nije pušten na pravoj epizodi; potrošnja limita pretplate je samo procena (TECH §5.11) | prva sledeća epizoda sa izabranim naslovom: ceo tok sa tri subagenta, izmeriti i upisati u TECH §5.11 |
| KI-13 | Pilot provere klipova (plan Faza 7) nije pokrenut. Odluka vlasnika 11. dec 2026: pilot ide **preko Claude-a**, Faza 7 se ne napušta (Gemini ključ je ukinut). Claude ne gleda video, već kontakt-listu frejmova iz prozora `use_in..use_out`; pokret između frejmova (ruke, morfovanje) zato može da promakne, i to pilot treba da izmeri. Skupovi i kill kriterijumi ostaju; buffalo-jump 41/42 sad smeju u skup, jer sadržaj ne napušta mašinu | skripta u scratchpadu: kontakt-lista po klipu (6 frejmova, 480p, vreme na svakom) + SUBJECT, `locked_description`, animation prompt → subagenti ocenjuju **slepo** (ne znaju koji su klipovi loši, zamenjeni tekstovi pomešani) → tabela sa četiri reda + izmerena potrošnja limita vlasniku; prvo proveriti da loše verzije buffalo-jump 41/42 još postoje |

## Poznata ograničenja (svesno, ne popravlja se bez odluke)

| ID | Ograničenje | Zaobilaženje |
|---|---|---|
| KI-05 | **BLOCKING ne proverava** `beat.dur`, `beat.sentences`, `narration_says`, `viewer_sees` (INDEX #12); `render.mjs` ih traži pri prikazu | `lint` + `render` uvek zajedno |
| KI-06 | **C2** (multi-visual klipovi) je uvek 0: šablon animation prompta nema multi-visual oblik | ignoriši C2 dok se šablon ne proširi |
| KI-07 | **Medium** ide kroz UI editor: krhko prema promenama Medium-a; link je na opisu slike, ne na slici; neuspeo članak se ne ponavlja u nedogled (`status: "failed"`) | `medium.mjs --dump <url>`, ručna objava |
| KI-08 | **Flow** nema API-ja: klipovi i izbor slike su ručni; filter odbija klip pa treba Plan B/C | `flow-risk.mjs`, `alternatives.md`, `flow-filter.md` |
| KI-09 | Nema CI-ja za testove ni `package.json`; testovi se pokreću ručno (jedini posao u Actions je `yt-bot`) | `node --test "tests/*.test.mjs"` pre svakog commita |
| KI-10 | Ručno održavani spisci mogu da odlutaju: `config.json` → `disk.published[]`, `data.js` sajta (ledger, Series, shortsOrder), „Top 5" u `ideas.md` | proveri pri svakoj objavi |
| KI-15 | **Bot za komentare** (TECH §5.13): `CLAUDE_CODE_OAUTH_TOKEN` važi godinu dana: postavljen 10. dec 2026, ističe oko **10. dec 2027**; Claude CLI u poslu je zakucan na 2.1.341, a model na `claude-opus-5-5` (nova verzija ili model ručno, pa `dry_run`; kad se model povuče, Claude korak pada i prozor se ne pomera); GitHub zakazani posao kasni satima ili ga ispusti (11. dec 2026: 16 h; 12. dec do 12:35 UTC nije krenuo), zato dva termina dnevno od 12. dec, a hitno: Actions → yt-bot → *Run workflow*; GitHub gasi zakazan posao posle 60 dana bez aktivnosti repoa; komentari na čekanju (held for review) se ne vide; bot odgovara samo jednom po niti | obnova: `claude setup-token` → `gh secret set CLAUDE_CODE_OAUTH_TOKEN` (na ovoj mašini `claude` nije na PATH-u, živi u VS Code ekstenziji: `& (Get-ChildItem "$env:USERPROFILE\.vscode\extensions\anthropic.claude-code-*\resources\native-binary\claude.exe" \| Select-Object -Last 1).FullName setup-token`); ugašen cron: Actions → yt-bot → *Enable workflow* |
| KI-11 | Legacy epizode (`night-when-rome-almost-fell`, `polynesian-navigation`, `croesus`, `marathon`) nemaju skriptu ni `timing.json`; starije epizode drže `shorts.md` u korenu | ne migrirati bez zahteva |

## Nepotvrđeno

- **Krediti**: rok obnove 1.000 kr/mes posle prelaska na Google AI Pro i cena dokupa u Srbiji nisu potvrđeni (`reference/google-ai-plus.md` §1–2).
- **Flow-ov 1080p upscale** za Omni 1.2: cena nije proverena, a ni da li je bolji od lanczos-a u `assemble.mjs` (`google-ai-plus.md` §2).
- **Community post na Google-u**: da post kanala rangira za reči iz prve rečenice je zapažanje SEO praktičara, ne YouTube dokumentacija; posle prvog objavljenog posta (mansa-musa) proveri pretragu za njegovu liniju za pretragu. Ograničenje dužine teksta posta i to da li je link u postu klikabilan nisu potvrđeni u YouTube pomoći (`docs/community.md`).
- Planovi `plan/C01–C15` navode Veo i „max 10 s po shotu" — istorijski; važi `schemas.md` §5.14 (3–15 s, 3/6 kr/s).
- **Bot za komentare** (TECH §5.13): dozvole za `claude -p` u `yt-bot.yml` (`--tools "Read,Write"`, `Edit(bot/run/outbox.json)`
  pokriva i Write, `dontAsk` odbija čitanje van radnog foldera) su iz dokumentacije Claude Code-a od 10. dec 2026, delom iz
  sažetka stranice; prva provera je ručni suvi prolaz (`gh workflow run yt-bot.yml -f dry_run=true`). Da YouTube ne zadržava
  odgovore bota kao spam (bot je Approved user) proverava se u testu uživo (plan Task 11).
- **`yt-publish`**: da lista otpremanja kanala vraća vlasniku i privatne videe (zaštita od duplog upload-a posle istekle sesije) i
  da odgovor na insert vraća `containsSyntheticMedia` nije provereno na pravom nalogu; cene kvote nisu izmerene (TECH §5.12).
