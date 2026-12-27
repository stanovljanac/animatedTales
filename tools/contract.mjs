// tools/contract.mjs
//
// Izvršni oblik ugovora iz docs/reference/schemas.md — kanonski helperi i rečnici na
// jednom mestu. Uvoze ih `tools/lint.mjs`, `tools/timeline.mjs` i `tests/check-fixtures.mjs`.
//
// Zašto postoji: schemas.md §0 kaže da lint.mjs preuzima helpere iz check-fixtures.mjs, a ne
// piše ih ponovo. Doslovno to nije izvodljivo — check-fixtures.mjs radi ceo posao na uvozu
// (čita fixture, štampa izveštaj, zove process.exit), pa bi `import` iz njega oborio linter.
// Uz to bi tools/ zavisio od tests/, što obrće smer zavisnosti. Namera ugovora (jedna
// definicija, ne dve) ispunjena je ovim modulom: helperi žive ovde, oba potrošača ih uvoze.
//
// S1 liste se NE drže ovde nego se čitaju iz docs/reference/camera-language.md
// (zahtev iz docs/plan/C06-lint-blocking.md: „čitaj ih odatle, ne hardkoduj").

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------- helperi (schemas.md §0)

/** Kanonsko brojanje reči (schemas.md §0.6): token sa bar jednim alfanumerikom. */
export const countWords = (text) =>
  String(text).split(/\s+/).filter((t) => /[A-Za-z0-9]/.test(t)).length;

/** Kanonsko poređenje teksta (schemas.md §0.7): sažeta belina, ignorisana veličina slova. */
export const normalize = (s) => String(s).replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Ključ naslova ili opisa sa YouTube-a (11. dec 2026): isti tekst iz publish.md i sa kanala daje isti ključ.
 * Vlasnik na Shortove dopisuje hashtagove i emodžije, a editor menja crte i navodnike, pa strogi
 * `normalize` ne bi prepoznao sopstveni naslov. Naslov samo od hashtagova i emodžija daje prazan ključ.
 */
