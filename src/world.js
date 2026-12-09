// 보정실의 공간: 1960년대풍 지각 실험실 + 레버 뒤의 거대한 아카이브
// 좌표: 미터, 사용자는 원점 근처에서 -z(작업대)를 바라본다.
import * as THREE from 'three';
import { makeCanvas, canvasTexture, FONT, Panel } from './ui.js';

export const HALF = 2.0; // 방 반폭 (4m x 4m)
export const CEIL0 = 2.6; // 처음 천장 높이
export const BENCH_TOP = 0.75;
export const BENCH_Z = -0.6;

// 블록 6개: 모양 + 색으로 짝을 찾는다 (Norman 2013 시그니파이어)
export const SHAPES = [
  { id: 0, segs: 32, color: '#b5523b', where: 'bench' },
  { id: 1, segs: 4, color: '#3d5a9e', where: 'bench' },
  { id: 2, segs: 3, color: '#c9a227', where: 'shelf' },
  { id: 3, segs: 5, color: '#5b8a3c', where: 'shelf' },
  { id: 4, segs: 6, color: '#3b8a8a', where: 'shelf' },
  { id: 5, segs: 8, color: '#7a4b7a', where: 'shelf' },
];
const BLOCK_R = 0.036;
const BLOCK_H = 0.05;

function mat(color, rough = 0.8, metal = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
}

function box(w, h, d, material) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.castShadow = false;
  m.receiveShadow = true;
  return m;
}

// ── 절차적 텍스처 ──
function woodFloorTexture() {
  const c = makeCanvas(512, 512);
  const ctx = c.getContext('2d');
  const rows = 8;
  for (let r = 0; r < rows; r++) {
    let x = -Math.random() * 200;
    while (x < 512) {
      const len = 180 + Math.random() * 220;
      const l = 34 + Math.random() * 4; // 낮은 대비 (Lee & Aronson 1974: 고대비 줄무늬 피하기)
      ctx.fillStyle = `hsl(28, 30%, ${l}%)`;
      ctx.fillRect(x, r * 64, len, 64);
      ctx.fillStyle = 'rgba(30,18,10,0.18)';
      ctx.fillRect(x, r * 64, 2, 64);
      x += len;
    }
    ctx.fillStyle = 'rgba(30,18,10,0.2)';
    ctx.fillRect(0, r * 64, 512, 2);
  }
  const t = canvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  return t;
}

function wallpaperTexture() {
  const c = makeCanvas(512, 512);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e4d6bb';
  ctx.fillRect(0, 0, 512, 512);
  // 낮은 대비의 줄무늬 + 작은 문양 (Lee & Aronson 1974: 고대비 줄무늬는 몸의 흔들림을 부른다)
  for (let x = 0; x < 512; x += 64) {
    ctx.fillStyle = 'rgba(160,128,88,0.10)';
    ctx.fillRect(x, 0, 22, 512);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(x + 24, 0, 3, 512);
  }
  ctx.fillStyle = 'rgba(150,110,70,0.16)';
  for (let y = 16; y < 512; y += 64) for (let x = 43; x < 512; x += 64) {
    const yy = y + ((x / 64) % 2) * 32;
    ctx.beginPath();
    ctx.moveTo(x, yy - 7); ctx.lineTo(x + 5, yy); ctx.lineTo(x, yy + 7); ctx.lineTo(x - 5, yy); ctx.fill();
  }
  const t = canvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 2.6);
  return t;
}

