// 3D card renderer: a thin rounded slab with a custom shader for gloss reflections and glare.
import * as THREE from './three.module.js';

export const STANDARD_BACK = '/assets/back.jpg';
export const STANDARD_BACKMASK = '/assets/backmask.jpg';

// finish -> strength of the shiny coat (reflections and glare)
export const FINISH = {
  matte: { gloss: 0.12, label: 'Matte' },
  gloss: { gloss: 1.0, label: 'Reflection' },
};

const W = 0.63, H = 0.88, T = 0.006, R = 0.032;

const vert = `
varying vec3 vPos; varying vec3 vN; varying vec3 vW; varying vec3 vObjN; varying vec3 vVloc; varying vec3 vDL;
uniform vec3 uKey, uKey0;
void main(){
  vPos=position; vObjN=normal;
  vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz;
  vec3 e=cameraPosition-w.xyz; mat3 m=mat3(modelMatrix);
  vVloc=vec3(dot(m[0],e),dot(m[1],e),dot(m[2],e));     // eye direction in the card's own frame
  vec3 dl=uKey-uKey0; vDL=vec3(dot(m[0],dl),dot(m[1],dl),dot(m[2],dl));   // how far the light moved from where the photos had it
  vN=normalize(mat3(modelMatrix)*normal);
  gl_Position=projectionMatrix*viewMatrix*w;
}`;
const frag = `
uniform sampler2D uFront,uBack,uBackMask,uShine,uBackShine; uniform vec2 uSize;
uniform float uGloss,uUseShine,uUseBackShine; uniform vec3 uKey, uKey0;
// the real photos from other angles, lined up with the straight one. As the card turns or the light moves the
// viewer crossfades between them; the app works out the weights each frame (uFoilW0 = straight photo), so the shader only does fixed reads.
uniform sampler2D uFoil, uBFoil; uniform float uFoilN, uBFoilN, uFoilW0, uBFoilW0; uniform vec4 uFoilW, uBFoilW; uniform vec2 uFoilGrid, uBFoilGrid;
varying vec3 vPos; varying vec3 vN; varying vec3 vW; varying vec3 vObjN; varying vec3 vVloc; varying vec3 vDL;

vec3 toLin(vec3 c){return pow(c,vec3(2.2));}

vec3 env(vec3 r){
  // a dark room: only the lights reflect, so black ink stays black (no grey veil)
  vec3 c = mix(vec3(0.0), vec3(0.03,0.032,0.04), smoothstep(-0.6,0.8,r.y));
  c += vec3(1.0,0.97,0.92)*3.2*pow(max(dot(r,uKey),0.0),90.0);
  vec3 fill = normalize(vec3(-uKey.x,-uKey.y*0.3,0.7));
  c += vec3(0.75,0.85,1.0)*1.4*pow(max(dot(r,fill),0.0),55.0);
  return c;
}

vec2 cellAt(vec2 grid, float k, vec2 uv){
  vec2 q = clamp(uv, 0.002, 0.998);
  float c = mod(k, grid.x), r = floor(k/grid.x + 0.001);
  return vec2((c+q.x)/grid.x, 1.0-(r+1.0-q.y)/grid.y);
}
vec3 photosAt(sampler2D t, vec2 grid, vec4 w, vec2 uv){
  return w.x*textureLod(t, cellAt(grid,0.0,uv), 0.0).rgb + w.y*textureLod(t, cellAt(grid,1.0,uv), 0.0).rgb
       + w.z*textureLod(t, cellAt(grid,2.0,uv), 0.0).rgb + w.w*textureLod(t, cellAt(grid,3.0,uv), 0.0).rgb;
}

void main(){
  vec2 uv = vPos.xy/uSize + 0.5;
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  if(!gl_FrontFacing) N=-N;
  vec3 Rf = reflect(-V,N);
  float NdV = clamp(dot(N,V),0.0,1.0);
  float fres = 0.04 + 0.96*pow(1.0-NdV,5.0);
  vec3 L = uKey;
  float diff = 0.9 + 0.4*max(dot(N,L),0.0);
  vec2 kd = normalize(L.xy + 1e-4);

  vec3 col;
  if(vObjN.z > 0.5){                      // FRONT
    vec3 bs = pow(texture2D(uFront,uv).rgb, vec3(1.0/2.2));     // back to the photo's own steps
    bool photos = uFoilN > 0.5;
    #ifndef NO_VIEWS
    if(photos) bs = uFoilW0*bs + photosAt(uFoil, uFoilGrid, uFoilW, uv);   // crossfade between the real photos
    #endif
    vec3 base = toLin(toLin(bs));
    // shine map from the card's own photos (per spot), otherwise one finish for the whole card
    float uG = uUseShine > 0.5 ? mix(0.12, 1.0, texture2D(uShine,uv).r) : uGloss;
    col = base*diff;
    float bx = (dot(Rf.xy,kd) - 0.35)*2.4 + dot(uv-0.5,kd)*0.9;
    float band = exp(-bx*bx*6.0);
    // sheen where the light lines up: mostly lifts the card's own colours, only a little white
    // with real photos the glare is already in the picture: only a faint moving sheen on top
    float synth = photos ? 0.12 : 1.0;   // with real photos the light is in the pictures: only a faint sheen on top
    col += band * base * 0.5 * uG * synth;
    col += env(Rf) * (fres * 0.9 + 0.02) * mix(0.25, 1.0, uG);
    col += vec3(1.0,0.97,0.92) * pow(max(dot(Rf,L),0.0),40.0) * 0.25 * uG * synth;   // tight glint
    // rainbow holo foil, only where the photos showed colours changing with the angle
    float holo = uUseShine > 0.5 ? texture2D(uShine,uv).g * (photos ? 0.5 : 1.0) : 0.0;
    #ifndef NO_HOLO
    if(holo > 0.01){
      float hp = dot(uv, vec2(1.6,2.3))*1.4 + dot(Rf.xy, vec2(1.7,1.2))*2.2 + dot(L.xy, vec2(0.8,-0.6));
      vec3 rb = 0.5 + 0.5*cos(6.2832*(hp + vec3(0.0,0.33,0.67)));
      vec2 cell = floor(uv*vec2(260.0,363.0));
      float n = fract(sin(dot(cell + floor(Rf.xy*6.0)*17.0, vec2(12.9898,78.233)))*43758.5453);
      float spark = smoothstep(0.93,1.0,n);                      // foil glitter that twinkles as it turns
      col += rb*rb * holo * (0.012 + 0.16*band) * (0.5 + base*1.5) + rb * holo * spark * 0.22 * (0.25 + band);
    }
    #endif
    col += (base * 0.2 + vec3(0.002)) * max(dot(N,L),0.0) * (1.0-uG);   // soft paper sheen for matte (keeps black ink black)
    col *= 0.85 + 0.3*smoothstep(-0.7,0.7,dot(uv-0.5,kd)*2.0);
  } else if(vObjN.z < -0.5){              // BACK (mirror u so text reads correctly)
    vec2 buv = vec2(1.0-uv.x, uv.y);
    vec3 bsc = pow(texture2D(uBack,buv).rgb, vec3(1.0/2.2));
    bool bphotos = uBFoilN > 0.5;
    #ifndef NO_VIEWS
    if(bphotos) bsc = uBFoilW0*bsc + photosAt(uBFoil, uBFoilGrid, uBFoilW, buv);
    #endif
    vec3 base = toLin(toLin(bsc));
    float bsynth = bphotos ? 0.12 : 1.0;
    float m = texture2D(uBackMask,buv).r;
    vec2 e = vec2(1.0/900.0,1.0/1257.0)*2.0;
    float dx = texture2D(uBackMask,buv+vec2(e.x,0)).r - texture2D(uBackMask,buv-vec2(e.x,0)).r;
    float dy = texture2D(uBackMask,buv+vec2(0,e.y)).r - texture2D(uBackMask,buv-vec2(0,e.y)).r;
    vec3 Nb = normalize(N + 0.12*(vec3(-dx,-dy,0.0)));
    vec3 Rb = reflect(-V,Nb);
    col = base*diff;
    float gm = uUseBackShine > 0.5 ? 0.55*texture2D(uBackShine,buv).r : smoothstep(0.6,0.8,m);
    col += env(Rb)*(fres*0.9+0.02) + max(env(Rb)-vec3(0.2),0.0)*0.5*gm;
    vec2 kb = vec2(-kd.x,kd.y);
    float bb = (dot(Rb.xy,kb) - 0.35)*2.4 + dot(buv-0.5,kb)*0.9;
    col += exp(-bb*bb*6.0) * (base * (0.3 + 0.6*gm) + vec3(0.03*gm)) * bsynth;   // sheen lifts the red, little white
    col += vec3(1.0,0.97,0.92) * pow(max(dot(Rb,L),0.0),24.0) * (0.12+0.3*gm) * bsynth;
    col *= 0.85 + 0.3*smoothstep(-0.7,0.7,dot(buv-0.5,kb)*2.0);
  } else {                                // EDGE: card stock
    col = vec3(0.6,0.61,0.6)*diff + env(Rf)*0.05;
  }
  col = col/(1.0+col*0.15);
  gl_FragColor = vec4(pow(col,vec3(1.0/2.2)),1.0);
}`;

function cardGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-W/2+R,-H/2); s.lineTo(W/2-R,-H/2); s.quadraticCurveTo(W/2,-H/2,W/2,-H/2+R);
  s.lineTo(W/2,H/2-R); s.quadraticCurveTo(W/2,H/2,W/2-R,H/2);
  s.lineTo(-W/2+R,H/2); s.quadraticCurveTo(-W/2,H/2,-W/2,H/2-R);
  s.lineTo(-W/2,-H/2+R); s.quadraticCurveTo(-W/2,-H/2,-W/2+R,-H/2);
  const geo = new THREE.ExtrudeGeometry(s, { depth: T, bevelEnabled: false, curveSegments: 10 });
  geo.translate(0, 0, -T/2);
  return geo;
}

// Creates a viewer on a canvas. Returns controls used by the page UI.
export function createViewer(canvas, { onTurn, onWarn, holo = true, transparent = false } = {}) {
  // transparent: the page's own background shows behind the card
  const renderer = new THREE.WebGLRenderer({ antialias: true, canvas, preserveDrawingBuffer: false, alpha: transparent });
  if (transparent) renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 20);
  let camDist = 2.35; camera.position.set(0, 0, camDist);

  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin('anonymous');
  const tex = (src, srgb = true) => new Promise((res, rej) => loader.load(src, t => {
    if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; res(t);
  }, undefined, () => rej(new Error('Could not load ' + src))));

  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
  const mat = new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag, side: THREE.DoubleSide,
    uniforms: {
      uFront: { value: null }, uBack: { value: null }, uBackMask: { value: null }, uShine: { value: blank }, uBackShine: { value: blank },
      uSize: { value: new THREE.Vector2(W, H) }, uGloss: { value: 1 }, uUseShine: { value: 0 }, uUseBackShine: { value: 0 },
      uKey: { value: new THREE.Vector3() }, uKey0: { value: new THREE.Vector3() },
      uFoil: { value: blank }, uFoilN: { value: 0 }, uFoilW0: { value: 1 }, uFoilW: { value: new THREE.Vector4() }, uFoilGrid: { value: new THREE.Vector2(1, 1) },
      uBFoil: { value: blank }, uBFoilN: { value: 0 }, uBFoilW0: { value: 1 }, uBFoilW: { value: new THREE.Vector4() }, uBFoilGrid: { value: new THREE.Vector2(1, 1) },
    },
  });
  // if this graphics driver can't build the full shader, fall back to the simpler one instead of a blank card
  let fellBack = false, fails = 0;
  const useSimple = () => {
    if (fellBack) return; fellBack = true;
    mat.defines = { ...mat.defines, NO_VIEWS: 1 }; mat.needsUpdate = true;
    onWarn?.('This browser\'s graphics could not show the photo reflections, so a simpler shine is used.', false);
  };
  renderer.debug.onShaderError = (gl, prog, vs, fs) => {
    console.warn('Card shader failed:', gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(prog));
    if (fellBack) onWarn?.('3D view failed in this browser\'s graphics. Try another browser or turn on graphics acceleration.', true);
    useSimple();
  };
  if (!holo) mat.defines = { ...mat.defines, NO_HOLO: 1 };   // only the real foil from the photos, no made-up rainbow
  const card = new THREE.Mesh(cardGeometry(), mat);
  card.position.y = 0.07;
  card.visible = false;
  scene.add(card);

  let rotX = 0, rotY = 0, tX = 0, tY = 0, flip = 0, tFlip = 0, sway = true, drag = null, lastTap = 0, spin = 0;
  const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
  const turnDeg = () => Math.round(wrap(tY) * 180 / Math.PI);

  canvas.addEventListener('pointerdown', e => {
    drag = { x: e.clientX, y: e.clientY, rx: tX, ry: tY }; canvas.setPointerCapture(e.pointerId);
    const now = performance.now(); if (now - lastTap < 300) api.flip(); lastTap = now;
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag) return;
    tY = drag.ry + (e.clientX - drag.x) * 0.008; tX = drag.rx + (e.clientY - drag.y) * 0.008; onTurn?.(turnDeg());
  });
  canvas.addEventListener('pointerup', () => drag = null);
  canvas.addEventListener('pointercancel', () => drag = null);
  canvas.addEventListener('wheel', e => { camDist = THREE.MathUtils.clamp(camDist + e.deltaY * 0.0015, 1.1, 4); e.preventDefault(); }, { passive: false });

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.fov = camera.aspect < 0.8 ? 42 : 30; camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas); resize();

  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
    if (spin > 0 && !drag) { tY += spin * dt; if (tY > Math.PI) { tY -= 2 * Math.PI; rotY -= 2 * Math.PI; } onTurn?.(turnDeg()); }
    const sx = sway && !drag ? Math.sin(t * 0.9) * 0.22 : 0, sy = sway && !drag && !spin ? Math.sin(t * 0.6) * 0.35 : 0;
    rotX += (tX + sx - rotX) * 0.12; rotY += (tY + sy - rotY) * 0.12; flip += (tFlip - flip) * 0.1;
    card.rotation.set(rotX, rotY + flip, 0);
    camera.position.z += (camDist - camera.position.z) * 0.15;
    try { updatePicks(dt); renderer.render(scene, camera); fails = 0; }
    catch (e) {
      console.error(e);
      if (++fails === 2 && !fellBack) useSimple();
      else if (fails === 30) { renderer.setAnimationLoop(null); onWarn?.('3D view failed in this browser: ' + (e.message || e) + '. Try another browser or turn on graphics acceleration.', true); }
    }
  });

  // how much each foil layer shows: by how close the current view (and light) is to the angle that photo was taken from
  const foilDirs = { uFoil: null, uBFoil: null }, inv = new THREE.Matrix4(), eye = new THREE.Vector3(), dl = new THREE.Vector3();
  // SIG: how wide each photo's angle reaches (wider = longer, gentler blend between neighbours);
  // EASE: seconds the blend takes to catch up with a sudden turn or light move, so photos fade rather than snap
  const SIG2 = 0.26 * 0.26, EASE = 0.45, LIGHT0 = 320; let lightDeg = LIGHT0;
  const cur = { uFoilW: null, uBFoilW: null }; let ease = 1;
  // weights for the straight photo (at 0,0) and each other photo by how near its angle is; they always add up to 1
  const weigh = (dirs, tx, ty, W, P, key) => {
    const g = d => Math.exp(-((d[0] - tx) ** 2 + (d[1] - ty) ** 2) / SIG2);
    const w = [g([0, 0]), ...[0, 1, 2, 3].map(i => dirs[i] ? g(dirs[i]) : 0)], sum = w.reduce((a, b) => a + b, 0) || 1;
    const c = cur[key] || (cur[key] = w.map(v => v / sum));
    for (let i = 0; i < 5; i++) c[i] += (w[i] / sum - c[i]) * ease;     // both sides of the blend add up to 1, so the eased one does too
    W.set(c[1], c[2], c[3], c[4]); mat.uniforms[P].value = c[0];
  };
  function updatePicks(dt = 1) {
    ease = 1 - Math.exp(-dt / EASE);
    if (!foilDirs.uFoil && !foilDirs.uBFoil) return;
    card.updateMatrixWorld(); inv.copy(card.matrixWorld).invert();
    eye.copy(camera.position).applyMatrix4(inv).normalize();
    // the light: at its default spot the straight photo; moved away, toward the photo on that side, so a full turn
    // of the light sweeps through every photo
    const a = lightDeg * Math.PI / 180, off = Math.abs(((lightDeg - LIGHT0 + 540) % 360) - 180), r = 0.55 * Math.min(1, off / 70);
    const lx = r * Math.sin(a), ly = r * Math.cos(a), u = mat.uniforms;
    if (foilDirs.uFoil) weigh(foilDirs.uFoil, eye.x + lx, eye.y + ly, u.uFoilW.value, 'uFoilW0', 'uFoilW');
    if (foilDirs.uBFoil) weigh(foilDirs.uBFoil, -eye.x - lx, eye.y + ly, u.uBFoilW.value, 'uBFoilW0', 'uBFoilW');
  }

  let loadSeq = 0;
  const api = {
    async show(c) {
      const seq = ++loadSeq;
      const [f, b, bm, sh, bs, foil, bfoil] = await Promise.all([tex(c.front), tex(c.back || STANDARD_BACK), tex(c.backMask || STANDARD_BACKMASK, false),
        c.shine ? tex(c.shine, false) : blank, c.back && c.backShine ? tex(c.backShine, false) : blank,
        c.photos && c.photoDirs?.length ? tex(c.photos, false) : blank, c.backPhotos && c.backPhotoDirs?.length ? tex(c.backPhotos, false) : blank]);
      const got = { uFront: f, uBack: b, uBackMask: bm, uShine: sh, uBackShine: bs, uFoil: foil, uBFoil: bfoil };
      if (seq !== loadSeq) { for (const t of Object.values(got)) if (t !== blank) t.dispose(); return; }
      for (const [k, t] of Object.entries(got)) { const old = mat.uniforms[k].value; if (old && old !== blank) old.dispose(); mat.uniforms[k].value = t; }
      mat.uniforms.uUseShine.value = sh !== blank ? 1 : 0;
      mat.uniforms.uUseBackShine.value = bs !== blank ? 1 : 0;
      // foil layers (stored in sRGB steps, so read raw: no colour conversion, no mipmaps between atlas cells)
      const setFoil = (t, P, dirs, grid) => {
        const on = t !== blank;
        if (on) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; mat.uniforms[P + 'Grid'].value.set(grid[0], grid[1]); }
        mat.uniforms[P + 'N'].value = on ? Math.min(4, dirs.length) : 0;
        mat.uniforms[P + 'W'].value.set(0, 0, 0, 0); mat.uniforms[P + 'W0'].value = 1;
        foilDirs[P] = on ? dirs.slice(0, 4) : null; cur[P + 'W'] = null;   // a new card starts on its own view, not fading from the last one
      };
      setFoil(foil, 'uFoil', c.photoDirs, c.photoGrid);
      setFoil(bfoil, 'uBFoil', c.backPhotoDirs, c.backPhotoGrid);
      api.setFinish(c.finish);
      tFlip = Math.round(tFlip / (2 * Math.PI)) * 2 * Math.PI;
      card.visible = true;
    },
    setFinish(name) {
      const f = FINISH[name] || FINISH.gloss;
      mat.uniforms.uGloss.value = f.gloss;
    },
    setLight(deg) { lightDeg = deg; const a = deg * Math.PI / 180; mat.uniforms.uKey.value.set(Math.sin(a) * 0.85, Math.cos(a) * 0.85, 0.52).normalize(); },
    setTurn(deg) { tY = rotY + wrap(deg * Math.PI / 180 - rotY); },
    setSpin(pct) { spin = pct / 100 * 2.5; },
    setSway(on) { sway = on; },
    flip() { tFlip += Math.PI; },
    reset() { tX = 0; tY = rotY + wrap(-rotY); tFlip = Math.round(tFlip / (2 * Math.PI)) * 2 * Math.PI; camDist = 2.35; spin = 0; },
  };
  api.setLight(320); mat.uniforms.uKey0.value.copy(mat.uniforms.uKey.value);   // the photos' lamp = the default light
  return api;
}
