# Open House Mirror — Diploma in Design

A minimal webcam installation for a TV. Each person who steps in becomes a figure made of small dots of light,
with a thin line-drawn head-piece (gamer headset, crown, wizard hat, halo, visor, horns, cat ears, helmet, antennae).
The colour slowly shifts. Every 10 seconds each person dissolves and changes into a new identity.
Raising both hands above your head changes it straight away.

It runs fully offline on this computer. The tracking library and AI model are in `lib/` and `models/`, and it uses the
laptop's graphics chip.

## Start
- **Windows:** double-click `START (Windows).bat`. Your browser opens the mirror. Keep the black window open.
- **Mac:** double-click `START (Mac).command`. The first time, macOS may block it: right-click it, choose Open, then click Open.

Then click **START**, allow the camera, and press **F** for fullscreen. **DEMO** shows animated dancers without a camera.
Do not open `index.html` directly. It needs the start file.

## Keys
F fullscreen · N transform everyone now · L labels on/off · C next camera · D demo · P show fps · Esc menu

## Options (add to the address, e.g. http://localhost:8000/?switch=8)
`switch=10` seconds between transformations · `people=3` max people · `dots=260` dots per person · `title=...&sub=...`

`full.html` is the earlier, heavier "ethereal" version. It needs internet and a strong laptop.
