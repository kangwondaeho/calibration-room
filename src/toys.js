// 여덟 개의 장난감: 물건이 그릇에 닿으면 깨어나 작은 놀이가 된다.
// 작은 동작 하나하나가 곧바로 세계를 키운다(ctx.progress, ctx.micro). 실패는 없다.
// 입력은 '포인터'로 통일: { id, ray, pos(VR 컨트롤러 위치|null), pressed, down(이번 프레임에 눌림), src }
//  - 가리키기(레이)와 손으로 직접 건드리기(pos) 둘 다 된다 → PC 마우스와 VR 컨트롤러 모두 같은 놀이
import * as THREE from 'three';

const V3 = THREE.Vector3;
const TAU = Math.PI * 2;
const _a = new V3(), _b = new V3(), _c = new V3();
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const outElastic = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (TAU / 3)) + 1);
const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };

export function rayNear(p, pt, r) {
  _a.subVectors(pt, p.ray.origin);
  if (_a.dot(p.ray.direction) < 0) return false;
  return p.ray.distanceSqToPoint(pt) < r * r;
}
export const touchNear = (p, pt, r) => !!p.pos && p.pos.distanceTo(pt) < r + 0.02;
const hoverNear = (p, pt, r) => rayNear(p, pt, r) || touchNear(p, pt, r);

// 포인터가 장난감 앞 평면(법선 +z)에 닿는 점
function planePoint(p, center, out) {
  if (p.pos && Math.abs(p.pos.z - center.z) < 0.1 && p.pos.distanceTo(center) < 0.4) return out.copy(p.pos).setZ(center.z);
  const dz = p.ray.direction.z;
  if (Math.abs(dz) < 1e-4) return null;
  const t = (center.z - p.ray.origin.z) / dz;
  if (t < 0) return null;
  return out.copy(p.ray.origin).addScaledVector(p.ray.direction, t);
}

const glowSprite = (tex, color, size, op = 0.6) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }));
  s.scale.setScalar(size);
  return s;
};
const emiss = (color, k = 0.7, extra = {}) => new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: k, roughness: 0.15, clearcoat: 1, ...extra });

export const TOY_HINT = {
  water: ['물방울을 꾹 누르고 있어 보세요', '물방울을 가리키고 트리거를 꾹 누르고 있어 보세요'],
  seed: ['씨앗을 톡톡 두드려 보세요', '씨앗을 가리키고 트리거를 톡톡, 또는 손으로 톡톡'],
  ember: ['불씨 둘레를 마우스로 빙글빙글 돌려 보세요', '불씨 둘레를 컨트롤러로 빙글빙글 돌려 보세요'],
  wind: ['바람개비를 마우스로 휙휙 스쳐 보세요', '바람개비를 컨트롤러로 휙휙 스쳐 보세요'],
  firefly: ['날아다니는 반딧불을 클릭해 잡아 보세요', '날아다니는 반딧불을 가리켜 트리거, 또는 손으로 잡아 보세요'],
  chime: ['종을 마우스로 스치듯 지나가 울려 보세요', '종을 컨트롤러로 스치듯 지나가 울려 보세요'],
  star: ['별을 하나씩 가리켜 별자리를 이어 보세요', '별을 하나씩 가리켜 별자리를 이어 보세요'],
  bubble: ['떠오르는 방울을 클릭해 터뜨려 보세요', '떠오르는 방울을 가리켜 트리거, 또는 손으로 터뜨려 보세요'],
};

