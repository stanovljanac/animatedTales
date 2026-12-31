// tests/factcheck.test.mjs
//
//   node --test "tests/*.test.mjs"
//
// Strukturna provera research → skripta (tools/factcheck.mjs, skil at-script korak 4).
// Fixture-i: tests/fixtures/factcheck-ok (mora BLOCKING 0) i factcheck-broken (po jedna greška
// za svaki V kod). Sintetički slučajevi se grade u privremenom folderu iz factcheck-ok.
//
// Jedna odluka koju ovi testovi čuvaju: **BLOCKING 0 nije tačnost.** Test „tačan citat, pogrešan
// smisao" (claimed → killed) mora da PROĐE mašinu — to je granica alata, a hvata je korak 5 skila.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ADVISORY, CHECKS, canon, checkEpisode, findElements, foldSource, main, renderReport, vagueSentences,
} from '../tools/factcheck.mjs';
import { NARRATION_SPLIT_MARK, claimsErrors, narrationParts } from '../tools/contract.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OK = path.join(HERE, 'fixtures', 'factcheck-ok');
const BROKEN = path.join(HERE, 'fixtures', 'factcheck-broken');

/** Kopija factcheck-ok u privremeni folder; `edit` menja skriptu i/ili claims pre provere. */
function variant({ script, claims } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factcheck-'));
  fs.cpSync(OK, dir, { recursive: true });
  if (script) {
    const md = fs.readFileSync(path.join(dir, 'script.md'), 'utf8');
    fs.writeFileSync(path.join(dir, 'script.md'), script(md));
  }
  if (claims) {
    const doc = JSON.parse(fs.readFileSync(path.join(dir, 'claims.json'), 'utf8'));
    claims(doc);
    fs.writeFileSync(path.join(dir, 'claims.json'), JSON.stringify(doc, null, 2));
  }
  return dir;
}

const codes = (list) => [...new Set(list.map((f) => f.code))].sort();
const claim = (doc, id) => doc.claims.find((c) => c.id === id);

// ---------------------------------------------------------------- fixture-i

test('factcheck-ok: claims.json prolazi ugovor i BLOCKING je prazan', () => {
  const doc = JSON.parse(fs.readFileSync(path.join(OK, 'claims.json'), 'utf8'));
  assert.deepEqual(claimsErrors(doc), []);
  const r = checkEpisode(OK);
  assert.deepEqual(r.findings, [], r.findings.map((f) => `${f.code} ${f.where} ${f.message}`).join('\n'));
});

test('factcheck-ok: ADVISORY postoji i ne menja ishod (A3 samo tertiary, A4 „only")', () => {
  const r = checkEpisode(OK);
  assert.ok(r.signals.some((s) => s.code === 'A3' && s.where === 'C01'));
  assert.ok(r.signals.some((s) => s.code === 'A4' && /only/.test(s.message)));
  for (const s of r.signals) assert.ok(ADVISORY.includes(s.code));
});

test('factcheck-broken: svaki BLOCKING kod se javlja tačno jednom', () => {
  const r = checkEpisode(BROKEN);
  assert.deepEqual(codes(r.findings), [...CHECKS].sort());
  for (const code of CHECKS) {
    assert.equal(r.findings.filter((f) => f.code === code).length, 1, `${code} nije tačno jednom`);
  }
});

test('factcheck-broken: 986 -> 896 samo u skripti daje V3 (veza pukla) i V1 (896 bez stavke)', () => {
  const r = checkEpisode(BROKEN);
  assert.match(r.findings.find((f) => f.code === 'V3').message, /later claimed 986 kills/);
  assert.match(r.findings.find((f) => f.code === 'V1').message, /896/);
});

// ---------------------------------------------------------------- V1: elementi skripte

test('findElements: cifre, brojevi rečima, meseci i ime usred rečenice', () => {
  const els = findElements('About twenty thousand emus reached Campion on 4 November 1932.');
  const texts = els.map((e) => `${e.kind}:${e.text}`);
  assert.deepEqual(texts, [
    'number:twenty thousand', 'name:Campion', 'number:4', 'date:November', 'number:1932',
  ]);
});

