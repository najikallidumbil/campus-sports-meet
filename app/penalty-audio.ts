/**
 * Lightweight procedural Web Audio synthesizer for Penalty Shootout.
 * Audio stays muted until explicitly enabled by the user.
 */

export class PenaltyAudioEngine {
  private ctx: AudioContext | null = null
  private enabled = false
  private noiseBuffer: AudioBuffer | null = null

  public isEnabled(): boolean {
    return this.enabled
  }

  public setEnabled(next: boolean): void {
    this.enabled = next
    if (!next) {
      if (this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend()
      }
      return
    }
    const ctx = this.ensureContext()
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume()
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AudioCtx) return null
      this.ctx = new AudioCtx()
      this.noiseBuffer = this.createNoiseBuffer(this.ctx)
    }
    return this.ctx
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1
    }
    return buffer
  }

  public playKick(power = 0.7): void {
    if (!this.enabled) return
    const ctx = this.ensureContext()
    if (!ctx) return
    const now = ctx.currentTime

    // Low leather thump
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(145 + power * 45, now)
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.14)

    gain.gain.setValueAtTime(0.45 * (0.6 + power * 0.4), now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16)

    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.17)

    // Short air whoosh
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource()
      noise.buffer = this.noiseBuffer
      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(900 + power * 600, now)
      filter.Q.value = 1.4

      const nGain = ctx.createGain()
      nGain.gain.setValueAtTime(0.16 * power, now)
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12)

      noise.connect(filter)
      filter.connect(nGain)
      nGain.connect(ctx.destination)
      noise.start(now)
      noise.stop(now + 0.13)
    }
  }

  public playNetSwish(): void {
    if (!this.enabled) return
    const ctx = this.ensureContext()
    if (!ctx || !this.noiseBuffer) return
    const now = ctx.currentTime

    const noise = ctx.createBufferSource()
    noise.buffer = this.noiseBuffer
    const filter = ctx.createBiquadFilter()
    filter.type = 'highpass'
    filter.frequency.setValueAtTime(1800, now)

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.18, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28)

    noise.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    noise.start(now)
    noise.stop(now + 0.3)
  }

  public playSave(): void {
    if (!this.enabled) return
    const ctx = this.ensureContext()
    if (!ctx) return
    const now = ctx.currentTime

    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(115, now)
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.12)

    gain.gain.setValueAtTime(0.38, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14)

    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.15)
  }

  public playPostClang(): void {
    if (!this.enabled) return
    const ctx = this.ensureContext()
    if (!ctx) return
    const now = ctx.currentTime

    const freqs = [520, 785, 1140]
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(f, now)

      gain.gain.setValueAtTime(0.16 / (idx + 1), now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45)

      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.46)
    })
  }

  public playCrowdCheer(): void {
    if (!this.enabled) return
    const ctx = this.ensureContext()
    if (!ctx || !this.noiseBuffer) return
    const now = ctx.currentTime

    // Stadium crowd roar swell
    const noise = ctx.createBufferSource()
    noise.buffer = this.noiseBuffer

    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(650, now)
    filter.frequency.linearRampToValueAtTime(1250, now + 0.4)
    filter.frequency.linearRampToValueAtTime(800, now + 1.5)
    filter.Q.value = 0.75

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.28, now + 0.22)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.65)

    noise.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    noise.start(now)
    noise.stop(now + 1.7)
  }

  public playWhistle(): void {
    if (!this.enabled) return
    const ctx = this.ensureContext()
    if (!ctx) return
    const now = ctx.currentTime

    const osc = ctx.createOscillator()
    const lfo = ctx.createOscillator()
    const lfoGain = ctx.createGain()
    const gain = ctx.createGain()

    osc.type = 'sine'
    osc.frequency.setValueAtTime(2850, now)

    lfo.frequency.setValueAtTime(38, now)
    lfoGain.gain.setValueAtTime(120, now)
    lfo.connect(lfoGain)
    lfoGain.connect(osc.frequency)

    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.09, now + 0.03)
    gain.gain.setValueAtTime(0.09, now + 0.22)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28)

    osc.connect(gain)
    gain.connect(ctx.destination)

    lfo.start(now)
    osc.start(now)
    lfo.stop(now + 0.29)
    osc.stop(now + 0.29)
  }

  public dispose(): void {
    this.enabled = false
    if (this.ctx) {
      void this.ctx.close().catch(() => {})
      this.ctx = null
    }
    this.noiseBuffer = null
  }
}