function wainscotTexture() {
  const c = makeCanvas(1024, 256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#26443a';
  ctx.fillRect(0, 0, 1024, 256);
  const n = 5, w = 1024 / n;
  for (let i = 0; i < n; i++) {
    const x = i * w + 18, y = 26, pw = w - 36, ph = 256 - 52;
    ctx.fillStyle = '#2d5145';
    ctx.fillRect(x, y, pw, ph);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(x, y + ph); ctx.lineTo(x + pw, y + ph); ctx.lineTo(x + pw, y); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.moveTo(x, y + ph); ctx.lineTo(x, y); ctx.lineTo(x + pw, y); ctx.stroke();
    ctx.strokeStyle = 'rgba(214,176,98,0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 14, y + 14, pw - 28, ph - 28);
  }
  return canvasTexture(c);
}

function rugTexture() {
  const c = makeCanvas(1024, 700);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#4a1d1a';
  ctx.fillRect(0, 0, 1024, 700);
  const band = (inset, col, w) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.strokeRect(inset, inset, 1024 - inset * 2, 700 - inset * 2); };
  band(18, '#9c7a45', 8);
  band(48, '#1c2538', 40);
  band(76, '#9c7a45', 3);
  ctx.fillStyle = '#9c7a45';
  for (let x = 70; x < 960; x += 36) { ctx.beginPath(); ctx.arc(x, 48, 6, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(x, 652, 6, 0, 7); ctx.fill(); }
  // 가운데 메달리온
  ctx.save();
  ctx.translate(512, 350);
  for (let k = 0; k < 4; k++) {
    ctx.fillStyle = ['#1c2538', '#8a6b3e', '#6a2a22', '#b59f7a'][k];
    const r = 150 - k * 34;
    ctx.beginPath();
    for (let a = 0; a <= 16; a++) {
      const ang = (a / 16) * Math.PI * 2, rr = a % 2 ? r * 0.78 : r;
      ctx.lineTo(Math.cos(ang) * rr * 1.25, Math.sin(ang) * rr * 0.8);
    }
    ctx.fill();
  }
  ctx.restore();
  // 직조 느낌의 잡음
  const img = ctx.getImageData(0, 0, 1024, 700);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 22;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
  return canvasTexture(c);
}

function walnutTexture() {
  const c = makeCanvas(512, 256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#4e301d';
  ctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 90; i++) {
    const y = Math.random() * 256;
    ctx.strokeStyle = `rgba(${Math.random() < 0.5 ? '30,16,8' : '120,78,44'},${0.12 + Math.random() * 0.18})`;
    ctx.lineWidth = 0.6 + Math.random() * 2.2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) ctx.lineTo(x, y + Math.sin(x * 0.012 + i) * 5);
    ctx.stroke();
  }
  return canvasTexture(c);
}

