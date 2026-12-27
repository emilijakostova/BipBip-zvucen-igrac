import phrases from './phrases.json'
import { GameAudio } from './audio.js'

const MOVES = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] }
const NAMES = { up: 'горе', right: 'десно', down: 'долу', left: 'лево' }
const PRACTICE = ['right', 'left', 'up', 'down']
const MAX_SPOKEN_STEPS = 60
const DECIBELS_PER_STEP = 3
const QUIETEST = -30
const MAX_HISTORY = 80
const SETTINGS_KEY = 'zvucni-igri-settings'

// Shown only while the browser still blocks the sound.
const WAKE_MESSAGE = 'Притисни кое било копче за да го слушнеш гласот.'
const WAKE_MESSAGE_TOUCH = 'Допри го екранот за да го слушнеш гласот.'

const readSettings = () => {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY)) ?? {}
  } catch {
    return {}
  }
}

/** Where the target is, seen from the player. */
export function describeTarget(maze, position) {
  const dx = maze.goal.x - position.x
  const dy = maze.goal.y - position.y
  const distance = maze.distances[position.y][position.x]
  return {
    target: maze.target,
    side: Math.sign(dx),
    vertical: -Math.sign(dy),
    decibels: Math.max(QUIETEST, -DECIBELS_PER_STEP * Math.max(0, distance - 1)),
  }
}

const directionPhrase = ({ side, vertical }) =>
  'goal_' + [vertical > 0 && 'up', vertical < 0 && 'down', side > 0 && 'right', side < 0 && 'left'].filter(Boolean).join('_')

/** Game rules and state. React only draws `state` and forwards the input. */
export class Game {
  constructor() {
    this.audio = new GameAudio()
    this.listeners = new Set()
    // Everything said so far, one sentence (with its example sound) per entry.
    this.history = []
    this.latest = 0 // where the newest message starts
    this.cursor = 0 // the entry heard last
    this.live = false // the newest message is still being told
    this.run = 0
    this.onDone = null
    this.welcomed = false
    this.escapedAt = -Infinity
    const touch = matchMedia('(pointer: coarse)').matches
    this.state = {
      phase: 'start', // start, practice, rules, loading, play, won, error
      practice: 0,
      level: 1,
      maze: null,
      position: null,
      steps: 0,
      touch,
      message: touch ? WAKE_MESSAGE_TOUCH : WAKE_MESSAGE,
      announcement: '',
      voice: true,
      mono: false,
      volumes: { speech: 1, effects: 0.8 },
      ...readSettings(),
    }
    this.audio.volumes = this.state.volumes
  }

  subscribe = (listener) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getState = () => this.state

  set(changes) {
    this.state = { ...this.state, ...changes }
    this.listeners.forEach((listener) => listener())
  }

