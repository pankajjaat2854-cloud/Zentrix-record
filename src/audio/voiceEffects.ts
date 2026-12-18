export type VoiceEffectId =
  | 'normal'
  | 'deep-man'
  | 'child'
  | 'robot'
  | 'echo'
  | 'cave'
  | 'radio'
  | 'alien'
  | 'whisper'
  | 'monster'
  | 'chipmunk'
  | 'telephone';

export interface VoiceEffectPreset {
  id: VoiceEffectId;
  name: string;
  subtitle: string;
}

export const VOICE_EFFECTS: VoiceEffectPreset[] = [
  { id: 'normal', name: 'Normal', subtitle: 'Clean studio voice' },
  { id: 'deep-man', name: 'Deep Man', subtitle: 'Low baritone pitch' },
  { id: 'child', name: 'Child', subtitle: 'Bright higher pitch' },
  { id: 'robot', name: 'Robot', subtitle: 'Metallic modulation' },
  { id: 'echo', name: 'Echo', subtitle: 'Slapback delay' },
  { id: 'cave', name: 'Cave', subtitle: 'Deep cavern reverb' },
  { id: 'radio', name: 'Radio', subtitle: 'Vintage AM broadcast' },
  { id: 'alien', name: 'Alien', subtitle: 'Warped sci-fi phase' },
  { id: 'whisper', name: 'Whisper', subtitle: 'Breathy hush filter' },
  { id: 'monster', name: 'Monster', subtitle: 'Heavy growl bass' },
  { id: 'chipmunk', name: 'Chipmunk', subtitle: 'Fast high pitch' },
  { id: 'telephone', name: 'Telephone', subtitle: 'Narrowband line' },
];

const WORKLET_CODE = `
class PitchShifterProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'pitchRatio', defaultValue: 1.0, minValue: 0.4, maxValue: 2.5, automationRate: 'k-rate' }
    ];
  }

  constructor() {
    super();
    this.bufferSize = 8192;
    this.buffer = new Float32Array(this.bufferSize);
    this.writeIndex = 0;
    this.windowSize = 2048;
    this.phase = 0;
  }

  readInterpolated(pos) {
    const N = this.bufferSize;
    let p = pos % N;
    if (p < 0) p += N;
    const i0 = Math.floor(p);
    const i1 = (i0 + 1) % N;
    const frac = p - i0;
    return this.buffer[i0] * (1 - frac) + this.buffer[i1] * frac;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || !input[0] || !output || !output[0]) return true;

    const inCh = input[0];
    const outCh = output[0];
    const ratio = parameters.pitchRatio[0] ?? 1.0;
    const N = this.bufferSize;
    const W = this.windowSize;
    const step = (1 - ratio) / W;

    for (let i = 0; i < inCh.length; i++) {
      this.buffer[this.writeIndex] = inCh[i];

      if (Math.abs(ratio - 1.0) < 0.005) {
        outCh[i] = inCh[i];
        this.writeIndex = (this.writeIndex + 1) % N;
        continue;
      }

      this.phase = (this.phase + step) % 1;
      if (this.phase < 0) this.phase += 1;

      const phase1 = this.phase;
      const phase2 = (this.phase + 0.5) % 1;

      const delay1 = phase1 * W + 16;
      const delay2 = phase2 * W + 16;

      const gain1 = 0.5 * (1 - Math.cos(2 * Math.PI * phase1));
      const gain2 = 0.5 * (1 - Math.cos(2 * Math.PI * phase2));

      const s1 = this.readInterpolated(this.writeIndex - delay1);
      const s2 = this.readInterpolated(this.writeIndex - delay2);

      outCh[i] = s1 * gain1 + s2 * gain2;
      this.writeIndex = (this.writeIndex + 1) % N;
    }

    for (let c = 1; c < output.length; c++) {
      output[c].set(outCh);
    }
    return true;
  }
}

class WhisperProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.env = 0;
    this.prevIn = 0;
    this.prevHp = 0;
  }

  process(inputs, outputs) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || !input[0] || !output || !output[0]) return true;

    const inCh = input[0];
    const outCh = output[0];

    for (let i = 0; i < inCh.length; i++) {
      const x = inCh[i];
      const absX = Math.abs(x);
      // Fast attack, smooth release envelope
      if (absX > this.env) {
        this.env = this.env * 0.85 + absX * 0.15;
      } else {
        this.env = this.env * 0.996 + absX * 0.004;
      }

      // Simple 1-pole high-pass to strip voiced fundamental
      const hp = 0.92 * (this.prevHp + x - this.prevIn);
      this.prevIn = x;
      this.prevHp = hp;

      // Breath noise modulated by speech envelope (noise-gated below threshold)
      const gate = this.env > 0.006 ? this.env : 0;
      const white = Math.random() * 2 - 1;
      const breath = white * gate * 1.9;

      outCh[i] = Math.max(-1, Math.min(1, breath + hp * 0.55));
    }

    for (let c = 1; c < output.length; c++) {
      output[c].set(outCh);
    }
    return true;
  }
}

registerProcessor('pitch-shifter-processor', PitchShifterProcessor);
registerProcessor('whisper-processor', WhisperProcessor);
`;

