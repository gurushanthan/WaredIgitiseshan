import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { createQrMatrix } from '../qr-generator'
import { apiRequest, type User } from '../api'

export function AccountSettings({ user, warehouseId, onSignedOut }: { user: User; warehouseId: string; onSignedOut: () => void }) {
  // Each form owns its password state so typing in one never mirrors into another.
  const [changeCurrentPassword, setChangeCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmNewPassword, setConfirmNewPassword] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [mfaPassword, setMfaPassword] = useState('')
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteConfirmation, setDeleteConfirmation] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [mfaEnabled, setMfaEnabled] = useState<boolean | null>(null)
  const [mfaSecret, setMfaSecret] = useState('')
  const [mfaSecretVisible, setMfaSecretVisible] = useState(false)
  const [mfaSecretCopied, setMfaSecretCopied] = useState(false)
  const [mfaCode, setMfaCode] = useState('')
  const [audit, setAudit] = useState<Array<{ action: string; detail: string; createdAt: string; actor: string | null }>>([])
  const canManage = user.role === 'super_admin' || user.role === 'warehouse_admin'
  const mfaQr = useMemo(() => mfaSecret ? createQrMatrix(`otpauth://totp/${encodeURIComponent('WareDigitise:' + user.email)}?secret=${encodeURIComponent(mfaSecret)}&issuer=WareDigitise&digits=6&period=30`) : null, [mfaSecret, user.email])
  const mfaQrPath = mfaQr ? mfaQr.flatMap((row, y) => row.flatMap((dark, x) => dark ? ['M' + x + ',' + y + 'h1v1h-1z'] : [])).join('') : ''
  const passwordsMismatch = confirmNewPassword.length > 0 && confirmNewPassword !== newPassword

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
    if (newPassword !== confirmNewPassword) { setError('The new passwords do not match.'); return }
    void run(async () => {
      const result = await apiRequest<{ message: string }>('/api/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword: changeCurrentPassword, newPassword }) })
      setChangeCurrentPassword(''); setNewPassword(''); setConfirmNewPassword('')
      setShowNewPassword(false); setShowConfirmPassword(false)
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

  const copyMfaSecret = async () => {
    try {
      await navigator.clipboard.writeText(mfaSecret)
      setMfaSecretCopied(true); setError(''); setMessage('Secret key copied to clipboard.')
    } catch { setMfaSecretCopied(false); setError('Clipboard access was unavailable. Show the secret key and copy it manually.') }
  }

  const deleteAccount = (event: FormEvent) => {
    event.preventDefault()
    if (!deletePassword || deleteConfirmation !== 'DELETE') return
    void run(async () => {
      await apiRequest('/api/auth/delete-account', { method: 'POST', body: JSON.stringify({ password: deletePassword, confirm: 'DELETE' }) })
      setDeletePassword(''); setDeleteConfirmation('')
      onSignedOut()
      return 'Account deleted.'
    })
  }

  return <section className="panel account-settings">
    <div className="panel-heading account-settings-heading"><div className="account-settings-heading-text"><h2 className="account-settings-title">Account &amp; security</h2><p className="account-settings-subtitle">{user.name} · {user.email} · {user.role.replaceAll('_', ' ')}</p></div></div>
    {message && <p className="auth-success" role="status">{message}</p>}
    {error && <p className="auth-error" role="alert">{error}</p>}

    <form onSubmit={changePassword} className="account-form account-section">
      <h3 className="account-section-heading">Change password</h3>
      <label>Current password<input type="password" autoComplete="current-password" required value={changeCurrentPassword} onChange={event => setChangeCurrentPassword(event.target.value)} /></label>
      <div className="account-field">
        <label htmlFor="account-new-password">New password</label>
        <span className="account-password-field">
          <input id="account-new-password" type={showNewPassword ? 'text' : 'password'} autoComplete="new-password" required minLength={12} maxLength={128} value={newPassword} onChange={event => setNewPassword(event.target.value)} />
          <button type="button" className="account-password-toggle" aria-pressed={showNewPassword} aria-controls="account-new-password" onClick={() => setShowNewPassword(visible => !visible)}>{showNewPassword ? 'Hide' : 'Show'}</button>
        </span>
        <small className="account-field-hint">12–128 characters. Other sessions are signed out.</small>
      </div>
      <div className="account-field">
        <label htmlFor="account-confirm-password">Confirm new password</label>
        <span className="account-password-field">
          <input id="account-confirm-password" type={showConfirmPassword ? 'text' : 'password'} autoComplete="new-password" required minLength={12} maxLength={128} value={confirmNewPassword} aria-invalid={passwordsMismatch} aria-describedby={passwordsMismatch ? 'account-password-mismatch' : undefined} onChange={event => setConfirmNewPassword(event.target.value)} />
          <button type="button" className="account-password-toggle" aria-pressed={showConfirmPassword} aria-controls="account-confirm-password" onClick={() => setShowConfirmPassword(visible => !visible)}>{showConfirmPassword ? 'Hide' : 'Show'}</button>
        </span>
        {passwordsMismatch && <small id="account-password-mismatch" className="account-field-error" role="alert">The new passwords do not match.</small>}
      </div>
      <div className="account-form-actions"><button type="submit" className="button primary" disabled={busy || passwordsMismatch}>Change password</button></div>
    </form>

    {canManage && <div className="account-form account-section">
      <h3 className="account-section-heading">Two-factor authentication</h3>
      {mfaEnabled === null ? <p className="account-section-description">Checking…</p> : mfaEnabled ? <>
        <p className="account-section-description">Two-factor authentication is <strong>on</strong> for this admin account.</p>
        <label>Password<input type="password" autoComplete="current-password" value={mfaPassword} onChange={event => setMfaPassword(event.target.value)} /></label>
        <label>Authenticator code<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode} onChange={event => setMfaCode(event.target.value.replace(/\D/g, ''))} /></label>
        <div className="account-form-actions"><button type="button" className="button secondary" disabled={busy} onClick={() => void run(async () => {
          const result = await apiRequest<{ message: string }>('/api/auth/mfa/disable', { method: 'POST', body: JSON.stringify({ password: mfaPassword, code: mfaCode }) })
          setMfaEnabled(false); setMfaCode(''); setMfaPassword(''); return result.message
        })}>Turn off two-factor authentication</button></div>
      </> : <>
        <p className="account-section-description">Add an authenticator app code to admin sign-in. Enter your password to start setup.</p>
        <label>Password<input type="password" autoComplete="current-password" value={mfaPassword} onChange={event => setMfaPassword(event.target.value)} /></label>
        {!mfaSecret && <div className="account-form-actions"><button type="button" className="button secondary" disabled={busy || !mfaPassword} onClick={() => void run(async () => {
          const result = await apiRequest<{ secret: string }>('/api/auth/mfa/setup', { method: 'POST', body: JSON.stringify({ password: mfaPassword }) })
          setMfaSecret(result.secret); setMfaSecretVisible(false); setMfaSecretCopied(false); setMfaPassword('')
          return 'Add this secret to your authenticator app, then enter its 6-digit code.'
        })}>Start two-factor setup</button></div>}
        {mfaSecret && <>
          <div className="account-field account-mfa-secret">
            <label htmlFor="account-mfa-secret">Secret key</label>
            <span className="account-secret-field">
              <input id="account-mfa-secret" className="account-secret-value" type={mfaSecretVisible ? 'text' : 'password'} readOnly autoComplete="off" spellCheck={false} value={mfaSecret} onFocus={event => event.target.select()} />
              <span className="account-secret-actions">
                <button type="button" className="button secondary account-secret-toggle" aria-pressed={mfaSecretVisible} aria-controls="account-mfa-secret" onClick={() => setMfaSecretVisible(visible => !visible)}>{mfaSecretVisible ? 'Hide' : 'Show'}</button>
                <button type="button" className="button secondary account-copy-button" onClick={() => void copyMfaSecret()}>{mfaSecretCopied ? '✓ Copied' : 'Copy secret'}</button>
              </span>
            </span>
            {mfaQr && <svg viewBox={'-4 -4 ' + (mfaQr.length + 8) + ' ' + (mfaQr.length + 8)} role="img" aria-label="QR code for authenticator app setup" shapeRendering="crispEdges" style={{ width: 180, height: 180, background: '#fff' }}><rect x="-4" y="-4" width={mfaQr.length + 8} height={mfaQr.length + 8} fill="white" /><path d={mfaQrPath} fill="#000000" /></svg>}
            <small className="account-field-hint">Scan the QR code with your authenticator app, or copy the secret key. Keep it private, then enter the 6-digit code it shows.</small>
          </div>
          <label>Authenticator code<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode} onChange={event => setMfaCode(event.target.value.replace(/\D/g, ''))} /></label>
          <div className="account-form-actions"><button type="button" className="button primary" disabled={busy || mfaCode.length !== 6} onClick={() => void run(async () => {
            const result = await apiRequest<{ message: string }>('/api/auth/mfa/enable', { method: 'POST', body: JSON.stringify({ code: mfaCode }) })
            setMfaEnabled(true); setMfaSecret(''); setMfaSecretVisible(false); setMfaSecretCopied(false); setMfaCode(''); return result.message
          })}>Turn on two-factor authentication</button></div>
        </>}
      </>}
    </div>}

    <div className="account-form account-section">
      <h3 className="account-section-heading">Sessions &amp; data</h3>
      <div className="account-actions">
        <button type="button" className="button secondary" disabled={busy} onClick={() => void run(async () => {
          await apiRequest('/api/auth/logout-all', { method: 'POST' }); onSignedOut(); return 'Signed out everywhere.'
        })}>Sign out everywhere</button>
        {canManage && <button type="button" className="button secondary" disabled={busy} onClick={() => void exportData()}>Export workspace data (JSON)</button>}
      </div>
    </div>

    {canManage && audit.length > 0 && <div className="account-form account-section">
      <h3 className="account-section-heading">Recent audit log</h3>
      <ul className="audit-list">{audit.slice(0, 20).map((entry, index) => <li key={index}><strong>{entry.action}</strong> {entry.detail} <small>{entry.actor || ''} · {new Date(entry.createdAt).toLocaleString('en-GB')}</small></li>)}</ul>
    </div>}

    {user.role !== 'super_admin' && <form className="account-form account-section account-danger account-danger-form danger-zone" onSubmit={deleteAccount}>
      <h3 className="account-section-heading account-danger-heading">Delete account</h3>
      <p className="account-section-description account-danger-description">{user.role === 'warehouse_admin' ? 'If you are the sole admin, deleting your account also deletes the workspace and its records. Export first if you need a copy.' : 'Deleting your account removes your access. Warehouse records created by the team remain.'}</p>
      <label>Your password<input type="password" autoComplete="current-password" required value={deletePassword} onChange={event => setDeletePassword(event.target.value)} /></label>
      <label>Type DELETE to confirm<input type="text" autoComplete="off" autoCapitalize="characters" spellCheck={false} required placeholder="DELETE" value={deleteConfirmation} aria-invalid={deleteConfirmation.length > 0 && deleteConfirmation !== 'DELETE'} onChange={event => setDeleteConfirmation(event.target.value)} /><small className="account-field-hint">This cannot be undone.</small></label>
      <div className="account-form-actions"><button type="submit" className="button danger" disabled={busy || !deletePassword || deleteConfirmation !== 'DELETE'}>{busy ? 'Deleting…' : 'Delete my account'}</button></div>
    </form>}
  </section>
}
