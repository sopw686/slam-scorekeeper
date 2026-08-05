import { useState } from 'react'
import { useStore, uid } from '../store'
import type { ViolationType } from '../types'

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export function EventSetup() {
  const { state, dispatch } = useStore()
  const { config, participants, rounds } = state
  const [newPoet, setNewPoet] = useState('')
  const [newRoundName, setNewRoundName] = useState(`Round ${rounds.length + 1}`)
  const [newViolation, setNewViolation] = useState({ label: '', deduction: 1 })

  const setConfig = (patch: Partial<typeof config>) =>
    dispatch({ type: 'set-config', config: { ...config, ...patch } })
  const setTime = (patch: Partial<typeof config.timeRules>) =>
    setConfig({ timeRules: { ...config.timeRules, ...patch } })

  const addPoet = () => {
    const name = newPoet.trim()
    if (!name) return
    dispatch({ type: 'add-participant', name })
    setNewPoet('')
  }

  const addRound = (order: 'roster' | 'random') => {
    const ids = participants.map((p) => p.id)
    dispatch({
      type: 'add-round',
      name: newRoundName.trim() || `Round ${rounds.length + 1}`,
      participantIds: order === 'random' ? shuffle(ids) : ids,
      advanceCount: Math.max(1, Math.ceil(ids.length / 2)),
    })
    setNewRoundName(`Round ${rounds.length + 2}`)
  }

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

  return (
    <div>
      <span className="kicker">Before the show</span>
      <h2>Event Setup</h2>
      <p className="hint">
        Sane slam defaults — five judges, drop high &amp; low, 3:00 + 0:10 grace, −0.5 per 10
        seconds over — all overridable per event.
      </p>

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
              checked={config.dropHighLow}
              onChange={(e) => setConfig({ dropHighLow: e.target.checked })}
            />
            Drop highest &amp; lowest score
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
        </div>

        <div className="card">
          <h3>Time rules</h3>
          <label className="field">
            <span className="lbl">Time limit (seconds)</span>
            <input
              type="number"
              min={30}
              step={10}
              value={config.timeRules.limitSec}
              onChange={(e) => setTime({ limitSec: Number(e.target.value) || 180 })}
            />
          </label>
          <label className="field">
            <span className="lbl">Grace period (seconds)</span>
            <input
              type="number"
              min={0}
              value={config.timeRules.graceSec}
              onChange={(e) => setTime({ graceSec: Number(e.target.value) || 0 })}
            />
          </label>
          <label className="field">
            <span className="lbl">Penalty per step</span>
            <input
              type="number"
              min={0}
              step={0.5}
              value={config.timeRules.penaltyPerStep}
              onChange={(e) => setTime({ penaltyPerStep: Number(e.target.value) || 0 })}
            />
          </label>
          <label className="field">
            <span className="lbl">Step length (seconds)</span>
            <input
              type="number"
              min={1}
              value={config.timeRules.stepSec}
              onChange={(e) => setTime({ stepSec: Math.max(1, Number(e.target.value) || 10) })}
            />
          </label>
          <label className="field">
            <span className="lbl">Hard stop (seconds, 0 = none)</span>
            <input
              type="number"
              min={0}
              step={10}
              value={config.timeRules.hardStopSec ?? 0}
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
            Time penalties apply automatically from the timer. Everything below is logged by hand
            against a specific poet.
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
              {v.kind === 'custom' && (
                <button
                  className="btn danger small"
                  onClick={() =>
                    setConfig({
                      violationTypes: config.violationTypes.filter((t) => t.id !== v.id),
                    })
                  }
                >
                  ✕
                </button>
              )}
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
          <h3>Roster · {participants.length} poets</h3>
          <div className="row" style={{ marginBottom: '0.8rem' }}>
            <input
              type="text"
              placeholder="Poet name"
              style={{ flex: 1 }}
              value={newPoet}
              onChange={(e) => setNewPoet(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addPoet()}
            />
            <button className="btn" onClick={addPoet}>
              Add
            </button>
          </div>
          <ul className="roster">
            {participants.map((p, i) => (
              <li key={p.id}>
                <span className="num">{i + 1}</span>
                <span className="name">{p.name}</span>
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
          <h3>Rounds</h3>
          {rounds.length === 0 && (
            <p className="hint">No rounds yet. Add the roster first, then create a round.</p>
          )}
          <ul className="roster">
            {rounds.map((r) => (
              <li key={r.id}>
                <span className="name">
                  {r.name}{' '}
                  <span className={`pill ${r.status === 'closed' ? 'dim' : r.status === 'live' ? 'amber' : 'mint'}`}>
                    {r.status}
                  </span>
                </span>
                <span className="lbl" style={{ marginBottom: 0 }}>
                  {r.readingOrder.length} poets · top {r.advanceCount} advance
                </span>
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
          <div className="row" style={{ marginTop: '0.8rem' }}>
            <input
              type="text"
              style={{ flex: 1, minWidth: '8rem' }}
              value={newRoundName}
              onChange={(e) => setNewRoundName(e.target.value)}
            />
            <button className="btn ghost" disabled={participants.length === 0} onClick={() => addRound('roster')}>
              Roster order
            </button>
            <button className="btn" disabled={participants.length === 0} onClick={() => addRound('random')}>
              Random draw
            </button>
          </div>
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
