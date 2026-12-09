// 레버 너머의 세계: 끝없는 거울 수면 + 노을 하늘 + 수평선에서 솟아오르는 거대 구조물
// 설계 근거
//  - 광대함(vastness)과 조절 욕구(need for accommodation)가 경외의 두 축 (Keltner & Haidt 2003)
//  - VR에서 경외를 가장 잘 끌어낸 것은 넓게 트인 거대한 자연/구조 (Chirico et al. 2018)
//  - 완전히 빈 공간은 지각이 무너진다 → 수평선·구조물·입자로 크기 단서를 남긴다 (Avant 1965, Ganzfeld)
//  - 대기 원근(멀수록 하늘색에 묻힘)이 거리감을 만든다 (Gibson 1979 지각 단서)
import * as THREE from 'three';

const N_WAVES = 8;

const SKY_GLSL = /* glsl */ `
uniform vec3 uSunDir;
uniform float uDay;
vec3 skyColor(vec3 d) {
  float ay = abs(d.y);
  vec3 m0 = normalize(vec3(d.x, ay, d.z));
  // 밤: 깊은 남색 + 은하수 띠
  vec3 night = mix(vec3(0.02, 0.025, 0.06), vec3(0.003, 0.005, 0.02), smoothstep(0.0, 0.5, ay));
  float band = exp(-pow(dot(m0, normalize(vec3(0.55, 0.35, 0.75))) / 0.16, 2.0));
  night += vec3(0.07, 0.05, 0.13) * band * (0.6 + 0.4 * sin(m0.x * 23.0 + m0.z * 17.0) * sin(m0.y * 31.0));
  vec3 zenith  = vec3(0.012, 0.022, 0.085);
  vec3 mid     = vec3(0.13, 0.07, 0.26);
  vec3 low     = vec3(0.55, 0.16, 0.22);
  vec3 horizon = vec3(0.95, 0.36, 0.14);
  vec3 col = mix(horizon, low, smoothstep(0.0, 0.08, ay));
  col = mix(col, mid, smoothstep(0.06, 0.28, ay));
  col = mix(col, zenith, smoothstep(0.25, 0.85, ay));
  vec3 m = normalize(vec3(d.x, ay, d.z));
  float s = max(dot(m, uSunDir), 0.0);
  col += vec3(1.0, 0.38, 0.12) * pow(s, 7.0) * 0.38;
  col += vec3(1.0, 0.62, 0.32) * pow(s, 70.0) * 0.7;
  col += vec3(1.0, 0.9, 0.72) * smoothstep(0.99965, 0.99985, s) * 7.0;
  col += vec3(1.0, 0.55, 0.3) * exp(-ay * 60.0) * 0.18;
  col = mix(night, col, uDay);
  // 별 (밤에는 더 많고 밝다)
  vec3 sd = floor(m * 300.0);
  float st = fract(sin(dot(sd, vec3(12.9898, 78.233, 45.164))) * 43758.5453);
  float thr = mix(0.996 - band * 0.006, 0.9985, uDay);
  float sv = mix(smoothstep(0.0, 0.15, ay), smoothstep(0.25, 0.6, ay), uDay);
  col += vec3(0.9, 0.92, 1.0) * step(thr, st) * sv * mix(1.3, 0.9, uDay) * (0.5 + 0.5 * fract(st * 91.7));
  return col;
}
`;

const WAVE_GLSL = /* glsl */ `
uniform vec4 uWaves[${N_WAVES}];
uniform vec3 uWaveCol[${N_WAVES}];
uniform float uTime;
vec3 waveGlowC(vec2 xz, float width) {
  vec3 c = vec3(0.0);
  for (int i = 0; i < ${N_WAVES}; i++) {
    vec4 w = uWaves[i];
    if (w.w <= 0.0) continue;
    float age = uTime - w.z;
    if (age < 0.0) continue;
    float d = length(xz - w.xy) - age * 48.0;
    c += uWaveCol[i] * w.w * exp(-d * d / width) * exp(-age * 0.1);
  }
  return c;
}
float waveGlow(vec2 xz, float width) {
  float g = 0.0;
  for (int i = 0; i < ${N_WAVES}; i++) {
    vec4 w = uWaves[i];
    if (w.w <= 0.0) continue;
    float age = uTime - w.z;
    if (age < 0.0) continue;
    float rad = age * 48.0;
    float d = length(xz - w.xy) - rad;
    g += w.w * exp(-d * d / width) * exp(-age * 0.1);
  }
  return g;
}
`;

