// 보정실 (The Calibration Room) — 문헌 기반 VR 인터랙티브 익스페리먼트
// 흐름(통과의례: van Gennep 1909 / Turner 1969):
//   분리(블록 끼우기) → 전이(방이 몰래 8번 바뀜) → 리미널(레버, 거대 공간) → 재통합(예측 → 가리키기 → 공개) → 귀환
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { buildWorld, kelvinColor, HALF, CEIL0, BENCH_TOP, BENCH_Z } from './world.js';
import { AudioEngine } from './audio.js';
import { buildVista } from './vista.js';
import { Sparks, FinalShader } from './fx.js';
import { buildShatter } from './shatter.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadFonts, makePinSprite, makeDot, CAT_COLOR } from './ui.js';

const qs = new URLSearchParams(location.search);
const FAST = qs.has('fast') ? 5 : 1; // 테스트용 빠른 진행
const SUBJECT = String(1000 + Math.floor(Math.random() * 9000));
const V3 = THREE.Vector3;
const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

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
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const BG_ROOM = new THREE.Color('#1b1712');
const HAZE = new THREE.Color('#efe7d9');
const HEMI_GROUND = new THREE.Color('#8a7560');
scene.background = BG_ROOM.clone();

const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.03, 4000);
camera.rotation.order = 'YXZ';
const rig = new THREE.Group();
rig.position.set(0, 0, 0.15);
rig.add(camera);
scene.add(rig);
const PC_EYE = 1.2; // 앉은 눈높이 (앉아서 하기 권장: Lishman & Lee 1973)
let yaw = 0, pitch = -0.5;
let shakeAmp = 0;
function applyPcCamera() {
  camera.position.set(0, PC_EYE, 0);
  const sh = shakeAmp * 0.02;
  camera.rotation.set(pitch + (Math.random() - 0.5) * sh, yaw + (Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh * 0.5);
}
applyPcCamera();

const W = buildWorld(scene);
const vista = buildVista(scene);
// 은은한 반사광: 황동·래커·유리에 깊이를 준다
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;
const sparks = new Sparks(scene, 3500);
const shatter = buildShatter(scene, W, vista.sunDir);

// 블룸: PC에서는 진짜 후처리. WebXR에서는 three.js 후처리가 동작하지 않아 장면 자체의 글로(가산 혼합 셰이더)로 대신한다
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.32, 0.6, 1.05);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const finalPass = new ShaderPass(FinalShader);
composer.addPass(finalPass);
const FU = finalPass.uniforms;
function fxFlash(a) { FU.uFlash.value = Math.max(FU.uFlash.value, a); }
function fxShake(a) { shakeAmp = Math.max(shakeAmp, a); }
const _sp = new THREE.Vector3();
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
  _sp.copy(camera.getWorldPosition(new THREE.Vector3())).addScaledVector(vista.sunDir, 1000).project(camera);
  const inFront = _sp.z < 1;
  FU.uSun.value.set(_sp.x * 0.5 + 0.5, _sp.y * 0.5 + 0.5);
  const edge = Math.max(Math.abs(_sp.x), Math.abs(_sp.y));
  FU.uSunOn.value = inFront ? day * (1 - THREE.MathUtils.smoothstep(edge, 1.1, 1.8)) : 0;
  FU.uCA.value = 0.002 + 0.003 * day;
  FU.uVig.value = 0.3 + 0.15 * day;
}
const audio = new AudioEngine();

// ───────────────────────── 상태 ─────────────────────────
let state = 'consent';
let stateT = 0;
let elapsed = 0;
let paused = false;
let placed = 0;
let held = null;
let heldSrc = null;
let prediction = 2;
let pointMsg = '가리키지 않음';
let pointMarker = null;
let padStop = null;
let firstPickDone = false;
const tweens = [];
const interactive = new Set();
const snap = {}; // 레버 직전 값 기록

function setState(s) { state = s; stateT = 0; }
function tween(dur, fn, done) { tweens.push({ t: 0, dur: dur, fn, done }); }
function after(sec, fn) { tweens.push({ t: 0, dur: sec, fn: () => {}, done: fn }); }

// ── 점진적 변화 4개: 천장, 색온도, 그림자 방향, 잔향 ──
// Simons, Franconeri & Reimer (2000): 교란 없이 서서히 바뀌면 놓친다
// Fairchild & Reniff (1995): 색 적응보다 느리게 → 분 단위
const G = { ceil: { v: 0, t: 0 }, color: { v: 0, t: 0 }, shadow: { v: 0, t: 0 }, reverb: { v: 0, t: 0 } };
let gRate = FAST / 110;
const ceilOf = (v) => CEIL0 + 0.65 * v;
const kelvinOf = (v) => 3000 + 2400 * v;
const azDegOf = (v) => 25 + 105 * v; // Ostrovsky et al. (2005): 조명 방향 불일치에 둔감 → 크게 돌려도 된다

// ── 시야 밖 변화 4개: 선반 물건, 벽시계, 창밖, 문 ──
// Suma et al. (2011): VR에서 시야 밖 구조 변화는 대부분 알아채지 못한다
// Itti & Baldi (2009): 시야 안의 갑작스러운 변화는 주의를 끈다 → 반드시 시야 밖에서만
const OFF = {
  shelf: { pending: false, done: false, out: 0, pts: [] },
  clock: { pending: false, done: false, out: 0, pts: [] },
  window: { pending: false, done: false, out: 0, pts: [] },
  door: { pending: false, done: false, out: 0, pts: [] },
};
let clockOn = true;

function setShelf(on, anim = false) {
  for (const e of W.shelf.extra) {
    if (on) {
      e.visible = true;
      if (anim) { e.scale.setScalar(0.001); tween(0.6, (k) => e.scale.setScalar(Math.max(0.001, easeIO(k)))); }
      else e.scale.setScalar(1);
    } else if (anim) {
      tween(0.6, (k) => e.scale.setScalar(Math.max(0.001, 1 - easeIO(k))), () => { e.visible = false; e.scale.setScalar(1); });
    } else e.visible = false;
  }
}
function setClock(on, anim = false) {
  // on = 바뀐 상태 = 시계 없음
  const g = W.clock.group;
  if (on) {
    if (anim) tween(0.6, (k) => g.scale.setScalar(Math.max(0.001, 1 - easeIO(k))), () => { g.visible = false; g.scale.setScalar(1); });
    else g.visible = false;
    clockOn = false;
  } else {
    g.visible = true;
    if (anim) { g.scale.setScalar(0.001); tween(0.6, (k) => g.scale.setScalar(Math.max(0.001, easeIO(k)))); }
    clockOn = true;
  }
}
function setWindow(on, anim = false) {
  const m = W.window.glass.material;
  const tex = on ? W.window.texB : W.window.texA;
  if (!anim) { m.map = tex; m.needsUpdate = true; return; }
  let swapped = false;
  tween(0.9, (k) => {
    const b = k < 0.5 ? 1 - k * 1.6 : 0.2 + (k - 0.5) * 1.6;
    m.color.setScalar(b);
    if (k >= 0.5 && !swapped) { swapped = true; m.map = tex; m.needsUpdate = true; }
  }, () => m.color.setScalar(1));
}
function setDoor(on, anim = false) {
  const g = W.door.group;
  const to = on ? W.door.xNew : W.door.xOld;
  if (!anim) { g.position.x = to; return; }
  const from = g.position.x;
  tween(1.6, (k) => { g.position.x = lerp(from, to, easeIO(k)); });
}
const OFF_SET = { shelf: setShelf, clock: setClock, window: setWindow, door: setDoor };

