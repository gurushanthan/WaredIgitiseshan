import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Icon } from './Icon'
import type { Role } from '../api'

// The invitation view endpoint returns only { name, warehouse, role, expires_at }
// (name is the invitee's own name); email is kept optional for older responses.
type Invitation = { name: string; email?: string; role: Exclude<Role, 'super_admin'>; warehouse: string; expires_at?: string }
type ActionResult = { message: string; developmentLink?: string | null; developmentCode?: string | null; deliveryMode?: 'email' | 'preview' | 'none' }
type AuthMode = 'login' | 'signup' | 'signup-code' | 'forgot' | 'forgot-sent' | 'resend' | 'resend-sent' | 'signup-sent' | 'verify' | 'reset'

const formatExpiry = (value?: string) => {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

export function AuthScreen({ setupRequired, setupKeyRequired, invitation, error, busy, onLogin, onSetup, onAcceptInvite, onSignupStart, onSignupComplete, onRequestPasswordReset, onResendVerification, onResetPassword, onVerifyEmail }: {
  setupRequired: boolean
  setupKeyRequired: boolean
  invitation: Invitation | null
  error: string
  busy: boolean
  onLogin: (identifier: string, password: string, mfaCode?: string) => void
  onSetup: (name: string, email: string, password: string, setupKey: string) => Promise<ActionResult>
  onAcceptInvite: (username: string, password: string) => Promise<ActionResult>
  onSignupStart: (details: { name: string; email: string }) => Promise<ActionResult>
  onSignupComplete: (details: { email: string; code: string; password: string; confirmPassword: string }) => Promise<void>
  onRequestPasswordReset: (email: string) => Promise<ActionResult>
  onResendVerification: (email: string) => Promise<ActionResult>
  onResetPassword: (token: string, password: string) => Promise<ActionResult>
  onVerifyEmail: (token: string) => Promise<void>
}) {
  const params = new URLSearchParams(window.location.search)
  const resetToken = params.get('reset-password') || ''
  const verificationToken = params.get('verify-email') || ''
  const initialMode: AuthMode = resetToken ? 'reset' : verificationToken ? 'verify' : params.get('signup') === '1' ? 'signup' : 'login'
  const [mode, setMode] = useState<AuthMode>(initialMode)
  const [identifier, setIdentifier] = useState(invitation?.email || '')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordMismatch, setPasswordMismatch] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [mfaCode, setMfaCode] = useState('')
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [showSetupKey, setShowSetupKey] = useState(false)
  const [username, setUsername] = useState('')
  const [name, setName] = useState('')
  const [verificationCode, setVerificationCode] = useState('')
  const [setupKey, setSetupKey] = useState('')
  const [localBusy, setLocalBusy] = useState(false)
  const [localError, setLocalError] = useState('')
  const [dismissedError, setDismissedError] = useState('')
  const [message, setMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [developmentLink, setDevelopmentLink] = useState('')
  const [developmentCode, setDevelopmentCode] = useState('')
  const [deliveryMode, setDeliveryMode] = useState<'email' | 'preview' | 'none'>('none')
  const headingRef = useRef<HTMLHeadingElement>(null)
  const actionBusy = busy || localBusy
  const isSignup = mode === 'signup' && !setupRequired && !invitation
  const isLogin = mode === 'login' && !setupRequired && !invitation
  const creatingPassword = Boolean(invitation) || setupRequired || mode === 'signup-code' || mode === 'reset'
  const marketingUrl = ['localhost', '127.0.0.1'].includes(window.location.hostname) ? `${window.location.protocol}//${window.location.hostname}:4173/` : '/'

  // Move focus to the heading whenever the screen changes so keyboard and
  // screen-reader users start at the top of the new step.
  useEffect(() => { headingRef.current?.focus() }, [mode, invitation, setupRequired])

  const displayError = localError || (error && error !== dismissedError ? error : '')
  const errorId = displayError ? 'auth-error' : undefined
  const mismatchId = passwordMismatch ? 'auth-password-mismatch' : undefined
  const passwordHintId = creatingPassword ? 'auth-password-hint' : undefined
  const describedBy = (...ids: Array<string | undefined>) => ids.filter(Boolean).join(' ') || undefined
  const clearErrors = () => { setLocalError(''); if (error) setDismissedError(error) }

  const switchMode = (next: AuthMode) => {
    setMode(next)
    setLocalError('')
    if (error) setDismissedError(error)
    setMessage('')
    setSuccessMessage('')
    setDevelopmentLink('')
    setDevelopmentCode('')
    setDeliveryMode('none')
    setPassword('')
    setConfirmPassword('')
    setPasswordMismatch(false)
    setShowPassword(false)
    setShowConfirmPassword(false)
    setShowSetupKey(false)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setLocalError('')
    setSuccessMessage('')
    if ((mode === 'signup-code' || isSignup || mode === 'reset' || invitation || setupRequired) && password !== confirmPassword) {
      setPasswordMismatch(true)
      if (error) setDismissedError(error)
      return
    }
    setPasswordMismatch(false)
    if (invitation) {
      setLocalBusy(true)
      try {
        const result = await onAcceptInvite(username, password)
        setMessage(result.message)
        setSuccessMessage(result.message)
        setPassword('')
        setConfirmPassword('')
      } catch (cause) { setLocalError((cause as Error).message) } finally { setLocalBusy(false) }
      return
    }
    if (mode === 'signup-code') {
      setLocalBusy(true)
      try {
        await onSignupComplete({ email: identifier, code: verificationCode, password, confirmPassword })
      } catch (cause) { setLocalError((cause as Error).message) } finally { setLocalBusy(false) }
      return
    }
    if (setupRequired) {
      setLocalBusy(true)
      try {
        const result = await onSetup(name, identifier, password, setupKey)
        setMessage(result.message)
        setDevelopmentLink(result.developmentLink || '')
        setDeliveryMode(result.deliveryMode || (result.developmentLink ? 'preview' : 'email'))
        setMode('signup-sent')
      } catch (cause) { setLocalError((cause as Error).message) } finally { setLocalBusy(false) }
      return
    }
    if (isLogin) { setDismissedError(''); onLogin(identifier, password, mfaCode || undefined); return }
    setLocalBusy(true)
    try {
      if (isSignup) {
        const result = await onSignupStart({ name, email: identifier })
        setMessage(result.message)
        setDevelopmentLink(result.developmentLink || '')
        setDevelopmentCode(result.developmentCode || '')
        setDeliveryMode(result.deliveryMode || 'email')
        setPassword('')
        setConfirmPassword('')
        setVerificationCode('')
        setMode('signup-code')
      } else if (mode === 'forgot') {
        const result = await onRequestPasswordReset(identifier)
        setMessage(result.message)
        setDevelopmentLink(result.developmentLink || '')
        setDeliveryMode(result.deliveryMode || (result.developmentLink ? 'preview' : 'email'))
        setMode('forgot-sent')
      } else if (mode === 'resend') {
        const result = await onResendVerification(identifier)
        setMessage(result.message)
        setDevelopmentLink(result.developmentLink || '')
        setDeliveryMode(result.deliveryMode || (result.developmentLink ? 'preview' : 'email'))
        setMode('resend-sent')
      } else if (mode === 'reset') {
        const result = await onResetPassword(resetToken, password)
        window.history.replaceState({}, '', window.location.pathname)
        setMessage(result.message)
        setSuccessMessage(result.message)
        setMode('login')
        setIdentifier('')
        setPassword('')
        setConfirmPassword('')
      }
    } catch (cause) { setLocalError((cause as Error).message) } finally { setLocalBusy(false) }
  }

  const confirmEmail = async () => {
    setLocalBusy(true); setLocalError(''); setSuccessMessage('')
    try { await onVerifyEmail(verificationToken) }
    catch (cause) { setLocalError((cause as Error).message) }
    finally { setLocalBusy(false) }
  }

  const resendCode = async () => {
    setLocalBusy(true); setLocalError(''); setSuccessMessage('')
    try {
      const result = await onResendVerification(identifier)
      setSuccessMessage(result.message || 'A new 6-digit code was sent to your email.')
      setDevelopmentCode(result.developmentCode || '')
      setDevelopmentLink(result.developmentLink || '')
    } catch (cause) { setLocalError((cause as Error).message) } finally { setLocalBusy(false) }
  }

  const passwordToggle = (shown: boolean, setShown: (value: boolean) => void, label: string) => (
    <button type="button" className="auth-password-toggle" aria-label={`${shown ? 'Hide' : 'Show'} ${label}`} aria-pressed={shown} onClick={() => setShown(!shown)}>{shown ? 'Hide' : 'Show'}</button>
  )

  const invitationRole = invitation ? invitation.role.replaceAll('_', ' ') : ''
  const invitationExpiry = formatExpiry(invitation?.expires_at)
  const heading = invitation ? 'Set up your account' : setupRequired ? 'Create your super admin account' : mode === 'signup-code' ? 'Enter your verification code' : isSignup ? 'Create your account' : mode === 'forgot' ? 'Reset your password' : mode === 'resend' ? 'Confirm your email' : mode === 'forgot-sent' ? (deliveryMode === 'preview' ? 'Reset request ready' : 'Check your inbox') : mode === 'resend-sent' ? 'Check your inbox' : mode === 'signup-sent' ? 'Confirm your email' : mode === 'verify' ? 'Confirm your email' : mode === 'reset' ? 'Choose a new password' : 'Sign in to WareDigitise'
  const description = invitation
    ? `${invitation.name ? `Hello ${invitation.name}. ` : ''}You've been invited to join ${invitation.warehouse} as ${invitationRole}. Choose a username and password to set up your account.`
    : setupRequired ? 'This is the first setup on this device. Create the account that controls your WareDigitise workspace.'
    : mode === 'signup-code' ? (message ? `${message} If you received a code, enter it below, then create your password.` : `We sent a 6-digit code to ${identifier}. Enter it below, then create your password.`)
    : isSignup ? 'Enter your name and email address. We’ll email you a 6-digit verification code, then you’ll choose a password.'
    : mode === 'forgot' ? 'Enter the email address on your account. We’ll send a secure link if it matches a verified account.'
    : mode === 'resend' ? 'Enter the email address you used to create your account. We’ll send a new confirmation code if needed.'
    : mode === 'forgot-sent' || mode === 'resend-sent' || mode === 'signup-sent' ? message
    : mode === 'verify' ? 'Confirm that you own this email address to activate your WareDigitise workspace.'
    : mode === 'reset' ? 'Choose a new password for your WareDigitise account.'
    : 'Enter your email address or username and your password to sign in.'

  const showIdentifierField = isLogin || isSignup || mode === 'signup-code' || mode === 'forgot' || mode === 'resend' || setupRequired || Boolean(invitation?.email)
  const identifierIsEmail = !isLogin

  return <main className="auth-screen"><a className="auth-brand" href={marketingUrl} aria-label="WareDigitise home"><img className="auth-brand-logo" src="./header-logo.png" alt="WareDigitise"/></a><section className="auth-card">
    <div className="auth-card-icon"><Icon name={invitation ? 'users' : 'warehouse'} size={22}/></div>
    <div className="auth-kicker">{isSignup ? 'START YOUR WAREHOUSE WORKSPACE' : 'WAREHOUSE OPERATIONS'}</div>
    <h1 ref={headingRef} tabIndex={-1}>{heading}</h1><p className="auth-description">{description}</p>
    {isSignup && <div className="auth-signup-info"><p>Your account starts with one warehouse named after you. You can rename it in your workspace, or contact support if your company details need changing.</p><p>No payment card is requested during sign-up.</p></div>}
    {displayError && <div className="auth-error" id="auth-error" role="alert">{displayError}</div>}
    {successMessage && <div className="auth-success" role="status">{successMessage}</div>}

    {mode === 'verify' ? <div className="auth-action-block"><button type="button" className="auth-submit" onClick={() => void confirmEmail()} disabled={actionBusy}>{actionBusy ? 'Confirming…' : 'Confirm email address'} <span>→</span></button><button type="button" className="auth-link-button" onClick={() => switchMode('resend')}>Resend confirmation email</button><button type="button" className="auth-link-button" onClick={() => switchMode('login')}>Back to sign in</button></div>
      : mode === 'signup-sent' || mode === 'forgot-sent' || mode === 'resend-sent' ? <div className="auth-action-block">{deliveryMode === 'preview' && <p className="auth-delivery-note"><strong>Local preview mode.</strong> Email delivery is not configured, so no message was sent. Open the secure preview below.</p>}{developmentLink && <a className="auth-submit auth-email-preview" href={developmentLink}>{mode === 'forgot-sent' ? 'Open local password-reset preview' : 'Open local email preview'} <span>→</span></a>}{!developmentLink && deliveryMode !== 'preview' && <p className="auth-delivery-note">If you don’t see the email, check your spam folder or try again in a few minutes.</p>}{mode === 'signup-sent' && <button type="button" className="auth-link-button" onClick={() => switchMode('resend')}>Resend confirmation email</button>}<button type="button" className="auth-link-button" onClick={() => switchMode('login')}>Back to sign in</button></div>
      : <form onSubmit={event => void submit(event)} className="auth-form">
        {(isSignup || setupRequired) && <div className="auth-field"><label htmlFor="auth-name">Your name</label><input id="auth-name" autoComplete="name" required maxLength={100} value={name} aria-invalid={displayError ? true : undefined} aria-describedby={errorId} onChange={event => { setName(event.target.value); clearErrors() }} placeholder="Your full name"/></div>}
        {invitation && <div className="auth-field"><label htmlFor="auth-username">Choose a username</label><input id="auth-username" autoComplete="username" required minLength={2} maxLength={80} value={username} aria-invalid={displayError ? true : undefined} aria-describedby={errorId} onChange={event => { setUsername(event.target.value); clearErrors() }} placeholder="Choose your sign-in username"/></div>}
        {invitation && !invitation.email && <div className="auth-invitation-details"><span>Warehouse</span><strong>{invitation.warehouse}</strong><span>Role</span><strong>{invitationRole}</strong>{invitationExpiry && <><span>Invitation expires</span><strong>{invitationExpiry}</strong></>}</div>}
        {showIdentifierField && <div className="auth-field"><label htmlFor="auth-identifier">{identifierIsEmail ? 'Email address' : 'Email address or username'}</label><input id="auth-identifier" autoComplete={identifierIsEmail ? 'email' : 'username'} type={identifierIsEmail ? 'email' : 'text'} required disabled={Boolean(invitation) || mode === 'signup-code'} value={invitation?.email ?? identifier} aria-invalid={displayError && !invitation && mode !== 'signup-code' ? true : undefined} aria-describedby={errorId} onChange={event => { setIdentifier(event.target.value); clearErrors() }} placeholder={identifierIsEmail ? 'you@company.com' : 'Email address or username'}/></div>}
        {mode === 'signup-code' && <div className="auth-field"><label htmlFor="auth-code">Verification code</label><input id="auth-code" className="auth-code-input" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={verificationCode} aria-invalid={displayError ? true : undefined} aria-describedby={errorId} onChange={event => { setVerificationCode(event.target.value.replace(/\D/g, '').slice(0, 6)); clearErrors() }} placeholder="6-digit code"/></div>}
        {mode === 'signup-code' && developmentCode && <p className="auth-delivery-note"><strong>Local preview mode.</strong> Your verification code is <strong>{developmentCode}</strong>.</p>}
        {(isLogin || creatingPassword) && <>
          <div className="auth-field"><label htmlFor="auth-password">{creatingPassword ? 'Create a password' : 'Password'}</label><span className="auth-password-field"><input id="auth-password" autoComplete={isLogin ? 'current-password' : 'new-password'} type={showPassword ? 'text' : 'password'} minLength={creatingPassword ? 12 : 1} maxLength={128} required value={password} aria-invalid={displayError || passwordMismatch ? true : undefined} aria-describedby={describedBy(passwordHintId, mismatchId, errorId)} onChange={event => { setPassword(event.target.value); setPasswordMismatch(false); clearErrors() }} placeholder={creatingPassword ? '12–128 characters' : 'Enter your password'}/>{passwordToggle(showPassword, setShowPassword, 'password')}</span>{creatingPassword && <small id="auth-password-hint">Use at least 12 characters, up to 128. A longer passphrase is stronger.</small>}</div>
          {isLogin && <div className="auth-field"><label htmlFor="auth-mfa">Authenticator code <small>(only if two-factor authentication is on)</small></label><input id="auth-mfa" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={mfaCode} onChange={event => setMfaCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="6-digit code"/></div>}
          {creatingPassword && <div className="auth-field"><label htmlFor="auth-confirm-password">Confirm password</label><span className="auth-password-field"><input id="auth-confirm-password" autoComplete="new-password" type={showConfirmPassword ? 'text' : 'password'} minLength={12} maxLength={128} required value={confirmPassword} aria-invalid={displayError || passwordMismatch ? true : undefined} aria-describedby={describedBy(mismatchId, errorId)} onChange={event => { setConfirmPassword(event.target.value); setPasswordMismatch(false); clearErrors() }} placeholder="Enter your password again"/>{passwordToggle(showConfirmPassword, setShowConfirmPassword, 'confirm password')}</span></div>}
        </>}
        {passwordMismatch && <div className="auth-error" id="auth-password-mismatch" role="alert">The passwords do not match. Check them and try again.</div>}
        {setupRequired && setupKeyRequired && <div className="auth-field"><label htmlFor="auth-setup-key">Administrator setup key</label><span className="auth-password-field"><input id="auth-setup-key" autoComplete="off" type={showSetupKey ? 'text' : 'password'} required value={setupKey} aria-invalid={displayError ? true : undefined} aria-describedby={errorId} onChange={event => { setSetupKey(event.target.value); clearErrors() }} placeholder="Enter the deployment setup key"/>{passwordToggle(showSetupKey, setShowSetupKey, 'setup key')}</span></div>}
        <button type="submit" className="auth-submit" disabled={actionBusy}>{actionBusy ? 'Please wait…' : invitation ? 'Accept invitation' : setupRequired ? 'Create super admin account' : mode === 'signup-code' ? 'Create my account' : isSignup ? 'Send verification code' : mode === 'forgot' ? 'Send reset link' : mode === 'resend' ? 'Send confirmation code' : mode === 'reset' ? 'Save new password' : 'Sign in'} <span>→</span></button>
      </form>}

    {mode === 'signup-code' && <div className="auth-switch">Didn't receive the code? <button type="button" disabled={actionBusy} onClick={() => void resendCode()}>Send a new code</button></div>}

    {!invitation && !setupRequired && isLogin && <div className="auth-recovery-links"><button type="button" onClick={() => switchMode('forgot')}>Forgot password?</button><span aria-hidden="true">·</span><button type="button" onClick={() => switchMode('signup')}>Create account</button></div>}
    {!invitation && !setupRequired && isLogin && <div className="auth-switch"><button type="button" onClick={() => switchMode('resend')}>Resend email confirmation</button></div>}
    {mode === 'forgot' && <p className="auth-recovery-hint">Staff without an email address on their account should ask their warehouse admin for help.</p>}
    {(mode === 'reset' || mode === 'forgot' || mode === 'resend') && <button type="button" className="auth-link-button" onClick={() => switchMode('login')}>Back to sign in</button>}
    {isSignup && <div className="auth-switch">Already have an account? <button type="button" onClick={() => switchMode('login')}>Sign in</button></div>}
    <div className="auth-security"><Icon name="help" size={16}/><span>{mode === 'forgot' ? 'Reset links are single-use and expire after 30 minutes.' : 'Protected sign-in — your connection is encrypted in transit.'}</span></div>
    <nav className="auth-legal" aria-label="Legal"><a href={`${marketingUrl}privacy.html`}>Privacy policy</a><span aria-hidden="true"> · </span><a href={`${marketingUrl}terms.html`}>Terms of service</a></nav>
  </section><footer className="auth-footer">Secure sign-in · WareDigitise</footer></main>
}
