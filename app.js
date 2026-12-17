'use strict';
/* =====================================================================
   PASSINHO SHOWDOWN — a baile funk passinho rhythm battle
   Plain JS, no build step. Canvas gameplay, DOM menus, WebAudio sound.
   Part 1: config, data, audio engine (MP3 + synthesized fallback), SFX
   ===================================================================== */
const ASSET_V = '1';
const MUSIC_DIR = 'assets/music/';
const FONT = '"Arial Black","Segoe UI Black",Impact,system-ui,sans-serif';

// ---------- utils ----------
const $ = (s) => document.querySelector(s);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const nowS = () => performance.now() / 1000;
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(r) { let u = 0; while (u === 0) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
function pickW(list, r) {
  let s = 0; for (const [, w] of list) s += w;
  let x = r() * s;
  for (const [n, w] of list) { x -= w; if (x <= 0) return n; }
  return list[list.length - 1][0];
}
function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
const fmt = (n) => Math.round(n).toLocaleString('en-US');

// ---------- debug flags (testing only) ----------
const QS = new URLSearchParams(location.search);
const DEBUG = {
  stage: clamp(parseInt(QS.get('stage') || '0', 10) || 0, 0, 5), // jump to stage N (1-5)
  auto: QS.has('autoplay') ? (parseFloat(QS.get('autoplay')) || 1) : 0, // autoplay accuracy 0..1
  short: QS.has('short'),   // very short stages
  synth: QS.has('synth'),   // force synthesized fallback music
};

// ---------- data ----------
const LANES = [
  { name: 'left',  color: '#ff3fb4', rot: -Math.PI / 2 },
  { name: 'down',  color: '#2ee6ff', rot: Math.PI },
  { name: 'up',    color: '#9dff3a', rot: 0 },
  { name: 'right', color: '#ffb21f', rot: Math.PI / 2 },
];

// Tempo and first-beat offsets were measured from the MP3s themselves.
// endBar = clean phrase boundary (60-120 s) where the stage fades out.
// energy = measured loudness per bar, used to shape chart density.
const STAGES = [
  { id: 1, name: 'The Rooftop', venue: 'rooftop', file: 'stage1-laje.mp3', bpm: 128, offset: 0.026,
    startBar: 2, endBar: 40, travel: 1.75, level: 1, eliminate: false, root: 55, color: '#ff9b4a',
    blurb: 'Sunset on the laje. Warm up with the crew next to the water tank while the whole skyline watches.',
    energy: [8,3,3,5,10,6,6,8, 12,8,8,8,11,8,8,11, 21,20,20,20,20,20,20,17, 12,5,5,6,15,13,12,16, 18,19,18,19,18,19,18,12] },
  { id: 2, name: 'The Plaza', venue: 'plaza', file: 'stage2-praca.mp3', bpm: 135, offset: 0.034,
    startBar: 2, endBar: 40, travel: 1.6, level: 2, eliminate: true, root: 58.27, color: '#2ee6ff',
    blurb: 'Night in the praça. Street lamps, a small crowd, and the first real cut. The lowest score goes home.',
    energy: [6,6,5,5,5,6,5,9, 17,20,17,22,17,20,16,22, 14,18,14,20,15,18,15,15, 14,15,17,21,17,20,17,21, 17,20,17,22,18,20,16,16] },
  { id: 3, name: 'Local Battle', venue: 'battle', file: 'stage3-competicao.mp3', bpm: 140, offset: 0.038,
    startBar: 2, endBar: 59, travel: 1.45, level: 3, eliminate: true, root: 61.74, color: '#9dff3a',
    blurb: 'The neighborhood competition. Sound system stacked to the sky and the whole block is judging.',
    energy: [6,2,4,5,6,6,6,6, 8,7,10,14,16,13,9,14, 9,15,13,16,18,16,13,17, 13,17,15,20,21,20,19,21, 20,19,15,17,21,22,20,23, 20,21,15,15,18,18,14,18, 14,19,12,20,18,18,14,19, 14,20,12] },
  { id: 4, name: 'Indoor Showdown', venue: 'indoor', file: 'stage4-indoor.mp3', bpm: 150, offset: 0.008,
    startBar: 2, endBar: 56, travel: 1.3, level: 4, eliminate: true, root: 65.41, color: '#c86bff',
    blurb: 'A packed indoor competition. Moving heads, haze and a hard floor. Three dancers, two spots in the final.',
    energy: [4,12,11,11,11,10,10,10, 11,16,13,14,14,14,13,15, 15,13,11,9,10,10,9,14, 15,15,14,15,14,15,15,16, 14,15,16,14,16,15,14,16, 17,15,16,14,16,16,16,16, 17,15,17,15,18,16,16,17] },
  { id: 5, name: 'Supremo Final', venue: 'final', file: 'stage5-final.mp3', bpm: 160, offset: 0.028,
    startBar: 2, endBar: 72, travel: 1.18, level: 5, eliminate: true, root: 69.3, color: '#ffd84a',
    blurb: 'The SUPREMO ENERGY Grand Final. Mega arena, LED walls, lasers. One on one for the crown.',
    energy: [8,6,5,5,8,5,5,5, 10,12,13,12,14,12,13,15, 16,16,16,15,17,15,16,17, 17,16,15,16,17,15,17,18, 14,14,11,13,11,14,12,13, 12,14,12,14,11,13,11,14, 13,15,14,15,15,15,14,15, 15,16,15,16,15,16,15,16, 15,15,16,15,16,15,15,15] },
];
for (const s of STAGES) {
  if (DEBUG.short) s.endBar = s.startBar + 6;
  s.beat = 60 / s.bpm;
  s.endT = s.offset + s.endBar * 4 * s.beat;
  const sorted = [...s.energy].sort((a, b) => a - b);
  s.emax = sorted[Math.floor(sorted.length * 0.85)];
}

// skill = target score fraction (no combo bonus); +0.015 per stage as they step up
const DANCERS = [
  { id: 'bot', name: 'BOT', tag: 'The velociraptor. That\u2019s you!', color: '#2fe0b9', player: true,
    look: { raptor: true, skin: '#2fbfa3', belly: '#efe2b0', feather: '#f2d05a', top: '#17161c', top2: '#2c2b33',
      sleeves: true, pants: '#5c9ad8', cuff: '#8fbdea', shoes: '#111', sole: '#f2f2f2' } },
  { id: 'faisca', name: 'FA\u00cdSCA', tag: 'All sparks, no brakes', color: '#ff8a1f', skill: 0.50,
    look: { skin: '#8d5a3b', top: '#ff8a1f', top2: '#ffd23f', jersey: true, pants: '#f4f4f4', shorts: true,
      shoes: '#ffffff', sole: '#ff8a1f', hat: 'bucket', hatC: '#ffd23f', hairC: '#1b1210' } },
  { id: 'tico', name: 'TICO MOLAS', tag: 'Legs like springs', color: '#9dff3a', skill: 0.56,
    look: { skin: '#5a3a26', top: '#9dff3a', tank: true, pants: '#18181c', stripe: '#ffffff', shoes: '#f0f0f0',
      sole: '#9dff3a', hair: 'buzz', hairC: '#120c08', shades: true, chain: '#ffd84a' } },
  { id: 'lua', name: 'LUA NOVA', tag: 'Queen of the footwork', color: '#ff3fb4', skill: 0.62,
    look: { skin: '#c98b5e', top: '#ff3fb4', crop: true, pants: '#7a35e0', shoes: '#ffffff', sole: '#ff3fb4',
      hair: 'braids', hairC: '#2a1208', hoops: '#ffd84a' } },
  { id: 'kaique', name: 'KAIQUE TURBO', tag: 'Undefeated in the zona norte', color: '#2e8bff', skill: 0.68,
    look: { skin: '#3e2a1d', top: '#2e8bff', top2: '#ffffff', sleeves: true, jacket: true, pants: '#f2f2f2',
      shoes: '#16161a', sole: '#2e8bff', hat: 'bandana', hatC: '#ff2e4d', hairC: '#0e0907', chain: '#e9e9e9' } },
];
const DMAP = Object.fromEntries(DANCERS.map((d) => [d.id, d]));

const W_PERFECT = 0.05, W_GREAT = 0.10, W_GOOD = 0.15;
const BASE_PTS = { PERFECT: 1000, GREAT: 700, GOOD: 400, MISS: 0 };
const J_COLOR = { PERFECT: '#fff36b', GREAT: '#9dff3a', GOOD: '#2ee6ff', MISS: '#ff4655' };

// ---------- options ----------
const OPT = Object.assign({ music: 8, sfx: 8, speed: 4, offset: 0 },
  (() => { try { return JSON.parse(localStorage.getItem('passinho-opts') || '{}'); } catch (e) { return {}; } })());
function saveOpts() { try { localStorage.setItem('passinho-opts', JSON.stringify(OPT)); } catch (e) {} }
const speedMult = () => Math.pow(1 / 0.87, OPT.speed - 4);

// =====================================================================
// AUDIO ENGINE
// =====================================================================
const AU = {
  ctx: null, master: null, music: null, sfx: null, verb: null, noiseBuf: null, unlocked: false,
  init() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
    try { this.ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { this.ctx = new AC(); }
    const c = this.ctx;
    this.master = c.createGain();
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -8; comp.knee.value = 8; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    this.master.connect(comp); comp.connect(c.destination);
    this.music = c.createGain(); this.music.connect(this.master);
    this.sfx = c.createGain(); this.sfx.connect(this.master);
    this.verb = c.createConvolver();
    const len = Math.floor(c.sampleRate * 1.6), ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    this.verb.buffer = ir;
    const vg = c.createGain(); vg.gain.value = 0.3; this.verb.connect(vg); vg.connect(this.master);
    const nl = c.sampleRate * 2; this.noiseBuf = c.createBuffer(1, nl, c.sampleRate);
    const nd = this.noiseBuf.getChannelData(0); for (let i = 0; i < nl; i++) nd[i] = Math.random() * 2 - 1;
    this.applyVolumes();
    return c;
  },
  applyVolumes() {
    if (!this.ctx) return;
    this.music.gain.value = Math.pow(OPT.music / 10, 1.5);
    this.sfx.gain.value = Math.pow(OPT.sfx / 10, 1.5);
  },
  unlock() {
    if (!this.init()) return;
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    if (!this.unlocked) {
      const b = this.ctx.createBuffer(1, 1, 22050), s = this.ctx.createBufferSource();
      s.buffer = b; s.connect(this.ctx.destination); s.start(0);
      this.unlocked = true;
    }
  },
  get t() { return this.ctx ? this.ctx.currentTime : 0; },
};

// Maps performance.now() to the audio clock *as heard at the speaker*.
const Clock = {
  off: null,
  raw(p) {
    const c = AU.ctx;
    if (c.getOutputTimestamp) {
      const ts = c.getOutputTimestamp();
      if (ts && ts.contextTime > 0 && ts.performanceTime > 0) return ts.contextTime + (p - ts.performanceTime) / 1000;
    }
    return c.currentTime - (c.outputLatency || 0) - (c.baseLatency || 0);
  },
  sample() {
    if (!AU.ctx) return;
    const p = performance.now(), o = this.raw(p) - p / 1000;
    if (this.off == null || Math.abs(o - this.off) > 0.04) this.off = o;
    else this.off += (o - this.off) * 0.04;
  },
  at(perfMs) { if (this.off == null) this.sample(); return perfMs / 1000 + (this.off || 0); },
};

// ---------- synth primitives ----------
function osc(type, f, t, dur, o = {}) {
  const c = AU.ctx; if (!c) return null;
  const n = c.createOscillator(); n.type = type; n.frequency.setValueAtTime(f, t);
  if (o.to) n.frequency.exponentialRampToValueAtTime(o.to, t + (o.glide || dur));
  if (o.detune) n.detune.setValueAtTime(o.detune, t);
  const g = c.createGain(), pk = o.gain ?? 0.2, a = o.a ?? 0.004;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(pk, t + a);
  if (o.hold) g.gain.setValueAtTime(pk, t + Math.max(a, dur * o.hold));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let out = n;
  if (o.lp) {
    const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(o.lp, t);
    if (o.lpTo) fl.frequency.exponentialRampToValueAtTime(o.lpTo, t + dur);
    fl.Q.value = o.q ?? 0.8; n.connect(fl); out = fl;
  }
  out.connect(g); g.connect(o.dest || AU.sfx);
  if (o.verb) { const s = c.createGain(); s.gain.value = o.verb; g.connect(s); s.connect(AU.verb); }
  n.start(t); n.stop(t + dur + 0.05);
  return n;
}
function noise(t, dur, o = {}) {
  const c = AU.ctx; if (!c) return null;
  const s = c.createBufferSource(); s.buffer = AU.noiseBuf; s.loop = true;
  const fl = c.createBiquadFilter(); fl.type = o.type || 'bandpass'; fl.frequency.setValueAtTime(o.f || 1000, t);
  if (o.fTo) fl.frequency.exponentialRampToValueAtTime(o.fTo, t + dur);
  fl.Q.value = o.q ?? 0.7;
  const g = c.createGain(), pk = o.gain ?? 0.2, a = o.a ?? 0.002;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(pk, t + a);
  if (o.hold) g.gain.setValueAtTime(pk, t + Math.max(a, dur * o.hold));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl); fl.connect(g); g.connect(o.dest || AU.sfx);
  if (o.verb) { const v = c.createGain(); v.gain.value = o.verb; g.connect(v); v.connect(AU.verb); }
  s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  return g;
}
// drum kit (used by the fallback beat, routed to a music gain node)
function kick(t, d, v = 1) { osc('sine', 165, t, 0.38, { to: 44, glide: 0.11, gain: 0.95 * v, dest: d }); noise(t, 0.012, { type: 'highpass', f: 3500, gain: 0.12 * v, dest: d }); }
function clap(t, d, v = 1) { for (let i = 0; i < 3; i++) noise(t + i * 0.011, 0.03, { f: 1400, q: 1, gain: 0.25 * v, dest: d }); noise(t + 0.03, 0.16, { f: 1300, q: 0.8, gain: 0.22 * v, dest: d }); }
function hat(t, d, v = 0.1, open = false) { noise(t, open ? 0.16 : 0.035, { type: 'highpass', f: 7500, gain: v, dest: d }); }
function conga(t, d, f, v = 0.4) { osc('sine', f, t, 0.16, { to: f * 0.72, glide: 0.1, gain: v, dest: d }); noise(t, 0.015, { f: 2500, gain: 0.1 * v, dest: d }); }