export const titleKey = (s) => normalize(String(s ?? '').normalize('NFKC')
  .replace(/#[\p{L}\p{N}_]+/gu, ' ')
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-')
  .replace(/[^\p{L}\p{N}'"-]+/gu, ' '));

/** Kanonska kvantizacija na frejm (schemas.md §0.2). */
export const q = (t, fps) => Math.round((Math.round(t * fps) / fps) * 1000) / 1000;

/** Provera frejm-poravnanja (schemas.md §0.2). */
export const isFrameAligned = (t, fps) => Math.abs(t * fps - Math.round(t * fps)) <= 0.02;

/** Zaokruživanje na 3 decimale (schemas.md §0.1). */
export const round3 = (t) => Math.round(t * 1000) / 1000;

/** Tolerancija na poređenja vremena; vrednosti su zaokružene na 3 decimale (schemas.md §3.7). */
export const EPS = 0.0011;

/**
 * Pečat jednog pokretanja za ime foldera ili fajla: lokalno `GGGG-MM-DDTHHMMSS`. Bez dvotačke, jer je
 * Windows ne prima u imenu; do sekunde, da dva pokretanja istog dana ne dele folder (6. dec 2026:
 * `disk.mjs --backup` stavlja staru verziju fajla u `_stare/<pečat>/`, a `idea-scan.mjs` piše zapis
 * pretrage po pečatu — pečat po danu bi drugo pokretanje istog dana prepisalo prvim). Sat zove CLI,
 * jezgro dobija gotov pečat (determinizam).
 */
export const STAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{6}$/;
export function fileStamp(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

// ---------------------------------------------------------------- rečnici (schemas.md §3.5, §3.6, §4)

/** Četiri zatvorene ose iz schemas.md §3.5. */
export const TAGS = {
  subject_type: ['character', 'group', 'environment', 'object', 'map-diagram', 'crowd', 'architecture'],
  shot_size: ['XLS', 'LS', 'MS', 'CU', 'ECU', 'aerial'],
  angle: ['eye', 'low', 'high', 'overhead', 'profile'],
  camera_motion: ['locked', 'push', 'pull', 'pan', 'track', 'parallax', 'reveal'],
};

// ---------------------------------------------------------------- režim rendera (schemas.md §3.3.2)

/**
 * Kako shot postaje slika u pokretu. `clip` je klip iz Flow-a (Omni); `still` je jedna slika
 * kojoj pokret daje montaža.
 *
 * **Odsutno polje znači `clip`.** Da je polje obavezno, svaki zatečeni `storyboard.json` bi u
 * trenutku uvođenja postao nevažeći i `schema_version` bi morao na 3 — a režim rendera i oblik
 * prompta su dve nezavisne ose. Shema opisuje oblik prompta; ovo opisuje šta se renderuje.
 *
 * `scene` (21. dec 2026, spec `docs/superpowers/specs/2026-12-20-scene-i-naracija.md` §2) je klip
 * koji crta `tools/scene.mjs` iz `scenes.json`: tabla, Vox ili satelitska mapa, svaki pokret na
 * izgovorenu reč. Treći režim, a ne „klip bez prompta": predstavljena kao Flow klip, scena bi
 * tražila prompt, `gen_len` i kredite kojih nema; preko still kadra, sliku koju niko ne vidi.
 */
export const RENDER_MODES = ['clip', 'still', 'scene'];

/** Pet pokreta koje montaža ume da izvede nad jednom slikom (assemble.mjs, `stillFilter`). */
export const STILL_MOTIONS = ['push', 'pull', 'pan-left', 'pan-right', 'hold'];

/**
 * Koji `tags.camera_motion` odgovara kom pokretu. Ne služi da se jedno izvede iz drugog —
 * `pan` ne kaže na koju stranu — nego da R7 (ADVISORY) prijavi kad se to dvoje razilazi.
 */
export const STILL_MOTION_CAMERA = {
  push: 'push',
  pull: 'pull',
  'pan-left': 'pan',
  'pan-right': 'pan',
  hold: 'locked',
};

/** @param {{render_mode?: string|null}} shot @returns {string} `clip` | `still` | zatečena vrednost */
export function renderMode(shot) {
  const m = shot?.render_mode;
  return m === undefined || m === null ? 'clip' : m;
}

/** @param {{render_mode?: string|null}} shot */
export const isStill = (shot) => renderMode(shot) === 'still';

/** @param {{render_mode?: string|null}} shot */
export const isScene = (shot) => renderMode(shot) === 'scene';

/**
 * Flow klip: odsutno, `null` i `'clip'`. Postoji uz `isStill` jer „sve što nije still" od
 * uvođenja scene više nije klip, a provere prompta i kredita važe samo za klip.
 * @param {{render_mode?: string|null}} shot
 */
export const isClip = (shot) => renderMode(shot) === 'clip';

/**
 * Izvor scene nosi ime scene, ne broj shota (spec §4.2): prenumerisanje shotova ga ne kvari,
 * a ista scena se ne može tiho preimenovati u tuđ klip.
 * @param {string} id ime scene (SLUG)
 */
export const sceneSource = (id) => `shots/scene-${id}.mp4`;

/** Katalog vizuelnih uređaja (schemas.md §3.6). */
export const DEVICES = ['animated-map', 'ledger-accumulation', 'process-cutaway', 'before-after',
  'timeline-seasons', 'macro-object', 'silhouette', 'crowd-as-texture', 'empty-aftermath'];

export const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** S2: nazivi blokova se traže verzalom, sa dvotačkom (camera-language.md). */
export const S2_BLOCKS = ['CAMERA', 'FRAME LAYOUT', 'FACING', 'SCREEN DIRECTION', 'NOT IN FRAME'];

/**
 * S2 na shemi 2: uz pet kamera-blokova i dva bloka vizuelne težine.
 * `SUBJECT` nosi PRIMARY lock (S5), `DETAIL` gustinu vezanu za `tags.shot_size`
 * (style-string.md). `SCALE` nije ovde jer je uslovan — vidi S4.
 */
export const S2_BLOCKS_V2 = [...S2_BLOCKS, 'SUBJECT', 'DETAIL'];

/** S3: reči koje impliciraju rez unutar klipa (schemas.md §4). */
export const S3_WORDS = ['then', 'later', 'afterwards', 'cuts to', 'meanwhile'];

/**
 * R10: glagol pokreta koji video model čita doslovno (vlasnik, 2026-12-08). Model glagolu daje
 * najčešće značenje za subjekat koji ga nosi: „the heap rises" je za njega „bizoni ustaju", pa su
 * mrtve životinje u buffalo-jump 44 ustale i krenule ka mladiću, a „climbs on along the foot of the
 * cliff, from boulder to boulder" (43) je postalo penjanje uz vertikalan zid.
 *
 * Neživ subjekat (gomila, tela, statua) sme samo glagole gravitacije i spoljne sile (falls, drops,
 * lands, slides down, is dragged); glagoli ispod pripadaju živom biću. Liste su namerno uske:
 * široka verzija (svaki `climb`, svaka gomila u rečenici) je na jedanaest epizoda dala 62 pogotka,
 * skoro sve lažne („the light climbs the wall", „the people reach the heap").
 */
export const R10_INERT = [
  'heap', 'heaps', 'pile', 'piles', 'mound', 'mounds', 'bodies', 'carcass', 'carcasses',
  'corpse', 'corpses', 'statue', 'statues', 'skeleton', 'skeletons', 'the dead',
];
export const R10_AGENCY = [
  'rise', 'rises', 'rising', 'rose', 'climb', 'climbs', 'climbing',
  'stand up', 'stands up', 'standing up', 'get up', 'gets up', 'getting up',
  'shift', 'shifts', 'shifting', 'stir', 'stirs', 'stirring', 'wake', 'wakes', 'waking',
  'walk', 'walks', 'walking', 'crawl', 'crawls', 'crawling',
  'move toward', 'moves toward', 'moving toward', 'move forward', 'moves forward', 'moving forward',
  'reach', 'reaches', 'reaching', 'come alive', 'comes alive', 'coming alive', 'comes toward',
  'lifts its head', 'lift their heads', 'raises its head', 'raise their heads',
  'turns its head', 'turn their heads',
];
/** Reči koje prekidaju vezu subjekta i glagola: posle njih glagol pripada drugoj klauzi. */
export const R10_CLAUSE_BREAKS = ['as', 'while', 'when', 'where', 'who', 'which', 'that', 'and the', 'and a', 'and his', 'and her', 'and their'];
/** Vertikalni glagol uz horizontalan pravac: lik koji „climbs along" ide uz zid, ne duž njega. */
export const R10_CLIMB = ['climb', 'climbs', 'climbing', 'clambers', 'clambering', 'scrambles', 'scrambling'];
export const R10_ALONG = ['along', 'across', 'sideways'];
/** Svetlo, senka i dim smeju da „climb along": nemaju telo koje bi se penjalo. */
export const R10_LIGHT = ['light', 'sunlight', 'moonlight', 'glow', 'shadow', 'shadows', 'sun', 'moon', 'flame', 'flames', 'fire', 'smoke', 'mist', 'haze'];

/**
 * R11: pogled preko dubine (vlasnik, 2026-12-22; ashoka-kalinga 02). Razlika u veličini je u
 * `FRAME LAYOUT`-u instrukcija za dubinu (`camera-language.md`): lik `near-camera` na jednoj strani
 * i sagovornik `medium` na drugoj stoje na dve dubine, pa bočni pogled bližeg prolazi ispred
 * daljeg — kralj „gleda" službenike koji su duboko iza njega u sceni. Ispravno je ili ista dubina
 * (profil, ista veličina, niko blizu kamere) ili kadar preko ramena, gde je bliži viđen otpozadi.
 *
 * Strana je prefiks segmenta `FRAME LAYOUT`-a. Dalja strana je namerno samo `medium`: `small and
 * hazy` je skoro uvek pejzaž (krdo, grad na horizontu), gde bočni pogled u daljinu čita ispravno;
 * sa njim je signal na repou dao 60 pogodaka, a sa `medium` 24, svi razgovori na par koraka.
 */
export const R11_LEFT = ['left third', 'far left', 'left edge', 'lower-left', 'upper-left', 'lower left', 'upper left'];
export const R11_RIGHT = ['right third', 'far right', 'right edge', 'lower-right', 'upper-right', 'lower right', 'upper right'];
export const R11_FAR = ['medium'];
/** Kadar preko ramena: bliži lik viđen otpozadi gleda u dubinu, pa razlika u dubini nije greška. */
export const R11_BEHIND = ['from behind', 'back', 'backs', 'over the shoulder', 'over his shoulder', 'over her shoulder', 'over their shoulders'];

/** Pragovi iz BLOCKING tabele (docs/plan/C06-lint-blocking.md). */
export const LIMITS = {
  // T2, clip. Od Omni 1.2 Flash (2026-11-21) Flow generise 3-15s, pa je tvrdi plafon 15.
  // Cenovnik se lomi na 10s (vidi GEN_COST) i zato 10 nije ogranicenje nego granica
  // **jeftine sekunde**: planer reza (`timeline.mjs`, `tools/config.json`) i dalje ne pravi
  // shot duzi od 10s, a svaki clip iznad njega prijavljuje R8. 11-15s je odluka scene, ne
  // podrazumevano.
  useLen: { min: 3.0, max: 15.0 },
  longClip: 10.0,                    // R8 — iznad ove granice sekunda kosta duplo
  /**
   * T2, still. 3.0–10.0 je raspon klipa i za sliku ne znači ništa. Uži raspon sa nižim podom
   * drži tempo reza dovoljno visoko da niz slika čita kao film a ne kao slajdšou: epizoda od
   * četiri minuta pada na ~40–50 slika umesto 27. Pod je 2.5, a ne niže, zbog splittera —
   * rez kraći od toga ne može da padne na granicu rečenice u prosečnoj naraciji.
   */
  stillUseLen: { min: 2.5, max: 9.0 },
  /**
   * T2, scena (21. dec 2026, spec §3.1). Scena pokriva cele rečenice jednog beata i nikad se ne
   * seče, pa je raspon širi od klipa: ispod 3 s se pokret ne stigne pročitati, preko 30 s scena
   * liči na prezentaciju. Druga dužina znači drugo grupisanje rečenica, nikad ubrzavanje.
   */
  sceneUseLen: { min: 3.0, max: 30.0 },
  motionBelow: 9.0,                  // T3
  imageWords: { min: 90, max: 160 }, // P1, shema 1
  // P2. Plafon je podignut sa 100 na 110 kad je `MOTION BUDGET` linija dobila drugu
  // obavezu — uz budzet pokreta imenuje i `gen_len` (T4). Klauzula kosta ~5 reci, a 22
  // od 27 klipova prve epizode je vec stajalo na 96-100, pa bi plafon od 100 naterao
  // rezijsko skracivanje zbog knjigovodstva. Pomera se plafon, ne proza.
  //
  // 2026-10-10 udvostruceno, 110 -> 220, zajedno sa sva tri plafona ispod. Prorezi od 8-12
  // reci („0-2s: the crowd moves") ostavljali su modelu da sam izmisli sta se desava, a
  // poslednji prorez je propisivao mirovanje, pa je klip stao pre kraja naracije. Novi
  // oblik (prompt-templates.md, „Animation template") opisuje svaki prorez do kraja
  // `gen_len`-a sa dve recenice, i to ne staje u 110.
  animWords: { min: 60, max: 600 },
  // P2 za generisanje duze od 10s (Omni 1.2, 2026-11-21). Pravilo proreza (nijedan duzi od
  // 2.5s, svaki sa dve recenice) daje 6-7 proreza na 13-15s: ~25 reci po prorezu plus ~77 reci
  // fiksnih linija je 230-260, sto ne staje u 220. Plafon raste srazmerno duzini (220 x 15/10),
  // a prompt se ne skracuje — isto obrazlozenje kao pri udvostrucenju od 2026-10-10.
  //
  // 2026-12-03, vlasnik: „ne postoji limit, što bolje objasnimo, dobićemo sigurniji model".
  // Plafoni su i dalje skraćivali prozu: buffalo-jump 17 je morao da izgubi pola proreza da stane
  // u 220, a nastavak scene traži da se kostim, svetlo i kamera prepišu doslovno iz prethodnog
  // shota, što košta reči. P1 shema 2: 720 -> 1200 (koliko end kartica, koja u Flow-u radi);
  // P2: 220 -> 600, a preko 10s 330 -> 900 (isti odnos 15/10). Plafon ostaje samo kao zaštita
  // od slučajno udvostručenog teksta; ako Flow ikad počne da seče prompt, ovde se spušta.
  animWordsLong: { min: 60, max: 900 },
  imageWordsV2: { min: 90, max: 1200 }, // P1, shema 2 — tvrd plafon
  // P1, shema 2, poslednji shot. End kartica je rekapitulacija cele priče na jednom posteru:
  // tri locka (~130 reči) + `TITLE` + `BUTTON` (~70) + raspored po trećinama. Uvedena je na
  // 600 kad je obican plafon bio 360 (heavenly-horses); od 2026-10-10 je i ona udvostrucena.
  // Pomera se plafon, ne proza.
  endCardWords: { min: 90, max: 1200 },
  // R5, shema 2 (ADVISORY). Od 2026-12-03 meri samo prekratak prompt: gornja granica je jednaka
  // tvrdom plafonu, jer duži i precizniji prompt više nije signal (vidi P1/P2 iznad). Donja
  // granica ostaje: kratak animation prompt je skoro uvek telegrafski prorez.
  imageSoft: { min: 360, max: 1200 },   // bez end kartice
  animSoft: { min: 150, max: 600 },
  animSoftLong: { min: 200, max: 900 }, // generisanje duze od 10s
  maxLocks: 3,                          // S5 — PRIMARY + najviše dva SECONDARY
  t1Drift: 0.2,                      // T1
};

/**
 * Duzine klipa koje Flow ume da generise: svaka cela sekunda od 3 do 15 (Omni 1.2 Flash, od
 * 2026-11-21). Do tada je Omni 1.1 primao samo 4, 6, 8 i 10. Sve izmedju je zaokruzivanje navise.
 *
 * Ovo je **ogranicenje alata, ne estetike**: `use_len` izlazi iz naracije i pada gde padne,
 * a generator prima samo cele sekunde. Bez ovog polja rezija pise `MOTION BUDGET`
 * prema `use_len`, generator rasporedi pokret na svoju duzinu, i kljucni pokret zavrsi posle
 * reza — ili ga model stisne i stane ranije. Otud `gen_len`: prompt se pise prema duzini koja
 * se stvarno generise. Visak preko `use_len` je **nastavak istog pokreta**, ne zadrzan kadar:
 * prompt koji poslednje sekunde opise kao mirovanje dobija klip koji se zamrzne pre reza.
 *
 * Gusta lestvica menja i racun viska: sa korakom od 2s `use_len` 4.62 se generisao kao 6s
 * (1.4s viska, 4 kredita), a sada kao 5s (0.4s viska).
 */
export const GEN_TIERS = Array.from({ length: 13 }, (_, i) => 3 + i);

/** Najmanja dozvoljena duzina generisanja koja pokriva `useLen`; `null` kad ni 15s ne stize. */
export const genLen = (useLen) => GEN_TIERS.find((t) => t >= useLen - EPS) ?? null;

/**
 * Cena generisanja u Flow kreditima, Omni 1.2 Flash (stanje 2026-11-21): 3 kredita po sekundi
 * do 10s (3s = 9 ... 10s = 30), a iznad toga **6 po sekundi** (11s = 36 ... 15s = 60).
 * Sekunda iznad 10s je dakle duplo skuplja, pa jedan klip od 15s kosta koliko dva od 10s.
 * Slika je 0 kredita. Jedan izvor istine za `shotlist.mjs` i R8.
 *
 * Funkcija, ne samo tabela: storyboard sa `gen_len` van lestvice je T4 nalaz, ali cenu mu i
 * dalje treba izracunati (ista linearna formula), jer se `shotlist.mjs` ne zaustavlja na tome.
 */
export const genCost = (gen) => (gen <= LIMITS.longClip
  ? 3 * gen
  : 3 * LIMITS.longClip + 6 * (gen - LIMITS.longClip));

/** Tabela cena po lestvici: `{3: 9, 4: 12, ..., 10: 30, 11: 36, ..., 15: 60}`. */
export const GEN_COST = Object.fromEntries(GEN_TIERS.map((s) => [s, genCost(s)]));

/**
 * Granice P2 (BLOCKING) i R5 (ADVISORY) za animation prompt klipa koji se generise `gen`
 * sekundi. Generisanje duze od `LIMITS.longClip` ima 6-7 proreza umesto 3-5, pa dobija visi plafon.
 * @returns {{hard: {min:number,max:number}, soft: {min:number,max:number}}}
 */
export const animLimits = (gen) => (gen > LIMITS.longClip + EPS
  ? { hard: LIMITS.animWordsLong, soft: LIMITS.animSoftLong }
  : { hard: LIMITS.animWords, soft: LIMITS.animSoft });

// ---------------------------------------------------------------- S1: liste iz camera-language.md

export const CAMERA_LANGUAGE_FILE = path.join(HERE, '..', 'docs', 'reference', 'camera-language.md');

const SECTION = 'Liste koje provera S1 konzumira';
const FENCE = /```[a-z]*\r?\n([\s\S]*?)\r?\n?```/;

function fencedBlock(section, letter, file) {
  const part = section.split(/^###\s+/m).find((p) => p.startsWith(`${letter}.`));
  if (!part) throw new Error(`${file}: nema pododeljka "### ${letter}." u "## ${SECTION}"`);
  const m = part.match(FENCE);
  if (!m) throw new Error(`${file}: pododeljak "### ${letter}." nema blok koda sa listom`);
  return m[1];
}

/**
 * Čita dve liste koje S1 konzumira iz docs/reference/camera-language.md.
 * Pravilo se time menja na jednom mestu — u dokumentu, ne u kodu (C06).
 *
 * Lista A (zabranjene fraze) je jedna fraza po liniji.
 * Lista B (screen-position tokeni) je više tokena po liniji, razdvojenih sa 2+ razmaka —
 * jedan razmak je unutar tokena (`cropped at`, `left third`), pa se po njemu ne sme deliti.
 * Lista D (prazne SCREEN DIRECTION formulacije, R6) je jedna fraza po liniji, kao lista A.
 *
 * @param {string} [file]
 * @returns {{phrases: string[], tokens: string[], nullDirection: string[], file: string}}
 */
export function loadCameraLanguage(file = CAMERA_LANGUAGE_FILE) {
  let md;
  try {
    md = fs.readFileSync(file, 'utf8');
  } catch (err) {
    throw new Error(`S1 liste se ne mogu pročitati iz ${file}: ${err.message}`);
  }

  const section = md.split(/^##\s+/m).find((s) => s.startsWith(SECTION));
  if (!section) throw new Error(`${file}: nema odeljka "## ${SECTION}"`);

  const phrases = fencedBlock(section, 'A', file)
    .split(/\r?\n/).map((s) => normalize(s)).filter(Boolean);
  const tokens = fencedBlock(section, 'B', file)
    .split(/\r?\n|\s{2,}/).map((s) => normalize(s)).filter(Boolean);

  // normalize() sažima belinu, pa je dovoljno deliti po \n; CR pada u trim.
  const nullDirection = fencedBlock(section, 'D', file)
    .split(String.fromCharCode(10)).map((x) => normalize(x)).filter(Boolean);

  // Prazna lista bi tiho ugasila S1 — to je najgori mogući ishod ovog parsiranja.
  if (!phrases.length) throw new Error(`${file}: lista A (zabranjene fraze) je prazna`);
  if (!tokens.length) throw new Error(`${file}: lista B (screen-position tokeni) je prazna`);
  if (!nullDirection.length) throw new Error(`${file}: lista D (prazne SCREEN DIRECTION) je prazna`);

  return { phrases, tokens, nullDirection, file };
}

// ---------------------------------------------------------------- S1: poređenje

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Granica reči samo tamo gde token počinje/završava se slovom ili cifrom. */
const wordRx = (s) => new RegExp(
  (/^\w/.test(s) ? '\\b' : '') + escape(s) + (/\w$/.test(s) ? '\\b' : ''),
);

/**
 * Deli tekst na jedinice unutar kojih S1 traži screen-position klauzulu.
 *
 * „Ista rečenica" iz camera-language.md ovde znači: prelom reda ili rečenična interpunkcija
 * (`.` `!` `?` `…`) iza koje sledi belina. Promptovi su blokovski, po jedan blok u liniji,
 * pa je prelom reda jednako jaka granica kao tačka; a tačka bez beline iza sebe (`6.5s`,
 * `B.C.`) ne deli. Segmenti se vraćaju normalizovani (schemas.md §0.7).
 */
export function segments(text) {
  return String(text)
    .split(/\r?\n|(?<=[.!?…])\s+/)
    .map((s) => normalize(s))
    .filter(Boolean);
}

/**
 * S1 nad jednim tekstom: zabranjena fraza je prekršaj samo kad u istom segmentu nema
 * nijednog screen-position tokena.
 * @returns {{phrase: string, segment: string}[]}
 */
export function s1Violations(text, lists) {
  const out = [];
  for (const seg of segments(text)) {
    const unlocked = lists.tokens.some((t) => wordRx(t).test(seg));
    if (unlocked) continue;
    for (const ph of lists.phrases) {
      if (wordRx(ph).test(seg)) out.push({ phrase: ph, segment: seg });
    }
  }
  return out;
}

// ---------------------------------------------------------------- ADVISORY (C07)

/** Šest osa pravila razlike R1 (schemas.md §3.5). Redosled je i redosled prikaza. */
export const R1_AXES = ['subject_type', 'shot_size', 'angle', 'location', 'time_light', 'camera_motion'];

/** Tri ose čije deljenje kroz 3+ uzastopna shota diže eskalaciju R1. */
export const R1_ESCALATION_AXES = ['subject_type', 'location', 'time_light'];

/** R1 flag-uje par uzastopnih shotova kad se razlikuje najviše ovoliko osa. */
export const R1_MAX_DIFFERING = 1;

/** R4: „>12 uzastopnih identičnih reči" znači da je 13 već nalaz. */
export const R4_MIN_WORDS = 13;

/**
 * C2: markeri kojima animation prompt deklariše multi-visual klip. Traže se verzalom, kao S2
 * blokovi. Poreklo je `docs/visualPromptEngine.md` §15–17/§30/§37, obrisan u C12 — lista ispod
 * je cela, drugog izvora nema (schemas.md §5.6 tačka 11).
 */
export const MULTI_VISUAL_MARKERS = ['OPENING VISUAL', 'MIDDLE VISUAL', 'FINAL VISUAL',
  'VISUAL TRANSITION', 'VISUAL SEQUENCE', 'TRANSITION 1', 'TRANSITION 2', 'CINEMATIC TRANSITION'];

export const STYLE_STRING_FILE = path.join(HERE, '..', 'docs', 'reference', 'style-string.md');
export const PROMPT_TEMPLATES_FILE = path.join(HERE, '..', 'docs', 'reference', 'prompt-templates.md');

/** Svi blokovi koda iz markdown fajla, redom. */
const fences = (md) => [...md.matchAll(/```[a-z]*\r?\n([\s\S]*?)\r?\n?```/g)].map((m) => m[1]);

/**
 * Kanonski style string iz docs/reference/style-string.md — prvi blok koda koji počinje `STYLE:`.
 * Taj fajl je izvor istine i za ono što R4 briše, pa se čita u vreme izvršavanja, ne hardkoduje.
 * @returns {string}
 */
export function loadStyleString(file = STYLE_STRING_FILE) {
  let md;
  try {
    md = fs.readFileSync(file, 'utf8');
  } catch (err) {
    throw new Error(`kanonski style string se ne može pročitati iz ${file}: ${err.message}`);
  }
  const block = fences(md).map((b) => b.trim()).find((b) => b.startsWith('STYLE:'));
  if (!block) throw new Error(`${file}: nema blok koda koji počinje sa "STYLE:"`);
  return block;
}

/**
 * Fiksne linije animation template-a (`PRESERVE:`, `FORBID:`) iz docs/reference/prompt-templates.md.
 * Template ih zove „fiksne linije, ne šablon za popunjavanje" — stoje doslovno u svakom
 * animation promptu, pa ih R4 briše iz istog razloga iz kojeg briše `locked_description`.
 * @returns {string[]}
 */
export function loadFixedPromptLines(file = PROMPT_TEMPLATES_FILE) {
  let md;
  try {
    md = fs.readFileSync(file, 'utf8');
  } catch (err) {
    throw new Error(`fiksne linije prompta se ne mogu pročitati iz ${file}: ${err.message}`);
  }
  const section = md.split(/^##\s+/m).find((s) => s.startsWith('Animation template'));
  if (!section) throw new Error(`${file}: nema odeljka "## Animation template"`);
  const [block] = fences(section);
  if (!block) throw new Error(`${file}: odeljak "## Animation template" nema blok koda sa šablonom`);

  const lines = block.split(/\r?\n/).map((l) => l.trim())
    .filter((l) => /^(PRESERVE|FORBID):/.test(l));
  for (const name of ['PRESERVE', 'FORBID']) {
    if (!lines.some((l) => l.startsWith(name + ':'))) {
      throw new Error(`${file}: animation template nema fiksnu ${name} liniju`);
    }
  }
  return lines;
}

/**
 * Tokeni nad kojima R4 meri ponavljanje: kanonska normalizacija (§0.7) plus skidanje
 * interpunkcije sa ivica tokena. Bez skidanja `image` i `image.` ne bi bili ista reč, pa bi
 * izuzeće promašilo svaku liniju koju prompt završi tačkom, a šablon ne.
 * @returns {string[]}
 */
export const r4Tokens = (text) => normalize(text)
  .split(/\s+/)
  .map((t) => t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
  .filter(Boolean);

// ---------------------------------------------------------------- prikaz (C08)

/**
 * Polja koja formateri (`render.mjs`, `shotlist.mjs`) prikazuju.
 *
 * Ovo NIJE lint-ov `SHOT_FIELDS`. Lint proverava polja koja meri i uz njih traži
 * `episode.json` (C1 čita `locked_description` odatle); formater sme da prikaže samo ono
 * što piše u `storyboard.json`-u — zamka iz C08: prvi put kad `.md` ponese informaciju
 * koje nema u izvoru, dva prikaza se razilaze. Otud dva različita spiska, oba namerna.
 */
export const DISPLAY_FIELDS = {
  root: ['schema_version', 'episode', 'generated_at', 'narration_duration', 'fps', 'beats'],
  beat: ['beat_id', 'sentences', 'start', 'end', 'dur', 'device', 'narration_says',
    'viewer_sees', 'shots'],
  shot: ['shot_id', 'beat_id', 'link_group', 't_in', 't_out', 'use_in', 'use_out', 'use_len',
    'motion_budget', 'source_file', 'ingredient_image', 'characters', 'image_prompt',
    'animation_prompt', 'tags'],
};

/**
 * Provera da se nad ovim podacima uopšte može praviti prikaz. Nije nalaz nego razlog da alat
 * stane: `undefined` u sredini `storyboard.md`-a je gori ishod od pada, jer izgleda kao podatak.
 * @param {unknown} storyboard
 * @throws {Error} sa svim problemima odjednom
 */
export function assertDisplayable(storyboard) {
  const bad = [];
  const has = (o, k) => o !== null && typeof o === 'object' && k in o;

  if (storyboard === null || typeof storyboard !== 'object') throw new Error('storyboard.json nije objekat');
  for (const k of DISPLAY_FIELDS.root) if (!has(storyboard, k)) bad.push(`storyboard.json: nedostaje ${k}`);
  if (!Array.isArray(storyboard.beats) || !storyboard.beats.length) {
    bad.push('storyboard.json: beats mora da bude niz sa bar jednim beatom');
  }

  for (const b of Array.isArray(storyboard.beats) ? storyboard.beats : []) {
    const bid = b?.beat_id ?? '(bez beat_id)';
    for (const k of DISPLAY_FIELDS.beat) if (!has(b, k)) bad.push(`beat ${bid}: nedostaje ${k}`);
    if (has(b, 'sentences') && !Array.isArray(b.sentences)) bad.push(`beat ${bid}: sentences nije niz`);
    if (!Array.isArray(b?.shots) || !b.shots.length) {
      bad.push(`beat ${bid}: shots mora da bude niz sa bar jednim shotom`);
      continue;
    }
    for (const s of b.shots) {
      const sid = s?.shot_id ?? '(bez shot_id)';
      for (const k of DISPLAY_FIELDS.shot) if (!has(s, k)) bad.push(`shot ${sid}: nedostaje ${k}`);
      if (has(s, 'characters') && !Array.isArray(s.characters)) bad.push(`shot ${sid}: characters nije niz`);

      // Režim rendera. Nepoznata vrednost nije nalaz nego razlog da alat stane: prikaz bi
      // tiho svrstao shot u `clip` i pokazao `use` raspon nad slikom koja ga nema.
      const mode = renderMode(s);
      if (!RENDER_MODES.includes(mode)) {
        bad.push(`shot ${sid}: render_mode "${s.render_mode}" nije ${RENDER_MODES.join(' ni ')}`);
      } else if (mode === 'still') {
        // `still_motion` je jedino mesto na kome piše šta kamera radi nad slikom; bez njega
        // bi `storyboard.md` ispisao `undefined` u redu koji čita režiser.
        if (!STILL_MOTIONS.includes(s.still_motion)) {
          bad.push(`shot ${sid}: still_motion "${s.still_motion}" nije jedan od ` +
            STILL_MOTIONS.join(', '));
        }
      } else if (mode === 'scene') {
        // Ime scene je i ime fajla (`sceneSource`) i ključ u `scenes.json`; razmak ili veliko
        // slovo bi dali putanju koju montaža ne nađe na drugom računaru.
        if (typeof s.scene !== 'string' || !SLUG.test(s.scene)) {
          bad.push(`shot ${sid}: scene "${s.scene}" nije ime scene (mala slova, cifre, crtica)`);
        }
        if (s.still_motion !== null && s.still_motion !== undefined) {
          bad.push(`shot ${sid}: still_motion "${s.still_motion}" na sceni — scenu ne pomera montaža`);
        }
      } else if (s.animation_prompt === null || s.animation_prompt === undefined) {
        // Na clip shotu animation prompt je sadržaj, ne opciono polje; `null` bi kroz
        // `countWords` prošao kao „1 reč".
        bad.push(`shot ${sid}: animation_prompt je null, a shot nije still`);
      }
      // Šest osa se ispisuje po R1_AXES; osa koja fali izašla bi kao `undefined` u redu tagova.
      if (!has(s, 'tags') || s.tags === null || typeof s.tags !== 'object') {
        bad.push(`shot ${sid}: nedostaje tags`);
      } else {
        for (const k of R1_AXES) {
          if (typeof s.tags[k] !== 'string') bad.push(`shot ${sid}: tags.${k} nije string`);
        }
      }
    }
  }

  if (bad.length) {
    throw new Error(`storyboard.json nije prikaziv (${bad.length}):\n` + bad.map((b) => '  - ' + b).join('\n'));
  }
}

/**
 * Zajedničko čitanje ulaza za formatere: folder epizode -> `storyboard.json`, proveren.
 * `episodes/<slug>` skraćenica radi isto kao u `lint.mjs`.
 * @param {string} dir
 * @returns {{dir: string, file: string, storyboard: object}}
 */
export function loadStoryboard(dir) {
  let d = dir;
  if (!fs.existsSync(d) && !d.includes('/') && !d.includes(path.sep)) d = path.join('episodes', d);
  if (!fs.existsSync(d)) throw new Error(`folder epizode ne postoji: ${dir}`);

  const file = path.join(d, 'storyboard.json');
  if (!fs.existsSync(file)) throw new Error(`nema storyboard.json u ${dir}`);

  let storyboard;
  try {
    storyboard = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`${file} nije ispravan JSON: ${err.message}`);
  }
  assertDisplayable(storyboard);
  return { dir: d, file, storyboard };
}

/**
 * Lanci povezanih shotova jednog beata (`link_group`, schemas.md §3.4). Shotovi ostaju u
 * redosledu tajmlajna; samostalan shot je lanac dužine 1 sa `group: null`.
 * @param {{link_group: string|null}[]} shots
 * @returns {{group: string|null, shots: object[]}[]}
 */
export function linkChains(shots) {
  const out = [];
  for (const s of shots) {
    const prev = out.at(-1);
    if (s.link_group !== null && prev && prev.group === s.link_group) prev.shots.push(s);
    else out.push({ group: s.link_group, shots: [s] });
  }
  return out;
}

/** Oznaka shota u lancu: A, B, C… (Z pa AA za neverovatno duge lance). */
export function chainLetter(i) {
  let n = i;
  let out = '';
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

/**
 * Srpska gramatika broja: 1 shot · 2 shota · 5 shotova (i 21 shot, 22 shota, 111 shotova).
 * Postoji jer izveštaji ove alatke čita čovek, a „2 shotova" je jedina rečenica u izlazu
 * koja ne izgleda kao da ju je pisao alat koji zna šta radi.
 */
export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (b === 1 && a !== 11) return one;
  if (b >= 2 && b <= 4 && (a < 12 || a > 14)) return few;
  return many;
}

// ---------------------------------------------------------------- claims.json (schemas.md §6)
//
// Knjiga tvrdnji i registar izvora jedne epizode (stage 03–04, skil `at-script`). Do 2026-12-06
// research i skripta nisu imali nijedan mašinski ugovor osim `## OUTRO` (schemas.md 5.10), pa je
// provera činjenica bila ručna: vlasnik je hvatao greške okom (la-navidad „first European
// settlement", Hefest „ružan" umesto „hrom"). Ugovor postoji da bi `tools/factcheck.mjs` mogao da
// izmeri vezu skripta → stavka → doslovan citat u sačuvanom tekstu izvora.

/** Vrsta tvrdnje — channel-bible §3, tačno jedna po stavci. */
export const CLAIM_CATEGORIES = ['RECORD', 'TRADITION', 'INTERPRETATION'];

/**
 * Trijaža iz `docs/prompts/03-research.md` (Essential / Supporting / Optional). **Nije snaga
 * dokaza:** to je koliko priča zavisi od tvrdnje. Snagu dokaza agent ne upisuje — `factcheck.mjs`
 * je računa iz `support` (broj izvora, `kind`, `status`), da je ne bi ocenjivao isti pisac koji
 * je tvrdnju i napisao.
 */
export const CLAIM_WEIGHTS = ['E', 'S', 'O'];

/** Udaljenost izvora od događaja; `tertiary` = Wikipedia, popularni sajtovi. */
export const SOURCE_KINDS = ['primary', 'secondary', 'tertiary'];

/**
 * Kako je izvor pročitan. `full` = doslovan tekst sačuvan u `cache` fajlu (piše ga
 * `tools/sources.mjs`); `summary` = viđen samo kroz sažetak fetch alata; `not_read` = poznat,
 * nepročitan. `full` važi **samo kad `cache` fajl postoji** — alat to proverava (V5) i ne veruje
 * upisu na reč.
 */
export const SOURCE_STATUSES = ['full', 'summary', 'not_read'];

export const SOURCE_ID = /^S\d{1,3}$/;
export const CLAIM_ID = /^C\d{1,3}$/;

/**
 * Tekst izvora stoji samo pod `.cache/sources/` epizode. `.cache/` je u `.gitignore`-u, pa tuđ
 * (često zaštićen) tekst nikad ne ulazi u git — pravilo 8.
 */
export const SOURCE_CACHE_DIR = '.cache/sources/';

/**
 * Pragovi skripte. Outro 30–42 reči je mašinski ugovor iz schemas.md 5.10 koji do sada nijedan
 * alat nije merio. `scriptWords` je procena plafona od 8 minuta (channel-bible §2) i zato je
 * samo ADVISORY: meri se trajanje snimka, nikad broj reči (pravilo 10).
 */
export const SCRIPT_LIMITS = {
  outroWords: { min: 30, max: 42 },
  scriptWords: 1160,
  // Istorijski dokumentarac samo od slika traje 10–15 minuta, nikad preko 15 (vlasnik, 2026-12-12).
  // 2.340 = 15 min × 156 reči/min, izmereno na 17 snimljenih epizoda.
  documentaryWords: 2340,
  // ElevenLabs prima najviše 10.000 znakova u jednom lepljenju (vlasnik, 2026-12-12).
  partChars: 10000,
};

/** Opciono `episode.json.format`: menja samo plafon dužine. Bez polja važi plafon od 8 minuta. */
export const EPISODE_FORMATS = ['documentary'];

/**
 * Red u `script.md` na kome se naracija deli na dva lepljenja u ElevenLabs. Tekst reda je
 * zadao vlasnik (2026-12-12), zato se poredi doslovno. Nije narracija: `parseScript` ga preskače.
 */
export const NARRATION_SPLIT_MARK = '--WARNING - 10k characters limit --';
export const isSplitMark = (line) => String(line).trim() === NARRATION_SPLIT_MARK;

/**
 * Delovi skripte onako kako se lepe u ElevenLabs: bez HTML komentara i naslova, sa audio
 * tagovima (i oni troše znakove), isečeni na oznaci podele.
 * @param {string} md
 * @returns {string[]}
 */
export function narrationParts(md) {
  const parts = [[]];
  for (const line of String(md).replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?-->/g, '').split('\n')) {
    if (isSplitMark(line)) parts.push([]);
    else if (!/^\s{0,3}#{1,6}\s/.test(line)) parts.at(-1).push(line.trimEnd());
  }
  return parts.map((p) => p.join('\n').replace(/\n{3,}/g, '\n\n').trim()).filter(Boolean);
}

/**
 * Prekršaji ugovora `claims.json` (schemas.md §6.1–6.4), svi odjednom. Prazan niz = ispravan.
 * Proverava samo oblik i reference; da li citat stoji u tekstu izvora meri `factcheck.mjs` (V2).
 * @param {unknown} doc
 * @returns {string[]}
 */
export function claimsErrors(doc) {
  const errs = [];
  const isObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
  const isStr = (s) => typeof s === 'string' && s.trim().length > 0;
  if (!isObj(doc)) return ['claims.json: koren nije objekat'];
  if (!Array.isArray(doc.sources)) errs.push('claims.json: nedostaje niz sources');
  if (!Array.isArray(doc.claims)) errs.push('claims.json: nedostaje niz claims');
  if (!isObj(doc.terms)) errs.push('claims.json: nedostaje objekat terms (prazan je {})');
  if (errs.length) return errs;

  const sourceIds = new Set();
  doc.sources.forEach((s, i) => {
    const at = isObj(s) && isStr(s.id) ? s.id : `sources[${i}]`;
    if (!isObj(s)) return errs.push(`${at}: nije objekat`);
    if (!SOURCE_ID.test(String(s.id))) errs.push(`${at}: id mora biti S<broj>`);
    else if (sourceIds.has(s.id)) errs.push(`${at}: id nije jedinstven`);
    sourceIds.add(s.id);
    if (!isStr(s.title)) errs.push(`${at}: nema title`);
    if (!('url' in s) || (s.url !== null && !isStr(s.url))) errs.push(`${at}: url je tekst ili null`);
    if (!SOURCE_KINDS.includes(s.kind)) errs.push(`${at}: kind "${s.kind}" van ${SOURCE_KINDS.join('|')}`);
    if (!SOURCE_STATUSES.includes(s.status)) errs.push(`${at}: status "${s.status}" van ${SOURCE_STATUSES.join('|')}`);
    if (!('cache' in s) || (s.cache !== null && typeof s.cache !== 'string')) {
      errs.push(`${at}: cache je putanja ili null`);
    } else if (s.status === 'full' && s.cache === null) {
      errs.push(`${at}: status full traži cache putanju`);
    } else if (s.cache !== null && (!s.cache.startsWith(SOURCE_CACHE_DIR) || /\\/.test(s.cache) || s.cache.includes('..'))) {
      errs.push(`${at}: cache mora biti pod ${SOURCE_CACHE_DIR}, sa / (sada "${s.cache}")`);
    }
  });

  const claimIds = new Set();
  doc.claims.forEach((c, i) => {
    const at = isObj(c) && isStr(c.id) ? c.id : `claims[${i}]`;
    if (!isObj(c)) return errs.push(`${at}: nije objekat`);
    if (!CLAIM_ID.test(String(c.id))) errs.push(`${at}: id mora biti C<broj>`);
    else if (claimIds.has(c.id)) errs.push(`${at}: id nije jedinstven`);
    claimIds.add(c.id);
    if (!CLAIM_CATEGORIES.includes(c.category)) errs.push(`${at}: category "${c.category}" van ${CLAIM_CATEGORIES.join('|')}`);
    if (!CLAIM_WEIGHTS.includes(c.weight)) errs.push(`${at}: weight "${c.weight}" van ${CLAIM_WEIGHTS.join('|')}`);
    if (!isStr(c.text)) errs.push(`${at}: nema text`);
    if (!Array.isArray(c.support) || c.support.length === 0) {
      errs.push(`${at}: support mora imati bar jedan izvor sa citatom — stavka bez citata nije stavka`);
    } else {
      c.support.forEach((sp, j) => {
        if (!isObj(sp) || !isStr(sp.quote)) errs.push(`${at}: support[${j}] nema quote`);
        if (!isObj(sp) || !sourceIds.has(sp.source)) errs.push(`${at}: support[${j}].source "${sp?.source}" nije u sources`);
      });
    }
    if (!Array.isArray(c.variants)) errs.push(`${at}: variants je niz (prazan je [])`);
    else c.variants.forEach((v, j) => {
      if (!isObj(v) || !isStr(v.value)) errs.push(`${at}: variants[${j}] nema value`);
      if (!isObj(v) || !sourceIds.has(v.source)) errs.push(`${at}: variants[${j}].source "${v?.source}" nije u sources`);
    });
    if (!Array.isArray(c.script_says) || c.script_says.some((t) => !isStr(t))) {
      errs.push(`${at}: script_says je niz nepraznih tekstova (prazan je [])`);
    }
  });

  for (const [term, id] of Object.entries(doc.terms)) {
    if (!isStr(term)) errs.push(`terms: prazan ključ`);
    if (!claimIds.has(id)) errs.push(`terms["${term}"]: "${id}" nije stavka u claims`);
  }
  return errs;
}

// ---------------------------------------------------------------- YouTube upis i prevodi (schemas.md §7)
//
// 6. dec 2026: upload (`yt-publish.mjs`) i prevodi naslova, opisa i titlova (`localize.mjs`). Granice
// su iz dokumentacije YouTube Data API-ja (videos#snippet): naslov 100 znakova, opis 5000 **bajtova**
// (hindi je 3 bajta po slovu u UTF-8, pa se meri bajt, ne znak), nijedan ne sme `<` ni `>`; tagovi
// ukupno 500 znakova, gde se zarezi između tagova broje, a tag sa razmakom nosi navodnike.

/** Jezici prevoda (odluka vlasnika, 6. dec 2026: rast publike na španskom, portugalskom i hindiju). */
export const YT_LANGS = ['es', 'pt', 'hi'];

export const YT_LIMITS = { title: 100, descriptionBytes: 5000, tags: 500 };

/**
 * Opis za YouTube: DESCRIPTION (sa Chapters) + hashtagovi u poslednjem redu, isti i za prevode. Ovde je, a ne u
 * `yt-publish.mjs`, jer i `localize.mjs` meri prevod sa hashtagovima, a `yt-publish` već uvozi `localize`
 * (pregled grane, 11. dec 2026: provera prevoda bez hashtagova je pustila opis koji otpremanje odbija).
 */
export const buildDescription = (desc, hashtags) => (hashtags.length ? `${desc}\n\n${hashtags.join(' ')}` : desc);

/** Koliko bajtova prevedenog opisa staje kad mu se dodaju hashtagovi (`buildDescription`). */
export const descriptionBytesFor = (hashtags) =>
  YT_LIMITS.descriptionBytes - Buffer.byteLength(buildDescription('', hashtags), 'utf8');

/**
 * Jedina polja `snippet`-a koja alat ikad šalje — i u insert-u i u update-u. `videos.update` briše
 * svako postojeće polje poslatog dela koje se ne pošalje, a odgovor `videos.list` nosi i polja samo za
 * čitanje (`publishedAt`, `channelId`, `thumbnails`, `localized`…). Zato se payload gradi po ovoj listi,
 * nikad kao kopija odgovora.
 */
export const YT_SNIPPET_WRITABLE = ['title', 'categoryId', 'description', 'tags', 'defaultLanguage', 'defaultAudioLanguage'];

/** Ime titl-traka po jeziku (vidi ga gledalac u izboru titlova). */
export const YT_CAPTION_NAMES = { en: 'English', es: 'Español', pt: 'Português', hi: 'हिन्दी' };

export const YT_PRIVACY = ['private', 'unlisted', 'public'];
export const SHA256_RE = /^[0-9a-f]{64}$/;
export const YT_VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

/** Dužina tagova kako je YouTube broji: zarez između tagova, navodnici oko taga sa razmakom. */
export const ytTagsLength = (tags) =>
  tags.reduce((n, t, i) => n + (i ? 1 : 0) + String(t).length + (/\s/.test(t) ? 2 : 0), 0);

/**
 * Prekršaji granica YouTube-a za naslov, opis i tagove (sve što je zadato). Naslov je obavezan.
 * @param {{title?: string, description?: string, tags?: string[]}} t
 */
export function ytTextErrors({ title, description, tags } = {}) {
  const errs = [];
  const angle = /[<>]/;
  if (typeof title !== 'string' || !title.trim()) errs.push('naslov je prazan');
  else {
    if ([...title].length > YT_LIMITS.title) errs.push(`naslov ima ${[...title].length} znakova, YouTube prima ${YT_LIMITS.title}`);
    if (angle.test(title)) errs.push('naslov sadrži < ili > (YouTube ih odbija)');
  }
  if (description !== undefined) {
    const bytes = Buffer.byteLength(String(description), 'utf8');
    if (bytes > YT_LIMITS.descriptionBytes) errs.push(`opis ima ${bytes} bajtova, YouTube prima ${YT_LIMITS.descriptionBytes}`);
    if (angle.test(description)) errs.push('opis sadrži < ili > (YouTube ih odbija)');
  }
  if (tags !== undefined) {
    const n = ytTagsLength(tags);
    if (n > YT_LIMITS.tags) errs.push(`tagovi imaju ${n} znakova (sa zarezima i navodnicima), YouTube prima ${YT_LIMITS.tags}`);
    if (tags.some((x) => angle.test(x))) errs.push('tag sadrži < ili >');
  }
  return errs;
}

const isObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
const isStr = (s) => typeof s === 'string' && s.trim().length > 0;
const isPosInt = (n) => Number.isInteger(n) && n >= 1;

/**
 * Prekršaji ugovora `episodes/<slug>/youtube.json` (schemas.md §7.1). Prazan niz = ispravan.
 * Dopuna postojećeg videa (`--video`) ne zna privatnost, naslov ni thumbnail: ta polja su `null`.
 */
export function youtubeStateErrors(doc) {
  if (!isObj(doc)) return ['youtube.json: koren nije objekat'];
  const errs = [];
  if (!YT_VIDEO_ID.test(String(doc.video_id ?? ''))) errs.push(`video_id "${doc.video_id}" nije YouTube ID (11 znakova)`);
  if (doc.privacy !== null && !YT_PRIVACY.includes(doc.privacy)) errs.push(`privacy "${doc.privacy}" van ${YT_PRIVACY.join('|')} ili null`);
  if (doc.publish_at !== null && !(isStr(doc.publish_at) && Number.isFinite(Date.parse(doc.publish_at)))) {
    errs.push(`publish_at "${doc.publish_at}" nije ISO vreme ni null`);
  }
  if (doc.title_n !== null && !isPosInt(doc.title_n)) errs.push(`title_n "${doc.title_n}" nije broj naslova (1…) ni null`);
  if (doc.thumbnail !== null && !(isStr(doc.thumbnail) && !/\\/.test(doc.thumbnail))) errs.push('thumbnail je putanja sa / ili null');
  if (doc.thumbnail_sha !== null && !SHA256_RE.test(String(doc.thumbnail_sha))) errs.push('thumbnail_sha je sha256 (hex) ili null');
  if (doc.ai_disclosure !== null && typeof doc.ai_disclosure !== 'boolean') errs.push('ai_disclosure je true, false ili null');
  if (!isObj(doc.captions)) errs.push('captions je objekat (prazan je {})');
  else {
    for (const [lang, c] of Object.entries(doc.captions)) {
      if (!['en', ...YT_LANGS].includes(lang)) { errs.push(`captions.${lang}: jezik van en|${YT_LANGS.join('|')}`); continue; }
      if (!isObj(c) || !isStr(c.id)) errs.push(`captions.${lang}: id traka je obavezan`);
      if (!isObj(c) || !SHA256_RE.test(String(c.sha))) errs.push(`captions.${lang}: sha je sha256 (hex) poslatog SRT-a`);
    }
  }
  return errs;
}

/** Prekršaji ugovora `episodes/<slug>/localize/meta.json` (schemas.md §7.2). Prazan niz = ispravan. */
export function localizeMetaErrors(doc) {
  if (!isObj(doc)) return ['localize/meta.json: koren nije objekat'];
  const errs = [];
  if (!SHA256_RE.test(String(doc.source_hash))) errs.push('source_hash je sha256 (hex)');
  if (!isPosInt(doc.title_n)) errs.push(`title_n "${doc.title_n}" nije broj naslova (1…)`);
  for (const e of ytTextErrors({ title: doc.title_en })) errs.push(`title_en: ${e}`);
  if (!isStr(doc.model)) errs.push('model je obavezan');
  if (!isPosInt(doc.prompt_version)) errs.push(`prompt_version "${doc.prompt_version}" nije ceo broj ≥ 1`);
  if (!isObj(doc.glossary)) errs.push('glossary je objekat (prazan je {})');
  else {
    for (const [name, tr] of Object.entries(doc.glossary)) {
      for (const l of YT_LANGS) if (!isObj(tr) || !isStr(tr[l])) errs.push(`glossary["${name}"].${l}: nema prevoda`);
    }
  }
  if (!isObj(doc.langs)) return [...errs, 'langs je objekat sa jezicima'];
  for (const l of Object.keys(doc.langs)) if (!YT_LANGS.includes(l)) errs.push(`langs.${l}: jezik van ${YT_LANGS.join('|')}`);
  for (const l of YT_LANGS) {
    const x = doc.langs[l];
    if (!isObj(x)) { errs.push(`langs.${l}: nema prevoda`); continue; }
    for (const e of ytTextErrors({ title: x.title, description: x.description ?? '' })) errs.push(`langs.${l}: ${e}`);
    if (typeof x.description !== 'string') errs.push(`langs.${l}: description je tekst`);
    if (!Number.isInteger(x.cues) || x.cues < 0) errs.push(`langs.${l}: cues je broj titlova`);
    if (x.back !== undefined && !(isObj(x.back) && typeof x.back.title === 'string' && typeof x.back.description === 'string')) {
      errs.push(`langs.${l}: back je {title, description}`);
    }
  }
  return errs;
}

/**
 * Otisak izvora prevoda (schemas.md §7.2): publish.md + subtitles.srt + izabrani broj naslova. Promena
 * bilo čega od toga čini prevod zastarelim. Kraj reda se svodi na LF, da git (autocrlf) ne menja otisak.
 */
export function localizeSourceHash({ publishText, srt, titleN }) {
  const lf = (s) => String(s).replace(/\r\n/g, '\n');
  return crypto.createHash('sha256')
    .update(`publish.md\0${lf(publishText)}\0subtitles.srt\0${lf(srt)}\0title_n\0${titleN}`)
    .digest('hex');
}

/**
 * Otisak onoga što ne zavisi od izbora naslova (schemas.md §7.2): opis + titlovi. Naslovi i ostatak publish.md
 * (pin komentar, plejliste) nisu unutra, da izmena jednog naslova ne obori prevod svega ostalog (25. dec 2026).
 */
export function localizeContentHash({ description, srt }) {
  const lf = (s) => String(s).replace(/\r\n/g, '\n');
  return crypto.createHash('sha256').update(`description\0${lf(description)}\0subtitles.srt\0${lf(srt)}`).digest('hex');
}

/** Prekršaji ugovora `episodes/<slug>/localize/pack.json` (schemas.md §7.2): svi naslovi pre izbora. */
export function localizePackErrors(doc) {
  if (!isObj(doc)) return ['localize/pack.json: koren nije objekat'];
  const errs = [];
  if (!SHA256_RE.test(String(doc.content_hash))) errs.push('content_hash je sha256 (hex)');
  if (!isStr(doc.model)) errs.push('model je obavezan');
  if (!isPosInt(doc.prompt_version)) errs.push(`prompt_version "${doc.prompt_version}" nije ceo broj ≥ 1`);
  if (!isObj(doc.glossary)) errs.push('glossary je objekat (prazan je {})');
  else {
    for (const [name, tr] of Object.entries(doc.glossary)) {
      for (const l of YT_LANGS) if (!isObj(tr) || !isStr(tr[l])) errs.push(`glossary["${name}"].${l}: nema prevoda`);
    }
  }
  const nums = isObj(doc.titles_en) ? Object.keys(doc.titles_en) : [];
  if (!nums.length) errs.push('titles_en je objekat { broj naslova: engleski naslov }');
  for (const n of nums) {
    if (!isPosInt(Number(n))) errs.push(`titles_en: "${n}" nije broj naslova (1…)`);
    for (const e of ytTextErrors({ title: doc.titles_en[n] })) errs.push(`titles_en.${n}: ${e}`);
  }
  if (!isObj(doc.langs)) return [...errs, 'langs je objekat sa jezicima'];
  for (const l of Object.keys(doc.langs)) if (!YT_LANGS.includes(l)) errs.push(`langs.${l}: jezik van ${YT_LANGS.join('|')}`);
  for (const l of YT_LANGS) {
    const x = doc.langs[l];
    if (!isObj(x)) { errs.push(`langs.${l}: nema prevoda`); continue; }
    for (const n of nums) {
      const t = x.titles?.[n];
      for (const e of ytTextErrors({ title: t?.title })) errs.push(`langs.${l}.titles.${n}: ${e}`);
      if (!isStr(t?.back)) errs.push(`langs.${l}.titles.${n}: nema povratnog prevoda (back)`);
    }
    if (!isStr(x.description)) errs.push(`langs.${l}: description je tekst`);
    else for (const e of ytTextErrors({ title: 'x', description: x.description })) errs.push(`langs.${l}: ${e}`);
    if (!isStr(x.back_description)) errs.push(`langs.${l}: back_description je tekst`);
    if (!Number.isInteger(x.cues) || x.cues < 0) errs.push(`langs.${l}: cues je broj titlova`);
  }
  return errs;
}

/**
 * Tuđ tekst za ispis u terminalu (naslovi iz pretrage, živi naslov sa YouTube-a): bez
 * kontrolnih znakova (ANSI, novi red), bez backtickova, jedan red, najviše `max` znakova. Ispis čita i
 * agent, pa tuđ tekst ne sme da izgleda kao nov red ili markdown (7. dec 2026). Fajlovi čuvaju doslovan tekst.
 */
export const safeLine = (s, max = 100) => {
  const t = String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/`/g, "'").replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

// ---------------------------------------------------------------- bot za komentare (schemas.md §8)
//
// 9. dec 2026: noćni bot (`tools/yt-reply.mjs` + `claude -p` + `bot/rules.md`) odgovara na komentare sa
// naloga „Animated Tales Bot". Četiri fajla prelaze granicu između koraka: `--fetch` piše inbox, Claude
// piše outbox, `--post` proverava i objavljuje, a stanje živi na javnoj grani `bot-state`. Zato su
// ugovori zatvoreni (nepoznato polje je greška): autor komentara i razlog preskakanja ne smeju da
// procure ni u Claude-ov ulaz ni na javnu granu, pa ih ne propušta ni oblik fajla.

/** Kategorije odluke: a epizoda, b FAQ, c zahtev za temu, d pohvala ili prijateljska reakcija; `other` je tišina. */
export const BOT_CATEGORIES = ['a', 'b', 'c', 'd', 'other'];

/** Koliko ID-jeva obrađenih komentara stanje pamti (dovoljno za mesece komentara ovog kanala). */
export const BOT_DONE_CAP = 1000;

const BOT_INBOX_FIELDS = ['comment_id', 'video_id', 'video_title', 'slug', 'text', 'published_at'];
const BOT_OUTBOX_FIELDS = ['comment_id', 'decision', 'category', 'reply', 'evidence', 'reason'];
const BOT_DONE_FIELDS = ['id', 'at', 'posted'];

const isIso = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(s) && Number.isFinite(Date.parse(s));

/** Polja koja ugovor ne poznaje, kao greške sa prefiksom stavke. */
const extraFields = (o, allowed, where) =>
  Object.keys(o).filter((k) => !allowed.includes(k)).map((k) => `${where}: nepoznato polje "${k}"`);

/** Ponovljeni ID-jevi u nizu, kao greške. */
function duplicateIds(ids, where, field) {
  const seen = new Set();
  const errs = [];
  for (const id of ids) {
    if (typeof id !== 'string') continue;
    if (seen.has(id)) errs.push(`${where}: ${field} "${id}" se ponavlja`);
    seen.add(id);
  }
  return errs;
}

/**
 * `bot/videos.json`: YouTube ID videa ili Shorta → slug epizode ili `null` (nije epizoda).
 * @param {object} obj @param {Set<string>} slugs postojeći slugovi iz `episodes/`
 */
export function botVideosErrors(obj, slugs) {
  if (!isObj(obj)) return ['videos.json: koren nije objekat'];
  const errs = [];
  for (const [id, slug] of Object.entries(obj)) {
    if (!YT_VIDEO_ID.test(id)) errs.push(`videos.json: ključ "${id}" nije YouTube ID (11 znakova)`);
    if (slug !== null && !(typeof slug === 'string' && slugs.has(slug))) {
      errs.push(`videos.json: ${id} → "${slug}" nije slug epizode iz episodes/ ni null`);
    }
  }
  return errs;
}

/** `bot/run/inbox.json`: komentari koji su prošli filtere `--fetch` (bez autora). */
export function botInboxErrors(arr) {
  if (!Array.isArray(arr)) return ['inbox.json: koren nije niz'];
  const errs = [];
  arr.forEach((it, i) => {
    const w = `inbox[${i}]`;
    if (!isObj(it)) { errs.push(`${w}: stavka nije objekat`); return; }
    errs.push(...extraFields(it, BOT_INBOX_FIELDS, w));
    if (!isStr(it.comment_id)) errs.push(`${w}: comment_id je obavezan`);
    if (!YT_VIDEO_ID.test(String(it.video_id ?? ''))) errs.push(`${w}: video_id "${it.video_id}" nije YouTube ID`);
    if (typeof it.video_title !== 'string') errs.push(`${w}: video_title je tekst (prazan kad naslov nije poznat)`);
    if (it.slug !== null && !(typeof it.slug === 'string' && SLUG.test(it.slug))) errs.push(`${w}: slug "${it.slug}" nije slug ni null`);
    if (!isStr(it.text)) errs.push(`${w}: text je obavezan`);
    if (!isIso(it.published_at)) errs.push(`${w}: published_at "${it.published_at}" nije ISO vreme`);
  });
  errs.push(...duplicateIds(arr.map((it) => it?.comment_id), 'inbox', 'comment_id'));
  return errs;
}

/** `bot/run/outbox.json`: Claude-ova odluka za svaki komentar iz inbox-a. */
export function botOutboxErrors(arr) {
  if (!Array.isArray(arr)) return ['outbox.json: koren nije niz'];
  const errs = [];
  arr.forEach((it, i) => {
    const w = `outbox[${i}]`;
    if (!isObj(it)) { errs.push(`${w}: stavka nije objekat`); return; }
    errs.push(...extraFields(it, BOT_OUTBOX_FIELDS, w));
    if (!isStr(it.comment_id)) errs.push(`${w}: comment_id je obavezan`);
    if (!['reply', 'skip'].includes(it.decision)) errs.push(`${w}: decision "${it.decision}" van reply|skip`);
    if (!BOT_CATEGORIES.includes(it.category)) errs.push(`${w}: category "${it.category}" van ${BOT_CATEGORIES.join('|')}`);
    if (typeof it.reply !== 'string') errs.push(`${w}: reply je tekst`);
    else if (it.decision === 'skip' && it.reply !== '') errs.push(`${w}: skip nosi prazan reply`);
    else if (it.decision === 'reply' && !it.reply.trim()) errs.push(`${w}: reply je prazan, a decision je reply`);
    if (!Array.isArray(it.evidence)) errs.push(`${w}: evidence je niz (prazan je [])`);
    else {
      it.evidence.forEach((e, j) => {
        if (!(isObj(e) && isStr(e.file) && isStr(e.quote))) errs.push(`${w}: evidence[${j}] je {file, quote}`);
        else errs.push(...extraFields(e, ['file', 'quote'], `${w}: evidence[${j}]`));
      });
    }
    if (typeof it.reason !== 'string') errs.push(`${w}: reason je tekst`);
  });
  errs.push(...duplicateIds(arr.map((it) => it?.comment_id), 'outbox', 'comment_id'));
  return errs;
}

/** `bot/state.json` (grana `bot-state`, javna): samo ID, vreme i da li je objavljeno. */
export function botStateErrors(obj) {
  if (!isObj(obj)) return ['state.json: koren nije objekat'];
  const errs = extraFields(obj, ['version', 'last_ok_started_at', 'done'], 'state.json');
  if (obj.version !== 1) errs.push(`state.json: version "${obj.version}" nije 1`);
  if (obj.last_ok_started_at !== null && !isIso(obj.last_ok_started_at)) {
    errs.push(`state.json: last_ok_started_at "${obj.last_ok_started_at}" nije ISO vreme ni null`);
  }
  if (!Array.isArray(obj.done)) return [...errs, 'state.json: done je niz'];
  if (obj.done.length > BOT_DONE_CAP) errs.push(`state.json: done ima ${obj.done.length} stavki, najviše ${BOT_DONE_CAP}`);
  obj.done.forEach((d, i) => {
    const w = `state.json: done[${i}]`;
    if (!isObj(d)) { errs.push(`${w} nije objekat`); return; }
    errs.push(...extraFields(d, BOT_DONE_FIELDS, w));
    if (!isStr(d.id)) errs.push(`${w}: id je obavezan`);
    if (!isIso(d.at)) errs.push(`${w}: at "${d.at}" nije ISO vreme`);
    if (typeof d.posted !== 'boolean') errs.push(`${w}: posted je true ili false`);
  });
  errs.push(...duplicateIds(obj.done.map((d) => d?.id), 'state.json: done', 'id'));
  return errs;
}