test('findElements: „one" sam nije broj, „one hundred" i „twenty-one" jesu', () => {
  assert.deepEqual(findElements('No one saw one of them.'), []);
  assert.deepEqual(findElements('They lost one hundred men and twenty-one guns.').map((e) => e.text),
    ['one hundred', 'twenty-one']);
});

test('findElements: godina rečima i vek', () => {
  assert.deepEqual(findElements('It began in nineteen thirty-two, in the ninth century style.').map((e) => e.text),
    ['nineteen thirty-two', 'ninth century']);
});

test('findElements: ime na početku rečenice i „I" alat ne vidi — granica iz SKILL.md', () => {
  assert.deepEqual(findElements('Meredith said I was wrong.'), []);
});

test('V1: broj napisan rečima bez stavke je BLOCKING', () => {
  const dir = variant({ script: (md) => md.replace('Tradition says', 'Some three hundred farmers agreed. Tradition says') });
  const r = checkEpisode(dir);
  const v1 = r.findings.filter((f) => f.code === 'V1');
  assert.equal(v1.length, 1);
  assert.match(v1[0].message, /three hundred/);
});

test('V1: ime usred rečenice pokriveno kroz terms prolazi, nepoznato ime pada', () => {
  const ok = variant({ script: (md) => md.replace('Tradition says', 'Later, Meredith went home. Tradition says') });
  assert.deepEqual(checkEpisode(ok).findings, []);
  const bad = variant({ script: (md) => md.replace('Tradition says', 'Later, Campion went home. Tradition says') });
  const v1 = checkEpisode(bad).findings.filter((f) => f.code === 'V1');
  assert.equal(v1.length, 1);
  assert.match(v1[0].message, /Campion/);
});

test('V1: element unutar navoda ne ide u V1 — navod ima svoj kod (V4)', () => {
  const dir = variant({ script: (md) => md.replace('Tradition says', 'A paper wrote “Campion lost 3,000 rounds.” Tradition says') });
  const r = checkEpisode(dir);
  assert.deepEqual(codes(r.findings), ['V4']);
});

// ---------------------------------------------------------------- V2: citat u tekstu izvora

test('foldSource: navodnici, crtice, razmaci i oznake referenci [12] se izjednačavaju', () => {
  assert.equal(foldSource('986 confirmed kills;[12] one “account”  —  fifty'),
    foldSource('986 confirmed kills; one "account" - fifty'));
  assert.equal(canon('a b … c'), 'a b ... c');
});

test('V2: citat koji ne stoji doslovno u sačuvanom tekstu je BLOCKING', () => {
  const dir = variant({ claims: (d) => { claim(d, 'C04').support[0].quote = 'On 4 November the gun jammed after only 21 birds'; } });
  const v2 = checkEpisode(dir).findings.filter((f) => f.code === 'V2');
  assert.equal(v2.length, 1);
  assert.equal(v2[0].where, 'C04');
});

// ---------------------------------------------------------------- V3, V4

test('V3: script_says koji nije u skripti je BLOCKING i pokazuje stavku', () => {
  const dir = variant({ claims: (d) => { claim(d, 'C03').script_says.push('three machine guns'); } });
  const v3 = checkEpisode(dir).findings.filter((f) => f.code === 'V3');
  assert.equal(v3.length, 1);
  assert.equal(v3[0].where, 'C03');
});

test('V4: navod bez stavke je BLOCKING; navod pokriven stavkom prolazi', () => {
  const dir = variant({ script: (md) => md.replace('Tradition says', 'The press wrote “a war on birds.” Tradition says') });
  assert.deepEqual(codes(checkEpisode(dir).findings), ['V4']);
});

// ---------------------------------------------------------------- V5: status izvora

test('V5: status full bez cache fajla — izvor ne važi kao pročitan', () => {
  const dir = variant();
  fs.rmSync(path.join(dir, '.cache', 'sources', 'S2.txt'));
  const v5 = checkEpisode(dir).findings.filter((f) => f.code === 'V5');
  // S2 kao izvor (jednom) + C06 i C07, koje drže samo S2 (C05 ima i S1, pa ostaje)
  assert.deepEqual(v5.map((f) => f.where).sort(), ['C06', 'C07', 'S2']);
});

