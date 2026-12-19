import type { WeaponId } from './types';

export class TacticalAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private muted = false;
  private unlocked = false;

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(2.0);
      this.startAmbientWind();
      this.unlocked = true;
    } catch {
      // Audio unavailable
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private createNoiseBuffer(duration: number): AudioBuffer {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = white * 0.72 + last * 0.9;
    }
    return buffer;
  }

  private startAmbientWind(): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 310;
    filter.Q.value = 0.85;
    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.value = 0.055;
    src.connect(filter);
    filter.connect(this.ambientGain);
    this.ambientGain.connect(this.masterGain);
    src.start();
  }

  public playWeaponShot(weapon: WeaponId, volume = 1): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    if (weapon === 'rifle') {
      // Sharp transient crack
      this.playNoiseBurst(now, 0.14, 1450, 0.95 * volume, 'bandpass', 0.55);
      // Low punch body
      this.playNoiseBurst(now, 0.22, 320, 0.7 * volume, 'lowpass', 0.7);
      this.playOscDrop(now, 185, 52, 0.11, 'triangle', 0.55 * volume);
      // Mechanical bolt snap
      this.playOscDrop(now + 0.045, 2200, 680, 0.035, 'square', 0.09 * volume);
    } else if (weapon === 'shotgun') {
      // Deep cannon boom
      this.playNoiseBurst(now, 0.34, 920, 1.15 * volume, 'lowpass', 0.6);
      this.playNoiseBurst(now, 0.16, 2200, 0.65 * volume, 'highpass', 0.7);
      this.playOscDrop(now, 130, 32, 0.26, 'sawtooth', 0.75 * volume);
      // Pump rack clack
      this.playNoiseBurst(now + 0.24, 0.06, 1800, 0.22 * volume, 'bandpass', 2.4);
      this.playNoiseBurst(now + 0.34, 0.06, 1300, 0.25 * volume, 'bandpass', 2.6);
    } else if (weapon === 'smg') {
      // Snappy tight pop
      this.playNoiseBurst(now, 0.085, 2100, 0.65 * volume, 'bandpass', 0.9);
      this.playOscDrop(now, 240, 88, 0.065, 'triangle', 0.38 * volume);
    } else if (weapon === 'sniper') {
      // High-energy kinetic rail crack
      this.playNoiseBurst(now, 0.42, 1650, 1.25 * volume, 'lowpass', 0.45);
      this.playOscDrop(now, 520, 42, 0.32, 'sawtooth', 0.65 * volume);
      this.playOscDrop(now, 2900, 640, 0.19, 'sine', 0.28 * volume);
      this.playNoiseBurst(now + 0.12, 0.38, 700, 0.35 * volume, 'bandpass', 1.2);
    }
  }

  public playEnemyShot(distance: number): void {
    const atten = Math.max(0.06, Math.min(0.68, 11 / (distance + 7)));
    this.playWeaponShot(distance > 28 ? 'rifle' : 'smg', atten * 0.78);
  }

  public playReloadStart(): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playNoiseBurst(now, 0.06, 1600, 0.24, 'bandpass', 2.2);
    this.playOscDrop(now + 0.05, 420, 210, 0.07, 'square', 0.12);
  }

  public playReloadFinish(): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playNoiseBurst(now, 0.05, 2200, 0.28, 'bandpass', 2.0);
    this.playOscDrop(now + 0.04, 680, 320, 0.06, 'triangle', 0.18);
    this.playNoiseBurst(now + 0.11, 0.06, 1450, 0.26, 'bandpass', 1.8);
  }

  public playHitMarker(headshot: boolean, killed: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    if (headshot) {
      this.playOscDrop(now, 2150, 1480, 0.08, 'sine', 0.32);
      this.playOscDrop(now + 0.025, 3120, 2400, 0.1, 'triangle', 0.22);
    } else {
      this.playOscDrop(now, 1150, 620, 0.045, 'triangle', 0.2);
    }
    if (killed) {
      this.playOscDrop(now + 0.05, 580, 160, 0.16, 'sawtooth', 0.24);
      this.playNoiseBurst(now + 0.03, 0.22, 780, 0.34, 'lowpass', 0.8);
    }
  }

  public playRobotDeath(distance: number): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain || this.muted) return;
    const vol = Math.max(0.15, Math.min(0.85, 16 / (distance + 8)));
    const now = this.ctx.currentTime;
    // Short servo power-down whine + chassis pop
    this.playOscDrop(now, 680, 75, 0.42, 'sawtooth', 0.26 * vol);
    this.playNoiseBurst(now, 0.36, 560, 0.55 * vol, 'lowpass', 0.9);
  }

  public playPlayerHit(armorHit: boolean): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playOscDrop(now, armorHit ? 310 : 140, 48, 0.14, 'triangle', 0.48);
    this.playNoiseBurst(now, 0.09, armorHit ? 1200 : 480, 0.32, 'bandpass', 1.2);
  }

  public playPickup(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playOscDrop(now, 520, 680, 0.08, 'sine', 0.22);
    this.playOscDrop(now + 0.075, 760, 1020, 0.11, 'sine', 0.22);
  }

  public playRadioChirp(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playOscDrop(now, 1620, 1780, 0.045, 'sine', 0.09);
    this.playOscDrop(now + 0.055, 1480, 1280, 0.04, 'sine', 0.07);
  }

  public playFootstep(sprint: boolean): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playNoiseBurst(now, 0.06, sprint ? 380 : 280, sprint ? 0.18 : 0.11, 'lowpass', 1.0);
  }

  public playSwitchWeapon(): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playNoiseBurst(now, 0.045, 1900, 0.18, 'bandpass', 2.4);
  }

  public playEmptyClick(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    this.playOscDrop(this.ctx.currentTime, 980, 420, 0.03, 'square', 0.12);
  }

  private playNoiseBurst(
    startTime: number,
    duration: number,
    freq: number,
    gainAmt: number,
    filterType: BiquadFilterType,
    q: number
  ): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, startTime);
    filter.Q.setValueAtTime(q, startTime);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.001, gainAmt), startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(startTime, Math.random() * 0.8, duration + 0.02);
  }

  private playOscDrop(
    startTime: number,
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    gainAmt: number
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.001, gainAmt), startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
