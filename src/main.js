// 새벽을 키우는 법 (How to Grow a Dawn)
// 별빛 어둠 속 돌 원반 위에서, 여덟 가지 물건을 그릇에 하나씩 넣는다.
// 넣을 때마다 주변 세계가 한 단계 자라고, 먼저 넣은 것들도 함께 자란다(레벨업). 실패도 다시하기도 없다.
// 여덟 번째를 넣으면 모든 것이 최고 단계로 피어나고, 그다음엔 어디든 눌러 빛의 물결을 일으킬 수 있다.
// 근거:
//  Keltner & Haidt (2003), Chirico et al. (2018): 광대함이 경외를 만든다 → 세계가 점점 넓고 거대해진다
//  Loewenstein (1994) 정보 공백 이론: "다음엔 뭐가 자랄까"가 호기심을 끈다 → 물건 이름만 보이고 결과는 숨긴다
//  Swink (2009), Hicks et al. (2019): 작은 입력 → 과장된 시청각 반응 (게임 필, 주스)
//  Csikszentmihalyi (1990): 실패 없는 분명한 목표와 즉각적 피드백
//  Lishman & Lee (1973), LaViola (2000): 앉은 자세 + 시점 이동 없음 → 멀미를 줄인다
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildVista } from './vista.js';
import { Sparks, FinalShader } from './fx.js';
import { AudioEngine } from './audio.js';
import { loadFonts } from './ui.js';
import { buildStage, ELEMENTS, ALTAR_TOP, ALTAR_Z, GLOW_TEX } from './stage.js';
import { makeToy, TOY_HINT, rayNear } from './toys.js';

const $ = (id) => document.getElementById(id);
const qs = new URLSearchParams(location.search);
const FAST = qs.has('fast') ? 4 : 1;
const V3 = THREE.Vector3;
const clamp = THREE.MathUtils.clamp;
const clamp01 = (x) => clamp(x, 0, 1);
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ───────────────────────── 렌더러 / 씬 ─────────────────────────
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
$('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#000000');
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.03, 4000);
camera.rotation.order = 'YXZ';
const rig = new THREE.Group();
rig.position.set(0, 0, 0.15);
rig.add(camera);
scene.add(rig);
const PC_EYE = 1.2;
let yaw = 0, pitch = -0.32, shakeAmp = 0;
function applyPcCamera() {
  camera.position.set(0, PC_EYE, 0);
  const sh = shakeAmp * 0.02;
  camera.rotation.set(pitch + (Math.random() - 0.5) * sh, yaw + (Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh * 0.5);
}
applyPcCamera();

const vista = buildVista(scene);
vista.group.visible = true;
const S = buildStage(scene);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.2;
const sparks = new Sparks(scene, 4000);

// 후처리 (PC만: WebXR에서는 three.js 후처리가 동작하지 않아 장면 자체의 가산 글로로 대신한다)
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.6, 0.92);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const finalPass = new ShaderPass(FinalShader);
composer.addPass(finalPass);
const FU = finalPass.uniforms;
let elapsed = 0;
function fxFlash(a) { FU.uFlash.value = Math.max(FU.uFlash.value, a); }
function fxShake(a) { shakeAmp = Math.max(shakeAmp, a); }
const _sp = new V3();
function fxShock(worldPos, amp) {
  _sp.copy(worldPos).project(camera);
  const onScreen = _sp.z < 1 && Math.abs(_sp.x) < 1.6 && Math.abs(_sp.y) < 1.6;
  FU.uShock.value.set(onScreen ? _sp.x * 0.5 + 0.5 : 0.5, onScreen ? _sp.y * 0.5 + 0.5 : 0.5, 0);
  FU.uShockAmp.value = Math.max(FU.uShockAmp.value, amp);
}
function updatePost(dt, day) {
  FU.uTime.value = elapsed;
  FU.uAspect.value = camera.aspect;
  FU.uFlash.value *= Math.exp(-dt * 3.2);
  FU.uShockAmp.value *= Math.exp(-dt * 1.6);
  FU.uShock.value.z += dt * 0.75;
  shakeAmp *= Math.exp(-dt * 2.8);
  _sp.copy(camera.getWorldPosition(new V3())).addScaledVector(vista.sunDir, 1000).project(camera);
  FU.uSun.value.set(_sp.x * 0.5 + 0.5, _sp.y * 0.5 + 0.5);
  const edge = Math.max(Math.abs(_sp.x), Math.abs(_sp.y));
  FU.uSunOn.value = _sp.z < 1 ? 0.75 * smooth(0.3, 0.9, day) * (1 - THREE.MathUtils.smoothstep(edge, 1.1, 1.8)) : 0;
  FU.uCA.value = 0.002 + 0.003 * day;
  FU.uVig.value = 0.42 - 0.1 * day;
}
const audio = new AudioEngine();