// ---------- fallback beat: tamborzão / funk pattern at the stage BPM ----------
const KICK_STEPS = [0, 3, 6, 10];
const CONGA_STEPS = [2, 5, 8, 13];
const PROG = [0, 0, -4, -2];
const MENU_CHORDS = [[220, 261.6, 329.6], [174.6, 220, 261.6], [261.6, 329.6, 392], [196, 246.9, 293.7]];
class BeatSynth {
  // origin = ctx time of song time 0; beat grid starts at song time `offset`
  constructor(o) { Object.assign(this, o); this.six = 60 / this.bpm / 4; this.k = 0; this.timer = null; }
  start(fromSong) {
    this.k = Math.max(0, Math.ceil((fromSong - this.offset) / this.six - 1e-6));
    this.timer = setInterval(() => this.tick(), 25); this.tick();
    return this;
  }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  tick() {
    const c = AU.ctx, ahead = c.currentTime + 0.3;
    for (;;) {
      const st = this.offset + this.k * this.six;
      if (this.endT != null && st > this.endT + 0.001) { this.stop(); return; }
      const t = this.origin + st;
      if (t > ahead) break;
      if (t >= c.currentTime - 0.02) this.play(this.k, t, st);
      this.k++;
    }
  }
  play(k, t, st) {
    const d = this.dest, s = k & 15, bar = k >> 4;
    if (this.menu) return this.playMenu(s, bar, t);
    if (this.endT != null && st >= this.endT - 0.001) { // final hit at the cutoff
      kick(t, d, 1.1); noise(t, 1.8, { type: 'highpass', f: 4000, gain: 0.14, dest: d });
      osc('sawtooth', this.root * 2, t, 1.4, { gain: 0.09, lp: 700, dest: d });
      return;
    }
    const e = this.energy ? this.energy[Math.min(bar, this.energy.length - 1)] / this.emax : 0.9;
    const full = e >= 0.6, root = this.root * Math.pow(2, PROG[bar % 4] / 12);
    if (full) {
      if (KICK_STEPS.includes(s)) { kick(t, d, 1); osc('sine', root, t, this.six * 2.6, { gain: 0.3, dest: d }); }
      if (s === 4 || s === 12) clap(t, d);
    } else {
      if (s === 0 || s === 8) kick(t, d, 0.7);
      if (s === 12) clap(t, d, 0.6);
    }
    if (CONGA_STEPS.includes(s)) conga(t, d, s === 13 ? 250 : 330, full ? 0.45 : 0.28);
    if (s % 2 === 0) hat(t, d, s % 4 === 2 ? 0.11 : 0.06, s === 14 && full);
    else if (this.level >= 3 && full) hat(t, d, 0.035);
    if (this.level >= 2 && full && bar % 2 === 1 && (s === 11 || s === 14)) {
      for (const m of [1, 1.26, 1.5]) osc('sawtooth', root * 4 * m, t, 0.16, { gain: 0.045, lp: 2200, lpTo: 500, dest: d });
    }
    if (bar % 8 === 7 && s >= 12 && full) conga(t, d, 200 + (s - 12) * 60, 0.45);
  }
  playMenu(s, bar, t) {
    const d = this.dest, ch = MENU_CHORDS[bar % 4];
    if (s === 0 || s === 6 || s === 10) kick(t, d, 0.8);
    if (s === 4 || s === 12) clap(t, d, 0.6);
    if (s % 2 === 0) hat(t, d, 0.05);
    if (s === 0) for (const f of ch) { osc('sawtooth', f, t, this.six * 15.5, { gain: 0.03, lp: 1100, a: 0.08, hold: 0.7, dest: d, detune: 6 }); osc('sawtooth', f, t, this.six * 15.5, { gain: 0.03, lp: 1100, a: 0.08, hold: 0.7, dest: d, detune: -6 }); }
    if (s === 3 || s === 11 || s === 0) osc('sine', ch[0] / 2, t, 0.3, { gain: 0.3, dest: d });
    if ([2, 7, 10, 14].includes(s)) osc('triangle', ch[(s + bar) % 3] * 2, t, 0.14, { gain: 0.06, dest: d, verb: 0.3 });
  }
}

// ---------- stage music: decoded MP3 (preferred) or synth fallback ----------
function decodeAudio(ab) {
  return new Promise((res, rej) => {
    const p = AU.ctx.decodeAudioData(ab, res, rej);
    if (p && p.then) p.then(res, rej);
  });
}
function withTimeout(p, ms) { return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]); }
const Music = {
  cache: new Map(), raw: new Map(), cur: null,
  url(stage) { return MUSIC_DIR + stage.file + '?v=' + ASSET_V; },
  prefetch(stage) {
    if (DEBUG.synth || this.raw.has(stage.id) || this.cache.has(stage.id)) return;
    const p = fetch(this.url(stage)).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); });
    p.catch(() => {});
    this.raw.set(stage.id, p);
  },
  // resolves to an AudioBuffer, or null => use synthesized fallback
  load(stage) {
    const hit = this.cache.get(stage.id);
    if (hit) return hit.promise;
    for (const k of [...this.cache.keys()]) this.cache.delete(k); // keep memory low on phones
    const entry = { status: 'loading', buf: null, promise: null };
    if (DEBUG.synth || !AU.ctx) {
      entry.status = 'failed'; entry.promise = Promise.resolve(null);
    } else {
      this.prefetch(stage);
      const rawP = this.raw.get(stage.id); this.raw.delete(stage.id);
      entry.promise = withTimeout(rawP.then(decodeAudio), 25000)
        .then((buf) => {
          // keep only what the stage needs (cutoff + fade), drop the rest
          const sr = buf.sampleRate, len = Math.min(buf.length, Math.ceil((stage.endT + 3.2) * sr));
          let out = buf;
          if (len < buf.length) {
            out = AU.ctx.createBuffer(buf.numberOfChannels, len, sr);
            for (let ch = 0; ch < buf.numberOfChannels; ch++) out.getChannelData(ch).set(buf.getChannelData(ch).subarray(0, len));
          }
          entry.status = 'ready'; entry.buf = out; return out;
        })
        .catch((e) => { console.warn('Track failed, using synth fallback:', stage.file, e); entry.status = 'failed'; return null; });
    }
    this.cache.set(stage.id, entry);
    return entry.promise;
  },
  // play `stage` from song time `fromSong` with that moment landing at ctx time `when`
  start(stage, buf, fromSong, when) {
    this.stop();
    const c = AU.ctx, gain = c.createGain();
    gain.connect(AU.music);
    const cur = { gain, src: null, synth: null };
    if (buf) {
      const src = c.createBufferSource(); src.buffer = buf; src.connect(gain);
      if (fromSong >= 0) src.start(when, fromSong); else src.start(when - fromSong, 0);
      cur.src = src;
    } else {
      cur.synth = new BeatSynth({ bpm: stage.bpm, origin: when - fromSong, offset: stage.offset, endT: stage.endT,
        dest: gain, level: stage.level, energy: stage.energy, emax: stage.emax, root: stage.root }).start(Math.max(0, fromSong));
    }
    // clean fade-out at the musical cutoff
    const endCtx = when + (stage.endT - fromSong);
    gain.gain.setValueAtTime(1, Math.max(c.currentTime, endCtx));
    gain.gain.linearRampToValueAtTime(0.0001, endCtx + 2.4);
    if (cur.src) cur.src.stop(endCtx + 2.6);
    this.cur = cur;
  },
  fadeNow(sec) {
    const cur = this.cur; if (!cur) return;
    const c = AU.ctx, g = cur.gain.gain;
    g.cancelScheduledValues(c.currentTime); g.setValueAtTime(g.value, c.currentTime);
    g.linearRampToValueAtTime(0.0001, c.currentTime + sec);
    setTimeout(() => { if (cur.synth) cur.synth.stop(); try { cur.src && cur.src.stop(); } catch (e) {} }, sec * 1000 + 100);
  },
  stop() {
    const cur = this.cur; if (!cur) return;
    try { cur.src && cur.src.stop(); } catch (e) {}
    if (cur.synth) cur.synth.stop();
    try { cur.gain.disconnect(); } catch (e) {}
    this.cur = null;
  },
};

// ---------- menu music: menu.mp3 via <audio>, synth fallback ----------
const MenuMusic = {
  el: null, node: null, gain: null, synth: null, mode: DEBUG.synth ? 'synth' : 'mp3', playing: false,
  start() {
    if (!AU.init() || this.playing) return;
    this.playing = true;
    const c = AU.ctx;
    if (!this.gain) { this.gain = c.createGain(); this.gain.connect(AU.music); }
    const g = this.gain.gain;
    g.cancelScheduledValues(c.currentTime); g.setValueAtTime(0.0001, c.currentTime); g.linearRampToValueAtTime(0.75, c.currentTime + 0.8);
    if (this.mode === 'mp3') {
      if (!this.el) {
        this.el = new Audio(MUSIC_DIR + 'menu.mp3?v=' + ASSET_V);
        this.el.loop = true; this.el.preload = 'auto'; this.el.setAttribute('playsinline', '');
        this.el.addEventListener('error', () => this.toSynth());
        try { this.node = c.createMediaElementSource(this.el); this.node.connect(this.gain); } catch (e) { this.node = null; }
      }
      const p = this.el.play();
      if (p && p.catch) p.catch((e) => { if (e && e.name !== 'AbortError') this.toSynth(); });
    } else this.startSynth();
  },
  toSynth() {
    if (this.mode === 'synth') return;
    console.warn('menu.mp3 unavailable, using synth fallback');
    this.mode = 'synth';
    if (this.el) { try { this.el.pause(); } catch (e) {} }
    if (this.playing) this.startSynth();
  },
  startSynth() {
    if (this.synth) this.synth.stop();
    this.synth = new BeatSynth({ bpm: 118, origin: AU.t + 0.1, offset: 0, endT: null, dest: this.gain, level: 0, menu: true, root: 55 }).start(0);
  },
  stop(fade = 0.5) {
    if (!this.playing) return;
    this.playing = false;
    const c = AU.ctx, g = this.gain.gain;
    g.cancelScheduledValues(c.currentTime); g.setValueAtTime(g.value, c.currentTime); g.linearRampToValueAtTime(0.0001, c.currentTime + fade);
    setTimeout(() => {
      if (this.playing) return;
      if (this.el) this.el.pause();
      if (this.synth) { this.synth.stop(); this.synth = null; }
    }, fade * 1000 + 60);
  },
};

// ---------- sound effects (all synthesized) ----------
function brass(t, freqs, dur, gain = 0.05) {
  for (const f of freqs) for (const dt of [-7, 7]) osc('sawtooth', f, t, dur, { gain, detune: dt, lp: 700, lpTo: 2600, a: 0.02, hold: 0.6, verb: 0.35 });
}
function whistleBlast(t, d) {
  const c = AU.ctx, o = osc('sine', 2850, t, d, { gain: 0.16, a: 0.01, hold: 0.85, verb: 0.25 });
  if (!o) return;
  const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 32; lg.gain.value = 160;
  lfo.connect(lg); lg.connect(o.frequency); lfo.start(t); lfo.stop(t + d + 0.05);
}
const SFX = {
  last: 0,
  ok() { return !!AU.ctx; },
  perfect() { if (!this.ok()) return; const t = AU.t + 0.003; osc('triangle', 1568, t, 0.1, { gain: 0.2 }); osc('sine', 2093, t + 0.028, 0.18, { gain: 0.15, verb: 0.3 }); noise(t, 0.06, { type: 'highpass', f: 7000, gain: 0.05 }); },
  great() { if (!this.ok()) return; const t = AU.t + 0.003; osc('triangle', 1175, t, 0.09, { gain: 0.19 }); osc('sine', 1568, t + 0.022, 0.1, { gain: 0.08 }); },
  good() { if (!this.ok()) return; const t = AU.t + 0.003; osc('square', 784, t, 0.08, { gain: 0.07, lp: 2400 }); },
  miss() { if (!this.ok()) return; const t = AU.t + 0.003; osc('sawtooth', 240, t, 0.22, { to: 70, gain: 0.15, lp: 900 }); noise(t, 0.09, { type: 'lowpass', f: 420, gain: 0.25 }); },
  empty() { if (!this.ok()) return; const t = AU.t; noise(t, 0.03, { type: 'highpass', f: 3500, gain: 0.05 }); osc('sine', 320, t, 0.05, { gain: 0.06 }); },
  combo(n) {
    if (!this.ok()) return;
    const t = AU.t + 0.01, big = n % 50 === 0, base = big ? 523.25 : 659.25;
    [0, 4, 7, 12].forEach((s, i) => osc('square', base * Math.pow(2, s / 12), t + i * 0.055, 0.13, { gain: 0.07, lp: 3200, verb: 0.25 }));
    if (big) this.cheer(1.4, 0.55);
  },
  tap() { if (!this.ok()) return; const t = AU.t; osc('triangle', 660, t, 0.07, { to: 990, glide: 0.04, gain: 0.18 }); noise(t, 0.015, { type: 'highpass', f: 5000, gain: 0.06 }); },
  back() { if (!this.ok()) return; const t = AU.t; osc('triangle', 700, t, 0.08, { to: 420, glide: 0.06, gain: 0.16 }); },
  deny() { if (!this.ok()) return; const t = AU.t; osc('square', 180, t, 0.12, { gain: 0.06, lp: 900 }); osc('square', 170, t + 0.07, 0.12, { gain: 0.06, lp: 900 }); },
  tick(i = 0) { if (!this.ok()) return; osc('triangle', 880 + i * 110, AU.t, 0.07, { gain: 0.12 }); },
  count(t, hi) { if (!this.ok()) return; osc('square', hi ? 1318.5 : 880, t, hi ? 0.32 : 0.11, { gain: 0.08, lp: 4000, verb: 0.2 }); },
  whistle(t, pattern = [0.11, 0.11, 0.36]) { if (!this.ok()) return; let x = t ?? AU.t + 0.02; for (const d of pattern) { whistleBlast(x, d); x += d + 0.07; } },
  sting() {
    if (!this.ok()) return;
    const t = AU.t + 0.02;
    osc('sine', 120, t, 0.9, { to: 38, glide: 0.5, gain: 0.6 });
    brass(t, [392, 196], 0.2, 0.05); brass(t + 0.22, [370, 185], 0.2, 0.05); brass(t + 0.44, [277.2, 138.6, 415.3], 1.2, 0.05);
    noise(t + 0.44, 1.0, { type: 'highpass', f: 5000, gain: 0.08, verb: 0.4 });
  },
  cheer(dur = 2.5, amt = 1) {
    if (!this.ok()) return;
    const c = AU.ctx, t = AU.t + 0.01;
    for (const f of [650, 1300, 2500]) {
      const g = noise(t, dur, { f, q: 0.6, gain: 0.12 * amt, a: 0.25, hold: 0.55, verb: 0.3 });
      if (g) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 5 + Math.random() * 4; lg.gain.value = 0.03 * amt; l.connect(lg); lg.connect(g.gain); l.start(t); l.stop(t + dur); }
    }
    for (let i = 0; i < Math.round(dur * 2); i++) { const wt = t + Math.random() * dur * 0.7, f = 2000 + Math.random() * 1200; osc('sine', f, wt, 0.25, { to: f * 1.25, gain: 0.04 * amt, verb: 0.4 }); }
    for (let i = 0; i < Math.round(dur * 7); i++) noise(t + Math.random() * dur * 0.8, 0.03, { f: 1200 + Math.random() * 800, q: 1, gain: 0.08 * amt });
  },
  drumroll(dur = 1.3) {
    if (!this.ok()) return;
    const t = AU.t + 0.01; let x = 0, i = 0;
    while (x < dur) { noise(t + x, 0.05, { f: 1800, q: 0.6, gain: 0.05 + 0.15 * (x / dur) }); x += 0.05 - 0.015 * (x / dur); i++; }
  },
  finish() {
    if (!this.ok()) return;
    const t = AU.t + 0.01;
    kick(t, AU.sfx, 1); noise(t, 1.4, { type: 'highpass', f: 3000, gain: 0.13, verb: 0.5 });
    brass(t, [523.25, 659.25, 783.99], 0.6, 0.045);
    this.cheer(3.2, 1);
  },
  fail() {
    if (!this.ok()) return;
    const t = AU.t + 0.01;
    noise(t, 0.4, { f: 700, fTo: 3200, q: 4, gain: 0.25 });
    noise(t + 0.18, 0.25, { f: 3000, fTo: 500, q: 4, gain: 0.2 });
    [[233, 0.45], [220, 0.8], [207.7, 1.15]].forEach(([f, dt]) => osc('sawtooth', f, t + dt, 0.32, { gain: 0.08, lp: 900, a: 0.02 }));
    osc('sawtooth', 196, t + 1.5, 0.9, { to: 180, gain: 0.08, lp: 800, a: 0.02, hold: 0.5 });
    noise(t + 0.4, 1.8, { type: 'lowpass', f: 900, fTo: 300, gain: 0.12, a: 0.2, hold: 0.3 });
  },
  fanfare() {
    if (!this.ok()) return;
    const t = AU.t + 0.05;
    [0, 0.13, 0.26].forEach((dt) => brass(t + dt, [392, 196], 0.11, 0.05));
    brass(t + 0.4, [523.25, 659.25, 783.99], 0.45, 0.045);
    brass(t + 0.92, [466.16, 587.33, 698.46], 0.22, 0.045);
    brass(t + 1.18, [523.25, 659.25, 783.99, 1046.5], 1.8, 0.045);
    for (const dt of [0.4, 0.92, 1.18]) osc('sine', 98, t + dt, 0.6, { to: 55, gain: 0.5 });
    noise(t + 1.18, 2.2, { type: 'highpass', f: 4000, gain: 0.12, verb: 0.5 });
    setTimeout(() => this.cheer(4, 1.1), 900);
  },
};

/* =====================================================================
   Part 2: chart generation, layout, input, gameplay, lane/HUD rendering
   ===================================================================== */

