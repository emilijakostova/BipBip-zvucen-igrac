import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Game } from './game.js'
import Maze from './Maze.jsx'

const ARROWS = { ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down', ArrowLeft: 'left' }
const MODIFIERS = ['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'Insert']
const GAME_KEYS = ['Space', 'Enter', 'NumpadEnter', 'Backspace', 'KeyJ', 'KeyF', 'KeyM']
const SWIPE_DISTANCE = 45

export default function App() {
  const [game] = useState(() => new Game())
  const state = useSyncExternalStore(game.subscribe, game.getState)
  const area = useRef(null)
  const swipe = useRef({ start: null, used: false })
  const { phase, touch, maze } = state
  const started = phase !== 'start'
  const inMaze = phase === 'play' || phase === 'won'
  const learning = phase === 'practice' || phase === 'rules'

  const focusGame = () => area.current?.focus()

  useEffect(() => {
    focusGame()
    game.open()
    const onKeyDown = (event) => {
      if (event.ctrlKey || event.altKey || event.metaKey || MODIFIERS.includes(event.key)) return
      if (event.key === 'Tab') return
      const { target } = event
      if (event.key === 'Escape') {
        if (event.repeat) return
        if (target !== area.current && target !== document.body) {
          focusGame()
          game.describeControl('back')
        } else {
          game.escape()
        }
        return
      }
      // Sliders keep their arrow keys, buttons keep Space and Enter.
      if (target.type === 'range' && event.key in ARROWS) return
      if (target.tagName === 'BUTTON' && (event.code === 'Space' || event.key === 'Enter')) return
      if (event.key in ARROWS || GAME_KEYS.includes(event.code)) event.preventDefault()
      // One press is one step, even when the key is held down.
      if (event.repeat) return
      game.setTouch(false)
      // event.code is the physical key, so Cyrillic and Latin layouts both work.
      if (event.key in ARROWS) game.arrow(ARROWS[event.key])
      else if (event.code === 'Space') game.space()
      else if (event.key === 'Enter' && ['start', 'won', 'error'].includes(game.getState().phase)) game.next()
      else if (event.key === 'Enter') game.browse(1)
      else if (event.key === 'Backspace') game.browse(-1)
      else if (event.code === 'KeyJ') game.help()
      else if (event.code === 'KeyF') game.toggleVoice()
      else if (event.code === 'KeyM') game.toggleMono()
      else game.otherKey()
    }
    const onPointerDown = (event) => {
      if (event.pointerType === 'touch') game.setTouch(true)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('pointerdown', onPointerDown, true)
    }
  }, [game])

  /**
   * After a mouse click the keyboard goes back to the game. By touch the focus
   * stays, because a phone's screen reader would lose its place.
   */
  const press = (action) => (event) => {
    action()
    if (event.detail > 0 && !game.getState().touch) focusGame()
  }

  // Swiping is an extra for touch; every action also has a real button.
  const swipeHandlers = {
    onPointerDown: (event) => {
      swipe.current = { start: event.pointerType === 'touch' ? [event.clientX, event.clientY] : null, used: false }
    },
    onPointerUp: (event) => {
      const { start } = swipe.current
      if (!start) return
      const [dx, dy] = [event.clientX - start[0], event.clientY - start[1]]
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_DISTANCE) return
      swipe.current = { start: null, used: true }
      if (Math.abs(dx) > Math.abs(dy)) game.arrow(dx > 0 ? 'right' : 'left')
      else game.arrow(dy > 0 ? 'down' : 'up')
    },
    onClickCapture: (event) => {
      if (swipe.current.used) event.stopPropagation()
      swipe.current.used = false
    },
  }

  const slider = (name, label, phrase) => (
    <label className="slider">
      <span>{label}</span>
      <input
        type="range" min="0.1" max="1" step="0.1"
        value={state.volumes[name]}
        aria-valuetext={`${Math.round(state.volumes[name] * 100)}%`}
        onChange={(event) => {
          game.setVolume(name, Number(event.target.value))
          game.previewVolume(name)
        }}
        onFocus={(event) => event.target.matches(':focus-visible') && !touch && game.describeControl(phrase)}
        onPointerUp={() => !game.getState().touch && focusGame()}
      />
      <output>{Math.round(state.volumes[name] * 100)}%</output>
    </label>
  )

  const arrow = (direction, symbol, label) => (
    <button className={`arrow ${direction}`} aria-label={label} onClick={press(() => game.arrow(direction))}>
      {symbol}
    </button>
  )

  const key = (name) => (touch ? '' : ` (${name})`)

  const startAnywhere = (event) => {
    if (phase === 'start' && !event.target.closest('button, .controls')) game.enter()
  }

  return (
    <>
      {/* On a computer, "application" asks screen readers to pass the keys to the game. */}
      <main
        role={touch ? undefined : 'application'}
        aria-label="Лавиринт со звук"
        className={`${touch ? 'touch' : ''} ${started ? 'started' : ''}`}
        ref={area} tabIndex={-1} onClick={startAnywhere}
      >
        <div className="play-area">
          <div className="stage">
            {started && (
              <button className="restart" aria-label="Повтори насоки. Два пати по ред: од почеток" onClick={press(() => game.escape())}>
                Повтори насоки{key('Escape')}
                <small>2 пати: од почеток</small>
              </button>
            )}
            <h1>Лавиринт со звук</h1>
            {maze && <p className="status">Ниво {state.level} од {maze.levels} · Чекори: {state.steps}</p>}
            <p className="message">{state.message}</p>
            {!started && <button className="primary" onClick={press(() => game.begin())}>▶ Почни</button>}
            {inMaze && <div className="maze-box" {...swipeHandlers}><Maze maze={maze} position={state.position} /></div>}
          </div>

          {started && (
            <div className="pad" role="group" aria-label="Копчиња за играта" {...swipeHandlers}>
              <div className="arrows">
                {arrow('up', '▲', 'Горе')}
                {arrow('left', '◀', 'Лево')}
                {arrow('down', '▼', 'Долу')}
                {arrow('right', '▶', 'Десно')}
              </div>
              {/* The bottom row: always in the same place, only what is useful now. */}
              <div className="actions">
                {learning && <button onClick={press(() => game.browse(-1))}>Претходно</button>}
                {learning && <button className="primary" onClick={press(() => game.next())}>Прескокни{key('Space')}</button>}
                {learning && <button onClick={press(() => game.browse(1))}>Следно</button>}
                {phase === 'play' && <button onClick={press(() => game.help())}>Каде да одам?{key('Ј')}</button>}
                {phase === 'won' && (
                  <button className="primary" onClick={press(() => game.next())}>
                    {state.level < maze.levels ? 'Следно ниво' : 'Нова игра'}{key('Enter')}
                  </button>
                )}
                {phase === 'error' && <button className="primary" onClick={press(() => game.next())}>Пробај пак{key('Enter')}</button>}
              </div>
            </div>
          )}
        </div>

        <div className="controls" role="group" aria-label="Поставки">
          {inMaze && <button onClick={press(() => game.repeat())}>Повтори{key('Space')}</button>}
          <button onClick={press(() => game.toggleVoice())}>Насоки: {state.voice ? 'вклучени' : 'изгаснати'}{key('Ф')}</button>
          <button onClick={press(() => game.toggleMono())}>Звук: {state.mono ? 'моно' : 'стерео'}{key('М')}</button>
          {slider('speech', 'Јачина на говорот', 'ctl_speech')}
          {slider('effects', 'Јачина на звуците', 'ctl_effects')}
        </div>
      </main>
      <div className="visually-hidden" role="status">{state.announcement}</div>
    </>
  )
}