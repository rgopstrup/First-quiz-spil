import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase, rpc } from './supabase'

// Holder spil og spillere opdateret på alle enheder. Realtime giver besked om
// ændringer, og en langsom genhentning dækker over tabte forbindelser.
export function useGame(gameId) {
  const [game, setGame] = useState(null)
  const [players, setPlayers] = useState([])
  const [missing, setMissing] = useState(false)
  const [offline, setOffline] = useState(false)
  const [now, setNow] = useState(Date.now())
  const offset = useRef(0) // serverens ur minus enhedens ur
  const latest = useRef(0)

  const refresh = useCallback(async () => {
    if (!gameId) return
    const request = ++latest.current
    const [g, p] = await Promise.all([
      supabase.from('games').select('*').eq('id', gameId).maybeSingle(),
      supabase.from('players').select('*').eq('game_id', gameId).order('score', { ascending: false }).order('joined_at'),
    ])
    if (request !== latest.current) return // et nyere svar er på vej
    setOffline(Boolean(g.error || p.error))
    if (g.error || p.error) return
    setMissing(!g.data)
    setGame(g.data)
    setPlayers(p.data)
  }, [gameId])

  useEffect(() => {
    setGame(null); setPlayers([]); setMissing(false)
    if (!gameId) return
    let pending = null
    const soon = () => { pending ??= setTimeout(() => { pending = null; refresh() }, 100) }
    const channel = supabase
      .channel(`game-${gameId}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'games', filter: `id=eq.${gameId}` }, soon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'players', filter: `game_id=eq.${gameId}` }, soon)
      .subscribe((status) => { if (status === 'SUBSCRIBED') refresh() })
    refresh()
    const poll = setInterval(refresh, 3000)
    document.addEventListener('visibilitychange', soon)
    return () => {
      clearInterval(poll)
      clearTimeout(pending)
      document.removeEventListener('visibilitychange', soon)
      supabase.removeChannel(channel)
    }
  }, [gameId, refresh])

  useEffect(() => {
    const sync = async () => {
      const before = Date.now()
      try {
        const server = new Date(await rpc('server_time')).getTime()
        offset.current = server - (before + Date.now()) / 2
      } catch { /* behold forrige værdi */ }
    }
    sync()
    const clock = setInterval(() => setNow(Date.now()), 200)
    const resync = setInterval(sync, 60000)
    return () => { clearInterval(clock); clearInterval(resync) }
  }, [])

  const msLeft = game?.phase_ends_at
    ? Math.max(0, new Date(game.phase_ends_at).getTime() - (now + offset.current))
    : 0

  // Når tiden er gået, beder vi serveren skifte fase. Serveren tjekker selv tiden.
  const expired = Boolean(game?.phase_ends_at) && msLeft === 0
  useEffect(() => {
    if (!expired) return
    const tick = () => rpc('tick', { p_game: gameId }).then(refresh).catch(() => {})
    const first = setTimeout(tick, 250 + Math.random() * 300)
    const again = setInterval(tick, 1500)
    return () => { clearTimeout(first); clearInterval(again) }
  }, [expired, game?.phase_ends_at, gameId, refresh])

  return { game, players, missing, offline, secondsLeft: Math.ceil(msLeft / 1000), msLeft, refresh }
}