// ---------- chart generation (from BPM + measured bar energy) ----------
const RHYTHMS = {
  downs: [0], half: [0, 2], q3: [0, 1, 2], quarter: [0, 1, 2, 3],
  eighthEnd: [0, 1, 2, 3, 3.5], gallop: [0, 1, 1.5, 2, 3], gallop2: [0, 1, 2, 2.5, 3],
  eighths: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], tambor: [0, 0.75, 1.5, 2, 2.75, 3.5],
  tamborB: [0, 0.75, 1.5, 2, 3, 3.5], offbeat: [0, 0.5, 1.5, 2, 2.5, 3.5],
  syncop: [0, 1, 1.75, 2.5, 3], tamborFill: [0, 0.75, 1.5, 2, 2.5, 2.75, 3, 3.5],
};
const POOLS = {
  1: { low: [['half', 3], ['q3', 1]], mid: [['half', 2], ['q3', 3], ['quarter', 1]], high: [['q3', 2], ['quarter', 3]] },
  2: { low: [['half', 2], ['q3', 2]], mid: [['q3', 2], ['quarter', 4], ['gallop', 1]], high: [['quarter', 3], ['gallop', 2], ['eighthEnd', 2]] },
  3: { low: [['q3', 2], ['quarter', 2]], mid: [['quarter', 2], ['gallop', 2], ['gallop2', 2], ['syncop', 1]], high: [['gallop', 2], ['eighthEnd', 2], ['tambor', 3], ['syncop', 2], ['eighths', 1]] },
  4: { low: [['quarter', 2], ['gallop', 1]], mid: [['gallop', 2], ['tambor', 3], ['syncop', 2], ['eighthEnd', 2]], high: [['tambor', 3], ['tamborB', 2], ['eighths', 2], ['offbeat', 2], ['syncop', 1]] },
  5: { low: [['quarter', 1], ['gallop', 2], ['tamborB', 1]], mid: [['tambor', 3], ['eighths', 2], ['offbeat', 2], ['syncop', 2]], high: [['eighths', 3], ['tambor', 2], ['tamborFill', 2], ['offbeat', 2]] },
};
const JUMP_RATE = [0, 0, 0.05, 0.08, 0.1, 0.13];

function makeChooser(rng) {
  let mode = 'free', dir = 1, a = 0, b = 3, cnt = 0;
  return {
    newBar(n) { const r = rng(); mode = n >= 4 && r < 0.28 ? 'stair' : n >= 4 && r < 0.45 ? 'trill' : 'free'; dir = rng() < 0.5 ? 1 : -1; cnt = 0; },
    next(lastSet, gap) {
      const last = lastSet.length ? lastSet[lastSet.length - 1] : -1;
      let l;
      if (mode === 'stair' && last >= 0) l = (last + dir + 4) % 4;
      else if (mode === 'trill') {
        if (cnt === 0) { a = last >= 0 ? last : Math.floor(rng() * 4); b = (a + 1 + Math.floor(rng() * 3)) % 4; }
        l = cnt % 2 === 0 ? b : a;
      } else {
        const c = [0, 1, 2, 3].filter((x) => !(lastSet.includes(x) && (gap <= 0.51 || rng() < 0.8)));
        l = c[Math.floor(rng() * c.length)];
      }
      if (gap <= 0.51 && lastSet.includes(l)) { const c = [0, 1, 2, 3].filter((x) => !lastSet.includes(x)); l = c[Math.floor(rng() * c.length)]; }
      cnt++;
      return l;
    },
  };
}
function jumpPartner(l, rng) {
  if ((l === 0 || l === 3) && rng() < 0.5) return 3 - l;
  const c = [0, 1, 2, 3].filter((x) => x !== l);
  return c[Math.floor(rng() * c.length)];
}
function buildChart(stage) {
  const rng = mulberry32(stage.id * 7919 + 17), beat = stage.beat, pool = POOLS[stage.level];
  const chooser = makeChooser(rng), notes = [], memo = [];
  let lastSet = [], lastT = -99;
  for (let b = stage.startBar; b < stage.endBar; b++) {
    const e = stage.energy[Math.min(b, stage.energy.length - 1)] / stage.emax;
    const cls = e < 0.6 ? 'low' : e < 0.88 ? 'mid' : 'high';
    const ph = (b - stage.startBar) % 4, prev = memo[b - 2];
    let name, mirror = null;
    if (ph >= 2 && prev && prev.cls === cls && rng() < 0.7) { name = prev.name; mirror = prev.lanes.map((g) => g.map((l) => 3 - l)); }
    else name = pickW(pool[cls], rng);
    const rhythm = RHYTHMS[name], bm = { name, cls, lanes: [] };
    chooser.newBar(rhythm.length);
    rhythm.forEach((pos, i) => {
      const t = stage.offset + (b * 4 + pos) * beat, gap = (t - lastT) / beat;
      let group;
      if (mirror && mirror[i] && !(gap <= 0.51 && mirror[i].some((l) => lastSet.includes(l)))) group = mirror[i];
      else {
        const l = chooser.next(lastSet, gap);
        group = [l];
        const jump = stage.level >= 2 && gap >= (stage.level >= 4 ? 0.74 : 0.99) && pos % 1 === 0 &&
          ((pos === 0 && ph === 0 && rng() < 0.45) || rng() < JUMP_RATE[stage.level]);
        if (jump) group.push(jumpPartner(l, rng));
      }
      for (const l of group) notes.push({ t, lane: l, jump: group.length > 1, judged: false, res: null });
      bm.lanes.push(group); lastSet = group; lastT = t;
    });
    memo[b] = bm;
  }
  for (const l of [0, 3]) notes.push({ t: stage.endT, lane: l, jump: true, judged: false, res: null }); // finisher
  notes.sort((x, y) => x.t - y.t || x.lane - y.lane);
  return notes;
}

// ---------- layout ----------
const cv = $('#cv'), g = cv.getContext('2d');
const LAY = { zoneDown: [0, 0, 0, 0] };
let SPR = null;
function readSafe() {
  const cs = getComputedStyle($('#safe'));
  return { t: parseFloat(cs.paddingTop) || 0, b: parseFloat(cs.paddingBottom) || 0 };
}
function layout() {
  const W = innerWidth, H = innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const safe = readSafe();
  Object.assign(LAY, { W, H, dpr, safeT: safe.t, safeB: safe.b });
  const GW = Math.min(W, 540), gx = (W - GW) / 2;
  const hudH = 70, recY = safe.t + hudH + 40;
  const touchH = clamp(H * 0.19, 110, 180), touchTop = H - safe.b - touchH;
  const sideW = clamp(GW * 0.21, 74, 130);
  const laneW = Math.min((GW - 2 * sideW) / 4, 86), lanesX = gx + (GW - laneW * 4) / 2;
  Object.assign(LAY, { GW, gx, hudH, recY, touchH, touchTop, sideW, laneW, lanesX, arrow: laneW * 0.86 });
  const pb = $('#pauseBtn'); pb.style.left = (gx + 8) + 'px';
  makeSprites();
  venueCache = null;
  const fx = $('#fx'); fx.width = cv.width; fx.height = cv.height;
}
const ARROW_PTS = [[0, -0.48], [0.47, -0.01], [0.47, 0.17], [0.17, -0.1], [0.17, 0.47], [-0.17, 0.47], [-0.17, -0.1], [-0.47, 0.17], [-0.47, -0.01]];
function arrowPath(c, s) { c.beginPath(); ARROW_PTS.forEach(([x, y], i) => (i ? c.lineTo(x * s, y * s) : c.moveTo(x * s, y * s))); c.closePath(); }
function makeSprites() {
  const s = LAY.arrow, S = s * 1.5, dpr = LAY.dpr;
  const mk = (lane, kind) => {
    const c = document.createElement('canvas'); c.width = c.height = Math.ceil(S * dpr);
    const x = c.getContext('2d'); x.scale(dpr, dpr); x.translate(S / 2, S / 2); x.lineJoin = 'round';
    const col = LANES[lane].color;
    if (kind === 'note') {
      arrowPath(x, s);
      const gr = x.createLinearGradient(0, -s / 2, 0, s / 2); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.3, col); gr.addColorStop(1, shade(col, -0.45));
      x.fillStyle = gr; x.shadowColor = col; x.shadowBlur = s * 0.25; x.fill(); x.shadowBlur = 0;
      x.lineWidth = s * 0.07; x.strokeStyle = '#14041f'; x.stroke();
      arrowPath(x, s * 0.72); x.lineWidth = s * 0.035; x.strokeStyle = 'rgba(255,255,255,.55)'; x.stroke();
    } else if (kind === 'rec') {
      arrowPath(x, s); x.fillStyle = 'rgba(10,0,25,.6)'; x.fill();
      x.lineWidth = s * 0.075; x.strokeStyle = col; x.shadowColor = col; x.shadowBlur = s * 0.2; x.stroke();
    } else {
      arrowPath(x, s * 1.05); x.fillStyle = col; x.shadowColor = col; x.shadowBlur = s * 0.35; x.fill(); x.fill();
      arrowPath(x, s * 0.75); x.fillStyle = 'rgba(255,255,255,.85)'; x.fill();
    }
    return c;
  };
  SPR = LANES.map((_, i) => ({ note: mk(i, 'note'), rec: mk(i, 'rec'), glow: mk(i, 'glow'), S }));
}
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, gg = (n >> 8) & 255, b = n & 255;
  const f = (v) => Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt);
  return 'rgb(' + f(r) + ',' + f(gg) + ',' + f(b) + ')';
}
function drawArrow(img, x, y, rot, size, alpha = 1) {
  g.save(); g.globalAlpha = alpha; g.translate(x, y); g.rotate(rot); g.drawImage(img, -size / 2, -size / 2, size, size); g.restore();
}
const laneX = (l) => LAY.lanesX + LAY.laneW * (l + 0.5);

// ---------- rival simulation helpers ----------
// q ~ N(s, 0.2) -> PERFECT > .85 > GREAT > .6 > GOOD > .35 > MISS. Table maps target score fraction -> s.
const SIG = 0.2;
function erf(x) { const t = 1 / (1 + 0.3275911 * Math.abs(x)); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; }
const Phi = (x) => 0.5 * (1 + erf(x / Math.SQRT2));
const E_TABLE = [];
for (let s = -0.6; s <= 1.8; s += 0.005) {
  const p = 1 - Phi((0.85 - s) / SIG), gr = Phi((0.85 - s) / SIG) - Phi((0.6 - s) / SIG), go = Phi((0.6 - s) / SIG) - Phi((0.35 - s) / SIG);
  E_TABLE.push([s, p + 0.7 * gr + 0.4 * go]);
}
function sFromE(e) { for (const [s, v] of E_TABLE) if (v >= e) return s; return 1.8; }

// ---------- run (one stage) ----------
let R = null;     // current stage run
let T = null;     // tournament
const RUBBER = 0.25;
function newDancerState(id, stageIdx) {
  const d = DMAP[id];
  return { id, d, score: 0, shown: 0, combo: 0, maxCombo: 0, basePts: 0, judgedN: 0,
    cnt: { PERFECT: 0, GREAT: 0, GOOD: 0, MISS: 0 }, lastJ: null, lastJT: -9, form: 0,
    target: d.player ? 0 : d.skill + 0.015 * stageIdx, rng: mulberry32((stageIdx + 1) * 131 + id.length * 977 + Math.floor(Math.random() * 1e6)),
    seed: DANCERS.indexOf(d), stumble: 0, pop: 0 };
}
function createRun(stageIdx, roster, buf) {
  const stage = STAGES[stageIdx];
  const ds = {};
  for (const id of roster) ds[id] = newDancerState(id, stageIdx);
  return {
    stageIdx, stage, beat: stage.beat, roster: [...roster], ds, me: ds.bot, buf,
    notes: buildChart(stage), cursor: 0, rivalCursor: 0, songStartCtx: 0,
    hype: 60, paused: false, frozenT: 0, done: false, failed: false, active: true, resumeAt: null,
    travel: stage.travel / speedMult(), fx: { parts: [], judge: null, banners: [], hit: [0, 0, 0, 0], hitJ: [null, null, null, null], shake: 0, miss: [0, 0, 0, 0] },
    lastSfx: 0, autoRng: mulberry32(99),
  };
}
function songNow(perf) {
  if (!R) return 0;
  if (R.paused) return R.frozenT;
  return Clock.at(perf ?? performance.now()) - R.songStartCtx - OPT.offset / 1000;
}
function scheduleCountdown(beatZeroCtx, beat) {
  for (let k = 3; k >= 1; k--) SFX.count(beatZeroCtx - k * beat, false);
  SFX.count(beatZeroCtx, true);
}
function startRun(stageIdx, roster, buf) {
  R = createRun(stageIdx, roster, buf);
  const st = R.stage, lead = 4 * st.beat;
  const T0 = AU.t + 0.25 + lead;              // ctx time of the first downbeat
  R.songStartCtx = T0 - st.offset;             // ctx time of song time 0
  Music.start(st, buf, 0, R.songStartCtx);
  scheduleCountdown(T0, st.beat);
  SFX.whistle(T0 + 0.02, [0.09, 0.09, 0.3]);
  R.countFrom = st.offset;
  showGameUI(true);
}

// ---------- scoring ----------
function applyJudge(ds, j) {
  ds.judgedN++; ds.lastJ = j; ds.lastJT = nowS();
  if (j === 'MISS') { ds.combo = 0; ds.cnt.MISS++; ds.stumble = 1; return; }
  ds.combo++; ds.maxCombo = Math.max(ds.maxCombo, ds.combo); ds.cnt[j]++;
  const mult = 1 + Math.min(Math.floor(ds.combo / 10), 10) * 0.1;
  ds.score += Math.round(BASE_PTS[j] * mult); ds.basePts += BASE_PTS[j];
  ds.pop = 1;
}
function judgePlayer(note, j, dt) {
  note.judged = true; note.res = j;
  const me = R.me, fx = R.fx, t = nowS();
  applyJudge(me, j);
  if (j === 'MISS') {
    R.hype = Math.max(0, R.hype - 8); fx.shake = 1; fx.miss[note.lane] = t;
  } else {
    R.hype = Math.min(100, R.hype + (j === 'PERFECT' ? 3 : j === 'GREAT' ? 2 : 0.6));
    fx.hit[note.lane] = t; fx.hitJ[note.lane] = j;
    burst(laneX(note.lane), LAY.recY, LANES[note.lane].color, j === 'PERFECT' ? 14 : 8);
  }
  fx.judge = { j, t, early: j !== 'PERFECT' && j !== 'MISS' ? (dt < 0 ? 'EARLY' : 'LATE') : '' };
  // one sound per chord (jumps)
  if (t - R.lastSfx > 0.03 || j === 'MISS') {
    R.lastSfx = t;
    if (j === 'PERFECT') SFX.perfect(); else if (j === 'GREAT') SFX.great(); else if (j === 'GOOD') SFX.good(); else SFX.miss();
  }
  if (j !== 'MISS' && me.combo > 0 && me.combo % 10 === 0) {
    SFX.combo(me.combo);
    banner(me.combo + ' COMBO!', me.combo % 50 === 0 ? '#ffd84a' : '#2ee6ff', 0.9, me.combo % 50 === 0 ? 1.3 : 1);
  }
  if (R.hype <= 0 && !R.done) failRun();
}
function press(lane, perf) {
  LAY.zoneDown[lane] = performance.now();
  if (!R || !R.active || R.paused || R.done) return;
  const st = songNow(perf);
  let best = null;
  for (let i = R.cursor; i < R.notes.length; i++) {
    const n = R.notes[i];
    if (n.t - st > W_GOOD) break;
    if (n.judged || n.lane !== lane) continue;
    if (Math.abs(n.t - st) <= W_GOOD) { best = n; break; }
  }
  if (!best) { SFX.empty(); return; }
  const dt = st - best.t, ad = Math.abs(dt);
  judgePlayer(best, ad <= W_PERFECT ? 'PERFECT' : ad <= W_GREAT ? 'GREAT' : 'GOOD', dt);
}
function rivalJudge(ds) {
  const me = R.me, pE = (me.basePts + 0.75 * 1000 * 6) / ((me.judgedN + 6) * 1000);
  const tgt = clamp(ds.target + ds.form + RUBBER * (pE - ds.target), 0.25, 0.97);
  const q = sFromE(tgt) + gauss(ds.rng) * SIG;
  applyJudge(ds, q > 0.85 ? 'PERFECT' : q > 0.6 ? 'GREAT' : q > 0.35 ? 'GOOD' : 'MISS');
  ds.form = clamp((ds.form + (ds.rng() - 0.5) * 0.014) * 0.996, -0.07, 0.07);
}
function standingsNow() {
  return R.roster.map((id) => R.ds[id]).sort((a, b) => b.score - a.score || b.cnt.PERFECT - a.cnt.PERFECT || (a.d.player ? -1 : 1));
}

