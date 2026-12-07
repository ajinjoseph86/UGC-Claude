# Open House Mirror — Diploma in Design

An ethereal webcam installation for a TV. Drifting light motes gather into each person who steps in front of the camera.
Each person gets their own identity (gamer headset, crown, wizard hat, halo + wings, hacker visor, horns, cat ears,
astronaut helmet, frost crown, fairy antennae), each with its own particle element and colour drift. Every 10 seconds
each person dissolves and changes into someone new.

## Run it
1. Use a laptop with Chrome connected to the TV (HDMI) and a webcam (one on top of the TV works best).
2. In this folder, run a local server (the camera needs `localhost` or `https`):
   `python3 -m http.server 8000`, then open http://localhost:8000
3. Click **START CAMERA**, allow the camera, then press **F** for fullscreen.
   You need internet the first time so the AI models can download from Google's and jsDelivr's servers.

**DEMO** shows animated dancers without a camera, so you can test it on the TV.

## Interactions
- Stand in front of the camera: particles gather into your body and you get an identity.
- Stay a moment: you transform after `switch` seconds.
- Raise both hands above your head: you transform straight away.
- Move your hands: they paint with your element.
- Open your mouth: you breathe your element out.

## Keys
F fullscreen · V show/hide the faint camera image · L labels · C next camera · N transform everyone ·
D demo dancers · H hide on-screen text · P fps · Esc back to the start screen

## URL options
`?people=4` (max people) · `?switch=10` (seconds before a transformation) · `?face=0` (turn off the face mesh for slower laptops)
`?motes=1400` (particle count) · `?model=full` (more accurate body tracking, slower) · `?title=...&sub=...` (on-screen text)
