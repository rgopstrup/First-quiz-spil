import { useEffect, useState } from 'react'
import { rpc, load, save } from '../lib/supabase'
import { useGame } from '../lib/useGame'
import { SHAPES, Timer, Ranking, ranked } from './shared'

const KEY = 'quiz-player'

export default function Play({ code }) {
  // sessionStorage: overlever genindlæsning, og hver fane er sin egen spiller.
  const [session, setSession] = useState(() => {
    const saved = load(sessionStorage, KEY)
    return saved && (!code || saved.code === code) ? saved : null
  })
  const { game, players, missing, offline, msLeft, refresh } = useGame(session?.game_id)
  const me = players.find((p) => p.id === session?.player_id)

  const leave = () => { save(sessionStorage, KEY, null); setSession(null) }

  if (!session || missing) {
    return <JoinForm initialCode={code} onJoin={(s) => { save(sessionStorage, KEY, s); setSession(s) }} />
  }
  if (!game || !me) return <main className="screen center"><p>Henter spillet…</p></main>

  return (
    <main className="screen player">
      <header className="status"><span>{me.name}</span><span>{me.score} point</span></header>
      {offline && <p className="error">Ingen forbindelse – prøver igen…</p>}
      {game.status === 'lobby' && (
        <div className="center grow">
          <h1>Du er med! 🎉</h1>
          <p>Vent på, at værten starter spillet.</p>
          <button className="link" onClick={leave}>Forlad</button>
        </div>
      )}
      {(game.status === 'question' || game.status === 'reveal') && (
        <Question key={game.current_question} game={game} me={me} session={session} msLeft={msLeft} refresh={refresh} />
      )}
      {game.status === 'finished' && (
        <div className="center">
          <h1>{ranked(players).find((p) => p.id === me.id).place === 1 ? '🏆 Du vandt!' : `Du blev nr. ${ranked(players).find((p) => p.id === me.id).place}`}</h1>
          <Ranking players={players} highlight={me.id} />
          <button className="link" onClick={leave}>Deltag i et nyt spil</button>
        </div>
      )}
    </main>
  )
}

function Question({ game, me, session, msLeft, refresh }) {
  const [choice, setChoice] = useState(null)
  const [error, setError] = useState('')
  const position = game.current_question
  const reveal = game.status === 'reveal'
  const credentials = { p_player: session.player_id, p_token: session.player_token, p_position: position }

  // Hent et tidligere svar, hvis mobilen er blevet genindlæst.
  useEffect(() => {
    rpc('my_answer', credentials).then((c) => { if (c !== null) setChoice(c) }).catch(() => {})
  }, [])

  const answer = async (i) => {
    setChoice(i); setError('') // markeres straks
    try {
      await rpc('submit_answer', { ...credentials, p_choice: i })
      refresh()
    } catch (e) {
      setChoice(null); setError(e.message)
    }
  }

  return (
    <>
      <p className="eyebrow">Spørgsmål {position} af {game.question_count}</p>
      {!reveal && <Timer msLeft={msLeft} />}
      <h2>{game.question}</h2>
      <div className="options">
        {game.options.map((text, i) => {
          let state = choice === i ? ' picked' : choice === null ? '' : ' dim'
          if (reveal) state = (i === game.correct_index ? ' correct' : ' dim') + (choice === i ? ' picked' : '')
          return (
            <button key={i} className={`option c${i}${state}`} aria-pressed={choice === i}
              disabled={reveal || choice !== null || msLeft === 0} onClick={() => answer(i)}>
              <span>{SHAPES[i]}</span>
              <span className="text">{text}</span>
              <b>{reveal && i === game.correct_index ? '✓' : choice === i ? '●' : ''}</b>
            </button>
          )
        })}
      </div>
      <p className="feedback" role="status">
        {error ? <span className="error">{error}</span>
          : reveal ? (choice === null ? 'Du nåede ikke at svare' : choice === game.correct_index ? `Rigtigt! +${me.last_points} point` : 'Forkert')
          : choice !== null ? 'Svaret er registreret' : ''}
      </p>
    </>
  )
}

function JoinForm({ initialCode, onJoin }) {
  const [code, setCode] = useState(initialCode || '')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const s = await rpc('join_game', { p_code: code, p_name: name })
      onJoin({ ...s, code: code.toUpperCase() })
    } catch (err) {
      setError(err.message); setBusy(false)
    }
  }

  return (
    <main className="screen center">
      <h1>Deltag i quizzen</h1>
      <form onSubmit={submit}>
        <label>Spilkode
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().trim())} maxLength={5}
            autoCapitalize="characters" autoComplete="off" required />
        </label>
        <label>Dit navn
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} autoComplete="nickname" required />
        </label>
        <button className="primary" disabled={busy}>Deltag</button>
      </form>
      {error && <p className="error">{error}</p>}
    </main>
  )
}