// ---------- per-frame update ----------
function update(st) {
  if (!R || R.paused) return;
  const notes = R.notes;
  // autoplay (testing)
  if (DEBUG.auto && !R.done) {
    for (let i = R.cursor; i < notes.length && notes[i].t <= st + 0.02; i++) {
      const n = notes[i];
      if (n.judged || n.autoSkip) continue;
      if (st >= n.t - 0.012) {
        if (R.autoRng() < DEBUG.auto) { const dt = st - n.t; const ad = Math.abs(dt); judgePlayer(n, ad <= W_PERFECT ? 'PERFECT' : ad <= W_GREAT ? 'GREAT' : 'GOOD', dt); LAY.zoneDown[n.lane] = performance.now(); }
        else n.autoSkip = true;
      }
    }
  }
  // misses
  while (R.cursor < notes.length && (notes[R.cursor].judged || st - notes[R.cursor].t > W_GOOD)) {
    const n = notes[R.cursor];
    if (!n.judged && !R.done) judgePlayer(n, 'MISS', 0);
    R.cursor++;
    if (R.done) break;
  }
  // rivals
  while (R.rivalCursor < notes.length && notes[R.rivalCursor].t <= st - 0.03) {
    for (const id of R.roster) if (id !== 'bot') rivalJudge(R.ds[id]);
    R.rivalCursor++;
  }
  for (const id of R.roster) { const ds = R.ds[id]; ds.shown += (ds.score - ds.shown) * 0.2; ds.stumble *= 0.92; ds.pop *= 0.88; }
  if (!R.done && R.cursor >= notes.length && st > R.stage.endT + 0.2) finishStage();
}

// ---------- effects ----------
function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = 80 + Math.random() * 220;
    R.fx.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 0.35 + Math.random() * 0.3, color, size: 2 + Math.random() * 3 });
  }
}
function banner(text, color, dur = 1.2, size = 1) { if (R) R.fx.banners.push({ text, color, t: nowS(), dur, size }); }

