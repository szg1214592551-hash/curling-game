// audio.js: every sound is synthesized with WebAudio — no audio files.
// A low ice rumble while a stone slides, granite clacks on contact, brush
// swishes while sweeping, and small musical cues for scores and the result.

'use strict';

const SND = {
  ctx: null, master: null,
  slideGain: null, slideFilter: null,
  sweepGain: null,
  ready: false,
};

// Browsers only allow audio after a user gesture; call on first input.
function initAudio() {
  if (SND.ready) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  const ctx = new AC();
  SND.ctx = ctx;
  SND.master = ctx.createGain();
  SND.master.gain.value = G.muted ? 0 : 0.9;
  SND.master.connect(ctx.destination);

  // Shared looping noise buffer for rumble / swish / crowd.
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  SND.noise = buf;

  // Sliding stone: brown-ish rumble through a lowpass, gain follows speed.
  const slideSrc = ctx.createBufferSource();
  slideSrc.buffer = buf; slideSrc.loop = true;
  SND.slideFilter = ctx.createBiquadFilter();
  SND.slideFilter.type = 'lowpass'; SND.slideFilter.frequency.value = 320;
  SND.slideGain = ctx.createGain(); SND.slideGain.gain.value = 0;
  slideSrc.connect(SND.slideFilter).connect(SND.slideGain).connect(SND.master);
  slideSrc.start();

  // Brush: band-passed noise, gain while sweeping.
  const sweepSrc = ctx.createBufferSource();
  sweepSrc.buffer = buf; sweepSrc.loop = true; sweepSrc.playbackRate.value = 1.7;
  const sweepFilter = ctx.createBiquadFilter();
  sweepFilter.type = 'bandpass'; sweepFilter.frequency.value = 2400; sweepFilter.Q.value = 0.8;
  SND.sweepGain = ctx.createGain(); SND.sweepGain.gain.value = 0;
  sweepSrc.connect(sweepFilter).connect(SND.sweepGain).connect(SND.master);
  sweepSrc.start();

  SND.ready = true;
}

function setMuted(muted) {
  G.muted = muted;
  if (SND.ready) SND.master.gain.setTargetAtTime(muted ? 0 : 0.9, SND.ctx.currentTime, 0.05);
}

// Called every frame with the fastest stone speed and sweep intensity.
function updateLoops(maxStoneSpeed, sweepIntensity) {
  if (!SND.ready) return;
  const t = SND.ctx.currentTime;
  const slideLevel = clamp(maxStoneSpeed / 700, 0, 1) * 0.20;
  SND.slideGain.gain.setTargetAtTime(slideLevel, t, 0.08);
  SND.slideFilter.frequency.setTargetAtTime(240 + maxStoneSpeed * 0.9, t, 0.1);
  SND.sweepGain.gain.setTargetAtTime(clamp(sweepIntensity, 0, 1) * 0.13, t, 0.06);
}

function noiseBurst({ dur = 0.08, freq = 1800, q = 1, gain = 0.3, type = 'bandpass' }) {
  if (!SND.ready) return;
  const ctx = SND.ctx, t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = SND.noise;
  src.playbackRate.value = 0.9 + Math.random() * 0.2;
  const filter = ctx.createBiquadFilter();
  filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter).connect(g).connect(SND.master);
  src.start(t, Math.random() * 1.5);
  src.stop(t + dur + 0.02);
}

function tone({ freq = 440, dur = 0.18, gain = 0.16, type = 'sine', delay = 0, slideTo = null }) {
  if (!SND.ready) return;
  const ctx = SND.ctx, t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  osc.type = type; osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(SND.master);
  osc.start(t); osc.stop(t + dur + 0.02);
}

// Granite on granite: a hard click plus a short resonant ping.
function sndClack(strength) {
  const v = clamp(strength / 420, 0.08, 1);
  noiseBurst({ dur: 0.055, freq: 2900, q: 2.2, gain: 0.42 * v });
  tone({ freq: 1750 + Math.random() * 250, dur: 0.09, gain: 0.10 * v, type: 'triangle' });
  tone({ freq: 390, dur: 0.07, gain: 0.14 * v, type: 'sine' });
}

function sndRelease() { noiseBurst({ dur: 0.22, freq: 700, q: 0.7, gain: 0.10, type: 'lowpass' }); }
function sndClick() { tone({ freq: 660, dur: 0.06, gain: 0.08, type: 'triangle' }); }
function sndChargeTick(power) { tone({ freq: 300 + power * 6, dur: 0.04, gain: 0.035, type: 'square' }); }
function sndHog() { tone({ freq: 220, dur: 0.22, gain: 0.12, type: 'sawtooth', slideTo: 160 }); }

// A soft crowd swell for a big takeout or a score.
function sndCrowd(big) {
  if (!SND.ready) return;
  const ctx = SND.ctx, t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = SND.noise; src.loop = true; src.playbackRate.value = 0.6;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass'; filter.frequency.value = 900; filter.Q.value = 0.5;
  const g = ctx.createGain();
  const peak = big ? 0.16 : 0.08;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + 0.25);
  g.gain.exponentialRampToValueAtTime(0.0001, t + (big ? 1.6 : 0.9));
  src.connect(filter).connect(g).connect(SND.master);
  src.start(t); src.stop(t + 1.8);
}

function sndScore(points) {
  const base = [523.25, 659.25, 783.99, 1046.5];
  for (let i = 0; i < Math.min(2 + points, 4); i++) {
    tone({ freq: base[i], dur: 0.34, gain: 0.13, type: 'triangle', delay: i * 0.11 });
  }
  sndCrowd(points >= 2);
}

function sndGameOver(won) {
  const notes = won ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
                    : [392, 349.23, 311.13, 261.63];
  notes.forEach((f, i) => tone({ freq: f, dur: 0.42, gain: 0.14, type: 'triangle', delay: i * 0.16 }));
  if (won) sndCrowd(true);
}
