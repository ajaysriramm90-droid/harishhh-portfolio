import { rig } from './rig';
import { GATE } from './scenes';

/**
 * Sound, synthesised on the spot. Off until someone turns it on. A low machine hum follows the light, air rushes
 * with scroll speed, gates thump as you pass, and small ticks answer the interface.
 */
export class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private air!: { f: BiquadFilterNode; g: GainNode };
  private hum!: { g: GainNode; f: BiquadFilterNode; osc: OscillatorNode[] };
  private lastT = 0;
  on = false;

  async set(on: boolean) {
    this.on = on;
    if (on && !this.ctx) this.build();
    const c = this.ctx;
    if (!c) return;
    if (on) await c.resume();
    this.out.gain.cancelScheduledValues(c.currentTime);
    this.out.gain.setTargetAtTime(on ? 0.5 : 0, c.currentTime, on ? 0.6 : 0.12);
    if (!on) setTimeout(() => !this.on && c.suspend(), 700);
  }

  private build() {
    const c = (this.ctx = new AudioContext());
    this.out = c.createGain();
    this.out.gain.value = 0;
    const limit = c.createDynamicsCompressor();
    this.out.connect(limit).connect(c.destination);

    // machine hum: a fifth, slightly out of tune with itself
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 180;
    const g = c.createGain();
    g.gain.value = 0.16;
    f.connect(g).connect(this.out);
    const osc = [55, 55.4, 82.6, 110.3].map((hz, i) => {
      const o = c.createOscillator();
      o.type = i === 3 ? 'triangle' : 'sawtooth';
      o.frequency.value = hz;
      const v = c.createGain();
      v.gain.value = i === 3 ? 0.35 : 0.22;
      o.connect(v).connect(f);
      o.start();
      return o;
    });
    this.hum = { g, f, osc };

    // air: looped noise through a band that opens with speed
    const len = c.sampleRate * 3;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) d[i] = b = b * 0.82 + (Math.random() * 2 - 1) * 0.18;
    const n = c.createBufferSource();
    n.buffer = buf;
    n.loop = true;
    const af = c.createBiquadFilter();
    af.type = 'bandpass';
    af.Q.value = 0.8;
    const ag = c.createGain();
    ag.gain.value = 0;
    n.connect(af).connect(ag).connect(this.out);
    n.start();
    this.air = { f: af, g: ag };
  }

  /** Called every frame. */
  follow() {
    const c = this.ctx;
    if (!c || !this.on) return;
    const v = Math.abs(rig.v), t = c.currentTime;
    this.air.g.gain.setTargetAtTime(v ** 1.5 * 1.3, t, 0.08);
    this.air.f.frequency.setTargetAtTime(260 + v * 2100, t, 0.1);
    this.hum.f.frequency.setTargetAtTime(150 + v * 520 + rig.dive * 120, t, 0.2);
    for (const g of GATE) if ((this.lastT - g.pass) * (rig.T - g.pass) < 0) this.thump(46, 0.9, 0.7);
    if ((this.lastT - 11.44) * (rig.T - 11.44) < 0) this.thump(34, 1.6, 1);
    this.lastT = rig.T;
  }

  private thump(hz: number, len: number, power: number) {
    const c = this.ctx!;
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime;
    o.frequency.setValueAtTime(hz * 3.4, t);
    o.frequency.exponentialRampToValueAtTime(hz, t + 0.16);
    g.gain.setValueAtTime(power, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + len);
  }

  tick(high = false) {
    const c = this.ctx;
    if (!c || !this.on) return;
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime;
    o.type = 'triangle';
    o.frequency.setValueAtTime(high ? 1760 : 1180, t);
    o.frequency.exponentialRampToValueAtTime(high ? 2600 : 820, t + 0.05);
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.09);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + 0.1);
  }
}

export const sound = new Sound();