// ---------- rendering: playfield ----------
function render(st, beatF) {
  const { W, H, dpr } = LAY;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  drawVenue(G.venue, beatF, R && R.active ? R.hype : 60);
  if (!R || !R.active) return;
  const fx = R.fx, t = nowS();
  g.save();
  if (fx.shake > 0.02) { g.translate((Math.random() - 0.5) * 8 * fx.shake, (Math.random() - 0.5) * 6 * fx.shake); fx.shake *= 0.85; }
  drawDancers(st, beatF);
  drawLanes(st, beatF, t);
  drawZones(t);
  drawParticles();
  g.restore();
  drawHUD(st);
  drawJudgment(t);
  drawCountdown(st);
  drawBanners(t);
  drawDanger(t);
}
function drawLanes(st, beatF, t) {
  const { lanesX, laneW, recY, touchTop, arrow } = LAY, x0 = lanesX, w = laneW * 4;
  const top = recY - arrow * 0.75;
  const gr = g.createLinearGradient(0, top, 0, touchTop);
  gr.addColorStop(0, 'rgba(8,0,22,.78)'); gr.addColorStop(1, 'rgba(8,0,22,.5)');
  g.fillStyle = gr; g.fillRect(x0, top, w, touchTop - top);
  g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 1;
  for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(x0 + laneW * i, top); g.lineTo(x0 + laneW * i, touchTop); g.stroke(); }
  g.strokeStyle = 'rgba(46,230,255,.35)'; g.lineWidth = 2; g.strokeRect(x0, top, w, touchTop - top);
  const speed = (touchTop - recY) / R.travel;
  // beat lines
  g.save(); g.beginPath(); g.rect(x0, recY, w, touchTop - recY); g.clip();
  const b0 = Math.ceil(beatF);
  for (let b = b0; ; b++) {
    const bt = R.stage.offset + b * R.beat, y = recY + (bt - st) * speed;
    if (y > touchTop) break;
    g.fillStyle = b % 4 === 0 ? 'rgba(255,255,255,.14)' : 'rgba(255,255,255,.05)';
    g.fillRect(x0, y - (b % 4 === 0 ? 1.5 : 0.5), w, b % 4 === 0 ? 3 : 1);
  }
  g.restore();
  // receptors
  const pulse = beatF >= -4 ? Math.pow(1 - (((beatF % 1) + 1) % 1), 3) : 0;
  for (let l = 0; l < 4; l++) {
    const x = laneX(l), held = performance.now() - LAY.zoneDown[l] < 90;
    const sc = arrow * (1 + 0.07 * pulse) * (held ? 0.92 : 1);
    drawArrow(SPR[l].rec, x, recY, LANES[l].rot, sc * 1.5);
    const ht = t - R.fx.hit[l];
    if (ht < 0.18) drawArrow(SPR[l].glow, x, recY, LANES[l].rot, arrow * 1.5 * (1 + ht * 1.2), 1 - ht / 0.18);
    const mt = t - R.fx.miss[l];
    if (mt < 0.25) { g.fillStyle = 'rgba(255,40,70,' + (0.35 * (1 - mt / 0.25)) + ')'; g.fillRect(x - laneW / 2, recY - arrow / 2, laneW, touchTop - recY + arrow / 2); }
  }
  // notes
  g.save(); g.beginPath(); g.rect(x0, top - arrow, w, touchTop - top + arrow); g.clip();
  const n = R.notes;
  let i = R.cursor; while (i > 0 && n[i - 1].t > st - 0.6) i--;
  for (; i < n.length; i++) {
    const nt = n[i]; if (nt.judged && nt.res !== 'MISS') continue;
    const y = recY + (nt.t - st) * speed;
    if (y > touchTop + arrow) break;
    if (y < top - arrow) continue;
    if (nt.jump && !nt.judged) { // chord connector
      const pair = n[i + 1];
      if (pair && pair.t === nt.t && pair.lane !== nt.lane && !pair.judged) { g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(laneX(nt.lane), y - 3, laneX(pair.lane) - laneX(nt.lane), 6); }
    }
    drawArrow(SPR[nt.lane].note, laneX(nt.lane), y, LANES[nt.lane].rot, arrow * 1.5, nt.res === 'MISS' ? 0.3 : 1);
  }
  g.restore();
}
function drawZones(t) {
  const { gx, GW, touchTop, touchH, H } = LAY, zw = GW / 4;
  for (let l = 0; l < 4; l++) {
    const x = gx + zw * l, col = LANES[l].color, held = performance.now() - LAY.zoneDown[l] < 110;
    const gr = g.createLinearGradient(0, touchTop, 0, H);
    gr.addColorStop(0, held ? col + 'aa' : col + '33'); gr.addColorStop(1, held ? col + '55' : 'rgba(10,0,25,.85)');
    g.fillStyle = gr; g.fillRect(x + 3, touchTop + 4, zw - 6, H - touchTop - 4);
    g.strokeStyle = held ? '#fff' : col; g.lineWidth = held ? 3 : 2;
    roundRect(g, x + 3, touchTop + 4, zw - 6, H - touchTop - 8, 14); g.stroke();
    drawArrow(SPR[l].note, x + zw / 2, touchTop + 4 + (touchH - LAY.safeB) * 0.46, LANES[l].rot, Math.min(zw * 0.8, touchH * 0.75) * (held ? 1.12 : 1), held ? 1 : 0.85);
  }
}
function roundRect(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function drawParticles() {
  const ps = R.fx.parts, dt = 1 / 60;
  for (let i = ps.length - 1; i >= 0; i--) {
    const p = ps[i]; p.life += dt; if (p.life > p.max) { ps.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt;
    g.globalAlpha = 1 - p.life / p.max; g.fillStyle = p.color; g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  g.globalAlpha = 1;
}
function drawHUD(st) {
  const { gx, GW, safeT } = LAY, top = safeT;
  const gr = g.createLinearGradient(0, top, 0, top + 78);
  gr.addColorStop(0, 'rgba(8,0,20,.92)'); gr.addColorStop(1, 'rgba(8,0,20,0)');
  g.fillStyle = gr; g.fillRect(0, 0, LAY.W, top + 78);
  g.textBaseline = 'middle';
  g.font = '900 12px ' + FONT; g.textAlign = 'left'; g.fillStyle = R.stage.color;
  g.fillText('STAGE ' + R.stage.id + ' \u00b7 ' + R.stage.name.toUpperCase(), gx + 62, top + 18);
  g.font = '900 22px ' + FONT; g.textAlign = 'right'; g.fillStyle = '#fff';
  g.fillText(fmt(R.me.shown), gx + GW - 12, top + 20);
  // hype bar
  const x0 = gx + 62, x1 = gx + GW - 12, y = top + 38, h = 14, hv = R.hype / 100;
  g.fillStyle = 'rgba(255,255,255,.12)'; roundRect(g, x0, y, x1 - x0, h, 7); g.fill();
  const hc = hv > 0.75 ? '#ffd84a' : hv > 0.35 ? '#9dff3a' : (Math.floor(nowS() * 6) % 2 ? '#ff4655' : '#ff8a8a');
  const hg = g.createLinearGradient(x0, 0, x1, 0); hg.addColorStop(0, '#ff3fb4'); hg.addColorStop(1, hc);
  g.fillStyle = hg; roundRect(g, x0, y, Math.max(h, (x1 - x0) * hv), h, 7); g.fill();
  g.font = '900 10px ' + FONT; g.textAlign = 'left'; g.fillStyle = '#14041f'; g.fillText(hv > 0.75 ? 'HYPE \u2022 ON FIRE' : 'HYPE', x0 + 7, y + h / 2 + 1);
  // progress
  const prog = clamp((st - R.stage.offset) / (R.stage.endT - R.stage.offset), 0, 1);
  g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x0, y + h + 6, x1 - x0, 3);
  g.fillStyle = R.stage.color; g.fillRect(x0, y + h + 6, (x1 - x0) * prog, 3);
}
function drawJudgment(t) {
  const j = R.fx.judge, cx = LAY.lanesX + LAY.laneW * 2, y = LAY.recY + (LAY.touchTop - LAY.recY) * 0.3;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (j) {
    const a = t - j.t;
    if (a < 0.6) {
      const sc = a < 0.08 ? 1.35 - a * 4 : 1, al = a > 0.4 ? 1 - (a - 0.4) / 0.2 : 1;
      g.save(); g.globalAlpha = al; g.translate(cx, y - a * 20); g.scale(sc, sc);
      g.font = 'italic 900 ' + Math.round(LAY.laneW * 0.52) + 'px ' + FONT;
      g.lineWidth = 5; g.strokeStyle = '#14041f'; g.strokeText(j.j, 0, 0);
      g.fillStyle = J_COLOR[j.j]; g.fillText(j.j, 0, 0);
      if (j.early) { g.font = '900 11px ' + FONT; g.fillStyle = j.early === 'EARLY' ? '#2ee6ff' : '#ffb21f'; g.fillText(j.early, 0, LAY.laneW * 0.36); }
      g.restore();
    }
  }
  const c = R.me.combo;
  if (c >= 4) {
    g.save(); g.globalAlpha = 0.9; g.translate(cx, y + LAY.laneW * 0.85);
    const s = 1 + R.me.pop * 0.15; g.scale(s, s);
    g.font = 'italic 900 ' + Math.round(LAY.laneW * 0.62) + 'px ' + FONT;
    g.lineWidth = 5; g.strokeStyle = '#14041f'; g.strokeText(c, 0, 0); g.fillStyle = '#fff'; g.fillText(c, 0, 0);
    g.font = '900 11px ' + FONT; g.fillStyle = '#ff3fb4'; g.fillText('COMBO', 0, LAY.laneW * 0.42);
    g.restore();
  }
}
function drawCountdown(st) {
  const from = R.resumeAt != null ? R.resumeAt : R.stage.offset;
  const b = (st - from) / R.beat;
  if (b >= 1.2 || b < -4) return;
  let txt = null, col = '#fff';
  if (b < -3) txt = R.resumeAt != null ? '' : 'GET READY';
  else if (b < 0) txt = String(Math.ceil(-b));
  else { txt = R.resumeAt != null ? 'GO!' : 'PASSINHO!'; col = '#ffd84a'; }
  if (!txt) return;
  const fr = ((b % 1) + 1) % 1, sc = 1.4 - 0.4 * Math.min(1, fr * 3);
  g.save(); g.translate(LAY.W / 2, LAY.recY + (LAY.touchTop - LAY.recY) * 0.45); g.scale(sc, sc);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'italic 900 ' + (txt.length > 2 ? 40 : 76) + 'px ' + FONT;
  g.lineWidth = 7; g.strokeStyle = '#14041f'; g.strokeText(txt, 0, 0); g.fillStyle = col; g.fillText(txt, 0, 0);
  g.restore();
}
function drawBanners(t) {
  const bs = R.fx.banners;
  for (let i = bs.length - 1; i >= 0; i--) {
    const b = bs[i], a = (t - b.t) / b.dur;
    if (a > 1) { bs.splice(i, 1); continue; }
    const sc = (a < 0.12 ? 0.4 + a * 5 : 1) * b.size, al = a > 0.75 ? (1 - a) / 0.25 : 1;
    g.save(); g.globalAlpha = al; g.translate(LAY.W / 2, LAY.recY + (LAY.touchTop - LAY.recY) * 0.62); g.rotate(-0.06); g.scale(sc, sc);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'italic 900 34px ' + FONT;
    g.lineWidth = 7; g.strokeStyle = '#14041f'; g.strokeText(b.text, 0, 0); g.fillStyle = b.color; g.fillText(b.text, 0, 0);
    g.restore();
  }
}
function drawDanger(t) {
  if (!R.stage.eliminate || R.done) return;
  const prog = (songNow() - R.stage.offset) / (R.stage.endT - R.stage.offset);
  if (prog < 0.12) return;
  const s = standingsNow();
  if (s[s.length - 1].id !== 'bot') return;
  const a = 0.5 + 0.5 * Math.sin(t * 8);
  const { W, H } = LAY;
  const gr = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.max(W, H) * 0.75);
  gr.addColorStop(0, 'rgba(255,0,40,0)'); gr.addColorStop(1, 'rgba(255,0,40,' + (0.18 + 0.15 * a) + ')');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 12px ' + FONT;
  g.fillStyle = 'rgba(255,90,110,' + (0.6 + 0.4 * a) + ')';
  g.fillText('\u26a0 DANGER ZONE \u2014 YOU\u2019RE IN LAST', LAY.W / 2, LAY.recY - LAY.arrow * 0.7);
}

// ---------- gameplay input ----------
const KEYMAP = { ArrowLeft: 0, ArrowDown: 1, ArrowUp: 2, ArrowRight: 3, d: 0, f: 1, j: 2, k: 3, D: 0, F: 1, J: 2, K: 3 };
cv.addEventListener('pointerdown', (e) => {
  if (!R || !R.active) return;
  e.preventDefault();
  if (e.clientY < LAY.touchTop - 30) return;
  const l = clamp(Math.floor((e.clientX - LAY.gx) / (LAY.GW / 4)), 0, 3);
  press(l, e.timeStamp);
});

/* =====================================================================
   Part 3: dancers, venues, screens, tournament flow, boot
   ===================================================================== */

// ---------- dancers ----------
function ik(ax, ay, bx, by, l1, l2, bend) {
  let dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy);
  const m = l1 + l2 - 0.01;
  if (d > m) { bx = ax + dx * m / d; by = ay + dy * m / d; dx = bx - ax; dy = by - ay; d = m; }
  const a = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * Math.max(d, 0.01)), -1, 1));
  const ang = Math.atan2(dy, dx) + a * bend;
  return [ax + Math.cos(ang) * l1, ay + Math.sin(ang) * l1, bx, by];
}
const MOVES = ['shuffle', 'cross', 'kick', 'twist', 'drop'];
function poseFor(beatF, seed, E) {
  const P = { hipY: -43, sway: 0, lean: 0, fL: [-9, 0], fR: [9, 0], hL: [-17, -50], hR: [17, -50], kL: 1, kR: -1 };
  const ph = beatF * Math.PI, fr = beatF - Math.floor(beatF);
  if (beatF < 0) { // idle bob before the music
    const b = Math.sin(nowS() * 4); P.hipY = -43 + b; P.hL = [-15, -50 + b]; P.hR = [15, -50 + b]; return P;
  }
  const mv = MOVES[(Math.floor(beatF / 8) * 3 + seed) % MOVES.length];
  const down = 0.5 + 0.5 * Math.cos(2 * ph);
  P.hipY = -44 + 3 * down * E;
  if (mv === 'shuffle') {
    const s = Math.sin(ph);
    P.fL = [-9 + 8 * s * E, -Math.max(0, Math.sin(2 * ph)) * 7 * E]; P.fR = [9 + 8 * s * E, -Math.max(0, -Math.sin(2 * ph)) * 7 * E];
    P.sway = 3 * s; P.lean = 2 * s;
    P.hL = [-15 - 4 * s, -56 + 5 * Math.cos(2 * ph)]; P.hR = [15 - 4 * s, -56 - 5 * Math.cos(2 * ph)];
  } else if (mv === 'cross') {
    const c = Math.cos(ph);
    P.fL = [-11 * c, -Math.max(0, Math.sin(2 * ph)) * 5 * E]; P.fR = [11 * c + (c < 0 ? 2 : 0), -Math.max(0, -Math.sin(2 * ph)) * 5 * E];
    P.hL = [-24, -62 + 7 * Math.sin(2 * ph)]; P.hR = [24, -62 - 7 * Math.sin(2 * ph)]; P.sway = -2 * c;
  } else if (mv === 'kick') {
    const k = Math.floor(beatF) % 2, f = Math.sin(fr * Math.PI) * E;
    if (k === 0) { P.fL = [-9 - 15 * f, -12 * f]; P.hR = [20, -78 - 14 * f]; P.hL = [-16, -52]; P.lean = 4 * f; }
    else { P.fR = [9 + 15 * f, -12 * f]; P.hL = [-20, -78 - 14 * f]; P.hR = [16, -52]; P.lean = -4 * f; }
  } else if (mv === 'twist') {
    const sg = Math.sin(2 * ph) > 0 ? 1 : -1;
    P.kL = sg; P.kR = -sg; P.fL = [-10, -Math.max(0, sg) * 3]; P.fR = [10, -Math.max(0, -sg) * 3];
    P.sway = 3 * Math.sin(2 * ph);
    P.hL = [-14 + 5 * Math.cos(2 * ph), -60 + 5 * Math.sin(2 * ph)]; P.hR = [14 - 5 * Math.cos(2 * ph), -60 - 5 * Math.sin(2 * ph)];
  } else { // drop (agachadinho)
    const bb = beatF % 2, dd = (bb > 1 ? Math.sin((bb - 1) * Math.PI) : 0) * E;
    P.hipY = -43 + 12 * dd; P.fL = [-14, 0]; P.fR = [14, 0];
    P.hL = [-17, -26 + 12 * dd - 44 - P.hipY]; P.hR = [17, -26 + 12 * dd - 44 - P.hipY];
  }
  return P;
}
function drawFigure(c, look, beatF, seed, o = {}) {
  const E = o.energy ?? 1, P = poseFor(beatF, seed, E);
  const st = o.stumble || 0;
  P.lean += -9 * st; P.hipY += 4 * st;
  const hx = P.sway, hy = P.hipY, cxp = hx + P.lean, cy = hy - 30;
  const shiftH = hy + 44;
  c.lineCap = 'round'; c.lineJoin = 'round';
  // tail (raptor)
  if (look.raptor) {
    const w = Math.sin(beatF * Math.PI) * 5;
    c.strokeStyle = look.skin; c.lineWidth = 9;
    c.beginPath(); c.moveTo(hx - 4, hy - 2); c.quadraticCurveTo(hx - 26, hy + 2 + w, hx - 42, hy - 6 + w * 1.5); c.stroke();
    c.strokeStyle = look.belly; c.lineWidth = 3;
    c.beginPath(); c.moveTo(hx - 6, hy + 2); c.quadraticCurveTo(hx - 26, hy + 6 + w, hx - 40, hy - 3 + w * 1.5); c.stroke();
    c.strokeStyle = look.feather; c.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) { const tx = hx - 40 + i * 2, ty = hy - 6 + w * 1.5; c.beginPath(); c.moveTo(tx, ty); c.lineTo(tx - 9, ty - 6 + i * 5); c.stroke(); }
  }
  // legs
  const leg = (hipX, foot, bend, front) => {
    const [kx, ky, fx, fy] = ik(hipX, hy, foot[0], foot[1] - 3, 22, 22, bend);
    c.strokeStyle = look.pants; c.lineWidth = 9;
    c.beginPath(); c.moveTo(hipX, hy); c.lineTo(kx, ky); c.stroke();
    c.strokeStyle = look.shorts ? look.skin : look.pants; c.lineWidth = look.shorts ? 6 : 9;
    c.beginPath(); c.moveTo(kx, ky); c.lineTo(fx, fy); c.stroke();
    if (look.shorts) { c.strokeStyle = '#fff'; c.lineWidth = 6; c.beginPath(); c.moveTo(lerp(kx, fx, 0.7), lerp(ky, fy, 0.7)); c.lineTo(fx, fy); c.stroke(); }
    if (look.stripe) { c.strokeStyle = look.stripe; c.lineWidth = 1.5; c.beginPath(); c.moveTo(hipX, hy); c.lineTo(kx, ky); c.lineTo(fx, fy); c.stroke(); }
    if (look.cuff) { c.strokeStyle = look.cuff; c.lineWidth = 10; c.beginPath(); c.moveTo(lerp(kx, fx, 0.82), lerp(ky, fy, 0.82)); c.lineTo(lerp(kx, fx, 0.92), lerp(ky, fy, 0.92)); c.stroke(); }
    c.fillStyle = look.shoes; c.beginPath(); c.ellipse(fx + 3, fy + 2, 8, 4.5, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = look.sole; c.fillRect(fx - 5, fy + 4, 16, 2);
  };
  leg(hx - 6, P.fL, P.kL); leg(hx + 6, P.fR, P.kR);
  // torso
  c.fillStyle = look.top;
  c.beginPath(); c.moveTo(cxp - 13, cy); c.lineTo(cxp + 13, cy); c.lineTo(hx + 10, hy + 2); c.lineTo(hx - 10, hy + 2); c.closePath(); c.fill();
  if (look.crop) { c.fillStyle = look.skin; c.fillRect(hx - 9, hy - 9, 18, 9); c.fillStyle = look.pants; c.fillRect(hx - 10, hy - 2, 20, 5); }
  if (look.jersey) { c.fillStyle = look.top2; c.fillRect(cxp - 12, cy + 4, 24, 3); c.save(); c.translate((cxp + hx) / 2, cy + 15); if (o.flip) c.scale(-1, 1); c.font = '900 10px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('10', 0, 0); c.restore(); }
  if (look.jacket) { c.strokeStyle = look.top2; c.lineWidth = 2; c.beginPath(); c.moveTo(cxp, cy + 2); c.lineTo(hx, hy); c.stroke(); }
  if (look.raptor) { // hoodie pocket + strings + star necklace + belt
    c.fillStyle = look.top2; c.fillRect(hx - 8, hy - 12, 16, 8);
    c.strokeStyle = '#ddd'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(cxp - 3, cy + 1); c.lineTo(cxp - 3, cy + 9); c.moveTo(cxp + 3, cy + 1); c.lineTo(cxp + 3, cy + 9); c.stroke();
    c.fillStyle = '#e8e8f0'; star(c, cxp, cy + 7, 2.6);
  }
  if (look.chain) { c.strokeStyle = look.chain; c.lineWidth = 1.6; c.beginPath(); c.arc(cxp, cy - 1, 7, 0.3, Math.PI - 0.3); c.stroke(); }
  // arms
  const arm = (sx, hand, bend) => {
    const [ex, ey, hx2, hy2] = ik(sx, cy + 3, hand[0] + P.lean * 0.5, hand[1] + shiftH, 15, 15, bend);
    c.strokeStyle = look.tank || look.crop ? look.skin : look.top; c.lineWidth = 7;
    c.beginPath(); c.moveTo(sx, cy + 3); c.lineTo(ex, ey); c.stroke();
    c.strokeStyle = look.sleeves ? look.top : look.skin; c.lineWidth = 6;
    c.beginPath(); c.moveTo(ex, ey); c.lineTo(hx2, hy2); c.stroke();
    if (look.jacket) { c.strokeStyle = look.top2; c.lineWidth = 1.5; c.beginPath(); c.moveTo(sx, cy + 3); c.lineTo(ex, ey); c.lineTo(hx2, hy2); c.stroke(); }
    c.fillStyle = look.skin; c.beginPath(); c.arc(hx2, hy2, 3.6, 0, Math.PI * 2); c.fill();
  };
  arm(cxp - 12, P.hL, 1); arm(cxp + 12, P.hR, -1);
  // head
  const hdx = cxp + P.lean * 0.4 + st * -3, hdy = cy - 13;
  if (look.raptor) drawRaptorHead(c, look, hdx, hdy, beatF);
  else drawHumanHead(c, look, hdx, hdy, beatF);
}
function star(c, x, y, r) {
  c.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  c.closePath(); c.fill();
}
function drawRaptorHead(c, L, x, y, beatF) {
  // hood
  c.fillStyle = '#17161c'; c.beginPath(); c.arc(x - 3, y + 2, 13, 0, Math.PI * 2); c.fill();
  // feathers
  c.fillStyle = L.feather;
  for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(x - 6, y - 6 + i * 4); c.lineTo(x - 20 - i * 2, y - 10 + i * 6 + Math.sin(beatF * Math.PI + i) * 1.5); c.lineTo(x - 6, y - 2 + i * 4); c.fill(); }
  // skull + snout
  c.fillStyle = L.skin; c.beginPath(); c.ellipse(x + 1, y, 10, 9, 0, 0, Math.PI * 2); c.fill();
  roundRect(c, x, y - 2, 21, 9, 4); c.fill();
  c.fillStyle = L.belly; roundRect(c, x + 2, y + 4, 17, 5, 2.5); c.fill();
  c.fillStyle = '#b3202f'; c.fillRect(x + 4, y + 4, 14, 1.6);
  c.fillStyle = '#fff'; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(x + 6 + i * 3.5, y + 4); c.lineTo(x + 7.5 + i * 3.5, y + 6.5); c.lineTo(x + 9 + i * 3.5, y + 4); c.fill(); }
  c.fillStyle = '#0d2a24'; c.beginPath(); c.arc(x + 19, y - 0.5, 0.9, 0, Math.PI * 2); c.fill();
  // eye
  c.fillStyle = '#fff'; c.beginPath(); c.arc(x + 4, y - 3, 3.4, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#e0162f'; c.beginPath(); c.arc(x + 4.6, y - 3, 2.3, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#111'; c.beginPath(); c.arc(x + 4.8, y - 3, 1, 0, Math.PI * 2); c.fill();
  // flat-brim cap
  c.fillStyle = '#111'; c.beginPath(); c.ellipse(x, y - 7, 11, 7, 0, Math.PI, 0); c.fill();
  c.fillRect(x - 11, y - 8, 22, 3); c.fillRect(x + 6, y - 8, 17, 2.6);
}
function drawHumanHead(c, L, x, y, beatF) {
  if (L.hair === 'braids') {
    c.strokeStyle = L.hairC; c.lineWidth = 2.5;
    for (let i = -3; i <= 3; i++) { const sw = Math.sin(beatF * Math.PI + i) * 3; c.beginPath(); c.moveTo(x + i * 2.5, y - 6); c.quadraticCurveTo(x + i * 3 + sw, y + 10, x + i * 3.3 + sw * 1.5, y + 20); c.stroke(); }
  }
  c.fillStyle = L.skin; c.beginPath(); c.arc(x, y, 9.5, 0, Math.PI * 2); c.fill();
  // face (facing right)
  c.fillStyle = '#1a0f0a'; c.beginPath(); c.arc(x + 3, y - 1.5, 1.2, 0, Math.PI * 2); c.arc(x + 7.5, y - 1.5, 1.1, 0, Math.PI * 2); c.fill();
  c.strokeStyle = '#3a140e'; c.lineWidth = 1.3; c.beginPath(); c.arc(x + 5, y + 2.5, 3, 0.2, Math.PI - 0.6); c.stroke();
  if (L.shades) { c.fillStyle = '#0b0b10'; roundRect(c, x + 0.5, y - 4, 10, 4, 1.5); c.fill(); c.fillStyle = 'rgba(157,255,58,.7)'; c.fillRect(x + 2, y - 3.4, 3, 1); }
  if (L.hoops) { c.strokeStyle = L.hoops; c.lineWidth = 1.2; c.beginPath(); c.arc(x - 3, y + 6, 2.6, 0, Math.PI * 2); c.stroke(); }
  if (L.hair === 'buzz') { c.fillStyle = L.hairC; c.beginPath(); c.arc(x, y - 1, 9.8, Math.PI * 1.05, Math.PI * 1.95); c.fill(); }
  if (L.hair === 'braids') { c.fillStyle = L.hairC; c.beginPath(); c.arc(x - 0.5, y - 1, 10, Math.PI * 0.95, Math.PI * 2.02); c.fill(); }
  if (L.hat === 'bucket') {
    c.fillStyle = L.hatC; c.beginPath(); c.moveTo(x - 8, y - 5); c.lineTo(x - 6, y - 14); c.lineTo(x + 6, y - 14); c.lineTo(x + 8, y - 5); c.fill();
    c.beginPath(); c.ellipse(x, y - 5, 14, 3, 0, 0, Math.PI * 2); c.fill();
  }
  if (L.hat === 'bandana') {
    c.fillStyle = L.hairC; c.beginPath(); c.arc(x, y - 1, 9.8, Math.PI * 1.05, Math.PI * 1.95); c.fill();
    c.fillStyle = L.hatC; c.fillRect(x - 10, y - 7, 20, 4);
    const fl = Math.sin(beatF * Math.PI * 2) * 2;
    c.beginPath(); c.moveTo(x - 9, y - 6); c.lineTo(x - 17, y - 9 + fl); c.lineTo(x - 15, y - 2 + fl); c.fill();
  }
}
function slotLayout(n) {
  const top = LAY.recY + LAY.arrow * 0.55, bot = LAY.touchTop - 6;
  const cols = n === 5 ? [[0, 2, 4], [1, 3]] : n === 4 ? [[0, 2], [1, 3]] : n === 3 ? [[0, 2], [1]] : [[0], [1]];
  const out = [];
  cols.forEach((col, ci) => {
    const h = (bot - top) / col.length;
    col.forEach((idx, k) => {
      const x = ci === 0 ? LAY.gx + LAY.sideW / 2 : LAY.gx + LAY.GW - LAY.sideW / 2;
      out[idx] = { x, y: top + h * k, h, flip: ci === 1 };
    });
  });
  return out;
}
function drawDancers(st, beatF) {
  const order = ['bot', ...R.roster.filter((id) => id !== 'bot')];
  const slots = slotLayout(order.length), rank = standingsNow();
  const lead = rank[0].shown, low = rank[rank.length - 1].shown, n = order.length;
  const t = nowS(), prog = (st - R.stage.offset) / (R.stage.endT - R.stage.offset);
  order.forEach((id, i) => {
    const ds = R.ds[id], s = slots[i], d = ds.d, w = LAY.sideW - 12;
    const fh = Math.min(s.h - 44, LAY.sideW * 1.45, 170), sc = fh / 100;
    const feetY = s.y + s.h - 32;
    const r = rank.indexOf(ds) + 1, last = r === n && R.stage.eliminate && prog > 0.12 && !R.done;
    // spotlight
    const sg = g.createRadialGradient(s.x, feetY, 2, s.x, feetY, w * 0.6);
    sg.addColorStop(0, d.color + '88'); sg.addColorStop(1, d.color + '00');
    g.fillStyle = sg; g.beginPath(); g.ellipse(s.x, feetY, w * 0.6, 9, 0, 0, Math.PI * 2); g.fill();
    // figure
    const energy = id === 'bot' ? 0.75 + R.hype / 200 : 0.9 + (ds.combo > 20 ? 0.2 : 0);
    g.save(); g.translate(s.x, feetY); g.scale(s.flip ? -sc : sc, sc * (1 + ds.pop * 0.04));
    drawFigure(g, d.look, beatF, ds.seed, { energy, stumble: ds.stumble, flip: s.flip });
    g.restore();
    // name + rank
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const label = (id === 'bot' ? '\u2605 ' : '') + d.name;
    g.font = '900 10px ' + FONT; g.fillStyle = d.color;
    const lw = g.measureText(label).width;
    if (lw > LAY.sideW - 6) g.font = '900 ' + Math.floor(10 * (LAY.sideW - 6) / lw) + 'px ' + FONT;
    const pw = Math.min(g.measureText(label).width, LAY.sideW - 6) + 10;
    g.fillStyle = 'rgba(8,0,20,.7)'; roundRect(g, s.x - pw / 2, s.y + 1, pw, 27, 7); g.fill();
    g.fillStyle = d.color; g.fillText(label, s.x, s.y + 9);
    g.font = '900 9px ' + FONT; g.fillStyle = r === 1 ? '#ffd84a' : '#cbb8ee';
    g.fillText(ordinal(r), s.x, s.y + 21);
    // rival miss flash
    if (id !== 'bot' && ds.lastJ === 'MISS' && t - ds.lastJT < 0.4) {
      g.font = 'italic 900 10px ' + FONT; g.fillStyle = '#ff4655'; g.fillText('miss', s.x + 18, s.y + 32 - (t - ds.lastJT) * 20);
    }
    // score bar
    const by = s.y + s.h - 26, frac = lead > low ? 0.35 + 0.65 * (ds.shown - low) / (lead - low) : 1;
    g.fillStyle = 'rgba(255,255,255,.14)'; roundRect(g, s.x - w / 2, by, w, 6, 3); g.fill();
    g.fillStyle = last ? (Math.floor(t * 6) % 2 ? '#ff4655' : '#ff9aa5') : d.color;
    roundRect(g, s.x - w / 2, by, Math.max(6, w * frac), 6, 3); g.fill();
    g.font = '900 9px ' + FONT; g.fillStyle = last ? '#ff6b7a' : '#fff';
    g.fillText(last ? 'DANGER' : fmt(ds.shown), s.x, by + 15);
  });
}
function drawPortrait(canvas, d, beatF = 0.3) {
  const r = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = r.width || 74, h = r.height || 92;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const c = canvas.getContext('2d'); c.scale(dpr, dpr);
  const sc = h / 118; c.translate(w / 2 + (d.look.raptor ? 8 : 0), h - 6); c.scale(sc, sc);
  drawFigure(c, d.look, beatF, DANCERS.indexOf(d));
}

