/**
 * Cozy Beach-Lounge Audio Engine (100% Web Audio API — 0 FPS cost, zero external audio dependencies).
 * 1. Gentle Rolling Ocean-Wave Warmth: velvety stereo pink-noise coastal surf with dual organic wave-swell envelopes
 *    and subtle evening shoreline crickets at sunset/night.
 * 2. Lush Acoustic Chill Music: full-bodied nylon-string guitar fingerpicking + warm acoustic bass + mellow Rhodes pad
 *    routed through a warm compressor & stereo tape echo so it is clear, rich, and audible without clipping!
 */
export function createLoungeAmbience() {
  let ctx = null;
  let outDest = null;

  // Surf warmth graph
  let surfMaster = null;
  let surfLP = null;
  let surfGain = null;
  let surfBodyGain = null;
  let cricketGain = null;
  let cricketBP = null;
  let surfPhase = 0;

  // Acoustic chill music graph
  let musicMaster = null;
  let musicComp = null;
  let musicDelay = null;
  let musicWet = null;
  let musicEnabled = false;
  let musicActive = false;
  let musicTimer = null;
  let chordIdx = 0;
  let stepIdx = 0;

  // Warm sunset coastal progression in C major / A minor (Hz)
  // [bass, lowMid, mid, upper, colorNote, sparkle]
  const CHORDS = [
    [130.81, 196.00, 246.94, 293.66, 329.63, 493.88], // Cmaj9
    [110.00, 164.81, 246.94, 261.63, 329.63, 392.00], // Am9
    [87.31,  174.61, 220.00, 261.63, 329.63, 440.00], // Fmaj7
    [98.00,  196.00, 246.94, 293.66, 329.63, 392.00], // G6
    [82.41,  164.81, 196.00, 246.94, 293.66, 392.00], // Em7
    [110.00, 164.81, 220.00, 261.63, 329.63, 493.88], // Am9
    [146.83, 220.00, 261.63, 329.63, 349.23, 523.25], // Dm9
    [98.00,  174.61, 220.00, 261.63, 293.66, 392.00], // G13sus4
  ];

  const PICK_PATTERN = [0, 2, 3, 1, 4, 2, 3, 5];

  function createWarmNoiseBuffer(ac, seconds = 4.0) {
    const len = Math.floor(ac.sampleRate * seconds);
    const buf = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
        b6 = white * 0.115926;
      }
    }
    return buf;
  }

  function ensureInit(ac, masterGain) {
    if (ctx === ac && surfMaster) return true;
    if (!ac || !masterGain) return false;
    ctx = ac;
    outDest = masterGain;

    const warmBuf = createWarmNoiseBuffer(ac, 4.0);

    // 1. Warm shoreline surf
    surfMaster = ac.createGain();
    surfMaster.gain.value = 0;
    surfMaster.connect(outDest);

    const src1 = ac.createBufferSource();
    src1.buffer = warmBuf;
    src1.loop = true;
    surfLP = ac.createBiquadFilter();
    surfLP.type = 'lowpass';
    surfLP.frequency.value = 340;
    surfLP.Q.value = 0.7;
    surfGain = ac.createGain();
    surfGain.gain.value = 0.55;
    src1.connect(surfLP);
    surfLP.connect(surfGain);
    surfGain.connect(surfMaster);
    src1.start();

    const src2 = ac.createBufferSource();
    src2.buffer = warmBuf;
    src2.loop = true;
    const bodyLP = ac.createBiquadFilter();
    bodyLP.type = 'lowpass';
    bodyLP.frequency.value = 140;
    surfBodyGain = ac.createGain();
    surfBodyGain.gain.value = 0.72;
    src2.connect(bodyLP);
    bodyLP.connect(surfBodyGain);
    surfBodyGain.connect(surfMaster);
    src2.start(0, 1.7);

    const src3 = ac.createBufferSource();
    src3.buffer = warmBuf;
    src3.loop = true;
    cricketBP = ac.createBiquadFilter();
    cricketBP.type = 'bandpass';
    cricketBP.frequency.value = 4150;
    cricketBP.Q.value = 14.0;
    cricketGain = ac.createGain();
    cricketGain.gain.value = 0;
    src3.connect(cricketBP);
    cricketBP.connect(cricketGain);
    cricketGain.connect(surfMaster);
    src3.start(0, 0.5);

    // 2. Full-Bodied Acoustic Chill Music Bus (with soft DynamicsCompressor so it stays warm, present & loud!)
    musicMaster = ac.createGain();
    musicMaster.gain.value = 0;

    musicComp = ac.createDynamicsCompressor();
    musicComp.threshold.value = -14;
    musicComp.knee.value = 18;
    musicComp.ratio.value = 3.2;
    musicComp.attack.value = 0.015;
    musicComp.release.value = 0.22;

    musicComp.connect(musicMaster);
    musicMaster.connect(outDest);

    musicDelay = ac.createDelay(0.6);
    musicDelay.delayTime.value = 0.34;
    const delayLP = ac.createBiquadFilter();
    delayLP.type = 'lowpass';
    delayLP.frequency.value = 1650;
    const delayFB = ac.createGain();
    delayFB.gain.value = 0.30;
    musicWet = ac.createGain();
    musicWet.gain.value = 0.38;

    musicDelay.connect(delayLP);
    delayLP.connect(delayFB);
    delayFB.connect(musicDelay);
    delayLP.connect(musicWet);
    musicWet.connect(musicComp);

    return true;
  }

  function playNylonNote(freq, startT, vel = 0.32, dur = 2.05) {
    if (!ctx || !musicComp) return;
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const o3 = ctx.createOscillator();
    const filt = ctx.createBiquadFilter();
    const amp = ctx.createGain();

    o1.type = 'triangle';
    o1.frequency.setValueAtTime(freq, startT);
    o2.type = 'sine';
    o2.frequency.setValueAtTime(freq * 2.0, startT);
    o3.type = 'sine';
    o3.frequency.setValueAtTime(freq * 3.0, startT);

    const g2 = ctx.createGain();
    g2.gain.value = 0.32;
    const g3 = ctx.createGain();
    g3.gain.value = 0.11;

    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(Math.min(3400, freq * 6.5), startT);
    filt.frequency.exponentialRampToValueAtTime(Math.max(460, freq * 2.1), startT + dur * 0.58);
    filt.Q.value = 1.0;

    amp.gain.setValueAtTime(0.0001, startT);
    amp.gain.linearRampToValueAtTime(vel, startT + 0.014);
    amp.gain.exponentialRampToValueAtTime(vel * 0.42, startT + 0.34);
    amp.gain.exponentialRampToValueAtTime(0.0001, startT + dur);

    o1.connect(filt);
    o2.connect(g2); g2.connect(filt);
    o3.connect(g3); g3.connect(filt);
    filt.connect(amp);
    amp.connect(musicComp);
    amp.connect(musicDelay);

    o1.start(startT); o2.start(startT); o3.start(startT);
    o1.stop(startT + dur + 0.06); o2.stop(startT + dur + 0.06); o3.stop(startT + dur + 0.06);
  }

  function playRhodesPad(freqs, startT, dur = 3.7) {
    if (!ctx || !musicComp) return;
    const padFilt = ctx.createBiquadFilter();
    padFilt.type = 'lowpass';
    padFilt.frequency.value = 980;
    const padAmp = ctx.createGain();
    padAmp.gain.setValueAtTime(0.0001, startT);
    padAmp.gain.linearRampToValueAtTime(0.115, startT + 0.45);
    padAmp.gain.exponentialRampToValueAtTime(0.0001, startT + dur);
    padFilt.connect(padAmp);
    padAmp.connect(musicComp);

    for (const f of freqs) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, startT);
      o.connect(padFilt);
      o.start(startT);
      o.stop(startT + dur + 0.06);
    }
  }

  function scheduleStep() {
    if (!musicActive || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime + 0.04;
    const ch = CHORDS[chordIdx % CHORDS.length];
    const pIdx = PICK_PATTERN[stepIdx % PICK_PATTERN.length];
    const freq = ch[pIdx];

    if (stepIdx === 0) {
      playRhodesPad([ch[0] * 2, ch[2], ch[3], ch[4]], now, 3.7);
      playNylonNote(ch[0], now, 0.42, 2.7);
      // Warm gentle chord strum brush on downbeat
      playNylonNote(ch[2], now + 0.032, 0.24, 2.2);
      playNylonNote(ch[4], now + 0.065, 0.22, 2.1);
    } else if (stepIdx === 4) {
      playNylonNote(ch[0] * 2, now, 0.22, 1.7);
      playNylonNote(freq, now + 0.015, 0.30, 2.0);
    } else {
      const jitter = (Math.random() - 0.5) * 0.016;
      const vel = (pIdx === 5 ? 0.22 : 0.28) * (0.9 + Math.random() * 0.2);
      if (!(stepIdx === 7 && Math.random() < 0.25)) {
        playNylonNote(freq, now + Math.max(0, jitter), vel, 1.9);
      }
    }

    stepIdx++;
    if (stepIdx >= 8) {
      stepIdx = 0;
      chordIdx = (chordIdx + 1) % CHORDS.length;
    }

    const nextMs = 430 + (Math.random() - 0.5) * 24;
    musicTimer = setTimeout(scheduleStep, nextMs);
  }

  function startMusicLoop() {
    if (musicActive) return;
    musicActive = true;
    clearTimeout(musicTimer);
    scheduleStep();
  }

  function stopMusicLoop() {
    musicActive = false;
    clearTimeout(musicTimer);
    musicTimer = null;
  }

  return {
    get musicEnabled() {
      return musicEnabled;
    },

    setMusicEnabled(on, ac, masterGain) {
      musicEnabled = !!on;
      if (musicEnabled && ac && masterGain) ensureInit(ac, masterGain);
      if (musicEnabled && ctx && !musicActive) startMusicLoop();
      if (!musicEnabled) stopMusicLoop();
    },

    toggleMusic(ac, masterGain) {
      this.setMusicEnabled(!musicEnabled, ac, masterGain);
      return musicEnabled;
    },

    stop() {
      stopMusicLoop();
      if (ctx && musicMaster) musicMaster.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
      if (ctx && surfMaster) surfMaster.gain.setTargetAtTime(0, ctx.currentTime, 0.35);
    },

    update(dt, { ac, masterGain, muted, paused, isResting, withPartner, onFoot, nightAmt, duskAmt, waveStrength }) {
      if (!ac || !masterGain) return;
      if (!ensureInit(ac, masterGain)) return;
      const now = ac.currentTime;

      if (muted || paused || !onFoot) {
        surfMaster.gain.setTargetAtTime(0, now, 0.28);
        musicMaster.gain.setTargetAtTime(0, now, 0.25);
        if (musicActive) stopMusicLoop();
        return;
      }

      // 1. Warm shoreline surf
      surfPhase += dt;
      const swell1 = 0.5 + 0.5 * Math.sin(surfPhase * 0.92);
      const swell2 = 0.5 + 0.5 * Math.sin(surfPhase * 0.58 + 1.9);
      const waveEnv = 0.32 + 0.44 * (swell1 * swell1) + 0.24 * swell2;
      const wScale = 0.55 + Math.min(1.1, waveStrength * 0.55);

      const targetSurf = isResting ? (0.34 * wScale) : 0.0;
      surfMaster.gain.setTargetAtTime(targetSurf, now, 0.45);
      surfLP.frequency.setTargetAtTime(210 + waveEnv * 440, now, 0.22);
      surfGain.gain.setTargetAtTime(0.32 + waveEnv * 0.58, now, 0.22);
      surfBodyGain.gain.setTargetAtTime(0.55 + swell2 * 0.38, now, 0.35);

      const eveAmt = Math.min(1, nightAmt * 0.9 + duskAmt * 0.75);
      const chirp = 0.5 + 0.5 * Math.sin(surfPhase * 22.0) * (0.5 + 0.5 * Math.sin(surfPhase * 2.1));
      cricketGain.gain.setTargetAtTime(isResting ? eveAmt * 0.045 * chirp : 0, now, 0.15);

      // 2. Loud, warm, clearly audible Acoustic Chill Guitar BGM!
      const wantMusic = musicEnabled && onFoot;
      if (wantMusic && !musicActive && ac.state === 'running') {
        startMusicLoop();
      } else if (!wantMusic && musicActive) {
        stopMusicLoop();
      }
      const targetMusicVol = wantMusic ? (isResting ? (withPartner ? 1.15 : 1.05) : 0.85) : 0;
      musicMaster.gain.setTargetAtTime(targetMusicVol, now, 0.30);
    },
  };
}