// ───────────────────────── 세계의 단계 ─────────────────────────
// 각 물건은 세계의 한 층을 맡는다. 레벨(1~4)에 따라 그 층이 자란다.
const LV = [0, 0.38, 0.62, 0.82, 1.0];
const LAYER = { water: ['sea'], seed: ['rise'], ember: ['day'], wind: ['aurora'], firefly: ['fire', 'particles'], chime: ['rings'], star: ['planet'], bubble: ['bubbles'] };
const RATE = { day: 0.32, sea: 0.7, rise: 0.3, aurora: 0.45, fire: 0.55, particles: 0.45, rings: 0.3, planet: 0.25, bubbles: 0.35, glow: 0.5 };
const P = { day: 0, sea: 0, seaR: 0, rise: 0, aurora: 0, fire: 0, particles: 0, rings: 0, planet: 0, bubbles: 0, glow: 0 };
const PT = { ...P };
const placed = []; // 넣은 순서대로 key
let seaGrowing = false;
let finale = false, freePlay = false, meteorRate = 0;
let activeToy = null; // 지금 놀고 있는 장난감 {tok, toy, prog}
const exitingToys = [];
const levelOf = (key) => {
  if (finale) return 4;
  const j = placed.indexOf(key);
  return j < 0 ? 0 : Math.min(4, placed.length - j);
};
function retarget() {
  for (const k of Object.keys(RATE)) if (k !== 'glow') PT[k] = 0;
  for (const key of placed) for (const p of LAYER[key]) PT[p] = LV[levelOf(key)];
  // 놀이 중에도 동작 하나하나마다 세계가 조금씩 자란다
  if (activeToy) for (const p of LAYER[activeToy.tok.el.key]) PT[p] = Math.max(PT[p], LV[1] * activeToy.prog);
  PT.particles = Math.max(PT.particles * 0.85, placed.length * 0.04);
  PT.glow = finale ? 1 : 0;
  meteorRate = LV[levelOf('star')];
}

// ───────────────────────── 상태 ─────────────────────────
let state = 'title'; // title → play → finale → free
let paused = false;
const tokens = S.tokens;
let heightOff = 0;
const tokenPos = (t) => t.home.clone().add(new V3(0, heightOff, 0));

// 충격 고리 풀
const rings = [];
for (let i = 0; i < 12; i++) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 64), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2;
  m.visible = false;
  scene.add(m);
  rings.push({ m, t: 1, dur: 1, size: 1 });
}
let ringIdx = 0;
function shockRing(pos, color, size, dur = 0.8) {
  const r = rings[ringIdx++ % rings.length];
  r.m.position.copy(pos);
  r.m.material.color.set(color);
  r.t = 0; r.dur = dur; r.size = size;
  r.m.visible = true;
}

// 트윈/지연 실행 (일시정지에 따라 멈춘다)
const tweens = [];
const tween = (dur, fn, done) => tweens.push({ t: 0, dur, fn, done });
const after = (sec, fn) => tweens.push({ t: 0, dur: sec, fn: () => {}, done: fn });

// 안내 글
let cardOp = 0, cardTarget = 0, cardHideAt = 0;
function say(title, sub, hold = 0) {
  S.drawCard(title, sub);
  cardTarget = 1;
  cardHideAt = hold > 0 ? elapsed + hold : 0;
}

// ───────────────────────── 물건 고르기 → 그릇에 넣기 ─────────────────────────
const bez = (a, c, b, t) => a.clone().multiplyScalar((1 - t) * (1 - t)).addScaledVector(c, 2 * (1 - t) * t).addScaledVector(b, t * t);
function pick(tok, src) {
  if (tok.state !== 'free' || state !== 'play' || activeToy) return;
  tok.state = 'flying';
  tok.t = 0;
  tok.from = tok.g.position.clone();
  tok.to = S.bowlCenter();
  tok.ctrl = tok.from.clone().lerp(tok.to, 0.5).add(new V3(0, 0.32, 0));
  audio.glass(tok.from, 1046.5 * Math.pow(2, tok.idx / 12), 0.6);
  audio.haptic(src?.inputSource, 0.35, 40);
  sparks.burst(tok.from, { count: 40, color: tok.col, speed: 0.6, up: 0.3, life: 0.7, size: 0.008, gravity: -0.4, drag: 2, hemi: false });
  S.showLabel(null);
}

// 그릇 속에서 맴도는 위치
function bowlOrbitPos(k, n, t) {
  const a = (k / Math.max(1, n)) * Math.PI * 2 + t * 0.4;
  return S.bowlCenter().add(new V3(Math.cos(a) * 0.11, 0.035 + 0.012 * Math.sin(t * 1.3 + k), Math.sin(a) * 0.11));
}

