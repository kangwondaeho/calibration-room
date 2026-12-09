// 시작 무대: 별빛 어둠 속에 떠 있는 돌 원반 + 그릇이 놓인 제단 + 여덟 가지 씨앗 같은 물건
import * as THREE from 'three';
import { FONT, makeCanvas, canvasTexture, wrapText } from './ui.js';

export const ALTAR_Z = -0.6;
export const ALTAR_TOP = 0.78;

// 여덟 가지 물건 (순서는 자유. 넣을 때마다 세계가 한 단계 자라고, 먼저 넣은 것들도 함께 자란다)
export const ELEMENTS = [
  { key: 'water', name: '물방울', desc: '발밑에서 바다가 퍼져 나간다', color: '#5cc8ff' },
  { key: 'seed', name: '씨앗', desc: '수평선에서 거대한 탑이 자란다', color: '#9be36a' },
  { key: 'ember', name: '불씨', desc: '밤이 물러나고 해가 떠오른다', color: '#ff9a4a' },
  { key: 'wind', name: '바람', desc: '하늘에 빛의 커튼이 걸린다', color: '#8ff0e0' },
  { key: 'firefly', name: '반딧불', desc: '빛 알갱이가 하늘을 채운다', color: '#d8ff6a' },
  { key: 'chime', name: '종', desc: '해를 두른 거대한 고리가 펼쳐진다', color: '#b48cff' },
  { key: 'star', name: '별', desc: '고리 달린 행성이 떠오르고 유성이 흐른다', color: '#ffe48a' },
  { key: 'bubble', name: '방울', desc: '무지갯빛 거대한 방울이 떠오른다', color: '#ff8ad0' },
];

function glowTexture() {
  const c = makeCanvas(128, 128);
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.2, 'rgba(255,255,255,0.7)');
  gr.addColorStop(0.5, 'rgba(255,255,255,0.15)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return canvasTexture(c);
}
export const GLOW_TEX = glowTexture();

function stoneTexture() {
  const c = makeCanvas(1024, 1024);
  const g = c.getContext('2d');
  g.fillStyle = '#2a2730';
  g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 9000; i++) {
    const v = 30 + Math.random() * 30;
    g.fillStyle = `rgba(${v},${v - 2},${v + 6},${0.25 + Math.random() * 0.3})`;
    g.fillRect(Math.random() * 1024, Math.random() * 1024, 2 + Math.random() * 6, 2 + Math.random() * 6);
  }
  // 동심원 홈
  g.strokeStyle = 'rgba(10,8,14,0.7)';
  for (const r of [120, 300, 470]) { g.lineWidth = 5; g.beginPath(); g.arc(512, 512, r, 0, Math.PI * 2); g.stroke(); }
  g.strokeStyle = 'rgba(120,110,140,0.25)';
  for (const r of [123, 303, 473]) { g.lineWidth = 2; g.beginPath(); g.arc(512, 512, r, 0, Math.PI * 2); g.stroke(); }
  const t = canvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 물건 하나의 모양
function makeToken(el, bubbleMat) {
  const g = new THREE.Group();
  const col = new THREE.Color(el.color);
  const gem = (geo, emi = 0.6) => new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: col, emissive: col, emissiveIntensity: emi, roughness: 0.12, metalness: 0.1, clearcoat: 1 }));
  let body;
  switch (el.key) {
    case 'water': {
      const pts = [];
      for (let i = 0; i <= 24; i++) { const t = i / 24; const a = t * Math.PI; pts.push(new THREE.Vector2(Math.sin(a) * 0.026 * Math.pow(1 - t * 0.55, 1.2) * (t < 0.5 ? 1 : 1 - (t - 0.5) * 1.2), -Math.cos(a) * 0.034 + t * 0.012)); }
      body = gem(new THREE.LatheGeometry(pts, 32), 0.5);
      break;
    }
    case 'seed': {
      body = gem(new THREE.SphereGeometry(0.024, 24, 16), 0.45);
      body.scale.set(0.85, 1.25, 0.85);
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8), new THREE.MeshStandardMaterial({ color: '#6fe05a', emissive: '#3aa82a', emissiveIntensity: 0.8 }));
      leaf.scale.set(1.6, 0.35, 0.8);
      leaf.position.set(0.01, 0.034, 0);
      leaf.rotation.z = 0.5;
      g.add(leaf);
      break;
    }
    case 'ember':
      body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.022, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 1.3, 0.45) }));
      break;
    case 'wind':
      body = gem(new THREE.TorusKnotGeometry(0.017, 0.0045, 96, 10, 2, 3), 0.7);
      break;
    case 'firefly': {
      body = new THREE.Group();
      for (let i = 0; i < 4; i++) {
        const d = new THREE.Mesh(new THREE.SphereGeometry(0.007, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 3.0, 1.0) }));
        d.userData.orbit = i;
        body.add(d);
      }
      break;
    }
    case 'chime': {
      const pts = [];
      for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push(new THREE.Vector2(0.006 + Math.pow(t, 1.8) * 0.022, 0.03 - t * 0.04)); }
      body = gem(new THREE.LatheGeometry(pts, 32), 0.6);
      body.material.side = THREE.DoubleSide;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 1.6, 3) }));
      ball.position.y = -0.012;
      g.add(ball);
      break;
    }
    case 'star': {
      const sh = new THREE.Shape();
      for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.012 : 0.03; const a = (i / 10) * Math.PI * 2 + Math.PI / 2; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.01, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2 });
      geo.center();
      body = gem(geo, 0.9);
      break;
    }
    case 'bubble':
      body = new THREE.Mesh(new THREE.SphereGeometry(0.028, 32, 24), bubbleMat);
      break;
  }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_TEX, color: col, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.scale.setScalar(0.14);
  const hit = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ visible: false }));
  g.add(body, glow, hit);
  return { g, body, glow, hit, col };
}

