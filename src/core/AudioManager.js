import { AmbientScore } from './AmbientScore.js';

/**
 * Procedural sound using only the Web Audio API. No audio files are shipped.
 * The AudioContext is created on the first user gesture (unlock()).
 */
const KIND_PITCH = {
  iron: 1.0,
  titanium: 0.86,
  silicon: 1.14,
  ice: 1.28,
  cobalt: 0.78,
  magnesium: 1.06,
};

export class AudioManager {
  constructor(bus) {
    this.bus = bus;
    this.priority = 5;
    this.ctx = null;
    this.ready = false;
    this.muted = false;
    this.masterVolume = 0.7;
    this.terraform = 0;

    this.master = null;
    this.windGain = null;
    this.windFilter = null;
    this.noiseBuffer = null;

    this.miningChain = null;
    this.miningActive = false;
    this.lowOxygen = false;
    this._heartTimer = 0;
    this.score = null;
    this.gamePlaying = false;

    bus.on('ui:click', () => this.playUiClick());
    bus.on('audio:footstep', (payload) => this.playFootstep(payload));
    bus.on('audio:jump', () => this.playJump());
    bus.on('audio:land', (payload) => this.playLand(payload));
    bus.on('audio:collect', (payload) => this.playCollect(payload && payload.type));
    bus.on('audio:build', () => this.playBuild());
    bus.on('audio:deconstruct', () => this.playDeconstruct());
    bus.on('audio:craft', () => this.playCraft());
    bus.on('audio:use', () => this.playUse());
    bus.on('audio:stageup', () => this.playStageUp());
    bus.on('audio:denied', () => this.playDenied());
    bus.on('audio:mining', (payload) => this.setMining(Boolean(payload && payload.active), payload && payload.type));
    bus.on('stats:low', (low) => this.setLowOxygen(Boolean(low)));
    bus.on('settings:mute', (muted) => this.setMuted(muted));
    bus.on('terraform:change', (value) => this.setTerraform(value));
  }