// ── 그릇에 닿으면 물건이 깨어나 장난감이 된다 ──
function startToy(tok) {
  tok.state = 'toy';
  tok.g.visible = false;
  const center = S.bowlCenter().add(new V3(0, 0.21, 0));
  const vr = renderer.xr.isPresenting;
  activeToy = { tok, prog: 0, toy: null };
  activeToy.toy = makeToy(tok.el.key, {
    scene, center, color: tok.el.color, audio, sparks, glowTex: GLOW_TEX, bubbleMat: S.bubbleMat, speed: Math.sqrt(FAST),
    progress: (v) => { if (activeToy && activeToy.tok === tok && Math.abs(v - activeToy.prog) > 1e-4) { activeToy.prog = v; retarget(); } },
    micro, fxFlash, spawnMeteor,
    haptic: (p, k, ms) => audio.haptic(p?.src?.inputSource, k, ms),
    done: () => toyDone(tok),
  });
  audio.glass(center, 1567.98, 0.7);
  audio.sparkleUp?.(center);
  sparks.burst(center, { count: 120, color: tok.col, speed: 1.2, up: 0.8, life: 1.0, size: 0.011, gravity: -1, drag: 1.4, jitterColor: 0.3, hemi: false });
  shockRing(S.bowlCenter(), tok.el.color, 0.4, 0.6);
  say(tok.el.name, TOY_HINT[tok.el.key][vr ? 1 : 0], 0);
}
function toyDone(tok) {
  const T = activeToy.toy;
  exitingToys.push(T);
  activeToy = null;
  tok.g.visible = true;
  tok.g.position.copy(T.group.position);
  place(tok);
}

// 작은 동작 하나 → 주변 세계가 즉시 반응 (불꽃, 수면 물결, 화면 충격, 진동)
function micro(pos, color, k = 0.5) {
  sparks.burst(pos, { count: Math.round(30 + 70 * k), color, speed: 0.8 + k, up: 1, life: 1.1, size: 0.011, gravity: -1, drag: 1.3, jitterColor: 0.3 });
  shockRing(new V3(pos.x, S.bowlCenter().y - 0.01, pos.z), color, 0.25 + 0.35 * k, 0.55);
  if (k > 0.45) shockRing(new V3(0, 0.01, 0.15), color, 1.2 + 1.5 * k, 0.9);
  if (P.sea > 0.15 && Math.random() < 0.6) vista.addWave((Math.random() - 0.5) * 40, -15 - Math.random() * 50, (0.25 + 0.35 * k) * P.sea, color);
  fxShock(pos, 0.12 + 0.3 * k);
  fxShake(0.06 + 0.22 * k);
  fxFlash(0.03 + 0.05 * k);
}

const NOTE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.7, 1318.5];
function place(tok) {
  tok.state = 'in';
  const prev = tokens.filter((t) => t.state === 'in' && t !== tok);
  const before = new Map(prev.map((t) => [t, levelOf(t.el.key)]));
  placed.push(tok.el.key);
  const n = placed.length;
  const bc = S.bowlCenter();
  retarget();

  // ── 들어가는 순간: 그릇이 빛나고, 빛의 고리가 세계 끝까지 번진다 ──
  audio.glass(bc, NOTE[n - 1], 1);
  audio.glass(bc, NOTE[n - 1] * 1.5, 0.5);
  audio.swell(bc);
  sparks.burst(bc.clone().add(new V3(0, 0.03, 0)), { count: 140, color: tok.col, speed: 1.3, up: 1.8, life: 1.4, size: 0.012, gravity: -1.6, drag: 1.1, jitterColor: 0.5 });
  shockRing(bc.clone().setY(bc.y - 0.01), tok.el.color, 0.35, 0.6);
  shockRing(new V3(0, 0.01, 0.15), tok.el.color, 1.9, 1.1);
  fxShock(bc, 0.45);
  fxFlash(0.12);
  vista.addWave(0, ALTAR_Z, 1.0 + n * 0.08, tok.el.color);
  S.runes[n - 1].material.color.set(tok.el.color).multiplyScalar(1.6);
  say(tok.el.name, tok.el.desc, 4.5);

  // ── 물건마다의 한 방 ──
  const k = tok.el.key;
  if (k === 'water') { seaGrowing = true; audio.riser(1.2); after(1.0, () => { audio.thud(new V3(0, 0, -3)); fxShake(0.25); }); }
  if (k === 'seed') { after(0.6, () => { audio.thud(new V3(0, 0, -30)); fxShake(0.4); }); after(1.4, () => audio.thud(new V3(20, 0, -30))); }
  if (k === 'ember') { fxFlash(0.3); audio.fanfare(bc); }
  if (k === 'wind') audio.riser(1.6);
  if (k === 'firefly') { for (let i = 0; i < 5; i++) after(i * 0.12, () => sparks.burst(bc, { count: 70, color: '#d8ff6a', speed: 2.5, up: 6, life: 3.5, size: 0.03, gravity: -0.3, drag: 0.5 })); }
  if (k === 'chime') { audio.fanfare(bc); for (let i = 0; i < 5; i++) after(0.25 + i * 0.14, () => audio.glass(bc, NOTE[i + 2], 0.7)); }
  if (k === 'star') { for (let i = 0; i < 14; i++) after(i * 0.18, spawnMeteor); }
  if (k === 'bubble') { for (let i = 0; i < 8; i++) after(0.2 + i * 0.15, () => audio.pop(bc.clone().add(new V3((Math.random() - 0.5) * 4, 2, -2)), 0.02 + Math.random() * 0.06)); }

  // ── 먼저 넣은 것들이 차례로 레벨업 (그로우 장르의 맛) ──
  let q = 0;
  prev.forEach((t) => {
    const L = levelOf(t.el.key);
    if (L <= before.get(t)) return; // 이미 최고 단계
    after(0.7 + q++ * 0.28, () => levelUp(t, L));
  });

  if (n === ELEMENTS.length) after(3.2 + q * 0.28, startFinale);
}

