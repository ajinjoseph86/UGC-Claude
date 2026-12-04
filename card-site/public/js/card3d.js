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
// real shots from several angles: the app picks the 3 nearest angles each frame (uPick = atlas cells, uPickW = weights)
uniform sampler2D uViews, uBViews; uniform float uViewN, uViewRef, uBViewN, uBViewRef; uniform vec2 uViewGrid, uBViewGrid;
uniform vec3 uPick, uPickW, uBPick, uBPickW;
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

vec2 cellUV(vec2 grid, float i, vec2 uv){
  vec2 cell = vec2(mod(i,grid.x), floor(i/grid.x + 0.001));
  vec2 q = clamp(uv, 0.004, 0.996);
  return vec2((cell.x+q.x)/grid.x, 1.0-(cell.y+1.0-q.y)/grid.y);
}
vec3 viewF(float i, vec2 uv){ return toLin(textureLod(uViews, cellUV(uViewGrid,i,uv), 0.0).rgb); }
vec3 viewB(float i, vec2 uv){ return toLin(textureLod(uBViews, cellUV(uBViewGrid,i,uv), 0.0).rgb); }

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
    vec3 base = toLin(texture2D(uFront,uv).rgb);
    bool photos = uViewN > 1.5;
    #ifndef NO_VIEWS
    if(photos) base = max(base + uPickW.x*viewF(uPick.x,uv) + uPickW.y*viewF(uPick.y,uv) + uPickW.z*viewF(uPick.z,uv) - viewF(uViewRef,uv), vec3(0.0));
    #endif
    // shine map from the card's own photos (per spot), otherwise one finish for the whole card
    float uG = uUseShine > 0.5 ? mix(0.12, 1.0, texture2D(uShine,uv).r) : uGloss;
    col = base*diff;
    float bx = (dot(Rf.xy,kd) - 0.35)*2.4 + dot(uv-0.5,kd)*0.9;
    float band = exp(-bx*bx*6.0);
    // sheen where the light lines up: mostly lifts the card's own colours, only a little white
    // with real photos the glare is already in the picture: only a faint moving sheen on top
    float synth = photos ? 0.25 : 1.0;
    col += band * base * 0.5 * uG * synth;
    col += env(Rf) * (fres * 0.9 + 0.02) * mix(0.25, 1.0, uG);
    col += vec3(1.0,0.97,0.92) * pow(max(dot(Rf,L),0.0),40.0) * 0.25 * uG * synth;   // tight glint
    // rainbow holo foil, only where the photos showed colours changing with the angle
    float holo = uUseShine > 0.5 && !photos ? texture2D(uShine,uv).g : 0.0;
    if(holo > 0.01){
      float hp = dot(uv, vec2(1.6,2.3))*1.4 + dot(Rf.xy, vec2(1.7,1.2))*2.2 + dot(L.xy, vec2(0.8,-0.6));
      vec3 rb = 0.5 + 0.5*cos(6.2832*(hp + vec3(0.0,0.33,0.67)));
      vec2 cell = floor(uv*vec2(260.0,363.0));
      float n = fract(sin(dot(cell + floor(Rf.xy*6.0)*17.0, vec2(12.9898,78.233)))*43758.5453);
      float spark = smoothstep(0.93,1.0,n);                      // foil glitter that twinkles as it turns
      col += rb*rb * holo * (0.012 + 0.16*band) * (0.5 + base*1.5) + rb * holo * spark * 0.22 * (0.25 + band);
    }
    col += (base * 0.2 + vec3(0.002)) * max(dot(N,L),0.0) * (1.0-uG);   // soft paper sheen for matte (keeps black ink black)
    col *= 0.85 + 0.3*smoothstep(-0.7,0.7,dot(uv-0.5,kd)*2.0);
  } else if(vObjN.z < -0.5){              // BACK (mirror u so text reads correctly)
    vec2 buv = vec2(1.0-uv.x, uv.y);
    vec3 base = toLin(texture2D(uBack,buv).rgb);
    bool bphotos = uBViewN > 1.5;
    #ifndef NO_VIEWS
    if(bphotos) base = max(base + uBPickW.x*viewB(uBPick.x,buv) + uBPickW.y*viewB(uBPick.y,buv) + uBPickW.z*viewB(uBPick.z,buv) - viewB(uBViewRef,buv), vec3(0.0));
    #endif
    float bsynth = bphotos ? 0.3 : 1.0;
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
export function createViewer(canvas, { onTurn, onWarn } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, canvas, preserveDrawingBuffer: false });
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
      uViews: { value: blank }, uViewN: { value: 0 }, uViewRef: { value: 0 }, uViewGrid: { value: new THREE.Vector2(1, 1) },
      uBViews: { value: blank }, uBViewN: { value: 0 }, uBViewRef: { value: 0 }, uBViewGrid: { value: new THREE.Vector2(1, 1) },
      uPick: { value: new THREE.Vector3() }, uPickW: { value: new THREE.Vector3() },
      uBPick: { value: new THREE.Vector3() }, uBPickW: { value: new THREE.Vector3() },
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
    try { updatePicks(); renderer.render(scene, camera); fails = 0; }
    catch (e) {
      console.error(e);
      if (++fails === 2 && !fellBack) useSimple();
      else if (fails === 30) { renderer.setAnimationLoop(null); onWarn?.('3D view failed in this browser: ' + (e.message || e) + '. Try another browser or turn on graphics acceleration.', true); }
    }
  });

  // which captured angles match the current view (and light): the 3 nearest, blended smoothly
  const viewDirs = { uView: null, uBView: null }, inv = new THREE.Matrix4(), eye = new THREE.Vector3(), dl = new THREE.Vector3();
  const pick = (dirs, tx, ty, P, W) => {
    const d = dirs.map((q, i) => [(q[0] - tx) ** 2 + (q[1] - ty) ** 2, i]).sort((a, b) => a[0] - b[0]).slice(0, 3);
    while (d.length < 3) d.push(d[0]);
    const w = d.map(x => Math.exp(-(x[0] - d[0][0]) / 0.012)), sum = w.reduce((a, b) => a + b, 0);
    P.set(d[0][1], d[1][1], d[2][1]); W.set(w[0] / sum, w[1] / sum, w[2] / sum);
  };
  function updatePicks() {
    if (!viewDirs.uView && !viewDirs.uBView) return;
    card.updateMatrixWorld(); inv.copy(card.matrixWorld).invert();
    eye.copy(camera.position).applyMatrix4(inv).normalize();
    dl.copy(mat.uniforms.uKey.value).sub(mat.uniforms.uKey0.value).transformDirection(inv);
    const u = mat.uniforms, k = 0.5;
    if (viewDirs.uView) pick(viewDirs.uView, eye.x + dl.x * k, eye.y + dl.y * k, u.uPick.value, u.uPickW.value);
    if (viewDirs.uBView) pick(viewDirs.uBView, -eye.x - dl.x * k, eye.y + dl.y * k, u.uBPick.value, u.uBPickW.value);
  }

  let loadSeq = 0;
  const api = {
    async show(c) {
      const seq = ++loadSeq;
      const [f, b, bm, sh, bs, views, bviews] = await Promise.all([tex(c.front), tex(c.back || STANDARD_BACK), tex(c.backMask || STANDARD_BACKMASK, false),
        c.shine ? tex(c.shine, false) : blank, c.back && c.backShine ? tex(c.backShine, false) : blank,
        c.views && c.viewDirs?.length > 1 ? tex(c.views) : blank, c.backViews && c.backViewDirs?.length > 1 ? tex(c.backViews) : blank]);
      const got = { uFront: f, uBack: b, uBackMask: bm, uShine: sh, uBackShine: bs, uViews: views, uBViews: bviews };
      if (seq !== loadSeq) { for (const t of Object.values(got)) if (t !== blank) t.dispose(); return; }
      for (const [k, t] of Object.entries(got)) { const old = mat.uniforms[k].value; if (old && old !== blank) old.dispose(); mat.uniforms[k].value = t; }
      mat.uniforms.uUseShine.value = sh !== blank ? 1 : 0;
      mat.uniforms.uUseBackShine.value = bs !== blank ? 1 : 0;
      // real shots from several angles: the viewer shows what the camera saw from the nearest angle
      const setViews = (t, P, dirs, grid, ref) => {
        const on = t !== blank;
        if (on) {
          t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;   // no bleeding between atlas cells
          const g = grid || [Math.min(dirs.length, 4), Math.ceil(dirs.length / 4)];
          mat.uniforms[P + 'Grid'].value.set(g[0], g[1]);
        }
        mat.uniforms[P + 'N'].value = on ? Math.min(16, dirs.length) : 0;
        viewDirs[P] = on ? dirs.slice(0, 16) : null;
        mat.uniforms[P + 'Ref'].value = on ? ref || 0 : 0;
      };
      setViews(views, 'uView', c.viewDirs, c.viewGrid, c.viewRef);
      setViews(bviews, 'uBView', c.backViewDirs, c.backViewGrid, c.backViewRef);
      api.setFinish(c.finish);
      tFlip = Math.round(tFlip / (2 * Math.PI)) * 2 * Math.PI;
      card.visible = true;
    },
    setFinish(name) {
      const f = FINISH[name] || FINISH.gloss;
      mat.uniforms.uGloss.value = f.gloss;
    },
    setLight(deg) { const a = deg * Math.PI / 180; mat.uniforms.uKey.value.set(Math.sin(a) * 0.85, Math.cos(a) * 0.85, 0.52).normalize(); },
    setTurn(deg) { tY = rotY + wrap(deg * Math.PI / 180 - rotY); },
    setSpin(pct) { spin = pct / 100 * 2.5; },
    setSway(on) { sway = on; },
    flip() { tFlip += Math.PI; },
    reset() { tX = 0; tY = rotY + wrap(-rotY); tFlip = Math.round(tFlip / (2 * Math.PI)) * 2 * Math.PI; camDist = 2.35; spin = 0; },
  };
  api.setLight(320); mat.uniforms.uKey0.value.copy(mat.uniforms.uKey.value);   // the photos' lamp = the default light
  return api;
}