// ---------- venues ----------
let venueCache = null;
const VENUES = {};
function drawVenue(id, beatF, hype) {
  const { W, H, dpr } = LAY;
  if (!venueCache || venueCache.id !== id) {
    const c = document.createElement('canvas'); c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    const x = c.getContext('2d'); x.scale(dpr, dpr);
    VENUES[id].stat(x, W, H, mulberry32(id.length * 101 + 7));
    venueCache = { id, c };
  }
  g.drawImage(venueCache.c, 0, 0, W, H);
  const pulse = beatF >= 0 ? Math.pow(1 - (beatF % 1), 3) : 0;
  VENUES[id].dyn(g, W, H, { t: nowS(), beatF, pulse, hype });
}
function vgrad(c, y0, y1, stops) { const gr = c.createLinearGradient(0, y0, 0, y1); stops.forEach(([o, col]) => gr.addColorStop(o, col)); return gr; }
function houses(c, r, W, x0, x1, hillTop, yBot, pal, winP, n) {
  const items = [];
  for (let i = 0; i < n; i++) {
    const x = x0 + r() * (x1 - x0), u = (x - x0) / (x1 - x0), top = yBot - (yBot - hillTop) * Math.sin(u * Math.PI) ** 0.7;
    const w = 10 + r() * 16, h = 9 + r() * 12, y = top + r() * (yBot - top);
    items.push({ x, y, w, h });
  }
  items.sort((a, b) => a.y - b.y);
  for (const it of items) {
    c.fillStyle = pal[Math.floor(r() * pal.length)]; c.fillRect(it.x, it.y - it.h, it.w, it.h);
    c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(it.x, it.y - it.h, it.w, 2);
    if (r() < winP) { c.fillStyle = '#ffd27a'; c.fillRect(it.x + it.w * 0.3, it.y - it.h * 0.65, 3, 3); }
    if (r() < winP * 0.6) { c.fillStyle = '#ffe9b0'; c.fillRect(it.x + it.w * 0.65, it.y - it.h * 0.65, 3, 3); }
  }
}
function crowd(c, W, y, n, beatF, col, rim, scale = 1, arms = false) {
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * W / n + Math.sin(i * 7.3) * 6, ph = beatF * Math.PI + i * 1.7;
    const b = beatF >= 0 ? Math.abs(Math.sin(ph)) * 5 * scale : 0, s = scale * (0.85 + ((i * 37) % 10) / 30);
    c.fillStyle = col;
    c.beginPath(); c.ellipse(x, y + 14 * s - b, 13 * s, 12 * s, 0, Math.PI, 0); c.fill();
    c.beginPath(); c.arc(x, y - b, 6.5 * s, 0, Math.PI * 2); c.fill();
    if (arms && i % 3 === 0) { c.strokeStyle = col; c.lineWidth = 3 * s; c.beginPath(); c.moveTo(x + 8 * s, y + 8 * s - b); c.lineTo(x + 12 * s, y - 14 * s - b * 1.5); c.stroke(); }
    if (rim) { c.strokeStyle = rim; c.lineWidth = 1; c.beginPath(); c.arc(x, y - b, 6.5 * s, Math.PI * 1.1, Math.PI * 1.7); c.stroke(); }
  }
}
VENUES.menu = {
  stat(c, W, H, r) {
    const hz = H * 0.56;
    c.fillStyle = vgrad(c, 0, hz, [[0, '#0b0220'], [0.6, '#3a0a55'], [1, '#b0206e']]); c.fillRect(0, 0, W, hz);
    const sg = c.createLinearGradient(0, hz - W * 0.3, 0, hz); sg.addColorStop(0, '#ffd84a'); sg.addColorStop(1, '#ff3fb4');
    c.fillStyle = sg; c.beginPath(); c.arc(W / 2, hz, W * 0.3, Math.PI, 0); c.fill();
    c.fillStyle = '#3a0a55'; for (let i = 0; i < 6; i++) c.fillRect(0, hz - 8 - i * 11, W, 2 + i * 0.6);
    c.fillStyle = '#1a0630'; houses(c, r, W, -20, W * 0.55, hz - H * 0.16, hz, ['#22083a', '#2a0b45', '#1d0632'], 0.5, 140);
    houses(c, r, W, W * 0.45, W + 20, hz - H * 0.1, hz, ['#22083a', '#2a0b45', '#1d0632'], 0.5, 100);
    c.fillStyle = '#0b0118'; c.fillRect(0, hz, W, H - hz);
    for (let i = 0; i < 60; i++) { c.fillStyle = 'rgba(255,255,255,' + (0.3 + r() * 0.6) + ')'; c.fillRect(r() * W, r() * hz * 0.6, 1.5, 1.5); }
  },
  dyn(c, W, H, s) {
    const hz = H * 0.56;
    c.strokeStyle = 'rgba(255,63,180,' + (0.45 + 0.4 * s.pulse) + ')'; c.lineWidth = 1.5;
    for (let i = -10; i <= 10; i++) { c.beginPath(); c.moveTo(W / 2 + i * 14, hz); c.lineTo(W / 2 + i * W * 0.22, H); c.stroke(); }
    const sh = (s.t * 0.6) % 1;
    for (let k = 0; k < 10; k++) { const p = (k + sh) / 10, y = hz + (H - hz) * p * p; c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  },
};
VENUES.rooftop = {
  stat(c, W, H, r) {
    const hz = H * 0.56;
    c.fillStyle = vgrad(c, 0, hz, [[0, '#1b0838'], [0.35, '#5a1a66'], [0.72, '#d8436a'], [1, '#ff9b4a']]); c.fillRect(0, 0, W, H);
    const sg = c.createRadialGradient(W / 2, hz - 10, 5, W / 2, hz - 10, W * 0.6); sg.addColorStop(0, 'rgba(255,210,130,.7)'); sg.addColorStop(1, 'rgba(255,150,80,0)');
    c.fillStyle = sg; c.fillRect(0, 0, W, H);
    c.fillStyle = vgrad(c, hz - W * 0.17, hz, [[0, '#ffe08a'], [1, '#ff7a3c']]); c.beginPath(); c.arc(W / 2, hz - 6, W * 0.16, 0, Math.PI * 2); c.fill();
    // sugarloaf-style rock + morro
    c.fillStyle = '#5b2152'; c.beginPath(); c.moveTo(W * 0.58, hz); c.bezierCurveTo(W * 0.7, hz - H * 0.02, W * 0.74, hz - H * 0.17, W * 0.82, hz - H * 0.17); c.bezierCurveTo(W * 0.9, hz - H * 0.17, W * 0.92, hz - H * 0.06, W * 1.02, hz - H * 0.04); c.lineTo(W, hz); c.fill();
    c.fillStyle = '#4a1a48'; c.beginPath(); c.moveTo(-10, hz); c.bezierCurveTo(W * 0.1, hz - H * 0.22, W * 0.35, hz - H * 0.2, W * 0.55, hz); c.fill();
    houses(c, r, W, -10, W * 0.55, hz - H * 0.19, hz + H * 0.06, ['#8a3b4a', '#a85a3a', '#b98a45', '#5d6f9a', '#7a4a7a', '#4f8a7a', '#b9a88f'], 0.35, 220);
    houses(c, r, W, W * 0.5, W + 10, hz - H * 0.03, hz + H * 0.06, ['#7a3344', '#97503a', '#5a5a86', '#6e4170'], 0.3, 90);
    c.fillStyle = 'rgba(60,10,60,.25)'; c.fillRect(0, hz - H * 0.22, W, H * 0.3);
    // parapet + laje floor
    const py = H * 0.7;
    c.fillStyle = '#a14c2c'; c.fillRect(0, py, W, 18);
    c.strokeStyle = 'rgba(60,20,10,.6)'; c.lineWidth = 1;
    for (let row = 0; row < 3; row++) for (let x = (row % 2) * 10; x < W; x += 20) c.strokeRect(x, py + row * 6, 20, 6);
    c.fillStyle = vgrad(c, py + 18, H, [[0, '#5a4650'], [1, '#2a1f28']]); c.fillRect(0, py + 18, W, H - py - 18);
    c.strokeStyle = 'rgba(0,0,0,.25)';
    for (let i = -8; i <= 8; i++) { c.beginPath(); c.moveTo(W / 2 + i * 30, py + 18); c.lineTo(W / 2 + i * 90, H); c.stroke(); }
    // blue water tank (caixa d'agua)
    const tx = W * 0.02, tw = W * 0.2, ty = py - H * 0.07;
    c.fillStyle = '#1f5fa8'; c.fillRect(tx, ty, tw, py - ty + 6);
    c.fillStyle = '#2c7fd6'; c.fillRect(tx + tw * 0.15, ty, tw * 0.5, py - ty + 6);
    c.fillStyle = '#5aa8f0'; c.fillRect(tx + tw * 0.25, ty, tw * 0.1, py - ty + 6);
    c.fillStyle = '#174a85'; c.beginPath(); c.ellipse(tx + tw / 2, ty, tw / 2, 6, 0, 0, Math.PI * 2); c.fill();
    // rebar
    c.strokeStyle = '#6a4a3a'; c.lineWidth = 2;
    for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(W * 0.86 + i * 8, py); c.lineTo(W * 0.86 + i * 8 + 2, py - 20 - (i % 2) * 8); c.stroke(); }
  },
  dyn(c, W, H, s) {
    // string lights
    const y0 = H * 0.09, y1 = H * 0.14, n = 14;
    c.strokeStyle = 'rgba(20,0,20,.7)'; c.lineWidth = 1.2; c.beginPath();
    for (let i = 0; i <= n; i++) { const u = i / n, x = u * W, y = lerp(y0, y1, u) + Math.sin(u * Math.PI) * 26; i ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke();
    const cols = ['#ffd84a', '#ff3fb4', '#2ee6ff', '#9dff3a'];
    for (let i = 1; i < n; i++) {
      const u = i / n, x = u * W, y = lerp(y0, y1, u) + Math.sin(u * Math.PI) * 26 + 4;
      const on = (i + Math.floor(s.beatF)) % 2 === 0 ? 1 : 0.45;
      c.fillStyle = cols[i % 4]; c.globalAlpha = on; c.beginPath(); c.arc(x, y, 3.5, 0, Math.PI * 2); c.fill();
      c.globalAlpha = on * 0.25; c.beginPath(); c.arc(x, y, 9, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1;
    }
    // kites (pipas)
    for (let i = 0; i < 3; i++) {
      const x = W * (0.2 + 0.32 * i) + Math.sin(s.t * 0.5 + i * 2) * 18, y = H * (0.2 + 0.05 * i) + Math.cos(s.t * 0.7 + i) * 10;
      c.fillStyle = ['#ff3fb4', '#2ee6ff', '#ffd84a'][i];
      c.beginPath(); c.moveTo(x, y - 9); c.lineTo(x + 7, y); c.lineTo(x, y + 11); c.lineTo(x - 7, y); c.fill();
      c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x, y + 11);
      for (let k = 1; k < 6; k++) c.lineTo(x + Math.sin(s.t * 3 + k + i) * 4, y + 11 + k * 6); c.stroke();
    }
  },
};
VENUES.plaza = {
  stat(c, W, H, r) {
    const hz = H * 0.5;
    c.fillStyle = vgrad(c, 0, hz, [[0, '#04061c'], [0.7, '#0f1846'], [1, '#2b1d58']]); c.fillRect(0, 0, W, hz);
    for (let i = 0; i < 70; i++) { c.fillStyle = 'rgba(255,255,255,' + (0.3 + r() * 0.7) + ')'; c.fillRect(r() * W, r() * hz * 0.7, 1.4, 1.4); }
    c.fillStyle = 'rgba(255,246,216,.15)'; c.beginPath(); c.arc(W * 0.82, H * 0.1, 34, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff6d8'; c.beginPath(); c.arc(W * 0.82, H * 0.1, 17, 0, Math.PI * 2); c.fill();
    for (let x = -5; x < W; ) {
      const w = 26 + r() * 40, h = 50 + r() * 120;
      c.fillStyle = '#0b0f2e'; c.fillRect(x, hz - h, w, h + 10);
      for (let wy = hz - h + 8; wy < hz - 6; wy += 11) for (let wx = x + 5; wx < x + w - 5; wx += 9) if (r() < 0.3) { c.fillStyle = 'rgba(255,207,107,' + (0.4 + r() * 0.5) + ')'; c.fillRect(wx, wy, 4, 5); }
      x += w + 2;
    }
    c.fillStyle = '#0a2a24';
    for (let i = 0; i < 9; i++) { const x = r() * W, y = hz - 10 + r() * 20, s = 22 + r() * 18; c.beginPath(); c.arc(x, y - s, s, 0, Math.PI * 2); c.arc(x + s * 0.7, y - s * 0.6, s * 0.8, 0, Math.PI * 2); c.fill(); }
    // Copacabana-style wave pavement
    c.fillStyle = '#1d1b2c'; c.fillRect(0, hz + 10, W, H - hz);
    c.strokeStyle = 'rgba(230,220,200,.28)';
    for (let k = 0, y = hz + 22; y < H; k++) { c.lineWidth = 3 + k * 1.2; c.beginPath(); for (let x = 0; x <= W; x += 6) { const yy = y + Math.sin(x / (18 + k * 4)) * (4 + k * 1.5); x ? c.lineTo(x, yy) : c.moveTo(x, yy); } c.stroke(); y += 16 + k * 5; }
  },
  dyn(c, W, H, s) {
    const hz = H * 0.5;
    crowd(c, W, hz + 4, 13, s.beatF, '#0a0818', 'rgba(140,160,255,.5)', 1.1);
    for (const lx of [W * 0.1, W * 0.9]) {
      c.fillStyle = '#20203a'; c.fillRect(lx - 2, H * 0.26, 4, H * 0.4);
      const gl = c.createRadialGradient(lx, H * 0.26, 2, lx, H * 0.26, 70 + 10 * s.pulse);
      gl.addColorStop(0, 'rgba(255,214,120,.85)'); gl.addColorStop(1, 'rgba(255,214,120,0)');
      c.fillStyle = gl; c.beginPath(); c.arc(lx, H * 0.26, 80, 0, Math.PI * 2); c.fill();
      c.fillStyle = 'rgba(255,214,120,.08)'; c.beginPath(); c.moveTo(lx - 4, H * 0.26); c.lineTo(lx + 4, H * 0.26); c.lineTo(lx + 50, H * 0.7); c.lineTo(lx - 50, H * 0.7); c.fill();
    }
  },
};
VENUES.battle = {
  stat(c, W, H, r) {
    c.fillStyle = vgrad(c, 0, H, [[0, '#0a0418'], [0.5, '#1a0b2e'], [1, '#0d0618']]); c.fillRect(0, 0, W, H);
    const wy = H * 0.28, wb = H * 0.58;
    c.fillStyle = '#2a2238'; c.fillRect(0, wy, W, wb - wy);
    for (let i = 0; i < 12; i++) { c.fillStyle = ['rgba(255,63,180,.35)', 'rgba(46,230,255,.3)', 'rgba(157,255,58,.3)', 'rgba(255,178,31,.35)'][i % 4]; c.beginPath(); c.ellipse(r() * W, wy + r() * (wb - wy), 20 + r() * 30, 8 + r() * 14, r(), 0, Math.PI * 2); c.fill(); }
    c.strokeStyle = 'rgba(180,190,210,.16)'; c.lineWidth = 1;
    for (let x = -H; x < W + H; x += 12) { c.beginPath(); c.moveTo(x, wy - 30); c.lineTo(x + (wb - wy + 30), wb); c.moveTo(x, wb); c.lineTo(x + (wb - wy + 30), wy - 30); c.stroke(); }
    c.fillStyle = '#ffd23f'; c.save(); c.translate(W / 2, H * 0.2); c.rotate(-0.03); c.fillRect(-W * 0.4, -20, W * 0.8, 40);
    c.fillStyle = '#1a0530'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = 'italic 900 ' + Math.round(W * 0.06) + 'px ' + FONT; c.fillText('PASSINHO BATTLE', 0, -3);
    c.font = '900 9px ' + FONT; c.fillText('NEIGHBORHOOD CUP', 0, 13); c.restore();
    c.fillStyle = vgrad(c, wb, H, [[0, '#1d5a52'], [1, '#0d2a27']]); c.fillRect(0, wb, W, H - wb);
    c.strokeStyle = 'rgba(255,255,255,.4)'; c.lineWidth = 2; c.beginPath(); c.ellipse(W / 2, H * 0.72, W * 0.3, H * 0.05, 0, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(0, H * 0.72); c.lineTo(W, H * 0.72); c.stroke();
  },
  dyn(c, W, H, s) {
    // sound system wall (paredão)
    const x0 = W * 0.28, x1 = W * 0.72, y0 = H * 0.34, y1 = H * 0.58, cw = (x1 - x0) / 3, ch = (y1 - y0) / 3;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const x = x0 + i * cw, y = y0 + j * ch;
      c.fillStyle = '#121018'; c.fillRect(x + 1, y + 1, cw - 2, ch - 2);
      c.fillStyle = '#2a2633'; c.beginPath(); c.arc(x + cw / 2, y + ch / 2, Math.min(cw, ch) * 0.36 * (1 + 0.1 * s.pulse), 0, Math.PI * 2); c.fill();
      c.fillStyle = '#0a090e'; c.beginPath(); c.arc(x + cw / 2, y + ch / 2, Math.min(cw, ch) * 0.14, 0, Math.PI * 2); c.fill();
    }
    const cols = ['#ff3fb4', '#2ee6ff', '#9dff3a', '#ffb21f'];
    for (let i = 0; i < 16; i++) { const x = (i + 0.5) * W / 16, y = H * 0.27 + Math.sin(i / 15 * Math.PI) * 14; c.fillStyle = cols[(i + Math.floor(s.beatF)) % 4]; c.globalAlpha = 0.6 + 0.4 * s.pulse; c.beginPath(); c.arc(x, y, 3.5, 0, Math.PI * 2); c.fill(); }
    c.globalAlpha = 1;
    crowd(c, W * 0.3, H * 0.6, 4, s.beatF, '#07040d', 'rgba(255,63,180,.5)', 1.3, true);
    c.save(); c.translate(W * 0.7, 0); crowd(c, W * 0.3, H * 0.6, 4, s.beatF + 0.5, '#07040d', 'rgba(46,230,255,.5)', 1.3, true); c.restore();
  },
};
VENUES.indoor = {
  stat(c, W, H, r) {
    c.fillStyle = vgrad(c, 0, H, [[0, '#06030c'], [0.6, '#120822'], [1, '#05030a']]); c.fillRect(0, 0, W, H);
    for (let i = 0; i < 9; i++) { c.fillStyle = 'rgba(200,107,255,.12)'; c.fillRect(W * (0.05 + i * 0.112), H * 0.18, 4, H * 0.42); }
    c.strokeStyle = '#4a4458'; c.lineWidth = 2; c.strokeRect(-2, H * 0.06, W + 4, H * 0.035);
    for (let x = 0; x < W; x += 14) { c.beginPath(); c.moveTo(x, H * 0.06); c.lineTo(x + 14, H * 0.095); c.stroke(); }
    c.fillStyle = vgrad(c, H * 0.6, H, [[0, '#1a1028'], [1, '#05030a']]); c.fillRect(0, H * 0.6, W, H * 0.4);
    c.fillStyle = 'rgba(255,255,255,.05)'; c.fillRect(0, H * 0.6, W, 2);
  },
  dyn(c, W, H, s) {
    c.save(); c.globalCompositeOperation = 'lighter';
    const cols = ['255,63,180', '46,230,255', '200,107,255', '255,255,255', '157,255,58'];
    for (let i = 0; i < 5; i++) {
      const sx = W * (0.1 + i * 0.2), sy = H * 0.095, a = Math.PI / 2 + Math.sin(s.t * (0.6 + i * 0.13) + i * 1.3) * 0.55, len = H * 0.75, spread = 0.13;
      const gr = c.createLinearGradient(sx, sy, sx + Math.cos(a) * len, sy + Math.sin(a) * len);
      gr.addColorStop(0, 'rgba(' + cols[i] + ',' + (0.32 + 0.2 * s.pulse) + ')'); gr.addColorStop(1, 'rgba(' + cols[i] + ',0)');
      c.fillStyle = gr; c.beginPath(); c.moveTo(sx, sy);
      c.lineTo(sx + Math.cos(a - spread) * len, sy + Math.sin(a - spread) * len); c.lineTo(sx + Math.cos(a + spread) * len, sy + Math.sin(a + spread) * len); c.fill();
      c.fillStyle = 'rgba(' + cols[i] + ',.9)'; c.beginPath(); c.arc(sx, sy, 4, 0, Math.PI * 2); c.fill();
    }
    if (s.hype > 70 && s.beatF >= 0) { c.fillStyle = 'rgba(255,255,255,' + 0.06 * s.pulse + ')'; c.fillRect(0, 0, W, H); }
    c.restore();
    crowd(c, W, H * 0.64, 10, s.beatF, '#030207', 'rgba(200,107,255,.6)', 1.2, true);
  },
};
VENUES.final = {
  stat(c, W, H, r) {
    c.fillStyle = vgrad(c, 0, H, [[0, '#03020a'], [0.5, '#0b0620'], [1, '#04030a']]); c.fillRect(0, 0, W, H);
    for (let row = 0; row < 14; row++) {
      const y = H * 0.37 + row * H * 0.018, n = 30 + row * 3;
      for (let i = 0; i < n; i++) { c.fillStyle = 'rgba(' + (30 + r() * 40) + ',' + (20 + r() * 30) + ',' + (60 + r() * 50) + ',.9)'; c.beginPath(); c.arc((i + r()) * W / n, y + Math.sin(i) * 2, 2 + row * 0.15, 0, Math.PI * 2); c.fill(); }
    }
    c.fillStyle = '#000'; c.fillRect(W * 0.05, H * 0.08, W * 0.9, H * 0.26);
    c.strokeStyle = '#3a3448'; c.lineWidth = 3; c.strokeRect(W * 0.05, H * 0.08, W * 0.9, H * 0.26);
    c.fillStyle = vgrad(c, H * 0.62, H, [[0, '#120a24'], [1, '#04030a']]); c.fillRect(0, H * 0.62, W, H * 0.38);
    c.fillStyle = '#ff2d55'; c.fillRect(0, H * 0.62, W, 16);
    c.fillStyle = '#fff'; c.font = 'italic 900 11px ' + FONT; c.textBaseline = 'middle'; c.textAlign = 'left';
    for (let x = 4; x < W; x += 132) c.fillText('SUPREMO ENERGY \u26a1', x, H * 0.62 + 8);
  },
  dyn(c, W, H, s) {
    const x0 = W * 0.05 + 3, y0 = H * 0.08 + 3, w = W * 0.9 - 6, h = H * 0.26 - 6, bar = Math.floor(Math.max(0, s.beatF) / 4);
    c.save(); c.beginPath(); c.rect(x0, y0, w, h); c.clip();
    const mode = bar % 3;
    if (mode === 1) {
      for (let i = 0; i < 24; i++) {
        const v = (0.3 + 0.7 * Math.abs(Math.sin(i * 1.7 + Math.floor(s.beatF * 2)))) * (0.5 + 0.5 * s.pulse);
        c.fillStyle = 'hsl(' + (i * 12 + s.t * 60) % 360 + ',100%,55%)'; c.fillRect(x0 + i * w / 24 + 1, y0 + h * (1 - v), w / 24 - 2, h * v);
      }
    } else {
      const gr = c.createLinearGradient(x0, 0, x0 + w, 0);
      gr.addColorStop(0, mode ? '#3a0066' : '#2a0010'); gr.addColorStop(0.5 + 0.4 * Math.sin(s.t), mode ? '#7a00c8' : '#6a0020'); gr.addColorStop(1, mode ? '#3a0066' : '#2a0010');
      c.fillStyle = gr; c.fillRect(x0, y0, w, h);
      c.textAlign = 'center'; c.textBaseline = 'middle';
      const sc = 1 + 0.05 * s.pulse;
      c.save(); c.translate(x0 + w / 2, y0 + h * 0.45); c.scale(sc, sc);
      if (mode === 0) {
        const tg = c.createLinearGradient(0, -20, 0, 20); tg.addColorStop(0, '#ffd400'); tg.addColorStop(1, '#ff2d55');
        c.fillStyle = tg; c.font = 'italic 900 ' + Math.round(w * 0.14) + 'px ' + FONT; c.fillText('SUPREMO', 0, -h * 0.08);
        c.fillStyle = '#fff'; c.font = '900 ' + Math.round(w * 0.06) + 'px ' + FONT; c.fillText('\u26a1 ENERGY \u26a1', 0, h * 0.22);
      } else {
        c.fillStyle = '#ffd84a'; c.font = 'italic 900 ' + Math.round(w * 0.12) + 'px ' + FONT; c.fillText('GRAND FINAL', 0, 0);
        c.fillStyle = '#fff'; c.font = '900 ' + Math.round(w * 0.045) + 'px ' + FONT; c.fillText('PASSINHO \u00b7 1 VS 1', 0, h * 0.28);
      }
      c.restore();
    }
    c.restore();
    // lasers
    c.save(); c.globalCompositeOperation = 'lighter'; c.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const left = i % 2 === 0, sx = left ? 0 : W, a = (left ? -1 : -2.14) + Math.sin(s.t * 0.9 + i) * 0.35;
      c.strokeStyle = i % 3 === 0 ? 'rgba(80,255,120,.55)' : 'rgba(255,40,90,.5)';
      c.beginPath(); c.moveTo(sx, H * 0.62); c.lineTo(sx + Math.cos(a) * H, H * 0.62 + Math.sin(a) * H); c.stroke();
    }
    // phone lights
    for (let i = 0; i < 40; i++) { const tw = Math.sin(s.t * 3 + i * 12.9); if (tw > 0.6) { c.fillStyle = 'rgba(255,255,230,' + (tw - 0.6) * 2 + ')'; c.fillRect((i * 97.3) % W, H * 0.38 + ((i * 53) % 14) * H * 0.018, 2, 2); } }
    // pyro every 8 bars
    const pb = s.beatF % 32;
    if (s.beatF >= 0 && pb < 2) {
      const k = 1 - pb / 2;
      for (const px of [W * 0.04, W * 0.96]) {
        const fg = c.createLinearGradient(0, H * 0.62, 0, H * 0.62 - H * 0.3 * k);
        fg.addColorStop(0, 'rgba(255,200,60,' + k + ')'); fg.addColorStop(1, 'rgba(255,60,0,0)');
        c.fillStyle = fg; c.beginPath(); c.moveTo(px - 12, H * 0.62); c.lineTo(px + 12, H * 0.62); c.lineTo(px + 4 * Math.sin(s.t * 30), H * 0.62 - H * 0.3 * k); c.fill();
      }
    }
    c.restore();
  },
};

// ---------- screens & tournament flow ----------
const G = { venue: 'menu', screen: 'scr-title', result: null };
function show(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('on', s.id === id));
  G.screen = id;
}
function showGameUI(on) { $('#pauseBtn').classList.toggle('on', on); if (on) show(null); }
function goMenu() {
  Music.stop(); R = null; G.venue = 'menu'; showGameUI(false); confettiStop();
  MenuMusic.start(); show('scr-menu');
}
function newTournament() {
  T = { alive: DANCERS.map((d) => d.id), stage: 0, history: [], agg: { score: 0, PERFECT: 0, GREAT: 0, GOOD: 0, MISS: 0, maxCombo: 0 } };
  renderLineup(); G.venue = 'menu'; MenuMusic.start(); show('scr-lineup');
}
function renderLineup() {
  const box = $('#lineup'); box.innerHTML = '';
  for (const d of DANCERS) {
    const el = document.createElement('div'); el.className = 'dcard' + (d.player ? ' you' : ''); el.style.setProperty('--c', d.color);
    el.innerHTML = '<canvas></canvas><div><div class="nm"></div><div class="tg"></div>' + (d.player ? '<span class="you-tag">YOU</span>' : '') + '</div>';
    el.querySelector('.nm').textContent = d.name; el.querySelector('.tg').textContent = d.tag;
    box.appendChild(el);
  }
  requestAnimationFrame(() => box.querySelectorAll('canvas').forEach((c, i) => drawPortrait(c, DANCERS[i], 0.3 + i * 0.6)));
}
function showIntro(idx) {
  T.stage = idx; T.rosterAtStart = [...T.alive];
  const st = STAGES[idx];
  R = null; Music.stop(); MenuMusic.stop(0.8); showGameUI(false); confettiStop();
  G.venue = st.venue;
  $('#in-num').textContent = 'STAGE ' + st.id + ' / 5';
  const nm = $('#in-name'); nm.textContent = st.name.toUpperCase(); nm.style.setProperty('--c', st.color);
  $('#in-blurb').textContent = st.blurb;
  $('#in-facts').innerHTML = '<span class="fact">' + st.bpm + ' BPM</span><span class="fact"><span class="st">' + '\u2605'.repeat(st.level) + '</span>' + '\u2606'.repeat(5 - st.level) + '</span><span class="fact">' + T.alive.length + ' DANCERS</span>';
  const ro = $('#in-roster'); ro.innerHTML = '';
  for (const id of T.alive) {
    const d = DMAP[id], el = document.createElement('div');
    el.className = 'rchip' + (d.player ? ' you' : ''); el.style.setProperty('--c', d.color);
    el.innerHTML = '<span></span><small>' + (d.player ? 'YOU' : 'RIVAL') + '</small>'; el.firstChild.textContent = d.name;
    ro.appendChild(el);
  }
  const rb = $('#in-rule');
  rb.className = 'rule-box' + (!st.eliminate ? ' warm' : st.id === 5 ? ' final' : '');
  rb.textContent = !st.eliminate ? 'WARM-UP ROUND \u2014 nobody goes home yet. Keep your hype up!'
    : st.id === 5 ? 'FINAL DUEL \u2014 beat ' + DMAP[T.alive.find((x) => x !== 'bot')].name + ' to take the crown!'
    : 'LOWEST SCORE IS ELIMINATED. Don\u2019t finish last!';
  const go = $('#in-go'), ld = $('#in-load');
  go.classList.add('disabled'); ld.className = 'load'; ld.textContent = 'Loading track\u2026';
  show('scr-intro');
  setTimeout(() => SFX.whistle(), 250);
  const myStage = idx;
  Music.load(st).then((buf) => {
    if (T.stage !== myStage || G.screen !== 'scr-intro') return;
    G.buf = buf;
    if (buf) { ld.className = 'load ok'; ld.textContent = '\u266a Track ready: ' + st.file; }
    else { ld.className = 'load warn'; ld.textContent = 'Track unavailable \u2014 using the backup beat'; }
    go.classList.remove('disabled');
  });
}
function beginStage() {
  startRun(T.stage, T.alive, G.buf || null);
  if (idxNext() !== null) Music.prefetch(STAGES[idxNext()]);
}
const idxNext = () => (T.stage + 1 < STAGES.length ? T.stage + 1 : null);
function finishStage() {
  R.done = true; showGameUI(false);
  SFX.finish(); banner('FINISH!', '#ffd84a', 2.2, 1.4);
  setTimeout(() => showStandings(false), 2600);
}
function failRun() {
  R.done = true; R.failed = true; showGameUI(false);
  Music.fadeNow(0.6); SFX.fail(); banner('HYPE LOST!', '#ff4655', 2.2, 1.3);
  setTimeout(() => {
    G.result = { stageIdx: R.stageIdx, place: R.roster.length, reason: 'hype', stats: statsOf(R.me) };
    showGameOver();
  }, 2400);
}
function statsOf(ds) {
  return { score: ds.score, maxCombo: ds.maxCombo, ...ds.cnt, acc: ds.judgedN ? ds.basePts / (ds.judgedN * 10) : 0 };
}
function showStandings() {
  const st = R.stage, ranking = standingsNow(), n = ranking.length;
  const out = st.eliminate ? ranking[n - 1].id : null, playerOut = out === 'bot';
  const myPlace = ranking.findIndex((x) => x.id === 'bot') + 1;
  G.result = { stageIdx: R.stageIdx, place: playerOut ? n : myPlace, out, playerOut, reason: 'score', stats: statsOf(R.me), ranking };
  if (!playerOut) { // bank stats
    const a = T.agg, m = R.me; a.score += m.score; a.maxCombo = Math.max(a.maxCombo, m.maxCombo);
    for (const k of ['PERFECT', 'GREAT', 'GOOD', 'MISS']) a[k] += m.cnt[k];
  }
  R.active = false;
  $('#st-title').textContent = st.id === 5 ? 'FINAL RESULT' : 'STAGE ' + st.id + ' RESULTS';
  const list = $('#st-list'); list.innerHTML = '';
  ranking.forEach((ds, i) => {
    const el = document.createElement('div');
    el.className = 'srow' + (ds.id === 'bot' ? ' me' : ''); el.style.setProperty('--c', ds.d.color);
    el.innerHTML = '<span class="rk">' + ordinal(i + 1) + '</span><span class="nm"></span><span class="sc">0</span><span class="stamp">' + (st.id === 5 ? 'RUNNER-UP' : 'ELIMINATED') + '</span>';
    el.querySelector('.nm').innerHTML = ''; el.querySelector('.nm').textContent = ds.d.name;
    const sm = document.createElement('small'); sm.textContent = (ds.id === 'bot' ? 'YOU \u00b7 ' : '') + 'max combo ' + ds.maxCombo; el.querySelector('.nm').appendChild(sm);
    list.appendChild(el); ds._el = el;
  });
  const msg = $('#st-msg'), btn = $('#st-next');
  msg.textContent = ''; msg.className = 'st-msg'; btn.classList.add('disabled'); btn.textContent = '\u2026';
  show('scr-standings');
  const reveal = (ds, i, delay) => setTimeout(() => {
    ds._el.classList.add('in'); SFX.tick(i);
    const sc = ds._el.querySelector('.sc'), t0 = performance.now();
    const tick = () => { const k = Math.min(1, (performance.now() - t0) / 500); sc.textContent = fmt(ds.score * k); if (k < 1) requestAnimationFrame(tick); };
    tick();
  }, delay);
  let delay = 300;
  const lastIdx = out ? n - 1 : n;
  for (let i = 0; i < lastIdx; i++) { reveal(ranking[i], n - 1 - i, delay); delay += 380; }
  if (out) {
    setTimeout(() => SFX.drumroll(1.3), delay);
    delay += 1400;
    reveal(ranking[n - 1], 0, delay);
    setTimeout(() => { ranking[n - 1]._el.classList.add('out'); SFX.sting(); }, delay + 450);
    delay += 1300;
  }
  setTimeout(() => {
    const name = out ? DMAP[out].name : '';
    btn.classList.remove('disabled');
    if (!st.eliminate) { msg.className = 'st-msg good'; msg.textContent = 'Warm-up done! Nobody goes home\u2026 yet. ' + (myPlace === 1 ? 'You topped the rooftop!' : 'You placed ' + ordinal(myPlace) + '.'); SFX.cheer(2, 0.7); btn.textContent = 'NEXT STAGE'; }
    else if (playerOut) { msg.className = 'st-msg bad'; msg.textContent = st.id === 5 ? 'So close! ' + ranking[0].d.name + ' takes the crown.' : 'Lowest score\u2026 Bot is eliminated!'; btn.textContent = 'SEE RESULTS'; }
    else if (st.id === 5) { msg.className = 'st-msg good'; msg.textContent = 'BOT WINS THE SUPREMO FINAL!'; SFX.cheer(3, 1); btn.textContent = 'CLAIM THE CROWN'; }
    else { msg.className = 'st-msg good'; msg.textContent = 'You\u2019re safe! ' + name + ' goes home.'; SFX.cheer(2.2, 0.8); btn.textContent = 'NEXT STAGE'; }
  }, delay);
}
function afterStandings() {
  const res = G.result;
  if (res.playerOut) return showGameOver();
  if (res.out) T.alive = T.alive.filter((id) => id !== res.out);
  if (STAGES[res.stageIdx].id === 5) return showChampion();
  showIntro(res.stageIdx + 1);
}
function statsHTML(list) { return list.map(([v, l]) => '<div class="stat"><b>' + v + '</b><span>' + l + '</span></div>').join(''); }
function showGameOver() {
  const res = G.result, st = STAGES[res.stageIdx], s = res.stats;
  R = null; Music.stop(); showGameUI(false);
  $('#ov-place').textContent = 'You finished ' + ordinal(res.place) + ' place';
  $('#ov-reason').textContent = res.reason === 'hype'
    ? 'The crowd lost the hype at ' + st.name + '. Keep hitting arrows to keep the meter up!'
    : 'Lowest score at ' + st.name + '. Retry the stage and outdance them!';
  $('#ov-stats').innerHTML = statsHTML([[fmt(s.score), 'SCORE'], [s.maxCombo, 'MAX COMBO'], [s.acc.toFixed(1) + '%', 'ACCURACY'], [s.PERFECT, 'PERFECT'], [s.GREAT + s.GOOD, 'GREAT+GOOD'], [s.MISS, 'MISS']]);
  show('scr-over'); SFX.sting();
  setTimeout(() => { if (G.screen === 'scr-over') MenuMusic.start(); }, 1600);
}
function showChampion() {
  R = null; Music.stop(); showGameUI(false); G.venue = 'final';
  const a = T.agg, n = a.PERFECT + a.GREAT + a.GOOD + a.MISS;
  const acc = n ? (a.PERFECT * 100 + a.GREAT * 70 + a.GOOD * 40) / n : 0;
  $('#ch-stats').innerHTML = statsHTML([[fmt(a.score), 'TOTAL SCORE'], [a.maxCombo, 'BEST COMBO'], [acc.toFixed(1) + '%', 'ACCURACY'], [a.PERFECT, 'PERFECT'], [a.GREAT + a.GOOD, 'GREAT+GOOD'], [a.MISS, 'MISS']]);
  show('scr-champ'); SFX.fanfare(); confettiStart();
  setTimeout(() => { if (G.screen === 'scr-champ') MenuMusic.start(); }, 6000);
}
function retryStage() { T.alive = [...T.rosterAtStart]; showIntro(T.stage); }
function pauseGame() {
  if (!R || !R.active || R.done || R.paused) return;
  R.frozenT = songNow(); R.paused = true; Music.stop();
  showGameUI(false); show('scr-pause');
}
function resumeGame() {
  if (!R || !R.paused) return;
  show(null); showGameUI(true);
  const lead = Math.max(1.2, 3 * R.beat), when = AU.t + 0.1 + lead;
  R.resumeAt = R.frozenT; R.songStartCtx = when - R.frozenT; R.paused = false;
  Music.start(R.stage, R.buf, R.frozenT, when);
  scheduleCountdown(when, lead / 3);
}
function restartStage() { Music.stop(); T.alive = [...T.rosterAtStart]; startRun(T.stage, T.alive, R ? R.buf : null); }
function quitToMenu() { goMenu(); }

