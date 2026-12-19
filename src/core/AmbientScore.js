/** Under a Copper Sky: original, sample-free 64 s ambient cue for solo expeditions. */
export const SCORE_LENGTH = 64;
const sections = [
  { chord: [50, 57, 60, 64], notes: [[2.0, 69], [4.9, 64]] },
  { chord: [46, 57, 62, 64], notes: [[3.4, 67]] },
  { chord: [45, 57, 60, 67], notes: [[1.4, 72], [4.7, 69]] },
  { chord: [48, 55, 62, 64], notes: [[3.1, 64]] },
  { chord: [43, 55, 58, 69], notes: [[2.4, 74], [4.8, 69]] },
  { chord: [53, 57, 64, 69], notes: [[3.6, 72]] },
  { chord: [46, 53, 57, 62], notes: [[1.9, 69], [5.0, 65]] },
  { chord: [45, 52, 57, 62], notes: [[3.3, 64]] },
];
const pan = [0, -.48, .43, -.18];
const volume = [.063, .038, .031, .027];
export const SCORE_EVENTS = sections.flatMap(({ chord, notes }, i) => [
  ...chord.map((midi, n) => ({ at: i * 8 + n * .13, midi, span: 10.35 - n * .13, peak: volume[n], pan: pan[n], kind: n > 1 ? 'haze' : 'pad' })),
  ...notes.map(([beat, midi], n) => ({ at: i * 8 + beat, midi, span: 3.5, peak: .031, pan: (i + n) % 2 ? -.48 : .48, kind: 'glass' })),
]);
const hz = midi => 440 * 2 ** ((midi - 69) / 12);

export function scoreMix(ctx, target) {
  const gain = ctx.createGain();
  const floor = ctx.createBiquadFilter();
  floor.type = 'highpass'; floor.frequency.value = 75; floor.Q.value = .55;
  const air = ctx.createBiquadFilter();
  air.type = 'lowpass'; air.frequency.value = 1450; air.Q.value = .65;
  gain.connect(floor); floor.connect(air); air.connect(target);
  return gain;
}

/** One quiet voice; Web Audio schedules ramps against its own device clock. */
export function scoreVoice(ctx, target, note, at, span = note.span, onEnd = () => {}) {
  const clock = Math.max(at, ctx.currentTime);
  const osc = ctx.createOscillator(), env = ctx.createGain();
  const balance = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
  osc.type = note.kind === 'haze' ? 'triangle' : 'sine';
  osc.frequency.value = hz(note.midi);
  osc.detune.value = note.kind === 'haze' ? 4 * Math.sign(note.pan) : 0;
  if (balance) {balance.pan.value = note.pan;env.connect(balance);balance.connect(target);} else env.connect(target);
  osc.connect(env);
  const glass = note.kind === 'glass';
  const attack = Math.min(glass ? .17 : 2.0, span * .35);
  const tail = Math.max(attack + .02, glass ? span * .5 : span - 3.2);
  env.gain.setValueAtTime(.00001, clock);
  env.gain.linearRampToValueAtTime(note.peak, clock + attack);
  env.gain.exponentialRampToValueAtTime(note.peak * (glass ? .20 : .78), clock + Math.min(tail, span * .85));
  env.gain.exponentialRampToValueAtTime(.00001, clock + span);
  const cleanup = () => {osc.disconnect();env.disconnect();balance?.disconnect();onEnd(osc);};
  osc.onended = cleanup;
  osc.start(clock);
  osc.stop(clock + span + .03);
  return osc;
}

export class AmbientScore {
  constructor(ctx, master) {
    this.ctx = ctx;
    this.output = scoreMix(ctx, master);
    this.output.gain.value = 0;
    this.active = false; this.danger = false; this.quietUntil = 0;
    this.phase = 0; this.origin = 0; this.next = 0;
    this.voices = new Set();
  }

  _level() {
    const now = this.ctx.currentTime;
    const level = !this.active || this.danger ? 0 : this.quietUntil > now ? .045 : .205;
    const parameter = this.output.gain;
    if (typeof parameter.cancelAndHoldAtTime === 'function') parameter.cancelAndHoldAtTime(now);
    else {parameter.cancelScheduledValues(now);parameter.setValueAtTime(parameter.value,now);}
    if (this.danger) parameter.linearRampToValueAtTime(0, now + .025);
    else parameter.setTargetAtTime(level, now, level > .1 ? .55 : .065);
  }

  setPlaying(active) {
    if (active === this.active) return;
    const now = this.ctx.currentTime;
    if (!active) {
      this.phase = ((Math.max(0, now - this.origin) % SCORE_LENGTH) + SCORE_LENGTH) % SCORE_LENGTH;
      this.active = false;
      this._level();
      for (const voice of this.voices) {
        try {voice.stop(now + .28);} catch { /* It already ended. */ }
      }
      this.voices.clear();
      return;
    }
    this.active = true;
    this.origin = now + .12 - this.phase;
    this.next = SCORE_EVENTS.findIndex(note => note.at >= this.phase);
    if (this.next < 0) this.next = SCORE_EVENTS.length;
    this._level();
    // A resumed pad should sound immediately rather than waiting for the next chord.
    if (this.phase > .3) for (const note of SCORE_EVENTS) {
      const age = (this.phase - note.at + SCORE_LENGTH) % SCORE_LENGTH;
      if (age > 0 && note.kind !== 'glass' && note.span - age > .7) this._voice(note, now + .12, note.span - age);
    }
    this.update();
  }

  dispose() {
    this.active = false;
    for (const voice of this.voices) {try {voice.stop();} catch {}}
    this.voices.clear();
    this.output.disconnect();
  }

  setDanger(value) {
    if (value === this.danger) return;
    this.danger = value;
    this._level();
  }

  duck(seconds) {
    this.quietUntil = Math.max(this.quietUntil, this.ctx.currentTime + seconds);
    this._level();
  }

  _voice(note, at, span) {
    if (this.voices.size >= 20) return;
    const voice = scoreVoice(this.ctx, this.output, note, at, span, ended => this.voices.delete(ended));
    this.voices.add(voice);
  }

  update() {
    if (!this.active) return;
    const now = this.ctx.currentTime;
    if (this.quietUntil && this.quietUntil <= now) {this.quietUntil = 0;this._level();}
    // Drop notes missed in a suspended tab rather than launching a stack on return.
    const lap = Math.max(0, Math.floor((now - this.origin) / SCORE_LENGTH));
    this.next = Math.max(this.next, lap * SCORE_EVENTS.length - SCORE_EVENTS.length);
    for (let i = 0; i < SCORE_EVENTS.length; i++) {
      const note = SCORE_EVENTS[this.next % SCORE_EVENTS.length];
      const at = this.origin + Math.floor(this.next / SCORE_EVENTS.length) * SCORE_LENGTH + note.at;
      if (at > now + .38) break;
      this.next++;
      if (at >= now - .09) this._voice(note, Math.max(now + .004, at));
    }
  }
}
