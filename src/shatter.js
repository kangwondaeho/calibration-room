// 빛의 균열 + 방이 수천 조각으로 부서져 하늘로 솟아오르는 효과
// 모든 움직임은 '나이(age)'의 함수라서 시간을 거꾸로 돌리면 그대로 재조립된다 (닫힘 연출)
import * as THREE from 'three';
import { HALF } from './world.js';

const WALLS = ['front', 'back', 'left', 'right'];
const WALL_ROT = { front: 0, back: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 };
export const G_CEIL = 4;

function rng(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 균열 텍스처: R = 밝기, G = (1 - 번지는 순서). 셰이더가 G로 균열이 자라는 순서를 정한다
function crackTexture(seed) {
  const W = 1024, H = 1024;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  const r = rng(seed);
  const segs = [];
  const grow = (x, y, ang, dist, depth) => {
    let len = 0;
    const steps = 18 + Math.floor(r() * 26);
    for (let i = 0; i < steps; i++) {
      const l = 14 + r() * 26;
      const nx = x + Math.cos(ang) * l, ny = y + Math.sin(ang) * l;
      segs.push([x, y, nx, ny, dist + len, depth]);
      len += l;
      x = nx; y = ny;
      ang += (r() - 0.5) * 0.9;
      if (x < 0 || x > W || y < 0 || y > H) break;
      if (depth < 4 && r() < 0.16) grow(x, y, ang + (r() < 0.5 ? 1 : -1) * (0.5 + r() * 0.7), dist + len, depth + 1);
    }
  };
  for (let k = 0; k < 6; k++) grow(r() * W, r() * H, r() * Math.PI * 2, 0, 0);
  let maxD = 1;
  for (const s of segs) maxD = Math.max(maxD, s[4]);
  ctx.lineCap = 'round';
  // 번진 빛 (아래층) → 선명한 균열 (위층)
  for (const pass of [0, 1]) {
    ctx.filter = pass === 0 ? 'blur(7px)' : 'none';
    for (const [x1, y1, x2, y2, d, depth] of segs) {
      const e = Math.round(255 * (1 - (d / maxD) * 0.97));
      const bright = pass === 0 ? 140 : 255;
      ctx.strokeStyle = `rgb(${bright},${e},0)`;
      ctx.lineWidth = pass === 0 ? 16 - depth * 2 : Math.max(1.2, 4.5 - depth * 0.9);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }
  }
  ctx.filter = 'none';
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

function crackMaterial(tex, shared) {
  return new THREE.ShaderMaterial({
    uniforms: { uMap: { value: tex }, uGrow: shared.uGrow, uInt: shared.uInt, uTime: shared.uTime },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform float uGrow, uInt, uTime;
      varying vec2 vUv;
      void main() {
        vec4 t = texture2D(uMap, vUv);
        float vis = smoothstep(1.0 - uGrow, 1.0 - uGrow + 0.05, t.g);
        float flick = 0.8 + 0.2 * sin(uTime * 37.0 + vUv.x * 50.0 + vUv.y * 31.0);
        vec3 c = vec3(1.0, 0.6, 0.26) * t.r * vis * uInt * flick * 2.0;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function buildShatter(scene, W, sunDir) {
  const S = {};
  const shared = { uGrow: { value: 0 }, uInt: { value: 0 }, uTime: { value: 0 } };
  S.shared = shared;

  // ── 균열 오버레이 (각 벽 안쪽 + 천장 아래) ──
  const texA = crackTexture(17), texB = crackTexture(91), texC = crackTexture(5);
  const overlays = [];
  WALLS.forEach((name, i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), crackMaterial([texA, texB, texC][i % 3], shared));
    m.renderOrder = 8;
    m.visible = false;
    W.walls[name].add(m);
    overlays.push(m);
  });
  const ceilCrack = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2), crackMaterial(texB, shared));
  ceilCrack.rotation.x = Math.PI / 2;
  ceilCrack.renderOrder = 8;
  ceilCrack.visible = false;
  scene.add(ceilCrack);

  S.setCracks = (grow, intensity, ceilY, ceilPosY) => {
    shared.uGrow.value = grow;
    shared.uInt.value = intensity;
    const vis = intensity > 0.001;
    for (const m of overlays) {
      m.visible = vis;
      m.scale.set(HALF * 2, ceilY, 1);
      m.position.set(0, ceilY / 2, 0.03);
    }
    ceilCrack.visible = vis;
    ceilCrack.position.y = ceilPosY - 0.02;
  };

  // ── 조각들 ──
  const NX = 16, NY = 10, NC = 16;
  const count = WALLS.length * NX * NY + NC * NC;
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const aStart = new Float32Array(count * 3);
  const aVel = new Float32Array(count * 3);
  const aSpin = new Float32Array(count * 4);
  const aQuat = new Float32Array(count * 4);
  const aSize = new Float32Array(count * 3);
  const aInfo = new Float32Array(count * 4);
  const aCol = new Float32Array(count * 3);
  const add = (n, a, size) => geo.setAttribute(n, new THREE.InstancedBufferAttribute(a, size));
  add('aStart', aStart, 3); add('aVel', aVel, 3); add('aSpin', aSpin, 4); add('aQuat', aQuat, 4);
  add('aSize', aSize, 3); add('aInfo', aInfo, 4); add('aCol', aCol, 3);

  const ages = [0, 0, 0, 0, 0];
  const mat = new THREE.ShaderMaterial({
    uniforms: { uAge: { value: ages }, uTime: shared.uTime, uSunDir: { value: sunDir }, uDay: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec3 aStart; attribute vec3 aVel; attribute vec4 aSpin; attribute vec4 aQuat;
      attribute vec3 aSize; attribute vec4 aInfo; attribute vec3 aCol;
      uniform float uAge[5];
      varying vec3 vN; varying vec3 vLocal; varying vec3 vCol; varying float vBurn; varying float vHot; varying float vRand;
      vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
      void main() {
        float ageG = uAge[int(aInfo.x + 0.5)];
        if (ageG <= 0.0) { gl_Position = vec4(0.0, 0.0, -2.0, 1.0); return; }
        float age = max(0.0, ageG - aInfo.w);
        vLocal = position;
        vec3 local = position * aSize;
        float ang = aSpin.w * age;
        vec4 sq = vec4(normalize(aSpin.xyz) * sin(ang * 0.5), cos(ang * 0.5));
        vec3 p = qrot(sq, qrot(aQuat, local));
        vN = qrot(sq, qrot(aQuat, normal));
        float dr = (1.0 - exp(-age * 0.55)) / 0.55;
        vec3 c = aStart + aVel * dr + vec3(0.0, 0.32 * age * age, 0.0);
        vCol = aCol;
        vBurn = smoothstep(2.5, 11.0, age) * 1.1;
        vHot = exp(-age * 0.35);
        vRand = aInfo.z;
        gl_Position = projectionMatrix * viewMatrix * vec4(c + p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir; uniform float uDay;
      varying vec3 vN; varying vec3 vLocal; varying vec3 vCol; varying float vBurn; varying float vHot; varying float vRand;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        vec2 q = vLocal.xy * 4.0 + vRand * 17.0;
        float nz = vn(q) * 0.65 + vn(q * 2.7) * 0.35;
        if (nz < vBurn) discard;
        float burnEdge = (1.0 - smoothstep(vBurn, vBurn + 0.14, nz)) * step(0.01, vBurn);
        vec3 n = normalize(vN);
        float diff = max(dot(n, uSunDir), 0.0);
        vec3 amb = mix(vec3(0.12, 0.08, 0.16), vec3(0.45, 0.35, 0.45), n.y * 0.5 + 0.5);
        vec3 col = vCol * (amb + vec3(1.0, 0.6, 0.35) * diff * 1.6);
        float e = max(abs(vLocal.x), abs(vLocal.y));
        float rim = smoothstep(0.36, 0.5, e);
        col += vec3(1.0, 0.55, 0.2) * (rim * (0.25 + 1.2 * vHot) + burnEdge * 3.0);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const tiles = new THREE.InstancedMesh(geo, mat, count);
  tiles.frustumCulled = false;
  const ident = new THREE.Matrix4();
  for (let i = 0; i < count; i++) tiles.setMatrixAt(i, ident);
  scene.add(tiles);
  S.tiles = tiles;

  const cream = new THREE.Color('#e4d6bb'), green = new THREE.Color('#2d5145'), ceilC = new THREE.Color('#e8e1d3');
  const up = new THREE.Vector3(0, 1, 0);
  const m3 = new THREE.Matrix4(), q = new THREE.Quaternion();
  // 레버를 당길 때 지금의 천장 높이로 조각 배치를 계산한다
  S.prepare = (ceilY) => {
    const r = rng(42);
    let i = 0;
    const put = (pos, vel, quat, sx, sy, group, delay, col) => {
      aStart.set([pos.x, pos.y, pos.z], i * 3);
      aVel.set([vel.x, vel.y, vel.z], i * 3);
      const ax = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
      aSpin.set([ax.x, ax.y, ax.z, (0.8 + r() * 3.2) * (r() < 0.5 ? -1 : 1)], i * 4);
      aQuat.set([quat.x, quat.y, quat.z, quat.w], i * 4);
      aSize.set([sx * 0.96, sy * 0.96, 0.035], i * 3);
      aInfo.set([group, 0, r(), delay], i * 4);
      aCol.set([col.r, col.g, col.b], i * 3);
      i++;
    };
    WALLS.forEach((name, gi) => {
      const th = WALL_ROT[name];
      const xA = new THREE.Vector3(Math.cos(th), 0, -Math.sin(th));
      const o = new THREE.Vector3(-Math.sin(th), 0, -Math.cos(th));
      m3.makeBasis(xA, o, up);
      q.setFromRotationMatrix(m3);
      const tw = (HALF * 2) / NX, th2 = ceilY / NY;
      for (let iy = 0; iy < NY; iy++) for (let ix = 0; ix < NX; ix++) {
        const lx = -HALF + (ix + 0.5) * tw, ly = (iy + 0.5) * th2;
        const pos = o.clone().multiplyScalar(HALF + ly).addScaledVector(xA, lx).add(new THREE.Vector3(0, 0.02, 0));
        const vel = o.clone().multiplyScalar(1 + r() * 4).addScaledVector(up, 2.5 + r() * 6).addScaledVector(xA, (r() - 0.5) * 3);
        put(pos, vel, q, tw, th2, gi, (1 - ly / ceilY) * 0.35 + r() * 0.12, ly < 0.92 ? green : cream);
      }
    });
    m3.makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0));
    q.setFromRotationMatrix(m3);
    const cs = (HALF * 2) / NC;
    for (let iz = 0; iz < NC; iz++) for (let ix = 0; ix < NC; ix++) {
      const x = -HALF + (ix + 0.5) * cs, z = -HALF + (iz + 0.5) * cs;
      const pos = new THREE.Vector3(x, ceilY + 0.2, z);
      const rad = new THREE.Vector3(x, 0, z);
      const vel = rad.clone().multiplyScalar(0.8 + r() * 1.2).addScaledVector(up, 5 + r() * 8);
      put(pos, vel, q, cs, cs, G_CEIL, Math.hypot(x, z) * 0.12 + r() * 0.08, ceilC);
    }
    for (const k of ['aStart', 'aVel', 'aSpin', 'aQuat', 'aSize', 'aInfo', 'aCol']) geo.attributes[k].needsUpdate = true;
  };

  S.setAges = (arr, day) => {
    for (let k = 0; k < 5; k++) ages[k] = arr[k];
    mat.uniforms.uDay.value = day;
    tiles.visible = arr.some((a) => a > 0);
  };
  S.update = (time) => { shared.uTime.value = time; };
  return S;
}