test('V5: stavka koju skripta koristi, a stoji samo na summary izvoru, je BLOCKING', () => {
  const dir = variant({
    claims: (d) => {
      d.sources.push({ id: 'S4', title: 'Popular page (summary only)', url: 'https://example.org/p', kind: 'tertiary', status: 'summary', cache: null });
      claim(d, 'C06').support = [{ source: 'S4', quote: 'They can face machine guns with the invulnerability of tanks' }];
    },
  });
  const v5 = checkEpisode(dir).findings.filter((f) => f.code === 'V5');
  assert.deepEqual(v5.map((f) => f.where), ['C06']);
});

test('V5: nekorišćena stavka na nepročitanom izvoru nije nalaz, ali ide u „Nije provereno"', () => {
  const dir = variant({
    claims: (d) => {
      d.claims.push({ id: 'C08', category: 'INTERPRETATION', weight: 'O', text: 'x',
        support: [{ source: 'S3', quote: 'y' }], variants: [], script_says: [] });
    },
  });
  const r = checkEpisode(dir);
  assert.deepEqual(r.findings, []);
  const report = renderReport(r);
  assert.match(report, /## Nije provereno[\s\S]*S3[\s\S]*C08/);
});

// ---------------------------------------------------------------- predanje (TRADITION)
//
// Vlasnik, 2026-12-06: mit, legenda i usmeno predanje nemaju zvanične podatke — oslanjamo se na
// prepričavanje. Za TRADITION se zato ne traži dokaz da se desilo ni drugi izvor; traži se da je
// prepričavanje zaista viđeno (ne izmišljeno) i ograđeno u glasu.

test('TRADITION: jedno prepričavanje ne daje A3 — predanje se ne dokazuje', () => {
  const r = checkEpisode(OK);
  assert.ok(!r.signals.some((s) => s.code === 'A3' && s.where === 'C07'));
});

test('TRADITION na sažetku nije BLOCKING: A3 i „Nije provereno"; RECORD na sažetku ostaje V5', () => {
  const dir = variant({
    claims: (d) => {
      d.sources.push({ id: 'S4', title: 'Retelling seen only as a summary', url: 'https://example.org/r', kind: 'tertiary', status: 'summary', cache: null });
      claim(d, 'C07').support = [{ source: 'S4', quote: 'the emus won' }];
    },
  });
  const r = checkEpisode(dir);
  assert.deepEqual(r.findings, []);
  assert.ok(r.signals.some((s) => s.code === 'A3' && s.where === 'C07' && /sažet/.test(s.message)));
  assert.match(renderReport(r), /S4 .*summary.*u skripti: C07/);
});

test('TRADITION na nepročitanom izvoru (not_read) ostaje V5 — nepročitano predanje je izmišljeno', () => {
  const v5 = checkEpisode(BROKEN).findings.filter((f) => f.code === 'V5');
  assert.deepEqual(v5.map((f) => f.where), ['C07']);
});

// ---------------------------------------------------------------- V6

test('V6: neispravan claims.json — samo ugovorni nalazi, bez pada', () => {
  const dir = variant({ claims: (d) => { claim(d, 'C01').category = 'FACT'; } });
  const r = checkEpisode(dir);
  assert.deepEqual(codes(r.findings), ['V6']);
  assert.match(r.findings[0].message, /category "FACT"/);
});

test('V6: [sighs] i outro van 30–42 reči', () => {
  const dir = variant({ script: (md) => md.replace('Tradition says', '[sighs] Tradition says') });
  assert.match(checkEpisode(dir).findings.find((f) => f.code === 'V6').message, /\[sighs\]/);
});

// ---------------------------------------------------------------- ADVISORY

test('A1: TRADITION bez ograde u istoj rečenici (ograda iz susedne rečenice pripada drugoj tvrdnji)', () => {
  const dir = variant({ script: (md) => md.replace('Tradition says the emus won.', 'In the end, the emus won.') });
  const r = checkEpisode(dir);
  assert.deepEqual(r.findings, []);
  assert.ok(r.signals.some((s) => s.code === 'A1' && s.where === 'C07'));
});

test('A2: variants bez raspona ni ograde u rečenici', () => {
  const dir = variant({
    script: (md) => md.replace('Meredith later claimed 986 kills, and historians still debate that number.', 'Meredith later claimed 986 kills.'),
  });
  // „claimed" je i sam ograda; bez nje A2 mora da se javi
  const dir2 = variant({
    script: (md) => md.replace('Meredith later claimed 986 kills, and historians still debate that number.', 'The army counted 986 kills.'),
    claims: (d) => { claim(d, 'C05').script_says = ['counted 986 kills']; },
  });
  assert.ok(!checkEpisode(dir).signals.some((s) => s.code === 'A2'));
  assert.ok(checkEpisode(dir2).signals.some((s) => s.code === 'A2' && s.where === 'C05'));
});

test('A5: preko ~1.160 reči je ADVISORY, nikad BLOCKING (meri se trajanje)', () => {
  const long = Array.from({ length: 1200 }, () => 'word').join(' ') + '.';
  const dir = variant({ script: (md) => md.replace('Tradition says', long + ' Tradition says') });
  const r = checkEpisode(dir);
  assert.deepEqual(r.findings, []);
  assert.ok(r.signals.some((s) => s.code === 'A5'));
});

// ---------------------------------------------------------------- granica alata

test('granica: tačan citat, pogrešan smisao (claimed -> killed) PROLAZI mašinu', () => {
  const dir = variant({
    script: (md) => md.replace('Meredith later claimed 986 kills, and historians still debate that number.',
      'Meredith later killed 986 emus, and historians still debate that number.'),
    claims: (d) => { claim(d, 'C05').script_says = ['later killed 986 emus']; },
  });
  // Citat „986 confirmed kills" je i dalje doslovan, veza je cela — alat ne vidi da je tvrdnja
  // postala činjenica. To hvata korak 5.1 skila at-script.
  assert.deepEqual(checkEpisode(dir).findings, []);
});

test('E tabela: stavka čija je veza pukla (V3) ostaje u tabeli koraka 5, sa oznakom V3', () => {
  // Acceptance test 2026-12-06: 986 -> 896 u skripti je izbacilo C05 iz tabele, pa bi recenzent
  // koji radi korak 5 po tabeli preskočio baš stavku koja je pukla.
  const r = checkEpisode(BROKEN);
  const c05 = r.essential.find((e) => e.claim.id === 'C05');
  assert.ok(c05, 'C05 nije u E tabeli');
  assert.deepEqual(c05.sentences, []);
  assert.match(renderReport(r), /\| C05 \| RECORD \| .* \| nije nađeno \(V3\) \|/);
});

test('izveštaj: BLOCKING 0 se ne predstavlja kao tačnost', () => {
  const report = renderReport(checkEpisode(OK));
  assert.match(report, /^<!-- DO-NOT-EDIT/);
  assert.match(report, /nije potvrda istorijske tačnosti/i);
  assert.match(report, /## Stavke sa weight E u skripti/);
});

// ---------------------------------------------------------------- CLI

test('main: ok fixture -> 0, broken -> 1, epizoda bez claims.json -> greška sa uputstvom', async () => {
  const log = console.log;
  console.log = () => {};
  try {
    assert.equal(await main([variant(), '--no-write']), 0);
    assert.equal(await main([BROKEN, '--no-write']), 1);
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'factcheck-empty-'));
    fs.writeFileSync(path.join(empty, 'script.md'), 'One sentence.\n');
    await assert.rejects(() => main([empty, '--no-write']), /nema claims\.json/);
  } finally {
    console.log = log;
  }
});

