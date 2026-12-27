# Isečene figure — pompeii

Za Vox scene (`scenes.json`): figure koje se lepe preko papira, sa belom ivicom isečka. Generiše ih vlasnik ručno u Flow-u
(Image · 16:9 · x4, 0 kredita) i čuva izabranu sliku u `episodes/pompeii/scenes/media/` pod imenom iz naslova (`adult.png`,
`child.png`, `sister.png`, `townsman.png`, `lying.png`; `.jpeg` iz Flow-a je u redu, javi pa preimenujem u `scenes.json`).

**Pozadina.** Stranica scene skida ravnu zelenu pozadinu: providan je svaki piksel kome je zelena jača od crvene i plave
(`AT.keyed`, `tools/scenes/runtime.js`). Zato na figuri nema ničeg zelenog (ni odeće, ni senke, ni odsjaja), a figura ne baca
senku na pozadinu i ne stoji na tlu.

**Odlivci su crtež.** Četiri figure (`adult`, `child`, `sister`, `lying`) su nacrtani gipsani odlivci, ne fotografija ni
kopija pravog odlivka; scena ih potpisuje „DRAWING, NOT THE ACTUAL CAST". Odrasla figura je umotana u ogrtač, bez vidljivog
pola: slika ne sme da otkrije odgovor iz DNK analize pre glasa.

## Pregled

| Ime | Scena | Šta je | Pazi |
|---|---|---|---|
| `adult` | `dna` | gipsani odlivak odrasle osobe, sedi zgrčena, ruke savijene napred kao da drži nekoga, zlatna narukvica | bez vidljivog pola; deteta nema na ovoj slici |
| `child` | `dna` | gipsani odlivak malog deteta, sklupčano na boku | staje u naručje figure `adult` |
| `sister` | `dna` | gipsani odlivak odrasle osobe, sklupčane na boku, u ogrtaču | koristi se dva puta (druga je preslikana) |
| `townsman` | `pumice` | Rimljanin oko četrdesete, stoji uspravno, pogled nagore | u boji kanala, ne gips; mera visine čoveka |
| `lying` | `hollows` | gipsani odlivak osobe koja leži na boku, kolena privučena, ruka preko lica | scena ga crta tamnog, pa kao šupljinu, pa belog |

## adult

```text
STYLE: detailed hand-drawn 2D historical animation illustration, clean dark outlines, expressive stylized characters, layered environments, 16:9.
CUTOUT: one single figure alone in the exact center of the frame on a perfectly flat, even, pure bright chroma-key green background (#00FF00) from edge to edge, with wide empty green margins on all four sides; the figure casts no shadow on the background and touches no ground.
SUBJECT: a drawn plaster cast of one adult human body from Pompeii, the whole figure seen from the side facing screen-right, sitting hunched forward with the knees drawn up, the back curved, the head bowed low over the knees; both arms bent forward and curved in front of the chest as if holding someone close, but the arms are empty; the whole body is wrapped in one heavy cloak whose folds hide the body shape completely, so that nothing shows whether this is a man or a woman; on the right upper arm, one smooth band bracelet of bright yellow gold, the only coloured thing on the figure.
SURFACE: matte off-white plaster with fine pores, soft grey and pale ochre ash stains in the folds, rough cracked edges where the plaster ends, no facial features beyond a soft rounded head shape.
LIGHT: soft even studio light from the upper left, gentle grey shading inside the folds, no cast shadow behind the figure.
NOT IN FRAME: a child, a second person, the ground, a plinth, a museum case, glass, text, letters, numbers, any green colour on the figure, blood, bones, a face with eyes and mouth.
```

## child

```text
STYLE: detailed hand-drawn 2D historical animation illustration, clean dark outlines, expressive stylized characters, layered environments, 16:9.
CUTOUT: one single figure alone in the exact center of the frame on a perfectly flat, even, pure bright chroma-key green background (#00FF00) from edge to edge, with wide empty green margins on all four sides; the figure casts no shadow on the background and touches no ground.
SUBJECT: a drawn plaster cast of one small child of about four years from Pompeii, the whole figure seen from the side, curled up on its left side with the knees pulled to the chest and the head tucked down, wrapped in a simple cloth tunic whose folds cover the body to the ankles; small and compact, about one third of the frame height.
SURFACE: matte off-white plaster with fine pores, soft grey and pale ochre ash stains in the folds, rough cracked edges where the plaster ends, no facial features beyond a soft rounded head shape.
LIGHT: soft even studio light from the upper left, gentle grey shading inside the folds, no cast shadow behind the figure.
NOT IN FRAME: an adult, a second figure, the ground, a plinth, a museum case, glass, text, letters, numbers, any green colour on the figure, bare skin, blood, bones, a face with eyes and mouth.
```