function levelUp(t, L) {
  const p = t.g.position.clone();
  t.pulse = 1;
  audio.glass(p, NOTE[Math.min(7, L + 2)], 0.55);
  sparks.burst(p, { count: 30 + L * 10, color: t.col, speed: 0.7, up: 1.2, life: 1.0, size: 0.01, gravity: -1.2, drag: 1.4 });
  shockRing(p.clone().setY(p.y - 0.02), t.el.color, 0.12 + L * 0.03, 0.5);
  const ri = placed.indexOf(t.el.key);
  if (ri >= 0) S.runes[ri].material.color.set(t.el.color).multiplyScalar(1.2 + L * 0.35);
  if (P.sea > 0.15) vista.addWave((Math.random() - 0.5) * 60, -40 - Math.random() * 60, 0.4, t.el.color);
}

// ── 여덟 번째: 모든 것이 피어난다 ──
let padStop = null;
function startFinale() {
  state = 'finale';
  say('모든 것이 자랐습니다', '', 0);
  const dur = 2.4 / Math.sqrt(FAST);
  audio.riser(dur);
  const bc = S.bowlCenter();
  tween(dur, (k) => { S.bowl.light.intensity = 2 + k * 6; FU.uShockAmp.value = Math.max(FU.uShockAmp.value, k * 0.15); }, () => {
    finale = true;
    retarget();
    audio.boom();
    fxFlash(0.65);
    fxShock(bc, 1.2);
    fxShake(1);
    padStop = audio.pad();
    sparks.burst(bc, { count: 700, color: '#fff0d0', speed: 4, up: 7, life: 3.5, size: 0.04, gravity: -1.5, drag: 0.5, jitterColor: 0.8, hemi: false });
    ELEMENTS.forEach((el, i) => after(0.15 * i, () => {
      vista.addWave(Math.cos(i) * 4, ALTAR_Z + Math.sin(i) * 4, 1.4, el.color);
      shockRing(new V3(0, 0.01, 0.15), el.color, 3 + i, 1.4);
    }));
    for (const c of controllers) audio.haptic(c.userData.inputSource, 1, 400);
    tokens.forEach((t, i) => after(0.5 + i * 0.12, () => levelUp(t, 4)));
    after(4, () => {
      state = 'free';
      freePlay = true;
      say('새벽을 키우는 법', renderer.xr.isPresenting ? '어디든 가리키고 트리거를 당겨 물결을 일으켜 보세요.' : '어디든 클릭해 물결을 일으켜 보세요.', 9);
    });
  });
}

// ───────────────────────── 빛의 물결 (어디든 누르기) ─────────────────────────
const _plane = new THREE.Plane(new V3(0, 1, 0), 0.09);
function emitWave(ray, src) {
  const p = new V3();
  let ok = ray.direction.y < -0.03 && ray.intersectPlane(_plane, p);
  if (ok && Math.hypot(p.x, p.z) < 2.2) ok = false;
  if (!ok) {
    const h = new V3(ray.direction.x, 0, ray.direction.z);
    if (h.lengthSq() < 1e-4) h.set(0, 0, -1);
    p.copy(ray.origin).addScaledVector(h.normalize(), 18);
  }
  const wc = vista.addWave(p.x, p.z, 1);
  fxShock(p, 0.55);
  fxShake(0.15);
  const near = new V3(p.x, 1, p.z).sub(ray.origin).setY(0).normalize().multiplyScalar(2.5).add(ray.origin);
  audio.swell(near);
  sparks.burst(new V3(p.x, 0, p.z), { count: 160, color: wc, speed: 3.5, up: 7, life: 3.0, size: 0.12, gravity: -4, drag: 0.4, spread: 1.5 });
  sparks.burst(new V3(p.x, 0.1, p.z), { count: 70, color: '#ffe6c0', speed: 8, up: 0.5, life: 1.4, size: 0.07, gravity: -0.5, drag: 1.6 });
  audio.haptic(src?.inputSource, 0.5, 120);
}

