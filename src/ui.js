// 3D UI: 캔버스 텍스트, 작업대 패널, 버튼, 라벨
// 모든 UI는 작업대 위의 물건(다이제틱)으로 두어 PC와 VR에서 똑같이 동작한다.
import * as THREE from 'three';

export const FONT = '"Noto Sans KR", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';

export const CAT_COLOR = {
  gradual: '#e5a23a', // 아주 천천히 바뀐 것
  offview: '#3fb8c9', // 다른 곳을 보는 사이 바뀐 것
  audio: '#c27ad6', // 소리
};

export async function loadFonts() {
  if (!document.fonts) return;
  const loads = [
    document.fonts.load(`400 32px "Noto Sans KR"`),
    document.fonts.load(`700 32px "Noto Sans KR"`),
  ];
  await Promise.race([Promise.all(loads), new Promise((r) => setTimeout(r, 3000))]);
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function canvasTexture(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// 한국어 줄바꿈: 공백 단위로 먼저, 너무 긴 단어는 글자 단위로
export function wrapText(ctx, text, maxW) {
  const out = [];
  for (const para of String(text).split('\n')) {
    const words = para.split(' ');
    let line = '';
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width <= maxW) {
        line = test;
        continue;
      }
      if (line) out.push(line);
      if (ctx.measureText(w).width <= maxW) {
        line = w;
      } else {
        let chunk = '';
        for (const ch of w) {
          if (ctx.measureText(chunk + ch).width > maxW) {
            out.push(chunk);
            chunk = ch;
          } else chunk += ch;
        }
        line = chunk;
      }
    }
    out.push(line);
  }
  return out;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ── 작업대 패널 (종이 카드 느낌) ──
export class Panel {
  constructor(widthM = 0.62, heightM = 0.4, px = 1100) {
    this.w = widthM;
    this.h = heightM;
    this.canvas = makeCanvas(px, Math.round((px * heightM) / widthM));
    this.ctx = this.canvas.getContext('2d');
    this.tex = canvasTexture(this.canvas);
    this.group = new THREE.Group();
    const back = new THREE.Mesh(
      new THREE.BoxGeometry(widthM + 0.02, heightM + 0.02, 0.012),
      new THREE.MeshStandardMaterial({ color: '#3a2a1e', roughness: 0.7 })
    );
    back.position.z = -0.007;
    this.group.add(back);
    this.face = new THREE.Mesh(
      new THREE.PlaneGeometry(widthM, heightM),
      new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false })
    );
    this.group.add(this.face);
    this.buttons = [];
  }

  // 텍스트 블록 배열을 그린다: {text, size, weight, color, gap, align}
  draw(blocks, opts = {}) {
    const { ctx, canvas } = this;
    const W = canvas.width, H = canvas.height;
    ctx.fillStyle = opts.bg || '#f3ead8';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(90,60,30,0.25)';
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, W - 28, H - 28);
    const pad = 54;
    let y = opts.top ?? 64;
    for (const b of blocks) {
      if (b.dots) {
        // 범주 범례
        ctx.font = `400 ${b.size || 30}px ${FONT}`;
        for (const [color, label] of b.dots) {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(pad + 12, y + (b.size || 30) * 0.45, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#3b2b1d';
          ctx.textBaseline = 'top';
          ctx.textAlign = 'left';
          ctx.fillText(label, pad + 34, y);
          y += (b.size || 30) * 1.35;
        }
        y += b.gap ?? 6;
        continue;
      }
      const size = b.size || 34;
      ctx.font = `${b.weight || 400} ${size}px ${FONT}`;
      ctx.fillStyle = b.color || '#2f2318';
      ctx.textBaseline = 'top';
      ctx.textAlign = b.align || 'left';
      const x = b.align === 'center' ? W / 2 : pad;
      const lines = wrapText(ctx, b.text, W - pad * 2);
      for (const l of lines) {
        ctx.fillText(l, x, y);
        y += size * 1.38;
      }
      y += b.gap ?? 10;
    }
    this.tex.needsUpdate = true;
  }

  clearButtons(registry) {
    for (const b of this.buttons) {
      this.group.remove(b);
      registry.delete(b);
      b.geometry.dispose();
    }
    this.buttons = [];
  }

  // defs: {label, x, y, w, h, onSelect, color, active} (패널 중심 기준 미터)
  setButtons(defs, registry) {
    this.clearButtons(registry);
    for (const d of defs) {
      const btn = makeButton(d.label, d.w || 0.12, d.h || 0.05, d.color, d.active);
      btn.position.set(d.x, d.y, 0.008);
      btn.userData.onSelect = d.onSelect;
      btn.userData.isButton = true;
      btn.userData.def = d;
      this.group.add(btn);
      this.buttons.push(btn);
      if (d.onSelect) registry.add(btn);
    }
  }
}

