// 보정 과제: 세 가지 미니 인터랙션 (블록 맞추기를 대체)
//  1. 시각 보정 — 떠오르는 비눗방울 터뜨리기 (손으로 직접 톡, 또는 가리키고 트리거)
//  2. 공간 보정 — 방 곳곳에 나타나는 반딧불을 잡아 유리병에 담기 (소리로 위치를 찾는다)
//  3. 청각 보정 — 크리스털 종이 빛나는 순서를 기억했다가 따라 치기
// 근거:
//  Lavie (2005) 지각 부하 이론, Simons & Chabris (1999): 몰입할수록 과제와 무관한 변화를 놓친다
//  Todd, Fougnie & Marois (2005): 기억 부하가 무주의 맹시를 키운다 → 마지막 단계를 기억 과제로
//  Csikszentmihalyi (1990) 몰입: 분명한 목표, 즉각적 피드백, 점점 오르는 난이도
//  Swink (2009) 게임 필, Hicks et al. (2019) 주스: 작은 행동에 과장된 시청각 반응
//  Nielsen et al. (2016), Rothe et al. (2019): 360° 공간에서 이야기 속 대상(반딧불)과 공간 음향으로 시선을 이끈다
//  Bowman et al. (2012): 직접 만지기(자연스러운 상호작용)와 가리키기(원거리)를 함께 제공
import * as THREE from 'three';
import { BENCH_TOP, BENCH_Z } from './world.js';
import { FONT, makeCanvas, canvasTexture, wrapText } from './ui.js';

const V3 = THREE.Vector3;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const outBack = (x) => { const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };

export const POP_GOAL = 12;
export const FLY_GOAL = 4;
const NOTES = [523.25, 587.33, 659.25, 783.99, 880.0]; // 5음 음계: 어떤 순서로 쳐도 불협화음이 없다
const BAR_COL = ['#ff7aa8', '#ffb35c', '#7cf0b0', '#6cc8ff', '#b18cff'];

function glowTexture() {
  const c = makeCanvas(128, 128);
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.18, 'rgba(255,255,255,0.75)');
  gr.addColorStop(0.45, 'rgba(255,255,255,0.18)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return canvasTexture(c);
}