// ───────────────────────── 유성 ─────────────────────────
const meteors = [];
let meteorT = 2;
function spawnMeteor() {
  const a = Math.random() * Math.PI * 2;
  const p = new V3(Math.cos(a) * 700, 250 + Math.random() * 350, Math.sin(a) * 700);
  const v = new V3(-Math.sin(a), -0.35 - Math.random() * 0.3, Math.cos(a)).multiplyScalar(260 + Math.random() * 200);
  if (Math.random() < 0.5) { v.x *= -1; v.z *= -1; }
  meteors.push({ p, v, life: 1.1 + Math.random() * 0.8 });
}
function updateMeteors(dt) {
  if (meteorRate > 0.05) {
    meteorT -= dt;
    if (meteorT < 0) { meteorT = (0.8 + Math.random() * 2.5) / meteorRate; spawnMeteor(); }
  }
  for (let i = meteors.length - 1; i >= 0; i--) {
    const m = meteors[i];
    m.life -= dt;
    m.p.addScaledVector(m.v, dt);
    sparks.burst(m.p, { count: 4, color: '#d8e6ff', speed: 4, up: 0, life: 0.7, size: 3.2, gravity: 0, drag: 2, hemi: false });
    if (m.life <= 0 || m.p.y < 20) meteors.splice(i, 1);
  }
}

// ───────────────────────── 입력 ─────────────────────────
const raycaster = new THREE.Raycaster();
const freeHits = () => (activeToy ? [] : tokens.filter((t) => t.state === 'free').map((t) => t.hit));
function tokenOf(obj) { return tokens.find((t) => t.hit === obj); }
function handleSelect(src) {
  if (paused || state === 'title' || activeToy) return;
  if (state === 'play') {
    const h = raycaster.intersectObjects(freeHits(), false);
    if (h.length) { pick(tokenOf(h[0].object), src); return; }
  }
  if (freePlay || (state === 'play' && P.sea > 0.3)) emitWave(raycaster.ray, src);
}

const ndc = new THREE.Vector2();
let down = null;
let pcPressed = false, pcDownEdge = false;
const keys = {};
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (renderer.xr.isPresenting) return;
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  // 장난감 위에서 누르면 시점을 돌리지 않고 놀이 입력으로 쓴다
  const onToy = !!activeToy && rayNear({ ray: raycaster.ray }, activeToy.toy.group.position, 0.45);
  down = { x: e.clientX, y: e.clientY, moved: false, yaw, pitch, toy: onToy };
  pcPressed = true;
  pcDownEdge = true;
  renderer.domElement.setPointerCapture(e.pointerId);
});
renderer.domElement.addEventListener('pointermove', (e) => {
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  if (!down) return;
  const dx = e.clientX - down.x, dy = e.clientY - down.y;
  if (!down.moved && Math.hypot(dx, dy) > 6) down.moved = true;
  if (down.moved && !down.toy) {
    yaw = down.yaw + dx * 0.0045;
    pitch = clamp(down.pitch + dy * 0.0045, -1.35, 1.35);
  }
});
renderer.domElement.addEventListener('pointerup', (e) => {
  pcPressed = false;
  if (!down) return;
  const wasClick = !down.moved;
  down = null;
  if (wasClick) {
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    handleSelect({ controller: null });
  }
});
addEventListener('keydown', (e) => {
  keys[e.key.toLowerCase()] = true;
  if (e.key === 'Escape' && state !== 'title') togglePause(true);
});
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

// VR 컨트롤러: 가리키고 트리거, 또는 손끝으로 직접 건드리기
const controllers = [];
const _m4 = new THREE.Matrix4();
for (let i = 0; i < 2; i++) {
  const c = renderer.xr.getController(i);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new V3(), new V3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: '#cfd8ff', transparent: true, opacity: 0.55 }));
  line.scale.z = 2;
  const tip = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_TEX, color: '#cfe0ff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  tip.scale.setScalar(0.04);
  c.add(line, tip);
  c.userData.line = line;
  c.addEventListener('connected', (e) => { c.userData.inputSource = e.data; });
  c.addEventListener('disconnected', () => { c.userData.inputSource = null; });
  const onSel = () => {
    _m4.identity().extractRotation(c.matrixWorld);
    raycaster.ray.origin.setFromMatrixPosition(c.matrixWorld);
    raycaster.ray.direction.set(0, 0, -1).applyMatrix4(_m4);
    handleSelect({ controller: c, inputSource: c.userData.inputSource });
  };
  const press = (on) => () => { c.userData.pressed = on; if (on) c.userData.downEdge = true; };
  c.addEventListener('selectstart', onSel);
  c.addEventListener('squeezestart', onSel);
  c.addEventListener('selectstart', press(true));
  c.addEventListener('squeezestart', press(true));
  c.addEventListener('selectend', press(false));
  c.addEventListener('squeezeend', press(false));
  rig.add(c);
  controllers.push(c);
}

