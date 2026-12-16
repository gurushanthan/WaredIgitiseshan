import { useEffect, useState, type FormEvent } from 'react'
import { apiRequest, type Bootstrap } from '../api'

type Action = 'clock_in' | 'lunch_out' | 'lunch_in' | 'clock_out'
const actions: Array<{ id: Action; label: string }> = [
  { id: 'clock_in', label: 'Clock in' },
  { id: 'lunch_out', label: 'Lunch out' },
  { id: 'lunch_in', label: 'Lunch in' },
  { id: 'clock_out', label: 'Clock out' },
]
const actionLabel: Record<Action, string> = { clock_in: 'Clocked in', lunch_out: 'Lunch started', lunch_in: 'Back from lunch', clock_out: 'Clocked out' }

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
  const [doneTimer, setDoneTimer] = useState<ReturnType<typeof setTimeout> | null>(null)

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
    setBusy(true); setError(''); setDone('')
    try {
      const result = await apiRequest<{ staffName: string; at: string }>('/api/staff/clock', { method: 'POST', body: JSON.stringify({ staffId, pin, action }) })
      const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(new Date(result.at))
      setDone(`${actionLabel[action]} — ${result.staffName} at ${time}. Thank you.`)
      try { if (warehouseId) localStorage.setItem(`wd-clock-staff-${warehouseId}`, staffId) } catch { /* ignore */ }
      setPin('')
      if (doneTimer) clearTimeout(doneTimer)
      setDoneTimer(setTimeout(() => { setDone(''); setDoneTimer(null) }, 5000))
    } catch (cause) { const msg = (cause as Error).message; if (msg.includes('Sign in')) { setSignedIn(false); setError('Tablet session expired — sign in again (it now lasts 24 hours).') } else setError(msg) } finally { setBusy(false) }
  }

  return <main className="auth-screen staff-clock-screen">
    <section className="auth-card staff-clock-card">
      <img className="auth-brand-logo staff-clock-logo" src="./header-logo.png" alt="WareDigitise"/>
      <div className="auth-kicker">STAFF TIME CLOCK</div>
      <h1>Clock in &amp; out</h1>
      {signedIn === null && <p className="auth-description">Connecting this tablet…</p>}
      {signedIn === false && <>
        <p className="auth-description">Warehouse tablet sign-in — one username &amp; password for this device (created by your admin in People &amp; access). Sign in once each morning; workers then clock in with their own name + 4-digit PIN.</p>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <form className="auth-form" onSubmit={event => void signInTablet(event)} style={{ width: '100%', textAlign: 'left' }}>
          <label>Tablet username<input required autoComplete="username" value={tabletUser} onChange={event => setTabletUser(event.target.value)} placeholder="e.g. clock.leeds"/></label>
          <label>Tablet password<input required type="password" autoComplete="current-password" value={tabletPassword} onChange={event => setTabletPassword(event.target.value)} placeholder="Tablet password"/></label>
          <button type="submit" className="auth-submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in this tablet →'}</button>
        </form>
      </>}
      {signedIn === true && <>
        <p className="auth-description">{warehouseName ? `Warehouse: ${warehouseName}. ` : ''}Pick your name, enter your 4-digit PIN, then tap the right button. Your supervisor sees your hours and lunch break automatically.</p>
        {error && <div className="auth-error" role="alert">{error}</div>}
        {done && <div className="staff-clock-done" role="status">✓ {done}</div>}
        <div className="auth-form">
          <label>Your name<select required value={staffId} onChange={event => setStaffId(event.target.value)}><option value="">Choose your name</option>{staff.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
          <label>Your 4-digit PIN<input required inputMode="numeric" autoComplete="off" type="password" maxLength={4} pattern="[0-9]{4}" value={pin} onChange={event => setPin(event.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="••••" className="staff-clock-pin"/><div className="pin-dots">{pin.split('').map((_, i) => <span key={i} className="pin-dot filled"/>)}</div>{pin.length > 0 && pin.length < 4 && <span className="pin-hint">{4 - pin.length} more digits</span>}</label>
          <div className="staff-clock-actions">{actions.map(action => <button key={action.id} type="button" className="staff-clock-btn" disabled={busy || !staffId || pin.length !== 4} onClick={() => void submit(action.id)}>{action.label}</button>)}</div>
          <p className="auth-delivery-note">Forgot your PIN? Ask your warehouse admin — they can issue a new one in People &amp; access.</p>
        </div>
      </>}
    </section>
  </main>
}
