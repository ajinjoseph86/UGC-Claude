// 3D card renderer: a thin rounded slab with a custom shader for foil, gloss and glare.
import * as THREE from './three.module.js';

export const STANDARD_BACK = '/assets/back.jpg';
export const STANDARD_BACKMASK = '/assets/backmask.jpg';

// finish -> shader settings: foil strength, foil only on bright areas, gloss coat strength
export const FINISH = {
  matte: { holo: 0.0, mask: 0, gloss: 0.12, label: 'Matte' },
  gloss: { holo: 0.0, mask: 0, gloss: 1.0, label: 'Gloss' },
  light: { holo: 1.0, mask: 1, gloss: 1.0, label: 'Light foil' },
  holo:  { holo: 1.0, mask: 0, gloss: 1.0, label: 'Holo foil' },
};

const W = 0.63, H = 0.88, T = 0.006, R = 0.032;

const vert = `
varying vec3 vPos; varying vec3 vN; varying vec3 vW; varying vec3 vObjN;
void main(){
  vPos=position; vObjN=normal;
  vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz;
  vN=normalize(mat3(modelMatrix)*normal);
  gl_Position=projectionMatrix*viewMatrix*w;
}`;
const frag = `
uniform sampler2D uFront,uBack,uBackMask; uniform vec2 uSize;
uniform float uHolo,uFoilOn,uFoilMask,uGloss; uniform vec3 uKey;
varying vec3 vPos; varying vec3 vN; varying vec3 vW; varying vec3 vObjN;

float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
vec3 hue(float h){return clamp(abs(mod(h*6.0+vec3(0,4,2),6.0)-3.0)-1.0,0.0,1.0);}
vec3 toLin(vec3 c){return pow(c,vec3(2.2));}

vec3 env(vec3 r){
  vec3 c = mix(vec3(0.03,0.035,0.05), vec3(0.16,0.17,0.2), smoothstep(-0.6,0.8,r.y));
  c += vec3(1.0,0.97,0.92)*3.2*pow(max(dot(r,uKey),0.0),90.0);
  vec3 fill = normalize(vec3(-uKey.x,-uKey.y*0.3,0.7));
  c += vec3(0.75,0.85,1.0)*1.4*pow(max(dot(r,fill),0.0),55.0);
  return c;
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
    vec3 base = toLin(texture2D(uFront,uv).rgb);
    float lum = dot(base,vec3(0.3,0.59,0.11));
    float area = mix(smoothstep(0.015,0.25,lum), smoothstep(0.12,0.45,lum), uFoilMask);
    float foil = uHolo*uFoilOn*area;
    float h = dot(Rf.xy,vec2(1.6,1.1)) + dot(L.xy,vec2(0.8,0.5)) + uv.x*0.9 + uv.y*1.4;
    vec3 rb = hue(fract(h));
    float lines = 0.5+0.5*sin(uv.y*900.0 + Rf.x*30.0);
    float facing = 0.55 + 0.45*max(dot(Rf,L),0.0);
    vec2 cell = floor(uv*vec2(220.0,300.0));
    vec3 fn = normalize(N + 0.35*(vec3(hash(cell),hash(cell+7.3),0.0)-0.5));
    float sp = pow(max(dot(reflect(-V,fn),L),0.0),400.0)*step(0.55,hash(cell+3.1));
    col = base*diff;
    col += foil * rb * (0.22 + 0.25*lines) * facing * (0.4+lum);
    col += foil * sp * hue(hash(cell+1.7)) * 2.5;
    float bx = (dot(Rf.xy,kd) - 0.35)*2.4 + dot(uv-0.5,kd)*0.9;
    float band = exp(-bx*bx*6.0);
    col += band * mix(vec3(0.5)*uGloss, rb*1.2, foil) * (0.25 + 0.35*foil);
    col += (env(Rf) * fres * 0.9 + env(Rf) * 0.06) * mix(0.25, 1.0, uGloss);
    col += vec3(1.0,0.97,0.92) * pow(max(dot(Rf,L),0.0),24.0) * 0.35 * uGloss;
    col += vec3(0.05) * max(dot(N,L),0.0) * (1.0-uGloss);     // soft paper sheen for matte
    col *= 0.85 + 0.3*smoothstep(-0.7,0.7,dot(uv-0.5,kd)*2.0);
  } else if(vObjN.z < -0.5){              // BACK (mirror u so text reads correctly)
    vec2 buv = vec2(1.0-uv.x, uv.y);
    vec3 base = toLin(texture2D(uBack,buv).rgb);
    float m = texture2D(uBackMask,buv).r;
    vec2 e = vec2(1.0/900.0,1.0/1257.0)*2.0;
    float dx = texture2D(uBackMask,buv+vec2(e.x,0)).r - texture2D(uBackMask,buv-vec2(e.x,0)).r;
    float dy = texture2D(uBackMask,buv+vec2(0,e.y)).r - texture2D(uBackMask,buv-vec2(0,e.y)).r;
    vec3 Nb = normalize(N + 0.12*(vec3(-dx,-dy,0.0)));
    vec3 Rb = reflect(-V,Nb);
    col = base*diff;
    float gm = smoothstep(0.6,0.8,m);
    col += env(Rb)*(fres*0.9+0.02) + max(env(Rb)-vec3(0.2),0.0)*0.5*gm;
    vec2 kb = vec2(-kd.x,kd.y);
    float bb = (dot(Rb.xy,kb) - 0.35)*2.4 + dot(buv-0.5,kb)*0.9;
    col += exp(-bb*bb*6.0) * (0.06 + 0.35*gm);
    col += vec3(1.0,0.97,0.92) * pow(max(dot(Rb,L),0.0),24.0) * (0.12+0.3*gm);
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
export function createViewer(canvas, { onTurn } = {}) {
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

  const mat = new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag, side: THREE.DoubleSide,
    uniforms: {
      uFront: { value: null }, uBack: { value: null }, uBackMask: { value: null },
      uSize: { value: new THREE.Vector2(W, H) }, uHolo: { value: 0 }, uFoilOn: { value: 1 },
      uFoilMask: { value: 0 }, uGloss: { value: 1 }, uKey: { value: new THREE.Vector3() },
    },
  });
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
    renderer.render(scene, camera);
  });

  let loadSeq = 0;
  const api = {
    async show(c) {
      const seq = ++loadSeq;
      const [f, b, bm] = await Promise.all([tex(c.front), tex(c.back || STANDARD_BACK), tex(c.backMask || STANDARD_BACKMASK, false)]);
      if (seq !== loadSeq) { f.dispose(); b.dispose(); bm.dispose(); return; }
      for (const k of ['uFront', 'uBack', 'uBackMask']) mat.uniforms[k].value?.dispose();
      mat.uniforms.uFront.value = f; mat.uniforms.uBack.value = b; mat.uniforms.uBackMask.value = bm;
      api.setFinish(c.finish);
      tFlip = Math.round(tFlip / (2 * Math.PI)) * 2 * Math.PI;
      card.visible = true;
    },
    setFinish(name) {
      const f = FINISH[name] || FINISH.gloss;
      mat.uniforms.uHolo.value = f.holo; mat.uniforms.uFoilMask.value = f.mask; mat.uniforms.uGloss.value = f.gloss;
    },
    setLight(deg) { const a = deg * Math.PI / 180; mat.uniforms.uKey.value.set(Math.sin(a) * 0.85, Math.cos(a) * 0.85, 0.52).normalize(); },
    setTurn(deg) { tY = rotY + wrap(deg * Math.PI / 180 - rotY); },
    setSpin(pct) { spin = pct / 100 * 2.5; },
    setSway(on) { sway = on; },
    setFoil(on) { mat.uniforms.uFoilOn.value = on ? 1 : 0; },
    flip() { tFlip += Math.PI; },
    reset() { tX = 0; tY = rotY + wrap(-rotY); tFlip = Math.round(tFlip / (2 * Math.PI)) * 2 * Math.PI; camDist = 2.35; spin = 0; },
  };
  api.setLight(320);
  return api;
}