let hovered = null;
function setHover(tok) {
  if (hovered === tok) return;
  hovered = tok;
  S.showLabel(tok);
  if (tok) audio.glass(tok.g.position, 2093, 0.08);
  renderer.domElement.style.cursor = tok ? 'pointer' : 'grab';
}

// ───────────────────────── 메인 루프 ─────────────────────────
const clock = new THREE.Clock();
const _tmp = new V3();
const _col = new THREE.Color();
const MOON = new THREE.Color('#8ea0ff'), SUNC = new THREE.Color('#ff9a52');
const HEMI_N = new THREE.Color('#3a4680'), HEMI_D = new THREE.Color('#7a5aa0');
const MOON_DIR = new V3(-2, 6, -4).normalize();
let lastRev = -1;

function viewCam() { return renderer.xr.isPresenting ? renderer.xr.getCamera() : camera; }
function focalPx() {
  if (renderer.xr.isPresenting) return 1100;
  return (renderer.domElement.height / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
}

function update(dt) {
  elapsed += dt;
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    tw.t += dt;
    const k = Math.min(1, tw.t / tw.dur);
    tw.fn(k);
    if (k >= 1) { tweens.splice(i, 1); tw.done?.(); }
  }
  if (!renderer.xr.isPresenting) {
    if (keys['arrowleft'] || keys['a']) yaw += 1.6 * dt;
    if (keys['arrowright'] || keys['d']) yaw -= 1.6 * dt;
    if (keys['arrowup'] || keys['w']) pitch = clamp(pitch + 1.2 * dt, -1.35, 1.35);
    if (keys['arrowdown'] || keys['s']) pitch = clamp(pitch - 1.2 * dt, -1.35, 1.35);
    applyPcCamera();
  }

  // 세계의 층들이 목표를 향해 자란다
  const sp = Math.sqrt(FAST);
  for (const k of Object.keys(RATE)) P[k] += (PT[k] - P[k]) * (1 - Math.exp(-RATE[k] * sp * dt));
  if (seaGrowing) { P.seaR = Math.min(1700, P.seaR + dt * sp * (40 + P.seaR * 0.9)); if (P.seaR >= 1700) seaGrowing = false; }
  vista.apply(P, elapsed);
  vista.update(elapsed, viewCam().getWorldPosition(_tmp), focalPx());

  // 빛: 달빛 → 노을빛
  const day = P.day;
  const L = S.lights;
  L.hemi.color.copy(HEMI_N).lerp(HEMI_D, day);
  L.hemi.intensity = 0.45 + 0.4 * day;
  L.sun.color.copy(MOON).lerp(SUNC, day);
  L.sun.intensity = 0.55 + 2.4 * day;
  _tmp.copy(MOON_DIR).lerp(vista.sunDir, smooth(0.2, 0.7, day)).normalize();
  L.sun.position.copy(_tmp).multiplyScalar(8);
  scene.environmentIntensity = 0.18 + 0.3 * day;
  bloom.strength = 0.55 - 0.25 * day + 0.06 * P.glow;
  bloom.threshold = 0.92 + 0.13 * day;
  const rev = Math.round((0.3 + 0.7 * placed.length / 8) * 20) / 20;
  if (audio.ready && rev !== lastRev) { lastRev = rev; audio.setReverb(0.4, rev); }

  // 그릇: 넣은 것들의 색이 섞여 빛난다
  const n = placed.length;
  if (n) {
    _col.setRGB(0, 0, 0);
    for (const key of placed) _col.add(new THREE.Color(ELEMENTS.find((e) => e.key === key).color));
    _col.multiplyScalar(1 / n);
    S.bowl.liquidMat.color.copy(_col).multiplyScalar(0.6 + 0.25 * n);
    S.bowl.glow.material.color.copy(_col);
    S.bowl.glow.material.opacity = Math.min(0.5, 0.15 + 0.05 * n) * (1 - 0.5 * day) * (0.85 + 0.15 * Math.sin(elapsed * 2));
    if (state !== 'finale') { S.bowl.light.color.copy(_col); S.bowl.light.intensity = 0.5 + 0.2 * n; }
  }

  // 물건들: 둥실둥실, 고르면 날아가 그릇 속을 맴돈다
  const inBowl = tokens.filter((t) => t.state === 'in');
  for (const t of tokens) {
    t.pulse = (t.pulse || 0) * Math.exp(-dt * 3);
    t.body.rotation.y += dt * (0.6 + t.pulse * 8);
    if (t.el.key === 'firefly') t.body.children.forEach((d, i) => d.position.set(Math.cos(elapsed * 2 + i * 1.57) * 0.02, Math.sin(elapsed * 3 + i) * 0.012, Math.sin(elapsed * 2 + i * 1.57) * 0.02));
    if (t.state === 'free') {
      const hp = tokenPos(t);
      t.g.position.set(hp.x, hp.y + Math.sin(elapsed * 1.3 + t.seed) * 0.012, hp.z);
      const s = (activeToy ? 0.7 : hovered === t ? 1.35 : 1) + t.pulse * 0.3;
      t.g.scale.setScalar(THREE.MathUtils.lerp(t.g.scale.x, s, 1 - Math.exp(-dt * 12)));
      t.glow.material.opacity = activeToy ? 0.12 : 0.4 + 0.2 * Math.sin(elapsed * 2.2 + t.seed) + (hovered === t ? 0.35 : 0);
    } else if (t.state === 'flying') {
      t.t += dt * sp;
      const k = Math.min(1, t.t / 0.85);
      const e = k * k * (3 - 2 * k);
      t.g.position.copy(bez(t.from, t.ctrl, t.to, e));
      t.body.rotation.x += dt * 9;
      sparks.burst(t.g.position, { count: 3, color: t.col, speed: 0.08, life: 0.6, size: 0.008, gravity: 0, drag: 1 });
      if (k >= 1) startToy(t);
    } else if (t.state === 'in') {
      const L2 = levelOf(t.el.key);
      const target = bowlOrbitPos(inBowl.indexOf(t), inBowl.length, elapsed);
      t.g.position.lerp(target, 1 - Math.exp(-dt * 6));
      t.g.scale.setScalar(0.75 + 0.08 * L2 + t.pulse * 0.6);
      t.glow.scale.setScalar(0.1 + 0.035 * L2 + t.pulse * 0.2);
      t.glow.material.opacity = 0.5 + 0.1 * L2;
    }
  }
  S.bubbleMat.uniforms.uTime.value = elapsed;

  // 장난감 놀이
  if (activeToy || exitingToys.length) {
    const ptrs = [];
    if (renderer.xr.isPresenting) {
      controllers.forEach((c, i) => {
        if (!c.userData.inputSource) return;
        _m4.identity().extractRotation(c.matrixWorld);
        const ray = new THREE.Ray(new V3().setFromMatrixPosition(c.matrixWorld), new V3(0, 0, -1).applyMatrix4(_m4));
        ptrs.push({ id: 'c' + i, ray, pos: ray.origin.clone(), pressed: !!c.userData.pressed, down: !!c.userData.downEdge, src: { inputSource: c.userData.inputSource } });
        c.userData.downEdge = false;
      });
    } else {
      raycaster.setFromCamera(ndc, camera);
      ptrs.push({ id: 'pc', ray: raycaster.ray.clone(), pos: null, pressed: pcPressed, down: pcDownEdge, src: null });
    }
    if (activeToy) activeToy.toy.update(dt, ptrs);
    for (let i = exitingToys.length - 1; i >= 0; i--) if (!exitingToys[i].update(dt, ptrs)) exitingToys.splice(i, 1);
    if (activeToy?.tok.el.key === 'water') P.seaR = Math.max(P.seaR, P.seaR + (20 + 380 * activeToy.prog * activeToy.prog - P.seaR) * (1 - Math.exp(-dt * 3)));
  }
  pcDownEdge = false;
  for (const c of controllers) c.userData.downEdge = false;

  // 안내 글
  if (cardHideAt && elapsed > cardHideAt) { cardTarget = 0; cardHideAt = 0; }
  cardOp += (cardTarget - cardOp) * (1 - Math.exp(-dt * 4));
  S.card.material.opacity = cardOp;
  S.card.visible = cardOp > 0.01;
  S.card.position.y = ALTAR_TOP + heightOff + 0.66 + Math.sin(elapsed) * 0.008;
  S.card.lookAt(viewCam().getWorldPosition(_tmp));

  // 충격 고리
  for (const r of rings) {
    if (!r.m.visible) continue;
    r.t += dt;
    const k = Math.min(1, r.t / r.dur);
    r.m.scale.setScalar(0.01 + r.size * (1 - Math.pow(1 - k, 3)));
    r.m.material.opacity = (1 - k) * 0.95;
    if (k >= 1) r.m.visible = false;
  }

  updateMeteors(dt);
  sparks.update(dt, focalPx());
  updatePost(dt, day);
  if (audio.ready) audio.updateListener(viewCam().matrixWorld);

  // 호버 + 손끝 터치
  if (renderer.xr.isPresenting) {
    let best = null;
    for (const c of controllers) {
      _m4.identity().extractRotation(c.matrixWorld);
      raycaster.ray.origin.setFromMatrixPosition(c.matrixWorld);
      raycaster.ray.direction.set(0, 0, -1).applyMatrix4(_m4);
      const hits = state === 'play' ? raycaster.intersectObjects(freeHits(), false) : [];
      c.userData.line.scale.z = hits.length ? hits[0].distance : activeToy ? 0.9 : 3;
      if (hits.length && !best) best = tokenOf(hits[0].object);
      const gp = c.userData.inputSource?.gamepad;
      if (gp && gp.buttons[5]?.pressed) { togglePause(true); break; }
      if (state === 'play' && !activeToy && c.userData.inputSource) {
        const hp = new V3().setFromMatrixPosition(c.matrixWorld);
        for (const t of tokens) if (t.state === 'free' && hp.distanceTo(t.g.position) < 0.06) pick(t, { controller: c, inputSource: c.userData.inputSource });
      }
    }
    setHover(best);
  } else if (!down && state === 'play' && !activeToy) {
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(freeHits(), false);
    setHover(hits.length ? tokenOf(hits[0].object) : null);
  } else if (state !== 'play' || activeToy) setHover(null);
}

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (!paused) update(dt);
  if (renderer.xr.isPresenting) renderer.render(scene, camera);
  else composer.render();
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
});

