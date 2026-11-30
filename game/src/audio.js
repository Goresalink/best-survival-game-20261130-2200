// Emberfall Vale — synthesized sound.
// One job: every sound effect is a small WebAudio patch (oscillator + noise
// through envelopes). No audio files, no network, nothing to load.

const MASTER_GAIN = 0.22;

/** Build the audio engine. Call `unlock()` from a user gesture once. */
export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let crackleTimer = null;

  function ensure() {
    if (ctx) return true;
    const AC = window.AudioContext ?? window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = MASTER_GAIN;
    master.connect(ctx.destination);
    return true;
  }

  function unlock() {
    if (ensure() && ctx.state === 'suspended') void ctx.resume();
  }

  function tone({ freq = 440, freqEnd = null, type = 'sine', dur = 0.15, gain = 0.5, delay = 0 }) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noise({ dur = 0.2, gain = 0.4, low = 400, high = 4000, delay = 0 }) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = (low + high) / 2;
    filter.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(t0);
    src.stop(t0 + dur);
  }

  const sfx = {
    chop() {
      noise({ dur: 0.09, gain: 0.5, low: 300, high: 1400 });
      tone({ freq: 170, freqEnd: 90, type: 'triangle', dur: 0.08, gain: 0.35 });
    },
    mine() {
      tone({ freq: 1250, freqEnd: 700, type: 'square', dur: 0.05, gain: 0.16 });
      noise({ dur: 0.06, gain: 0.3, low: 2000, high: 5000 });
    },
    pickup() {
      tone({ freq: 620, freqEnd: 940, type: 'sine', dur: 0.09, gain: 0.3 });
    },
    craft() {
      tone({ freq: 320, type: 'triangle', dur: 0.07, gain: 0.35 });
      tone({ freq: 480, type: 'triangle', dur: 0.09, gain: 0.3, delay: 0.08 });
      tone({ freq: 640, type: 'triangle', dur: 0.12, gain: 0.28, delay: 0.16 });
    },
    denied() {
      tone({ freq: 180, freqEnd: 120, type: 'sawtooth', dur: 0.16, gain: 0.2 });
    },
    swing() {
      noise({ dur: 0.12, gain: 0.22, low: 800, high: 2600 });
    },
    hit() {
      tone({ freq: 220, freqEnd: 110, type: 'square', dur: 0.08, gain: 0.25 });
      noise({ dur: 0.08, gain: 0.3, low: 300, high: 1200 });
    },
    hurt() {
      tone({ freq: 300, freqEnd: 140, type: 'sawtooth', dur: 0.18, gain: 0.3 });
    },
    wolfDie() {
      tone({ freq: 420, freqEnd: 60, type: 'sawtooth', dur: 0.5, gain: 0.3 });
    },
    growl() {
      tone({ freq: 95, freqEnd: 70, type: 'sawtooth', dur: 0.7, gain: 0.22 });
      tone({ freq: 63, freqEnd: 50, type: 'square', dur: 0.7, gain: 0.14 });
    },
    eat() {
      tone({ freq: 500, freqEnd: 700, type: 'sine', dur: 0.07, gain: 0.28 });
      tone({ freq: 520, freqEnd: 760, type: 'sine', dur: 0.07, gain: 0.24, delay: 0.09 });
    },
    cook() {
      noise({ dur: 0.35, gain: 0.25, low: 1200, high: 3200 });
      tone({ freq: 880, freqEnd: 1320, type: 'sine', dur: 0.12, gain: 0.2, delay: 0.1 });
    },
    dawn() {
      tone({ freq: 392, type: 'sine', dur: 0.25, gain: 0.25 });
      tone({ freq: 523, type: 'sine', dur: 0.3, gain: 0.25, delay: 0.14 });
      tone({ freq: 659, type: 'sine', dur: 0.4, gain: 0.22, delay: 0.28 });
    },
    dusk() {
      tone({ freq: 330, type: 'sine', dur: 0.3, gain: 0.22 });
      tone({ freq: 262, type: 'sine', dur: 0.4, gain: 0.22, delay: 0.16 });
    },
    gameOver() {
      tone({ freq: 392, freqEnd: 370, type: 'triangle', dur: 0.35, gain: 0.3 });
      tone({ freq: 311, freqEnd: 294, type: 'triangle', dur: 0.4, gain: 0.3, delay: 0.3 });
      tone({ freq: 233, freqEnd: 220, type: 'triangle', dur: 0.7, gain: 0.3, delay: 0.6 });
    },
    sleep() {
      tone({ freq: 523, freqEnd: 784, type: 'sine', dur: 0.5, gain: 0.2 });
      tone({ freq: 659, freqEnd: 988, type: 'sine', dur: 0.6, gain: 0.18, delay: 0.3 });
    },
  };

  /** A soft looping crackle while a campfire burns nearby. */
  function startCrackle() {
    if (crackleTimer !== null || !ensure()) return;
    crackleTimer = window.setInterval(() => {
      if (muted || !ctx || ctx.state !== 'running') return;
      if (Math.random() < 0.6) noise({ dur: 0.05, gain: 0.08, low: 1500, high: 4500 });
    }, 240);
  }

  function stopCrackle() {
    if (crackleTimer !== null) {
      window.clearInterval(crackleTimer);
      crackleTimer = null;
    }
  }

  function setMuted(value) {
    muted = value;
    if (master) master.gain.value = muted ? 0 : MASTER_GAIN;
  }

  return { unlock, sfx, startCrackle, stopCrackle, setMuted, isMuted: () => muted };
}
