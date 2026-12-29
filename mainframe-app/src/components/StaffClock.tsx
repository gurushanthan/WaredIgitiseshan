import { useEffect, useRef, useState, type FormEvent } from 'react'
import { apiRequest, type Bootstrap } from '../api'

type Action = 'clock_in' | 'lunch_out' | 'lunch_in' | 'clock_out'
const actions: Array<{ id: Action; label: string; variant: 'primary' | 'secondary' | 'danger' }> = [
  { id: 'clock_in', label: 'Clock in', variant: 'primary' },
  { id: 'lunch_out', label: 'Lunch out', variant: 'secondary' },
  { id: 'lunch_in', label: 'Lunch in', variant: 'secondary' },
  { id: 'clock_out', label: 'Clock out', variant: 'danger' },
]
const actionLabel: Record<Action, string> = { clock_in: 'Clocked in', lunch_out: 'Lunch started', lunch_in: 'Back from lunch', clock_out: 'Clocked out' }
const stateLabel: Record<Action, string> = { clock_in: 'Clocked in', lunch_out: 'On lunch', lunch_in: 'Back from lunch', clock_out: 'Clocked out' }
const nextActions: Record<Action, Action[]> = {
  clock_in: ['lunch_out', 'clock_out'],
  lunch_out: ['lunch_in'],
  lunch_in: ['lunch_out', 'clock_out'],
  clock_out: ['clock_in'],
}
const actionName = (action: Action) => actions.find(item => item.id === action)?.label || action