// 시야 판정용 표본점 (바뀌기 전/후 위치 모두)
function boxPoints(obj) {
  const b = new THREE.Box3().setFromObject(obj);
  const pts = [];
  for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) pts.push(new V3(x, y, z));
  pts.push(b.getCenter(new V3()));
  return pts;
}
function computeViewPoints() {
  W.layoutRoom(HALF, CEIL0, 1);
  scene.updateMatrixWorld(true);
  OFF.shelf.pts = boxPoints(W.shelf.group);
  OFF.clock.pts = boxPoints(W.clock.group);
  OFF.window.pts = boxPoints(W.window.group);
  const dg = W.door.group;
  const hr = W.door.hinge.rotation.y;
  W.door.hinge.rotation.y = 0; // 닫힌 문 기준으로 잰다
  dg.updateMatrixWorld(true);
  const a = boxPoints(dg);
  dg.position.x = W.door.xNew;
  dg.updateMatrixWorld(true);
  const b = boxPoints(dg);
  dg.position.x = W.door.xOld;
  W.door.hinge.rotation.y = hr;
  dg.updateMatrixWorld(true);
  OFF.door.pts = [...a, ...b];
}

const _camPos = new V3(), _fwd = new V3(), _v = new V3();
function viewCam() { return renderer.xr.isPresenting ? renderer.xr.getCamera() : camera; }
function viewThreshold() {
  if (renderer.xr.isPresenting) return THREE.MathUtils.degToRad(74); // Quest 3 시야 + 여유
  const vf = THREE.MathUtils.degToRad(camera.fov);
  const diag = 2 * Math.atan(Math.tan(vf / 2) * Math.sqrt(1 + camera.aspect * camera.aspect));
  return diag / 2 + THREE.MathUtils.degToRad(8);
}
const _inv = new THREE.Matrix4();
function allOutOfView(pts) {
  if (!renderer.xr.isPresenting) {
    // PC: 실제 화면 사각형 + 15% 여유 밖이면 '안 보임'
    camera.updateMatrixWorld();
    _inv.copy(camera.matrixWorld).invert();
    const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.15;
    const th = tv * camera.aspect;
    for (const p of pts) {
      _v.copy(p).applyMatrix4(_inv);
      if (_v.z >= -0.01) continue; // 뒤쪽
      const d = -_v.z;
      if (Math.abs(_v.x / d) < th && Math.abs(_v.y / d) < tv) return false;
    }
    return true;
  }
  const c = viewCam();
  c.getWorldPosition(_camPos);
  c.getWorldDirection(_fwd);
  const cosT = Math.cos(viewThreshold());
  for (const p of pts) {
    _v.subVectors(p, _camPos).normalize();
    if (_v.dot(_fwd) > cosT) return false;
  }
  return true;
}

// ───────────────────────── 환경 적용 ─────────────────────────
const _col = new THREE.Color();
const WHITE = new THREE.Color('#ffffff');
const SUN_COL = new THREE.Color('#ff9a52');
const SKY_HEMI = new THREE.Color('#5a4a8a');
const SKY_GROUND = new THREE.Color('#7a3a4a');
let lastRev = -1, lastAwe = -1;

// 레버 안무 (초, 보통 속도). 정방향 = 열림, 역방향 = 닫힘
// Murch 2001 / 영화 편집: 철컥 → 암전(기대) → 틈새의 빛 → 개방 → 압도
const OT_END = 16;
let OT = 0, otDir = 0, otPrev = 0;
const ot = (a, b) => clamp((OT - a) / (b - a), 0, 1);
// 주변(좌·우·뒤)이 먼저 쓰러지고, 해가 있는 앞벽이 마지막에 천천히
const WALL_FALL = [['left', 2.4, 2.2], ['right', 2.8, 2.2], ['back', 3.3, 2.3], ['front', 5.0, 3.2]];
const WALL_OUT = { front: [0, -1], back: [0, 1], left: [-1, 0], right: [1, 0] };
let waveCount = 0;
const CEIL_BREAK = 2.2;
const WALL_IDX = { front: 0, back: 1, left: 2, right: 3 };

function applyEnvironment() {
  const ceilY = ceilOf(G.ceil.v);
  W.layoutRoom(HALF, ceilY, 1);

  const fwd = otDir > 0;
  const crossed = (t) => fwd && otPrev < t && OT >= t;

  // 암전 → 균열 속에서 빛이 번지고 상승음이 차오른다
  if (crossed(0.6)) audio.riser(1.6 / Math.sqrt(FAST));
  const crackGrow = smooth(0.6, 2.2, OT);
  const crackInt = smooth(0.6, 1.0, OT) * (1 + 0.8 * smooth(1.6, 2.2, OT)) * (1 - smooth(6, 8, OT));

  // 천장: 균열과 함께 살짝 들렸다가 → 굉음과 함께 산산조각
  const lift = 0.2 * smooth(0.6, 2.2, OT);
  W.ceiling.position.y = ceilY + lift;
  W.ceiling.rotation.z = 0;
  W.ceilMat.opacity = 1;
  W.ceilMat.depthWrite = true;
  W.ceiling.visible = OT < CEIL_BREAK;
  // 펜던트 등은 천장과 함께 사라지고 빛만 남는다
  W.lamp.group.traverse((o) => { if (o.isMesh || o.isLine) o.visible = OT < CEIL_BREAK; });
  shatter.setCracks(crackGrow, crackInt, ceilY, ceilY + lift);
  if (crossed(CEIL_BREAK)) {
    audio.boom();
    audio.shatter(new V3(0, ceilY, 0));
    fxFlash(0.4);
    fxShock(new V3(0, ceilY, -0.5), 1.0);
    fxShake(1);
    sparks.burst(new V3(0, ceilY, 0), { count: 300, color: '#ffc27a', speed: 5, up: 4, life: 2.5, size: 0.05, gravity: -2, drag: 0.6, spread: 3.6, hemi: false });
    for (const c of controllers) audio.haptic(c.userData.inputSource, 1, 300);
  }

  // 벽: 바깥으로 쓰러져 수면에 닿는 순간 수천 조각으로 부서져 하늘로
  const ages = [0, 0, 0, 0, Math.max(0, OT - CEIL_BREAK)];
  // 예비 동작: 균열이 번지는 동안 방이 숨을 들이쉬듯 안쪽으로 조여들고 점점 세게 떨린다
  const inhale = smooth(0.8, 2.2, OT);
  const trem = otDir !== 0 ? inhale * inhale : 0;
  W.ceiling.position.x = (Math.random() - 0.5) * 0.012 * trem;
  W.ceiling.position.y -= 0.05 * inhale * (1 - smooth(2.0, 2.2, OT));
  for (const [name, t0, dur] of WALL_FALL) {
    const k = ot(t0, t0 + dur);
    const pre = 0.045 * inhale * (1 - ot(t0 - 0.2, t0 + 0.35));
    W.walls[name].rotation.x = -(Math.PI / 2) * k * k + pre;
    W.walls[name].rotation.z = (Math.random() - 0.5) * 0.008 * trem * (1 - k);
    const land = t0 + dur;
    W.walls[name].visible = OT < land;
    ages[WALL_IDX[name]] = Math.max(0, OT - land);
    if (crossed(land)) {
      const [ox, oz] = WALL_OUT[name];
      const c = HALF + ceilY / 2;
      const col = vista.addWave(ox * c, oz * c, name === 'front' ? 1.3 : 0.8, name === 'front' ? '#ffcf7a' : null);
      audio.thud(new V3(ox * c, 0, oz * c));
      audio.shatter(new V3(ox * c, 0.5, oz * c));
      fxShock(new V3(ox * c, 0, oz * c), name === 'front' ? 0.9 : 0.5);
      if (name === 'front') { fxFlash(0.35); fxShake(0.6); audio.boom(); }
      const along = [oz, ox];
      for (let s2 = -3; s2 <= 3; s2++) {
        const q = new V3(ox * (HALF + ceilY / 2) + along[0] * s2 * 0.6, 0.05, oz * (HALF + ceilY / 2) + along[1] * s2 * 0.6);
        sparks.burst(q, { count: 40, color: col, speed: 3, up: 4, life: 2.6, size: 0.06, gravity: -2.5, drag: 0.7, spread: 1.2 });
      }
    }
  }
  shatter.setAges(ages, 0);
  vista.animate(OT);
  applyLevitation();

  // 빛: 방의 빛이 꺼지고(암전) → 바깥의 노을빛이 들어온다
  const roomK = 1 - smooth(0.05, 0.7, OT);
  const day = smooth(2.6, 9.5, OT);
  kelvinColor(kelvinOf(G.color.v), _col).lerp(WHITE, 0.35);
  const L = W.lights;
  L.dir.color.copy(_col).lerp(SUN_COL, day);
  L.dir.intensity = 1.7 * roomK + 3.0 * day;
  L.fill.color.copy(_col);
  L.fill.intensity = 1.2 * roomK;
  L.hemi.color.copy(_col).lerp(SKY_HEMI, day);
  L.hemi.groundColor.copy(HEMI_GROUND).lerp(SKY_GROUND, day);
  L.hemi.intensity = 0.4 * roomK + 0.7 * day;
  const az = THREE.MathUtils.degToRad(azDegOf(G.shadow.v));
  const el = 0.95;
  const t = L.target.position;
  _v.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).lerp(vista.sunDir, day).normalize();
  L.dir.position.copy(t).addScaledVector(_v, 3);
  W.lamp.light.intensity = 2.4 * roomK + 1.6 * day;
  W.lamp.bulb.material.emissiveIntensity = 2.2 * roomK + 0.9 * day;
  W.dust.material.uniforms.uOpacity.value = roomK;
  scene.environmentIntensity = 0.22 * roomK + 0.45 * day;
  renderer.toneMappingExposure = 1.0;
  bloom.strength = 0.32 + 0.5 * smooth(0.5, 2.0, OT) * (1 - day) + 0.3 * day;
  bloom.threshold = 1.05 - 0.12 * day;

  // 바깥 세계
  vista.group.visible = OT > 0.01;
  vista.setLevels(1.45 * ot(5.5, 15.5), smooth(4.5, 12, OT));
  scene.background.copy(BG_ROOM);

  if (audio.ready && (Math.abs(G.reverb.v - lastRev) > 0.003 || Math.abs(day - lastAwe) > 0.003)) {
    lastRev = G.reverb.v;
    lastAwe = day;
    audio.setReverb(G.reverb.v, day);
  }
}

