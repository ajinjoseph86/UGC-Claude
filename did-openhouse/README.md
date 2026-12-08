# Discover Your Design Superpower — Diploma in Design Open House

An interactive cloud-and-light mirror for a TV, built to get secondary school students excited about design.

**When nobody is there:** a giant friendly cloud figure waves and invites people in ("Hey, you there!",
"Ever wondered what kind of designer you could be?", "Step into the light…").

**When someone steps in:** the cloud flows into them, a ring scans their "design DNA", and then they're revealed:
"YOU ARE A FUTURE …", one of 14 design superpowers, each with its own light-drawn icon and hand trail:

| Superpower | Icon | Hand trail |
|---|---|---|
| Illustrator | pencil + sketch squiggle | hand-drawn sketch lines |
| Graphic Designer | pen tool: bezier path with anchors | flat red/yellow/blue shapes |
| Typographer | orbiting letters | floating letters |
| UI Designer | phone screen + cursor | toggles, sliders, buttons |
| UX Designer | user flow: person → screen → decision → goal | connected flow nodes |
| 3D Artist | spinning wireframe sphere | wireframe triangles |
| Product Designer | rotating wireframe cube | little cubes |
| Game Designer | gaming headset | pixels |
| Motion Designer | animation easing curve | streaks + keyframe diamonds |
| Space Designer | isometric room | floor tiles |
| Colour Alchemist | orbiting colour wheel | rainbow clouds |
| Photographer | camera viewfinder + REC light | bokeh circles |
| XR Designer | VR goggles + signal | hexagons |
| Brand Designer | spinning star logo | stars |


- Stay a while → a new superpower every 12 s, with a flash of light
- Hold both hands up for a second → switch superpower now (otherwise it changes every 40 seconds)
- Everyone also gets a **cloud spirit animal**: soft cloud ears or horns on their head (fox, bunny, cat, bear, mouse,
  deer, dragon, unicorn). It stays the same for the whole visit and is their name in the game.
- High-five a friend → "COLLAB MODE" light bridge
- The whole scene slowly drifts through light palettes (dawn, aurora, sunset, ocean, dusk)

**Simple mode (default, best for a crowd):** four solo super moves (top bar: "SUPER MOVES · SOLO"), plus team moves for 2+ people.
- **Energy Blast:** hold both hands together in front of you (a glowing ball charges), then push and a beam fires.
  Works facing the screen **or turned fully side-on** (push forward from the hip like a power blast).
- **Big Heart:** curve both arms up so your hands meet on or above your head, elbows out to the sides, and hold for about
  half a second. Narrow or wide elbows, hands on top of the head, and a body turned a bit all work. The heart outline draws itself while you hold, then it bursts and a pink pulse ripples across every cloud and sparkle on screen. Cheering, clapping overhead, stretching
  and crossed arms don't count. `node tools/heart-test.js` re-runs the detector tests (`?hearthold=0.4` makes it quicker).
- **Bubble Jump:** every jump grows a bubble over your head with the count inside (1, 2, 3…). At 10 jumps in a row it
  bursts with confetti, "BUBBLE BURST!" and a cheer. Stop for 2 seconds and the count starts again.
- **Fist Paint:** raise a hand, make a fist (pointing with one finger works too) and move it to paint glowing strokes
  that slowly fade away after about 4 seconds. Open your hand to stop. A peace sign or a relaxed hand hanging down doesn't paint.
  A second, small hand model looks at a zoomed-in square around each raised hand, so it still works when people stand far
  from the camera; the stroke follows the body tracker, so it doesn't break when the hand moves fast and blurs.
  On a PC too slow for the hand model, Fist Paint turns itself off (and disappears from the screen) so nothing stutters.
  `?paint=0` turns it off, `?paintfade=6` makes the paint last longer.
- **Legendary (rare):** about 1 in 15 new people get a golden **LEGENDARY** title instead (Creative Director, Art Director,
  Design Visionary or Design Legend), with a gold cloud, rising gold stars, a fanfare and the voice saying "Whoa! Legendary!".
  Only one legend can be on screen at a time. `?legend=10` makes it 1 in 10, `?legend=0` turns it off.
- **Jump music:** as soon as anyone starts jumping, a bouncy little band kicks in (drums, bass, chords and a catchy
  melody, all generated live). It keeps playing while anyone keeps jumping and fades out a few seconds after they stop.
  Each jump's "bloop" plays a note from the current chord, so jumping plays along with the song. Press **B** to turn it off.
