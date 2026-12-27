import { useEffect, useState, type FormEvent } from 'react'
import { apiRequest, type User } from '../api'

export function AccountSettings({ user, warehouseId, onSignedOut }: { user: User; warehouseId: string; onSignedOut: () => void }) {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [mfaEnabled, setMfaEnabled] = useState<boolean | null>(null)
  const [mfaSecret, setMfaSecret] = useState('')
  const [mfaCode, setMfaCode] = useState('')
  const [audit, setAudit] = useState<Array<{ action: string; detail: string; createdAt: string; actor: string | null }>>([])
  const canManage = user.role === 'super_admin' || user.role === 'warehouse_admin'

  useEffect(() => {
    apiRequest<{ enabled: boolean }>('/api/auth/mfa').then(result => setMfaEnabled(result.enabled)).catch(() => setMfaEnabled(false))
    if (canManage) apiRequest<{ entries: typeof audit }>('/api/audit-log').then(result => setAudit(result.entries)).catch(() => setAudit([]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const run = async (action: () => Promise<string>) => {
    setBusy(true); setError(''); setMessage('')
    try { setMessage(await action()) } catch (cause) { setError((cause as Error).message) } finally { setBusy(false) }
  }

  const changePassword = (event: FormEvent) => {
    event.preventDefault()
    void run(async () => {
      const result = await apiRequest<{ message: string }>('/api/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) })
      setCurrentPassword(''); setNewPassword('')
      return result.message
    })
  }

  const exportData = async () => {
    setBusy(true); setError('')
    try {
      const query = warehouseId && warehouseId !== 'all' ? `?warehouseId=${encodeURIComponent(warehouseId)}` : ''
      const response = await fetch(`${(import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')}/api/export${query}`, { credentials: 'include' })
      if (!response.ok) throw new Error('Export failed. Choose a warehouse and try again.')
      const blob = await response.blob()
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob); link.download = 'waredigitise-export.json'; link.click(); URL.revokeObjectURL(link.href)
      setMessage('Workspace data exported as JSON.')
    } catch (cause) { setError((cause as Error).message) } finally { setBusy(false) }
  }

  const deleteAccount = () => {
    const password = window.prompt('Enter your password to delete your account. Sole admins: this also deletes the workspace and its records.')
    if (!password) return
    if (window.prompt('Type DELETE to confirm. This cannot be undone.') !== 'DELETE') return
    void run(async () => {
      await apiRequest('/api/auth/delete-account', { method: 'POST', body: JSON.stringify({ password, confirm: 'DELETE' }) })
      onSignedOut()
      return 'Account deleted.'
    })
  }

  return <section className="panel account-settings">
    <div className="panel-heading"><div><h2>Account &amp; security</h2><p>{user.name} · {user.email} · {user.role.replaceAll('_', ' ')}</p></div></div>
    {message && <p className="auth-success" role="status">{message}</p>}
    {error && <p className="auth-error" role="alert">{error}</p>}

    <form onSubmit={changePassword} className="account-form">
      <h3>Change password</h3>
      <label>Current password<input type="password" autoComplete="current-password" required value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} /></label>
      <label>New password<input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={newPassword} onChange={event => setNewPassword(event.target.value)} /><small>12–128 characters. Other sessions are signed out.</small></label>
      <button type="submit" className="button primary" disabled={busy}>Change password</button>
    </form>

    {canManage && <div className="account-form">
      <h3>Two-factor authentication</h3>
      {mfaEnabled === null ? <p>Checking…</p> : mfaEnabled ? <>
        <p>Two-factor authentication is <strong>on</strong> for this admin account.</p>
        <label>Password<input type="password" autoComplete="current-password" value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} /></label>
        <label>Authenticator code<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode} onChange={event => setMfaCode(event.target.value.replace(/\D/g, ''))} /></label>
        <button type="button" className="button secondary" disabled={busy} onClick={() => void run(async () => {
          const result = await apiRequest<{ message: string }>('/api/auth/mfa/disable', { method: 'POST', body: JSON.stringify({ password: currentPassword, code: mfaCode }) })
          setMfaEnabled(false); setMfaCode(''); return result.message
        })}>Turn off two-factor authentication</button>
      </> : <>
        <p>Add an authenticator app code to admin sign-in. Enter your password to start setup.</p>
        <label>Password<input type="password" autoComplete="current-password" value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} /></label>
        {!mfaSecret && <button type="button" className="button secondary" disabled={busy || !currentPassword} onClick={() => void run(async () => {
          const result = await apiRequest<{ secret: string }>('/api/auth/mfa/setup', { method: 'POST', body: JSON.stringify({ password: currentPassword }) })
          setMfaSecret(result.secret); return 'Add this secret to your authenticator app, then enter its 6-digit code.'
        })}>Start two-factor setup</button>}
        {mfaSecret && <>
          <p>Secret key: <code>{mfaSecret}</code></p>
          <label>Authenticator code<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode} onChange={event => setMfaCode(event.target.value.replace(/\D/g, ''))} /></label>
          <button type="button" className="button primary" disabled={busy || mfaCode.length !== 6} onClick={() => void run(async () => {
            const result = await apiRequest<{ message: string }>('/api/auth/mfa/enable', { method: 'POST', body: JSON.stringify({ code: mfaCode }) })
            setMfaEnabled(true); setMfaSecret(''); setMfaCode(''); return result.message
          })}>Turn on two-factor authentication</button>
        </>}
      </>}
    </div>}

    <div className="account-form">
      <h3>Sessions &amp; data</h3>
      <div className="account-actions">
        <button type="button" className="button secondary" disabled={busy} onClick={() => void run(async () => {
          await apiRequest('/api/auth/logout-all', { method: 'POST' }); onSignedOut(); return 'Signed out everywhere.'
        })}>Sign out everywhere</button>
        {canManage && <button type="button" className="button secondary" disabled={busy} onClick={() => void exportData()}>Export workspace data (JSON)</button>}
      </div>
    </div>

    {canManage && audit.length > 0 && <div className="account-form">
      <h3>Recent audit log</h3>
      <ul className="audit-list">{audit.slice(0, 20).map((entry, index) => <li key={index}><strong>{entry.action}</strong> {entry.detail} <small>{entry.actor || ''} · {new Date(entry.createdAt).toLocaleString('en-GB')}</small></li>)}</ul>
    </div>}

    {user.role !== 'super_admin' && <div className="account-form account-danger">
      <h3>Delete account</h3>
      <p>{user.role === 'warehouse_admin' ? 'If you are the sole admin, deleting your account also deletes the workspace and its records. Export first if you need a copy.' : 'Deleting your account removes your access. Warehouse records created by the team remain.'}</p>
      <button type="button" className="button secondary" disabled={busy} onClick={deleteAccount}>Delete my account</button>
    </div>}
  </section>
}
