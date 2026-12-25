import { useState, type FormEvent } from 'react'
import { Icon } from './Icon'
import type { Role } from '../api'

type Invitation = { name: string; email: string; role: Exclude<Role, 'super_admin'>; warehouse: string }
type ActionResult = { message: string; developmentLink?: string | null; developmentCode?: string | null; deliveryMode?: 'email' | 'preview' | 'none' }
type AuthMode = 'login' | 'signup' | 'signup-code' | 'forgot' | 'forgot-sent' | 'resend' | 'resend-sent' | 'signup-sent' | 'verify' | 'reset'

export function AuthScreen({ setupRequired, setupKeyRequired, invitation, error, busy, onLogin, onSetup, onAcceptInvite, onSignupStart, onSignupComplete, onRequestPasswordReset, onResendVerification, onResetPassword, onVerifyEmail }: {
  setupRequired: boolean
  setupKeyRequired: boolean
  invitation: Invitation | null
  error: string
  busy: boolean
  onLogin: (identifier: string, password: string) => void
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
  const [username, setUsername] = useState('')
  const [name, setName] = useState('')
  const [verificationCode, setVerificationCode] = useState('')
  const [setupKey, setSetupKey] = useState('')
  const [localBusy, setLocalBusy] = useState(false)
  const [localError, setLocalError] = useState('')
  const [message, setMessage] = useState('')
  const [developmentLink, setDevelopmentLink] = useState('')
  const [developmentCode, setDevelopmentCode] = useState('')
  const [deliveryMode, setDeliveryMode] = useState<'email' | 'preview' | 'none'>('none')
  const actionBusy = busy || localBusy
  const isSignup = mode === 'signup' && !setupRequired && !invitation
  const isLogin = mode === 'login' && !setupRequired && !invitation
  const marketingUrl = ['localhost', '127.0.0.1'].includes(window.location.hostname) ? `${window.location.protocol}//${window.location.hostname}:4173/` : '/'
  const switchMode = (next: AuthMode) => { setMode(next); setLocalError(''); setMessage(''); setDevelopmentLink(''); setDevelopmentCode(''); setDeliveryMode('none'); setPassword(''); setConfirmPassword('') }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setLocalError('')
    if ((mode === 'signup-code' || isSignup || mode === 'reset' || invitation || setupRequired) && password !== confirmPassword) { setPasswordMismatch(true); return }
    setPasswordMismatch(false)
    if (invitation) {
      setLocalBusy(true)
      try {
        const result = await onAcceptInvite(username, password)
        setMessage(result.message)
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
    if (isLogin) { onLogin(identifier, password); return }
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
        setMode('login')
        setIdentifier('')
        setPassword('')
        setConfirmPassword('')
      }
    } catch (cause) { setLocalError((cause as Error).message) } finally { setLocalBusy(false) }
  }

  const confirmEmail = async () => {
    setLocalBusy(true); setLocalError('')
    try { await onVerifyEmail(verificationToken) }
    catch (cause) { setLocalError((cause as Error).message) }
    finally { setLocalBusy(false) }
  }

  const heading = invitation ? 'Set up your account' : setupRequired ? 'Create your super admin account' : mode === 'signup-code' ? 'Enter your verification code' : isSignup ? 'Create your account' : mode === 'forgot' ? 'Reset your password' : mode === 'resend' ? 'Confirm your email' : mode === 'forgot-sent' ? (deliveryMode === 'preview' ? 'Reset request ready' : 'Check your inbox') : mode === 'resend-sent' ? 'Check your inbox' : mode === 'signup-sent' ? 'Confirm your email' : mode === 'verify' ? 'Confirm your email' : mode === 'reset' ? 'Choose a new password' : 'Sign in to WareDigitise'
  const description = invitation ? `${invitation.name} invited you to ${invitation.warehouse} as ${invitation.role.replace('_',' ')}.` : setupRequired ? 'This is the first setup on this device. Create the account that controls your WareDigitise workspace.' : mode === 'signup-code' ? `We sent a 6-digit code to ${identifier}. Enter it below, then create your password.` : isSignup ? 'Create your WareDigitise account using your name and email.' : mode === 'forgot' ? 'Enter the email address on your account. We’ll send a secure link if it matches a verified account.' : mode === 'resend' ? 'Enter the email address you used to create your account. We’ll send a new confirmation code if needed.' : mode === 'forgot-sent' || mode === 'resend-sent' || mode === 'signup-sent' ? message : mode === 'verify' ? 'Confirm that you own this email address to activate your WareDigitise workspace.' : mode === 'reset' ? 'Choose a new password for your WareDigitise account.' : message || 'Sign in with your WareDigitise email or username and password.'

  return <main className="auth-screen"><a className="auth-brand" href={marketingUrl} aria-label="WareDigitise home"><img className="auth-brand-logo" src="./header-logo.png" alt="WareDigitise"/></a><section className="auth-card">
    <div className="auth-card-icon"><Icon name={invitation ? 'users' : 'warehouse'} size={22}/></div>
    <div className="auth-kicker">{isSignup ? 'START YOUR WAREHOUSE WORKSPACE' : 'WAREHOUSE OPERATIONS'}</div>
    <h1>{heading}</h1><p className="auth-description">{description}</p>
    {(isSignup || mode === 'signup-code') && <div className="auth-signup-info"><p>After you enter the code, choose a password and your account will open in your workspace. No payment card is requested during sign-up.</p><p><a href={`${marketingUrl}privacy.html`}>Privacy</a><span aria-hidden="true"> · </span><a href={`${marketingUrl}terms.html`}>Terms</a></p></div>}
    {(error || localError) && <div className="auth-error" role="alert">{localError || error}</div>}

    {mode === 'verify' ? <div className="auth-action-block"><button type="button" className="auth-submit" onClick={() => void confirmEmail()} disabled={actionBusy}>{actionBusy ? 'Confirming…' : 'Confirm email address'} <span>→</span></button><button type="button" className="auth-link-button" onClick={() => switchMode('resend')}>Resend confirmation email</button><button type="button" className="auth-link-button" onClick={() => switchMode('login')}>Back to sign in</button></div>
      : mode === 'signup-sent' || mode === 'forgot-sent' || mode === 'resend-sent' ? <div className="auth-action-block">{deliveryMode === 'preview' && <p className="auth-delivery-note"><strong>Local preview mode.</strong> Email delivery is not configured, so no message was sent. Open the secure preview below.</p>}{developmentLink && <a className="auth-submit auth-email-preview" href={developmentLink}>{mode === 'forgot-sent' ? 'Open local password-reset preview' : 'Open local email preview'} <span>→</span></a>}{!developmentLink && deliveryMode !== 'preview' && <p className="auth-delivery-note">If you don’t see the email, check your spam folder or try again in a few minutes.</p>}{mode === 'signup-sent' && <button type="button" className="auth-link-button" onClick={() => switchMode('resend')}>Resend confirmation email</button>}<button type="button" className="auth-link-button" onClick={() => switchMode('login')}>Back to sign in</button></div>
      : <form onSubmit={event => void submit(event)} className="auth-form">
        {(isSignup || setupRequired) && <label>{setupRequired ? 'Your name' : 'Your name'}<input autoComplete="name" required maxLength={100} value={name} onChange={event => setName(event.target.value)} placeholder="Your full name"/></label>}
        {invitation && <label>Choose a username<input autoComplete="username" required minLength={2} maxLength={80} value={username} onChange={event => setUsername(event.target.value)} placeholder="Choose your sign-in username"/></label>}
        {(isLogin || isSignup || mode === 'signup-code' || mode === 'forgot' || mode === 'resend' || invitation || setupRequired) && <label>{invitation || isSignup || mode === 'signup-code' || mode === 'forgot' || mode === 'resend' || setupRequired ? 'Email address' : 'Email address or username'}<input autoComplete={setupRequired || invitation || isSignup || mode === 'signup-code' || mode === 'forgot' || mode === 'resend' ? 'email' : 'username'} type={setupRequired || invitation || isSignup || mode === 'signup-code' || mode === 'forgot' || mode === 'resend' ? 'email' : 'text'} required disabled={!!invitation || mode === 'signup-code'} value={invitation?.email ?? identifier} onChange={event => setIdentifier(event.target.value)} placeholder={setupRequired || invitation || isSignup || mode === 'signup-code' || mode === 'forgot' || mode === 'resend' ? 'you@company.com' : 'Email address or username'}/></label>}
        {mode === 'signup-code' && <label>Verification code<input className="auth-code-input" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={verificationCode} onChange={event => setVerificationCode(event.target.value.replace(/\D/g, '').slice(0,6))} placeholder="6-digit code"/></label>}
        {mode === 'signup-code' && developmentCode && <p className="auth-delivery-note"><strong>Local preview mode.</strong> Your verification code is <strong>{developmentCode}</strong>.</p>}
        {(isLogin || mode === 'signup-code' || mode === 'reset' || invitation || setupRequired) && <>
          <label>{invitation || setupRequired || isSignup || mode === 'reset' ? 'Create a password' : 'Password'}<input autoComplete={isLogin ? 'current-password' : 'new-password'} type="password" minLength={invitation ? 12 : setupRequired ? 12 : isLogin ? 1 : 12} required value={password} onChange={event => setPassword(event.target.value)} placeholder={invitation || isSignup || mode === 'reset' ? 'At least 12 characters' : 'Enter your password'}/>{(invitation || setupRequired || isSignup || mode === 'reset') && <small>Use at least {setupRequired ? 12 : 12} characters.</small>}</label>
          {(mode === 'signup-code' || mode === 'reset' || invitation || setupRequired) && <label>Confirm password<input autoComplete="new-password" type="password" minLength={12} required value={confirmPassword} onChange={event => { setConfirmPassword(event.target.value); setPasswordMismatch(false) }} placeholder="Enter your password again"/></label>}
        </>}
        {passwordMismatch && <div className="auth-error" role="alert">The passwords do not match. Check them and try again.</div>}
        {setupRequired && setupKeyRequired && <label>Administrator setup key<input autoComplete="off" type="password" required value={setupKey} onChange={event => setSetupKey(event.target.value)} placeholder="Enter the deployment setup key"/></label>}
        <button type="submit" className="auth-submit" disabled={actionBusy}>{actionBusy ? 'Please wait…' : invitation ? 'Accept invitation' : setupRequired ? 'Create super admin account' : mode === 'signup-code' ? 'Create my account' : isSignup ? 'Send verification code' : mode === 'forgot' ? 'Send reset link' : mode === 'resend' ? 'Send confirmation code' : mode === 'reset' ? 'Save new password' : 'Sign in'} <span>→</span></button>
      </form>}

    {mode === 'signup-code' && <div className="auth-switch">Didn't receive the code? <button type="button" onClick={() => void (async () => { setLocalBusy(true); setLocalError(''); try { await onResendVerification(identifier); setLocalError('A new 6-digit code was sent to your email.'); } catch (cause) { setLocalError((cause as Error).message) } finally { setLocalBusy(false) } })()}>Send a new code</button></div>}

    {!invitation && !setupRequired && isLogin && <div className="auth-recovery-links"><button type="button" onClick={() => switchMode('forgot')}>Forgot password?</button><span>·</span><button type="button" onClick={() => switchMode('signup')}>Create account</button></div>}
    {!invitation && !setupRequired && isLogin && <div className="auth-switch"><button type="button" onClick={() => switchMode('resend')}>Resend email confirmation</button></div>}
    {mode === 'forgot' && <p className="auth-recovery-hint">Staff without an email address on their account should ask their warehouse admin for help.</p>}
    {(mode === 'reset' || mode === 'forgot' || mode === 'resend') && <button type="button" className="auth-link-button" onClick={() => switchMode('login')}>Back to sign in</button>}
    {isSignup && <div className="auth-switch">Already have an account? <button type="button" onClick={() => switchMode('login')}>Sign in</button></div>}
    <div className="auth-security"><Icon name="help" size={16}/><span>{isSignup ? 'We’ll verify your email before activating the workspace. It starts with one warehouse.' : mode === 'forgot' ? 'Reset links are single-use and expire after 30 minutes.' : 'Protected sign-in — your connection and warehouse data are encrypted.'}</span></div>
  </section><footer className="auth-footer">Secure sign-in · WareDigitise</footer></main>
}