// 작은 행동 → 거대한 반응: 누르면 빛의 물결이 수평선까지 번진다
const _plane = new THREE.Plane(new V3(0, 1, 0), 0.09);
function emitWave(ray, src) {
  const p = new V3();
  let ok = ray.direction.y < -0.03 && ray.intersectPlane(_plane, p);
  if (ok && Math.hypot(p.x, p.z) < HALF + 0.5) ok = false; // 뗏목 위를 누르면 앞쪽 수면에서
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
  waveCount++;
}
const VISTA_STATES = new Set(['opening', 'awe', 'predict']);

// 무중력: 방이 갈라지기 시작하면 작업대 위 물건들이 떠올라 천천히 맴돈다 (닫히면 제자리로)
let levBase = null;
function applyLevitation() {
  const L = smooth(1.0, 5.0, OT);
  if (L <= 0) {
    if (levBase) {
      for (const it of levBase) { it.o.position.copy(it.p); it.o.rotation.copy(it.r); }
      levBase = null;
    }
    return;
  }
  if (!levBase) {
    const objs = [...W.blocks, W.bell.group, W.gauge.group];
    levBase = objs.map((o, i) => ({ o, p: o.position.clone(), r: o.rotation.clone(), s: ((i * 0.618) % 1) }));
  }
  const e = L * L * (3 - 2 * L);
  for (const it of levBase) {
    const ph = elapsed * (0.5 + it.s * 0.4) + it.s * 20;
    const big = it.o === W.bell.group || it.o === W.gauge.group ? 0.5 : 1;
    it.o.position.set(
      it.p.x + e * 0.03 * Math.sin(ph * 0.7),
      it.p.y + e * big * (0.14 + it.s * 0.26 + 0.03 * Math.sin(ph)),
      it.p.z + e * 0.03 * Math.cos(ph * 0.6)
    );
    it.o.rotation.set(
      it.r.x + e * big * (0.6 * Math.sin(ph * 0.8) + it.s * 1.5),
      it.r.y + e * big * 1.2 * Math.sin(ph * 0.35 + 1),
      it.r.z + e * big * 0.6 * Math.cos(ph * 0.55)
    );
  }
}

// 유성: 하늘을 가로지르는 빛줄기 (불꽃 풀로 꼬리를 남긴다)
const meteors = [];
let meteorT = 2;
function updateMeteors(dt) {
  if (OT > 10 && VISTA_STATES.has(state)) {
    meteorT -= dt;
    if (meteorT < 0) {
      meteorT = 0.8 + Math.random() * 2.5;
      const a = Math.random() * Math.PI * 2;
      const p = new V3(Math.cos(a) * 700, 250 + Math.random() * 350, Math.sin(a) * 700);
      const v = new V3(-Math.sin(a), -0.35 - Math.random() * 0.3, Math.cos(a)).multiplyScalar(260 + Math.random() * 200);
      if (Math.random() < 0.5) v.x *= -1, v.z *= -1;
      meteors.push({ p, v, life: 1.1 + Math.random() * 0.8 });
    }
  }
  for (let i = meteors.length - 1; i >= 0; i--) {
    const m = meteors[i];
    m.life -= dt;
    m.p.addScaledVector(m.v, dt);
    sparks.burst(m.p, { count: 4, color: '#d8e6ff', speed: 4, up: 0, life: 0.7, size: 3.2, gravity: 0, drag: 2, hemi: false });
    if (m.life <= 0 || m.p.y < 20) meteors.splice(i, 1);
  }
}