- **Team moves (two people)**, shown on the top bar (marked "MIN 2 PEOPLE"; the solo bar also says "+ TEAM MOVES · MIN 2 PEOPLE · BRING A FRIEND") once two people have been playing for a couple of seconds. Holding hands or shaking hands never sets off an energy blast.
  - **Teamwork:** hold hands with a friend. A bar fills over 3 seconds ("KEEP HOLDING HANDS…") with rising notes, then
    "NICE TEAMWORK!" and "TOGETHER, WE ACHIEVE GREATER" burst out. Let go early and the bar drains.
  - **High Five:** hands meet up high. You get a burst and "HIGH FIVE!" on screen (no voice).
- **Greater Me:** the host and tips use "DISCOVER A GREATER ME" and "TOGETHER, WE ACHIEVE GREATER". Edit the `GREATER`
  list near the top of `index.html` to match RP's exact wording.
- With 3 or more people, every person gets fewer cloud puffs and sparkles, so the screen stays clean.
- **Voice:** only the job title is spoken ("You're a future UI Designer!", or "Whoa! Legendary!…" for a legend). Every other move just shows on screen.

The voice uses the laptop's built-in offline speech, so no internet is needed. Press **V** to turn the voice off.
For everything else (power up, shockwave, air draw, paint splash, frame it, collab and the DESIGN DASH race game),
open `http://localhost:8000/?mode=full`.

