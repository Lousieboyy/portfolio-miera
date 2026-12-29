# Miera portfolio: "Cut out and jump in"

Portfolio of Nurul Haziqah Ummira (cloud computing student, UTeM) for recruiters and collaborators.
It should feel like diving into a hand-cut paper scrapbook floating in a violet sky.
Reference: collage landing page. Thick coloured frame around the viewport, cloudy sky, headline on
scissor-cut white paper mixing condensed + script + pixel letters, word slips, die-cut product shots
with white borders, taped sticky notes with marker writing, hand-drawn arrows. Ours is purple.

Levels (1-5): layout variety 5, motion 4, density 3.

## Colour
--grape   #6D28D9  viewport frame, main violet
--ink     #24103F  text and outlines (never pure black)
--orchid  #D977F5  headline letter fill, slips
--lilac   #CDB8FF  mid sky, sticky notes
--mist    #F1EAFF  pale sky, tinted panels
--paper   #FFFDFF  cut paper
--butter  #FFE14D  ONLY tape, primary button, tiny highlights
Sky runs #7C5CE6 (top) > #B49BFA > #E9DDFF (low). Dusk section #2E1463.

## Type
Anton (condensed display), Yellowtail (script), Pixelify Sans (single pixel letters),
Rock Salt (marker notes, short text only), Onest (everything you read).

## Signature
Real 3D toys with a white die-cut sticker edge, so 3D and paper are the same world.
Intro: a sheet of paper fills the screen, we punch through it, fall through paper clouds, land on the hero.

## Avoid
Identical card grids, glass blur, soft grey card shadows, emoji, neon glow, gradient text.

## 3D contract
- three (npm), ES modules in src/, bundled by esbuild to js/site.js (classic script, must work on file://).
- NO external textures/models/image loads. Canvas textures only.
- src/toys.js exports `makeToy(kind)` -> THREE.Group, centred on the origin, fitting in a sphere of
  radius 0.5 (total height or width about 1), front facing +Z, Y up. Kinds:
  cloud, drink, board, phone, car, mug, database, plane.
  `group.userData.update = (t /*seconds*/) => {}` is optional for small living details.
- Toys only use MeshStandardMaterial/MeshPhysicalMaterial (no transmission). Lights, outline, shadow
  and placement belong to src/stage.js. Outline is an inverted hull generated from each mesh's geometry:
  mark meshes that must not get a hull (decals, tiny bits, inner liquid) with `mesh.userData.noOutline = true`.
- src/jump.js exports `createJump({ renderer, title, subtitle })` ->
  { scene, camera, resize(w,h), start(), update(dt) -> progress 0..1, done, dispose() }.
  It renders on the shared transparent canvas, in front of the live HTML page.
  Before start(): an opaque sheet of paper covers the whole viewport. After start(): see brief.