export function buildStage(scene) {
  const S = {};
  const root = new THREE.Group();
  scene.add(root);
  S.root = root;

  // ── 조명 ──
  const hemi = new THREE.HemisphereLight('#6a78c8', '#1a1426', 0.5);
  const sun = new THREE.DirectionalLight('#9fb0ff', 0.6);
  sun.position.set(-2, 6, -4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  for (const k of ['left', 'bottom']) sun.shadow.camera[k] = -2.2;
  for (const k of ['right', 'top']) sun.shadow.camera[k] = 2.2;
  sun.shadow.bias = -0.0005;
  scene.add(hemi, sun, sun.target);
  S.lights = { hemi, sun };

  // ── 돌 원반 (발밑) ──
  const stoneMat = new THREE.MeshStandardMaterial({ map: stoneTexture(), color: '#b8b0c8', roughness: 0.85, metalness: 0.05 });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.45, 0.34, 96), [new THREE.MeshStandardMaterial({ color: '#211e28', roughness: 0.9 }), stoneMat, stoneMat]);
  disc.position.y = -0.17;
  disc.receiveShadow = true;
  root.add(disc);
  // 가장자리 여덟 개의 홈: 넣은 물건의 색으로 하나씩 켜진다 (진행이 눈에 보이게)
  S.runes = [];
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * Math.PI * 2 + 0.06, a1 = ((i + 1) / 8) * Math.PI * 2 - 0.06;
    const m = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.6, 24, 1, a0, a1 - a0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.08, 0.07, 0.1), side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.003;
    root.add(m);
    S.runes.push(m);
  }

  // ── 제단 + 그릇 ──
  const altar = new THREE.Group();
  altar.position.set(0, 0, ALTAR_Z);
  const colPts = [];
  for (let i = 0; i <= 20; i++) { const t = i / 20; colPts.push(new THREE.Vector2(0.11 + 0.06 * Math.pow(Math.abs(t - 0.5) * 2, 2.5) + (t < 0.06 ? 0.04 : 0), t * (ALTAR_TOP - 0.06))); }
  const column = new THREE.Mesh(new THREE.LatheGeometry(colPts, 48), stoneMat);
  column.castShadow = true;
  const bowlPts = [];
  for (let i = 0; i <= 20; i++) { const t = i / 20; bowlPts.push(new THREE.Vector2(0.05 + Math.sin(t * Math.PI / 2) * 0.17, ALTAR_TOP - 0.07 + Math.pow(t, 2) * 0.08)); }
  bowlPts.push(new THREE.Vector2(0.21, ALTAR_TOP + 0.012));
  const bowl = new THREE.Mesh(new THREE.LatheGeometry(bowlPts, 64), new THREE.MeshStandardMaterial({ color: '#4b4558', roughness: 0.55, metalness: 0.3, side: THREE.DoubleSide }));
  bowl.castShadow = true;
  const rimRing = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.008, 12, 64), new THREE.MeshStandardMaterial({ color: '#c9a45a', roughness: 0.3, metalness: 0.9 }));
  rimRing.rotation.x = Math.PI / 2;
  rimRing.position.y = ALTAR_TOP + 0.012;
  // 그릇 속 빛의 액체 (넣은 물건들의 색이 섞인다)
  const liquidMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.05, 0.05, 0.08), transparent: true, opacity: 0.9 });
  const liquid = new THREE.Mesh(new THREE.CircleGeometry(0.19, 48), liquidMat);
  liquid.rotation.x = -Math.PI / 2;
  liquid.position.y = ALTAR_TOP - 0.01;
  const bowlGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_TEX, color: '#ffffff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  bowlGlow.position.y = ALTAR_TOP + 0.05;
  bowlGlow.scale.setScalar(0.7);
  const bowlLight = new THREE.PointLight('#ffffff', 0, 3, 2);
  bowlLight.position.y = ALTAR_TOP + 0.15;
  altar.add(column, bowl, rimRing, liquid, bowlGlow, bowlLight);
  root.add(altar);
  S.altar = altar;
  S.bowl = { liquid, liquidMat, glow: bowlGlow, light: bowlLight };
  S.bowlCenter = () => altar.localToWorld(new THREE.Vector3(0, ALTAR_TOP + 0.02, 0));

  // ── 여덟 가지 물건: 제단 앞쪽에 반원으로 떠 있다 ──
  const bubbleMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    transparent: true, depthWrite: false,
    vertexShader: `varying vec3 vN; varying vec3 vW; void main(){ vN = normalize(mat3(modelMatrix)*normal); vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; varying vec3 vN; varying vec3 vW;
      void main(){
        vec3 n = normalize(vN); vec3 v = normalize(cameraPosition - vW);
        float f = 1.0 - abs(dot(n, v));
        vec3 irid = 0.5 + 0.5 * cos(6.2831 * (f * 2.4 + vW.y * 9.0 + uTime * 0.4 + vec3(0.0, 0.33, 0.67)));
        float sp = pow(max(dot(n, normalize(vec3(0.3, 1.0, 0.4) + v)), 0.0), 80.0);
        gl_FragColor = vec4(irid * (0.4 + 1.3 * pow(f, 1.6)) + sp * 3.0, clamp(0.06 + 0.75 * pow(f, 2.2) + sp, 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  S.bubbleMat = bubbleMat;
  S.tokens = ELEMENTS.map((el, i) => {
    const t = makeToken(el, bubbleMat);
    const a = THREE.MathUtils.degToRad(-84 + (i / 7) * 168);
    t.home = new THREE.Vector3(Math.sin(a) * 0.42, ALTAR_TOP + 0.13 + 0.035 * Math.sin(i * 1.7), ALTAR_Z + Math.cos(a) * 0.34);
    t.g.position.copy(t.home);
    t.el = el;
    t.idx = i;
    t.state = 'free';
    t.level = 0;
    t.seed = Math.random() * 10;
    root.add(t.g);
    return t;
  });

  // ── 이름표 (가리키면 뜬다) ──
  const lc = makeCanvas(512, 160);
  const lx = lc.getContext('2d');
  const ltex = canvasTexture(lc);
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: ltex, transparent: true, depthTest: false }));
  label.scale.set(0.2, 0.0625, 1);
  label.renderOrder = 20;
  label.visible = false;
  root.add(label);
  S.showLabel = (tok) => {
    if (!tok) { label.visible = false; return; }
    lx.clearRect(0, 0, 512, 160);
    lx.fillStyle = 'rgba(14,12,22,0.78)';
    lx.beginPath(); lx.roundRect(8, 8, 496, 144, 36); lx.fill();
    lx.fillStyle = tok.el.color;
    lx.font = `700 54px ${FONT}`;
    lx.textAlign = 'center';
    lx.textBaseline = 'middle';
    lx.fillText(tok.el.name, 256, 80);
    ltex.needsUpdate = true;
    label.position.copy(tok.g.position).add(new THREE.Vector3(0, 0.075, 0));
    label.visible = true;
  };

  // ── 떠 있는 안내 글 ──
  const cc = makeCanvas(1024, 300);
  const cx = cc.getContext('2d');
  const ctex = canvasTexture(cc);
  const card = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.18), new THREE.MeshBasicMaterial({ map: ctex, transparent: true, depthWrite: false, opacity: 0 }));
  card.position.set(0, ALTAR_TOP + 0.48, ALTAR_Z - 0.15);
  root.add(card);
  S.card = card;
  S.drawCard = (title, sub) => {
    cx.clearRect(0, 0, 1024, 300);
    cx.textAlign = 'center';
    cx.textBaseline = 'top';
    cx.shadowColor = 'rgba(0,0,0,0.8)';
    cx.shadowBlur = 18;
    cx.fillStyle = '#f6efe2';
    cx.font = `700 64px ${FONT}`;
    cx.fillText(title, 512, 40);
    cx.fillStyle = 'rgba(246,239,226,0.78)';
    cx.font = `400 38px ${FONT}`;
    wrapText(cx, sub, 940).slice(0, 2).forEach((l, i) => cx.fillText(l, 512, 140 + i * 52));
    ctex.needsUpdate = true;
  };
  return S;
}