const workletReadyContexts = new WeakSet<AudioContext>();

async function ensureWorkletsLoaded(ctx: AudioContext): Promise<boolean> {
  if (!ctx.audioWorklet) return false;
  if (workletReadyContexts.has(ctx)) return true;

  const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' });
  const url = URL.createObjectURL(blob);
  try {
    await ctx.audioWorklet.addModule(url);
    workletReadyContexts.add(ctx);
    return true;
  } catch {
    return false;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function makeTanhCurve(drive: number, samples = 2048): Float32Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT);
  const curve = new Float32Array(buffer);
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(drive * x) / norm;
  }
  return curve;
}

function createCaveImpulseResponse(ctx: AudioContext, duration = 2.3): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * duration);
  const impulse = ctx.createBuffer(2, length, rate);

  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const decay = Math.pow(1 - t, 2.75);
      // Early reflection taps in the first 90ms
      const earlyBoost =
        i === Math.floor(0.018 * rate) ||
        i === Math.floor(0.037 * rate) ||
        i === Math.floor(0.064 * rate)
          ? 0.9
          : 1;
      const white = (Math.random() * 2 - 1) * decay * earlyBoost;
      // Gentle low-pass damping for natural rock/cavern absorption
      lp = lp * 0.55 + white * 0.45;
      data[i] = lp;
    }
  }
  return impulse;
}

export interface VoicePipeline {
  outputStream: MediaStream;
  analyser: AnalyserNode;
  cleanup: () => void;
}