test('main: piše factcheck-report.md u folder epizode', async () => {
  const dir = variant();
  const log = console.log;
  console.log = () => {};
  try {
    await main([dir]);
  } finally {
    console.log = log;
  }
  assert.ok(fs.existsSync(path.join(dir, 'factcheck-report.md')));
});

// ---------------------------------------------------------------- dugačka naracija (2026-12-12)
// ElevenLabs prima najviše 10.000 znakova odjednom, pa duža skripta nosi red NARRATION_SPLIT_MARK.

/** Pasus bez ijednog elementa koji traži stavku, približno zadate dužine. */
const filler = (chars) => 'word '.repeat(Math.floor(chars / 5)).trim() + '.';

test('narrationParts: bez komentara i naslova, sa audio tagovima, rez na oznaci', () => {
  const md = `<!-- beleška -->\n[serious] One.\n\n${NARRATION_SPLIT_MARK}\n\nTwo.\n\n## OUTRO\n\n[happy] Bye.\n\n<!-- ALT 1: x -->\n`;
  assert.deepEqual(narrationParts(md), ['[serious] One.', 'Two.\n\n[happy] Bye.']);
  assert.deepEqual(narrationParts('One.'), ['One.']);
});

test('V6: deo naracije preko 10.000 znakova bez oznake podele', () => {
  const long = (mark) => (md) => md.replace('Tradition says', `${filler(6000)}\n\n${mark}${filler(6000)}\n\nTradition says`);
  const bad = checkEpisode(variant({ script: long('') }));
  assert.deepEqual(codes(bad.findings), ['V6']);
  assert.match(bad.findings[0].message, /10000/);
  const good = checkEpisode(variant({ script: long(`${NARRATION_SPLIT_MARK}\n\n`) }));
  assert.deepEqual(good.findings, []);
  assert.equal(good.stats.parts.length, 2);
  assert.match(renderReport(good), /delovi za ElevenLabs/);
});