// ---------- confetti ----------
const CF = { parts: [], on: false, until: 0 };
function confettiStart() { CF.on = true; CF.until = nowS() + 7; CF.parts = []; }
function confettiStop() { CF.on = false; CF.parts = []; const c = $('#fx').getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 1e5, 1e5); }
function drawConfetti() {
  if (!CF.on) return;
  const c = $('#fx').getContext('2d'), { W, H, dpr } = LAY;
  c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
  if (nowS() < CF.until) for (let i = 0; i < 4; i++) CF.parts.push({ x: Math.random() * W, y: -10, vx: (Math.random() - 0.5) * 60, vy: 80 + Math.random() * 120, r: Math.random() * 6, vr: (Math.random() - 0.5) * 8, c: ['#ffd84a', '#ff3fb4', '#2ee6ff', '#9dff3a', '#ffb21f', '#fff'][i + Math.floor(Math.random() * 3)], s: 5 + Math.random() * 6 });
  for (let i = CF.parts.length - 1; i >= 0; i--) {
    const p = CF.parts[i]; p.x += p.vx / 60 + Math.sin(p.y / 30) * 0.6; p.y += p.vy / 60; p.r += p.vr / 60;
    if (p.y > H + 20) { CF.parts.splice(i, 1); continue; }
    c.save(); c.translate(p.x, p.y); c.rotate(p.r); c.fillStyle = p.c; c.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2 * Math.abs(Math.cos(p.r * 2)) + 1); c.restore();
  }
  if (!CF.parts.length && nowS() > CF.until) confettiStop();
}