function focalPx() {
  if (renderer.xr.isPresenting) return 1100;
  return (innerHeight * renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
}

// 열린 세계에서 한 번만 나오는 작은 안내 (Totten 2014: 최소한의 유도)
const hint3d = (() => {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 160;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthTest: false }));
  sp.scale.set(1.6, 0.25, 1);
  sp.renderOrder = 30;
  sp.visible = false;
  scene.add(sp);
  let drawn = '';
  return {
    sp,
    draw(text) {
      if (drawn === text) return;
      drawn = text;
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, 1024, 160);
      ctx.font = `400 58px "Noto Sans KR", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(60,20,0,0.6)';
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#fff4e2';
      ctx.fillText(text, 512, 80);
      tex.needsUpdate = true;
    },
  };
})();
function updateHint(dt) {
  const want = (state === 'awe' || state === 'predict') && waveCount === 0 && stateT > 1.5;
  const m = hint3d.sp.material;
  m.opacity = clamp(m.opacity + (want ? dt * 0.8 : -dt * 1.5), 0, 0.9);
  hint3d.sp.visible = m.opacity > 0.01;
  if (hint3d.sp.visible) {
    hint3d.draw(renderer.xr.isPresenting ? '트리거를 당겨 보세요' : '어디든 눌러 보세요');
    const c = viewCam();
    c.getWorldPosition(_tmp);
    c.getWorldDirection(_fwd);
    _fwd.y = 0;
    _fwd.normalize();
    hint3d.sp.position.copy(_tmp).addScaledVector(_fwd, 3).add(new V3(0, 0.35, 0));
  }
}

// ───────────────────────── 고스트 (처음 방의 윤곽) ─────────────────────────
// Livingston et al. (2003), Kruijff et al. (2010): 겹친 선은 굵기/색 위계를 줘야 읽힌다
const ghost = new THREE.Group();
ghost.visible = false;
scene.add(ghost);
const lineMats = [];
function ghostLines(geo, color, width, maxOp) {
  const lg = new LineSegmentsGeometry().fromEdgesGeometry(new THREE.EdgesGeometry(geo, 20));
  const m = new LineMaterial({ color, linewidth: width, worldUnits: true, transparent: true, opacity: 0, depthTest: false });
  m.resolution.set(innerWidth, innerHeight);
  m.userData.maxOp = maxOp;
  lineMats.push(m);
  const l = new LineSegments2(lg, m);
  l.renderOrder = 15;
  ghost.add(l);
  return l;
}
function buildGhost() {
  // 처음 방의 뼈대: 세로 모서리 4개 + 천장 테두리 (바닥은 안 바뀌므로 그리지 않는다)
  const h = HALF, c = CEIL0, pos = [];
  for (const [x, z] of [[-h, -h], [h, -h], [h, h], [-h, h]]) pos.push(x, 0, z, x, c, z);
  const sm = new LineMaterial({ color: '#ffffff', linewidth: 0.005, worldUnits: true, transparent: true, opacity: 0, depthTest: false });
  sm.resolution.set(innerWidth, innerHeight);
  sm.userData.maxOp = 0.35;
  lineMats.push(sm);
  const sl = new LineSegments2(new LineSegmentsGeometry().setPositions(pos), sm);
  sl.renderOrder = 15;
  ghost.add(sl);
  const ceilRect = new THREE.PlaneGeometry(HALF * 2, HALF * 2).rotateX(Math.PI / 2).translate(0, CEIL0, 0);
  ghostLines(ceilRect, CAT_COLOR.gradual, 0.012, 0.95).renderOrder = 16;
  ghostLines(new THREE.BoxGeometry(0.08, 2.15, 1.02).translate(-HALF + 0.05, 1.075, -0.6), CAT_COLOR.offview, 0.012, 0.95).renderOrder = 16;
  ghostLines(new THREE.CylinderGeometry(0.18, 0.18, 0.045, 32).rotateZ(Math.PI / 2).translate(HALF - 0.03, 1.95, -0.9), CAT_COLOR.offview, 0.01, 0.95).renderOrder = 16;
}
buildGhost();
function setGhostOpacity(k) {
  ghost.visible = k > 0.001;
  for (const m of lineMats) m.opacity = m.userData.maxOp * k;
}

// ───────────────────────── 변화 목록 (공개용) ─────────────────────────
const hexK = (k) => '#' + kelvinColor(k).lerp(new THREE.Color('#ffffff'), 0.35).getHexString(THREE.SRGBColorSpace);
const CHANGES = [
  { key: 'ceil', cat: 'gradual', title: '천장 높이', detail: () => `${CEIL0.toFixed(2)} m → ${ceilOf(snap.ceil).toFixed(2)} m`,
    anchor: () => new V3(0.0, ceilOf(snap.ceil) - 0.28, -1.35), executed: () => snap.ceil > 0.04, near: (p, o) => o === W.ceiling },
  { key: 'color', cat: 'gradual', title: '조명 색온도', detail: () => `3000 K → ${Math.round(kelvinOf(snap.color))} K`,
    swatches: () => [hexK(3000), hexK(kelvinOf(snap.color))],
    anchor: () => new V3(0.95, 1.95, -1.55), executed: () => snap.color > 0.04, near: () => false },
  { key: 'shadow', cat: 'gradual', title: '그림자 방향', detail: () => `${Math.round(105 * snap.shadow)}° 회전`,
    anchor: () => W.benchRoot.localToWorld(new V3(-0.5, BENCH_TOP + 0.2, BENCH_Z + 0.05)), executed: () => snap.shadow > 0.04, near: () => false },
  { key: 'shelf', cat: 'offview', title: '선반의 물건', detail: () => '5개 → 8개',
    anchor: () => new V3(0.9, 1.95, HALF - 0.25), executed: () => OFF.shelf.done, near: (p, o) => o?.userData.pointName === '선반' },
  { key: 'clock', cat: 'offview', title: '벽시계', detail: () => '사라짐',
    anchor: () => new V3(HALF - 0.1, 2.25, -0.9), executed: () => OFF.clock.done, near: (p) => p.distanceTo(new V3(HALF, 1.95, -0.9)) < 0.45 },
  { key: 'window', cat: 'offview', title: '창밖 풍경', detail: () => '낮의 정원 → 저녁 바다',
    anchor: () => new V3(-0.9, 2.2, -HALF + 0.1), executed: () => OFF.window.done, near: (p, o) => o?.userData.pointName === '창문' },
  { key: 'door', cat: 'offview', title: '문의 위치', detail: () => '1.5 m 옆으로 이동',
    anchor: () => new V3(-HALF + 0.12, 2.35, 0.15), executed: () => OFF.door.done, near: (p, o) => o?.userData.pointName === '문' || (p.x < -HALF + 0.2 && p.z > -1.2 && p.z < 1.5 && p.y < 2.2) },
  { key: 'reverb', cat: 'audio', title: '소리의 울림', detail: () => `작은 방 → 큰 홀 (${Math.round(snap.reverb * 100)}%)`,
    anchor: () => new V3(0.62, 1.42, -1.25), executed: () => snap.reverb > 0.04, near: () => false },
];
const pins = [];

// ───────────────────────── 상호작용 ─────────────────────────
function isShown(o) { while (o) { if (!o.visible) return false; o = o.parent; } return true; }
function targets() { return [...interactive].filter((o) => o !== held && isShown(o) && o.userData.enabled !== false); }

for (const b of W.blocks) {
  b.userData.onSelect = (hit, src) => onBlock(b, src);
  interactive.add(b);
}
for (const s of W.slots) {
  s.userData.hit.userData.onSelect = (hit) => { if (held) tryPlace(s, hit.point); };
  interactive.add(s.userData.hit);
}
for (const o of [W.plate, W.benchTop]) {
  o.userData.onSelect = (hit) => { if (held) tryPlace(null, hit.point); };
  interactive.add(o);
}
W.lever.hit.userData.onSelect = () => pullLever();
interactive.add(W.lever.hit);
W.bell.hit.userData.onSelect = () => ringBell();
interactive.add(W.bell.hit);

const pointables = [];
scene.traverse((o) => { if (o.isMesh && o.userData.pointName) pointables.push(o); });

function workAllowed() { return state === 'intro' || state === 'work' || state === 'lever'; }

function onBlock(b, src) {
  if (!workAllowed() || b.userData.placed) return;
  if (held === b) return;
  if (held) returnHome(held);
  pick(b, src);
}

function holderOf(src) { return src && src.controller ? src.controller : camera; }

function pick(b, src) {
  held = b;
  heldSrc = src;
  firstPickDone = true;
  const holder = holderOf(src);
  holder.attach(b);
  const vr = holder !== camera;
  const toP = vr ? new V3(0, 0, -0.08) : new V3(0.2, -0.17, -0.55);
  const fromP = b.position.clone();
  const fromQ = b.quaternion.clone();
  const toQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(vr ? -0.6 : 0.35, 0, 0));
  tween(0.22, (k) => { const e = easeIO(k); b.position.lerpVectors(fromP, toP, e); b.quaternion.slerpQuaternions(fromQ, toQ, e); });
  audio.pickUp(b.getWorldPosition(new V3()));
  audio.haptic(src?.inputSource, 0.25, 40);
  if (state === 'intro') setState('work');
}

function returnHome(b) {
  const h = b.userData.home;
  h.parent.attach(b);
  const fromP = b.position.clone();
  const fromQ = b.quaternion.clone();
  const toQ = new THREE.Quaternion().setFromEuler(h.rot);
  tween(0.35, (k) => { const e = easeIO(k); b.position.lerpVectors(fromP, h.pos, e); b.quaternion.slerpQuaternions(fromQ, toQ, e); });
  if (held === b) { held = null; heldSrc = null; }
}

// 자석 스냅: 맞는 홈 근처(12cm)를 가리키면 들어간다 (Sweller 1988)
function tryPlace(slot, point) {
  const b = held;
  const shape = b.userData.shape;
  const correct = W.slots[shape.id];
  let ok = slot === correct;
  if (!ok && point) {
    const cw = correct.getWorldPosition(new V3());
    ok = Math.hypot(point.x - cw.x, point.z - cw.z) < 0.12;
  }
  if (!ok) {
    audio.wrong(point || b.getWorldPosition(new V3()));
    const ring = correct.userData.ring.material;
    tween(0.9, (k) => { ring.emissiveIntensity = 0.25 + Math.sin(k * Math.PI * 3) ** 2 * 1.2; }, () => (ring.emissiveIntensity = 0.25));
    return;
  }
  place(b, correct);
}

function place(b, slot) {
  held = null;
  const src = heldSrc;
  heldSrc = null;
  W.benchRoot.attach(b);
  b.userData.placed = true;
  interactive.delete(b);
  b.material.emissiveIntensity = 0;
  const fromP = b.position.clone();
  const toP = slot.position.clone().add(new V3(0, W.BLOCK_H / 2 - 0.002, 0));
  const fromQ = b.quaternion.clone();
  const toQ = slot.quaternion.clone();
  tween(0.22, (k) => { const e = easeIO(k); b.position.lerpVectors(fromP, toP, e); b.quaternion.slerpQuaternions(fromQ, toQ, e); }, () => {
    const wp = b.getWorldPosition(new V3());
    audio.tock(wp);
    audio.counter(wp);
    audio.haptic(src?.inputSource, 0.4, 50);
    slot.userData.ring.material.emissiveIntensity = 0.05;
    const sc = new THREE.Color(b.userData.shape.color).lerp(new THREE.Color('#ffe0a0'), 0.5);
    sparks.burst(wp.clone().add(new V3(0, 0.03, 0)), { count: 34, color: sc, speed: 0.7, up: 0.9, life: 0.9, size: 0.012, gravity: -2.5, drag: 1.5 });
    const ring = slot.userData.ring.material;
    tween(0.6, (k) => { ring.emissiveIntensity = 0.05 + 3 * (1 - k) * (1 - k); });
    placed++;
    onPlaced();
  });
}

function onPlaced() {
  W.gauge.draw(placed);
  const n = W.gauge.needle;
  const from = n.rotation.z;
  const to = 0.95 - (placed / 6) * 1.9;
  tween(0.5, (k) => { n.rotation.z = lerp(from, to, easeIO(k)); });
  // 점진적 변화의 목표: 첫 블록 이후부터 (Andersen et al. 2012: 첫 블록이 곧 튜토리얼)
  const gt = Math.max(0, placed - 1) / 5;
  for (const k of Object.keys(G)) G[k].t = gt;
  // 시야 밖 변화 예약 (마술 연구: 어려운 것부터 → 의심이 늦게 생기도록)
  if (placed === 2) audio.softCall(W.shelf.group.getWorldPosition(new V3()).add(new V3(0, 0.8, 0)));
  if (placed === 3) { OFF.shelf.pending = true; OFF.clock.pending = true; }
  if (placed === 4) OFF.window.pending = true;
  if (placed === 5) OFF.door.pending = true;
  if (placed === 6) {
    setState('lever');
    W.lever.lamp.material.emissiveIntensity = 3;
    audio.lampOn(W.lever.group.getWorldPosition(new V3()));
  }
}

function pullLever() {
  if (state !== 'lever') return;
  setState('pulling');
  // 레버 직전 상태 기록, 아직 안 일어난 시야 밖 변화는 취소
  snap.ceil = G.ceil.v; snap.color = G.color.v; snap.shadow = G.shadow.v; snap.reverb = G.reverb.v;
  for (const o of Object.values(OFF)) o.pending = false;
  for (const k of Object.keys(G)) G[k].t = G[k].v; // 멈춤
  const p = W.lever.pivot;
  tween(0.55, (k) => { p.rotation.x = lerp(-0.35, 1.0, easeIO(k)); });
  audio.leverClunk(W.lever.group.getWorldPosition(new V3()));
  audio.ambience(false, 0.5);
  shatter.prepare(ceilOf(G.ceil.v));
  fxShake(0.35);
  fxShock(W.lever.group.getWorldPosition(new V3()), 0.35);
  for (const c of controllers) audio.haptic(c.userData.inputSource, 0.7, 160);
  W.lever.lamp.material.emissiveIntensity = 0.2;
  sparks.burst(W.lever.lamp.getWorldPosition(new V3()), { count: 60, color: '#ffb347', speed: 1.4, up: 1.2, life: 1.3, size: 0.014, gravity: -3, drag: 1 });
  // Murch (2001): 철컥 → 짧은 정적 → 천천히 열림
  after(0.55 + 0.6, () => {
    setState('opening');
    otDir = 1;
    after(1.6 / Math.sqrt(FAST), () => { padStop = audio.pad(); });
  });
}

// ───────────────────────── 패널 화면들 ─────────────────────────
const P = W.panel;
function showPanel(on) { P.group.visible = on; W.panelStand.visible = on; }

function panelPredict() {
  showPanel(true);
  P.draw([
    { text: `보정 기록 · 피험자 #${SUBJECT}`, size: 28, color: '#7a6248', gap: 16 },
    { text: '질문 하나만 드릴게요.', size: 44, weight: 700, gap: 14 },
    { text: '블록을 끼우는 동안, 처음 그 방에서 몇 군데가 바뀌었다고 생각하나요?', size: 36, gap: 18 },
    { text: `${prediction} 군데`, size: 64, weight: 700, align: 'center' },
  ]);
  P.setButtons([
    { label: '−', x: -0.2, y: -0.145, w: 0.09, h: 0.06, onSelect: () => { prediction = Math.max(0, prediction - 1); panelPredict(); } },
    { label: '+', x: -0.09, y: -0.145, w: 0.09, h: 0.06, onSelect: () => { prediction = Math.min(12, prediction + 1); panelPredict(); } },
    { label: '기록하기', x: 0.15, y: -0.145, w: 0.2, h: 0.06, color: '#2f2318', onSelect: () => submitPrediction() },
  ], interactive);
}