export function makeButton(label, w, h, color = '#7a5232', active = false) {
  const pxW = 512, pxH = Math.round((512 * h) / w);
  const c = makeCanvas(pxW, pxH);
  const ctx = c.getContext('2d');
  drawButtonFace(ctx, pxW, pxH, label, color, active);
  const tex = canvasTexture(c);
  const side = new THREE.MeshStandardMaterial({ color: '#2b1f16', roughness: 0.6 });
  const front = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, emissive: '#000000' });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.014), [side, side, side, side, front, side]);
  mesh.userData.hoverMat = front;
  mesh.userData.redraw = (lbl, col = color, act = false) => {
    drawButtonFace(ctx, pxW, pxH, lbl, col, act);
    tex.needsUpdate = true;
  };
  return mesh;
}

function drawButtonFace(ctx, W, H, label, color, active) {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = active ? '#f0c45a' : color;
  roundRect(ctx, 0, 0, W, H, Math.min(W, H) * 0.18);
  ctx.fill();
  ctx.fillStyle = active ? '#2b1f16' : '#fbf3e3';
  let size = Math.round(H * 0.46);
  ctx.font = `700 ${size}px ${FONT}`;
  while (ctx.measureText(label).width > W * 0.88 && size > 10) {
    size -= 2;
    ctx.font = `700 ${size}px ${FONT}`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, W / 2, H / 2 + size * 0.04);
}

// ── 공개 단계의 번호 핀 라벨 ──
export function makePinSprite(num, title, detail, color, swatches = null) {
  const W = 900, H = 230;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(28,22,16,0.86)';
  roundRect(ctx, 4, 4, W - 8, H - 8, 34);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  roundRect(ctx, 4, 4, W - 8, H - 8, 34);
  ctx.stroke();
  // 번호
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(110, H / 2, 70, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1c1610';
  ctx.font = `700 84px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(num), 110, H / 2 + 4);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#fbf3e3';
  ctx.font = `700 52px ${FONT}`;
  ctx.fillText(title, 210, 40);
  ctx.font = `400 40px ${FONT}`;
  ctx.fillStyle = '#e6dccb';
  ctx.fillText(detail, 210, 120);
  if (swatches) {
    const [a, b] = swatches;
    const x0 = W - 190;
    ctx.fillStyle = a;
    ctx.fillRect(x0, 120, 60, 50);
    ctx.fillStyle = b;
    ctx.fillRect(x0 + 90, 120, 60, 50);
    ctx.fillStyle = '#fbf3e3';
    ctx.font = `700 36px ${FONT}`;
    ctx.fillText('→', x0 + 64, 126);
  }
  const tex = canvasTexture(c);
  const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, opacity: 0 });
  const s = new THREE.Sprite(mat);
  s.scale.set(0.62, (0.62 * H) / W, 1);
  s.renderOrder = 20;
  return s;
}

// 작은 동그라미 핀 (가리킨 곳 표시 등)
export function makeDot(color, r = 0.03) {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(r, 20, 12),
    new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true })
  );
  m.renderOrder = 21;
  return m;
}
