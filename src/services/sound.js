/**
 * Web Audio API tabanlı hafif sentetik ses motoru.
 * Dış ses dosyası gerektirmez, ilk kullanıcı etkileşiminde etkinleşir.
 */

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  setEnabled(value) {
    this.enabled = Boolean(value);
  }

  ensureContext() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  tone(freq, duration, { type = 'sine', gain = 0.08, delay = 0, freqEnd = null } = {}) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const vol = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd) {
      osc.frequency.exponentialRampToValueAtTime(freqEnd, now + duration);
    }
    vol.gain.setValueAtTime(0.0001, now);
    vol.gain.linearRampToValueAtTime(gain, now + 0.012);
    vol.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(vol);
    vol.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  bid(isBig = false) {
    this.tone(isBig ? 520 : 440, 0.08, { type: 'triangle', gain: 0.09, freqEnd: isBig ? 740 : 600 });
    if (isBig) {
      this.tone(880, 0.1, { type: 'sine', gain: 0.05, delay: 0.055 });
    }
  }

  pass() {
    this.tone(240, 0.09, { type: 'sine', gain: 0.055, freqEnd: 165 });
  }

  antiSnipe() {
    this.tone(698, 0.08, { type: 'triangle', gain: 0.08 });
    this.tone(932, 0.14, { type: 'triangle', gain: 0.08, delay: 0.07 });
  }

  tick(urgent = false) {
    this.tone(urgent ? 880 : 540, 0.05, { type: 'square', gain: urgent ? 0.032 : 0.018 });
  }

  sold() {
    // Çift tokmak vuruşu + sıcak akor
    this.tone(175, 0.12, { type: 'triangle', gain: 0.18, freqEnd: 68 });
    this.tone(160, 0.14, { type: 'triangle', gain: 0.14, delay: 0.12, freqEnd: 62 });
    this.tone(523.25, 0.28, { type: 'sine', gain: 0.05, delay: 0.18 });
    this.tone(659.25, 0.3, { type: 'sine', gain: 0.05, delay: 0.22 });
    this.tone(783.99, 0.36, { type: 'sine', gain: 0.045, delay: 0.26 });
  }

  unsold() {
    this.tone(260, 0.16, { type: 'sawtooth', gain: 0.035, freqEnd: 195 });
    this.tone(195, 0.2, { type: 'sawtooth', gain: 0.03, delay: 0.11, freqEnd: 145 });
  }

  whistle() {
    this.tone(2680, 0.18, { type: 'sine', gain: 0.04 });
    this.tone(2740, 0.22, { type: 'sine', gain: 0.035, delay: 0.16 });
  }

  kick() {
    this.tone(150, 0.07, { type: 'triangle', gain: 0.14, freqEnd: 70 });
  }

  save() {
    this.tone(190, 0.07, { type: 'triangle', gain: 0.12, freqEnd: 95 });
    this.tone(160, 0.09, { type: 'sine', gain: 0.09, delay: 0.055, freqEnd: 90 });
  }

  post() {
    this.tone(1180, 0.18, { type: 'triangle', gain: 0.08, freqEnd: 880 });
    this.tone(1560, 0.16, { type: 'sine', gain: 0.05, delay: 0.015, freqEnd: 1120 });
  }

  goal() {
    this.tone(392, 0.12, { type: 'triangle', gain: 0.09 });
    this.tone(523.25, 0.15, { type: 'triangle', gain: 0.09, delay: 0.08 });
    this.tone(659.25, 0.18, { type: 'triangle', gain: 0.1, delay: 0.16 });
    this.tone(783.99, 0.34, { type: 'triangle', gain: 0.1, delay: 0.25 });
    this.tone(523.25, 0.4, { type: 'sine', gain: 0.06, delay: 0.26 });
  }
}

export const sound = new SoundEngine();