function submitPrediction() {
  if (state !== 'predict') return;
  P.clearButtons(interactive);
  P.draw([
    { text: `보정 기록 · 피험자 #${SUBJECT}`, size: 28, color: '#7a6248', gap: 16 },
    { text: `기록했습니다: ${prediction} 군데`, size: 44, weight: 700, gap: 16 },
    { text: '방을 다시 불러옵니다…', size: 36 },
  ]);
  audio.counter(null);
  setState('closing');
  if (padStop) { padStop(7); padStop = null; }
  otDir = -1;
}

function panelPoint() {
  P.draw([
    { text: `보정 기록 · 피험자 #${SUBJECT}`, size: 28, color: '#7a6248', gap: 16 },
    { text: '하나만 더요.', size: 44, weight: 700, gap: 14 },
    { text: '가장 확실히 바뀌었다고 생각하는 곳을 하나 가리켜 주세요.', size: 36, gap: 10 },
    { text: '(PC: 클릭 / VR: 컨트롤러로 가리키고 트리거)', size: 26, color: '#7a6248' },
  ]);
  P.setButtons([{ label: '잘 모르겠어요', x: 0.13, y: -0.15, w: 0.24, h: 0.055, color: '#2f2318', onSelect: () => doPoint(null, null) }], interactive);
}