export function buildTasks(ctx) {
  const { scene, W, audio, sparks, interactive, isVR } = ctx;
  const T = { stage: 'idle', points: 0 };
  const root = W.benchRoot;
  const uTime = { value: 0 };
  const glowTex = glowTexture();
  let elapsed = 0;
  const anims = []; // {t, dur, fn, done}
  const anim = (dur, fn, done) => anims.push({ t: 0, dur, fn, done });
  const wpos = (o) => o.getWorldPosition(new V3());

  // ───────── 안내 카드 ─────────
  const cc = makeCanvas(880, 300);
  const cx = cc.getContext('2d');
  const ctex = canvasTexture(cc);
  const card = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.15), new THREE.MeshBasicMaterial({ map: ctex, transparent: true }));
  card.position.set(0, BENCH_TOP + 0.47, BENCH_Z - 0.34);
  card.rotation.x = -0.12;
  card.visible = false;
  root.add(card);
  function drawCard(tag, title, sub, done = 0, total = 0, accent = '#c9873a') {
    cx.clearRect(0, 0, 880, 300);
    cx.fillStyle = 'rgba(243,234,216,0.94)';
    cx.beginPath();
    cx.roundRect(6, 6, 868, 288, 30);
    cx.fill();
    cx.strokeStyle = 'rgba(90,60,30,0.3)';
    cx.lineWidth = 4;
    cx.stroke();
    cx.textBaseline = 'top';
    cx.textAlign = 'left';
    cx.fillStyle = accent;
    cx.font = `700 30px ${FONT}`;
    cx.fillText(tag, 44, 30);
    cx.fillStyle = '#2f2318';
    cx.font = `700 50px ${FONT}`;
    cx.fillText(title, 44, 74);
    cx.fillStyle = '#7a6248';
    cx.font = `400 30px ${FONT}`;
    const l = wrapText(cx, sub, 800);
    l.slice(0, 2).forEach((s, i) => cx.fillText(s, 44, 146 + i * 40));
    if (total > 0) {
      const r = 13, gap = Math.min(44, 780 / total);
      for (let i = 0; i < total; i++) {
        cx.beginPath();
        cx.arc(44 + r + i * gap, 254, r, 0, Math.PI * 2);
        cx.fillStyle = i < done ? accent : 'rgba(90,60,30,0.18)';
        cx.fill();
      }
      cx.fillStyle = '#2f2318';
      cx.font = `700 30px ${FONT}`;
      cx.textAlign = 'right';
      cx.fillText(`${done} / ${total}`, 836, 238);
    }
    ctex.needsUpdate = true;
  }
  function popCard() {
    card.visible = true;
    anim(0.45, (k) => card.scale.setScalar(Math.max(0.001, outBack(k))));
  }
  T.hideCard = () => { anim(0.3, (k) => card.scale.setScalar(Math.max(0.001, 1 - k)), () => (card.visible = false)); };

  // 등장 애니메이션 (탄성)
  function appear(obj, delay = 0, dur = 0.6) {
    obj.visible = true;
    obj.scale.setScalar(0.001);
    anim(delay + dur, (k) => {
      const x = clamp01((k * (delay + dur) - delay) / dur);
      obj.scale.setScalar(Math.max(0.001, x <= 0 ? 0 : outBack(x)));
    });
  }

  // 충격 고리 (평평하게 퍼지는 빛 고리) 풀
  const ringGeo = new THREE.RingGeometry(0.8, 1, 48);
  const rings = [];
  for (let i = 0; i < 10; i++) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.visible = false;
    scene.add(m);
    rings.push(m);
  }
  let ringIdx = 0;
  function shockRing(pos, color, size = 0.12, flat = true, dur = 0.45) {
    const m = rings[ringIdx++ % rings.length];
    m.visible = true;
    m.position.copy(pos);
    m.material.color.set(color);
    if (flat) m.rotation.set(-Math.PI / 2, 0, 0);
    else m.lookAt(ctx.headPos());
    anim(dur, (k) => {
      m.scale.setScalar(0.01 + size * (1 - Math.pow(1 - k, 3)));
      m.material.opacity = (1 - k) * 0.9;
    }, () => (m.visible = false));
  }

  // ═════════ 1. 비눗방울 ═════════
  const bubbleMat = new THREE.ShaderMaterial({
    uniforms: { uTime, uGold: { value: 0 } },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vN; varying vec3 vW; varying float vSeed;
      void main() {
        vec3 c = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vSeed = fract(sin(dot(c, vec3(12.9, 78.2, 37.7))) * 4375.5);
        vec3 p = position * (1.0 + 0.045 * sin(uTime * 7.0 + position.y * 40.0 + vSeed * 20.0) + 0.03 * sin(uTime * 5.3 + position.x * 30.0));
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 w = modelMatrix * vec4(p, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uGold;
      varying vec3 vN; varying vec3 vW; varying float vSeed;
      void main() {
        vec3 n = normalize(vN);
        vec3 v = normalize(cameraPosition - vW);
        float f = 1.0 - abs(dot(n, v));
        // 얇은 막 간섭색: 두께가 흐르며 무지개가 돈다
        float th = f * 2.4 + vW.y * 9.0 + uTime * 0.35 + vSeed * 6.0 + sin(vW.x * 30.0 + uTime) * 0.15;
        vec3 irid = 0.5 + 0.5 * cos(6.2831 * (th + vec3(0.0, 0.33, 0.67)));
        irid = mix(irid, vec3(1.0, 0.78, 0.35), uGold * 0.75);
        float a = 0.05 + 0.75 * pow(f, 2.2);
        vec3 col = irid * (0.35 + 1.25 * pow(f, 1.6));
        vec3 L = normalize(vec3(0.25, 1.0, 0.35));
        float sp = pow(max(dot(n, normalize(L + v)), 0.0), 90.0);
        float sp2 = pow(max(dot(n, normalize(vec3(-0.6, 0.3, 0.6) + v)), 0.0), 40.0);
        col += vec3(1.0) * (sp * 3.0 + sp2 * 0.6);
        a = clamp(a + sp + sp2 * 0.3, 0.0, 1.0);
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const goldMat = bubbleMat.clone();
  goldMat.uniforms.uTime = uTime;
  goldMat.uniforms.uGold.value = 1;
  const sphGeo = new THREE.SphereGeometry(1, 32, 24);
  const hitGeo = new THREE.SphereGeometry(1, 8, 6);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });

  // 방울 기계: 황동 나팔
  const brass = new THREE.MeshStandardMaterial({ color: '#b8913f', roughness: 0.28, metalness: 0.85 });
  const machine = new THREE.Group();
  machine.position.set(-0.56, BENCH_TOP, BENCH_Z + 0.23);
  {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.03, 32), brass);
    base.position.y = 0.015;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.12, 16), brass);
    neck.position.y = 0.09;
    const pts = [];
    for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector2(0.012 + Math.pow(t, 2.2) * 0.05, t * 0.07)); }
    const bell = new THREE.Mesh(new THREE.LatheGeometry(pts, 40), new THREE.MeshStandardMaterial({ color: '#c9a04a', roughness: 0.22, metalness: 0.9, side: THREE.DoubleSide }));
    bell.position.y = 0.15;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.004, 10, 40), brass);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.22;
    machine.add(base, neck, bell, rim);
    machine.rotation.set(-0.25, 0, -0.35);
    machine.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }
  machine.visible = false;
  root.add(machine);
  const nozzleLocal = new V3(0, 0.215, 0);
  const film = new THREE.Mesh(sphGeo, bubbleMat);
  film.visible = false;
  machine.add(film);
  film.position.copy(nozzleLocal);

  const bubbles = [];
  let pops = 0, spawnT = 0, emitted = 0, filmSize = 0.05;
  function spawnBubble() {
    const gold = emitted > 0 && emitted % 5 === 4;
    const r = gold ? 0.075 : 0.035 + Math.random() * 0.03;
    const m = new THREE.Mesh(sphGeo, gold ? goldMat : bubbleMat);
    m.scale.setScalar(r);
    m.renderOrder = 6;
    const p = machine.localToWorld(nozzleLocal.clone());
    m.position.copy(p);
    const hit = new THREE.Mesh(hitGeo, hitMat);
    hit.scale.setScalar(1.7);
    m.add(hit);
    scene.add(m);
    // 사용자 앞쪽 공중으로 떠오르게
    const head = ctx.headPos();
    const tgt = new V3((Math.random() - 0.5) * 0.9, head.y - 0.25 + Math.random() * 0.45, BENCH_Z + 0.35 + (Math.random() - 0.5) * 0.35);
    if (pops > 6) tgt.x *= 1.6; // 뒤로 갈수록 넓게 퍼진다
    const vel = tgt.sub(p).normalize().multiplyScalar(0.28 + Math.random() * 0.1);
    vel.y += 0.08;
    const b = { m, hit, r, vel, age: 0, life: 15, gold, seed: Math.random() * 100 };
    hit.userData.onSelect = (h, src) => popBubble(b, src);
    interactive.add(hit);
    bubbles.push(b);
    emitted++;
  }
  function removeBubble(b) {
    interactive.delete(b.hit);
    scene.remove(b.m);
    const i = bubbles.indexOf(b);
    if (i >= 0) bubbles.splice(i, 1);
  }
  function popBubble(b, src, count = true) {
    if (!bubbles.includes(b)) return;
    const p = b.m.position.clone();
    removeBubble(b);
    ctx.firstAction();
    audio.pop(p, b.r);
    audio.haptic(src?.inputSource, b.gold ? 0.6 : 0.3, b.gold ? 60 : 25);
    const hue = Math.random();
    for (let k = 0; k < 3; k++) {
      const c = new THREE.Color().setHSL((hue + k * 0.33) % 1, 0.9, 0.7);
      sparks.burst(p, { count: b.gold ? 40 : 14, color: c, speed: b.gold ? 1.6 : 0.8, up: 0.1, life: b.gold ? 1.2 : 0.6, size: b.gold ? 0.012 : 0.007, gravity: -0.6, drag: 2.2, hemi: false });
    }
    shockRing(p, b.gold ? '#ffd27a' : '#bfe9ff', b.r * 2.6, false, 0.25);
    if (b.gold) {
      audio.glass(p, 1046.5, 0.6);
      audio.glass(p, 1568, 0.4);
      shockRing(p, '#ffb35c', 0.4, false, 0.5);
    }
    if (!count || T.stage !== 'bubbles') return;
    pops++;
    drawCard('보정 1 / 3 · 시각', '떠오르는 방울을 터뜨리세요', isVR() ? '손으로 직접 톡 건드려도 되고, 가리키고 트리거를 당겨도 됩니다.' : '방울을 클릭하세요. 드래그하면 둘러볼 수 있어요.', pops, POP_GOAL, '#c9873a');
    if (pops === Math.ceil(POP_GOAL / 2)) ctx.progress();
    if (pops >= POP_GOAL) finishStage('bubbles');
  }
  function updateBubbles(dt) {
    const emitting = T.stage === 'bubbles';
    if (emitting) {
      spawnT += dt;
      // 다음 방울이 나팔 끝에서 부풀어 오른다 (예비 동작)
      const interval = pops < 4 ? 1.1 : 0.8;
      const k = clamp01(spawnT / interval);
      film.visible = true;
      film.scale.setScalar(0.004 + filmSize * k * k);
      if (spawnT > interval && bubbles.length < 8) {
        spawnT = 0;
        spawnBubble();
        filmSize = 0.035 + Math.random() * 0.03;
        audio.pop(wpos(film), 0.09);
      }
    } else film.visible = false;
    const center = new V3(0, ctx.headPos().y - 0.1, BENCH_Z + 0.35);
    for (const b of [...bubbles]) {
      b.age += dt;
      const t = elapsed + b.seed;
      b.vel.x += Math.sin(t * 0.9) * 0.05 * dt;
      b.vel.z += Math.cos(t * 0.7) * 0.05 * dt;
      b.vel.y += (0.025 - b.vel.y) * 0.6 * dt;
      const off = center.clone().sub(b.m.position);
      if (off.length() > 0.75) b.vel.addScaledVector(off.normalize(), 0.12 * dt);
      b.vel.multiplyScalar(Math.exp(-0.35 * dt));
      b.m.position.addScaledVector(b.vel, dt);
      if (b.age > b.life || b.m.position.y > 2.3) popBubble(b, null, false);
      else if (!emitting && b.age > 0.3) { b.life = Math.min(b.life, b.age + 0.4 + Math.random() * 0.8); }
    }
  }

  // ═════════ 2. 반딧불 + 유리병 ═════════
  const jar = new THREE.Group();
  jar.position.set(0.55, BENCH_TOP, BENCH_Z + 0.24);
  const jarGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.06, 0.15, 40, 1, true),
    new THREE.MeshPhysicalMaterial({ color: '#e6f2ec', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.22, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false })
  );
  jarGlass.position.y = 0.078;
  const jarBottom = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.008, 40), new THREE.MeshPhysicalMaterial({ color: '#cfe0d8', roughness: 0.1, transparent: true, opacity: 0.5 }));
  jarBottom.position.y = 0.004;
  const jarLid = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.007, 10, 40), brass);
  jarLid.rotation.x = Math.PI / 2;
  jarLid.position.y = 0.155;
  const jarLight = new THREE.PointLight('#c8ff7a', 0, 1.4, 2);
  jarLight.position.y = 0.08;
  const jarGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#b8ff6a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  jarGlow.position.y = 0.08;
  jarGlow.scale.setScalar(0.35);
  jar.add(jarGlass, jarBottom, jarLid, jarLight, jarGlow);
  jar.visible = false;
  root.add(jar);
  const jarMouth = () => jar.localToWorld(new V3(0, 0.16, 0));
  const inJar = []; // 병 안에서 맴도는 빛

  const flyCoreGeo = new THREE.SphereGeometry(0.011, 12, 8);
  function makeFly() {
    const g = new THREE.Group();
    const core = new THREE.Mesh(flyCoreGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 3.2, 1.2) }));
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#c8ff6a', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.setScalar(0.16);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#7dff9a', transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.scale.setScalar(0.5);
    const hit = new THREE.Mesh(hitGeo, hitMat);
    hit.scale.setScalar(0.11);
    g.add(core, glow, halo, hit);
    scene.add(g);
    return { g, core, glow, halo, hit };
  }
  // 방 곳곳: 창(앞) → 선반(뒤) → 시계(오른쪽) → 문(왼쪽)
  function anchors() {
    const head = ctx.headPos();
    const near = (obj, k, dy) => {
      const p = wpos(obj).lerp(new V3(head.x, p0y, head.z), k);
      p.y = THREE.MathUtils.clamp(p.y + dy, 1.0, 2.0);
      return p;
    };
    const p0y = head.y;
    return [
      near(W.window.group, 0.45, 0.15).add(new V3(0.5, 0, 0)),
      near(W.shelf.group, 0.5, 1.2),
      near(W.clock.group, 0.45, -0.4),
      near(W.door.hinge, 0.5, 1.3),
    ];
  }
  let flies = [], caught = 0, flyAnchors = [], flyNext = 0, chirpT = 0;
  const bez = (a, c, b, t) => a.clone().multiplyScalar((1 - t) * (1 - t)).addScaledVector(c, 2 * (1 - t) * t).addScaledVector(b, t * t);
  function releaseFly(i) {
    const f = makeFly();
    f.anchor = flyAnchors[i];
    f.state = 'out';
    f.t = 0;
    f.from = jarMouth();
    f.ctrl = f.from.clone().lerp(f.anchor, 0.5).add(new V3(0, 0.6, 0));
    f.seed = Math.random() * 10;
    f.g.position.copy(f.from);
    f.hit.userData.onSelect = (h, src) => catchFly(f, src);
    flies.push(f);
    audio.chirp(f.from);
    sparks.burst(f.from, { count: 30, color: '#c8ff6a', speed: 0.6, up: 0.6, life: 0.9, size: 0.008, gravity: -0.3, drag: 2 });
  }
  function catchFly(f, src) {
    if (f.state !== 'idle' && f.state !== 'out') return;
    ctx.firstAction();
    interactive.delete(f.hit);
    f.state = 'in';
    f.t = 0;
    f.from = f.g.position.clone();
    f.ctrl = f.from.clone().lerp(jarMouth(), 0.5).add(new V3(0, 0.5, 0));
    audio.glass(f.from, 1568, 0.5);
    audio.haptic(src?.inputSource, 0.5, 70);
    sparks.burst(f.from, { count: 60, color: '#d8ff8a', speed: 1.2, up: 0.2, life: 1.0, size: 0.01, gravity: -0.2, drag: 2, hemi: false });
    shockRing(f.from, '#c8ff6a', 0.35, false, 0.4);
  }
  function landFly(f) {
    flies = flies.filter((x) => x !== f);
    scene.remove(f.g);
    caught++;
    const p = jarMouth();
    audio.sparkleUp(p);
    sparks.burst(p, { count: 50, color: '#c8ff6a', speed: 0.7, up: 1.0, life: 1.1, size: 0.009, gravity: -0.8, drag: 1.6 });
    shockRing(p.clone().setY(p.y - 0.16 + 0.002), '#c8ff6a', 0.22, true, 0.5);
    const dot = new THREE.Mesh(flyCoreGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 3, 1.1) }));
    dot.userData.seed = Math.random() * 10;
    jar.add(dot);
    inJar.push(dot);
    anim(0.5, (k) => { jarLight.intensity = 0.25 * (caught - 1) + 0.25 * k + 0.6 * Math.sin(k * Math.PI); jarGlow.material.opacity = Math.min(0.9, 0.18 * caught + 0.5 * Math.sin(k * Math.PI)); });
    drawCard('보정 2 / 3 · 공간', '빛을 잡아 유리병에 담으세요', '소리가 나는 쪽을 둘러보세요. 멀리 있어도 가리켜서 잡을 수 있어요.', caught, FLY_GOAL, '#6fae3a');
    if (caught === FLY_GOAL / 2) ctx.progress();
    if (caught >= FLY_GOAL) finishStage('flies');
    else flyNext = 0.7;
  }
  function updateFlies(dt) {
    if (T.stage === 'flies' && flies.length === 0 && caught < FLY_GOAL) {
      flyNext -= dt;
      if (flyNext <= 0) { releaseFly(caught); flyNext = 99; }
    }
    for (const f of [...flies]) {
      f.t += dt;
      const blink = 0.75 + 0.25 * Math.sin(elapsed * 6 + f.seed) + 0.2 * Math.sin(elapsed * 17 + f.seed);
      f.glow.scale.setScalar(0.13 * blink + 0.03);
      f.halo.material.opacity = 0.22 * blink;
      if (f.state === 'out') {
        const k = clamp01(f.t / 1.5);
        const e = 1 - Math.pow(1 - k, 3);
        f.g.position.copy(bez(f.from, f.ctrl, f.anchor, e));
        if (Math.random() < 0.7) sparks.burst(f.g.position, { count: 2, color: '#c8ff6a', speed: 0.05, life: 0.8, size: 0.006, gravity: -0.05, drag: 1 });
        if (k >= 1) { f.state = 'idle'; f.t = 0; interactive.add(f.hit); }
      } else if (f.state === 'idle') {
        const s = f.seed, t = elapsed;
        f.g.position.set(
          f.anchor.x + Math.sin(t * 0.9 + s) * 0.14 + Math.sin(t * 2.3 + s) * 0.03,
          f.anchor.y + Math.sin(t * 1.3 + s * 2) * 0.09,
          f.anchor.z + Math.cos(t * 0.7 + s) * 0.14
        );
        if (Math.random() < 0.25) sparks.burst(f.g.position, { count: 1, color: '#c8ff6a', speed: 0.03, life: 0.7, size: 0.005, gravity: -0.03, drag: 1 });
        chirpT -= dt;
        if (chirpT <= 0) { chirpT = 1.5; audio.chirp(f.g.position); }
      } else if (f.state === 'in') {
        const k = clamp01(f.t / 0.95);
        const e = k * k * (3 - 2 * k);
        f.g.position.copy(bez(f.from, f.ctrl, jarMouth(), e));
        f.g.scale.setScalar(1 - 0.5 * e);
        sparks.burst(f.g.position, { count: 4, color: '#e2ff9a', speed: 0.1, life: 0.6, size: 0.008, gravity: 0, drag: 1 });
        if (k >= 1) landFly(f);
      }
    }
    inJar.forEach((d, i) => {
      const s = d.userData.seed, t = elapsed * (0.8 + i * 0.15);
      d.position.set(Math.cos(t + s) * 0.03, 0.05 + 0.04 * (0.5 + 0.5 * Math.sin(t * 1.7 + s)), Math.sin(t + s) * 0.03);
    });
    if (caught > 0) jarLight.intensity = 0.25 * caught * (0.85 + 0.15 * Math.sin(elapsed * 3));
  }

  // ═════════ 3. 크리스털 종 ═════════
  const chimes = new THREE.Group();
  chimes.visible = false;
  root.add(chimes);
  const bars = [];
  const heights = [0.17, 0.15, 0.13, 0.115, 0.1];
  for (let i = 0; i < 5; i++) {
    const g = new THREE.Group();
    const x = (i - 2) * 0.115;
    g.position.set(x, BENCH_TOP + 0.012, BENCH_Z - 0.04 - 0.05 * (1 - Math.pow((i - 2) / 2, 2)));
    const h = heights[i];
    const col = new THREE.Color(BAR_COL[i]);
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, h, 6), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.12, roughness: 0.06, metalness: 0.15, transparent: true, opacity: 0.82 }));
    shell.position.y = h / 2;
    const coreMat = new THREE.MeshBasicMaterial({ color: col.clone() });
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, h * 0.86, 8), coreMat);
    core.position.y = h / 2;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.03, 6), shell.material);
    tip.position.y = h + 0.015;
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.038, 0.008, 24), brass);
    pad.position.y = 0.004;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: col, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.position.y = h * 0.6;
    glow.scale.setScalar(0.32);
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, h + 0.06, 8), hitMat);
    hit.position.y = h / 2;
    const body = new THREE.Group();
    body.add(shell, core, tip, glow, hit);
    g.add(pad, body);
    shell.castShadow = true;
    chimes.add(g);
    const bar = { i, g, body, shell, core, coreMat, glow, hit, h, col, glowV: 0, bounce: 0, bv: 0, cool: 0, inside: false };
    hit.userData.onSelect = (hh, src) => strike(bar, src, true);
    bars.push(bar);
  }
  let seq = [], round = 0, inputIdx = 0, demoQ = [], demoT = 0, fails = 0, chimeLock = true;
  function lightBar(bar, strong = 1) {
    bar.glowV = strong;
    bar.bv += 2.2 * strong;
    const top = wpos(bar.body).add(new V3(0, bar.h, 0));
    audio.glass(top, NOTES[bar.i], strong);
    sparks.burst(top, { count: Math.round(26 * strong), color: bar.col, speed: 0.7, up: 0.9, life: 1.0, size: 0.009, gravity: -1.2, drag: 1.4 });
    shockRing(wpos(bar.g).add(new V3(0, 0.01, 0)), bar.col, 0.16, true, 0.5);
  }
  function strike(bar, src, byRay) {
    if (T.stage !== 'chimes' || bar.cool > 0) return;
    bar.cool = 0.22;
    ctx.firstAction();
    audio.haptic(src?.inputSource, 0.45, 40);
    lightBar(bar, 1);
    if (chimeLock) return; // 시범 중에는 소리만
    if (bar.i === seq[inputIdx]) {
      inputIdx++;
      drawCard('보정 3 / 3 · 소리', '따라 치세요', '빛났던 순서대로 종을 치세요.', inputIdx, seq.length, '#8a6cd6');
      if (inputIdx >= seq.length) roundDone();
    } else {
      fails++;
      chimeLock = true;
      audio.wrong(wpos(bar.g));
      for (const b of bars) b.bv -= 0.8;
      drawCard('보정 3 / 3 · 소리', '괜찮아요, 다시 한 번', '한 번 더 보여 드릴게요.', 0, seq.length, '#8a6cd6');
      setTimeout(() => playDemo(), 1100);
    }
  }
  function playDemo() {
    chimeLock = true;
    inputIdx = 0;
    drawCard('보정 3 / 3 · 소리', '잘 보세요…', '종이 빛나는 순서를 기억하세요.', 0, seq.length, '#8a6cd6');
    demoQ = [...seq];
    demoT = -0.7;
  }
  function roundDone() {
    chimeLock = true;
    round++;
    // 폭포처럼 차례로 울리고 빛 분수
    bars.forEach((b, k) => setTimeout(() => {
      lightBar(b, 0.8);
      sparks.burst(wpos(b.body).add(new V3(0, b.h, 0)), { count: 40, color: b.col, speed: 1.4, up: 2.2, life: 1.4, size: 0.01, gravity: -2.2, drag: 0.9 });
    }, k * 90));
    audio.fanfare(wpos(chimes));
    ctx.progress();
    if (round >= 2) { setTimeout(() => finishStage('chimes'), 700); return; }
    drawCard('보정 3 / 3 · 소리', '좋아요! 조금 더 길게', '다음 순서는 하나 더 깁니다.', seq.length, seq.length, '#8a6cd6');
    setTimeout(() => { seq.push(pickNote()); seq.push(pickNote()); playDemo(); }, 1600);
  }
  function pickNote() {
    let n;
    do n = Math.floor(Math.random() * 5); while (n === seq[seq.length - 1]);
    return n;
  }
  function updateChimes(dt) {
    for (const b of bars) {
      b.cool = Math.max(0, b.cool - dt);
      b.glowV *= Math.exp(-dt * 3.2);
      // 스프링: 맞으면 통통 튄다
      b.bv += (-60 * b.bounce - 7 * b.bv) * dt;
      b.bounce += b.bv * dt;
      const s = 1 + b.bounce * 0.12;
      b.body.scale.set(1 / Math.sqrt(Math.max(0.5, s)), s, 1 / Math.sqrt(Math.max(0.5, s)));
      b.body.rotation.y += dt * (0.3 + b.glowV * 6);
      const hint = !chimeLock && fails >= 2 && T.stage === 'chimes' && seq[inputIdx] === b.i ? 0.25 + 0.2 * Math.sin(elapsed * 6) : 0;
      const gv = Math.max(b.glowV, hint);
      b.coreMat.color.copy(b.col).multiplyScalar(1 + gv * 4);
      b.shell.material.emissiveIntensity = 0.12 + gv * 1.6;
      b.glow.material.opacity = gv * 0.9;
    }
    if (demoQ.length) {
      demoT += dt;
      if (demoT >= 0) {
        demoT = -0.62;
        lightBar(bars[demoQ.shift()], 1);
        if (!demoQ.length) setTimeout(() => {
          chimeLock = false;
          drawCard('보정 3 / 3 · 소리', '따라 치세요', isVR() ? '손으로 종을 직접 쳐도 되고, 가리키고 트리거를 당겨도 됩니다.' : '빛났던 순서대로 종을 클릭하세요.', 0, seq.length, '#8a6cd6');
        }, 450);
      }
    }
  }

  // ═════════ 단계 진행 ═════════
  function startStage(s) {
    T.stage = s;
    if (s === 'bubbles') {
      appear(machine, 0.1, 0.7);
      popCard();
      drawCard('보정 1 / 3 · 시각', '떠오르는 방울을 터뜨리세요', isVR() ? '손으로 직접 톡 건드려도 되고, 가리키고 트리거를 당겨도 됩니다.' : '방울을 클릭하세요. 드래그하면 둘러볼 수 있어요.', 0, POP_GOAL, '#c9873a');
      spawnT = 0.4;
    } else if (s === 'flies') {
      appear(jar, 0, 0.7);
      flyAnchors = anchors();
      flyNext = 1.2;
      drawCard('보정 2 / 3 · 공간', '빛을 잡아 유리병에 담으세요', '소리가 나는 쪽을 둘러보세요. 멀리 있어도 가리켜서 잡을 수 있어요.', 0, FLY_GOAL, '#6fae3a');
    } else if (s === 'chimes') {
      appear(chimes, 0, 0.1);
      bars.forEach((b, k) => { b.g.scale.setScalar(0.001); anim(0.25 + k * 0.08 + 0.6, (kk) => { const x = clamp01((kk * (0.85 + k * 0.08) - k * 0.08) / 0.6); b.g.scale.setScalar(Math.max(0.001, x <= 0 ? 0 : outBack(x))); }); });
      for (const b of bars) interactive.add(b.hit);
      seq = [pickNote(), pickNote(), pickNote()];
      round = 0; fails = 0;
      setTimeout(() => playDemo(), 1300);
      drawCard('보정 3 / 3 · 소리', '잘 보세요…', '종이 빛나는 순서를 기억하세요.', 0, 3, '#8a6cd6');
    }
  }
  function finishStage(s) {
    if (T.stage !== s) return;
    T.stage = s + '-done';
    const at = s === 'bubbles' ? wpos(machine) : s === 'flies' ? jarMouth() : wpos(chimes);
    audio.fanfare(at);
    sparks.burst(at.clone().add(new V3(0, 0.15, 0)), { count: 160, color: s === 'flies' ? '#c8ff6a' : s === 'bubbles' ? '#ffd08a' : '#c9a6ff', speed: 1.6, up: 2.4, life: 1.6, size: 0.012, gravity: -2.4, drag: 0.8, jitterColor: 0.6 });
    if (s === 'bubbles') {
      ctx.progress();
      drawCard('보정 1 / 3 · 완료', '훌륭해요!', '다음 보정을 준비합니다…', POP_GOAL, POP_GOAL, '#c9873a');
      setTimeout(() => startStage('flies'), 2200);
    } else if (s === 'flies') {
      ctx.progress();
      drawCard('보정 2 / 3 · 완료', '훌륭해요!', '다음 보정을 준비합니다…', FLY_GOAL, FLY_GOAL, '#6fae3a');
      setTimeout(() => startStage('chimes'), 2200);
    } else {
      for (const b of bars) interactive.delete(b.hit);
      T.stage = 'done';
      drawCard('보정 완료', '램프가 켜졌습니다', '작업대 오른쪽의 레버를 당기세요.', 0, 0, '#a3322a');
    }
  }

  T.start = () => startStage('bubbles');
  T.levObjects = () => [machine, jar, chimes];

  // 손으로 직접 만지기 (VR): 컨트롤러 끝이 방울/종에 닿으면
  const _p = new V3();
  function touch(hands) {
    for (const h of hands) {
      for (const b of [...bubbles]) if (h.pos.distanceTo(b.m.position) < b.r + 0.035) popBubble(b, h.src);
      if (T.stage === 'flies') for (const f of flies) if (f.state === 'idle' && h.pos.distanceTo(f.g.position) < 0.09) catchFly(f, h.src);
      if (T.stage === 'chimes') {
        for (const b of bars) {
          b.body.getWorldPosition(_p);
          const dx = h.pos.x - _p.x, dz = h.pos.z - _p.z, dy = h.pos.y - _p.y;
          const inside = Math.hypot(dx, dz) < 0.04 && dy > -0.01 && dy < b.h + 0.04;
          const key = 'in' + h.id;
          if (inside && !b[key]) strike(b, h.src, false);
          b[key] = inside;
        }
      }
    }
  }

  T.update = (dt, hands) => {
    elapsed += dt;
    uTime.value = elapsed;
    for (let i = anims.length - 1; i >= 0; i--) {
      const a = anims[i];
      a.t += dt;
      const k = Math.min(1, a.t / a.dur);
      a.fn(k);
      if (k >= 1) { anims.splice(i, 1); a.done?.(); }
    }
    if (card.visible) card.position.y = BENCH_TOP + 0.47 + Math.sin(elapsed * 1.3) * 0.006;
    updateBubbles(dt);
    updateFlies(dt);
    updateChimes(dt);
    if (hands.length && (T.stage === 'bubbles' || T.stage === 'flies' || T.stage === 'chimes')) touch(hands);
  };

  // 테스트용: 다음 진행 지점까지 건너뛴다
  T.debugStep = () => {
    if (T.stage === 'bubbles') { const goal = pops < POP_GOAL / 2 ? POP_GOAL / 2 : POP_GOAL; while (pops < goal) { if (!bubbles.length) spawnBubble(); popBubble(bubbles[0], null); } }
    else if (T.stage === 'flies') { const goal = caught < FLY_GOAL / 2 ? FLY_GOAL / 2 : FLY_GOAL; while (caught < goal) { const f = flies[0] || (releaseFly(caught), flies[flies.length - 1]); catchFly(f, null); landFly(f); } }
    else if (T.stage === 'chimes') { chimeLock = false; demoQ = []; inputIdx = 0; for (const n of seq) strike(bars[n], null, true), (bars[n].cool = 0); }
  };
  return T;
}
