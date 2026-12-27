const CELL = 100
const MARGIN = 8

const TARGETS = { bell: '🔔', clock: '⏰', kitten: '🐱', phone: '☎️' }

/** Drawing for players who can see it. Everything here is also in sound. */
export default function Maze({ maze, position }) {
  const total = maze.size * CELL
  const walls = []
  maze.cells.forEach((row, y) =>
    row.forEach((open, x) => {
      const [left, top] = [x * CELL, y * CELL]
      const wall = (name, x1, y1, x2, y2) =>
        walls.push(<line key={`${x}-${y}-${name}`} x1={x1} y1={y1} x2={x2} y2={y2} />)
      if (!open.includes('right')) wall('right', left + CELL, top, left + CELL, top + CELL)
      if (!open.includes('down')) wall('down', left, top + CELL, left + CELL, top + CELL)
      if (x === 0) wall('left', left, top, left, top + CELL)
      if (y === 0) wall('up', left, top, left + CELL, top)
    }),
  )
  const center = (value) => value * CELL + CELL / 2

  return (
    <svg className="maze" viewBox={`${-MARGIN} ${-MARGIN} ${total + 2 * MARGIN} ${total + 2 * MARGIN}`} aria-hidden="true">
      <g className="walls">{walls}</g>
      <circle className="goal" cx={center(maze.goal.x)} cy={center(maze.goal.y)} r="38" />
      <text x={center(maze.goal.x)} y={center(maze.goal.y)} fontSize="42" textAnchor="middle" dominantBaseline="central">
        {TARGETS[maze.target]}
      </text>
      <rect className="player" x={center(position.x) - 26} y={center(position.y) - 26} width="52" height="52" />
    </svg>
  )
}