# Discover Your Design Superpower — Diploma in Design Open House

An interactive cloud-and-light mirror for a TV, built to get secondary school students excited about design.

**When nobody is there:** a giant friendly cloud figure waves and invites people in ("Hey, you there!",
"Ever wondered what kind of designer you could be?", "Step into the light…").

**When someone steps in:** the cloud flows into them, a ring scans their "design DNA", and then they're revealed:
"YOU ARE A FUTURE … ILLUSTRATOR / COLOUR ALCHEMIST / TYPOGRAPHER / PRODUCT DESIGNER / UX DESIGNER / GAME DESIGNER /
MOTION DESIGNER / SPACE DESIGNER". Each person becomes a glowing cloud figure in their superpower's colour, with a
line-drawn icon (pencil, colour wheel, floating letters, 3D cube, phone UI, gaming headset, animation curve,
isometric room). Their hands leave matching trails: sketch lines, letters, wireframes, UI cards, pixels and so on.

- Stay a while → a new superpower every 12 s, with a flash of light
- Raise both hands → switch superpower now
- High-five a friend → "COLLAB MODE" light bridge
- The whole scene slowly drifts through light palettes (dawn, aurora, sunset, ocean, dusk)

Runs fully offline on this computer. The tracking library and AI models are in `lib/` and `models/`.

## Start
- **Windows:** double-click `START (Windows).bat` and keep the black window open.
- **Mac:** double-click `START (Mac).command`. The first time, right-click it and choose Open.

Then click **START**, allow the camera, and press **F** for fullscreen. **DEMO** plays a 30-second loop
(host → 1 → 2 → 3 people) without a camera.

## Keys
F fullscreen · N new superpower for everyone · L labels · H hide text · C next camera · D demo · P fps · Esc menu

## Options (add to the address, e.g. http://localhost:8000/?model=full&cloud=3)
- `model=full` more accurate tracking (use on a powerful PC)
- `cloud=3` finer, smoother clouds (powerful PC); `cloud=5` faster
- `switch=12` seconds per superpower · `people=4` max people · `puffs=170` cloud density
- `title=...&sub=...` on-screen text

To change the superpower names or the invite lines, edit the `PERSONAS` and `INVITES` lists near the top of `index.html`.

Other versions in this folder: `minimal.html` (dots only, for slow laptops) and `full.html` (the first version, needs internet).
