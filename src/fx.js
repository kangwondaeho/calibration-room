// 불꽃 파티클: 작은 행동마다 눈에 보이는 보상 (Hunicke et al. 2004 'juice', Bitgood 2013 보상)
// CPU에서 위치를 갱신하는 단순한 풀 방식: 최대 1500개, draw call 1번
import * as THREE from 'three';

export class Sparks {
  constructor(scene, max = 1500) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.alpha = new Float32Array(max);
    this.size = new Float32Array(max);
    this.life = new Float32Array(max);
    this.age = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.next = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.uScale = { value: 900 };
    const m = new THREE.ShaderMaterial({
      uniforms: { uScale: this.uScale },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 aColor; attribute float aAlpha; attribute float aSize;
        uniform float uScale;
        varying vec3 vC; varying float vA;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * uScale / -mv.z, 1.0, 28.0);
          vC = aColor; vA = aAlpha;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC; varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float core = smoothstep(0.5, 0.0, d);
          float a = core * core * vA;
          if (a < 0.002) discard;
          gl_FragColor = vec4(vC * a * 1.8, 1.0);
        }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 12;
    scene.add(this.points);
  }

  // opts: count, color(hex|Color), speed, up, spread, life, size, gravity, drag, jitterColor
  burst(origin, o = {}) {
    const c = new THREE.Color(o.color ?? '#ffd08a');
    const n = o.count ?? 30;
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.max;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(1 - Math.random() * (o.hemi === false ? 2 : 1));
      const sp = (o.speed ?? 1) * (0.35 + Math.random() * 0.65);
      const sx = (o.spread ?? 0) * (Math.random() - 0.5);
      const sz = (o.spread ?? 0) * (Math.random() - 0.5);
      this.pos[i * 3] = origin.x + sx;
      this.pos[i * 3 + 1] = origin.y;
      this.pos[i * 3 + 2] = origin.z + sz;
      this.vel[i * 3] = Math.sin(ph) * Math.cos(th) * sp;
      this.vel[i * 3 + 1] = Math.cos(ph) * sp + (o.up ?? 0) * (0.5 + Math.random() * 0.5);
      this.vel[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * sp;
      const j = 1 + (Math.random() - 0.5) * (o.jitterColor ?? 0.3);
      this.col[i * 3] = c.r * j;
      this.col[i * 3 + 1] = c.g * j;
      this.col[i * 3 + 2] = c.b * j;
      this.life[i] = (o.life ?? 1) * (0.6 + Math.random() * 0.4);
      this.age[i] = 0;
      this.size[i] = (o.size ?? 0.01) * (0.5 + Math.random());
      this.grav[i] = o.gravity ?? -2;
      this.drag[i] = o.drag ?? 1.2;
      this.alpha[i] = 1;
    }
  }

  update(dt, focal) {
    this.uScale.value = focal;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.age[i] += dt;
      const t = this.age[i] / this.life[i];
      if (t >= 1) { this.life[i] = 0; this.alpha[i] = 0; continue; }
      const dr = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= dr;
      this.vel[i * 3 + 2] *= dr;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * dr + this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      // 반짝이며 사라진다
      this.alpha[i] = (1 - t) * (1 - t) * (0.75 + 0.25 * Math.sin(this.age[i] * 40 + i));
    }
    const a = this.geo.attributes;
    a.position.needsUpdate = a.aAlpha.needsUpdate = a.aColor.needsUpdate = a.aSize.needsUpdate = true;
  }
}

// ── PC 전용 마지막 후처리: 충격파 왜곡 · 색수차 · 갓레이 · 섬광 · 비네트 · 그레인 ──
// (WebXR에서는 three.js 후처리가 동작하지 않으므로 VR에서는 쓰지 않는다)
export const FinalShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uAspect: { value: 1 },
    uSun: { value: new THREE.Vector2(0.5, 0.5) },
    uSunOn: { value: 0 },
    uCA: { value: 0.012 },
    uVig: { value: 0.35 },
    uGrain: { value: 0.035 },
    uFlash: { value: 0 },
    uShock: { value: new THREE.Vector3(0.5, 0.5, 0) },
    uShockAmp: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uAspect, uSunOn, uCA, uVig, uGrain, uFlash, uShockAmp;
    uniform vec2 uSun;
    uniform vec3 uShock;
    varying vec2 vUv;
    void main() {
      vec2 uv = vUv;
      // 충격파: 화면 위의 고리가 픽셀을 밀어낸다
      if (uShockAmp > 0.001) {
        vec2 d = uv - uShock.xy;
        d.x *= uAspect;
        float r = length(d);
        float k = exp(-pow((r - uShock.z) * 11.0, 2.0)) * uShockAmp;
        vec2 dir = d / max(r, 1e-4);
        dir.x /= uAspect;
        uv -= dir * k * 0.045;
      }
      vec2 c = uv - 0.5;
      float ca = uCA * (0.3 + 3.0 * dot(c, c)) + uShockAmp * 0.02;
      vec3 col;
      col.r = texture2D(tDiffuse, uv - c * ca).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv + c * ca).b;
      // 갓레이: 해 쪽으로 밝은 부분을 끌어당겨 빛줄기를 만든다
      if (uSunOn > 0.001) {
        vec2 delta = (uv - uSun) / 56.0;
        vec2 p = uv;
        float decay = 1.0;
        vec3 acc = vec3(0.0);
        for (int i = 0; i < 56; i++) {
          p -= delta;
          vec3 s = texture2D(tDiffuse, p).rgb;
          float b = max(max(s.r, s.g), s.b);
          acc += s * smoothstep(0.85, 1.0, b) * decay;
          decay *= 0.955;
        }
        col += acc / 56.0 * uSunOn * vec3(1.0, 0.8, 0.6) * 0.75;
      }
      col += vec3(1.0, 0.92, 0.82) * uFlash;
      float v = smoothstep(1.05, 0.2, length(c * vec2(1.0, 1.2)));
      col *= mix(1.0, v, uVig);
      float n = fract(sin(dot(vUv * vec2(1931.7, 2713.3) + fract(uTime * 7.13), vec2(12.9898, 78.233))) * 43758.5453);
      col += (n - 0.5) * uGrain;
      gl_FragColor = vec4(col, 1.0);
    }`,
};
