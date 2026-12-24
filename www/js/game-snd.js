// Synthesised game sounds (no files) and vibration, shared by Bubble Pop and Jump Mates.
import { store } from './store.js';
import { native } from './native.js';

let ac = null;
function audio() { if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } } if (ac.state === 'suspended') ac.resume(); return ac; }
const on = () => store.settings.sound;
function tone(f, d, { type = 'sine', vol = 0.1, delay = 0, to = null, attack = 0.005 } = {}) {
  const c = audio(); if (!c) return;
  const t = c.currentTime + delay, o = c.createOscillator(), gn = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d);
  gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(vol, t + attack); gn.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(gn).connect(c.destination); o.start(t); o.stop(t + d + 0.03);
}
function noise(d, { vol = 0.2, delay = 0, lp = 2000, hp = 100, sweep = null } = {}) {
  const c = audio(); if (!c) return;
  const t = c.currentTime + delay, len = Math.ceil(c.sampleRate * d), buf = c.createBuffer(1, len, c.sampleRate), data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource(); src.buffer = buf;
  const f1 = c.createBiquadFilter(); f1.type = 'lowpass'; f1.frequency.setValueAtTime(lp, t); if (sweep) f1.frequency.exponentialRampToValueAtTime(sweep, t + d);
  const f2 = c.createBiquadFilter(); f2.type = 'highpass'; f2.frequency.value = hp;
  const gn = c.createGain(); gn.gain.setValueAtTime(vol, t); gn.gain.exponentialRampToValueAtTime(0.0001, t + d);
  src.connect(f1).connect(f2).connect(gn).connect(c.destination); src.start(t); src.stop(t + d + 0.02);
}
export const snd = {
  whack(power = 1) { if (!on()) return; noise(0.12, { vol: 0.35 * power + 0.1, lp: 3500 }); tone(180, 0.18, { type: 'triangle', vol: 0.2, to: 70 }); },
  swoosh() { if (on()) noise(0.25, { vol: 0.12, lp: 600, sweep: 3000, hp: 300 }); },
  thud() { if (!on()) return; tone(110, 0.2, { type: 'sine', vol: 0.25, to: 50 }); noise(0.08, { vol: 0.12, lp: 800 }); },
  crunch() { if (on()) noise(0.18, { vol: 0.18, lp: 1600, hp: 400 }); },
  splash() { if (on()) noise(0.5, { vol: 0.25, lp: 2500, sweep: 400, hp: 200 }); },
  boing(p = 1) { if (on()) tone(220 * p, 0.3, { type: 'triangle', vol: 0.14, to: 520 * p }); },
  squawk() { if (!on()) return; tone(900, 0.08, { type: 'sawtooth', vol: 0.05, to: 600 }); tone(1100, 0.1, { type: 'sawtooth', vol: 0.05, to: 700, delay: 0.09 }); },
  pop() { if (on()) tone(600, 0.08, { type: 'sine', vol: 0.12, to: 1200 }); },
  tick() { if (on()) tone(1500, 0.03, { vol: 0.04 }); },
  flap() { if (on()) noise(0.12, { vol: 0.12, lp: 900, hp: 150 }); },
  spit() { if (!on()) return; noise(0.1, { vol: 0.16, lp: 2500, hp: 800 }); tone(300, 0.08, { type: 'square', vol: 0.03, to: 150 }); },
  cheer() { if (!on()) return; for (let i = 0; i < 6; i++) noise(0.5, { vol: 0.05, lp: 3000 - i * 200, hp: 500, delay: i * 0.05 }); [523, 659, 784].forEach((f, i) => tone(f, 0.25, { type: 'triangle', vol: 0.07, delay: 0.1 + i * 0.08 })); },
  fail() { if (on()) [330, 262, 196].forEach((f, i) => tone(f, 0.22, { type: 'triangle', vol: 0.08, delay: i * 0.12 })); },
  ding(i = 0) { if (on()) tone(784 * Math.pow(1.06, i), 0.18, { type: 'triangle', vol: 0.08 }); },
  wind(d = 1) { if (on()) noise(d, { vol: 0.06, lp: 500, hp: 100 }); },
};
export function buzz(p = 15) { if (store.settings.vibrate) native.vibrate(p); }