export function buildVista(scene) {
  const V = {};
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);
  V.group = group;

  const sunDir = new THREE.Vector3(-0.22, 0.09, -1).normalize();
  V.sunDir = sunDir;
  const waves = [];
  const waveCols = [];
  for (let i = 0; i < N_WAVES; i++) { waves.push(new THREE.Vector4(0, 0, -999, 0)); waveCols.push(new THREE.Color(1, 0.7, 0.4)); }
  const shared = {
    uTime: { value: 0 },
    uSunDir: { value: sunDir },
    uDay: { value: 0 },
    uSea: { value: 0 },
    uSeaR: { value: 0 },
    uWaves: { value: waves },
    uWaveCol: { value: waveCols },
  };
  const PALETTE = ['#ffb35c', '#ff5f8f', '#40e0d0', '#a77bff', '#fff0c0', '#ff7a3d'].map((h) => new THREE.Color(h));
  let palIdx = 0;
  V.shared = shared;
  let waveIdx = 0;
  V.addWave = (x, z, strength = 1, color = null) => {
    waves[waveIdx].set(x, z, shared.uTime.value, strength);
    const c = color ? new THREE.Color(color) : PALETTE[palIdx++ % PALETTE.length];
    waveCols[waveIdx].copy(c);
    waveIdx = (waveIdx + 1) % N_WAVES;
    V.pulse = Math.min(1.5, V.pulse + strength * 0.8);
    return c;
  };
  V.pulse = 0;

  // ── 하늘 돔 (아래 반구는 거울에 비친 하늘) ──
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1800, 64, 32),
    new THREE.ShaderMaterial({
      uniforms: { ...shared, uFade: { value: 1 } },
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${SKY_GLSL}
        uniform float uFade;
        uniform float uSea;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          vec3 col = skyColor(d);
          if (d.y < 0.0) col *= mix(1.0, 0.78, uSea);
          gl_FragColor = vec4(col * uFade, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
  );
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  group.add(dome);
  V.dome = dome;

  // ── 수면: 거울은 하늘 돔과 뒤집힌 구조물이 만들고, 여기서는 잔물결·발밑 깊이·빛의 물결만 얹는다 ──
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(1700, 96).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: { ...shared },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vWorld = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        ${SKY_GLSL}
        ${WAVE_GLSL}
        uniform float uSea;
        uniform float uSeaR;
        varying vec3 vWorld;
        void main() {
          vec3 V = normalize(vWorld - cameraPosition);
          float dist = length(vWorld.xz - cameraPosition.xz);
          vec2 p = vWorld.xz;
          float rip = sin(p.x * 1.3 + uTime * 0.9) * sin(p.y * 1.1 - uTime * 0.7)
                    + 0.6 * sin((p.x * 0.7 - p.y) * 2.1 + uTime * 1.4);
          float near = exp(-dist / 30.0);
          float down = clamp(-V.y, 0.0, 1.0);
          float sun = pow(max(dot(normalize(vec3(V.x, -V.y, V.z)), uSunDir), 0.0), 30.0);
          float sparkle = smoothstep(1.0, 1.5, rip) * (0.15 * near + sun * 0.8);
          float ring = waveGlow(p, 30.0);
          float ringCore = waveGlow(p, 2.5);
          vec3 tint = vec3(0.05, 0.07, 0.16);
          float aT = 0.42 * down * down * near + 0.05 * rip * near;
          vec3 rc = waveGlowC(p, 30.0) * 1.4 + waveGlowC(p, 2.5) * 3.0;
          vec3 glowC = rc + vec3(1.0, 0.8, 0.6) * sparkle;
          float aG = clamp(ring * 0.9 + ringCore + sparkle, 0.0, 1.0);
          float a = clamp(aT + aG, 0.0, 1.0);
          vec3 col = (tint * aT + glowC) / max(a, 0.001);
          // 바다는 발밑에서부터 둥글게 퍼져 나간다 (가장자리는 빛나는 띠)
          float edgeD = uSeaR - dist;
          float mask = smoothstep(0.0, 25.0, edgeD);
          float rim = exp(-pow(edgeD / 6.0, 2.0)) * step(1.0, uSeaR) * step(uSeaR, 1600.0);
          a = clamp(a * mask * uSea + rim * 0.9, 0.0, 1.0);
          col = mix(col, vec3(0.6, 0.85, 1.0) * 2.0, clamp(rim, 0.0, 1.0));
          gl_FragColor = vec4(col, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
  );
  water.position.y = -0.09;
  water.renderOrder = 5;
  group.add(water);

  // ── 거대 구조물 (원본 + 수면 아래 거울상) ──
  const rnd = mulberry32(11);
  const items = []; // [x, y(center), z, sx, sy, sz, rotY, rotX, rotZ, delay]
  const sunAz = Math.atan2(sunDir.x, -sunDir.z);
  const awayFromSun = (a, r) => Math.abs(angDiff(a, sunAz)) > (r > 500 ? 0.12 : 0.4);
  // 해를 액자처럼 감싸는 문 한 쌍
  for (const sx of [-1, 1]) {
    const a = sunAz + sx * 0.2;
    const r = 340;
    items.push([Math.sin(a) * r, 150, -Math.cos(a) * r, 34, 300, 20, a, 0, 0, 0.15]);
  }
  const ring = (n, r0, r1, h0, h1, w0, w1, dFar) => {
    let k = 0;
    while (k < n) {
      const a = rnd() * Math.PI * 2;
      const r = r0 + (r1 - r0) * Math.pow(rnd(), 0.8);
      if (!awayFromSun(a, r)) continue;
      const h = h0 + (h1 - h0) * rnd();
      const w = w0 + (w1 - w0) * rnd();
      const delay = dFar + (1 - (r - r0) / (r1 - r0)) * 0.35 + rnd() * 0.15;
      items.push([Math.sin(a) * r, h / 2, -Math.cos(a) * r, w, h, w * (0.3 + rnd() * 0.7), a + (rnd() - 0.5) * 0.5, 0, 0, delay]);
      k++;
    }
  };
  ring(34, 600, 1300, 220, 620, 40, 120, 0.0); // 수평선의 거인들이 먼저
  ring(48, 160, 450, 50, 230, 8, 30, 0.25);
  ring(16, 90, 170, 12, 50, 3, 8, 0.5); // 가까운 것이 마지막
  // 떠 있는 정육면체
  for (let i = 0; i < 70; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 130 + rnd() * 450;
    const s = 3 + Math.pow(rnd(), 2) * 30;
    items.push([Math.sin(a) * r, 25 + rnd() * 220, -Math.cos(a) * r, s, s, s, rnd() * 3, rnd() * 3, rnd() * 3, 0.45 + rnd() * 0.45, 1]);
  }
  const n = items.length;
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const info = new Float32Array(n * 4);
  const mats = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  items.forEach((it, i) => {
    const [x, y, z, sx, sy, sz, ry, rx, rz, delay, floating = 0] = it;
    e.set(rx, ry, rz);
    q.setFromEuler(e);
    m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
    mats.push(m4.clone());
    info[i * 4] = Math.min(delay, 1.0);
    info[i * 4 + 1] = y + Math.max(sx, sy, sz) * 0.9;
    info[i * 4 + 2] = rnd();
    info[i * 4 + 3] = floating;
  });
  geo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 4));
  const riseU = { value: 0 };
  V.rise = riseU;
  const monoMat = (mirror) =>
    new THREE.ShaderMaterial({
      uniforms: { ...shared, uRise: riseU, uMirror: { value: mirror } },
      vertexShader: /* glsl */ `
        attribute vec4 aInfo;
        uniform float uRise;
        ${WAVE_GLSL}
        varying vec3 vWorld;
        varying vec3 vNormal;
        varying float vRand;
        varying vec3 vLocal;
        varying vec3 vScale;
        vec3 rotAx(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
        void main() {
          vLocal = position;
          vScale = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          vec2 cxz = instanceMatrix[3].xz;
          vec3 lp = position;
          vec3 ln = normal;
          float lift = 0.0;
          if (aInfo.w > 0.5) {
            // 떠 있는 큐브: 천천히 구르다가, 물결이 지나가면 한 바퀴 휙 돈다
            vec3 ax = normalize(vec3(sin(aInfo.z * 91.0), cos(aInfo.z * 47.0), sin(aInfo.z * 13.0) + 0.3));
            float spin = 0.0;
            for (int i = 0; i < ${N_WAVES}; i++) {
              vec4 wv = uWaves[i];
              if (wv.w <= 0.0) continue;
              float age = uTime - wv.z;
              if (age < 0.0) continue;
              spin += wv.w * smoothstep(-30.0, 30.0, age * 48.0 - length(cxz - wv.xy)) * exp(-age * 0.04) * 6.2832;
            }
            float ang = uTime * (0.06 + 0.2 * aInfo.z) + spin;
            lp = rotAx(lp, ax, ang);
            ln = rotAx(ln, ax, ang);
            lift = sin(uTime * 0.35 + aInfo.z * 40.0) * vScale.y * 0.4 + waveGlow(cxz, 900.0) * (10.0 + vScale.y);
          }
          vec4 p = instanceMatrix * vec4(lp, 1.0);
          // 솟아오름: 감쇠 진동으로 살짝 넘쳤다가 자리 잡는다
          float t = clamp((uRise - aInfo.x) / 0.45, 0.0, 1.0);
          float sp = t <= 0.0 ? 0.0 : 1.0 - pow(2.0, -11.0 * t) * cos(t * 9.0);
          p.y -= (1.0 - sp) * aInfo.y;
          // 물결이 지나가면 탑이 건반처럼 위로 늘어났다 돌아온다 (밑동은 수면에 붙어 있음)
          if (aInfo.w < 0.5) p.y += waveGlow(cxz, 900.0) * (8.0 + vScale.y * 0.16) * (position.y + 0.5);
          p.y += lift;
          vec4 w = modelMatrix * p;
          vWorld = w.xyz;
          vNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * ln);
          vRand = aInfo.z;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        ${SKY_GLSL}
        ${WAVE_GLSL}
        uniform float uMirror;
        varying vec3 vWorld;
        varying vec3 vNormal;
        varying float vRand;
        varying vec3 vLocal;
        varying vec3 vScale;
        void main() {
          if (uMirror * (vWorld.y + 0.09) < 0.0) discard;
          vec3 nrm = normalize(vNormal);
          vec3 sunC = vec3(1.0, 0.6, 0.34) * 2.2;
          float diff = max(dot(nrm, uSunDir), 0.0);
          vec3 amb = mix(vec3(0.05, 0.04, 0.12), vec3(0.22, 0.14, 0.3), nrm.y * 0.5 + 0.5);
          vec3 base = vec3(0.9, 0.84, 0.78) * (0.8 + 0.3 * vRand);
          vec3 col = base * (amb + sunC * diff);
          // 물결이 지나가면 구조물에 빛의 띠가 감긴다
          float g = waveGlow(vWorld.xz, 220.0);
          float band = 0.6 + 0.4 * sin(vWorld.y * 0.06 - uTime * 1.5);
          vec3 gc = waveGlowC(vWorld.xz, 220.0);
          col += gc * band * 0.8;
          // 이음매와 모서리에서 새어 나오는 빛 (물결이 지나가면 타오른다)
          vec3 e3 = (0.5 - abs(vLocal)) * vScale;
          float mn = min(e3.x, min(e3.y, e3.z));
          float mx = max(e3.x, max(e3.y, e3.z));
          float mid = e3.x + e3.y + e3.z - mn - mx;
          float edge = exp(-mid / 0.35);
          float f = abs(fract(vWorld.y / 24.0 + vRand) - 0.5) * 24.0;
          float seam = 1.0 - smoothstep(0.0, 0.18 + length(vWorld - cameraPosition) * 0.0015, f);
          float dfade = exp(-length(vWorld - cameraPosition) / 600.0);
          col += (vec3(1.0, 0.5, 0.22) * 0.45 + gc * 4.0) * (edge * 0.55 + seam * 0.18 * dfade);
          vec3 vv = normalize(cameraPosition - vWorld);
          float rim = pow(1.0 - abs(dot(nrm, vv)), 4.0);
          col += vec3(1.0, 0.55, 0.28) * rim * (0.15 + 1.6 * pow(max(dot(-vv, uSunDir), 0.0), 3.0));
          vec3 dir = normalize(vWorld - cameraPosition);
          float dist = length(vWorld - cameraPosition);
          vec3 haze = skyColor(normalize(vec3(dir.x, 0.035, dir.z)));
          col = mix(col, min(haze, vec3(0.75)), 1.0 - exp(-dist / 1100.0));
          if (uMirror < 0.0) col *= 0.8;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
  const mono = new THREE.InstancedMesh(geo, monoMat(1), n);
  const monoM = new THREE.InstancedMesh(geo, monoMat(-1), n);
  mats.forEach((mm, i) => { mono.setMatrixAt(i, mm); monoM.setMatrixAt(i, mm); });
  mono.frustumCulled = monoM.frustumCulled = false;
  const mirror = new THREE.Group();
  mirror.position.y = -0.09;
  mirror.scale.y = -1;
  mirror.add(monoM);
  const upper = new THREE.Group();
  upper.position.y = -0.09;
  upper.add(mono);
  group.add(upper, mirror);

  // ── 빛기둥: 하늘에서 수면 아래까지 이어지는 무한한 기둥 ──
  const pillarMat = new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying float vY;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - w.xyz);
        vY = position.y;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec3 vN; varying vec3 vV; varying float vY;
      void main() {
        float c = pow(abs(dot(normalize(vN), normalize(vV))), 3.0);
        float f = 1.0 - smoothstep(200.0, 1100.0, abs(vY));
        gl_FragColor = vec4(vec3(1.0, 0.78, 0.5) * c * f * uOpacity, 1.0);
      }`,
  });
  V.pillarMat = pillarMat;
  for (const [a, r, w] of [[-1.1, 420, 7], [0.9, 520, 9], [2.3, 380, 6], [-2.6, 700, 14], [1.7, 260, 4]]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(w, w, 2200, 24, 1, true), pillarMat);
    p.position.set(Math.sin(a) * r, 0, -Math.cos(a) * r);
    p.frustumCulled = false;
    group.add(p);
  }

  // ── 해를 두른 고리 ──
  const haloMat = new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0 }, ...shared },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);} `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity; uniform float uTime; varying vec2 vUv;
      void main(){
        float edge = sin(vUv.y * 3.14159);
        float dash = 0.75 + 0.25 * sin(vUv.x * 240.0 + uTime * 0.5);
        gl_FragColor = vec4(vec3(1.0, 0.8, 0.55) * edge * dash * uOpacity, 1.0);
      }`,
  });
  V.haloMat = haloMat;
  const halos = new THREE.Group();
  for (const [r0, r1] of [[430, 436]]) {
    const g = new THREE.RingGeometry(r0, r1, 256, 1);
    // uv.x를 각도, uv.y를 반지름 방향으로
    const pos = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      uv.setXY(i, (Math.atan2(y, x) / (Math.PI * 2)) + 0.5, (Math.hypot(x, y) - r0) / (r1 - r0));
    }
    for (const sgn of [1, -1]) {
      const m = new THREE.Mesh(g, haloMat);
      const c = sunDir.clone().multiplyScalar(1500);
      c.y *= sgn;
      m.position.copy(c);
      m.lookAt(0, 0, 0);
      m.frustumCulled = false;
      halos.add(m);
    }
  }
  group.add(halos);
  V.halos = halos;

  // ── 떠오르는 빛 입자 (원본 + 거울상) ──
  const PN = 4500;
  const pg = new THREE.BufferGeometry();
  const aP = new Float32Array(PN * 4);
  for (let i = 0; i < PN; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 5 + Math.pow(rnd(), 1.6) * 320;
    aP[i * 4] = Math.sin(a) * r;
    aP[i * 4 + 1] = -Math.cos(a) * r;
    aP[i * 4 + 2] = rnd() * 160;
    aP[i * 4 + 3] = rnd();
  }
  pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PN * 3), 3));
  pg.setAttribute('aP', new THREE.BufferAttribute(aP, 4));
  const partU = { uOpacity: { value: 0 }, uScale: { value: 900 } };
  V.particles = partU;
  const partMat = new THREE.ShaderMaterial({
    uniforms: { ...shared, ...partU },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 aP;
      uniform float uOpacity; uniform float uScale;
      ${WAVE_GLSL}
      varying float vA;
      varying float vF;
      varying vec3 vC;
      void main() {
        float sp = 0.5 + aP.w * 1.6;
        float y = mod(aP.z + uTime * sp, 160.0);
        vec3 p = vec3(aP.x + sin(uTime * 0.17 + aP.w * 20.0) * 2.5, y, aP.y + cos(uTime * 0.13 + aP.w * 17.0) * 2.5);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uScale * (0.25 + aP.w * 0.5) / -mv.z, 1.0, 26.0);
        vA = uOpacity * smoothstep(0.0, 6.0, y) * (1.0 - smoothstep(120.0, 158.0, y));
        vF = waveGlow(p.xz, 300.0);
        vC = waveGlowC(p.xz, 300.0);
        vA *= 1.0 + 5.0 * vF;
        gl_PointSize *= 1.0 + 1.5 * vF;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      varying float vF;
      varying vec3 vC;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d);
        vec3 c = mix(vec3(1.0, 0.86, 0.62), normalize(vC + 1e-4) * 1.2, clamp(vF, 0.0, 1.0));
        gl_FragColor = vec4(c * a * a * vA * 2.2, 1.0);
      }`,
  });
  const pts = new THREE.Points(pg, partMat);
  const ptsM = new THREE.Points(pg, partMat);
  pts.frustumCulled = ptsM.frustumCulled = false;
  upper.add(pts);
  mirror.add(ptsM);

  // ── 오로라: 하늘 높이 걸린 빛의 커튼 (누를 때마다 타오른다) ──
  const pulseU = { value: 0 };
  const auroraOp = { value: 0 };
  const auroraMat = new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uOp: auroraOp, uPulse: pulseU },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uOp, uPulse; varying vec2 vUv;
      void main() {
        float x = vUv.x * 6.2831853;
        float y = vUv.y + sin(x * 3.0 + uTime * 0.06) * 0.09 + sin(x * 8.0 - uTime * 0.11) * 0.04;
        float band = smoothstep(0.18, 0.42, y) * (1.0 - smoothstep(0.5, 0.98, y));
        float rays = pow(0.5 + 0.5 * sin(x * 90.0 + sin(x * 17.0 + uTime * 0.35) * 5.0 + uTime * 0.5), 3.0) * 0.75 + 0.25;
        float patchy = smoothstep(0.15, 0.85, 0.5 + 0.5 * sin(x * 2.0 + uTime * 0.04 + 1.3));
        vec3 c = mix(vec3(0.15, 1.0, 0.55), vec3(0.85, 0.25, 1.0), smoothstep(0.15, 0.75, y));
        gl_FragColor = vec4(c * band * rays * (0.35 + 0.65 * patchy) * uOp * 0.55 * (1.0 + 2.0 * uPulse), 1.0);
      }`,
  });
  const auroraGeo = new THREE.CylinderGeometry(1150, 1150, 760, 320, 1, true);
  const auroraU = new THREE.Mesh(auroraGeo, auroraMat);
  auroraU.position.y = 470;
  const auroraM = auroraU.clone();
  for (const a of [auroraU, auroraM]) a.frustumCulled = false;
  upper.add(auroraU);
  mirror.add(auroraM);

  // ── 고리 달린 거대 행성 (왼쪽 뒤 수평선) ──
  const planetDir = new THREE.Vector3(-0.92, 0.2, 0.34).normalize();
  const planetPos = planetDir.clone().multiplyScalar(1350);
  const planetOp = { value: 0 };
  const mkPlanetMat = (sign) => new THREE.ShaderMaterial({
    uniforms: { ...shared, uOp: planetOp, uMirror: { value: sign } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vLN; varying vec3 vW;
      void main() { vLN = normal; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir; uniform float uTime; uniform float uOp; uniform float uMirror;
      varying vec3 vN; varying vec3 vLN; varying vec3 vW;
      void main() {
        if (uMirror * (vW.y + 0.09) < 0.0) discard;
        vec3 n = normalize(vN);
        vec3 v = normalize(cameraPosition - vW);
        float lat = vLN.y;
        float b = sin(lat * 38.0 + sin(vLN.x * 5.0 + uTime * 0.02) * 2.2) * 0.5 + 0.5;
        float b2 = sin(lat * 97.0 + vLN.z * 3.0) * 0.5 + 0.5;
        vec3 base = mix(vec3(0.55, 0.32, 0.62), vec3(0.95, 0.72, 0.55), b);
        base = mix(base, vec3(0.3, 0.55, 0.65), b2 * 0.35);
        float d = dot(n, uSunDir);
        float lit = smoothstep(-0.2, 0.45, d);
        vec3 col = base * (0.04 + 1.5 * lit);
        float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
        col += vec3(0.55, 0.45, 1.0) * rim * (0.35 + 1.2 * smoothstep(-0.3, 0.6, d));
        gl_FragColor = vec4(col * uOp, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mkRingMat = (sign) => new THREE.ShaderMaterial({
    uniforms: { ...shared, uOp: planetOp, uMirror: { value: sign } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `varying vec3 vL; varying vec3 vW; void main(){ vL = position; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform float uOp; uniform vec3 uSunDir; uniform float uMirror; varying vec3 vL; varying vec3 vW;
      void main() {
        if (uMirror * (vW.y + 0.09) < 0.0) discard;
        float r = length(vL.xy);
        float t = (r - 300.0) / 260.0;
        float bands = 0.55 + 0.45 * sin(t * 80.0) * sin(t * 23.0 + 1.0);
        float a = smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.92, 1.0, t)) * bands;
        a *= 1.0 - 0.75 * smoothstep(0.42, 0.46, t) * (1.0 - smoothstep(0.5, 0.54, t));
        vec3 c = mix(vec3(1.0, 0.82, 0.62), vec3(0.75, 0.6, 0.9), t) * 1.3;
        gl_FragColor = vec4(c, a * 0.85 * uOp);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const planetGeo = new THREE.SphereGeometry(230, 96, 64), pRingGeo = new THREE.RingGeometry(300, 560, 256, 2);
  const makePlanet = (sign) => {
    const g = new THREE.Group();
    g.position.copy(planetPos);
    const sph = new THREE.Mesh(planetGeo, mkPlanetMat(sign));
    const ring = new THREE.Mesh(pRingGeo, mkRingMat(sign));
    ring.rotation.set(1.25, 0.3, 0.35);
    g.add(sph, ring);
    for (const o of [sph, ring]) o.frustumCulled = false;
    return g;
  };
  const planets = [makePlanet(1), makePlanet(-1)];
  upper.add(planets[0]);
  mirror.add(planets[1]);

  // ── 초거대 고리: 해를 둘러싼 반쯤 잠긴 관문 (거울 속 절반과 합쳐 완전한 원이 된다) + 머리 위를 도는 궤도 고리 ──
  const gateMat = (mirrorSign) => new THREE.ShaderMaterial({
    uniforms: { ...shared, uOp: { value: 0 }, uMirror: { value: mirrorSign }, uPulse: pulseU },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vW; varying vec2 vUv;
      void main() { vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      ${SKY_GLSL}
      uniform float uTime, uOp, uMirror, uPulse; varying vec3 vN; varying vec3 vW; varying vec2 vUv;
      void main() {
        if (uMirror * (vW.y + 0.09) < 0.0) discard;
        vec3 n = normalize(vN);
        float diff = max(dot(n, uSunDir), 0.0);
        vec3 col = vec3(0.16, 0.12, 0.2) * (0.4 + diff * 2.0) + vec3(0.9, 0.5, 0.4) * 0.35;
        float flow = fract(vUv.x * 60.0 - uTime * 0.25);
        float dash = smoothstep(0.0, 0.08, flow) * (1.0 - smoothstep(0.3, 0.55, flow));
        float stripe = 1.0 - smoothstep(0.0, 0.12, abs(vUv.y - 0.5) - 0.18);
        col += vec3(1.0, 0.55, 0.25) * dash * stripe * (2.5 + 6.0 * uPulse);
        col += vec3(1.0, 0.6, 0.35) * pow(1.0 - abs(dot(n, normalize(cameraPosition - vW))), 3.0) * 0.8;
        vec3 dir = normalize(vW - cameraPosition);
        col = mix(col, min(skyColor(normalize(vec3(dir.x, 0.035, dir.z))), vec3(0.75)), 1.0 - exp(-length(vW - cameraPosition) / 2200.0));
        if (uMirror < 0.0) col *= 0.8;
        gl_FragColor = vec4(col * uOp, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const gateGeo = new THREE.TorusGeometry(430, 9, 20, 360);
  const gateU = new THREE.Mesh(gateGeo, gateMat(1));
  const gateM = new THREE.Mesh(gateGeo, gateMat(-1));
  const gatePos = new THREE.Vector3(sunDir.x, 0, sunDir.z).normalize().multiplyScalar(950);
  for (const [gm, grp] of [[gateU, upper], [gateM, mirror]]) {
    gm.position.set(gatePos.x, 30, gatePos.z);
    gm.lookAt(0, 30, 0);
    gm.frustumCulled = false;
    gm.userData.baseQ = gm.quaternion.clone();
    grp.add(gm);
  }
  const orbitGeo = new THREE.TorusGeometry(1050, 5, 12, 480);
  const orbit = new THREE.Mesh(orbitGeo, gateMat(1));
  orbit.position.y = 380;
  orbit.rotation.set(1.15, 0, 0.25);
  orbit.frustumCulled = false;
  const orbitPivot = new THREE.Group();
  orbitPivot.add(orbit);
  upper.add(orbitPivot);
  const orbitM = new THREE.Mesh(orbitGeo, gateMat(-1));
  orbitM.position.copy(orbit.position);
  orbitM.rotation.copy(orbit.rotation);
  orbitM.frustumCulled = false;
  const orbitPivotM = new THREE.Group();
  orbitPivotM.add(orbitM);
  mirror.add(orbitPivotM);
  const gateMats = [gateU.material, gateM.material, orbit.material, orbitM.material];

  // ── 반딧불: 몸 가까이를 맴도는 작은 빛 (거대함과 대비되는 친밀한 크기 단서) ──
  const FN = 700;
  const fg = new THREE.BufferGeometry();
  const fa = new Float32Array(FN * 4);
  for (let i = 0; i < FN; i++) {
    fa[i * 4] = rnd() * Math.PI * 2;
    fa[i * 4 + 1] = 2.6 + Math.pow(rnd(), 1.3) * 16;
    fa[i * 4 + 2] = 0.2 + rnd() * 5;
    fa[i * 4 + 3] = rnd();
  }
  fg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FN * 3), 3));
  fg.setAttribute('aF', new THREE.BufferAttribute(fa, 4));
  const fireOp = { value: 0 };
  const fireMat = new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uOp: fireOp, uScale: partU.uScale, uPulse: pulseU },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 aF; uniform float uTime, uOp, uScale, uPulse; varying float vA; varying float vR;
      void main() {
        float a = aF.x + uTime * (0.05 + aF.w * 0.12) * (aF.w > 0.5 ? 1.0 : -1.0);
        float r = aF.y + sin(uTime * 0.3 + aF.w * 30.0) * 0.8;
        vec3 p = vec3(cos(a) * r, aF.z + sin(uTime * (0.5 + aF.w) + aF.w * 40.0) * 0.5, sin(a) * r);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uScale * 0.05 * (0.6 + aF.w) / -mv.z, 1.5, 18.0);
        float blink = pow(0.5 + 0.5 * sin(uTime * (1.2 + aF.w * 2.0) + aF.w * 60.0), 3.0);
        vA = uOp * (0.25 + blink) * (1.0 + 2.0 * uPulse);
        vR = aF.w;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA; varying float vR;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d);
        vec3 c = mix(vec3(0.75, 1.0, 0.45), vec3(1.0, 0.75, 0.35), vR);
        gl_FragColor = vec4(c * a * a * vA * 2.0, 1.0);
      }`,
  });
  const fire = new THREE.Points(fg, fireMat);
  const fireMir = new THREE.Points(fg, fireMat);
  fire.frustumCulled = fireMir.frustumCulled = false;
  upper.add(fire);
  mirror.add(fireMir);

  // ── 빛의 장막: 물결마다 오로라 같은 원통형 장막이 수평선까지 번져 간다 ──
  const cGeo = new THREE.CylinderGeometry(1, 1, 1, 200, 1, true);
  const curtains = [];
  for (let i = 0; i < N_WAVES; i++) {
    const m = new THREE.ShaderMaterial({
      uniforms: { uOp: { value: 0 }, uAge: { value: 0 }, uTime: shared.uTime, uCol: { value: waveCols[i] } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec2 vUv; varying float vY;
        void main() { vUv = uv; vY = position.y * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uOp; uniform float uAge; uniform float uTime; uniform vec3 uCol;
        varying vec2 vUv; varying float vY;
        void main() {
          float v = pow(1.0 - abs(vY), 2.2);
          float streak = 0.55 + 0.45 * sin(vUv.x * 520.0 + uTime * 0.7) * sin(vUv.x * 130.0 - uTime * 0.4);
          vec3 c = mix(uCol, uCol.gbr * 0.6 + 0.4, clamp(uAge / 12.0, 0.0, 1.0));
          gl_FragColor = vec4(c * v * streak * uOp, 1.0);
        }`,
    });
    const mesh = new THREE.Mesh(cGeo, m);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.position.y = -0.09;
    group.add(mesh);
    curtains.push(mesh);
  }

  // 매 프레임
  let lastT = 0;
  V.update = (time, camPos, pixelH) => {
    const dt = Math.min(0.1, Math.max(0, time - lastT));
    lastT = time;
    shared.uTime.value = time;
    V.pulse *= Math.exp(-dt * 0.9);
    pulseU.value = V.pulse;
    orbitPivot.rotation.y = orbitPivotM.rotation.y = time * 0.012;
    for (let i = 0; i < N_WAVES; i++) {
      const w = waves[i], c = curtains[i];
      const age = time - w.z;
      if (w.w <= 0 || age < 0 || age > 16) { c.visible = false; continue; }
      const r = Math.max(0.5, age * 48);
      const h = 3 + 34 * Math.min(1, age / 1.2) * Math.exp(-age * 0.12);
      c.visible = true;
      c.position.x = w.x;
      c.position.z = w.y;
      c.scale.set(r, h * 2, r);
      c.material.uniforms.uAge.value = age;
      c.material.uniforms.uOp.value = w.w * Math.min(1, age * 3) * Math.exp(-age * 0.22) * 0.6;
    }
    dome.position.copy(camPos);
    partU.uScale.value = pixelH * 0.9;
  };
  // 등장 연출 (OT: 여는 시간축). 모두 OT의 함수라 닫힐 때 거꾸로 재생된다
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const win = (x, a, b) => clamp01((x - a) / (b - a));
  const outCubic = (x) => 1 - Math.pow(1 - x, 3);
  const outBack = (x) => { const c = 2.2; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
  const sunH = new THREE.Vector3(sunDir.x, 0, sunDir.z).normalize();
  const SUN_E = Math.asin(sunDir.y);
  const _q = new THREE.Quaternion(), ZA = new THREE.Vector3(0, 0, 1);
  V.animate = (OT) => {
    // 일출: 해가 수평선 아래에서 떠오른다
    const e = -0.09 + (SUN_E + 0.09) * outCubic(win(OT, 3.0, 13.5));
    sunDir.copy(sunH).multiplyScalar(Math.cos(e)).setY(Math.sin(e));
    // 거대 행성: 수평선 아래에서 천천히 떠오른다
    const pk = outCubic(win(OT, 6.5, 15.5));
    for (const g of planets) g.position.y = planetPos.y - (1 - pk) * 760;
    // 관문 고리: 회전하며 펼쳐진다 (살짝 넘쳤다 자리 잡음)
    const gk = win(OT, 9.0, 13.2);
    const gs = Math.max(0.001, gk <= 0 ? 0 : outBack(gk));
    for (const gm of [gateU, gateM]) {
      gm.scale.setScalar(gs);
      gm.quaternion.copy(gm.userData.baseQ).multiply(_q.setFromAxisAngle(ZA, (1 - outCubic(gk)) * 5.5));
    }
    // 궤도 고리: 하늘 높은 곳에서 내려와 자리 잡는다
    const ok = outCubic(win(OT, 9.5, 15.8));
    orbit.position.y = orbitM.position.y = 380 + (1 - ok) * 1600;
  };

  // ── 거대 비눗방울: 하늘에 떠다니는 무지갯빛 구 ──
  const bubMat = new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uOp: { value: 0 } },
    transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uTime; varying vec3 vN; varying vec3 vW; varying float vSeed;
      void main() {
        vec3 c = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vSeed = fract(sin(dot(c, vec3(12.9, 78.2, 37.7))) * 4375.5);
        vec3 p = position * (1.0 + 0.03 * sin(uTime * 1.4 + position.y * 3.0 + vSeed * 20.0));
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uOp; varying vec3 vN; varying vec3 vW; varying float vSeed;
      void main() {
        vec3 n = normalize(vN); vec3 v = normalize(cameraPosition - vW);
        float f = 1.0 - abs(dot(n, v));
        float th = f * 2.2 + vW.y * 0.05 + uTime * 0.08 + vSeed * 6.0;
        vec3 irid = 0.5 + 0.5 * cos(6.2831 * (th + vec3(0.0, 0.33, 0.67)));
        float sp = pow(max(dot(n, normalize(normalize(vec3(-0.2, 0.5, -1.0)) + v)), 0.0), 60.0);
        float a = (0.03 + 0.6 * pow(f, 2.5) + sp) * uOp;
        gl_FragColor = vec4(irid * (0.4 + 1.3 * pow(f, 1.5)) + sp * 2.5, clamp(a, 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const bubSph = new THREE.SphereGeometry(1, 48, 32);
  const giantBubbles = [];
  const brnd = mulberry32(77);
  for (let i = 0; i < 46; i++) {
    const a = brnd() * Math.PI * 2, r = 40 + Math.pow(brnd(), 0.7) * 520;
    const size = 2 + Math.pow(brnd(), 2) * 30;
    const m = new THREE.Mesh(bubSph, bubMat);
    m.frustumCulled = false;
    m.renderOrder = 7;
    upper.add(m);
    giantBubbles.push({ m, a, r, size, y0: size + 8 + brnd() * 160, th: brnd(), sp: 0.004 + brnd() * 0.01, ph: brnd() * 10 });
  }

  // ── 단계별 제어: P = {day, sea, seaR, rise, aurora, fire, particles, rings, planet, bubbles, glow} (0~1) ──
  V.apply = (P, time) => {
    shared.uDay.value = P.day;
    shared.uSea.value = P.sea;
    shared.uSeaR.value = P.seaR;
    const e = -0.14 + (SUN_E + 0.14) * outCubic(clamp01(P.day));
    sunDir.copy(sunH).multiplyScalar(Math.cos(e)).setY(Math.sin(e));
    riseU.value = P.rise * 1.45;
    auroraOp.value = P.aurora;
    fireOp.value = P.fire;
    partU.uOpacity.value = P.particles;
    pillarMat.uniforms.uOpacity.value = 0.35 * P.glow;
    haloMat.uniforms.uOpacity.value = 0.5 * P.glow;
    const pk = outCubic(clamp01(P.planet));
    planetOp.value = clamp01(P.planet * 3);
    for (const g of planets) g.position.y = planetPos.y - (1 - pk) * 760;
    const gk = clamp01(P.rings * 1.6);
    const gs = Math.max(0.001, gk <= 0 ? 0 : outBack(gk));
    for (const gm of [gateU, gateM]) {
      gm.scale.setScalar(gs);
      gm.quaternion.copy(gm.userData.baseQ).multiply(_q.setFromAxisAngle(ZA, (1 - outCubic(gk)) * 5.5));
    }
    const ok = outCubic(clamp01((P.rings - 0.35) / 0.65));
    orbit.position.y = orbitM.position.y = 380 + (1 - ok) * 1600;
    for (const m of gateMats) m.uniforms.uOp.value = clamp01(P.rings * 2);
    // 비눗방울: 단계가 오를수록 더 많이, 수면에서 떠오른다
    bubMat.uniforms.uOp.value = clamp01(P.bubbles * 2);
    giantBubbles.forEach((b, i) => {
      const k = clamp01(P.bubbles * 1.4 - (i / giantBubbles.length) * 0.4);
      const ang = b.a + time * b.sp;
      b.m.visible = k > 0.002;
      b.m.scale.setScalar(Math.max(0.001, b.size * outBack(clamp01(k * 1.2))));
      b.m.position.set(Math.sin(ang) * b.r, -b.size + (b.y0 + b.size) * outCubic(k) + Math.sin(time * 0.2 + b.ph) * 4, -Math.cos(ang) * b.r);
    });
  };

  V.setLevels = (rise, glow) => {
    riseU.value = rise;
    auroraOp.value = glow;
    fireOp.value = glow;
    planetOp.value = Math.min(1, rise * 1.5);
    for (const m of gateMats) m.uniforms.uOp.value = Math.min(1, Math.max(0, rise - 0.3) * 1.6);
    partU.uOpacity.value = glow;
    pillarMat.uniforms.uOpacity.value = 0.35 * glow;
    haloMat.uniforms.uOpacity.value = 0.5 * glow;
  };
  return V;
}

function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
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