export function StaffClock() {
  const warehouseParam = new URLSearchParams(window.location.search).get('warehouse') || ''
  const [signedIn, setSignedIn] = useState<boolean | null>(null)
  const [warehouseName, setWarehouseName] = useState('')
  const [warehouseId, setWarehouseId] = useState('')
  const [staff, setStaff] = useState<Array<{ id: string; name: string }>>([])
  const [staffId, setStaffId] = useState('')
  const [pin, setPin] = useState('')
  const [tabletUser, setTabletUser] = useState('')
  const [tabletPassword, setTabletPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  // Last state this tablet has confirmed per staff member (from the clock
  // endpoint's response). Indication only — the server still validates the
  // sequence, so a stale entry can never block a valid tap.
  const [knownState, setKnownState] = useState<Record<string, Action>>({})
  const doneTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => { if (doneTimer.current) clearTimeout(doneTimer.current) }, [])

  const loadStaff = async () => {
    const suffix = warehouseParam ? `?warehouse=${encodeURIComponent(warehouseParam)}` : ''
    const result = await apiRequest<{ warehouse: { id: string; name: string } | null; staff: Array<{ id: string; name: string }> }>(`/api/public/staff${suffix}`)
    if (result.warehouse) {
      setWarehouseId(result.warehouse.id); setWarehouseName(result.warehouse.name)
      try { const saved = localStorage.getItem(`wd-clock-staff-${result.warehouse.id}`); if (saved && result.staff.some(member => member.id === saved)) setStaffId(saved) } catch { /* private mode */ }
    }
    setStaff(result.staff)
  }

  useEffect(() => {
    void (async () => {
      try {
        await apiRequest<Bootstrap>('/api/bootstrap')
        setSignedIn(true)
        await loadStaff()
      } catch { setSignedIn(false) }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const signInTablet = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('')
    try {
      await apiRequest('/api/auth/login', { method: 'POST', body: JSON.stringify({ login: tabletUser, password: tabletPassword }) })
      setTabletPassword(''); setSignedIn(true); setDone(''); await loadStaff()
    } catch (cause) { setError((cause as Error).message) } finally { setBusy(false) }
  }

  const submit = async (action: Action) => {
    if (busy || !staffId || pin.length !== 4) return
    setBusy(true); setError(''); setDone('')
    try {
      const result = await apiRequest<{ staffName: string; at: string; type?: Action; state?: Action | null }>('/api/staff/clock', { method: 'POST', body: JSON.stringify({ staffId, pin, action }) })
      const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(new Date(result.at))
      setDone(`${actionLabel[action]} — ${result.staffName} at ${time}. Thank you.`)
      setKnownState(current => ({ ...current, [staffId]: result.state || result.type || action }))
      try { if (warehouseId) localStorage.setItem(`wd-clock-staff-${warehouseId}`, staffId) } catch { /* ignore */ }
      setPin('')
      if (doneTimer.current) clearTimeout(doneTimer.current)
      doneTimer.current = setTimeout(() => { setDone(''); doneTimer.current = null }, 12000)
    } catch (cause) { const msg = (cause as Error).message; if (msg.includes('Sign in')) { setSignedIn(false); setError('Tablet session expired — sign in again (it now lasts 24 hours).') } else setError(msg) } finally { setBusy(false) }
  }

  const currentState = staffId ? knownState[staffId] : undefined
  const allowedNext = currentState ? nextActions[currentState] : []
  // Enter submits the most likely next step; the hint under the buttons says
  // which one, and every action stays available as its own tap target.
  const enterAction: Action = currentState ? allowedNext[0] : 'clock_in'
  const submitOnEnter = (event: FormEvent) => {
    event.preventDefault()
    void submit(enterAction)
  }

  return <main className="auth-screen staff-clock-screen">
    <section className="auth-card staff-clock-card staff-clock-tablet-card">
      <img className="auth-brand-logo staff-clock-logo" src="./header-logo.png" alt="WareDigitise"/>
      <div className="auth-kicker">STAFF TIME CLOCK</div>
      <h1>Clock in &amp; out</h1>
      {signedIn === null && <p className="auth-description">Connecting this tablet…</p>}
      {signedIn === false && <>
        <p className="auth-description">Warehouse tablet sign-in — one username &amp; password for this device (created by your admin in People &amp; access). Sign in once each morning; staff then clock in with their own name + 4-digit PIN. This is the Staff time clock for attendance — stock work happens in the Staff App.</p>
        {error && <div className="auth-error" role="alert" aria-live="assertive">{error}</div>}
        <form className="auth-form staff-clock-signin-form" onSubmit={event => void signInTablet(event)}>
          <label>Tablet username<input required autoComplete="username" value={tabletUser} onChange={event => setTabletUser(event.target.value)} placeholder="e.g. clock.leeds"/></label>
          <label>Tablet password<input required type="password" autoComplete="current-password" value={tabletPassword} onChange={event => setTabletPassword(event.target.value)} placeholder="Tablet password"/></label>
          <button type="submit" className="auth-submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in this tablet →'}</button>
        </form>
      </>}
      {signedIn === true && <>
        <p className="auth-description">{warehouseName ? `Warehouse: ${warehouseName}. ` : ''}Pick your name, enter your 4-digit PIN, then tap the right button. Your supervisor sees your hours and lunch break automatically.</p>
        <div className="staff-clock-feedback">
          {error && <div className="auth-error" role="alert" aria-live="assertive">{error}</div>}
          {done && <div className="staff-clock-done" role="status" aria-live="polite">✓ {done}</div>}
        </div>
        <form className="auth-form staff-clock-form" onSubmit={submitOnEnter}>
          <label>Your name<select required value={staffId} onChange={event => setStaffId(event.target.value)}><option value="">Choose your name</option>{staff.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
          {staffId && <p className="clock-state staff-clock-state" aria-live="polite">
            {currentState
              ? <>Current state: <strong>{stateLabel[currentState]}</strong>. Next: {allowedNext.map(actionName).join(' or ')}.</>
              : 'Tap the action that matches where you are in your shift — we check it against your last tap.'}
          </p>}
          <div className="pin-field">
            <label htmlFor="staff-clock-pin">Your 4-digit PIN</label>
            <input id="staff-clock-pin" required inputMode="numeric" autoComplete="off" type="password" maxLength={4} pattern="[0-9]{4}" value={pin} onChange={event => setPin(event.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="••••" className="staff-clock-pin" aria-describedby="staff-clock-pin-hint"/>
            <div className="pin-dots" aria-hidden="true">{[0, 1, 2, 3].map(index => <span key={index} className={index < pin.length ? 'pin-dot filled' : 'pin-dot'}/>)}</div>
            <span id="staff-clock-pin-hint" className="pin-hint">{pin.length === 0 ? 'Enter your 4-digit PIN' : pin.length < 4 ? `${4 - pin.length} more ${4 - pin.length === 1 ? 'digit' : 'digits'}` : 'PIN complete — tap your action below, or press Enter to ' + actionName(enterAction).toLowerCase()}</span>
          </div>
          <div className="staff-clock-actions clock-actions">{actions.map(action => {
            const isCurrent = currentState === action.id
            const isNext = allowedNext.includes(action.id)
            const className = ['staff-clock-btn', `staff-clock-btn-${action.variant}`, isCurrent ? 'is-current' : '', isNext ? 'is-next' : ''].filter(Boolean).join(' ')
            const content = <><span className="staff-clock-btn-label">{action.label}</span>{isCurrent && <span className="staff-clock-btn-state">Current</span>}</>
            // The Enter action is the form's submit button so keyboard
            // submission and tapping it take the exact same path.
            return action.id === enterAction
              ? <button key={action.id} type="submit" className={className} disabled={busy || !staffId || pin.length !== 4} aria-current={isCurrent || undefined}>{content}</button>
              : <button key={action.id} type="button" className={className} disabled={busy || !staffId || pin.length !== 4} aria-current={isCurrent || undefined} onClick={() => void submit(action.id)}>{content}</button>
          })}</div>
          <p className="auth-delivery-note">Forgot your PIN? Ask your warehouse admin — they can issue a new one in People &amp; access.</p>
        </form>
      </>}
    </section>
  </main>
}