function doPoint(point, obj) {
  if (state !== 'point') return;
  P.clearButtons(interactive);
  if (point) {
    pointMarker = new THREE.Group();
    const dot = makeDot('#ffffff', 0.025);
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.065, 32), new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
    halo.renderOrder = 21;
    pointMarker.add(dot, halo);
    pointMarker.position.copy(point);
    pointMarker.userData.halo = halo;
    scene.add(pointMarker);
    const hit = CHANGES.find((c) => c.executed() && c.near(point, obj));
    pointMsg = hit ? `${hit.title} — 실제로 바뀐 곳입니다` : `${obj?.userData.pointName || '그곳'} — 직접 바뀐 곳은 아니었습니다`;
    audio.relay(point);
  } else {
    pointMsg = '가리키지 않음';
  }
  startReveal();
}

function executedChanges() { return CHANGES.filter((c) => c.executed()); }

function panelDebriefA() {
  const n = executedChanges().length;
  P.draw([
    { text: `보정 기록 · 피험자 #${SUBJECT}`, size: 28, color: '#7a6248', gap: 14 },
    { text: `블록을 끼우는 동안 이 방은 ${n}군데 바뀌었습니다.`, size: 40, weight: 700, gap: 12 },
    { text: `당신의 예측: ${prediction}군데`, size: 32, gap: 4 },
    { text: `당신이 가리킨 곳: ${pointMsg}`, size: 32, gap: 12 },
    { text: '주위를 천천히 둘러보세요. 바뀐 곳마다 번호가 붙어 있습니다.', size: 30, weight: 700, color: '#7a4a1e', gap: 14 },
    { dots: [[CAT_COLOR.gradual, '아주 천천히 바뀐 것'], [CAT_COLOR.offview, '다른 곳을 보는 사이 바뀐 것'], [CAT_COLOR.audio, '소리']], size: 28 },
  ]);
}

// 과정 디브리핑 (Ross, Lepper & Hubbard 1975) + "결함이 아니라 지각의 방식" (Noë 2004)
function panelDebriefB() {
  P.draw([
    { text: '이건 관찰력이 부족해서가 아닙니다.', size: 40, weight: 700, gap: 14 },
    { text: '사람의 눈은 방을 통째로 저장하지 않고, 필요할 때 다시 봅니다. 그래서 아주 천천히 바뀐 것과, 다른 곳을 보는 사이 바뀐 것은 누구나 놓치기 쉽습니다. 이 방은 그 원리로 설계되었습니다.', size: 31, gap: 18 },
    { text: '준비되면 작업대 왼쪽의 종을 울려 주세요. 방이 처음 상태로 돌아갑니다.', size: 31, weight: 700, color: '#7a4a1e' },
  ]);
}

function startReveal() {
  setState('reveal');
  panelDebriefA();
  tween(1.4, (k) => setGhostOpacity(k));
  const list = executedChanges();
  list.forEach((c, i) => {
    after(1.2 + (i * 1.9) / Math.sqrt(FAST), () => {
      const s = makePinSprite(i + 1, c.title, c.detail(), CAT_COLOR[c.cat], c.swatches ? c.swatches() : null);
      s.userData.aspect = s.scale.y / s.scale.x;
      s.position.copy(c.anchor());
      scene.add(s);
      pins.push(s);
      tween(0.5, (k) => (s.material.opacity = k));
      audio.softCall(s.position);
      // 잔향은 직접 들려준다: 작은 방 → 지금
      if (c.key === 'reverb') {
        const p = W.benchRoot.localToWorld(new V3(0, BENCH_TOP + 0.05, BENCH_Z));
        audio.setReverb(0, 0, true);
        after(0.5, () => audio.tock(p));
        after(1.3, () => { audio.setReverb(snap.reverb, 0, true); });
        after(1.5, () => audio.tock(p));
      }
    });
  });
  after(1.2 + (list.length * 1.9) / Math.sqrt(FAST) + 2.5, () => {
    panelDebriefB();
    W.bell.lamp.material.emissiveIntensity = 3;
    audio.lampOn(W.bell.group.getWorldPosition(new V3()));
    setState('bell');
  });
}

function ringBell() {
  if (state === 'bell') {
    audio.bell(W.bell.group.getWorldPosition(new V3()));
    W.bell.lamp.material.emissiveIntensity = 0;
    sparks.burst(W.bell.group.getWorldPosition(new V3()).add(new V3(0, 0.08, 0)), { count: 50, color: '#fff0c8', speed: 0.9, up: 0.6, life: 1.6, size: 0.01, gravity: -0.6, drag: 1.5 });
    revertAll();
  } else if (state === 'end') {
    audio.bell(W.bell.group.getWorldPosition(new V3()));
  }
}

// ── 귀환: 모든 변화가 눈앞에서 처음으로 돌아간다 ──
function revertAll() {
  setState('revert');
  showPanel(false);
  P.clearButtons(interactive);
  gRate = 1 / 3;
  for (const k of Object.keys(G)) G[k].t = 0;
  const lp = W.lever.pivot, lf = lp.rotation.x;
  tween(1.2, (k) => { lp.rotation.x = lerp(lf, -0.35, easeIO(k)); });
  after(0.6, () => {
    for (const [k, fn] of Object.entries(OFF_SET)) if (OFF[k].done) fn(false, true);
  });
  tween(2.5, (k) => {
    setGhostOpacity(1 - k);
    for (const s of pins) s.material.opacity = 1 - k;
    if (pointMarker) pointMarker.scale.setScalar(Math.max(0.001, 1 - k));
  }, () => {
    for (const s of pins) scene.remove(s);
    pins.length = 0;
    if (pointMarker) { scene.remove(pointMarker); pointMarker = null; }
  });
  // Weschler (1982) / Kahneman et al. (1993): 돌아온 방을 UI 없이 다시 보는 조용한 끝
  after(4 + 12 / FAST, () => { setState('end'); panelEnd(); });
}

// ── 끝: 보정 콘솔 (Kolb 1984: 직접 실험해 보는 단계) ──
const consoleOn = {};
function panelEnd() {
  showPanel(true);
  P.draw([
    { text: '보정 절차가 끝났습니다. 참여해 주셔서 감사합니다.', size: 36, weight: 700, gap: 12 },
    { text: '보정 콘솔: 아래 버튼으로 8가지 변화를 직접 켜고 꺼 보세요.', size: 29, color: '#5a4430' },
  ], { top: 44 });
  const labels = [['ceil', '천장'], ['color', '색온도'], ['shadow', '그림자'], ['reverb', '울림'], ['shelf', '선반'], ['clock', '시계'], ['window', '창밖'], ['door', '문']];
  const defs = labels.map(([key, label], i) => ({
    label: `${i + 1}. ${label}`,
    x: -0.225 + (i % 4) * 0.15,
    y: 0.0 - Math.floor(i / 4) * 0.075,
    w: 0.135,
    h: 0.06,
    color: key === 'reverb' ? '#7d4a8a' : key in G ? '#9a6a28' : '#2f6b74',
    onSelect: () => toggleConsole(key),
  }));
  defs.push({ label: '처음부터 다시', x: 0.16, y: -0.155, w: 0.24, h: 0.055, color: '#2f2318', onSelect: () => location.reload() });
  P.setButtons(defs, interactive);
}
function toggleConsole(key) {
  consoleOn[key] = !consoleOn[key];
  const on = consoleOn[key];
  if (key in G) {
    gRate = 1 / 2.5;
    G[key].t = on ? 1 : 0;
  } else {
    OFF_SET[key](on, true);
  }
  const btn = P.buttons.find((b) => b.userData.def.onSelect && b.userData.def.label.endsWith(labelOf(key)));
  if (btn) btn.userData.redraw(btn.userData.def.label, btn.userData.def.color, on);
  audio.counter(null);
}
function labelOf(key) { return { ceil: '천장', color: '색온도', shadow: '그림자', reverb: '울림', shelf: '선반', clock: '시계', window: '창밖', door: '문' }[key]; }

