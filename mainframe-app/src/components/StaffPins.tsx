import { useEffect, useState, type FormEvent } from 'react'
import { apiRequest, type Warehouse } from '../api'

type FloorStaff = { id: string; name: string; warehouseId: string; warehouse: string; active: number; createdAt: string | null }
type AttendanceEvent = { staffId: string; type: 'clock_in' | 'lunch_out' | 'lunch_in' | 'clock_out'; at: string }

function workedMinutes(events: AttendanceEvent[], staffId: string) {
  const mine = events.filter(event => event.staffId === staffId).sort((a, b) => +new Date(a.at) - +new Date(b.at))
  let total = 0, start: number | null = null, lastIn: number | null = null
  for (const event of mine) {
    const at = +new Date(event.at)
    if (event.type === 'clock_in' || event.type === 'lunch_in') lastIn = at
    if ((event.type === 'lunch_out' || event.type === 'clock_out') && lastIn !== null) { total += at - lastIn; lastIn = null; start = null }
    if (event.type === 'clock_in') start = at
    void start
  }
  const onClock = lastIn !== null
  if (onClock) total += Date.now() - (lastIn as number)
  return { minutes: Math.round(total / 60000), onClock }
}

export function StaffPins({ superAdmin, warehouses, stepNumber = 3 }: { superAdmin: boolean; warehouses: Warehouse[]; stepNumber?: number }) {
  const [staff, setStaff] = useState<FloorStaff[]>([])
  const [events, setEvents] = useState<AttendanceEvent[]>([])
  const [name, setName] = useState('')
  const [selectedWarehouseId, setWarehouseId] = useState('')
  const warehouseId = selectedWarehouseId || warehouses[0]?.id || ''
  const [tabletUsername, setTabletUsername] = useState('')
  const [tabletPassword, setTabletPassword] = useState('')
  const [newPin, setNewPin] = useState<{ name: string; pin: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [pendingAction, setPendingAction] = useState<{ kind: 'reset' | 'off'; id: string } | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const [range, setRange] = useState<'today' | 'week'>('today')
  const load = async (nextRange: 'today' | 'week' = range) => {
    try {
      const result = await apiRequest<{ staff: FloorStaff[]; events: AttendanceEvent[] }>(`/api/staff-members?range=${nextRange}`)
      setStaff(result.staff); setEvents(result.events)
    } catch (cause) { setError((cause as Error).message) }
  }
  useEffect(() => {
    let cancelled = false
    apiRequest<{ staff: FloorStaff[]; events: AttendanceEvent[] }>('/api/staff-members?range=today')
      .then(result => { if (!cancelled) { setStaff(result.staff); setEvents(result.events) } })
      .catch(cause => { if (!cancelled) setError((cause as Error).message) })
    return () => { cancelled = true }
  }, [])

  const exportCsv = () => {
    const nameOf = (id: string) => staff.find(member => member.id === id)?.name || id
    const csvCell = (value: string) => '"' + (/^[=+\-@\t\r]/.test(value.trimStart()) ? "'" + value : value).replaceAll('"', '""') + '"'
    const rows = [['Staff', 'Warehouse', 'Action', 'Time'].map(csvCell).join(',')]
    for (const event of events) {
      const member = staff.find(row => row.id === event.staffId)
      rows.push([nameOf(event.staffId), member?.warehouse || '', event.type, new Date(event.at).toLocaleString('en-GB')].map(csvCell).join(','))
    }
    const url = URL.createObjectURL(new Blob(['\uFEFF' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url; link.download = range === 'week' ? 'waredigitise-attendance-week.csv' : 'waredigitise-attendance-today.csv'
    link.click(); URL.revokeObjectURL(url)
  }

  const createTablet = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError(''); setMessage('')
    try {
      const result = await apiRequest<{ username: string }>('/api/staff-tablet', { method: 'POST', body: JSON.stringify({ username: tabletUsername, password: tabletPassword, warehouseId }) })
      setMessage(`Tablet login created: ${result.username}. Sign in on the warehouse tablet with it — staff clock in with their own PINs after that.`)
      setTabletPassword('')
    } catch (cause) { setError((cause as Error).message) } finally { setBusy(false) }
  }

  const create = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError(''); setMessage('')
    try {
      const result = await apiRequest<{ name: string; pin: string }>('/api/staff-members', { method: 'POST', body: JSON.stringify({ name, warehouseId }) })
      setNewPin({ name: result.name, pin: result.pin }); setName(''); setMessage(`PIN created for ${result.name}. Share it privately — it is shown only once.`)
      await load()
    } catch (cause) { setError((cause as Error).message) } finally { setBusy(false) }
  }
  const resetPin = async (member: FloorStaff) => {
    setBusy(true); setError(''); setMessage('')
    try {
      const result = await apiRequest<{ pin: string; message: string }>(`/api/staff-members/${encodeURIComponent(member.id)}`, { method: 'PATCH', body: JSON.stringify({ resetPin: true }) })
      setNewPin({ name: member.name, pin: result.pin }); setMessage(result.message); setPendingAction(null); await load()
    } catch (cause) { setError((cause as Error).message) } finally { setBusy(false) }
  }

  const toggle = async (member: FloorStaff) => {
    setBusy(true); setError('')
    try { await apiRequest(`/api/staff-members/${encodeURIComponent(member.id)}`, { method: 'PATCH', body: JSON.stringify({ active: !member.active }) }); setPendingAction(null); await load() }
    catch (cause) { setError((cause as Error).message) } finally { setBusy(false) }
  }

  return <section className="people-card people-members-card">
    <div className="people-card-heading members-heading staff-pins-heading"><span className="people-step-number">{String(stepNumber).padStart(2, '0')}</span><div className="people-heading-text"><h3>Staff time clock PINs &amp; attendance</h3><p>Create a 4-digit PIN per member of floor staff. This is the Staff time clock (attendance) — separate from the Staff App, where stock is received, processed and dispatched. First create ONE tablet username + password below, then open the time-clock link on the warehouse tablet and sign in once. Staff then clock in/out there with their own name + 4-digit PIN. Lunch breaks are tracked separately, and only your warehouse’s signed-in tablet can see its staff.</p></div><span className="people-member-count people-heading-meta">{staff.length} floor staff</span><span className="staff-pins-heading-actions"><span className="toggle-group staff-attendance-toggle" role="group" aria-label="Attendance range"><button type="button" className={'button secondary' + (range === 'today' ? ' is-active' : '')} aria-pressed={range === 'today'} onClick={() => { setRange('today'); void load('today') }}>Today</button><button type="button" className={'button secondary' + (range === 'week' ? ' is-active' : '')} aria-pressed={range === 'week'} onClick={() => { setRange('week'); void load('week') }}>This week</button></span>{!!events.length && <button type="button" className="button secondary" onClick={exportCsv}>Export attendance CSV</button>}</span></div>
    <form className="people-inline-form staff-pins-tablet-form" onSubmit={event => void createTablet(event)}>
      {superAdmin && <label>Warehouse<select required value={warehouseId} onChange={event => setWarehouseId(event.target.value)}><option value="">Choose warehouse</option>{warehouses.map(warehouse => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}</select></label>}
      <label>Tablet username<input required maxLength={50} value={tabletUsername} onChange={event => setTabletUsername(event.target.value)} placeholder="e.g. clock.leeds"/></label>
      <label>Tablet password<input required type="password" minLength={12} maxLength={128} autoComplete="new-password" value={tabletPassword} onChange={event => setTabletPassword(event.target.value)} placeholder="At least 12 characters"/><small>At least 12 characters.</small></label>
      <button className="button secondary" disabled={busy || !tabletUsername.trim() || tabletPassword.length < 12 || (superAdmin && !warehouseId)}>{busy ? 'Creating…' : 'Create tablet login'}</button>
    </form>
    <p className="people-form-info staff-pins-info"><a className="staff-clock-link" href={typeof window !== 'undefined' ? `${window.location.origin}/app/?staff=1` : '/app/?staff=1'}>Open the Staff time clock</a> on the warehouse tablet and sign in with the username + password above (once per day; sessions last 24 hours).</p>
    <form className="people-inline-form staff-pins-create-form" onSubmit={event => void create(event)}>
      {superAdmin && <label>Warehouse<select required value={warehouseId} onChange={event => setWarehouseId(event.target.value)}><option value="">Choose warehouse</option>{warehouses.map(warehouse => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}</select></label>}
      <label>Staff name<input required maxLength={100} value={name} onChange={event => setName(event.target.value)} placeholder="e.g. Ramesh Kumar"/></label>
      <button className="button primary" disabled={busy || !name.trim() || (superAdmin && !warehouseId)}>{busy ? 'Creating…' : '＋ Create PIN'}</button>
    </form>
    {newPin && <div className="credentials-receipt staff-pin-receipt"><div className="credentials-receipt-heading"><span className="credentials-success">✓</span><div className="credentials-receipt-text"><h3>PIN for {newPin.name}: {newPin.pin}</h3><p>Shown only once. Write it down and give it to the staff member privately.</p></div><button type="button" className="close-receipt" aria-label="Hide PIN" onClick={() => setNewPin(null)}>×</button></div></div>}
    {(error || message) && <div className={error ? 'people-inline-message error' : 'people-inline-message'} role={error ? 'alert' : 'status'}>{error || message}</div>}
    {!staff.length ? <div className="people-empty"><strong>No floor staff yet</strong><span>Create the tablet login above, sign in on the entrance tablet, and create a PIN for each member of floor staff.</span></div> :
      <div className="people-account-list">{staff.map(member => { const worked = workedMinutes(events, member.id); return <article className="people-account-row staff-pin-row" key={member.id}>
        <div className="people-member-identity"><span className="people-member-avatar">{member.name.split(/\s+/).map(word => word[0]).join('').slice(0, 2).toUpperCase()}</span><span><strong>{member.name}</strong><small>{member.warehouse}</small><small>{range === 'week' ? 'This week' : 'Today'}: {Math.floor(worked.minutes / 60)}h {worked.minutes % 60}m worked{worked.onClock ? ' · on clock' : ''}</small></span></div>
        <span className={'people-status ' + (member.active ? 'active' : 'disabled')}>{member.active ? 'PIN active' : 'PIN off'}</span>
        <div className="people-member-actions">{pendingAction?.id === member.id ? <><span className="people-confirm-label">{pendingAction.kind === 'reset' ? 'Reset PIN for ' + member.name + '? The old PIN will stop working.' : 'Turn PIN off for ' + member.name + '?'}</span><button type="button" className="people-text-button danger" disabled={busy} onClick={() => void (pendingAction.kind === 'reset' ? resetPin(member) : toggle(member))}>{busy ? 'Please wait…' : pendingAction.kind === 'reset' ? 'Confirm reset' : 'Confirm turn off'}</button><button type="button" className="people-text-button" disabled={busy} onClick={() => setPendingAction(null)}>Cancel</button></> : <><button type="button" className="people-text-button" disabled={busy} onClick={() => setPendingAction({ kind: 'reset', id: member.id })}>Reset PIN</button><button type="button" className="people-text-button" disabled={busy} onClick={() => member.active ? setPendingAction({ kind: 'off', id: member.id }) : void toggle(member)}>{member.active ? 'Turn PIN off' : 'Turn PIN on'}</button></>}</div>
      </article> })}</div>}
    <p className="people-form-info staff-pins-info">Staff sign in with name + PIN only. Each tap (clock in, lunch out/in, clock out) is timestamped against that warehouse.</p>
  </section>
}
