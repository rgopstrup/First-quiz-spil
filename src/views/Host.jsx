import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { rpc, load, save } from '../lib/supabase'
import { useGame } from '../lib/useGame'
import { SHAPES, Timer, Ranking, ranked } from './shared'

const KEY = 'quiz-host'

export default function Host() {
  const [session, setSession] = useState(() => load(localStorage, KEY))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { game, players, missing, offline, msLeft, refresh } = useGame(session?.game_id)

  const run = async (action) => {
    setBusy(true); setError('')
    try { await action() } catch (e) { setError(e.message) }
    setBusy(false)
  }
  const create = () => run(async () => {
    const s = await rpc('create_game')
    save(localStorage, KEY, s); setSession(s)
  })
  const call = (name) => () => run(async () => {
    await rpc(name, { p_game: session.game_id, p_token: session.host_token })
    await refresh()
  })

  const notices = (
    <>
      {error && <p className="error">{error}</p>}
      {offline && <p className="error">Ingen forbindelse – prøver igen…</p>}
    </>
  )

  if (!session || missing) {
    return (
      <main className="screen center">
        <h1>Vær vært</h1>
        <p>Vis denne skærm for alle. Spillerne svarer på deres mobiler.</p>
        <button className="primary" onClick={create} disabled={busy}>Opret spilrum</button>
        {notices}
      </main>
    )
  }
  if (!game) return <main className="screen center"><p>Henter spillet…</p>{notices}</main>

  const newRoom = (
    <button className="link" onClick={() => { save(localStorage, KEY, null); setSession(null) }}>Nyt spilrum</button>
  )

  if (game.status === 'lobby') {
    return (
      <main className="screen host">
        <Join code={game.code} />
        <h2>{players.length} {players.length === 1 ? 'spiller' : 'spillere'}</h2>
        <ul className="chips">{players.map((p) => <li key={p.id}>{p.name}</li>)}</ul>
        <button className="primary" onClick={call('start_game')} disabled={busy || players.length === 0}>Start spillet</button>
        {notices}
        {newRoom}
      </main>
    )
  }

  if (game.status === 'finished') {
    const winners = ranked(players).filter((p) => p.place === 1)
    return (
      <main className="screen host">
        <p className="eyebrow">{winners.length > 1 ? 'Uafgjort! Vinderne er' : 'Vinderen er'}</p>
        <h1 className="winner">🏆 {winners.map((w) => w.name).join(' og ')}</h1>
        <Ranking players={players} />
        <button className="primary" onClick={call('restart_game')} disabled={busy}>Spil igen</button>
        {notices}
        {newRoom}
      </main>
    )
  }

  const reveal = game.status === 'reveal'
  return (
    <main className="screen host">
      <header className="status">
        <span>Spørgsmål {game.current_question} af {game.question_count}</span>
        <span>{reveal ? 'Facit' : `${game.answered_count} af ${players.length} har svaret`}</span>
      </header>
      {!reveal && <Timer msLeft={msLeft} />}
      <h1 className="question">{game.question}</h1>
      <div className="options">
        {game.options.map((text, i) => (
          <div key={i} className={`option c${i}` + (reveal ? (i === game.correct_index ? ' correct' : ' dim') : '')}>
            <span>{SHAPES[i]}</span>
            <span className="text">{text}</span>
            {reveal && <b>{i === game.correct_index ? '✓ ' : ''}{game.answer_counts[i]}</b>}
          </div>
        ))}
      </div>
      {reveal && <Ranking players={players} limit={5} />}
      {notices}
    </main>
  )
}

function Join({ code }) {
  const url = `${location.origin}${location.pathname}#/play?code=${code}`
  const [qr, setQr] = useState('')
  useEffect(() => { QRCode.toDataURL(url, { width: 480, margin: 1 }).then(setQr) }, [url])
  return (
    <section className="join">
      {qr && <img src={qr} alt="QR-kode til spilrummet" />}
      <div>
        <p>Scan koden, eller gå til</p>
        <p className="url">{`${location.host}${location.pathname}`}</p>
        <p>og indtast</p>
        <p className="code">{code}</p>
      </div>
    </section>
  )
}
