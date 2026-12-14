import { useEffect, useState } from 'react'
import { apiRequest, type Warehouse } from '../api'

type Action = 'clock_in' | 'lunch_out' | 'lunch_in' | 'clock_out'
const actions: Array<{ id: Action; label: string }> = [
  { id: 'clock_in', label: 'Clock in' },
  { id: 'lunch_out', label: 'Lunch out' },
  { id: 'lunch_in', label: 'Lunch in' },
  { id: 'clock_out', label: 'Clock out' },
]
const actionLabel: Record<Action, string> = { clock_in: 'Clocked in', lunch_out: 'Lunch started', lunch_in: 'Back from lunch', clock_out: 'Clocked out' }

export function StaffClock() {
  const [warehouses, setWarehouses] = useState<Warehouse[]>([])
  const [staff, setStaff] = useState<Array<{ id: string; name: string }>>([])
  const [warehouseId, setWarehouseId] = useState('')
  const [staffId, setStaffId] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  useEffect(() => {
    void (async () => {
      try { const result = await apiRequest<{ warehouses: Warehouse[] }>('/api/public/warehouses'); setWarehouses(result.warehouses); if (result.warehouses[0]) setWarehouseId(result.warehouses[0].id) }
      catch (cause) { setError((cause as Error).message) }
    })()
  }, [])
  useEffect(() => {
    if (!warehouseId) { setStaff([]); return }
    setStaffId(''); setPin(''); setDone('')
    void (async () => {
      try { const result = await apiRequest<{ staff: Array<{ id: string; name: string }> }>(`/api/public/staff?warehouse=${encodeURIComponent(warehouseId)}`); setStaff(result.staff) }
      catch (cause) { setError((cause as Error).message) }
    })()
  }, [warehouseId])

  const submit = async (action: Action) => {
    setBusy(true); setError(''); setDone('')
    try {
      const result = await apiRequest<{ staffName: string; at: string }>('/api/staff/clock', { method: 'POST', body: JSON.stringify({ staffId, pin, action }) })
      const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(new Date(result.at))
      setDone(`${actionLabel[action]} — ${result.staffName} at ${time}. Thank you.`)
      setPin('')
    } catch (cause) { setError((cause as Error).message) } finally { setBusy(false) }
  }

  return <main className="auth-screen staff-clock-screen">
    <section className="auth-card staff-clock-card">
      <img className="auth-brand-logo staff-clock-logo" src="./header-logo.png" alt="WareDigitise"/>
      <div className="auth-kicker">STAFF TIME CLOCK</div>
      <h1>Clock in &amp; out</h1>
      <p className="auth-description">Pick your warehouse and name, enter your 4-digit PIN, then tap the right button. Your supervisor sees your hours and lunch break automatically.</p>
      {error && <div className="auth-error" role="alert">{error}</div>}
      {done && <div className="staff-clock-done" role="status">✓ {done}</div>}
      <div className="auth-form">
        <label>Warehouse<select value={warehouseId} onChange={event => setWarehouseId(event.target.value)}><option value="">Choose warehouse</option>{warehouses.map(warehouse => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}</select></label>
        <label>Your name<select required value={staffId} onChange={event => setStaffId(event.target.value)}><option value="">Choose your name</option>{staff.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
        <label>Your 4-digit PIN<input required inputMode="numeric" autoComplete="off" type="password" maxLength={4} pattern="[0-9]{4}" value={pin} onChange={event => setPin(event.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="••••" className="staff-clock-pin"/></label>
        <div className="staff-clock-actions">{actions.map(action => <button key={action.id} type="button" className="staff-clock-btn" disabled={busy || !staffId || pin.length !== 4} onClick={() => void submit(action.id)}>{action.label}</button>)}</div>
        <p className="auth-delivery-note">No account needed. Forgot your PIN? Ask your warehouse admin — they can turn it off and issue a new one in People &amp; access.</p>
      </div>
    </section>
  </main>
}