// ───────────────────────── 선택(클릭/트리거) 처리 ─────────────────────────
const raycaster = new THREE.Raycaster();
function handleSelect(src) {
  if (paused) return;
  if (VISTA_STATES.has(state)) {
    const bh = raycaster.intersectObjects(P.buttons.filter((b) => interactive.has(b)), false);
    if (bh.length) { bh[0].object.userData.onSelect(bh[0], src); return; }
    if (OT > 7) emitWave(raycaster.ray, src);
    return;
  }
  if (state === 'point') {
    const btns = P.buttons.filter((b) => interactive.has(b));
    const hits = raycaster.intersectObjects([...btns, ...pointables.filter(isShown)], false);
    if (!hits.length) return;
    const h = hits[0];
    if (h.object.userData.onSelect) h.object.userData.onSelect(h, src);
    else doPoint(h.point.clone(), h.object);
    return;
  }
  const hits = raycaster.intersectObjects(targets(), false);
  if (!hits.length) return;
  const h = hits[0];
  h.object.userData.onSelect?.(h, src);
}

// ── PC 입력: 드래그 = 둘러보기, 클릭 = 선택 ──
const ndc = new THREE.Vector2();
let down = null;
const keys = {};
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (renderer.xr.isPresenting) return;
  down = { x: e.clientX, y: e.clientY, moved: false, yaw, pitch };
  renderer.domElement.setPointerCapture(e.pointerId);
});
renderer.domElement.addEventListener('pointermove', (e) => {
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  if (!down) return;
  const dx = e.clientX - down.x, dy = e.clientY - down.y;
  if (!down.moved && Math.hypot(dx, dy) > 6) down.moved = true;
  if (down.moved) {
    yaw = down.yaw + dx * 0.0045;
    pitch = clamp(down.pitch + dy * 0.0045, -1.35, 1.35);
  }
});
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!down) return;
  const wasClick = !down.moved;
  down = null;
  if (wasClick && state !== 'consent') {
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    handleSelect({ controller: null });
  }
});
addEventListener('keydown', (e) => {
  keys[e.key.toLowerCase()] = true;
  if (e.key === 'Escape' && state !== 'consent') togglePause(true);
});
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

// ── VR 컨트롤러 ──
const controllers = [];
const _m4 = new THREE.Matrix4();
for (let i = 0; i < 2; i++) {
  const c = renderer.xr.getController(i);
  const lineGeo = new THREE.BufferGeometry().setFromPoints([new V3(0, 0, 0), new V3(0, 0, -1)]);
  const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: '#f3d9a4', transparent: true, opacity: 0.7 }));
  line.scale.z = 2;
  c.add(line);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), new THREE.MeshBasicMaterial({ color: '#f3d9a4' }));
  c.add(tip);
  c.userData.line = line;
  c.addEventListener('connected', (e) => { c.userData.inputSource = e.data; });
  c.addEventListener('disconnected', () => { c.userData.inputSource = null; });
  const onSel = () => {
    _m4.identity().extractRotation(c.matrixWorld);
    raycaster.ray.origin.setFromMatrixPosition(c.matrixWorld);
    raycaster.ray.direction.set(0, 0, -1).applyMatrix4(_m4);
    handleSelect({ controller: c, inputSource: c.userData.inputSource });
  };
  c.addEventListener('selectstart', onSel);
  c.addEventListener('squeezestart', onSel);
  rig.add(c);
  controllers.push(c);
}

// ── 호버 표시 ──
let hovered = null;
function setHover(o) {
  if (hovered === o) return;
  const prev = hovered;
  hovered = o;
  if (prev) {
    if (prev.userData.kind === 'block' && !prev.userData.placed) prev.material.emissiveIntensity = 0;
    if (prev.userData.hoverMat) prev.userData.hoverMat.emissive.set('#000000');
  }
  if (o) {
    if (o.userData.kind === 'block') o.material.emissiveIntensity = 0.35;
    if (o.userData.hoverMat) o.userData.hoverMat.emissive.set('#3a2410');
  }
  renderer.domElement.style.cursor = o ? 'pointer' : down?.moved ? 'grabbing' : 'grab';
}
function hoverCandidates() {
  if (state === 'point') return [...P.buttons.filter((b) => interactive.has(b)), ...pointables.filter(isShown)];
  return targets();
}

// ───────────────────────── 메인 루프 ─────────────────────────
const clock = new THREE.Clock();
let tickAcc = 0, relayT = 20;
const _tmp = new V3();

