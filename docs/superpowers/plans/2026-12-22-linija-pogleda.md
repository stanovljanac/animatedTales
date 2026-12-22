# Linija pogleda (R11) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pravilo „pogled stiže do onoga koga gleda" u dokumentima, ADVISORY signal R11 u `lint.mjs` sa testom, i ashoka-kalinga 22 i 33 prepisani po pravilu.

**Architecture:** R11 je čista funkcija nad `image_prompt` linijama `FRAME LAYOUT` i `FACING` (isti obrazac kao R9/R10: liste u `contract.mjs`, `r11Hit()` + `checkR11()` u `lint.mjs`, red u `advise()`). Dokumenta nose recept od četiri bloka iz probe.

**Tech Stack:** čist Node 22+, `node:test`, bez zavisnosti.

**Spec:** `docs/superpowers/specs/2026-12-22-linija-pogleda.md`

## Global Constraints

- ADVISORY nikad ne obara exit code (AGENTS §6); R11 ide u `ADVISORY` listu, ne u `CHECKS`.
- Komentari na srpskom, sa obrazloženjem i datumom (22. dec 2026).
- Scena (`render_mode: "scene"`) se ne meri (`promptsOnly`); still shot se meri (ima image prompt); end kartica (poslednji shot) se ne meri.
- Commit poruke `feat:`/`docs:` na srpskom + atribucija; komituju se **samo** fajlovi ove izmene (na grani radi i druga sesija).

## Review Focus

- `FRAME LAYOUT` bez strana (samo `center`, `upper third`) — R11 ćuti.
- `near-camera` i `medium` na **istoj** strani (dva lika levo) — R11 ćuti.
- Kadar preko ramena koji kaže `from behind` / `back` — R11 ćuti.
- Pejzaž: `near-camera` lik i krdo `small and hazy` na suprotnoj strani — R11 ćuti.
- Prompt bez `FRAME LAYOUT` ili `FACING` linije — R11 ćuti, ne baca.

---

### Task 1: R11 u lint.mjs

**Files:**
- Modify: `tools/contract.mjs` (posle R10 lista), `tools/lint.mjs` (zaglavlje, import, `ADVISORY`, nova sekcija posle R10, `advise()`, `ADVISORY_TITLES`, `ADVISORY_NOTES`)
- Test: `tests/lint-advisory.test.mjs` (nova sekcija posle R10; R11 u listi scene-testa), `tests/lint-blocking.test.mjs` (`PROMPT_CODES` dobija `R11`)

**Interfaces:**
- Produces: `contract.mjs` → `R11_LEFT`, `R11_RIGHT` (prefiksi segmenta `FRAME LAYOUT` po strani), `R11_FAR = ['medium']`, `R11_BEHIND = ['from behind', 'back', 'backs', 'over the shoulder', 'over his shoulder', 'over her shoulder']`.
- Produces: `lint.mjs` → `export function r11Hit(imagePrompt: string): {near: string, far: string} | null`; signal `R11`, `where: 'shot NN'`, `measured: '1×'`, poruka `FRAME LAYOUT: „<near segment>" ↔ „<far segment>"` (svaki segment skraćen na 60 znakova).

- [ ] **Step 1: testovi** — `R11: ashoka 02 pre prepisa — pada` (stari FRAME LAYOUT/FACING iz spec-a → jedan signal, poruka sadrži `near-camera` i `medium`); `R11: ashoka 02 posle prepisa ćuti`; `R11: preko ramena ćuti` (`FACING: we see Ashoka from behind…`); `R11: pejzaž small and hazy ćuti`; `R11: ista strana, bez strana, bez linija — ćuti`; `R11: still se meri, end kartica ne; ADVISORY.includes('R11')`.
- [ ] **Step 2:** `node --test tests/lint-advisory.test.mjs` → R11 testovi padaju.
- [ ] **Step 3:** implementacija: segmenti `FRAME LAYOUT` po `;`, strana iz prefiksa, `near` = sadrži `near-camera`, `far` = sadrži reč iz `R11_FAR` i ne `near-camera`; pogodak kad su na suprotnim stranama, `FACING` ima `screen-left` i `screen-right` i nema reč iz `R11_BEHIND`.
- [ ] **Step 4:** `node --test "tests/*.test.mjs"` → sve zeleno; `node tools/lint.mjs episodes/ashoka-kalinga --no-media --no-write` → R11 na 22 i 33, ne na 02 i 21.
- [ ] **Step 5:** commit `feat: lint R11 — pogled preko dubine (near-camera ↔ medium)`.

### Task 2: Pravilo u dokumentima i skilovima

**Files:** `docs/AGENTS.md` (pravilo 30, Ponašanje 31–34), pozivi na stare brojeve (`docs/TECH.md`, `tools/factcheck.mjs`, `tools/scene.mjs`, `.claude/skills/at-script/SKILL.md`), `docs/reference/camera-language.md` (4. tvrdo pravilo), `docs/reference/prompt-templates.md` (obe kontrolne liste), `docs/reference/schemas.md` (§4.1 red R11, „R4–R10" → „R4–R11"), `docs/TECH.md` (lista signala), `.claude/skills/at-qa/SKILL.md`, `.claude/skills/at-storyboard/SKILL.md`.

- [ ] **Step 1:** upiši; recept iz spec-a doslovno (četiri bloka), primer 02 pre/posle.
- [ ] **Step 2:** `grep -rn "pravilo 3[0-4]"` — svaki poziv pokazuje na isto pravilo kao pre.
- [ ] **Step 3:** `node --test "tests/*.test.mjs"` i `node tests/check-fixtures.mjs` (camera-language je API za S1 — parser ne sme da pukne).
- [ ] **Step 4:** commit `docs: pravilo linije pogleda (AGENTS 30, camera-language, R11)`.

### Task 3: ashoka-kalinga 22 i 33

**Files:** `episodes/ashoka-kalinga/storyboard.json` (+ `storyboard.md` kroz `render.mjs`)

- [ ] **Step 1:** prepiši image prompt 22 i 33 po receptu; animation prompt samo gde se slika promenila (pokret preko kadra, ne u dubinu).
- [ ] **Step 2:** `node tools/lint.mjs episodes/ashoka-kalinga --no-media` → BLOCKING 0, bez R11 i R9 na 02/21/22/33; `node tools/render.mjs episodes/ashoka-kalinga`.
- [ ] **Step 3:** commit `fix: ashoka-kalinga 02, 21, 22, 33 — kadar sa strane po pravilu linije pogleda`.

### Task 4: Memorija i završna provera

- [ ] memorija `linija-pogleda-bocni-kadar.md` + red u `MEMORY.md`.
- [ ] AGENTS §5: testovi, `check-fixtures`, `lint` ashoka, `ls -l` storyboard.*, `git status`.
