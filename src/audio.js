// 보정실 오디오 엔진
// 근거: Blesser & Salter (2007) 청각 건축, Zahorik (2002) 직접음/잔향음 비율과 초기 반사,
//       Eramudugolla et al. (2005) 변화 농 → 배경음을 여러 겹 깔아 둔다,
//       Perron (2018) 호러 음향 관습 → 60Hz 이하 드론, 불협화음 금지.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
  }

  async start() {
    if (this.ready) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = (this.ctx = new AC());
    try { await ctx.resume(); } catch (e) { /* 일부 브라우저는 제스처 안에서만 */ }

    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(ctx.destination);

    // 모든 소리는 bus로 → 직접음(dry) + 초기반사 지연(pre) → 작은 방/큰 홀 컨볼버
    this.bus = ctx.createGain();
    this.dry = ctx.createGain();
    this.bus.connect(this.dry);
    this.dry.connect(this.master);

    this.pre = ctx.createDelay(0.3);
    this.bus.connect(this.pre);
    this.convS = ctx.createConvolver();
    this.convS.buffer = this._ir(0.5, 3.4);
    this.convL = ctx.createConvolver();
    this.convL.buffer = this._ir(4.2, 2.3);
    this.gS = ctx.createGain();
    this.gL = ctx.createGain();
    this.pre.connect(this.convS);
    this.pre.connect(this.convL);
    this.convS.connect(this.gS);
    this.convL.connect(this.gL);
    this.gS.connect(this.master);
    this.gL.connect(this.master);

    this.noiseBuf = this._noise(2);
    this.r = 0;
    this.awe = 0;
    this.setReverb(0, 0, true);
    this._ambience();
    this.ready = true;
  }

  suspend() { if (this.ctx) this.ctx.suspend(); }
  resume() { if (this.ctx) this.ctx.resume(); }

  _noise(seconds) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  // 지수 감쇠 노이즈로 만든 임펄스 응답
  _ir(seconds, decay) {
    const ctx = this.ctx;
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const b = ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    return b;
  }

  // r: 0(작은 방) → 1(큰 홀), awe: 열린 공간 정도
  setReverb(r, awe = this.awe, instant = false) {
    if (!this.ctx) return;
    this.r = r;
    this.awe = awe;
    const t = this.ctx.currentTime;
    const tc = instant ? 0.001 : 0.15;
    const big = Math.min(1, Math.max(r, awe));
    const wet = 0.12 + 0.3 * r + 0.3 * awe;
    this.gS.gain.setTargetAtTime(wet * (1 - big), t, tc);
    this.gL.gain.setTargetAtTime(wet * big, t, tc);
    this.dry.gain.setTargetAtTime(1 - 0.22 * r - 0.2 * awe, t, tc);
    this.pre.delayTime.setTargetAtTime(0.004 + 0.03 * r + 0.05 * awe, t, tc);
  }

  // 공간 음원
  panner(pos) {
    const p = this.ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = 0.8;
    p.rolloffFactor = 1;
    this.setPannerPos(p, pos);
    p.connect(this.bus);
    return p;
  }

  setPannerPos(p, pos) {
    if (p.positionX) {
      p.positionX.value = pos.x;
      p.positionY.value = pos.y;
      p.positionZ.value = pos.z;
    } else {
      p.setPosition(pos.x, pos.y, pos.z);
    }
  }

  updateListener(matrixWorld) {
    if (!this.ctx) return;
    const e = matrixWorld.elements;
    const px = e[12], py = e[13], pz = e[14];
    const fx = -e[8], fy = -e[9], fz = -e[10];
    const ux = e[4], uy = e[5], uz = e[6];
    const l = this.ctx.listener;
    if (l.positionX) {
      l.positionX.value = px; l.positionY.value = py; l.positionZ.value = pz;
      l.forwardX.value = fx; l.forwardY.value = fy; l.forwardZ.value = fz;
      l.upX.value = ux; l.upY.value = uy; l.upZ.value = uz;
    } else {
      l.setPosition(px, py, pz);
      l.setOrientation(fx, fy, fz, ux, uy, uz);
    }
  }

  _out(pos) {
    return pos ? this.panner(pos) : this.bus;
  }

  _env(g, t, peak, attack, decay) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  _osc(type, freq, peak, attack, decay, out, when = 0, endFreq = null) {
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + attack + decay);
    const g = ctx.createGain();
    this._env(g, t, peak, attack, decay);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + attack + decay + 0.05);
  }

  _burst(filterType, freq, q, peak, decay, out, when = 0) {
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    this._env(g, t, peak, 0.002, decay);
    s.connect(f);
    f.connect(g);
    g.connect(out);
    s.start(t, Math.random() * 1.5);
    s.stop(t + decay + 0.05);
  }

  // ── 배경음 (형광등 험, 공조음) ──
  _ambience() {
    const ctx = this.ctx;
    const amb = ctx.createGain();
    amb.gain.value = 1;
    amb.connect(this.bus);
    // 형광등 안정기 험: 120Hz/240Hz (60Hz 이하 드론은 쓰지 않음)
    [[120, 0.0045], [240, 0.0025], [360, 0.001]].forEach(([f, v]) => {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = v;
      o.connect(g);
      g.connect(amb);
      o.start();
    });
    // 공조음: 걸러낸 노이즈
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 90;
    const g = ctx.createGain();
    g.gain.value = 0.05;
    s.connect(lp);
    lp.connect(hp);
    hp.connect(g);
    g.connect(amb);
    s.start();
    this.amb = amb;
  }

  // ── 효과음 ──
  tick(pos) {
    if (!this.ready) return;
    const out = this._out(pos);
    this._burst('highpass', 3800, 0.7, 0.11, 0.018, out);
  }

  chime(pos) {
    if (!this.ready) return;
    const out = this._out(pos);
    [[659.3, 0], [523.3, 0.55], [784.0, 1.1]].forEach(([f, w]) => {
      this._osc('sine', f, 0.09, 0.005, 1.6, out, w);
      this._osc('sine', f * 2.76, 0.02, 0.005, 0.6, out, w);
    });
  }

  softCall(pos) {
    if (!this.ready) return;
    const out = this._out(pos);
    this._osc('sine', 1318.5, 0.05, 0.01, 1.2, out);
    this._osc('sine', 1975.5, 0.02, 0.01, 0.8, out, 0.12);
  }

  doorClose(pos) {
    if (!this.ready) return;
    const out = this._out(pos);
    this._burst('lowpass', 320, 0.8, 0.7, 0.28, out);
    this._osc('sine', 92, 0.35, 0.004, 0.3, out, 0, 70);
    this._burst('bandpass', 2400, 2, 0.22, 0.03, out, 0.06);
  }

  relay(pos) {
    if (!this.ready) return;
    const out = this._out(pos);
    this._burst('bandpass', 2800, 3, 0.07, 0.015, out);
    this._burst('bandpass', 2300, 3, 0.05, 0.015, out, 0.04);
  }

  pickUp(pos) {
    if (!this.ready) return;
    const out = this._out(pos);
    this._osc('sine', 880, 0.05, 0.003, 0.06, out, 0, 1100);
  }

  tock(pos) {
    if (!this.ready) return;
    const out = this._out(pos);
    this._osc('sine', 540, 0.4, 0.002, 0.13, out, 0, 400);
    this._burst('bandpass', 2600, 1.2, 0.18, 0.03, out);
  }

  counter(pos) {
    if (!this.ready) return;
    const out = this._out(pos);
    this._burst('bandpass', 4200, 4, 0.12, 0.012, out, 0.12);
    this._burst('bandpass', 3600, 4, 0.08, 0.012, out, 0.16);
  }

  wrong(pos) {
    if (!this.ready) return;
    const out = this._out(pos);
    this._osc('sine', 330, 0.06, 0.004, 0.12, out);
    this._osc('sine', 311, 0.05, 0.004, 0.14, out, 0.09);
  }

  lampOn(pos) {
    if (!this.ready) return;
    const out = this._out(pos);
    this._burst('bandpass', 2000, 3, 0.1, 0.02, out);
    this._osc('sine', 1046.5, 0.04, 0.01, 0.5, out, 0.05);
  }

  leverClunk(pos) {
    if (!this.ready) return;
    const out = this._out(pos);
    for (let i = 0; i < 5; i++) this._burst('bandpass', 3000, 5, 0.05, 0.01, out, i * 0.05);
    this._osc('sine', 150, 0.45, 0.003, 0.22, out, 0.26, 110);
    this._burst('lowpass', 900, 0.8, 0.4, 0.16, out, 0.26);
  }

  // 공간이 열릴 때의 패드: 밝은 장화음, 느린 어택 (갑작스러운 굉음 금지)
  pad() {
    if (!this.ready) return () => {};
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 5);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(600, t);
    lp.frequency.linearRampToValueAtTime(3200, t + 8);
    lp.connect(g);
    g.connect(this.bus);
    const oscs = [];
    [261.63, 329.63, 392.0, 493.88, 587.33, 783.99, 987.77].forEach((f, i) => {
      [-4, 4].forEach((det) => {
        const o = ctx.createOscillator();
        o.type = i < 2 ? 'triangle' : 'sine';
        o.frequency.value = f;
        o.detune.value = det;
        const og = ctx.createGain();
        og.gain.value = 0.022;
        o.connect(og);
        og.connect(lp);
        o.start(t);
        oscs.push(o);
      });
    });
    return (release = 6) => {
      const n = ctx.currentTime;
      g.gain.cancelScheduledValues(n);
      g.gain.setValueAtTime(g.gain.value, n);
      g.gain.exponentialRampToValueAtTime(0.0001, n + release);
      oscs.forEach((o) => o.stop(n + release + 0.1));
    };
  }

  bell(pos) {
    if (!this.ready) return;
    const out = this._out(pos);
    [[1046.5, 0.16, 2.8], [2093, 0.05, 1.6], [2826, 0.04, 1.1], [3600, 0.02, 0.6]].forEach(([f, v, d]) => {
      this._osc('sine', f, v, 0.002, d, out);
    });
  }

  // ── 미니 인터랙션 소리 ──
  // 비눗방울: 짧은 '퐁' (작을수록 높다) + 얇은 막이 터지는 소리
  pop(pos, size = 0.05) {
    if (!this.ready) return;
    const out = this._out(pos);
    const f = 1500 - size * 9000 + Math.random() * 200;
    this._osc('sine', f, 0.22, 0.002, 0.09, out, 0, f * 0.35);
    this._burst('highpass', 5200, 0.8, 0.09, 0.025, out);
  }

  // 유리/크리스털 종: 비조화 배음 (종소리처럼)
  glass(pos, freq, vel = 1) {
    if (!this.ready) return;
    const out = this._out(pos);
    [[1, 0.16, 2.4], [2.76, 0.05, 1.3], [5.4, 0.025, 0.7], [8.93, 0.012, 0.35]].forEach(([m, pk, d]) => {
      this._osc('sine', freq * m, pk * vel, 0.002, d, out);
    });
    this._burst('bandpass', freq * 4, 6, 0.04 * vel, 0.02, out);
  }

  // 반딧불이 우는 소리 (어디 있는지 귀로 찾게)
  chirp(pos) {
    if (!this.ready) return;
    const out = this._out(pos);
    this._osc('sine', 2900, 0.05, 0.004, 0.05, out, 0, 3600);
    this._osc('sine', 3300, 0.04, 0.004, 0.05, out, 0.09, 4100);
  }

  // 잡았을 때: 올라가는 반짝임
  sparkleUp(pos) {
    if (!this.ready) return;
    [784, 988, 1175, 1568, 1976].forEach((f, i) => this.glass(pos, f, 0.45 - i * 0.05));
    const out = this._out(pos);
    [784, 988, 1175, 1568, 1976].forEach((f, i) => this._osc('sine', f, 0.06, 0.003, 0.5, out, i * 0.055));
  }

  // 단계 완료: 화음이 차례로 울린다
  fanfare(pos) {
    if (!this.ready) return;
    const out = this._out(pos);
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      this._osc('sine', f, 0.08, 0.004, 1.8, out, i * 0.09);
      this._osc('triangle', f * 2, 0.015, 0.004, 0.9, out, i * 0.09);
    });
    this._osc('sine', 130.8, 0.12, 0.3, 2.2, out);
  }

  // 방의 배경음을 끊거나 되살린다 (암전의 정적: 소리의 부재가 기대를 만든다)
  ambience(on, sec = 0.4) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.amb.gain.cancelScheduledValues(t);
    this.amb.gain.setTargetAtTime(on ? 1 : 0.0001, t, sec / 3);
  }

  // 균열이 번지는 동안 차오르는 상승음
  riser(dur = 1.8) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 4;
    bp.frequency.setValueAtTime(200, t);
    bp.frequency.exponentialRampToValueAtTime(5200, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32, t + dur);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
    s.connect(bp); bp.connect(g); g.connect(this.bus);
    s.start(t); s.stop(t + dur + 0.1);
    [110, 164.8, 220].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 4, t + dur);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(300, t);
      lp.frequency.exponentialRampToValueAtTime(4000, t + dur);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.0001, t);
      og.gain.exponentialRampToValueAtTime(0.05 - i * 0.012, t + dur);
      og.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.06);
      o.connect(lp); lp.connect(og); og.connect(this.bus);
      o.start(t); o.stop(t + dur + 0.1);
    });
  }

  // 굉음: 낮은 충격 + 넓은 노이즈
  boom() {
    if (!this.ready) return;
    this._osc('sine', 58, 0.9, 0.004, 2.8, this.bus, 0, 28);
    this._osc('triangle', 116, 0.35, 0.004, 1.2, this.bus, 0, 40);
    this._burst('lowpass', 900, 0.6, 0.7, 1.6, this.bus);
    this._burst('bandpass', 2600, 0.8, 0.25, 0.9, this.bus);
  }

  // 부서지는 소리: 짧고 높은 파편음 여러 개
  shatter(pos) {
    if (!this.ready) return;
    const out = this._out(pos);
    for (let i = 0; i < 26; i++) {
      const w = Math.random() * 0.9;
      this._burst('bandpass', 2500 + Math.random() * 6000, 6, 0.09, 0.05 + Math.random() * 0.15, out, w);
      if (i % 3 === 0) this._osc('sine', 1800 + Math.random() * 3000, 0.025, 0.002, 0.4, out, w);
    }
  }

  // 빛의 물결: 깊고 넓게 울리는 화음
  swell(pos) {
    if (!this.ready) return;
    const out = this._out(pos);
    const base = [130.81, 146.83, 164.81, 196.0][Math.floor(Math.random() * 4)];
    [[1, 0.13, 5], [1.5, 0.08, 4.5], [2, 0.06, 4], [3, 0.03, 3.2], [4, 0.015, 2.5]].forEach(([m, v, d]) => {
      this._osc('sine', base * m, v, 0.04, d, out);
    });
  }

  // 벽이 수면에 닿는 소리
  thud(pos) {
    if (!this.ready) return;
    const out = this._out(pos);
    this._osc('sine', 72, 0.4, 0.004, 1.4, out, 0, 36);
    this._burst('lowpass', 500, 0.7, 0.3, 0.7, out);
  }

  haptic(source, intensity = 0.5, ms = 80) {
    try {
      const h = source?.gamepad?.hapticActuators?.[0];
      if (h && h.pulse) h.pulse(intensity, ms);
    } catch (e) { /* 무시 */ }
  }
}
