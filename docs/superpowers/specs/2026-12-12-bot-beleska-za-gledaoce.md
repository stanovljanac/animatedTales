# Bot odgovara ko nedostaje i šta nije tačno — kratak dizajn

> 12. dec 2026. Vlasnik je odobrio predlog istog dana (stavke 1–4, bez research-a delova). Nadovezuje se na
> `2026-12-09-yt-comment-bot.md` i `2026-12-11-bot-nove-epizode.md`.

**Namera.** Na kompilaciji Greek Gods gledalac je pitao da li su to 12 bogova sa Olimpa i ko nedostaje. Bot je 11. dec
pročitao komentar i ćutao. Cilj: bot odgovara na „ko nedostaje", „zaboravili ste X" i „pogrešno je" kad je odgovor
poznat, a ćuti kao i do sada kad nije.

**Nalaz** (lokalna proba, isti komentar; CLI 2.1.341 kao u poslu i noviji 2.1.346, bez razlike u ishodu):

| Baza i pravila | Sonnet | Opus |
|---|---|---|
| dosadašnji | ćuti 3 od 3 | odgovara 9 od 9, ali nikad ne kaže ko nedostaje |
| novi | odgovara 8 od 8 | odgovara 11 od 11 |

Posao nije zadavao model i nije ga beležio, pa je verovatno, ali nije potvrđeno, da je na GitHub-u radio Sonnet.

**Šta se menja.**
1. `episodes/<slug>/viewer-notes.md`: javna beleška na engleskom, pitanja kao `##`, odgovor ispod. Ulazi u bazu kao
   „Viewer notes", odmah posle opisa. Prva je za kompilaciju.
2. `bot/rules.md`: sumnja, „you forgot X" i prijavljena greška su `a` kad baza direktno odgovara; do tri citata i
   zaključak koji iz njih direktno sledi; radni planovi iz research-a se ne pominju (pravilo 13). Predlog teme
   (c) dobija samo zahvalnost, jer je Opus dodavao „there is no promise…", što provera odbija.
3. `yt-bot.yml`: `--model claude-opus-5-5`; log ispisuje imena modela i broj odluka po kategoriji, nikad tekst.
4. Beleška se piše uz publish (`docs/publish.md`, VIEWER NOTES); `--check` daje ADVISORY kad je nema.

**Ne-ciljevi.** Beleške za stare epizode unazad; novi oblik outbox-a.

**Pristupi.**
- **Samo beleška (izabrano):** tačan odgovor sa oba modela, baza kompilacije oko 16.000 znakova.
- **Beleška i research sva četiri dela:** isti odgovor na ovaj komentar, uz sitnice (pevanje Ilijade); baza oko 84.000
  znakova i nosi interne planove. Izostavljeno, iako je 11. dec bilo odobreno.
- **Samo pravila, bez beleške:** ko nedostaje ne piše u bazi, pa odgovor ne bi imao citat.