function update(dt) {
  elapsed += dt;
  stateT += dt;

  // 트윈
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    tw.t += dt;
    const k = Math.min(1, tw.t / tw.dur);
    tw.fn(k);
    if (k >= 1) { tweens.splice(i, 1); tw.done?.(); }
  }

  // PC 키보드 회전
  if (!renderer.xr.isPresenting) {
    if (keys['arrowleft'] || keys['a']) yaw += 1.6 * dt;
    if (keys['arrowright'] || keys['d']) yaw -= 1.6 * dt;
    if (keys['arrowup'] || keys['w']) pitch = clamp(pitch + 1.2 * dt, -1.35, 1.35);
    if (keys['arrowdown'] || keys['s']) pitch = clamp(pitch - 1.2 * dt, -1.35, 1.35);
    applyPcCamera();
  }

  // 점진적 변화: 목표를 향해 천천히 (행동이 멈추면 변화도 멈춘다)
  for (const g of Object.values(G)) {
    const dv = g.t - g.v;
    const step = gRate * dt;
    g.v += Math.abs(dv) <= step ? dv : Math.sign(dv) * step;
  }

  // 시야 밖 변화: 대상이 계속 시야 밖에 있을 때만 실행
  if (state === 'work' || state === 'lever') {
    for (const [k, o] of Object.entries(OFF)) {
      if (!o.pending || o.done) continue;
      if (allOutOfView(o.pts)) {
        o.out += dt;
        if (o.out > 0.35) { o.pending = false; o.done = true; OFF_SET[k](true, false); }
      } else o.out = 0;
    }
  }

  // 레버 타임라인
  otPrev = OT;
  if (otDir > 0) {
    OT = Math.min(OT_END, OT + dt * Math.sqrt(FAST));
    if (OT >= OT_END && state === 'opening') { otDir = 0; setState('awe'); }
  } else if (otDir < 0) {
    OT = Math.max(0, OT - dt * 1.8 * Math.sqrt(FAST));
    if (OT <= 0 && state === 'closing') { otDir = 0; audio.ambience(true, 2); setState('point'); panelPoint(); }
  }
  applyEnvironment();
  vista.update(elapsed, viewCam().getWorldPosition(_tmp), focalPx());
  W.dust.material.uniforms.uTime.value = elapsed;
  W.dust.material.uniforms.uScale.value = focalPx();
  updateHint(dt);
  sparks.update(dt, focalPx());
  shatter.update(elapsed);
  updatePost(dt, smooth(2.6, 9.5, OT));
  updateMeteors(dt);

  // 레버 이후: 실컷 놀아 본 뒤 질문
  if (state === 'awe' && stateT > 14 / FAST && (waveCount >= 2 || stateT > 26 / FAST)) { setState('predict'); panelPredict(); }

  // 소품 애니메이션
  const now = new Date();
  const s = now.getSeconds() + now.getMilliseconds() / 1000;
  W.clock.secH.rotation.z = -(Math.floor(s) / 60) * Math.PI * 2;
  W.clock.minH.rotation.z = -((now.getMinutes() + s / 60) / 60) * Math.PI * 2;
  W.clock.hourH.rotation.z = -(((now.getHours() % 12) + now.getMinutes() / 60) / 12) * Math.PI * 2;
  if (audio.ready && clockOn && W.clock.group.visible && state !== 'consent') {
    tickAcc += dt;
    if (tickAcc >= 1) { tickAcc -= 1; audio.tick(W.clock.group.getWorldPosition(_tmp)); }
  }
  if (audio.ready && state !== 'consent' && OT === 0) {
    relayT -= dt;
    if (relayT < 0) {
      relayT = 18 + Math.random() * 20;
      audio.relay(new V3((Math.random() - 0.5) * 3, 2.2, (Math.random() - 0.5) * 3));
    }
  }
  // 첫 블록 안내 맥박, 선반 블록 맥박 (Totten 2014: 비언어적 유도)
  if (workAllowed()) {
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 3.2);
    for (const b of W.blocks) {
      if (b.userData.placed || b === held || b === hovered) continue;
      const shelfB = b.userData.shape.where === 'shelf';
      let v = 0;
      if (!firstPickDone && b.userData.shape.id === 0) v = 0.12 + 0.25 * pulse;
      if (shelfB && placed >= 2) v = 0.08 + 0.18 * pulse;
      b.material.emissiveIntensity = v;
    }
    if (held) {
      const ring = W.slots[held.userData.shape.id].userData.ring.material;
      ring.emissiveIntensity = 0.3 + 0.5 * pulse;
    }
  }
  if (state === 'bell') W.bell.lamp.material.emissiveIntensity = 2 + Math.sin(elapsed * 4);
  if (pointMarker) pointMarker.userData.halo.lookAt(viewCam().getWorldPosition(_tmp));
  if (pins.length) {
    viewCam().getWorldPosition(_tmp);
    for (const s of pins) {
      const w = clamp(s.position.distanceTo(_tmp) * 0.42, 0.3, 1.8);
      s.scale.set(w, w * s.userData.aspect, 1);
    }
  }

  // 오디오 리스너
  if (audio.ready) audio.updateListener(viewCam().matrixWorld);

  // 호버
  if (state !== 'consent') {
    if (renderer.xr.isPresenting) {
      let best = null;
      for (const c of controllers) {
        _m4.identity().extractRotation(c.matrixWorld);
        raycaster.ray.origin.setFromMatrixPosition(c.matrixWorld);
        raycaster.ray.direction.set(0, 0, -1).applyMatrix4(_m4);
        const hits = raycaster.intersectObjects(hoverCandidates(), false);
        c.userData.line.scale.z = hits.length ? hits[0].distance : 2;
        if (hits.length && hits[0].object.userData.onSelect && !best) best = hits[0].object;
        // B/Y 버튼으로 멈춤
        const gp = c.userData.inputSource?.gamepad;
        if (gp && gp.buttons[5]?.pressed) { togglePause(true); break; }
      }
      setHover(best);
    } else if (!down) {
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(hoverCandidates(), false);
      setHover(hits.length && hits[0].object.userData.onSelect ? hits[0].object : null);
    }
  }
}

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (!paused && state !== 'consent') update(dt);
  else if (state === 'consent') { applyEnvironment(); }
  if (renderer.xr.isPresenting) renderer.render(scene, camera);
  else composer.render();
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  for (const m of lineMats) m.resolution.set(innerWidth, innerHeight);
});

// ───────────────────────── 시작 / VR / 멈춤 ─────────────────────────
const $ = (id) => document.getElementById(id);
$('subjectNo').textContent = '#' + SUBJECT;

let vrSupported = false;
if (navigator.xr) {
  navigator.xr.isSessionSupported('immersive-vr').then((ok) => {
    vrSupported = ok;
    if (ok) { $('btnVR').classList.remove('hidden'); $('btnVR2').classList.remove('hidden'); }
  }).catch(() => {});
}

async function begin(vr) {
  $('consent').classList.add('hidden');
  await audio.start();
  audio.setReverb(0, 0, true);
  if (vr) await enterVR();
  if (state === 'consent') startIntro();
}

function startIntro() {
  setState('intro');
  showHint();
  // 처음 상태를 한 번씩 보게 만든다 (Jenkins 2004: 못 본 것은 변화맹이 아니라 '안 본 것')
  after(1.4, () => {
    const h = W.door.hinge;
    const from = h.rotation.y;
    tween(0.85, (k) => { h.rotation.y = lerp(from, 0, k * k); }, () => audio.doorClose(W.door.group.getWorldPosition(new V3()).add(new V3(0, 1, 0))));
  });
  after(3.6, () => audio.chime(W.clock.group.getWorldPosition(new V3())));
}

function showHint() {
  if (renderer.xr.isPresenting) return;
  const h = $('hint');
  h.style.opacity = 1;
  setTimeout(() => (h.style.opacity = 0), 14000);
}

let xrSession = null;
async function enterVR() {
  if (!navigator.xr) return;
  try {
    const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
    xrSession = session;
    await renderer.xr.setSession(session);
    session.addEventListener('end', onVREnd);
    // 작업대 높이를 눈높이에 맞춘다
    setTimeout(() => {
      const eye = new V3().setFromMatrixPosition(renderer.xr.getCamera().matrixWorld);
      if (eye.y > 0.5) {
        const topWanted = eye.y - 0.55;
        const off = clamp(topWanted - BENCH_TOP, -0.35, 0.4);
        W.benchRoot.position.y = off;
        W.lights.target.position.y = BENCH_TOP + off;
      }
    }, 1200);
  } catch (err) {
    console.warn('VR 시작 실패', err);
  }
}

function onVREnd() {
  xrSession = null;
  if (held && heldSrc?.controller) returnHome(held);
  applyPcCamera();
  if (state !== 'end') togglePause(true);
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

// 폰트 → 캔버스 다시 그리기
loadFonts().then(() => {
  W.gauge.draw(0);
  $('loading').textContent = vrSupported ? 'VR 기기가 감지되었습니다.' : 'PC에서는 마우스로, VR 기기에서는 컨트롤러로 체험합니다.';
});

computeViewPoints();
W.layoutRoom(HALF, CEIL0, 1);

// 테스트용 핸들 (콘솔에서 사용)
window.__cr = {
  fx: { get FU() { return FU; }, bloom, shatter, vista, finalPass },
  get state() { return state; },
  get placed() { return placed; },
  G, OFF, snap, W,
  setView(yDeg, pDeg = -29) { yaw = THREE.MathUtils.degToRad(yDeg); pitch = THREE.MathUtils.degToRad(pDeg); applyPcCamera(); },
  pickId(id) { onBlock(W.blocks[id], { controller: null }); },
  placeHeld() { if (held) place(held, W.slots[held.userData.shape.id]); },
  pull: () => pullLever(),
  predict: (n) => { prediction = n; submitPrediction(); },
  point: (x, y, z) => doPoint(new V3(x, y, z), null),
  bell: () => ringBell(),
  get OT() { return OT; },
  waveAt(nx = 0, ny = -0.2) { raycaster.setFromCamera(new THREE.Vector2(nx, ny), camera); emitWave(raycaster.ray, null); },
  async fastOpen() { await this.begin(false); const w = (ms) => new Promise((r) => setTimeout(r, ms)); for (const b of W.blocks) { onBlock(b, { controller: null }); await w(300); place(b, W.slots[b.userData.shape.id]); await w(300); } },
  begin,
};