// ───────────────────────── 시작 / VR / 멈춤 ─────────────────────────
let vrSupported = false;
if (navigator.xr) {
  navigator.xr.isSessionSupported('immersive-vr').then((ok) => {
    vrSupported = ok;
    if (ok) { $('btnVR').classList.remove('hidden'); $('btnVR2').classList.remove('hidden'); }
  }).catch(() => {});
}

async function begin(vr) {
  $('title').classList.add('hidden');
  await audio.start();
  audio.ambience(false, 0.05);
  audio.setReverb(0.4, 0.3, true);
  if (vr) await enterVR();
  if (state === 'title') {
    state = 'play';
    after(0.8, () => !activeToy && say('하나를 골라 그릇에 넣어 보세요', renderer.xr.isPresenting ? '가리키고 트리거를 당기거나, 손으로 직접 건드리세요.' : '물건을 클릭하세요. 드래그하면 둘러볼 수 있어요.', 0));
    // 물건들이 하나씩 반짝이며 인사한다
    tokens.forEach((t, i) => after(0.4 + i * 0.12, () => { t.pulse = 1; audio.glass(t.g.position, NOTE[i], 0.25); }));
    if (!renderer.xr.isPresenting) { $('hint').style.opacity = 1; setTimeout(() => ($('hint').style.opacity = 0), 12000); }
  }
}