// ---------- input: buttons, keyboard, anti-zoom ----------
let pressedEl = null;
function act(name, el) {
  if (el && el.classList.contains('disabled')) { SFX.deny(); return; }
  switch (name) {
    case 'title':
      AU.unlock(); SFX.tap(); MenuMusic.start();
      if (DEBUG.stage) { newTournament(); const n = DEBUG.stage; const rv = DANCERS.filter((d) => !d.player).map((d) => d.id); T.alive = ['bot', ...rv.slice(rv.length - (n <= 2 ? 4 : 6 - n))]; showIntro(n - 1); }
      else show('scr-menu');
      break;
    case 'tournament': SFX.tap(); confettiStop(); newTournament(); break;
    case 'how': SFX.tap(); show('scr-how'); break;
    case 'options': SFX.tap(); refreshOpts(); show('scr-options'); break;
    case 'back': SFX.back(); show('scr-menu'); break;
    case 'opt': changeOpt(el.dataset.k, +el.dataset.d); break;
    case 'lineup-go': SFX.tap(); showIntro(0); break;
    case 'dance': SFX.tap(); beginStage(); break;
    case 'next': SFX.tap(); afterStandings(); break;
    case 'retry': SFX.tap(); MenuMusic.stop(0.3); retryStage(); break;
    case 'menu': SFX.back(); goMenu(); break;
    case 'pause': SFX.tap(); pauseGame(); break;
    case 'resume': SFX.tap(); resumeGame(); break;
    case 'restart': SFX.tap(); show(null); restartStage(); break;
    case 'quit': SFX.back(); quitToMenu(); break;
  }
}
function refreshOpts() {
  $('#ov-music').textContent = OPT.music; $('#ov-sfx').textContent = OPT.sfx;
  $('#ov-speed').textContent = 'x' + speedMult().toFixed(2);
  $('#ov-offset').textContent = (OPT.offset > 0 ? '+' : '') + OPT.offset + 'ms';
}
function changeOpt(k, d) {
  if (k === 'music') OPT.music = clamp(OPT.music + d, 0, 10);
  if (k === 'sfx') OPT.sfx = clamp(OPT.sfx + d, 0, 10);
  if (k === 'speed') OPT.speed = clamp(OPT.speed + d, 1, 7);
  if (k === 'offset') OPT.offset = clamp(OPT.offset + d * 10, -200, 300);
  saveOpts(); AU.applyVolumes(); refreshOpts();
  if (k === 'sfx') SFX.perfect(); else SFX.tick(d > 0 ? 3 : 0);
}
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('[data-act]');
  if (b) { b.classList.add('pressed'); pressedEl = b; }
});
document.addEventListener('pointerup', (e) => {
  AU.unlock();
  const b = e.target.closest('[data-act]');
  if (pressedEl) pressedEl.classList.remove('pressed');
  if (b && b === pressedEl) act(b.dataset.act, b);
  pressedEl = null;
});
document.addEventListener('pointercancel', () => { if (pressedEl) pressedEl.classList.remove('pressed'); pressedEl = null; });
cv.addEventListener('pointerup', (e) => e.preventDefault());
// block double-tap zoom, pinch zoom and scrolling everywhere (except scrollable panels)
document.addEventListener('touchstart', (e) => { if (!e.target.closest('.scroll')) e.preventDefault(); }, { passive: false });
document.addEventListener('touchmove', (e) => { if (!e.target.closest('.scroll')) e.preventDefault(); }, { passive: false });
let lastTouchEnd = 0;
document.addEventListener('touchend', (e) => {
  AU.unlock();
  const n = Date.now(); if (n - lastTouchEnd < 350) e.preventDefault(); lastTouchEnd = n;
}, { passive: false });
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
document.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => {
  AU.unlock();
  const lane = KEYMAP[e.key];
  if (lane != null && R && R.active && !R.paused) { e.preventDefault(); if (!e.repeat) press(lane, e.timeStamp); return; }
  if (e.key === 'Escape' || e.key === 'p') {
    if (R && R.active && !R.done && !R.paused) { SFX.tap(); pauseGame(); }
    else if (G.screen === 'scr-pause') { SFX.tap(); resumeGame(); }
    else if (G.screen === 'scr-how' || G.screen === 'scr-options') { SFX.back(); show('scr-menu'); }
    return;
  }
  if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
    const scr = G.screen && document.getElementById(G.screen); if (!scr) return;
    const b = scr.dataset.act ? scr : scr.querySelector('.btn.primary') || scr.querySelector('.btn');
    if (b) { e.preventDefault(); act(b.dataset.act, b); }
  }
});
document.addEventListener('visibilitychange', () => { if (document.hidden && R && R.active && !R.done) pauseGame(); });

// ---------- main loop & boot ----------
function frame() {
  requestAnimationFrame(frame);
  if (AU.ctx) Clock.sample();
  let st = null, beatF;
  if (R && R.active) {
    st = songNow(); update(st);
    beatF = (st - R.stage.offset) / R.beat;
  } else beatF = nowS() * 2;
  render(st, beatF);
  drawConfetti();
}
addEventListener('resize', layout);
layout();
requestAnimationFrame(frame);
window.__PS = { get R() { return R; }, get T() { return T; }, G, STAGES, buildChart, AU, Music, songNow };