export async function createVoicePipeline(
  ctx: AudioContext,
  micStream: MediaStream,
  effectId: VoiceEffectId,
  systemStream?: MediaStream | null
): Promise<VoicePipeline> {
  if (ctx.state === 'suspended') {
    await ctx.resume();
  }

  const workletAvailable = await ensureWorkletsLoaded(ctx);
  const disposableNodes: AudioNode[] = [];
  const oscillators: OscillatorNode[] = [];

  const trackNode = <T extends AudioNode>(node: T): T => {
    disposableNodes.push(node);
    return node;
  };

  const trackOsc = (osc: OscillatorNode): OscillatorNode => {
    oscillators.push(osc);
    disposableNodes.push(osc);
    return osc;
  };

  const micSource = trackNode(ctx.createMediaStreamSource(micStream));

  // Input conditioning: remove sub-60Hz rumble and balance mic dynamics
  const inputHp = trackNode(ctx.createBiquadFilter());
  inputHp.type = 'highpass';
  inputHp.frequency.value = 75;

  const preComp = trackNode(ctx.createDynamicsCompressor());
  preComp.threshold.value = -24;
  preComp.knee.value = 18;
  preComp.ratio.value = 3;
  preComp.attack.value = 0.005;
  preComp.release.value = 0.15;

  micSource.connect(inputHp);
  inputHp.connect(preComp);

  // Master output bus with safety limiter/compressor
  const masterGain = trackNode(ctx.createGain());
  masterGain.gain.value = 1.05;

  const masterComp = trackNode(ctx.createDynamicsCompressor());
  masterComp.threshold.value = -12;
  masterComp.knee.value = 12;
  masterComp.ratio.value = 5;
  masterComp.attack.value = 0.003;
  masterComp.release.value = 0.12;

  const analyser = trackNode(ctx.createAnalyser());
  analyser.fftSize = 256;
  analyser.smoothingTimeConstant = 0.78;

  const destination = trackNode(ctx.createMediaStreamDestination());

  masterGain.connect(masterComp);
  masterComp.connect(analyser);
  analyser.connect(destination);

  // Mix optional screen/system audio directly to master bus (without voice FX)
  if (systemStream && systemStream.getAudioTracks().length > 0) {
    const sysSource = trackNode(ctx.createMediaStreamSource(systemStream));
    const sysGain = trackNode(ctx.createGain());
    sysGain.gain.value = 0.85;
    sysSource.connect(sysGain);
    sysGain.connect(masterGain);
  }

  const buildPitchNode = (ratio: number): AudioNode | null => {
    if (!workletAvailable) return null;
    const node = trackNode(new AudioWorkletNode(ctx, 'pitch-shifter-processor'));
    const param = node.parameters.get('pitchRatio');
    if (param) {
      param.setValueAtTime(ratio, ctx.currentTime);
    }
    return node;
  };

  // Build specific Web Audio graph for each of the 12 presets
  switch (effectId) {
    case 'normal': {
      const presence = trackNode(ctx.createBiquadFilter());
      presence.type = 'peaking';
      presence.frequency.value = 2800;
      presence.gain.value = 2;
      presence.Q.value = 0.9;
      preComp.connect(presence);
      presence.connect(masterGain);
      break;
    }

    case 'deep-man': {
      const pitch = buildPitchNode(0.74);
      const lowBoost = trackNode(ctx.createBiquadFilter());
      lowBoost.type = 'lowshelf';
      lowBoost.frequency.value = 180;
      lowBoost.gain.value = 6.5;

      const warmth = trackNode(ctx.createBiquadFilter());
      warmth.type = 'lowpass';
      warmth.frequency.value = 4200;

      const gain = trackNode(ctx.createGain());
      gain.gain.value = 1.25;

      if (pitch) {
        preComp.connect(pitch);
        pitch.connect(lowBoost);
      } else {
        preComp.connect(lowBoost);
      }
      lowBoost.connect(warmth);
      warmth.connect(gain);
      gain.connect(masterGain);
      break;
    }

    case 'child': {
      const pitch = buildPitchNode(1.36);
      const hp = trackNode(ctx.createBiquadFilter());
      hp.type = 'highpass';
      hp.frequency.value = 150;

      const bright = trackNode(ctx.createBiquadFilter());
      bright.type = 'peaking';
      bright.frequency.value = 2900;
      bright.gain.value = 4.5;
      bright.Q.value = 1.0;

      const gain = trackNode(ctx.createGain());
      gain.gain.value = 1.15;

      if (pitch) {
        preComp.connect(pitch);
        pitch.connect(hp);
      } else {
        preComp.connect(hp);
      }
      hp.connect(bright);
      bright.connect(gain);
      gain.connect(masterGain);
      break;
    }

    case 'robot': {
      const bp = trackNode(ctx.createBiquadFilter());
      bp.type = 'bandpass';
      bp.frequency.value = 1100;
      bp.Q.value = 0.7;

      // Ring modulation carrier
      const ringGain = trackNode(ctx.createGain());
      ringGain.gain.value = 0.0;

      const carrier = trackOsc(ctx.createOscillator());
      carrier.type = 'sawtooth';
      carrier.frequency.value = 54;

      const carrierDepth = trackNode(ctx.createGain());
      carrierDepth.gain.value = 0.85;
      carrier.connect(carrierDepth);
      carrierDepth.connect(ringGain.gain);
      carrier.start();

      // Short metallic comb resonance
      const combDelay = trackNode(ctx.createDelay(0.1));
      combDelay.delayTime.value = 0.013;
      const combFb = trackNode(ctx.createGain());
      combFb.gain.value = 0.55;

      const outGain = trackNode(ctx.createGain());
      outGain.gain.value = 1.65;

      preComp.connect(bp);
      bp.connect(ringGain);
      ringGain.connect(combDelay);
      combDelay.connect(combFb);
      combFb.connect(combDelay);

      ringGain.connect(outGain);
      combDelay.connect(outGain);
      outGain.connect(masterGain);
      break;
    }

    case 'echo': {
      const dry = trackNode(ctx.createGain());
      dry.gain.value = 0.95;

      const delay = trackNode(ctx.createDelay(1.0));
      delay.delayTime.value = 0.27;

      const fb = trackNode(ctx.createGain());
      fb.gain.value = 0.46;

      const damp = trackNode(ctx.createBiquadFilter());
      damp.type = 'lowpass';
      damp.frequency.value = 2800;

      const wet = trackNode(ctx.createGain());
      wet.gain.value = 0.62;

      preComp.connect(dry);
      dry.connect(masterGain);

      preComp.connect(delay);
      delay.connect(damp);
      damp.connect(fb);
      fb.connect(delay);
      damp.connect(wet);
      wet.connect(masterGain);
      break;
    }

    case 'cave': {
      const dry = trackNode(ctx.createGain());
      dry.gain.value = 0.72;

      const preDelay = trackNode(ctx.createDelay(0.2));
      preDelay.delayTime.value = 0.035;

      const convolver = trackNode(ctx.createConvolver());
      convolver.buffer = createCaveImpulseResponse(ctx, 2.35);

      const caveEq = trackNode(ctx.createBiquadFilter());
      caveEq.type = 'lowshelf';
      caveEq.frequency.value = 240;
      caveEq.gain.value = 4;

      const wet = trackNode(ctx.createGain());
      wet.gain.value = 0.92;

      preComp.connect(dry);
      dry.connect(masterGain);

      preComp.connect(preDelay);
      preDelay.connect(convolver);
      convolver.connect(caveEq);
      caveEq.connect(wet);
      wet.connect(masterGain);
      break;
    }

    case 'radio': {
      const hp = trackNode(ctx.createBiquadFilter());
      hp.type = 'highpass';
      hp.frequency.value = 430;
      hp.Q.value = 1.1;

      const lp = trackNode(ctx.createBiquadFilter());
      lp.type = 'lowpass';
      lp.frequency.value = 2500;
      lp.Q.value = 1.1;

      const shaper = trackNode(ctx.createWaveShaper());
      shaper.curve = makeTanhCurve(3.4);
      shaper.oversample = '2x';

      const midBoost = trackNode(ctx.createBiquadFilter());
      midBoost.type = 'peaking';
      midBoost.frequency.value = 1350;
      midBoost.gain.value = 4.5;
      midBoost.Q.value = 1.2;

      const gain = trackNode(ctx.createGain());
      gain.gain.value = 1.25;

      preComp.connect(hp);
      hp.connect(lp);
      lp.connect(shaper);
      shaper.connect(midBoost);
      midBoost.connect(gain);
      gain.connect(masterGain);
      break;
    }

    case 'alien': {
      const pitch = buildPitchNode(1.16);

      // Modulated delay phaser/flanger
      const modDelay = trackNode(ctx.createDelay(0.1));
      modDelay.delayTime.value = 0.011;
      const lfo = trackOsc(ctx.createOscillator());
      lfo.type = 'sine';
      lfo.frequency.value = 2.6;
      const lfoDepth = trackNode(ctx.createGain());
      lfoDepth.gain.value = 0.0055;
      lfo.connect(lfoDepth);
      lfoDepth.connect(modDelay.delayTime);
      lfo.start();

      // Subtle sci-fi ring modulation blend
      const ringGain = trackNode(ctx.createGain());
      ringGain.gain.value = 0.55;
      const ringOsc = trackOsc(ctx.createOscillator());
      ringOsc.type = 'sine';
      ringOsc.frequency.value = 34;
      const ringDepth = trackNode(ctx.createGain());
      ringDepth.gain.value = 0.45;
      ringOsc.connect(ringDepth);
      ringDepth.connect(ringGain.gain);
      ringOsc.start();

      const delayFb = trackNode(ctx.createGain());
      delayFb.gain.value = 0.42;

      const outGain = trackNode(ctx.createGain());
      outGain.gain.value = 1.2;

      const sourceOut = pitch ?? preComp;
      if (pitch) {
        preComp.connect(pitch);
      }

      sourceOut.connect(ringGain);
      ringGain.connect(modDelay);
      modDelay.connect(delayFb);
      delayFb.connect(modDelay);

      ringGain.connect(outGain);
      modDelay.connect(outGain);
      outGain.connect(masterGain);
      break;
    }

    case 'whisper': {
      if (workletAvailable) {
        const whisperNode = trackNode(new AudioWorkletNode(ctx, 'whisper-processor'));
        const airFilter = trackNode(ctx.createBiquadFilter());
        airFilter.type = 'bandpass';
        airFilter.frequency.value = 2400;
        airFilter.Q.value = 0.55;

        const gain = trackNode(ctx.createGain());
        gain.gain.value = 1.8;

        preComp.connect(whisperNode);
        whisperNode.connect(airFilter);
        airFilter.connect(gain);
        gain.connect(masterGain);
      } else {
        const hp = trackNode(ctx.createBiquadFilter());
        hp.type = 'highpass';
        hp.frequency.value = 850;
        const shelf = trackNode(ctx.createBiquadFilter());
        shelf.type = 'highshelf';
        shelf.frequency.value = 2800;
        shelf.gain.value = 8;
        preComp.connect(hp);
        hp.connect(shelf);
        shelf.connect(masterGain);
      }
      break;
    }

    case 'monster': {
      const pitch = buildPitchNode(0.57);

      const subBoost = trackNode(ctx.createBiquadFilter());
      subBoost.type = 'lowshelf';
      subBoost.frequency.value = 140;
      subBoost.gain.value = 8.5;

      const growl = trackNode(ctx.createWaveShaper());
      growl.curve = makeTanhCurve(2.8);
      growl.oversample = '2x';

      const darkLp = trackNode(ctx.createBiquadFilter());
      darkLp.type = 'lowpass';
      darkLp.frequency.value = 2900;

      // Short cavernous slapback
      const slap = trackNode(ctx.createDelay(0.15));
      slap.delayTime.value = 0.042;
      const slapGain = trackNode(ctx.createGain());
      slapGain.gain.value = 0.38;

      const outGain = trackNode(ctx.createGain());
      outGain.gain.value = 1.3;

      if (pitch) {
        preComp.connect(pitch);
        pitch.connect(subBoost);
      } else {
        preComp.connect(subBoost);
      }

      subBoost.connect(growl);
      growl.connect(darkLp);
      darkLp.connect(outGain);
      darkLp.connect(slap);
      slap.connect(slapGain);
      slapGain.connect(outGain);
      outGain.connect(masterGain);
      break;
    }

    case 'chipmunk': {
      const pitch = buildPitchNode(1.72);

      const hp = trackNode(ctx.createBiquadFilter());
      hp.type = 'highpass';
      hp.frequency.value = 220;

      const treble = trackNode(ctx.createBiquadFilter());
      treble.type = 'highshelf';
      treble.frequency.value = 3200;
      treble.gain.value = 5.5;

      const outGain = trackNode(ctx.createGain());
      outGain.gain.value = 1.2;

      if (pitch) {
        preComp.connect(pitch);
        pitch.connect(hp);
      } else {
        preComp.connect(hp);
      }
      hp.connect(treble);
      treble.connect(outGain);
      outGain.connect(masterGain);
      break;
    }

    case 'telephone': {
      const hp1 = trackNode(ctx.createBiquadFilter());
      hp1.type = 'highpass';
      hp1.frequency.value = 520;
      hp1.Q.value = 1.1;

      const lp1 = trackNode(ctx.createBiquadFilter());
      lp1.type = 'lowpass';
      lp1.frequency.value = 2750;
      lp1.Q.value = 1.1;

      const nasal = trackNode(ctx.createBiquadFilter());
      nasal.type = 'peaking';
      nasal.frequency.value = 1450;
      nasal.gain.value = 6.5;
      nasal.Q.value = 2.1;

      const clip = trackNode(ctx.createWaveShaper());
      clip.curve = makeTanhCurve(2.2);
      clip.oversample = '2x';

      const outGain = trackNode(ctx.createGain());
      outGain.gain.value = 1.25;

      preComp.connect(hp1);
      hp1.connect(lp1);
      lp1.connect(nasal);
      nasal.connect(clip);
      clip.connect(outGain);
      outGain.connect(masterGain);
      break;
    }
  }

  const cleanup = () => {
    for (const osc of oscillators) {
      try {
        osc.stop();
      } catch {
        // Ignore already stopped oscillators
      }
    }
    for (const node of disposableNodes) {
      try {
        node.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }
  };

  return {
    outputStream: destination.stream,
    analyser,
    cleanup,
  };
}
