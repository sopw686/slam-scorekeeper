import { useEffect, useState } from 'react'
import { useStore, uid } from '../store'
import { fmtClock } from '../engine'
import type { AudienceBg, EventMode, ViolationType } from '../types'

export const AUDIENCE_BGS: { id: AudienceBg; label: string }[] = [
  { id: 'classic', label: 'Classic — warm spotlight' },
  { id: 'aurora', label: 'Aurora — drifting northern lights' },
  { id: 'ember', label: 'Ember — smoldering reds' },
  { id: 'tidal', label: 'Tidal — deep ocean blues' },
  { id: 'violet', label: 'Violet — electric haze' },
  { id: 'meadow', label: 'Meadow — soft greens' },
]

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** NorthBeast 4x4 rotations: every team performs once per rotation */
const TEAM_ROTATIONS: { name: string; order: number[] }[] = [
  { name: 'Rotation 1 · ABCD', order: [0, 1, 2, 3] },
  { name: 'Rotation 2 · CADB', order: [2, 0, 3, 1] },
  { name: 'Rotation 3 · DCBA', order: [3, 2, 1, 0] },
  { name: 'Rotation 4 · BADC', order: [1, 0, 3, 2] },
]

export function EventSetup() {
  const { state, dispatch } = useStore()
  const { config, participants, rounds } = state
  const team = config.mode === 'team'
  const noun = team ? 'team' : 'poet'
  const [newPoet, setNewPoet] = useState('')
  const [newRoundName, setNewRoundName] = useState(`Round ${rounds.length + 1}`)
  const [newAdvance, setNewAdvance] = useState<number | null>(null)
  const [newViolation, setNewViolation] = useState({ label: '', deduction: 1 })

  const setConfig = (patch: Partial<typeof config>) =>
    dispatch({ type: 'set-config', config: { ...config, ...patch } })
  const setTime = (patch: Partial<typeof config.timeRules>) =>
    setConfig({ timeRules: { ...config.timeRules, ...patch } })

  const addPoet = () => {
    const name = newPoet.trim()
    if (!name) return
    if (team && participants.length >= 4) return
    dispatch({ type: 'add-participant', name })
    setNewPoet('')
  }

  const defaultAdvance = (n: number) => (team ? n : Math.max(1, Math.ceil(n / 2)))

  const addRound = (order: 'roster' | 'random') => {
    const ids = participants.map((p) => p.id)
    dispatch({
      type: 'add-round',
      name: newRoundName.trim() || `Round ${rounds.length + 1}`,
      participantIds: order === 'random' ? shuffle(ids) : ids,
      advanceCount: Math.min(ids.length, newAdvance ?? defaultAdvance(ids.length)),
    })
    setNewRoundName(`Round ${rounds.length + 2}`)
    setNewAdvance(null)
  }

  const addRotations = () => {
    const ids = shuffle(participants.map((p) => p.id))
    dispatch({
      type: 'build-rotations',
      rotations: TEAM_ROTATIONS.map((rot) => ({
        name: rot.name,
        participantIds: rot.order.map((i) => ids[i]),
      })),
    })
  }

  // a 4x4 team bout always has the same shape — build it as soon as 4 teams exist
  useEffect(() => {
    if (team && participants.length === 4 && rounds.length === 0) addRotations()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team, participants.length, rounds.length])

  const updateViolation = (id: string, patch: Partial<ViolationType>) =>
    setConfig({
      violationTypes: config.violationTypes.map((v) => (v.id === id ? { ...v, ...patch } : v)),
    })

  const addCustomViolation = () => {
    const label = newViolation.label.trim()
    if (!label) return
    setConfig({
      violationTypes: [
        ...config.violationTypes,
        { id: uid('vio'), kind: 'custom', label, deduction: newViolation.deduction },
      ],
    })
    setNewViolation({ label: '', deduction: 1 })
  }

  const t = config.timeRules
  const exampleOneStep = fmtClock(t.limitSec + t.graceSec + Math.min(3, t.stepSec))
  const exampleTwoStep = fmtClock(t.limitSec + t.graceSec + t.stepSec + Math.min(9, t.stepSec))

  return (
    <div>
      <span className="kicker">Before the show</span>
      <h2>Event Setup</h2>
      <p className="hint">
        NorthBeast-style defaults — five judges, drop high &amp; low, 3:00 + 0:10 grace, −0.5 per 10
        seconds over — all overridable per event.
      </p>

      <div className="card">
        <h3>Competition format</h3>
        <div className="row">
          {(['individual', 'team'] as EventMode[]).map((m) => (
            <label key={m} className="check" style={{ marginBottom: 0 }}>
              <input
                type="radio"
                name="mode"
                checked={config.mode === m}
                onChange={() => setConfig({ mode: m })}
              />
              {m === 'individual' ? 'Individual slam' : 'Team slam (bout)'}
            </label>
          ))}
        </div>
        <p className="hint" style={{ margin: '0.6rem 0 0' }}>
          {team
            ? 'Team bout (4x4): exactly 4 teams, 4 rotations. Every team performs once per rotation, the rotation order rotates automatically (ABCD · CADB · DCBA · BADC), and the highest summed total across all 4 rotations wins. Add your 4 teams below — the rotations build themselves.'
            : 'Individual slam: each round is ranked on its own and the top N advance to the next round.'}
        </p>
      </div>

      <div className="grid-2">
        <div className="card">
          <h3>Event</h3>
          <label className="field">
            <span className="lbl">Event name</span>
            <input
              type="text"
              value={config.name}
              onChange={(e) => setConfig({ name: e.target.value })}
            />
          </label>
          <label className="field">
            <span className="lbl">Judges on the panel</span>
            <input
              type="number"
              min={1}
              max={9}
              value={config.judgeCount}
              onChange={(e) => setConfig({ judgeCount: Math.max(1, Number(e.target.value) || 1) })}
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={config.dropHigh}
              onChange={(e) => setConfig({ dropHigh: e.target.checked })}
            />
            Drop the highest score
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={config.dropLow}
              onChange={(e) => setConfig({ dropLow: e.target.checked })}
            />
            Drop the lowest score
          </label>
          <label className="field">
            <span className="lbl">Minimum judges before dropping</span>
            <input
              type="number"
              min={3}
              value={config.minJudgesToDrop}
              onChange={(e) =>
                setConfig({ minJudgesToDrop: Math.max(3, Number(e.target.value) || 3) })
              }
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={config.tieBreak.useRawSum}
              onChange={(e) =>
                setConfig({ tieBreak: { ...config.tieBreak, useRawSum: e.target.checked } })
              }
            />
            Break ties by un-dropped sum of all scores
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={config.tieBreak.advanceBothOnTie}
              onChange={(e) =>
                setConfig({ tieBreak: { ...config.tieBreak, advanceBothOnTie: e.target.checked } })
              }
            />
            If still tied at the cutoff, advance everyone tied
          </label>
          <p className="hint" style={{ margin: '0.4rem 0 0' }}>
            Still tied after both rules? Add a tie-breaker round from the Results tab — the tied{' '}
            {noun}s each perform once more.
          </p>
        </div>

        <div className="card">
          <h3>Time rules</h3>
          <p className="hint" style={{ marginBottom: '0.8rem' }}>
            A piece may run to the limit plus the whole grace period with no penalty. The first
            second past grace starts a −{t.penaltyPerStep} deduction, and another −
            {t.penaltyPerStep} for each further {t.stepSec}s (a partial step counts as a full one).
            With the current settings, {exampleOneStep} loses {t.penaltyPerStep.toFixed(1)} and{' '}
            {exampleTwoStep} loses {(t.penaltyPerStep * 2).toFixed(1)}. The hard stop is when the
            host must cut the piece off — it adds no extra deduction. Time penalties apply
            automatically from the saved time.
          </p>
          <label className="field">
            <span className="lbl">Time limit (seconds)</span>
            <input
              type="number"
              min={30}
              step={10}
              value={t.limitSec}
              onChange={(e) => setTime({ limitSec: Number(e.target.value) || 180 })}
            />
          </label>
          <label className="field">
            <span className="lbl">Grace period (seconds) — NorthBeast: 10, finals stage 20</span>
            <input
              type="number"
              min={0}
              value={t.graceSec}
              onChange={(e) => setTime({ graceSec: Number(e.target.value) || 0 })}
            />
          </label>
          <label className="field">
            <span className="lbl">Penalty per step</span>
            <input
              type="number"
              min={0}
              step={0.5}
              value={t.penaltyPerStep}
              onChange={(e) => setTime({ penaltyPerStep: Number(e.target.value) || 0 })}
            />
          </label>
          <label className="field">
            <span className="lbl">Step length (seconds)</span>
            <input
              type="number"
              min={1}
              value={t.stepSec}
              onChange={(e) => setTime({ stepSec: Math.max(1, Number(e.target.value) || 10) })}
            />
          </label>
          <label className="field">
            <span className="lbl">Hard stop (seconds, 0 = none)</span>
            <input
              type="number"
              min={0}
              step={10}
              value={t.hardStopSec ?? 0}
              onChange={(e) => {
                const v = Number(e.target.value) || 0
                setTime({ hardStopSec: v > 0 ? v : null })
              }}
            />
          </label>
        </div>

        <div className="card">
          <h3>Violation types</h3>
          <p className="hint">
            Each type shows up as its own checkbox in Round Control — a prop violation is logged
            separately from a costume violation. NorthBeast values: prop, costume, and music −1.0
            each; skipping the provided mic −0.5. Time penalties apply automatically.
          </p>
          {config.violationTypes.map((v) => (
            <div key={v.id} className="row" style={{ marginBottom: '0.7rem' }}>
              <input
                type="text"
                style={{ flex: 2, minWidth: '8rem' }}
                value={v.label}
                onChange={(e) => updateViolation(v.id, { label: e.target.value })}
              />
              <input
                type="number"
                style={{ width: '5rem' }}
                min={0}
                step={0.5}
                value={v.deduction}
                title="Deduction"
                onChange={(e) => updateViolation(v.id, { deduction: Number(e.target.value) || 0 })}
              />
              {v.kind === 'prop' && (
                <label className="check" style={{ marginBottom: 0 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(v.retroactive)}
                    onChange={(e) => updateViolation(v.id, { retroactive: e.target.checked })}
                  />
                  Intentional rescores to lowest − 2
                </label>
              )}
              <button
                className="btn danger small"
                title="Remove violation type"
                onClick={() =>
                  setConfig({
                    violationTypes: config.violationTypes.filter((t2) => t2.id !== v.id),
                  })
                }
              >
                ✕
              </button>
            </div>
          ))}
          <div className="row">
            <input
              type="text"
              placeholder="Custom violation label"
              style={{ flex: 2, minWidth: '8rem' }}
              value={newViolation.label}
              onChange={(e) => setNewViolation({ ...newViolation, label: e.target.value })}
            />
            <input
              type="number"
              style={{ width: '5rem' }}
              min={0}
              step={0.5}
              value={newViolation.deduction}
              onChange={(e) =>
                setNewViolation({ ...newViolation, deduction: Number(e.target.value) || 0 })
              }
            />
            <button className="btn ghost small" onClick={addCustomViolation}>
              Add
            </button>
          </div>
        </div>

        <div className="card">
          <h3>
            {team
              ? `Teams · ${participants.length} of 4`
              : `Roster · ${participants.length} poet${participants.length === 1 ? '' : 's'}`}
          </h3>
          <div className="row" style={{ marginBottom: '0.8rem' }}>
            <input
              type="text"
              placeholder={team ? (participants.length >= 4 ? 'Bout is full (4 teams)' : 'Team name') : 'Poet name'}
              style={{ flex: 1 }}
              disabled={team && participants.length >= 4}
              value={newPoet}
              onChange={(e) => setNewPoet(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addPoet()}
            />
            <button className="btn" disabled={team && participants.length >= 4} onClick={addPoet}>
              Add
            </button>
          </div>
          <ul className="roster">
            {participants.map((p, i) => (
              <li key={p.id}>
                <span className="num">{i + 1}</span>
                <input
                  type="text"
                  className="inline-edit"
                  value={p.name}
                  onChange={(e) =>
                    dispatch({ type: 'rename-participant', id: p.id, name: e.target.value })
                  }
                />
                <button
                  className="btn danger small"
                  onClick={() => dispatch({ type: 'remove-participant', id: p.id })}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="card">
          <h3>{team ? 'Rotations' : 'Rounds'}</h3>
          {rounds.length === 0 && (
            <p className="hint">
              {team
                ? 'The 4 rotations appear automatically once all 4 teams are added.'
                : 'No rounds yet. Add the roster first, then create one.'}
            </p>
          )}
          <ul className="roster">
            {rounds.map((r) => (
              <li key={r.id}>
                <span className="name">
                  {r.name}{' '}
                  <span className={`pill ${r.status === 'closed' ? 'dim' : r.status === 'live' ? 'amber' : 'mint'}`}>
                    {r.status}
                  </span>
                  {r.isTiebreaker && <span className="pill amber"> tie-breaker</span>}
                </span>
                {team ? (
                  <span className="lbl" style={{ marginBottom: 0 }}>
                    {r.readingOrder.length} teams
                  </span>
                ) : (
                  <label className="lbl row" style={{ marginBottom: 0, gap: '0.4rem' }}>
                    top
                    <input
                      type="number"
                      min={0}
                      max={r.readingOrder.length}
                      value={r.advanceCount}
                      style={{ width: '4rem' }}
                      onChange={(e) =>
                        dispatch({
                          type: 'update-round',
                          roundId: r.id,
                          patch: {
                            advanceCount: Math.max(
                              0,
                              Math.min(r.readingOrder.length, Number(e.target.value) || 0),
                            ),
                          },
                        })
                      }
                    />
                    of {r.readingOrder.length} advance
                  </label>
                )}
                {r.status === 'setup' && (
                  <button
                    className="btn danger small"
                    onClick={() => dispatch({ type: 'delete-round', roundId: r.id })}
                  >
                    ✕
                  </button>
                )}
              </li>
            ))}
          </ul>
          {!team && (
            <div className="row" style={{ marginTop: '0.8rem' }}>
              <input
                type="text"
                style={{ flex: 1, minWidth: '8rem' }}
                value={newRoundName}
                onChange={(e) => setNewRoundName(e.target.value)}
              />
              <label className="lbl row" style={{ marginBottom: 0, gap: '0.4rem' }}>
                top
                <input
                  type="number"
                  min={0}
                  max={participants.length}
                  placeholder={String(defaultAdvance(participants.length))}
                  value={newAdvance ?? ''}
                  style={{ width: '4rem' }}
                  onChange={(e) =>
                    setNewAdvance(e.target.value === '' ? null : Math.max(0, Number(e.target.value)))
                  }
                />
                advance
              </label>
              <button className="btn ghost" disabled={participants.length === 0} onClick={() => addRound('roster')}>
                Roster order
              </button>
              <button className="btn" disabled={participants.length === 0} onClick={() => addRound('random')}>
                Random draw
              </button>
            </div>
          )}
          {team && (
            <div className="row" style={{ marginTop: '0.8rem' }}>
              <button
                className="btn ghost"
                disabled={participants.length !== 4}
                title={participants.length !== 4 ? 'Needs exactly 4 teams' : 'Clears un-started rotations and redraws who is A, B, C, D'}
                onClick={addRotations}
              >
                Redraw the rotations
              </button>
            </div>
          )}
          <p className="hint" style={{ margin: '0.6rem 0 0' }}>
            {team
              ? 'Drag rows on the Score sheet to adjust an order on the night.'
              : 'Reading order can be dragged around any time on the Score sheet.'}
          </p>
        </div>

        <div className="card">
          <h3>Audience screen</h3>
          <p className="hint">
            The Audience screen ↗ opens in its own window for the projector and follows this one
            live. Pick its background art here (or from the screen itself).
          </p>
          <label className="field">
            <span className="lbl">Background</span>
            <select
              value={config.audienceBg}
              onChange={(e) => setConfig({ audienceBg: e.target.value as AudienceBg })}
            >
              {AUDIENCE_BGS.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="row" style={{ marginTop: '1rem' }}>
        <button
          className="btn danger"
          onClick={() => {
            if (window.confirm('Reset the entire event? All rounds and scores will be lost.')) {
              dispatch({ type: 'reset-event' })
            }
          }}
        >
          Reset event
        </button>
      </div>
    </div>
  )
}