**Crowd filter:** only people close to the screen are tracked (up to 4, closest first), so the crowd behind doesn't
join in. Press **]** to only track people standing closer, **[** to allow people further away. The current setting
shows on screen for a moment.

*Full mode (`?mode=full`)*

**Moves bar:** outline pictograms across the top show the moves and light up when someone does one. The bar alternates
between two groups and jumps to whichever group was just used.

*Power moves*
- **Energy Blast:** hold both hands together in front of you (a glowing ball charges), then push or pull them apart and a beam fires.
  Push straight at the camera and it bursts towards the screen.
- **Power Up:** hold both arms out wide until the aura fills.
- **Shockwave:** a fast punch or swipe.
- **Air Time:** jump, and the ground slams. Every jump shows a big counting number (1, 2, 3…), and today's most jumps in a row is saved.
- **Transform:** hold both hands up for a second and you get a new superpower.

*Design moves*
- **Air Draw:** raise one hand with the other down, and you draw glowing lines in the air (they fade after a few seconds).
- **Paint Splash:** open your arms, then clap. Bold paint splats burst out with drips.
- **Frame It:** frame a shot with both hands at face height and hold still. The camera clicks and a polaroid of your
  light-self ("Future Designer #12") flies into the gallery on the right.
- **Big Heart:** curve both arms over your head with your hands touching. You get a giant glowing heart and "SPREAD THE LOVE!".
- **Collab:** high-five a friend.

**DESIGN DASH (mini-game):** jump **3 times in a row** (or press **G**) to start a race. After a 3-2-1-GO countdown,
glowing design gems float up the screen, and the **first player to 15 points wins**:
- touch a gem with your hands: +1
- gold star: +3
- red glitch bug: −2, so dodge it
- zap a bug with an Energy Blast: +1

Each player's score fills a ring on their body, and the bars at the top show the race (by animal name). The winner
gets a crown and "THE FOX WINS"-style results. The fastest win of the day is saved and the host shows it to tempt the
next group. Superpowers don't switch mid-race. The race ends after 60 seconds if no one has reached the target.

**Live sound** (generated in real time, no audio files): an ambient pad that changes chord with the light, whooshes
and chimes that follow your hands (higher hands play higher notes), a rising hum while charging, and a hit for every
power move, reveal and high-five. Press **M** to mute. Plug the laptop's audio into the TV or a speaker.

Runs fully offline on this computer. The camera, the AI body tracking (on the laptop's graphics chip), the visuals and the sound are all processed locally, and nothing is sent anywhere. The tracking library and AI models are in `lib/` and `models/`.

## Screen design (what's on the TV)
- **Top bar**: the moves people can do, large enough to read from a few metres away, over a soft dark veil. It fades back a little when someone's name is right under it.
- **Announcements**: one card at a time per area of the screen (e.g. **BUBBLE BURST!** with *That's a greater you!* underneath). A new card gently replaces the old one instead of piling on top.
- **Names**: when people stand close together, their superpower names slide apart so they never overlap.
- **Tips**: a rotating pill at the bottom says what to try next.
- **Flashes and shakes**: soft and tinted (no hard white flashes), so they're comfortable to watch all day.

## Built for crowds
Tested with a crowd simulator (6–10 people at once, people walking past, stopping to play, friends holding hands,
tracking dropouts and "ghost" detections) for 9 minutes straight: no errors, steady speed, no memory growth.
- **No flicker people:** someone has to be seen in 3 frames in a row before they get a cloud, so half-seen passers-by
  and glitches don't pop up and make sounds.
- **Names stay with the right person:** people are followed by position, walking direction and body size, so someone
  walking past (in front or behind) doesn't steal a player's superpower.
- **Up to 4 players** (`?people=4`). When it's full, a newcomer who steps clearly closer to the screen takes the place
  of whoever is furthest back.
- **Team moves need real contact:** both people at about the same distance from the camera, hands actually touching and
  reaching out. Standing shoulder to shoulder or overlapping in the picture doesn't count, and holding hands up high only
  gives one HIGH FIVE.
- **Sound stays clean:** when lots of notes are ringing, the quiet hand chimes are skipped.
- **Crowd filter:** people far behind are ignored (`?near=0.1`; press `[` / `]` to change it live; raise it if the hall is packed).

## Start
- **Windows:** double-click `START (Windows).bat` and keep the black window open.
- **Mac:** double-click `START (Mac).command`. The first time, right-click it and choose Open.

Then click **START**, allow the camera, and press **F** for fullscreen. **DEMO** plays a 30-second loop
(host → 1 → 2 → 3 people) without a camera.

## Kiosk mode (recommended for the open house): auto-start and auto-restart
- **Windows:** double-click `START KIOSK (Windows).bat`. **Mac:** double-click `START KIOSK (Mac).command` (needs Python 3;
  macOS offers to install it the first time).
- Chrome (or Edge) opens fullscreen, and the camera and sound start by themselves, with no clicks needed.
- **If anything gets stuck it fixes itself:**
  - Camera unplugged or frozen, or tracking failing: the mirror restarts the camera and tracking within a few seconds.
  - Still not working, the graphics driver hiccups, or errors pile up: the page reloads itself and starts again.
  - Page frozen, or the browser crashed or got closed: the black window restarts the browser (after 30 seconds of silence).
  - Every hour, while nobody is playing, it quietly reloads for a fresh start (`refresh=0` turns this off,
    `refresh=30` makes it every 30 minutes).
- The black window logs every restart with the time. Keep it open (you can minimise it).
- **To stop:** press **Ctrl+Q** on the mirror. (Esc only shows the menu, and the kiosk restarts the browser if you just
  close it.)
- Settings for kiosk mode: edit the `MIRROR_OPTIONS` line in the .bat file (or `OPTIONS` in the .command file),
  e.g. `model=full&cloud=3`.
- Plain mode (`START (Windows).bat`) also self-heals inside the page, but it can't restart a crashed browser.

## Keys
F fullscreen · M sound on/off · V voice on/off · B jump music on/off · [ ] crowd filter · N new superpower for everyone · L labels · H hide text · C next camera · G start game · D demo · P fps · Esc menu · Ctrl+Q quit kiosk

## Options (add to the address, e.g. http://localhost:8000/?model=full&cloud=3)
- `model=full` more accurate tracking (use on a powerful PC)
- `cloud=3` finer, smoother clouds (powerful PC); `cloud=5` faster
- `target=10` points to win DESIGN DASH (default 15) · `gametime=60` race time limit
- `switch=40` seconds per superpower · `people=4` max people · `puffs=170` cloud density
- `near=0.1` crowd filter (higher = only people closer) · `burst=10` jumps to burst the bubble · `voice=0` no voice · `music=0` no jump music · `hold=3` seconds to hold hands
- `paint=0` no fist paint · `paintfade=4` seconds the paint lasts
- `vol=0.8` volume · `sound=0` start muted
- `title=...&sub=...` on-screen text

To change the superpower names or the invite lines, edit the `PERSONAS` and `INVITES` lists near the top of `index.html`.

Other versions in this folder: `minimal.html` (dots only, for slow laptops) and `full.html` (the first version, needs internet).
