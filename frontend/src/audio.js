import phrases from './phrases.json'

// Seconds between the two notes, and milliseconds between repeats.
const TIMING = {
  bell: { gap: 0.55, repeat: 2200 },
  clock: { gap: 0.6, repeat: 2300 },
  kitten: { gap: 0.8, repeat: 2700 },
  phone: { gap: 0.45, repeat: 2000 },
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** The voice clips have about a second of silence around the words. */
function spokenPart(buffer) {
  const data = buffer.getChannelData(0)
  const quiet = (i) => Math.abs(data[i]) < 0.008
  let first = 0
  let last = data.length - 1
  while (first < last && quiet(first)) first += 1
  while (last > first && quiet(last)) last -= 1
  const from = Math.max(0, first / buffer.sampleRate - 0.03)
  return { from, length: last / buffer.sampleRate - from + 0.25 }
}

/** All sound in the game: speech clips, effects and the repeating target sound. */
export class GameAudio {
  /** Called once the browser lets the game make sound. */
  onReady = null

  constructor() {
    this.ctx = null
    this.clips = new Map()
    this.speechToken = 0
    this.speechSource = null
    this.beacon = null
    this.speaking = false
    this.beaconTimer = null
    this.meowRecording = null
    this.volumes = { speech: 1, effects: 0.8 }
  }

  /**
   * Prepares the sound when the page opens. Many browsers keep it blocked
   * until the first key press or tap; start() is called then.
   */
  open() {
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.ctx.onstatechange = () => this.ctx.state === 'running' && this.onReady?.()
      // Lets iPhones play the game with the silent switch on, where supported.
      if (navigator.audioSession) navigator.audioSession.type = 'playback'
      this.speechGain = this.ctx.createGain()
      this.effectsGain = this.ctx.createGain()
      this.beaconGain = this.ctx.createGain()
      this.speechGain.connect(this.ctx.destination)
      this.effectsGain.connect(this.ctx.destination)
      this.beaconGain.connect(this.effectsGain)
      this.setVolumes(this.volumes)
      this.loadRecordings()
      if (this.ctx.state === 'running') this.onReady?.()
    }
  }

  start() {
    this.open()
    return this.ctx.resume()
  }

  /** If the file is missing, the kitten level uses the bell sound. */
  async loadRecordings() {
    try {
      const response = await fetch('/sounds/kitten.wav')
      this.meowRecording = await this.ctx.decodeAudioData(await response.arrayBuffer())
    } catch {
      this.meowRecording = null
    }
  }

  setVolumes(volumes) {
    this.volumes = volumes
    if (!this.ctx) return
    this.speechGain.gain.value = volumes.speech
    this.effectsGain.gain.value = volumes.effects
  }

  loadClip(key) {
    if (!this.clips.has(key)) {
      const clip = fetch(`/voice/${key}.mp3`)
        .then((response) => {
          if (!response.ok) throw new Error(`Missing clip: ${key}`)
          return response.arrayBuffer()
        })
        .then((data) => this.ctx.decodeAudioData(data))
        .then((buffer) => ({ buffer, ...spokenPart(buffer) }))
      clip.catch(() => this.clips.delete(key))
      this.clips.set(key, clip)
    }
    return this.clips.get(key)
  }

  stopSpeech() {
    this.speechToken += 1
    this.speechSource?.stop()
    this.speechSource = null
    this.speaking = false
    if (this.ctx) this.beaconGain.gain.setTargetAtTime(1, this.ctx.currentTime, 0.02)
    if (this.beacon) this.setBeacon(this.beacon, 200)
  }

  /**
   * Plays phrase keys and { sound } items in order. The target sound is silent
   * meanwhile. With the voice off, time is left for a screen reader instead.
   * Resolves to false when something newer interrupted it.
   */
  async speak(items, { voice }) {
    this.stopSpeech()
    const token = this.speechToken
    const current = () => token === this.speechToken
    this.speaking = true
    this.beaconGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02)
    if (voice) items.forEach((item) => typeof item === 'string' && this.loadClip(item))

    for (const item of items) {
      if (typeof item !== 'string') {
        item.sound()
        await wait(item.length ?? 1200)
      } else if (voice) {
        const clip = await this.loadClip(item).catch(() => null)
        if (!current()) return false
        if (clip) await this.playClip(clip)
      } else {
        await wait(600 + phrases[item].length * 70)
      }
      if (!current()) return false
    }
    this.stopSpeech()
    return true
  }

  playClip({ buffer, from, length }) {
    return new Promise((resolve) => {
      const source = this.ctx.createBufferSource()
      source.buffer = buffer
      source.connect(this.speechGain)
      source.onended = resolve
      source.start(0, from, length)
      this.speechSource = source
    })
  }

  /** One synthesized tone; frequency can glide from `from` to `to`. */
  tone(output, { from, to = from, at = 0, length = 0.4, volume = 0.3, type = 'sine', attack = 0.005 }) {
    const begin = this.ctx.currentTime + at
    const oscillator = this.ctx.createOscillator()
    const envelope = this.ctx.createGain()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(from, begin)
    oscillator.frequency.exponentialRampToValueAtTime(to, begin + length)
    envelope.gain.setValueAtTime(0.0001, begin)
    envelope.gain.exponentialRampToValueAtTime(volume, begin + attack)
    envelope.gain.exponentialRampToValueAtTime(0.0001, begin + length)
    oscillator.connect(envelope).connect(output)
    oscillator.start(begin)
    oscillator.stop(begin + length + 0.02)
  }

  noise(output, { at = 0, length = 0.1, volume = 0.5, cutoff = 800 }) {
    const begin = this.ctx.currentTime + at
    const frames = Math.ceil(this.ctx.sampleRate * length)
    const buffer = this.ctx.createBuffer(1, frames, this.ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < frames; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / frames) ** 2
    const source = this.ctx.createBufferSource()
    source.buffer = buffer
    const filter = this.ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = cutoff
    const gain = this.ctx.createGain()
    gain.gain.value = volume
    source.connect(filter).connect(gain).connect(output)
    source.start(begin)
  }

  /** The recorded meow; a faster playback makes it higher. */
  meow(output, pitch, at) {
    const source = this.ctx.createBufferSource()
    source.buffer = this.meowRecording
    source.playbackRate.value = pitch
    source.connect(output)
    source.start(this.ctx.currentTime + at)
  }

  targetNote(target, output, pitch, at) {
    if (target === 'clock') {
      // Three soft beeps, like a bedside alarm.
      for (let i = 0; i < 3; i += 1) {
        this.tone(output, { from: 880 * pitch, at: at + i * 0.14, length: 0.11, volume: 0.65, attack: 0.015 })
        this.tone(output, { from: 1760 * pitch, at: at + i * 0.14, length: 0.08, volume: 0.13, attack: 0.015 })
      }
    } else if (target === 'kitten' && this.meowRecording) {
      this.meow(output, pitch, at)
    } else if (target === 'phone') {
      for (let i = 0; i < 6; i += 1) {
        this.tone(output, { from: (i % 2 ? 1000 : 800) * pitch, at: at + i * 0.055, length: 0.07, volume: 0.7, type: 'triangle' })
      }
    } else {
      // Small hand bell: a clear note with quiet, faster fading overtones.
      const partials = [[1, 0.35, 1.1], [2, 0.12, 0.7], [3.01, 0.07, 0.4], [5.4, 0.03, 0.15]]
      for (const [ratio, volume, length] of partials) {
        this.tone(output, { from: 784 * pitch * ratio, at, length, volume, attack: 0.008 })
      }
    }
  }
  /**
   * Two notes: the second is higher when the target is up, lower when it is
   * down and the same when it is in the player's row.
   * side: -1 left, 0 straight ahead, 1 right. vertical: 1 up, 0 same, -1 down.
   */
  playTarget({ target, side, vertical, decibels }, output = this.effectsGain) {
    const panner = this.ctx.createStereoPanner()
    panner.pan.value = side
    const level = this.ctx.createGain()
    level.gain.value = 10 ** (decibels / 20)
    level.connect(panner).connect(output)
    this.targetNote(target, level, 1, 0)
    this.targetNote(target, level, 2 ** ((vertical * 8) / 12), TIMING[target].gap)
  }

  setBeacon(beacon, delay = 0) {
    clearTimeout(this.beaconTimer)
    this.beacon = beacon
    if (!beacon) return
    const repeat = () => {
      if (!document.hidden && !this.speaking) this.playTarget(this.beacon, this.beaconGain)
      this.beaconTimer = setTimeout(repeat, TIMING[this.beacon.target].repeat)
    }
    this.beaconTimer = setTimeout(repeat, delay)
  }

  playStep() {
    // A quiet, rounded tap, like a slipper on a wooden floor.
    this.tone(this.effectsGain, { from: 210, to: 140, length: 0.13, volume: 0.35, attack: 0.012 })
    this.tone(this.effectsGain, { from: 420, to: 330, length: 0.07, volume: 0.08, attack: 0.012 })
  }

  playWall() {
    this.tone(this.effectsGain, { from: 130, to: 45, length: 0.28, volume: 0.9, type: 'triangle' })
    this.noise(this.effectsGain, { length: 0.12, volume: 0.8, cutoff: 350 })
  }

  playWin() {
    const notes = [523, 659, 784, 1047, 784, 1047]
    notes.forEach((from, i) => this.tone(this.effectsGain, { from, at: i * 0.13, length: 0.35, volume: 0.35, type: 'triangle' }))
  }
}