  saveSettings() {
    const { voice, mono, volumes } = this.state
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ voice, mono, volumes }))
    } catch {
      // The game also works when the browser blocks storage.
    }
  }

  /** Instructions follow the way the player is playing right now. */
  setTouch(touch) {
    if (touch === this.state.touch) return
    this.set({ touch })
    if (!this.welcomed) this.set({ message: touch ? WAKE_MESSAGE_TOUCH : WAKE_MESSAGE })
  }

  phraseKey(key) {
    return this.state.touch && phrases[`${key}_touch`] ? `${key}_touch` : key
  }

  /** Screen text. A screen reader gets it only when the game's voice is off. */
  show(message) {
    // The extra character makes a repeated message count as a new one.
    const marker = this.state.announcement.endsWith('\u00a0') ? '' : '\u00a0'
    this.set({ message, announcement: this.state.voice ? '' : message + marker })
  }

  /** Says new sentences, then calls onDone unless something interrupted them. */
  say(items, onDone = null) {
    const entries = []
    for (const item of items) {
      if (typeof item === 'string') entries.push([item])
      else entries.at(-1).push(item)
    }
    this.history = [...this.history.slice(-MAX_HISTORY), ...entries]
    this.latest = this.history.length - entries.length
    this.onDone = onDone
    this.live = true
    this.playFrom(this.latest)
  }

  async playFrom(index) {
    this.run += 1
    const { run } = this
    for (let i = index; i < this.history.length; i += 1) {
      this.cursor = i
      if (!(await this.playEntry(this.history[i])) || run !== this.run) return
      if (!this.live && i < this.latest) return
    }
    this.live = false
    const { onDone } = this
    this.onDone = null
    onDone?.()
  }

  playEntry(entry, voice = this.state.voice) {
    const items = entry.map((item) => (typeof item === 'string' ? this.phraseKey(item) : item))
    this.show(phrases[items[0]])
    return this.audio.speak(items, { voice })
  }

  /** The newest message again, from its beginning. */
  repeat() {
    if (this.history.length) this.playFrom(this.latest)
  }

  /**
   * One sentence back (-1) or forward (1). An unfinished explanation goes on
   * from there; otherwise only that one sentence is heard.
   */
  browse(step) {
    if (this.state.phase === 'start') {
      this.enter()
      return
    }
    if (!this.history.length) return
    const index = Math.max(0, this.cursor + step)
    if (this.live) {
      this.playFrom(index)
      return
    }
    this.run += 1
    this.cursor = Math.min(index, this.history.length - 1)
    this.playEntry(this.history[this.cursor])
  }

  /** A short notice that is not part of the history. */
  async interject(key, voice) {
    this.run += 1
    const { run } = this
    const finished = await this.playEntry([key], voice)
    if (finished && run === this.run && this.live) this.playFrom(this.cursor)
  }

  /** The player acted, so whatever was being said is over. */
  interrupt() {
    this.run += 1
    this.live = false
    this.onDone = null
    this.audio.stopSpeech()
  }

  sample(side, vertical) {
    return { sound: () => this.audio.playTarget({ target: 'bell', side: this.state.mono ? 0 : side, vertical, decibels: 0 }), length: 1800 }
  }

  /** Runs when the page opens, so the first sentences are ready to play. */
  open() {
    this.audio.onReady = () => this.welcome()
    this.audio.open()
    for (const key of ['welcome', 'press_start', 'check_left', 'check_right']) this.audio.loadClip(this.phraseKey(key)).catch(() => {})
  }

  welcome() {
    if (this.welcomed) return
    this.welcomed = true
    this.audio.start()
    this.say(['welcome', 'press_start'])
  }

  /** Once: the round's instructions again. Twice in a row: the very start. */
  escape() {
    const { phase, touch } = this.state
    if (phase === 'start') return
    const now = performance.now()
    const twice = now - this.escapedAt < (touch ? 4000 : 2500)
    this.escapedAt = twice ? -Infinity : now
    if (twice) this.restart()
    else if (phase === 'play') this.explainRound()
    else if (phase !== 'loading') this.repeat()
  }

  restart() {
    this.interrupt()
    this.audio.setBeacon(null)
    this.history = []
    this.set({ phase: 'start', practice: 0, level: 1, maze: null, position: null, steps: 0 })
    this.welcomed = false
    this.welcome()
  }

  /** Any key or tap on the first screen: hear the welcome, then start. */
  enter() {
    if (this.welcomed) this.begin()
    else this.welcome()
  }

  begin() {
    if (this.state.phase !== 'start') return
    const greeting = this.welcomed ? [] : ['welcome']
    this.welcomed = true
    this.audio.start()
    this.set({ phase: 'practice', practice: 0 })
    this.say([
      ...greeting,
      'check_left', this.sample(-1, 0),
      'check_right', this.sample(1, 0),
      'move_intro', 'practice_intro', 'practice_right',
    ])
  }

  practiseKey(direction) {
    const wanted = PRACTICE[this.state.practice]
    if (!direction) {
      this.say(['not_arrow', `practice_${wanted}`])
      return
    }
    if (direction !== wanted) {
      this.say([`wrong_${wanted}_${direction}`])
      return
    }
    const practice = this.state.practice + 1
    if (practice === PRACTICE.length) {
      this.explainRules([`correct_${wanted}`, 'practice_done'])
      return
    }
    this.set({ practice })
    this.say([`correct_${wanted}`, `practice_${PRACTICE[practice]}`])
  }

  explainRules(before = []) {
    this.set({ phase: 'rules' })
    this.say(
      [
        ...before,
        'rules_nav',
        'rules_goal',
        'rules_right', this.sample(1, 0),
        'rules_left', this.sample(-1, 0),
        'rules_up', this.sample(0, 1),
        'rules_down', this.sample(0, -1),
        'rules_step', { sound: () => this.audio.playStep(), length: 700 },
        'rules_wall', { sound: () => this.audio.playWall(), length: 700 },
        'rules_keys',
        'rules_restart',
      ],
      () => this.loadLevel(1),
    )
  }

  async loadLevel(level) {
    this.interrupt()
    this.audio.setBeacon(null)
    this.set({ phase: 'loading', level })
    let maze
    try {
      const response = await fetch(`/api/maze/${level}`)
      if (!response.ok) throw new Error(`Server answered ${response.status}`)
      maze = await response.json()
    } catch {
      if (this.state.phase !== 'loading') return
      this.set({ phase: 'error' })
      this.say(['error'])
      return
    }
    // The player may have gone back to the start in the meantime.
    if (this.state.phase !== 'loading') return
    this.set({ phase: 'play', maze, position: maze.start, steps: 0 })
    this.explainRound()
  }

  /** The target is silent until the end of this, or until the player moves. */
  explainRound() {
    const { level, maze } = this.state
    const { target } = maze
    const example = { sound: () => this.audio.playTarget({ target, side: 0, vertical: 0, decibels: 0 }), length: 2000 }
    this.say([`level_${level}`, `sound_${target}`, example, 'round_start'], () => this.updateBeacon(300))
  }

  updateBeacon(delay = 0) {
    const target = describeTarget(this.state.maze, this.state.position)
    if (this.state.mono) target.side = 0
    this.audio.setBeacon(target, delay)
  }

  /** Only said when the player asks for it. */
  helpPhrases() {
    const { maze, position } = this.state
    const open = maze.cells[position.y][position.x]
    return [
      'open_' + Object.keys(MOVES).filter((name) => open.includes(name)).join('_'),
      directionPhrase(describeTarget(maze, position)),
    ]
  }

  move(direction) {
    const { maze, position, steps } = this.state
    this.interrupt()
    if (!maze.cells[position.y][position.x].includes(direction)) {
      this.audio.playWall()
      this.updateBeacon(500)
      this.show(`Ѕид ${NAMES[direction]}.`)
      return
    }
    const [dx, dy] = MOVES[direction]
    const next = { x: position.x + dx, y: position.y + dy }
    this.audio.playStep()
    this.set({ position: next, steps: steps + 1 })
    if (maze.distances[next.y][next.x] === 0) {
      this.win()
      return
    }
    this.updateBeacon(280)
    this.show(`Чекор ${NAMES[direction]}.`)
  }

  async win() {
    const { maze, steps, level } = this.state
    const shortest = maze.distances[maze.start.y][maze.start.x]
    this.audio.setBeacon(null)
    this.set({ phase: 'won' })
    this.audio.playWin()
    const pause = new Promise((resolve) => setTimeout(resolve, 1200))
    const result = await fetch('/api/results', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ level, steps, shortest }),
    })
      .then((response) => (response.ok ? response.json() : {}))
      .catch(() => ({}))
    await pause
    if (this.state.phase !== 'won' || this.state.maze !== maze) return
    const message = [steps > MAX_SPOKEN_STEPS ? 'steps_many' : `steps_${steps}`]
    if (result.perfect) message.push('perfect')
    else if (result.improved) message.push('improved')
    message.push(level < maze.levels ? 'next' : 'finished')
    this.say(message)
  }

  arrow(direction) {
    const { phase } = this.state
    if (phase === 'start') this.enter()
    else if (phase === 'practice') this.practiseKey(direction)
    else if (phase === 'play') this.move(direction)
    // During the instructions the arrows turn the sentences.
    else if (phase === 'rules' && direction === 'left') this.browse(-1)
    else if (phase === 'rules' && direction === 'right') this.browse(1)
  }

  /** Space on the keyboard: start, skip the introduction, or repeat. */
  space() {
    const { phase } = this.state
    if (phase === 'start' || phase === 'practice' || phase === 'rules') this.next()
    else this.repeat()
  }

  help() {
    const { phase } = this.state
    if (phase === 'start') this.enter()
    else if (phase === 'play') this.say(this.helpPhrases(), this.live ? this.onDone : null)
    else this.repeat()
  }

  /** Onwards: start, skip the introduction, next level, or try again. */
  next() {
    const { phase, level, maze } = this.state
    if (phase === 'start') this.enter()
    else if (phase === 'practice') this.explainRules()
    else if (phase === 'rules') this.loadLevel(1)
    else if (phase === 'won') this.loadLevel(level < maze.levels ? level + 1 : 1)
    else if (phase === 'error') this.loadLevel(level)
  }

  otherKey() {
    if (this.state.phase === 'practice') this.practiseKey(null)
  }

  toggleVoice() {
    const voice = !this.state.voice
    if (this.state.phase === 'start') {
      this.set({ voice })
    } else {
      // Turning off is still spoken, so the player knows how to undo it.
      if (voice) this.set({ voice })
      this.interject(voice ? 'voice_on' : 'voice_off', true)
      this.set({ voice })
    }
    this.saveSettings()
  }

  toggleMono() {
    this.set({ mono: !this.state.mono })
    this.saveSettings()
    if (this.audio.beacon) this.updateBeacon()
    if (this.state.phase !== 'start') this.interject(this.state.mono ? 'mono_on' : 'mono_off')
  }

  setVolume(name, value) {
    const volumes = { ...this.state.volumes, [name]: value }
    this.set({ volumes })
    this.audio.setVolumes(volumes)
    this.saveSettings()
  }

  /** Lets the player hear the new volume. */
  previewVolume(name) {
    if (this.state.phase === 'start') return
    if (name === 'effects') this.audio.playStep()
    else if (this.state.voice) this.interject('voice_on')
  }

  /** Spoken label for a focused control; a screen reader reads its own label. */
  describeControl(key) {
    if (this.state.phase !== 'start' && this.state.voice) this.interject(key)
  }
}