import { useStore } from '../store'
import { fmtClock, timePenalty, timerElapsed } from '../engine'
import { useTimerNow } from './RoundControl'

/**
 * Always-visible corner timer so the clock survives tab toggles. Start/stop
 * and Save time work from any page; the saved time lands on the poet the
 * timer was started for.
 */
export function FloatingTimer() {
  const { state, dispatch } = useStore()
  const { timer, config } = state
  const round = state.rounds.find((r) => r.id === state.activeRoundId)
  const currentId = round?.readingOrder[round.currentIndex]
  const running = timer.startedAt !== null
  const now = useTimerNow(running)

  if (!round || round.status !== 'live' || !currentId) return null

  const active = timer.roundId !== null
  const targetRound = active ? state.rounds.find((r) => r.id === timer.roundId) : round
  const targetId = active ? timer.participantId! : currentId
  const poet = state.participants.find((p) => p.id === targetId)
  const elapsed = active ? timerElapsed(timer, now) : 0
  const penalty = timePenalty(elapsed, config.timeRules)
  const inGrace =
    elapsed > config.timeRules.limitSec &&
    elapsed <= config.timeRules.limitSec + config.timeRules.graceSec

  const saveTime = () => {
    if (!targetRound || !timer.participantId || !timer.roundId) return
    const sec = Math.round(timerElapsed(timer, Date.now()))
    dispatch({ type: 'timer-stop', at: Date.now() })
    dispatch({ type: 'set-elapsed', roundId: timer.roundId, participantId: timer.participantId, elapsedSec: sec })
    const status = targetRound.performances[timer.participantId]?.status
    if (status === 'performing' || status === 'pending') {
      dispatch({ type: 'set-perf-status', roundId: timer.roundId, participantId: timer.participantId, status: 'scoring' })
    }
    dispatch({ type: 'timer-reset' })
  }

  return (
    <div className="floating-timer">
      <span className="ft-poet">{poet?.name ?? '—'}</span>
      <span className={`ft-clock ${penalty > 0 ? 'penalty' : inGrace ? 'grace' : ''}`}>
        {fmtClock(elapsed)}
      </span>
      {!running ? (
        <button
          className="btn small"
          onClick={() =>
            dispatch({ type: 'timer-start', roundId: round.id, participantId: currentId, at: Date.now() })
          }
        >
          {active && timer.accumulatedSec > 0 ? 'Resume' : 'Start'}
        </button>
      ) : (
        <button className="btn danger small" onClick={() => dispatch({ type: 'timer-stop', at: Date.now() })}>
          Stop
        </button>
      )}
      {active && (running || timer.accumulatedSec > 0) && (
        <button className="btn small" onClick={saveTime}>
          Save time
        </button>
      )}
    </div>
  )
}