  unlock() {
    if (this.ready) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.ready = true; // set before building so the wind applies the current terraform level
      this._buildGraph();
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    } catch {
      this.ready = false;
    }
  }

  _buildGraph() {
    const ctx = this.ctx;

    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.masterVolume;
    this.master.connect(ctx.destination);

    // Looping two-second noise buffer shared by wind and impact bursts.
    const sampleRate = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, sampleRate * 2, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;

    // Wind ambience: filtered noise + two slow LFOs for movement and gusts.
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 420;
    this.windFilter.Q.value = 0.6;

    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.065;

    source.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    source.start();

    const gustLfo = ctx.createOscillator();
    gustLfo.type = 'sine';
    gustLfo.frequency.value = 0.09;
    const gustDepth = ctx.createGain();
    gustDepth.gain.value = 0.024;
    gustLfo.connect(gustDepth);
    gustDepth.connect(this.windGain.gain);
    gustLfo.start();

    const sweepLfo = ctx.createOscillator();
    sweepLfo.type = 'sine';
    sweepLfo.frequency.value = 0.13;
    const sweepDepth = ctx.createGain();
    sweepDepth.gain.value = 120;
    sweepLfo.connect(sweepDepth);
    sweepDepth.connect(this.windFilter.frequency);
    sweepLfo.start();

    // Mining laser hum: sawtooth -> lowpass -> gain (starts silent).
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 68;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 300;
    filter.Q.value = 2;
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    osc.start();

    const wobble = ctx.createOscillator();
    wobble.type = 'sine';
    wobble.frequency.value = 7.5;
    const wobbleDepth = ctx.createGain();
    wobbleDepth.gain.value = 9;
    wobble.connect(wobbleDepth);
    wobbleDepth.connect(osc.frequency);
    wobble.start();

    this.miningChain = { osc, filter, gain };

    this._applyWindForTerraform(0.15);
    try {
      this.score = new AmbientScore(ctx, this.master);
      this.score.setDanger(this.lowOxygen);
      this.score.setPlaying(this.gamePlaying);
    } catch {
      this._dropScore(); // Music must never prevent existing ambience, cues or UI audio.
    }
  }

  _applyWindForTerraform(timeConstant) {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    const base = 0.07 * (1 - 0.55 * this.terraform);
    const cutoff = 440 - 140 * this.terraform;
    this.windGain.gain.setTargetAtTime(base, now, timeConstant);
    this.windFilter.frequency.setTargetAtTime(cutoff, now, timeConstant);
  }

  setTerraform(value) {
    this.terraform = Math.min(Math.max(Number(value) || 0, 0), 1);
    this._applyWindForTerraform(0.35);
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (!this.ready) return;
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.05);
  }

  setVolume(value) {
    this.masterVolume = Math.min(Math.max(Number(value) || 0, 0), 1);
    if (!this.ready) return;
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.05);
  }

  _dropScore() {
    try { this.score?.dispose(); } catch { /* The score is optional. */ }
    this.score = null;
  }

  _score(method, value) {
    try { this.score?.[method](value); } catch { this._dropScore(); }
  }

  setGamePlaying(value) {
    this.gamePlaying = Boolean(value);
    this._score('setPlaying', this.gamePlaying);
  }

  /** Low oxygen / low health heartbeat driver. */
  update(dt) {
    this._score('update');
    if (!this.lowOxygen || !this.ready || this.muted) {
      this._heartTimer = 0;
      return;
    }
    this._heartTimer += dt;
    if (this._heartTimer >= 0.85) {
      this._heartTimer = 0;
      const beat = 0.2 + 0.1 * Math.min(1, (100 - this._lowLevel) / 30 || 0.5);
      this._tone(60, 40, 0.16, beat, 'sine');
      this._tone(52, 34, 0.14, beat * 0.7, 'sine', 0.19);
    }
  }

  setLowOxygen(flag) {
    this.lowOxygen = Boolean(flag);
    this._score('setDanger', this.lowOxygen);
    if (!this.lowOxygen) this._heartTimer = 0;
  }

  // ------------------------------------------------------------- voices ---

  _tone(freq, endFreq, duration, gain, type = 'sine', delay = 0) {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq && endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + duration);

    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(gain, t0 + Math.min(0.012, duration * 0.3));
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(env);
    env.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  }

  _noiseBurst(duration, gain, filterType, frequency, q = 0.7, delay = 0) {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = frequency;
    filter.Q.value = q;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    source.connect(filter);
    filter.connect(env);
    env.connect(this.master);
    source.start(t0, Math.random() * 1.5);
    source.stop(t0 + duration + 0.03);
  }

  playUiClick() {
    this._tone(880, 1320, 0.09, 0.07, 'sine');
    this._tone(1320, 1760, 0.08, 0.03, 'sine', 0.045);
  }

  playFootstep(payload) {
    const sprinting = Boolean(payload && payload.sprinting);
    const pitch = 170 + Math.random() * 60 + (sprinting ? 30 : 0);
    this._noiseBurst(sprinting ? 0.11 : 0.09, 0.12, 'lowpass', pitch, 0.8);
    this._tone(70, 46, 0.08, 0.05, 'sine');
  }

  playJump() {
    this._tone(180, 320, 0.14, 0.055, 'triangle');
  }

  playLand(payload) {
    const impact = payload && payload.impact ? payload.impact : 4;
    const strength = Math.min(1, 0.45 + impact / 16);
    this._noiseBurst(0.18, 0.2 * strength, 'lowpass', 150, 0.7);
    this._tone(64, 38, 0.16, 0.1 * strength, 'sine');
  }

  setMining(active, type) {
    this.miningActive = active;
    if (!this.ready || !this.miningChain) return;
    const now = this.ctx.currentTime;
    const { osc, filter, gain } = this.miningChain;
    const pitch = KIND_PITCH[type] || 1;
    osc.frequency.setTargetAtTime(68 * pitch, now, 0.05);
    filter.frequency.setTargetAtTime(320 * pitch, now, 0.08);
    gain.gain.setTargetAtTime(active ? 0.045 : 0.0001, now, active ? 0.03 : 0.06);
  }

  /** Short two-tone chime when a resource unit is collected. */
  playCollect(type) {
    const p = KIND_PITCH[type] || 1;
    this._tone(620 * p, 900 * p, 0.1, 0.07, 'triangle');
    this._tone(930 * p, 1240 * p, 0.14, 0.05, 'sine', 0.055);
  }

  playBuild() {
    this._noiseBurst(0.24, 0.24, 'lowpass', 190, 0.8);
    this._tone(86, 48, 0.24, 0.14, 'sine');
    this._tone(520, 780, 0.12, 0.045, 'triangle', 0.05);
  }

  playDeconstruct() {
    this._noiseBurst(0.2, 0.16, 'bandpass', 620, 1.2);
    this._tone(340, 140, 0.2, 0.06, 'triangle');
  }

  playCraft() {
    this._tone(520, 700, 0.09, 0.055, 'triangle');
    this._tone(700, 940, 0.1, 0.055, 'triangle', 0.08);
    this._tone(940, 1180, 0.14, 0.05, 'sine', 0.16);
  }

  playUse() {
    this._tone(420, 620, 0.12, 0.05, 'sine');
  }

  playStageUp() {
    this._score('duck', 1.3);
    const notes = [392, 494, 587, 784];
    for (let i = 0; i < notes.length; i++) {
      this._tone(notes[i], notes[i] * 1.5, 0.24, 0.06, 'triangle', i * 0.11);
    }
  }

  playDenied() {
    this._score('duck', .7);
    this._tone(230, 160, 0.16, 0.055, 'square');
  }
}