let xrSession = null;
async function enterVR() {
  if (!navigator.xr) return;
  try {
    const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
    xrSession = session;
    await renderer.xr.setSession(session);
    session.addEventListener('end', onVREnd);
    // 제단 높이를 앉은 눈높이에 맞춘다
    setTimeout(() => {
      const eye = new V3().setFromMatrixPosition(renderer.xr.getCamera().matrixWorld);
      if (eye.y > 0.5) {
        heightOff = clamp(eye.y - 0.45 - ALTAR_TOP, -0.35, 0.4);
        S.altar.position.y = heightOff;
      }
    }, 1200);
  } catch (err) {
    console.warn('VR 시작 실패', err);
  }
}
function onVREnd() {
  xrSession = null;
  heightOff = 0;
  S.altar.position.y = 0;
  applyPcCamera();
  togglePause(true);
}
function togglePause(on) {
  if (on && xrSession) { xrSession.end(); return; }
  paused = on;
  $('pause').classList.toggle('hidden', !on);
  if (on) audio.suspend(); else audio.resume();
}

$('btnPC').addEventListener('click', () => begin(false));
$('btnVR').addEventListener('click', () => begin(true));
$('btnResume').addEventListener('click', () => togglePause(false));
$('btnVR2').addEventListener('click', async () => { togglePause(false); await enterVR(); });
$('btnRestart').addEventListener('click', () => location.reload());

loadFonts().then(() => {
  $('loading').textContent = vrSupported ? 'VR 기기가 감지되었습니다.' : 'PC에서는 마우스로, VR 기기에서는 컨트롤러로 체험합니다.';
});

// 테스트용 핸들
window.__cr = {
  get state() { return state; },
  get placed() { return [...placed]; },
  P, PT, fx: { FU, bloom, vista },
  begin,
  setView(yDeg, pDeg = -18) { yaw = THREE.MathUtils.degToRad(yDeg); pitch = THREE.MathUtils.degToRad(pDeg); applyPcCamera(); },
  get toy() { return activeToy ? { key: activeToy.tok.el.key, prog: activeToy.prog } : null; },
  finishToy() { activeToy?.toy.finish(); },
  async playAll(delay = 3500) { for (const e of ELEMENTS) { this.put(e.key); await new Promise((r) => setTimeout(r, 1200)); this.finishToy(); await new Promise((r) => setTimeout(r, delay)); } },
  put(key) { const t = tokens.find((x) => x.el.key === key && x.state === 'free'); if (t) pick(t, null); return !!t; },
  waveAt(nx = 0, ny = -0.2) { raycaster.setFromCamera(new THREE.Vector2(nx, ny), camera); emitWave(raycaster.ray, null); },
};
