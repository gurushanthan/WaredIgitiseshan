import { useState, type FormEvent } from 'react'
import { apiRequest } from '../api'
import type { Member, PageId, PendingInvitation, Warehouse } from '../api'
import { accessPages } from '../api'
import { StaffPins } from './StaffPins'

type InvitationReceipt = { name: string; email: string; role: string; warehouse: string; invitationLink: string; deliveryMode: 'email' | 'preview' }

export function PeopleAccess({ superAdmin, currentUserId, warehouses, members, invitations, onRefresh, onDeactivate, startingStep = 1 }: {
  superAdmin: boolean
  startingStep?: number
  currentUserId: string
  warehouses: Warehouse[]
  members: Member[]
  invitations: PendingInvitation[]
  onRefresh: () => Promise<void>
  onDeactivate: (member: Member) => Promise<void>
}) {
  const [warehouseName, setWarehouseName] = useState('')
  const [selectedWarehouse, setSelectedWarehouse] = useState('')
  const [form, setForm] = useState({ name: '', email: '' })
  const [selectedPages, setSelectedPages] = useState<PageId[]>(['receiving', 'processing', 'dispatch'])
  const [receipt, setReceipt] = useState<InvitationReceipt | null>(null)
  const [editingMember, setEditingMember] = useState<string | null>(null)
  const [editingPages, setEditingPages] = useState<PageId[]>([])
  const [copiedLink, setCopiedLink] = useState(false)
  const [busy, setBusy] = useState(false)
  const [pendingAction, setPendingAction] = useState<{ kind: 'revoke' | 'disable'; id: string } | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const activeWarehouse = selectedWarehouse || (!superAdmin ? warehouses[0]?.id || '' : '')
  // Number only the sections that render, in order, so steps never skip
  // (e.g. when there are no pending invitations).
  let nextStep = startingStep
  const warehouseStep = superAdmin ? nextStep++ : null
  const inviteStep = nextStep++
  const pendingStep = invitations.length ? nextStep++ : null
  const accountsStep = nextStep++
  const staffPinsStep = nextStep++
  const stepLabel = (step: number | null) => String(step ?? '').padStart(2, '0')

  const createWarehouse = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError(''); setMessage('')
    try {
      const result = await apiRequest<Warehouse>('/api/warehouses', { method: 'POST', body: JSON.stringify({ name: warehouseName }) })
      await onRefresh()
      setSelectedWarehouse(result.id)
      setWarehouseName('')
      setMessage(result.name + ' created. You can now create its warehouse admin account.')
    } catch (cause) { setError((cause as Error).message) } finally { setBusy(false) }
  }

  const sendInvitation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    if (!superAdmin && !selectedPages.length) { setError('Select at least one page for this staff invitation.'); return }
    setBusy(true); setError(''); setMessage('')
    try {
      const result = await apiRequest<{ email: string; message: string; developmentLink?: string | null; deliveryMode: 'email' | 'preview' }>('/api/invitations', { method: 'POST', body: JSON.stringify({
        ...form,
        role: superAdmin ? 'warehouse_admin' : 'staff',
        warehouseId: activeWarehouse,
        pageAccess: superAdmin ? accessPages.map(page => page.id) : selectedPages,
      }) })
      const warehouse = warehouses.find(item => item.id === activeWarehouse)?.name || 'Assigned warehouse'
      setCopiedLink(false)
      setReceipt({ name: form.name, email: result.email, role: superAdmin ? 'Warehouse admin' : 'Staff', warehouse, invitationLink: result.developmentLink || '', deliveryMode: result.deliveryMode })
      setMessage(result.message)
      setForm({ name: '', email: '' })
      await onRefresh()
    } catch (cause) { setError((cause as Error).message) } finally { setBusy(false) }
  }

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedLink(true)
      setMessage(label + ' copied to clipboard.')
      setError('')
    } catch { setCopiedLink(false); setError('Clipboard access was unavailable. Select and copy the credentials manually.') }
  }

  const togglePage = (page: PageId, current: PageId[], update: (pages: PageId[]) => void) => {
    update(current.includes(page) ? current.filter(item => item !== page) : [...current, page])
  }

  const saveAccess = async (member: Member) => {
    if (busy || !editingPages.length) return
    setBusy(true); setError(''); setMessage('')
    try {
      await apiRequest('/api/users/' + encodeURIComponent(member.id) + '/access', { method: 'PATCH', body: JSON.stringify({ pageAccess: editingPages }) })
      await onRefresh()
      setEditingMember(null)
      setMessage('Page access updated for ' + member.name + '.')
    } catch (cause) { setError((cause as Error).message) } finally { setBusy(false) }
  }

  const revokeInvitation = async (invitation: PendingInvitation) => {
    if (busy) return
    setBusy(true); setError(''); setMessage('')
    try {
      await apiRequest('/api/invitations/' + encodeURIComponent(invitation.id), { method: 'DELETE' })
      await onRefresh()
      setPendingAction(null)
      setMessage('Invitation revoked for ' + invitation.email + '.')
    } catch (cause) { setError((cause as Error).message) } finally { setBusy(false) }
  }

  const disableMember = async (member: Member) => {
    if (busy) return
    setBusy(true); setError(''); setMessage('')
    try {
      await onDeactivate(member)
      setPendingAction(null)
    } finally { setBusy(false) }
  }

  return <div className="people-access-page">
    <section className="people-access-intro"><span className="people-access-mark">♙</span><div className="people-heading-text"><h2>Accounts and permissions</h2><p>{superAdmin ? 'Set up warehouse locations and invite a warehouse admin to each one.' : 'Invite staff to your warehouse and choose the pages they can use.'}</p></div><span className="people-location-count people-heading-meta">{warehouses.length} {warehouses.length === 1 ? 'warehouse' : 'warehouses'}</span></section>

    {superAdmin && <section className="people-card warehouse-create-card"><div className="people-card-heading"><span className="people-step-number">{stepLabel(warehouseStep)}</span><div className="people-heading-text"><h3>Create a warehouse</h3><p>Add a location before assigning its admin.</p></div></div><form className="people-inline-form" onSubmit={event => void createWarehouse(event)}><label>Warehouse name<input required maxLength={100} value={warehouseName} onChange={event => setWarehouseName(event.target.value)} placeholder="e.g. Leeds Central"/></label><button className="button primary" disabled={busy || !warehouseName.trim()}>{busy ? 'Saving…' : '＋ Add warehouse'}</button></form></section>}

    <section className="people-card account-create-card"><div className="people-card-heading"><span className="people-step-number">{stepLabel(inviteStep)}</span><div className="people-heading-text"><h3>{superAdmin ? 'Invite a warehouse admin' : 'Invite a staff member'}</h3><p>{superAdmin ? 'Invite an administrator to manage one warehouse.' : 'Send a secure account invitation and choose the pages they can use.'}</p></div></div>
      <form className="people-create-form" onSubmit={event => void sendInvitation(event)}>
        <div className="people-form-grid">
          {superAdmin && <label>Warehouse<select required value={selectedWarehouse} onChange={event => setSelectedWarehouse(event.target.value)}><option value="">Choose a warehouse</option>{warehouses.map(warehouse => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}</select></label>}
          <label>Full name<input required maxLength={100} autoComplete="name" value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} placeholder="e.g. Alex Morgan"/></label>
          <label>Email address<input required type="email" maxLength={200} autoComplete="email" value={form.email} onChange={event => setForm({ ...form, email: event.target.value })} placeholder="alex@company.com"/><small>We’ll send the setup link to this address.</small></label>
        </div>
        {!superAdmin && <fieldset className="page-access-fieldset"><legend>Pages this user can access</legend><div className="page-access-options">{accessPages.map(page => <label className="page-access-option" key={page.id}><input type="checkbox" checked={selectedPages.includes(page.id)} onChange={() => togglePage(page.id, selectedPages, setSelectedPages)}/><span>{page.label}</span></label>)}</div></fieldset>}
        {superAdmin && <div className="admin-access-note people-form-info">Warehouse admins receive access to Overview, Receiving, Processing, Dispatch, Inventory, and People &amp; access for their assigned warehouse.</div>}
        {error && <p className="people-form-error" role="alert">{error}</p>}
        <div className="people-form-actions"><button className="button primary people-submit" disabled={busy || !form.name.trim() || !form.email.trim() || (superAdmin && !selectedWarehouse)}>{busy ? 'Sending invitation…' : superAdmin ? 'Send admin invitation' : 'Send staff invitation'}</button></div>
      </form>
    </section>

    {receipt && <section className="credentials-receipt" aria-live="polite"><div className="credentials-receipt-heading"><span className="credentials-success">✓</span><div className="credentials-receipt-text"><h3>{receipt.deliveryMode === 'preview' ? 'Invitation ready' : 'Invitation sent'}</h3><p>{receipt.deliveryMode === 'preview' ? 'Email delivery is not configured. Share this secure invitation link with ' + receipt.name + '.' : 'We sent an account setup link to ' + receipt.email + '.'}</p></div><button type="button" className="close-receipt" aria-label="Hide invitation details" onClick={() => { setReceipt(null); setCopiedLink(false) }}>×</button></div><div className="credentials-summary"><span>{receipt.role}</span><span>{receipt.warehouse}</span></div><p className="people-form-info credentials-receipt-info">{receipt.deliveryMode === 'preview' ? 'The invitation expires in 7 days and can only be used once.' : 'They will choose their own username and password when they accept.'}</p>{receipt.invitationLink && <div className="credentials-fields credentials-link-fields"><label className="credentials-link-label" htmlFor="credentials-invitation-link">Secure invitation link</label><input id="credentials-invitation-link" className="credentials-link-input" readOnly value={receipt.invitationLink} onFocus={event => event.target.select()}/><button type="button" className="button secondary credentials-copy-button" onClick={() => void copy(receipt.invitationLink, 'Invitation link')}>{copiedLink ? '✓ Copied' : 'Copy link'}</button><a className="button primary credentials-open-link" href={receipt.invitationLink}>Open local invitation preview</a></div>}{message && <p className="credential-copy-feedback" role="status">{message}</p>}{error && <p className="people-form-error" role="alert">{error}</p>}</section>}

    {(error || message) && !receipt && <div className={error ? 'people-inline-message error' : 'people-inline-message'} role={error ? 'alert' : 'status'}>{error || message}</div>}

    {!!invitations.length && <section className="people-card people-members-card"><div className="people-card-heading members-heading"><span className="people-step-number">{stepLabel(pendingStep)}</span><div className="people-heading-text"><h3>Pending invitations</h3><p>These people have not finished setting up their accounts.</p></div><span className="people-member-count people-heading-meta">{invitations.length} pending</span></div><div className="people-account-list">{invitations.map(invitation => <article className="people-account-row" key={invitation.id}><div className="people-member-identity"><span className="people-member-avatar">{invitation.name.split(/\s+/).map(word => word[0]).join('').slice(0,2).toUpperCase()}</span><span><strong>{invitation.name}</strong><small>{invitation.email}</small><small>Expires {new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric'}).format(new Date(invitation.expiresAt))}</small></span></div><span className="people-member-warehouse">{invitation.warehouse}</span><span className={'people-role-chip ' + (invitation.role === 'warehouse_admin' ? 'admin' : '')}>{invitation.role === 'warehouse_admin' ? 'Warehouse admin' : 'Staff'}</span><span className="people-status pending">Invitation sent</span><div className="people-member-actions">{pendingAction?.kind === 'revoke' && pendingAction.id === invitation.id ? <><span className="people-confirm-label">Revoke this invitation?</span><button type="button" className="people-text-button danger" disabled={busy} onClick={() => void revokeInvitation(invitation)}>{busy ? 'Revoking…' : 'Confirm revoke'}</button><button type="button" className="people-text-button" disabled={busy} onClick={() => setPendingAction(null)}>Cancel</button></> : <button type="button" className="people-text-button danger" disabled={busy} onClick={() => setPendingAction({ kind: 'revoke', id: invitation.id })}>Revoke</button>}</div></article>)}</div></section>}

    <section className="people-card people-members-card"><div className="people-card-heading members-heading"><span className="people-step-number">{stepLabel(accountsStep)}</span><div className="people-heading-text"><h3>Warehouse accounts</h3><p>{superAdmin ? 'Admins and staff across your warehouses.' : 'Accounts assigned to ' + (warehouses[0]?.name || 'your warehouse') + '.'}</p></div><span className="people-member-count people-heading-meta">{members.length} accounts</span></div>
      {!members.length ? <div className="people-empty"><strong>No accounts yet</strong><span>Invited users will appear here after they accept.</span></div> : <div className="people-account-list">{members.map(member => <article className="people-account-row" key={member.id}>
        <div className="people-member-identity"><span className="people-member-avatar">{member.name.split(/\s+/).map(word => word[0]).join('').slice(0,2).toUpperCase()}</span><span><strong>{member.name}</strong><small>Username: {member.username}</small><small>{member.email.endsWith('@local.waredigitise') || member.email.endsWith('@local.invalid') ? 'No recovery email on file' : member.email}</small><small className="people-member-access">{member.role === 'warehouse_admin' ? 'All pages' : (member.pageAccess || []).map(id => accessPages.find(page => page.id === id)?.label || id).join(' · ') || 'No pages assigned'}</small></span></div>
        <span className="people-member-warehouse">{member.warehouse || '—'}</span>
        <span className={'people-role-chip ' + (member.role === 'warehouse_admin' ? 'admin' : '')}>{member.role === 'warehouse_admin' ? 'Warehouse admin' : 'Staff'}</span>
        <span className={'people-status ' + (!member.active ? 'disabled' : member.emailVerified ? 'active' : 'pending')}>{!member.active ? 'Disabled' : member.emailVerified ? 'Active' : 'Pending confirmation'}</span>
        <div className="people-member-actions">{member.role === 'staff' && <button type="button" className="people-text-button" disabled={busy} onClick={() => { setEditingMember(editingMember === member.id ? null : member.id); setEditingPages(member.pageAccess || []) }}>{editingMember === member.id ? 'Close access' : 'Edit access'}</button>}{member.active && member.id !== currentUserId && (pendingAction?.kind === 'disable' && pendingAction.id === member.id ? <><span className="people-confirm-label">Disable {member.name}’s access?</span><button type="button" className="people-text-button danger" disabled={busy} onClick={() => void disableMember(member)}>{busy ? 'Disabling…' : 'Confirm disable'}</button><button type="button" className="people-text-button" disabled={busy} onClick={() => setPendingAction(null)}>Cancel</button></> : <button type="button" className="people-text-button danger" disabled={busy} onClick={() => setPendingAction({ kind: 'disable', id: member.id })}>Disable</button>)}</div>
        {editingMember === member.id && member.role === 'staff' && <div className="member-access-editor"><strong>Page access for {member.name}</strong><div className="page-access-options">{accessPages.map(page => <label className="page-access-option" key={page.id}><input type="checkbox" checked={editingPages.includes(page.id)} onChange={() => togglePage(page.id, editingPages, setEditingPages)}/><span>{page.label}</span></label>)}</div><button type="button" className="button primary" disabled={busy || !editingPages.length} onClick={() => void saveAccess(member)}>{busy ? 'Saving…' : 'Save access'}</button></div>}
      </article>)}</div>}
    </section>
    <StaffPins superAdmin={superAdmin} warehouses={warehouses} stepNumber={staffPinsStep}/>
  </div>
}