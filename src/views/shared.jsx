export const SHAPES = ['▲', '◆', '●', '■']

export function Timer({ msLeft }) {
  const share = Math.min(1, msLeft / 20000)
  return (
    <div className={'timer' + (msLeft <= 5000 ? ' low' : '')} role="timer">
      <div className="bar"><div style={{ width: `${share * 100}%` }} /></div>
      <b>{Math.ceil(msLeft / 1000)}</b>
    </div>
  )
}

export function Ranking({ players, limit, highlight }) {
  const rows = ranked(players)
  return (
    <ol className="ranking">
      {rows.slice(0, limit ?? rows.length).map((p) => (
        <li key={p.id} className={p.id === highlight ? 'me' : ''}>
          <span className="place">{p.place}</span>
          <span className="name">{p.name}</span>
          <span className="score">{p.score}</span>
        </li>
      ))}
    </ol>
  )
}

// Samme point giver samme placering.
export function ranked(players) {
  const sorted = [...players].sort((a, b) => b.score - a.score)
  return sorted.map((p) => ({ ...p, place: 1 + sorted.findIndex((o) => o.score === p.score) }))
}