test('A5: format documentary nema granicu reči (vlasnik, 31. dec 2026)', () => {
  const words = (n) => (md) => md.replace('Tradition says', `${'word '.repeat(n).trim()}. Tradition says`);
  const asDocumentary = (n) => {
    const dir = variant({ script: words(n) });
    fs.writeFileSync(path.join(dir, 'episode.json'), JSON.stringify({ format: 'documentary' }));
    return checkEpisode(dir);
  };
  assert.ok(!asDocumentary(1300).signals.some((s) => s.code === 'A5'));
  const long = asDocumentary(3000);
  assert.ok(!long.signals.some((s) => s.code === 'A5'));
  assert.doesNotMatch(renderReport(long), /reči \(telo \+ outro\) \/ ~/);
});

// ---------------------------------------------------------------- A6: zamenica bez imena (31. dec 2026)

test('A6: pasus koji počinje zamenicom bez imena u rečenici je signal; sa imenom nije', () => {
  const md = (p) => `## COMPLETE NARRATION SCRIPT\n\n[serious] Mary wrote a letter.\n\n${p}\n\n## OUTRO\n\nHe left. He ran. He fell.\n`;
  assert.deepEqual(vagueSentences(md('[somber] They read out the letters. Mary listened.')).map((v) => [v.n, v.kind]),
    [[2, 'paragraph']]);
  assert.deepEqual(vagueSentences(md('They read out the letters to Mary.')), []);
  assert.deepEqual(vagueSentences(md('The judges read out the letters.')), []);
});

test('A6: tri rečenice zaredom na zamenicu bez imena su jedan signal; ime prekida niz; outro je izuzet', () => {
  const md = (p) => `## COMPLETE NARRATION SCRIPT\n\n${p}\n\n## OUTRO\n\nHe left. He ran. He fell.\n`;
  const run = vagueSentences(md('Phelippes took the letter. He opened it. He read it. He copied it. He sealed it.'));
  assert.deepEqual(run.map((v) => [v.n, v.kind, v.length]), [[2, 'run', 4]]);
  assert.deepEqual(vagueSentences(md('Phelippes took the letter. He opened it. He sent Walsingham a copy. He sealed it.')), []);
});

test('A6 je ADVISORY: ne menja BLOCKING', () => {
  const r = checkEpisode(variant({ script: (md) => md.replace('## OUTRO', 'They left the field.\n\n## OUTRO') }));
  assert.deepEqual(r.findings, []);
  assert.ok(r.signals.some((s) => s.code === 'A6' && /They left/.test(s.message)));
});
