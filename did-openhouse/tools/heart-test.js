// Test bench for the BIG HEART detector. Runs the exact heartPose/heartStep code from index.html against
// synthetic body poses (with per-person variation + per-frame camera jitter) and prints how often each fires.
// Usage:  node tools/heart-test.js
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const grab = name => { const i = src.indexOf(`function ${name}(`); let d = 0, j = src.indexOf('{', i);
  for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && !--d) break; } return src.slice(i, j + 1); };
const hold = +/HEART_HOLD = \+\(URLP\.get\('hearthold'\) \|\| ([\d.]+)\)/.exec(src)[1];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const heartPose = eval(`(${grab('heartPose')})`), heartStep = eval(`(() => { const HEART_HOLD = ${hold}; return ${grab('heartStep')}; })()`);

const SW = 160, OX = 640, OY = 400, gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
// poses in shoulder-width units, origin = middle of the shoulders, y down. e = elbows [L, R], w = wrists [L, R]
const POSES = {
  // --- should fire ---
  'heart (classic)':          { want: true,  e: [[-1.0, -.75], [1.0, -.75]],  w: [[-.08, -1.45], [.08, -1.45]] },
  'heart (tight)':            { want: true,  e: [[-.85, -.9], [.85, -.9]],    w: [[-.06, -1.55], [.06, -1.55]] },
  'heart (wide, low elbows)': { want: true,  e: [[-1.1, -.45], [1.1, -.45]],  w: [[-.12, -1.3], [.12, -1.3]] },
  'heart (wrists hidden)':    { want: true,  e: [[-1.0, -.75], [1.0, -.75]],  w: [[-.08, -1.45], [.08, -1.45]], hideWrists: true },
  // --- must NOT fire ---
  'cheer (arms straight up)': { want: false, e: [[-.6, -.75], [.6, -.75]],    w: [[-.7, -1.45], [.7, -1.45]] },
  'clap overhead':            { want: false, near: true, e: [[-.4, -.8], [.4, -.8]],      w: [[-.05, -1.55], [.05, -1.55]] },
  'Y stretch':                { want: false, e: [[-.9, -.55], [.9, -.55]],    w: [[-1.3, -1.1], [1.3, -1.1]] },
  'arms crossed overhead':    { want: false, near: true, e: [[-.6, -.8], [.6, -.8]],      w: [[.15, -1.4], [-.15, -1.4]] },
  'heart (hands on head)':    { want: true,  e: [[-1.0, -.45], [1.0, -.45]],  w: [[-.15, -.9], [.15, -.9]] },
  'heart (noisy tracking)':   { want: true,  e: [[-1.0, -.6], [1.0, -.6]],    w: [[-.1, -1.35], [.1, -1.35]], noisy: true },
  'heart (elbows at shoulders)': { want: true, e: [[-1.15, -.1], [1.15, -.1]], w: [[-.12, -1.05], [.12, -1.05]] },
  'heart (narrow elbows)':    { want: true,  e: [[-.66, -.8], [.66, -.8]],    w: [[-.06, -1.5], [.06, -1.5]] },
  'heart (wrists apart)':     { want: true,  e: [[-1.05, -.7], [1.05, -.7]],  w: [[-.42, -1.4], [.42, -1.4]] },
  'heart (body turned 3/4)':  { want: true,  e: [[-1.0, -.75], [1.0, -.75]],  w: [[-.08, -1.45], [.08, -1.45]], sx: .6 },
  'heart (elbows a bit low)': { want: true,  e: [[-1.05, .18], [1.05, .18]],  w: [[-.12, -.85], [.12, -.85]] },
  'one arm up':               { want: false, e: [[-.55, -.75], [.6, .6]],     w: [[-.6, -1.45], [.65, 1.2]] },
  'energy blast charge':      { want: false, e: [[-.6, .55], [.6, .55]],      w: [[-.05, .45], [.05, .45]] },
  'arms down':                { want: false, e: [[-.6, .7], [.6, .7]],        w: [[-.65, 1.35], [.65, 1.35]] },
  'T pose':                   { want: false, e: [[-1.2, 0], [1.2, 0]],        w: [[-1.9, 0], [1.9, 0]] },
  'hands on hips':           { want: false, e: [[-1.0, .5], [1.0, .5]],      w: [[-.45, 1.1], [.45, 1.1]] },
  'arms folded':             { want: false, e: [[-.65, .6], [.65, .6]],      w: [[.3, .5], [-.3, .5]] },
  'waving one hand high':    { want: false, e: [[-.9, -.5], [.6, .6]],       w: [[-1.0, -1.2], [.65, 1.2]] },
  'fixing hair (one hand)':   { want: false, e: [[-1.0, -.5], [.6, .6]],     w: [[-.2, -1.1], [.65, 1.2]] },
};
function frame(pose, vary, jitter){
  const P = Array.from({ length: 33 }, () => ({ x: OX, y: OY, v: .95 }));
  const put = (i, x, y, v = .95) => P[i] = { x: OX + x * SW * (pose.sx || 1), y: OY + y * SW, v };
  const j = () => gauss() * jitter;
  put(7, -.2 + j(), -.75 + j()); put(8, .2 + j(), -.75 + j()); put(0, j(), -.7 + j());
  put(11, -.5 + j(), j()); put(12, .5 + j(), j()); put(23, -.3 + j(), 1.3 + j()); put(24, .3 + j(), 1.3 + j());
  pose.e.forEach(([x, y], k) => put(13 + k, x + vary[k][0] + j(), y + vary[k][1] + j()));
  pose.w.forEach(([x, y], k) => { const wx = x + vary[2 + k][0] + j(), wy = y + vary[2 + k][1] + j(), e = P[13 + k];
    const ex = (e.x - OX) / SW, ey = (e.y - OY) / SW, l = Math.hypot(wx - ex, wy - ey) || 1;
    put(15 + k, wx, wy, pose.hideWrists ? .1 : Math.random() < .05 ? .2 : .95);
    put(19 + k, wx + (wx - ex) / l * .2, wy + (wy - ey) / l * .2, .9); });
  return P;
}
function trial(pose, secs = 3, fps = 30){
  const vary = Array.from({ length: 4 }, () => [gauss() * .08, gauss() * .08]), tr = {}, S = [];
  let fired = null;
  for (let f = 0; f < secs * fps; f++) {
    const t = f / fps, raw = frame(pose, vary, pose.noisy ? .07 : .035);
    if (pose.noisy) raw.forEach((q, i) => { if ([13, 14, 15, 16].includes(i) && Math.random() < .1) q.v = .1; });
    raw.forEach((p, i) => { S[i] = S[i] ? { x: S[i].x + (p.x - S[i].x) * .6, y: S[i].y + (p.y - S[i].y) * .6, v: p.v } : { ...p }; });   // same smoothing as derive()
    const head = { x: (S[7].x + S[8].x) / 2, y: (S[7].y + S[8].y) / 2, u: dist(S[7], S[8]) * 1.12 };
    if (heartStep(tr, heartPose(S, head, Math.max(40, dist(S[11], S[12]))), t, 1 / fps) && fired == null) fired = t;
  }
  return fired;
}
const N = 300; let bad = 0;
console.log(`hold time ${hold}s · ${N} trials per pose\n`);
for (const [name, pose] of Object.entries(POSES)) {
  const r = Array.from({ length: N }, () => trial(pose)), hits = r.filter(x => x != null), rate = hits.length / N;
  const ok = pose.want ? rate >= .9 : rate <= (pose.near ? .05 : .01);   // near: almost a heart, a rare false heart is harmless if (!ok) bad++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(26)} fired ${(rate * 100).toFixed(0).padStart(3)}%` + (hits.length ? `  avg after ${(hits.reduce((a, b) => a + b, 0) / hits.length).toFixed(2)}s` : ''));
}
// passing through a heart-like pose for a moment (e.g. arms going up and down) must not fire
const flick = { ...POSES['heart (classic)'] }; let flicks = 0;
for (let n = 0; n < N; n++) { const tr = {}; let fired = false;
  for (let f = 0; f < 90; f++) { const t = f / 30, pose = (f > 30 && f < 45) ? flick : POSES['cheer (arms straight up)'], P = frame(pose, [[0, 0], [0, 0], [0, 0], [0, 0]], .035);
    const head = { x: (P[7].x + P[8].x) / 2, y: (P[7].y + P[8].y) / 2, u: dist(P[7], P[8]) * 1.12 };
    if (heartStep(tr, heartPose(P, head, dist(P[11], P[12])), t, 1 / 30)) fired = true; }
  if (fired) flicks++; }
const fok = flicks / N <= .01; if (!fok) bad++;
console.log(`${fok ? 'PASS' : 'FAIL'}  ${'heart for only 0.5s'.padEnd(26)} fired ${(flicks / N * 100).toFixed(0).padStart(3)}%`);
console.log(bad ? `\n${bad} check(s) failed` : '\nall checks passed');
process.exitCode = bad ? 1 : 0;