// 창밖 풍경 A(낮의 정원) / B(저녁 바다)
function windowView(kind) {
  const c = makeCanvas(512, 410);
  const ctx = c.getContext('2d');
  if (kind === 'A') {
    let g = ctx.createLinearGradient(0, 0, 0, 410);
    g.addColorStop(0, '#9fc6e6');
    g.addColorStop(0.65, '#dbe9f2');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 410);
    ctx.fillStyle = '#8fae7c';
    ctx.beginPath();
    ctx.moveTo(0, 260);
    ctx.quadraticCurveTo(180, 200, 330, 250);
    ctx.quadraticCurveTo(430, 280, 512, 235);
    ctx.lineTo(512, 410);
    ctx.lineTo(0, 410);
    ctx.fill();
    ctx.fillStyle = '#5f8a55';
    ctx.fillRect(0, 300, 512, 110);
    for (const [x, y, r] of [[90, 250, 46], [150, 262, 34], [380, 240, 52], [440, 262, 30]]) {
      ctx.fillStyle = '#5d4632';
      ctx.fillRect(x - 5, y, 10, 60);
      ctx.fillStyle = '#4c7a45';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    let g = ctx.createLinearGradient(0, 0, 0, 410);
    g.addColorStop(0, '#6d7fb0');
    g.addColorStop(0.55, '#f0a77a');
    g.addColorStop(0.62, '#f6c48d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 410);
    ctx.fillStyle = '#ffe3b0';
    ctx.beginPath();
    ctx.arc(330, 250, 40, 0, Math.PI * 2);
    ctx.fill();
    g = ctx.createLinearGradient(0, 255, 0, 410);
    g.addColorStop(0, '#4f6f9a');
    g.addColorStop(1, '#2c4466');
    ctx.fillStyle = g;
    ctx.fillRect(0, 255, 512, 155);
    ctx.fillStyle = 'rgba(255,220,170,0.5)';
    for (let i = 0; i < 9; i++) ctx.fillRect(300 + Math.random() * 60 - 30, 265 + i * 14, 40 + Math.random() * 30, 3);
  }
  return canvasTexture(c);
}

function clockFace() {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f4efe3';
  ctx.beginPath();
  ctx.arc(128, 128, 126, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2a2018';
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const r1 = i % 5 === 0 ? 100 : 110;
    ctx.save();
    ctx.translate(128 + Math.sin(a) * r1, 128 - Math.cos(a) * r1);
    ctx.rotate(a);
    ctx.fillRect(-1.5, 0, i % 5 === 0 ? 5 : 3, i % 5 === 0 ? 14 : 7);
    ctx.restore();
  }
  ctx.font = `700 30px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  [[12, 0], [3, 1], [6, 2], [9, 3]].forEach(([n, k]) => {
    const a = (k / 4) * Math.PI * 2;
    ctx.fillText(String(n), 128 + Math.sin(a) * 78, 128 - Math.cos(a) * 78);
  });
  return canvasTexture(c);
}

function sheetTexture() {
  const c = makeCanvas(400, 520);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#efe6d2';
  ctx.fillRect(0, 0, 400, 520);
  ctx.fillStyle = '#2f2318';
  ctx.font = `700 34px ${FONT}`;
  ctx.fillText('보정 절차', 30, 60);
  ctx.font = `400 15px ${FONT}`;
  ctx.fillText('PERCEPTUAL CALIBRATION · FORM 7-B', 30, 90);
  ctx.fillRect(30, 104, 340, 2);
  ctx.font = `400 25px ${FONT}`;
  const lines = [
    '1. 작업대의 블록 2개를',
    '    같은 모양의 홈에 끼운다',
    '',
    '2. 뒤쪽 선반의 블록 4개를',
    '    하나씩 가져와 끼운다',
    '',
    '3. 램프가 켜지면',
    '    레버를 당긴다',
  ];
  lines.forEach((l, i) => ctx.fillText(l, 30, 156 + i * 38));
  ctx.font = `400 16px ${FONT}`;
  ctx.fillStyle = 'rgba(47,35,24,0.6)';
  ctx.fillText('서두르지 않아도 됩니다.', 30, 490);
  return canvasTexture(c);
}

// ── 블록 / 홈 ──
function makeBlock(shape) {
  const g = new THREE.CylinderGeometry(BLOCK_R, BLOCK_R, BLOCK_H, shape.segs);
  const m = new THREE.Mesh(
    g,
    new THREE.MeshPhysicalMaterial({ color: shape.color, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.15, emissive: shape.color, emissiveIntensity: 0 })
  );
  m.castShadow = true;
  m.receiveShadow = true;
  m.userData.shape = shape;
  m.userData.kind = 'block';
  return m;
}

function makeSlot(shape) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.CylinderGeometry(BLOCK_R + 0.009, BLOCK_R + 0.009, 0.004, shape.segs),
    new THREE.MeshStandardMaterial({ color: shape.color, emissive: shape.color, emissiveIntensity: 0.25, roughness: 0.6 })
  );
  ring.receiveShadow = true;
  const hole = new THREE.Mesh(
    new THREE.CylinderGeometry(BLOCK_R + 0.002, BLOCK_R + 0.002, 0.005, shape.segs),
    mat('#24190f', 0.9)
  );
  hole.position.y = 0.0006;
  hole.receiveShadow = true;
  // 맞추기 쉽게 넉넉한 판정 영역 (Sweller 1988: 조작의 외재적 부하 줄이기)
  const hit = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.075, 0.02, 24),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  hit.position.y = 0.01;
  g.add(ring, hole, hit);
  g.userData.ring = ring;
  g.userData.hit = hit;
  g.userData.shape = shape;
  hit.userData.slot = g;
  return g;
}

export function buildWorld(scene) {
  const W = {};

  // ── 조명 ──
  const hemi = new THREE.HemisphereLight('#ffffff', '#8a7560', 0.55);
  scene.add(hemi);
  const dir = new THREE.DirectionalLight('#ffffff', 2.6);
  dir.castShadow = true;
  dir.shadow.mapSize.set(1024, 1024);
  const sc = dir.shadow.camera;
  sc.left = -1.0; sc.right = 1.0; sc.top = 1.0; sc.bottom = -1.0; sc.near = 0.3; sc.far = 7;
  dir.shadow.bias = -0.0004;
  dir.shadow.normalBias = 0.015;
  const target = new THREE.Object3D();
  target.position.set(0, BENCH_TOP, BENCH_Z);
  scene.add(target);
  dir.target = target;
  scene.add(dir);
  const fill = new THREE.PointLight('#ffffff', 3, 12, 1.5);
  fill.position.set(0, 2.3, 0.3);
  scene.add(fill);
  W.lights = { hemi, dir, fill, target };

  // ── 바닥: 방 바닥(나무)은 끝까지 고정, 바깥은 옅은 돌바닥 + 격자 ──
  // 방 바닥은 끝까지 그대로: 벽이 열리면 수면 위에 떠 있는 나무 뗏목이 된다
  const side = mat('#3b2518', 0.7);
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(HALF * 2, 0.14, HALF * 2),
    [side, side, new THREE.MeshStandardMaterial({ map: woodFloorTexture(), roughness: 0.55 }), side, side, side]
  );
  floor.position.y = -0.07;
  floor.receiveShadow = true;
  floor.userData.pointName = '바닥';
  scene.add(floor);
  W.floor = floor;

  // ── 벽 4면 (그룹: 로컬 +z가 방 안쪽, 로컬 x가 벽을 따라) ──
  const wallMat = new THREE.MeshStandardMaterial({ map: wallpaperTexture(), roughness: 0.92, transparent: true });
  const wainMat = new THREE.MeshStandardMaterial({ map: wainscotTexture(), roughness: 0.5 });
  const wainSide = mat('#1f3229', 0.5);
  const railMat = mat('#4a2f1e', 0.45);
  const ceilMat = new THREE.MeshStandardMaterial({ color: '#e8e1d3', roughness: 1, transparent: true, side: THREE.DoubleSide });
  W.wallMat = wallMat;
  W.ceilMat = ceilMat;
  const walls = {};
  const defs = { front: 0, back: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 };
  for (const [name, rot] of Object.entries(defs)) {
    const g = new THREE.Group();
    g.rotation.order = 'YXZ';
    g.rotation.y = rot;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), wallMat);
    m.receiveShadow = true;
    m.userData.pointName = '벽';
    g.add(m);
    g.userData.mesh = m;
    // 걸레받이 (낮은 대비)
    const base = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2, 0.92, 0.024), [wainSide, wainSide, wainSide, wainSide, wainMat, wainSide]);
    base.position.set(0, 0.46, 0.012);
    base.receiveShadow = true;
    base.userData.pointName = '벽';
    const rail = box(HALF * 2, 0.045, 0.05, railMat);
    rail.position.set(0, 0.93, 0.025);
    const crown = box(HALF * 2, 0.07, 0.06, mat('#efe4cf', 0.7));
    g.userData.crown = crown;
    g.add(base, rail, crown);
    g.userData.base = base;
    scene.add(g);
    walls[name] = g;
  }
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), ceilMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.userData.pointName = '천장';
  scene.add(ceiling);
  W.walls = walls;
  W.ceiling = ceiling;

  // 방 배치 함수: d = 벽까지 거리, ceilY = 천장 높이, op = 벽/천장 불투명도
  W.layoutRoom = (d, ceilY, op = 1) => {
    walls.front.position.set(0, 0, -d);
    walls.back.position.set(0, 0, d);
    walls.left.position.set(-d, 0, 0);
    walls.right.position.set(d, 0, 0);
    for (const g of Object.values(walls)) {
      const m = g.userData.mesh;
      m.scale.set(2 * d, ceilY, 1);
      m.position.y = ceilY / 2;
      g.userData.crown.position.set(0, ceilY - 0.035, 0.03);
    }
    ceiling.scale.set(2 * d, 2 * d, 1);
    ceiling.position.y = ceilY;
    if (W.lamp) {
      const len = ceilY - 1.86 - 0.13;
      W.lamp.cord.scale.y = len;
      W.lamp.cord.position.y = 0.13 + len / 2;
    }
    wallMat.opacity = op;
    ceilMat.opacity = op;
    wallMat.depthWrite = op > 0.98;
    ceilMat.depthWrite = op > 0.98;
    const vis = op > 0.01;
    for (const g of Object.values(walls)) g.visible = vis;
    ceiling.visible = vis;
  };

  // ── 문 (왼쪽 벽) ──
  const doorG = new THREE.Group();
  const frameMat = mat('#6b4a32', 0.7);
  const postL = box(0.06, 2.12, 0.08, frameMat); postL.position.set(-0.48, 1.06, 0.04);
  const postR = box(0.06, 2.12, 0.08, frameMat); postR.position.set(0.48, 1.06, 0.04);
  const lintel = box(1.02, 0.07, 0.08, frameMat); lintel.position.set(0, 2.12, 0.04);
  const hinge = new THREE.Group();
  hinge.position.set(-0.45, 0, 0.03);
  const leaf = box(0.9, 2.05, 0.04, mat('#8b6b4b', 0.65));
  leaf.position.set(0.45, 1.03, 0);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12), mat('#b08a3e', 0.35, 0.8));
  knob.position.set(0.8, 1.0, 0.04);
  hinge.add(leaf, knob);
  doorG.add(postL, postR, lintel, hinge);
  for (const o of [postL, postR, lintel, leaf, knob]) o.userData.pointName = '문';
  walls.left.add(doorG);
  W.door = { group: doorG, hinge, xOld: 0.6, xNew: -0.9 }; // 로컬 x: 세계 z=-0.6 → z=+0.9
  doorG.position.set(W.door.xOld, 0, 0.0);
  hinge.rotation.y = -1.25; // 처음엔 열려 있다가 시작하면 닫힌다

  // ── 벽시계 (오른쪽 벽, 세계 z=-0.9) ──
  const clock = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.045, 40), mat('#3a2a1e', 0.5));
  rim.rotation.x = Math.PI / 2;
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.165, 40), new THREE.MeshStandardMaterial({ map: clockFace(), roughness: 0.6 }));
  face.position.z = 0.0235;
  const handMat = mat('#1e1610', 0.5);
  const mkHand = (w, l, m2 = handMat) => {
    const p = new THREE.Group();
    const h = box(w, l, 0.004, m2);
    h.position.y = l / 2 - 0.015;
    p.add(h);
    p.position.z = 0.03;
    clock.add(p);
    return p;
  };
  clock.add(rim, face);
  const hourH = mkHand(0.012, 0.09);
  const minH = mkHand(0.008, 0.13);
  const secH = mkHand(0.003, 0.14, mat('#a3322a', 0.5));
  clock.position.set(-0.9, 1.95, 0.03);
  walls.right.add(clock);
  for (const o of [rim, face]) o.userData.pointName = '벽시계';
  W.clock = { group: clock, hourH, minH, secH };

  // ── 창문 (앞쪽 벽, 세계 x=-0.9) ──
  const win = new THREE.Group();
  const texA = windowView('A');
  const texB = windowView('B');
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.8), new THREE.MeshBasicMaterial({ map: texA }));
  glass.position.z = 0.012;
  const wf = mat('#f0e9dc', 0.6);
  const parts = [
    [1.1, 0.06, 0, 0.43], [1.1, 0.06, 0, -0.43], [0.06, 0.92, -0.53, 0], [0.06, 0.92, 0.53, 0],
    [1.0, 0.025, 0, 0], [0.025, 0.8, 0, 0],
  ];
  for (const [w, h, x, y] of parts) {
    const p = box(w, h, 0.05, wf);
    p.position.set(x, y, 0.03);
    p.userData.pointName = '창문';
    win.add(p);
  }
  const sill = box(1.2, 0.04, 0.14, wf);
  sill.position.set(0, -0.46, 0.07);
  win.add(glass, sill);
  glass.userData.pointName = '창문';
  win.position.set(-0.9, 1.55, 0);
  walls.front.add(win);
  W.window = { group: win, glass, texA, texB };

  // ── 선반 (뒤쪽 벽, 세계 x=+0.9) ──
  const shelf = new THREE.Group();
  const shelfMat = mat('#6f5038', 0.75);
  for (const x of [-0.56, 0.56]) {
    const s = box(0.03, 1.7, 0.34, shelfMat);
    s.position.set(x, 0.85, 0.17);
    shelf.add(s);
  }
  const boardYs = [0.32, 0.78, 1.24, 1.68];
  for (const y of boardYs) {
    const b = box(1.15, 0.025, 0.34, shelfMat);
    b.position.set(0, y, 0.17);
    shelf.add(b);
  }
  shelf.traverse((o) => { if (o.isMesh) o.userData.pointName = '선반'; });
  // 원래 물건 5개
  const jarMat = new THREE.MeshStandardMaterial({ color: '#c9d6cf', roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.8 });
  const bookCols = ['#7d3b2e', '#2e4d6b', '#6b6a2e', '#4a3a5e'];
  const items = [];
  const addJar = (x, y, r, h) => {
    const j = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 20), jarMat);
    j.position.set(x, y + h / 2 + 0.0125, 0.17);
    shelf.add(j);
    return j;
  };
  const addBook = (x, y, w, h, c, lean = 0) => {
    const b = box(w, h, 0.22, mat(c, 0.8));
    b.position.set(x, y + h / 2 + 0.0125, 0.16);
    b.rotation.z = lean;
    shelf.add(b);
    return b;
  };
  items.push(addJar(-0.38, 1.24, 0.05, 0.16));
  items.push(addJar(-0.22, 1.24, 0.04, 0.12));
  items.push(addBook(0.25, 1.24, 0.05, 0.26, bookCols[0]));
  items.push(addBook(0.31, 1.24, 0.045, 0.24, bookCols[1]));
  items.push(addJar(0.3, 0.32, 0.055, 0.18));
  // 나중에 몰래 나타날 물건 3개
  const extra = [
    addBook(0.37, 1.24, 0.05, 0.25, bookCols[2], -0.08),
    addJar(-0.3, 0.32, 0.045, 0.14),
    addBook(-0.05, 1.24, 0.06, 0.22, bookCols[3]),
  ];
  for (const e of extra) { e.visible = false; e.userData.baseScale = 1; }
  for (const o of [...items, ...extra]) o.userData.pointName = '선반';
  shelf.position.set(-0.9, 0, 0);
  walls.back.add(shelf);
  W.shelf = { group: shelf, items, extra, boardY: boardYs[1] };

  // ── 작업대 (benchRoot: VR에서는 눈높이에 맞춰 통째로 올리고 내린다) ──
  const benchRoot = new THREE.Group();
  scene.add(benchRoot);
  W.benchRoot = benchRoot;
  const walnut = new THREE.MeshPhysicalMaterial({ map: walnutTexture(), roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.3 });
  const top = box(1.45, 0.05, 0.72, walnut);
  top.position.set(0, BENCH_TOP - 0.025, BENCH_Z - 0.05);
  top.castShadow = true;
  top.userData.pointName = '작업대';
  benchRoot.add(top);
  for (const [x, z] of [[-0.66, -0.3], [0.66, -0.3], [-0.66, -0.88], [0.66, -0.88]]) {
    const leg = box(0.05, BENCH_TOP - 0.05, 0.05, walnut);
    leg.position.set(x, (BENCH_TOP - 0.05) / 2, z);
    benchRoot.add(leg);
  }
  W.benchTop = top;

  // 황동 보정판 + 홈 6개
  const brass = mat('#a8843f', 0.38, 0.75);
  const plate = box(0.64, 0.012, 0.36, brass);
  plate.position.set(0, BENCH_TOP + 0.006, BENCH_Z - 0.01);
  plate.userData.pointName = '작업대';
  benchRoot.add(plate);
  W.plate = plate;
  const slotOrder = [3, 0, 5, 2, 4, 1];
  const slotPos = [];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) slotPos.push([(c - 1) * 0.19, BENCH_Z - 0.09 + r * 0.15]);
  W.slots = [];
  slotOrder.forEach((id, i) => {
    const s = makeSlot(SHAPES[id]);
    s.position.set(slotPos[i][0], BENCH_TOP + 0.012, slotPos[i][1]);
    if (SHAPES[id].segs === 4) s.rotation.y = 0; // 블록과 같은 방향
    benchRoot.add(s);
    W.slots[id] = s;
  });

  // 블록
  W.blocks = [];
  const benchSpots = [[-0.5, BENCH_Z + 0.16], [-0.36, BENCH_Z + 0.2]];
  const shelfSpots = [-0.36, -0.12, 0.12, 0.36];
  let bi = 0, si = 0;
  for (const shape of SHAPES) {
    const b = makeBlock(shape);
    if (shape.where === 'bench') {
      const [x, z] = benchSpots[bi++];
      b.position.set(x, BENCH_TOP + BLOCK_H / 2, z);
      b.rotation.y = 0.3 * bi;
      benchRoot.add(b);
    } else {
      b.position.set(shelfSpots[si++], W.shelf.boardY + 0.0125 + BLOCK_H / 2, 0.17);
      shelf.add(b);
    }
    b.userData.home = { parent: b.parent, pos: b.position.clone(), rot: b.rotation.clone() };
    W.blocks.push(b);
  }
  W.BLOCK_H = BLOCK_H;

  // 레버 (작업대 오른쪽) + 호박색 파일럿 램프 (Carson 2000: 시선 랜드마크)
  const lever = new THREE.Group();
  lever.position.set(0.5, BENCH_TOP, BENCH_Z - 0.06);
  const lbase = box(0.1, 0.07, 0.16, mat('#2e241c', 0.5, 0.3));
  lbase.position.y = 0.035;
  const pivot = new THREE.Group();
  pivot.position.set(0, 0.07, 0);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.22, 12), mat('#9a9a9a', 0.3, 0.9));
  rod.position.y = 0.11;
  const handle = new THREE.Mesh(new THREE.SphereGeometry(0.03, 18, 14), mat('#2a1712', 0.35));
  handle.position.y = 0.23;
  pivot.add(rod, handle);
  pivot.rotation.x = -0.35;
  const lamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.016, 16, 12),
    new THREE.MeshStandardMaterial({ color: '#5a3a12', emissive: '#ffae2e', emissiveIntensity: 0 })
  );
  lamp.position.set(0, 0.075, 0.07);
  const leverHit = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.32, 0.18),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  leverHit.position.y = 0.16;
  lever.add(lbase, pivot, lamp, leverHit);
  for (const o of [lbase, rod, handle]) o.castShadow = true;
  benchRoot.add(lever);
  W.lever = { group: lever, pivot, lamp, hit: leverHit, handle };

  // 종 (작업대 왼쪽 뒤)
  const bell = new THREE.Group();
  bell.position.set(-0.52, BENCH_TOP, BENCH_Z - 0.2);
  const bbase = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.02, 24), mat('#3a2a1e', 0.6));
  bbase.position.y = 0.01;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.05, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), brass);
  dome.position.y = 0.02;
  const bnub = new THREE.Mesh(new THREE.SphereGeometry(0.01, 12, 8), brass);
  bnub.position.y = 0.075;
  const bellLamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.01, 12, 8),
    new THREE.MeshStandardMaterial({ color: '#5a3a12', emissive: '#ffae2e', emissiveIntensity: 0 })
  );
  bellLamp.position.set(0, 0.012, 0.07);
  const bellHit = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 0.12, 16),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  bellHit.position.y = 0.05;
  bell.add(bbase, dome, bnub, bellLamp, bellHit);
  dome.castShadow = true;
  benchRoot.add(bell);
  W.bell = { group: bell, lamp: bellLamp, hit: bellHit, dome };

  // 계기판 + 카운터 (블록마다 작은 보상: Bitgood 2013)
  const gauge = new THREE.Group();
  gauge.position.set(0.3, BENCH_TOP, BENCH_Z - 0.27);
  const gBody = box(0.16, 0.12, 0.05, mat('#2e241c', 0.5, 0.2));
  gBody.position.y = 0.06;
  const gc = makeCanvas(256, 192);
  const gctx = gc.getContext('2d');
  const gtex = canvasTexture(gc);
  const gFace = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.105), new THREE.MeshBasicMaterial({ map: gtex }));
  gFace.position.set(0, 0.062, 0.0255);
  const needle = new THREE.Group();
  needle.position.set(0, 0.03, 0.028);
  const nd = box(0.003, 0.07, 0.002, mat('#a3322a', 0.5));
  nd.position.y = 0.035;
  needle.add(nd);
  gauge.add(gBody, gFace, needle);
  gauge.rotation.x = -0.2;
  benchRoot.add(gauge);
  const drawGauge = (n) => {
    gctx.fillStyle = '#efe6d2';
    gctx.fillRect(0, 0, 256, 192);
    gctx.strokeStyle = '#2f2318';
    gctx.lineWidth = 3;
    gctx.beginPath();
    gctx.arc(128, 150, 100, Math.PI * 1.15, Math.PI * 1.85);
    gctx.stroke();
    for (let i = 0; i <= 6; i++) {
      const a = Math.PI * 1.15 + (i / 6) * Math.PI * 0.7;
      gctx.beginPath();
      gctx.moveTo(128 + Math.cos(a) * 90, 150 + Math.sin(a) * 90);
      gctx.lineTo(128 + Math.cos(a) * 104, 150 + Math.sin(a) * 104);
      gctx.stroke();
    }
    gctx.fillStyle = '#2f2318';
    gctx.font = `700 34px ${FONT}`;
    gctx.textAlign = 'center';
    gctx.fillText(`${String(n).padStart(2, '0')} / 06`, 128, 120);
    gctx.font = `400 15px ${FONT}`;
    gctx.fillText('CALIBRATION', 128, 178);
    gtex.needsUpdate = true;
  };
  drawGauge(0);
  W.gauge = { needle, draw: drawGauge, group: gauge };

  // 보정 절차 종이
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.26), new THREE.MeshStandardMaterial({ map: sheetTexture(), roughness: 0.9 }));
  sheet.rotation.x = -Math.PI / 2;
  sheet.rotation.z = 0.12;
  sheet.position.set(-0.46, BENCH_TOP + 0.001, BENCH_Z - 0.02);
  sheet.receiveShadow = true;
  sheet.userData.pointName = '작업대';
  benchRoot.add(sheet);

  // 패널 (질문, 디브리핑, 콘솔)
  const panel = new Panel(0.62, 0.4);
  panel.group.position.set(0, BENCH_TOP + 0.36, BENCH_Z - 0.36);
  panel.group.rotation.x = -0.22;
  const stand = box(0.03, 0.17, 0.03, mat('#3a2a1e', 0.6));
  stand.position.set(0, BENCH_TOP + 0.085, BENCH_Z - 0.38);
  benchRoot.add(panel.group, stand);
  panel.group.visible = false;
  stand.visible = false;
  W.panel = panel;
  W.panelStand = stand;

  // ── 펜던트 조명: 작업대 위에 따뜻한 빛의 웅덩이 (주의를 작업대로 모은다: Posner 1980 공간 주의) ──
  const pendant = new THREE.Group();
  pendant.position.set(0, 1.86, BENCH_Z - 0.12);
  const enamel = new THREE.MeshStandardMaterial({ color: '#244a3c', roughness: 0.3, metalness: 0.3 });
  const shadeOut = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.24, 0.17, 40, 1, true), enamel);
  const shadeIn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.044, 0.238, 0.168, 40, 1, true),
    new THREE.MeshStandardMaterial({ color: '#fff3dc', emissive: '#ffcf8a', emissiveIntensity: 0.9, side: THREE.BackSide })
  );
  const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.05, 24), mat('#a8843f', 0.35, 0.8));
  capTop.position.y = 0.105;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 24, 16), new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#ffd59a', emissiveIntensity: 4 }));
  bulb.position.y = -0.04;
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1, 8), mat('#1a1410', 0.6));
  pendant.add(shadeOut, shadeIn, capTop, bulb, cord);
  const lampLight = new THREE.PointLight('#ffc27a', 7, 5, 1.6);
  lampLight.position.set(0, -0.08, 0);
  pendant.add(lampLight);
  scene.add(pendant);
  W.lamp = { group: pendant, cord, light: lampLight, bulb };

  // ── 러그 ──
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.7), new THREE.MeshStandardMaterial({ map: rugTexture(), roughness: 0.95 }));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.002, -0.35);
  rug.receiveShadow = true;
  rug.userData.pointName = '바닥';
  scene.add(rug);

  // ── 빛 속에 떠다니는 먼지 ──
  const DN = 420;
  const dg = new THREE.BufferGeometry();
  const dp = new Float32Array(DN * 4);
  const r2 = mulberry32(3);
  for (let i = 0; i < DN; i++) {
    dp[i * 4] = (r2() - 0.5) * 3.6;
    dp[i * 4 + 1] = 0.3 + r2() * 2.2;
    dp[i * 4 + 2] = (r2() - 0.5) * 3.6;
    dp[i * 4 + 3] = r2();
  }
  dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DN * 3), 3));
  dg.setAttribute('aP', new THREE.BufferAttribute(dp, 4));
  const dust = new THREE.Points(dg, new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 1 }, uScale: { value: 900 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec4 aP; uniform float uTime; uniform float uScale; uniform float uOpacity; varying float vA;
      void main() {
        vec3 p = aP.xyz + vec3(sin(uTime * 0.11 + aP.w * 40.0), sin(uTime * 0.07 + aP.w * 25.0) * 0.6, cos(uTime * 0.09 + aP.w * 33.0)) * 0.25;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uScale * 0.006 * (0.5 + aP.w) / -mv.z, 1.0, 6.0);
        // 작업대 위 조명 근처에서 더 밝게
        float lit = exp(-length(p - vec3(0.0, 1.4, ${BENCH_Z - 0.12})) * 1.2);
        vA = uOpacity * (0.25 + 1.4 * lit) * (0.6 + 0.4 * sin(uTime * 0.8 + aP.w * 30.0));
      }`,
    fragmentShader: `
      varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(vec3(1.0, 0.85, 0.6) * a * vA, 1.0);
      }`,
  }));
  dust.frustumCulled = false;
  scene.add(dust);
  W.dust = dust;

  return W;
}

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 켈빈 → 색 (Tanner Helland 근사)
export function kelvinColor(k, out = new THREE.Color()) {
  const t = k / 100;
  let r, g, b;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    b = 255;
  }
  const c = (v) => Math.min(255, Math.max(0, v)) / 255;
  return out.setRGB(c(r), c(g), c(b), THREE.SRGBColorSpace);
}