export function makeToy(key, ctx) {
  const T = { key, group: new THREE.Group(), inner: new THREE.Group(), prog: 0, done: false, t: 0, exit: -1, inside: new Map() };
  T.group.position.copy(ctx.center);
  T.group.add(T.inner);
  T.group.scale.setScalar(0.001);
  ctx.scene.add(T.group);
  const C = ctx.center;
  const col = new THREE.Color(ctx.color);
  const sp = ctx.speed;
  // 손으로 '들어가는 순간'만 한 번 세기 (계속 대고 있으면 반복되지 않게)
  T.tap = (p, pt, r, id) => {
    const k = p.id + ':' + id;
    const inside = touchNear(p, pt, r);
    const was = T.inside.get(k);
    T.inside.set(k, inside);
    return (p.down && rayNear(p, pt, r + 0.015)) || (inside && !was);
  };
  T.setProg = (v) => { T.prog = clamp01(v); ctx.progress(T.prog); };
  T.finish = () => { if (T.done) return; T.done = true; T.setProg(1); T.exit = 0; ctx.done(T); };
  const W = (local) => _c.copy(local).add(C); // 로컬 → 월드 (그룹 회전 없음)

  let impl;
  switch (key) {
    // ── 물방울: 꾹 누르면 부풀고 출렁이다가 터진다 ──
    case 'water': {
      const drop = new THREE.Mesh(new THREE.SphereGeometry(0.055, 48, 32), emiss('#5cc8ff', 0.45, { transparent: true, opacity: 0.88, transmission: 0 }));
      const core = glowSprite(ctx.glowTex, '#9fe2ff', 0.2, 0.5);
      T.inner.add(drop, core);
      let charge = 0, lastQ = 0, hapT = 0;
      impl = (dt, ptrs) => {
        const s = 1 + 1.5 * charge;
        const holders = ptrs.filter((p) => p.pressed && hoverNear(p, C, 0.055 * s + 0.03));
        const hov = ptrs.some((p) => hoverNear(p, C, 0.055 * s + 0.03));
        if (holders.length) charge = Math.min(1, charge + (dt * sp) / 2.6);
        else charge = Math.max(0, charge - dt * 0.05);
        const w = (0.03 + 0.14 * charge) * (holders.length ? 1 : 0.35);
        drop.scale.set(s * (1 + w * Math.sin(T.t * 13)), s * (1 + w * Math.sin(T.t * 11 + 1)), s * (1 + w * Math.sin(T.t * 9 + 2)));
        drop.material.emissiveIntensity = 0.45 + charge * 1.6 + (hov ? 0.3 : 0);
        core.scale.setScalar(0.2 * s * (1 + 0.15 * Math.sin(T.t * 6)));
        core.material.opacity = 0.4 + 0.5 * charge;
        if (holders.length) {
          hapT -= dt;
          if (hapT < 0) { hapT = 0.06; for (const p of holders) ctx.haptic(p, 0.15 + 0.7 * charge, 50); }
          if (Math.random() < dt * (6 + 30 * charge)) {
            const a = Math.random() * TAU;
            ctx.sparks.burst(W(new V3(Math.cos(a) * 0.06 * s, Math.sin(a) * 0.06 * s, 0.02)), { count: 3, color: '#bfeaff', speed: 0.4 + charge, up: 0.2, life: 0.6, size: 0.008, gravity: -0.8, drag: 1.5 });
          }
        }
        const q = Math.floor(charge * 5);
        if (q > lastQ) {
          lastQ = q;
          ctx.audio.glass(C, 392 * Math.pow(2, (q * 3) / 12), 0.7);
          ctx.micro(C, '#5cc8ff', 0.3 + q * 0.12);
        }
        if (q < lastQ && charge < (lastQ - 0.5) / 5) lastQ = q;
        T.setProg(Math.max(T.prog, charge));
        if (charge >= 1) {
          drop.visible = false;
          ctx.audio.pop(C, 0.25);
          ctx.sparks.burst(C, { count: 500, color: '#7fd8ff', speed: 3.2, up: 1.5, life: 1.8, size: 0.016, gravity: -3, drag: 0.8, jitterColor: 0.25, hemi: false });
          T.finish();
        }
      };
      break;
    }

    // ── 씨앗: 톡톡 두드릴 때마다 한 마디씩 자라고, 마지막엔 꽃이 핀다 ──
    case 'seed': {
      const soil = new THREE.Mesh(new THREE.SphereGeometry(0.07, 32, 16, 0, TAU, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#3b2a22', roughness: 1 }));
      soil.position.y = -0.13;
      soil.scale.y = 0.5;
      const seed = new THREE.Mesh(new THREE.SphereGeometry(0.022, 20, 14), emiss('#9be36a', 0.5));
      seed.scale.set(0.85, 1.2, 0.85);
      seed.position.y = -0.1;
      const stemGeo = new THREE.CylinderGeometry(0.006, 0.01, 1, 10);
      stemGeo.translate(0, 0.5, 0);
      const stem = new THREE.Mesh(stemGeo, emiss('#5cc24a', 0.5));
      stem.position.y = -0.11;
      stem.scale.y = 0.001;
      const leaves = [];
      for (let i = 0; i < 6; i++) {
        const lf = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 10), emiss('#7be05a', 0.55));
        lf.scale.setScalar(0.001);
        lf.userData = { side: i % 2 ? 1 : -1, h: 0.04 + i * 0.05 };
        T.inner.add(lf);
        leaves.push(lf);
      }
      const flower = new THREE.Group();
      for (let i = 0; i < 7; i++) {
        const pt = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 10), emiss(new THREE.Color().setHSL(0.92 - i * 0.02, 0.9, 0.7), 0.9));
        pt.scale.set(1, 0.3, 0.55);
        const a = (i / 7) * TAU;
        pt.position.set(Math.cos(a) * 0.03, 0, Math.sin(a) * 0.03);
        pt.rotation.y = -a;
        flower.add(pt);
      }
      flower.add(glowSprite(ctx.glowTex, '#ffd0f0', 0.18, 0.8));
      flower.scale.setScalar(0.001);
      T.inner.add(soil, seed, stem, flower);
      let stage = 0, H = 0, pulse = 0, endT = -1;
      const tipY = () => -0.11 + H;
      impl = (dt, ptrs) => {
        H += (0.015 + stage * 0.052 - H) * (1 - Math.exp(-dt * 10));
        pulse *= Math.exp(-dt * 6);
        stem.scale.set(1 + pulse, Math.max(0.001, H), 1 + pulse);
        seed.position.y = tipY();
        seed.scale.set(0.85 * (1 + pulse), 1.2 * (1 - pulse * 0.5), 0.85 * (1 + pulse));
        leaves.forEach((lf, i) => {
          const on = i < stage ? 1 : 0;
          const s = lf.scale.x + (on - lf.scale.x) * (1 - Math.exp(-dt * 9));
          lf.scale.set(Math.max(0.001, s * 1.4), Math.max(0.001, s * 0.3), Math.max(0.001, s * 0.7));
          lf.position.set(lf.userData.side * 0.035 * s, -0.11 + lf.userData.h, 0);
          lf.rotation.z = lf.userData.side * (0.5 + 0.1 * Math.sin(T.t * 2 + i));
        });
        const hov = ptrs.some((p) => hoverNear(p, W(new V3(0, tipY(), 0)), 0.08));
        seed.material.emissiveIntensity = 0.5 + (hov ? 0.6 : 0) + pulse * 2;
        if (stage < 6) {
          for (const p of ptrs) {
            const tip = W(new V3(0, tipY(), 0)).clone();
            const mid = W(new V3(0, -0.11 + H * 0.5, 0)).clone();
            if (T.tap(p, tip, 0.07, 'tip') || (p.down && rayNear(p, mid, 0.06))) {
              stage++;
              pulse = 1;
              T.setProg(stage / 6);
              ctx.audio.glass(tip, [392, 440, 523.25, 587.33, 659.25, 783.99][stage - 1], 0.8);
              ctx.audio.thud(new V3((Math.random() - 0.5) * 80, 0, -60));
              ctx.sparks.burst(tip, { count: 60, color: '#b8ff8a', speed: 0.9, up: 1.4, life: 1.1, size: 0.01, gravity: -1.5, drag: 1.2 });
              ctx.micro(tip, '#9be36a', 0.3 + stage * 0.1);
              ctx.haptic(p, 0.6, 60);
              if (stage === 6) endT = 0;
              break;
            }
          }
        }
        if (endT >= 0) {
          endT += dt;
          flower.position.y = tipY() + 0.01;
          flower.scale.setScalar(Math.max(0.001, outElastic(clamp01(endT / 0.9)) * 1.4));
          flower.rotation.y += dt * 1.5;
          if (endT > 0.25 && endT - dt <= 0.25) { ctx.audio.fanfare(C); ctx.sparks.burst(W(new V3(0, tipY(), 0)), { count: 300, color: '#ffb0e0', speed: 1.8, up: 2.5, life: 1.8, size: 0.013, gravity: -1.4, drag: 0.9, jitterColor: 0.5 }); }
          if (endT > 1.1) T.finish();
        }
      };
      break;
    }

    // ── 불씨: 둘레를 빙글빙글 돌리면 불이 붙어 커지고, 다 커지면 하늘로 솟는다 ──
    case 'ember': {
      const ember = new THREE.Mesh(new THREE.IcosahedronGeometry(0.03, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.2, 0.4) }));
      const halo = glowSprite(ctx.glowTex, '#ff8a3a', 0.3, 0.7);
      const dots = [];
      for (let i = 0; i < 28; i++) {
        const d = glowSprite(ctx.glowTex, '#ffb070', 0.03, 0.25);
        const a = (i / 28) * TAU;
        d.position.set(Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0);
        T.inner.add(d);
        dots.push(d);
      }
      T.inner.add(ember, halo);
      let acc = 0, prevA = null, lap = 0, endT = -1;
      const pt = new V3();
      impl = (dt, ptrs) => {
        let moving = false;
        for (const p of ptrs) {
          if (!planePoint(p, C, pt)) { if (p.id === ptrs[0].id) prevA = null; continue; }
          const lx = pt.x - C.x, ly = pt.y - C.y, r = Math.hypot(lx, ly);
          if (r > 0.04 && r < 0.34 && endT < 0) {
            const a = Math.atan2(ly, lx);
            if (prevA !== null) {
              const d = Math.min(0.7, Math.abs(wrap(a - prevA)));
              acc += d * sp;
              if (d > 0.015) {
                moving = true;
                ctx.sparks.burst(pt, { count: 2, color: '#ffa050', speed: 0.15, up: 0.25, life: 0.7, size: 0.012, gravity: 0.3, drag: 1.5 });
              }
            }
            prevA = a;
          } else prevA = null;
          break;
        }
        const prog = clamp01(acc / (TAU * 3.2));
        T.setProg(Math.max(T.prog, prog));
        const L = Math.floor(acc / TAU);
        if (L > lap && endT < 0) {
          lap = L;
          ctx.audio.swell(C);
          ctx.audio.glass(C, [523.25, 659.25, 783.99, 1046.5][Math.min(3, lap - 1)], 0.8);
          ctx.micro(C, '#ff9a4a', 0.35 + lap * 0.12);
          ctx.fxFlash(0.06 + 0.04 * lap);
        }
        const s = 1 + 2.4 * T.prog;
        ember.scale.setScalar(s * (1 + 0.08 * Math.sin(T.t * 17)));
        ember.material.color.setRGB(3, 1.2 + 1.4 * T.prog, 0.4 + 1.2 * T.prog);
        halo.scale.setScalar(0.3 * s * (1 + (moving ? 0.15 : 0)));
        const frac = (acc % TAU) / TAU;
        dots.forEach((d, i) => {
          const lit = i / dots.length < frac || L >= 3;
          d.material.opacity = lit ? 0.9 : 0.18 + 0.12 * Math.sin(T.t * 3 + i * 0.5);
          d.scale.setScalar(lit ? 0.045 : 0.028);
        });
        if (Math.random() < dt * (4 + 40 * T.prog)) ctx.sparks.burst(W(new V3((Math.random() - 0.5) * 0.04 * s, 0.02 * s, 0)), { count: 2, color: '#ff8a30', speed: 0.1, up: 0.5 + T.prog, life: 0.9, size: 0.012, gravity: 0.6, drag: 1 });
        if (prog >= 1 && endT < 0) { endT = 0; ctx.audio.riser(0.8); }
        if (endT >= 0) {
          endT += dt;
          ember.position.y += dt * (1 + endT * 8);
          halo.position.y = ember.position.y;
          ctx.sparks.burst(W(ember.position), { count: 8, color: '#ffb060', speed: 0.3, up: -0.5, life: 0.8, size: 0.02, gravity: 0, drag: 2 });
          if (endT > 0.7) T.finish();
        }
      };
      break;
    }

    // ── 바람개비: 휙휙 스칠수록 빨리 돌고, 바람의 빛줄기가 뿜어져 나온다 ──
    case 'wind': {
      const wheel = new THREE.Group();
      const cols = ['#8ff0e0', '#ffffff', '#6ad0ff', '#c8fff4'];
      for (let i = 0; i < 4; i++) {
        const sh = new THREE.Shape();
        sh.moveTo(0, 0); sh.lineTo(0.15, 0.0); sh.quadraticCurveTo(0.12, 0.09, 0, 0.0);
        const m = new THREE.Mesh(new THREE.ShapeGeometry(sh, 12), emiss(cols[i], 0.6, { side: THREE.DoubleSide }));
        m.rotation.z = (i / 4) * TAU;
        wheel.add(m);
      }
      const hub = new THREE.Mesh(new THREE.SphereGeometry(0.014, 16, 10), emiss('#ffe08a', 1));
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.22, 8), new THREE.MeshStandardMaterial({ color: '#c9a45a', metalness: 0.8, roughness: 0.3 }));
      stick.position.y = -0.11;
      T.inner.add(wheel, hub, stick);
      let w = 0, ang = 0, lastQ = 0, endT = -1;
      const pt = new V3(), prev = new Map();
      impl = (dt, ptrs) => {
        let hov = false;
        for (const p of ptrs) {
          if (!planePoint(p, C, pt)) { prev.delete(p.id); continue; }
          const lx = pt.x - C.x, ly = pt.y - C.y, r = Math.hypot(lx, ly);
          const pv = prev.get(p.id);
          prev.set(p.id, pt.clone());
          if (r > 0.19 || !pv) continue;
          hov = true;
          const vx = (pt.x - pv.x) / dt, vy = (pt.y - pv.y) / dt;
          const speed = Math.min(3, Math.hypot(vx, vy));
          if (speed > 0.15 && endT < 0) {
            const tang = (lx * vy - ly * vx) / Math.max(0.03, r);
            w += Math.sign(tang || 1) * speed * dt * 70 * sp;
            if (Math.random() < 0.3) ctx.haptic(p, Math.min(1, speed * 0.3), 20);
          }
        }
        w = Math.max(-45, Math.min(45, w)) * Math.exp(-dt * 0.5);
        ang += w * dt;
        wheel.rotation.z = ang;
        hub.material.emissiveIntensity = 1 + (hov ? 1 : 0);
        if (endT < 0) T.setProg(T.prog + (Math.abs(w) * dt * sp) / 110);
        const aw = Math.abs(w);
        if (Math.random() < dt * aw * 1.5) {
          const a = ang + Math.floor(Math.random() * 4) * (TAU / 4);
          const tip = W(new V3(Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0));
          ctx.sparks.burst(tip, { count: 3, color: Math.random() < 0.5 ? '#8ff0e0' : '#ffffff', speed: 0.6 + aw * 0.04, up: 0.4, life: 0.9, size: 0.01, gravity: -0.2, drag: 0.8 });
        }
        const q = Math.floor(T.prog * 5);
        if (q > lastQ) { lastQ = q; ctx.audio.glass(C, [587.33, 698.46, 880, 1046.5, 1174.7][q - 1] || 1174.7, 0.6); ctx.audio.swell(C); ctx.micro(C, '#8ff0e0', 0.3 + q * 0.1); }
        if (T.prog >= 1 && endT < 0) { endT = 0; w = 60; }
        if (endT >= 0) {
          endT += dt;
          ctx.sparks.burst(C, { count: 12, color: '#8ff0e0', speed: 2.2, up: 1.5, life: 1.2, size: 0.012, gravity: -0.3, drag: 0.6, hemi: false });
          if (endT > 0.8) T.finish();
        }
      };
      break;
    }

    // ── 반딧불: 날아다니는 빛을 잡으면 하늘로 수백 마리가 되어 퍼진다 ──
    case 'firefly': {
      const flies = [];
      for (let i = 0; i < 7; i++) {
        const g = new THREE.Group();
        const core = new THREE.Mesh(new THREE.SphereGeometry(0.009, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 3.2, 1.0) }));
        const glow = glowSprite(ctx.glowTex, '#d8ff6a', 0.13, 0.6);
        g.add(core, glow);
        T.inner.add(g);
        const R = () => Math.random();
        flies.push({ g, glow, f: [0.4 + R() * 0.5, 0.5 + R() * 0.6, 0.3 + R() * 0.5], ph: [R() * 9, R() * 9, R() * 9], blink: 1.5 + R() * 2, caught: false, vy: 0, hov: 0 });
      }
      let caught = 0, endT = -1;
      impl = (dt, ptrs) => {
        for (const f of flies) {
          if (f.caught) {
            f.vy += dt * 3;
            f.g.position.y += f.vy * dt;
            f.glow.material.opacity *= Math.exp(-dt * 2);
            if (f.g.position.y > 2) f.g.visible = false;
            continue;
          }
          const tt = T.t * 0.9;
          f.g.position.set(0.3 * Math.sin(tt * f.f[0] + f.ph[0]) + 0.06 * Math.sin(tt * 2.3 + f.ph[1]), 0.05 + 0.16 * Math.sin(tt * f.f[1] + f.ph[1]), 0.04 + 0.16 * Math.sin(tt * f.f[2] + f.ph[2]));
          const wp = W(f.g.position).clone();
          const hov = ptrs.some((p) => hoverNear(p, wp, 0.06));
          f.hov += ((hov ? 1 : 0) - f.hov) * (1 - Math.exp(-dt * 12));
          f.glow.material.opacity = 0.3 + 0.55 * Math.pow(Math.max(0, Math.sin(T.t * f.blink + f.ph[0])), 2) + 0.4 * f.hov;
          f.g.scale.setScalar(1 + 0.6 * f.hov);
          if (endT >= 0) continue;
          for (const p of ptrs) {
            if (T.tap(p, wp, 0.06, 'f' + flies.indexOf(f))) {
              f.caught = true;
              caught++;
              T.setProg(caught / 6);
              ctx.audio.chirp(wp);
              ctx.audio.glass(wp, [659.25, 783.99, 880, 1046.5, 1174.7, 1318.5][caught - 1] || 1318.5, 0.6);
              ctx.sparks.burst(wp, { count: 160, color: '#d8ff6a', speed: 2.2, up: 4, life: 3, size: 0.02, gravity: -0.15, drag: 0.5, jitterColor: 0.2 });
              ctx.micro(wp, '#d8ff6a', 0.3 + caught * 0.1);
              ctx.haptic(p, 0.7, 60);
              break;
            }
          }
          if (caught >= 6 && endT < 0) endT = 0;
        }
        if (endT >= 0) {
          endT += dt;
          for (const f of flies) if (!f.caught) { f.caught = true; f.vy = 1; }
          if (endT > 0.9) T.finish();
        }
      };
      break;
    }

    // ── 종: 스치듯 지나가면 울리며 흔들린다. 손으로 쓸면 글리산도 ──
    case 'chime': {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.4, 8), new THREE.MeshStandardMaterial({ color: '#c9a45a', metalness: 0.9, roughness: 0.25 }));
      bar.rotation.z = Math.PI / 2;
      bar.position.y = 0.2;
      T.inner.add(bar);
      const NOTES = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.7];
      const bars = [];
      for (let i = 0; i < 7; i++) {
        const len = 0.3 - i * 0.022;
        const piv = new THREE.Group();
        piv.position.set(-0.17 + i * (0.34 / 6), 0.2, 0);
        const geo = new THREE.CylinderGeometry(0.011, 0.011, len, 14);
        geo.translate(0, -len / 2 - 0.02, 0);
        const m = new THREE.Mesh(geo, emiss(new THREE.Color().setHSL(0.72 - i * 0.03, 0.7, 0.68), 0.35, { metalness: 0.6, roughness: 0.2 }));
        piv.add(m);
        T.inner.add(piv);
        bars.push({ piv, m, len, th: 0, w: 0, flash: 0, note: NOTES[i], cool: 0 });
      }
      let count = 0, endT = -1;
      const lastBar = new Map(), prevDir = new Map(), prevPos = new Map();
      impl = (dt, ptrs) => {
        for (const b of bars) {
          b.w += (-60 * b.th - 2.5 * b.w) * dt;
          b.th += b.w * dt;
          b.piv.rotation.x = b.th;
          b.flash *= Math.exp(-dt * 4);
          b.cool -= dt;
          b.m.material.emissiveIntensity = 0.12 + b.flash * 2.2;
        }
        if (endT >= 0) {
          endT += dt;
          const i = Math.floor(endT / 0.08);
          if (i < bars.length && Math.floor((endT - dt) / 0.08) < i) { const b = bars[i]; b.w += 3; b.flash = 1; ctx.audio.glass(W(new V3(b.piv.position.x, 0.05, 0)), b.note * 2, 0.6); }
          if (endT > 1.0) T.finish();
          return;
        }
        for (const p of ptrs) {
          // 프레임 사이에 휙 지나간 경로도 촘촘히 훑는다 (빠르게 쓸어도 모든 종이 울리게)
          const pd = prevDir.get(p.id) || p.ray.direction.clone();
          const pp = p.pos ? prevPos.get(p.id) || p.pos.clone() : null;
          prevDir.set(p.id, p.ray.direction.clone());
          if (p.pos) prevPos.set(p.id, p.pos.clone());
          const seq = [];
          const ray = new THREE.Ray();
          for (let s = 1; s <= 6; s++) {
            ray.origin.copy(p.ray.origin);
            ray.direction.copy(pd).lerp(p.ray.direction, s / 6).normalize();
            const hp = pp ? pp.clone().lerp(p.pos, s / 6) : null;
            let hit = -1;
            bars.forEach((b, i) => {
              const top = W(b.piv.position).clone();
              const bot = top.clone().add(new V3(0, -b.len - 0.02, 0));
              const dRay = ray.distanceSqToSegment(top, bot);
              const dTouch = hp ? new THREE.Line3(top, bot).closestPointToPoint(hp, true, _b).distanceTo(hp) : 9;
              if (dRay < 0.026 * 0.026 || dTouch < 0.035) hit = i;
            });
            if (hit >= 0 && seq[seq.length - 1] !== hit) seq.push(hit);
          }
          if (!seq.length) lastBar.set(p.id, -1);
          for (const hit of seq) {
            const prevHit = lastBar.get(p.id);
            lastBar.set(p.id, hit);
            if (hit === prevHit && !p.down) continue;
            const b = bars[hit];
            if (b.cool > 0 && !p.down) continue;
            b.cool = 0.12;
            b.w += (Math.random() < 0.5 ? -1 : 1) * 3.5;
            b.flash = 1;
            count++;
            T.setProg(count / 14);
            const wp = W(new V3(b.piv.position.x, 0.2 - b.len * 0.7, 0)).clone();
            ctx.audio.glass(wp, b.note, 0.85);
            ctx.sparks.burst(wp, { count: 26, color: b.m.material.color, speed: 0.6, up: 0.5, life: 0.9, size: 0.009, gravity: -0.6, drag: 1.2 });
            ctx.haptic(p, 0.5, 40);
            if (count % 3 === 0) ctx.micro(wp, '#b48cff', 0.25 + count * 0.03);
            if (count >= 14) { endT = 0; ctx.audio.fanfare(C); break; }
          }
        }
      };
      break;
    }

    // ── 별: 하나씩 가리키면 빛이 켜지고 선이 이어져 별자리가 된다 ──
    case 'star': {
      const PTS = [[-0.25, -0.02], [-0.16, 0.1], [-0.05, 0.04], [0.03, 0.17], [0.13, 0.08], [0.24, 0.16], [0.21, -0.05]];
      const stars = PTS.map(([x, y], i) => {
        const g = new THREE.Group();
        g.position.set(x, y, 0);
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.012), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 1.1, 0.8) }));
        const glow = glowSprite(ctx.glowTex, '#ffe48a', 0.09, 0.35);
        g.add(core, glow);
        T.inner.add(g);
        return { g, core, glow, lit: false, pop: 0, ph: i * 1.3 };
      });
      const lines = new THREE.Group();
      T.inner.add(lines);
      const lineMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.8, 0.9), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
      const segs = [];
      let last = null, lit = 0, endT = -1;
      impl = (dt, ptrs) => {
        for (const s of stars) {
          s.pop *= Math.exp(-dt * 5);
          s.g.rotation.z += dt;
          const tw = 0.5 + 0.5 * Math.sin(T.t * 3 + s.ph);
          s.glow.material.opacity = s.lit ? 0.95 : 0.25 + 0.2 * tw;
          s.glow.scale.setScalar((s.lit ? 0.16 : 0.08) + s.pop * 0.25);
          s.core.scale.setScalar((s.lit ? 1.6 : 1) + s.pop * 1.5);
        }
        for (const sg of segs) { sg.k = Math.min(1, sg.k + dt * 5); sg.m.scale.y = Math.max(0.001, sg.len * sg.k); }
        if (endT >= 0) {
          endT += dt;
          lineMat.color.setRGB(2.2 + endT * 3, 1.8 + endT * 3, 0.9 + endT * 3);
          if (endT > 1) T.finish();
          return;
        }
        for (const p of ptrs) {
          for (const s of stars) {
            if (s.lit) continue;
            const wp = W(s.g.position).clone();
            if (!hoverNear(p, wp, 0.04)) continue;
            s.lit = true;
            s.pop = 1;
            lit++;
            T.setProg(lit / stars.length);
            if (last) {
              const a = last.g.position, b = s.g.position;
              const len = a.distanceTo(b);
              const geo = new THREE.CylinderGeometry(0.0025, 0.0025, 1, 6);
              geo.translate(0, 0.5, 0);
              const m = new THREE.Mesh(geo, lineMat);
              m.position.copy(a);
              m.quaternion.setFromUnitVectors(new V3(0, 1, 0), _a.subVectors(b, a).normalize());
              lines.add(m);
              segs.push({ m, len, k: 0 });
            }
            last = s;
            ctx.audio.glass(wp, [659.25, 783.99, 880, 1046.5, 1174.7, 1318.5, 1567.98][lit - 1], 0.8);
            ctx.sparks.burst(wp, { count: 50, color: '#ffe48a', speed: 0.8, up: 0.6, life: 1.0, size: 0.01, gravity: -0.4, drag: 1.4 });
            ctx.spawnMeteor();
            ctx.micro(wp, '#ffe48a', 0.25 + lit * 0.08);
            ctx.haptic(p, 0.5, 40);
            if (lit === stars.length) { endT = 0; ctx.audio.sparkleUp(C); for (let i = 0; i < 6; i++) ctx.spawnMeteor(); }
          }
        }
      };
      break;
    }

    // ── 방울: 그릇에서 무지갯빛 방울이 떠오른다. 터뜨릴 때마다 하늘에 거대한 방울이 늘어난다 ──
    case 'bubble': {
      const bubs = [];
      let spawnT = 0, popped = 0, endT = -1;
      const geo = new THREE.SphereGeometry(1, 32, 20);
      impl = (dt, ptrs) => {
        spawnT -= dt * sp;
        if (spawnT < 0 && endT < 0 && bubs.length < 7) {
          spawnT = 0.55 + Math.random() * 0.4;
          const m = new THREE.Mesh(geo, ctx.bubbleMat);
          const r = 0.03 + Math.random() * 0.03;
          m.position.set((Math.random() - 0.5) * 0.12, -0.17, (Math.random() - 0.5) * 0.08);
          m.scale.setScalar(0.001);
          T.inner.add(m);
          bubs.push({ m, r, age: 0, vx: (Math.random() - 0.5) * 0.1, ph: Math.random() * 9, vz: (Math.random() - 0.2) * 0.08 });
        }
        for (let i = bubs.length - 1; i >= 0; i--) {
          const b = bubs[i];
          b.age += dt;
          b.m.position.y += dt * 0.075 * sp;
          b.m.position.x += (b.vx * 0.3 + 0.03 * Math.sin(T.t * 1.7 + b.ph)) * dt;
          b.m.position.z += b.vz * 0.3 * dt;
          const wp = W(b.m.position).clone();
          const hov = ptrs.some((p) => hoverNear(p, wp, b.r + 0.012));
          const s = b.r * Math.min(1, b.age * 3) * (hov ? 1.15 : 1) * (1 + 0.04 * Math.sin(T.t * 6 + b.ph));
          b.m.scale.set(s, s * (1 + 0.05 * Math.sin(T.t * 5 + b.ph)), s);
          let pop = b.m.position.y > 0.5;
          if (!pop && endT < 0) for (const p of ptrs) if (T.tap(p, wp, b.r + 0.012, 'b' + b.ph)) {
            pop = true;
            popped++;
            T.setProg(popped / 8);
            ctx.audio.pop(wp, b.r);
            ctx.audio.glass(wp, [783.99, 880, 1046.5, 1174.7, 1318.5, 1567.98, 1760, 2093][popped - 1] || 2093, 0.45);
            ctx.sparks.burst(wp, { count: 90, color: new THREE.Color().setHSL(Math.random(), 0.8, 0.75), speed: 1.2, up: 0.4, life: 0.9, size: 0.009, gravity: -0.5, drag: 1.6, jitterColor: 1 });
            ctx.micro(wp, '#ff8ad0', 0.25 + popped * 0.07);
            ctx.haptic(p, 0.6, 30);
            break;
          }
          if (pop) { T.inner.remove(b.m); bubs.splice(i, 1); }
        }
        if (popped >= 8 && endT < 0) endT = 0;
        if (endT >= 0) { endT += dt; if (endT > 0.5) T.finish(); }
      };
      break;
    }
  }

  T.update = (dt, ptrs) => {
    T.t += dt;
    if (T.exit < 0) {
      T.group.scale.setScalar(Math.max(0.001, outElastic(clamp01(T.t / 0.9))));
      impl(dt, ptrs);
    } else {
      T.exit += dt / 0.7;
      const k = clamp01(T.exit);
      T.group.scale.setScalar(Math.max(0.001, k < 0.25 ? 1 + k * 0.8 : 1.2 * Math.pow(1 - (k - 0.25) / 0.75, 2)));
      if (k >= 1) T.dispose();
    }
    return T.exit < 1;
  };
  T.dispose = () => {
    ctx.scene.remove(T.group);
    T.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material !== ctx.bubbleMat) o.material.dispose?.(); });
  };
  return T;
}