## sister

```text
STYLE: detailed hand-drawn 2D historical animation illustration, clean dark outlines, expressive stylized characters, layered environments, 16:9.
CUTOUT: one single figure alone in the exact center of the frame on a perfectly flat, even, pure bright chroma-key green background (#00FF00) from edge to edge, with wide empty green margins on all four sides; the figure casts no shadow on the background and touches no ground.
SUBJECT: a drawn plaster cast of one adult human body from Pompeii, the whole figure seen from the side facing screen-right, sitting curled forward with the knees drawn up and the head resting on the folded arms on top of the knees; the whole body is wrapped in one heavy cloak whose folds hide the body shape completely, so that nothing shows whether this is a man or a woman; no jewellery.
SURFACE: matte off-white plaster with fine pores, soft grey and pale ochre ash stains in the folds, rough cracked edges where the plaster ends, no facial features beyond a soft rounded head shape.
LIGHT: soft even studio light from the upper left, gentle grey shading inside the folds, no cast shadow behind the figure.
NOT IN FRAME: a second person, a child, the ground, a plinth, a museum case, glass, text, letters, numbers, any green colour on the figure, jewellery, blood, bones, a face with eyes and mouth.
```

## townsman

```text
STYLE: detailed hand-drawn 2D historical animation illustration, clean dark outlines, expressive stylized characters, layered environments, 16:9.
CUTOUT: one single figure alone in the exact center of the frame on a perfectly flat, even, pure bright chroma-key green background (#00FF00) from edge to edge, with wide empty green margins on all four sides; the figure casts no shadow on the background and touches no ground.
SUBJECT: one Roman townsman of about forty from Pompeii, the whole body from head to sandals, standing straight and still, seen from the front turned slightly toward screen-left, both arms hanging at his sides, his face tilted up toward the sky with a worried look; short dark curly hair and a short dark beard; a knee-length tunic of undyed oatmeal wool with short sleeves and a brown leather belt; brown leather sandals with straps; the figure fills about 70 percent of the frame height.
LIGHT: soft even daylight from the upper left, clean shading, no cast shadow behind the figure.
PALETTE: oatmeal, warm brown, dark brown hair, warm skin tones; no green anywhere.
NOT IN FRAME: the ground, stones, a street, a building, a second person, text, letters, numbers, any green colour, a toga, armour, a weapon.
```

## lying

```text
STYLE: detailed hand-drawn 2D historical animation illustration, clean dark outlines, expressive stylized characters, layered environments, 16:9.
CUTOUT: one single figure alone in the exact center of the frame on a perfectly flat, even, pure bright chroma-key green background (#00FF00) from edge to edge, with wide empty green margins on all four sides; the figure casts no shadow on the background and touches no ground.
SUBJECT: a drawn plaster cast of one adult human body from Pompeii, the whole figure lying on its right side seen from the side, stretched along the frame from screen-left to screen-right, the knees drawn up, one arm raised and bent over the face, the other arm along the body; the body is covered by a loose tunic whose folds hide the body shape; the figure is long and low, about three times as wide as it is tall.
SURFACE: matte off-white plaster with fine pores, soft grey and pale ochre ash stains in the folds, rough cracked edges where the plaster ends, no facial features beyond a soft rounded head shape.
LIGHT: soft even studio light from above, gentle grey shading inside the folds, no cast shadow behind the figure.
NOT IN FRAME: the ground, a plinth, a museum case, glass, a second person, text, letters, numbers, any green colour on the figure, blood, bones, a face with eyes and mouth.
```

## Izabrano (25. dec 2026)

Na zahtev vlasnika figure je generisao agent (`flow-images.mjs` iz privremenog storyboarda, projekat „POMPEII CUTOUTS", 4 slike po
promptu), a izabrao vlasnik: `adult-3`, `child-2`, `sister-2`, `townsman-2`, `lying-2`. Preuzete su u 2K i sačuvane kao PNG u
`scenes/media/`; svi kandidati i `izbor.png` su u `flow/cutouts/`.

## adult-child (26. dec 2026)

`media/adult-child.png` je spoj `adult.png` i `child.png`, da dete bude u naručju, a ne ispod ruku (primedba vlasnika). Slojevi od
pozadi: dalja ruka odrasle figure → dete → sve ostalo sa odrasle figure (telo, noge, bliža ruka). Dete je na 78% svoje slike, gornji
levi ugao na (760, 215) platna 2752×1536. Podloga je ostala zelena, pa scena i dalje sama pravi belu ivicu, jednu oko obe figure.
