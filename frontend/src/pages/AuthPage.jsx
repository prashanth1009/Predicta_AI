import { useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { BarChart3, CheckCircle2, KeyRound, LockKeyhole, Mail, RefreshCw } from 'lucide-react'
import { useAuth } from '../auth/useAuth'
import { getAuthRedirectUrl, isSupabaseConfigured } from '../lib/supabase'
import { StatusBanner } from '../components/StateViews'

function readAuthUrlFeedback() {
  if (typeof window === 'undefined') return { type: null, error: '', notice: '' }
  const searchParams = new URLSearchParams(window.location.search)
  const hashRaw = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash
  const hashParams = new URLSearchParams(hashRaw)

  const errorDesc =
    searchParams.get('error_description') ||
    hashParams.get('error_description') ||
    searchParams.get('error') ||
    hashParams.get('error') ||
    ''
  const type = searchParams.get('type') || hashParams.get('type')

  let notice = ''
  if (type === 'signup') {
    notice = 'Email verified. You can now sign in to your Predicta AI workspace.'
  } else if (type === 'recovery') {
    notice = 'Password recovery verified. Enter your new password below.'
  }

  return { type, error: errorDesc, notice }
}

export default function AuthPage() {
  const {
    supabase,
    session,
    authEvent,
    authInitializationError,
    clearRecoveryEvent,
  } = useAuth()
  const urlFeedback = useMemo(() => readAuthUrlFeedback(), [])

  const isRecoveryActive = authEvent === 'PASSWORD_RECOVERY' || urlFeedback.type === 'recovery'
  const [selectedMode, setSelectedMode] = useState('signin')
  const mode = isRecoveryActive ? 'recovery' : selectedMode

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [feedback, setFeedback] = useState(() => {
    if (urlFeedback.error) return { variant: 'error', text: urlFeedback.error }
    if (urlFeedback.notice) return { variant: 'success', text: urlFeedback.notice }
    return null
  })
  const [busy, setBusy] = useState(false)

  if (session && !isRecoveryActive) {
    return <Navigate to="/dashboard" replace />
  }

  function switchMode(nextMode) {
    setSelectedMode(nextMode)
    setFeedback(null)
    setPassword('')
    setConfirmPassword('')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!supabase || !isSupabaseConfigured) {
      setFeedback({
        variant: 'error',
        text: 'Supabase public environment variables (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY) are not configured.',
      })
      return
    }

    setBusy(true)
    setFeedback(null)
    const emailRedirectTo = getAuthRedirectUrl()

    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (error) throw error
      } else if (mode === 'signup') {
        if (password !== confirmPassword) {
          throw new Error('Passwords do not match.')
        }
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: emailRedirectTo ? { emailRedirectTo } : undefined,
        })
        if (error) throw error
        if (!data.session) {
          setFeedback({
            variant: 'success',
            text: 'Account created. Check your inbox for the verification link before signing in.',
          })
          setSelectedMode('verify')
        }
      } else if (mode === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: emailRedirectTo,
        })
        if (error) throw error
        setFeedback({
          variant: 'success',
          text: 'If an account exists for that email, a password reset link has been sent.',
        })
      } else if (mode === 'verify') {
        const { error } = await supabase.auth.resend({
          type: 'signup',
          email: email.trim(),
          options: emailRedirectTo ? { emailRedirectTo } : undefined,
        })
        if (error) throw error
        setFeedback({
          variant: 'success',
          text: 'Verification email resent. Please check your inbox and spam folder.',
        })
      } else if (mode === 'recovery') {
        if (password !== confirmPassword) {
          throw new Error('Passwords do not match.')
        }
        const { error } = await supabase.auth.updateUser({ password })
        if (error) throw error
        clearRecoveryEvent()
        setFeedback({
          variant: 'success',
          text: 'Password updated successfully.',
        })
      }
    } catch (error) {
      setFeedback({ variant: 'error', text: error?.message || 'Authentication request failed.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-layout">
      <section className="auth-brand">
        <div className="brand brand-large">
          <BarChart3 size={30} />
          <span>Predicta AI</span>
        </div>
        <h1>Turn data into decisions.</h1>
        <p>
          Secure analytics, machine learning pipelines, and predictive reporting in one isolated workspace.
        </p>
        <div className="workflow-preview">
          <span>Dataset</span>
          <b>→</b>
          <span>Analyze</span>
          <b>→</b>
          <span>Predict</span>
          <b>→</b>
          <span>Report</span>
        </div>
      </section>

      <section className="auth-card">
        {mode !== 'recovery' && (
          <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              className={mode === 'signin' ? 'active' : ''}
              onClick={() => switchMode('signin')}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              className={mode === 'signup' ? 'active' : ''}
              onClick={() => switchMode('signup')}
            >
              Create account
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'forgot'}
              className={mode === 'forgot' ? 'active' : ''}
              onClick={() => switchMode('forgot')}
            >
              Reset password
            </button>
          </div>
        )}

        <h2>
          {mode === 'signin' && 'Welcome back'}
          {mode === 'signup' && 'Create your workspace'}
          {mode === 'forgot' && 'Reset your password'}
          {mode === 'verify' && 'Verify your email'}
          {mode === 'recovery' && 'Set a new password'}
        </h2>

        {!isSupabaseConfigured && (
          <StatusBanner
            variant="warning"
            title="Configuration required"
            message="Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env to enable authentication."
          />
        )}
        {authInitializationError && (
          <StatusBanner
            variant="error"
            title="Unable to restore session"
            message={authInitializationError}
          />
        )}

        <form onSubmit={handleSubmit}>
          {mode !== 'recovery' && (
            <label>
              <span>Email address</span>
              <div className="input-wrap">
                <Mail size={17} />
                <input
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            </label>
          )}

          {(mode === 'signin' || mode === 'signup' || mode === 'recovery') && (
            <label>
              <span>{mode === 'recovery' ? 'New password' : 'Password'}</span>
              <div className="input-wrap">
                <LockKeyhole size={17} />
                <input
                  type="password"
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  placeholder="Minimum 8 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                />
              </div>
            </label>
          )}

          {(mode === 'signup' || mode === 'recovery') && (
            <label>
              <span>Confirm password</span>
              <div className="input-wrap">
                <KeyRound size={17} />
                <input
                  type="password"
                  autoComplete="new-password"
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={8}
                />
              </div>
            </label>
          )}

          {feedback && <StatusBanner variant={feedback.variant} message={feedback.text} />}

          <button type="submit" className="primary-button" disabled={busy}>
            {busy && 'Please wait...'}
            {!busy && mode === 'signin' && 'Sign in'}
            {!busy && mode === 'signup' && 'Create account'}
            {!busy && mode === 'forgot' && 'Send reset link'}
            {!busy && mode === 'verify' && 'Resend verification email'}
            {!busy && mode === 'recovery' && 'Update password'}
          </button>
        </form>

        <div className="auth-footer-links">
          {mode === 'signin' && (
            <>
              <button type="button" className="text-button" onClick={() => switchMode('verify')}>
                <RefreshCw size={14} /> Resend verification email
              </button>
              <button type="button" className="text-button" onClick={() => switchMode('forgot')}>
                Forgot password?
              </button>
            </>
          )}
          {(mode === 'verify' || mode === 'forgot') && (
            <button type="button" className="text-button" onClick={() => switchMode('signin')}>
              <CheckCircle2 size={14} /> Back to sign in
            </button>
          )}
          {mode === 'recovery' && (
            <button
              type="button"
              className="text-button"
              onClick={() => {
                clearRecoveryEvent()
                switchMode('signin')
              }}
            >
              Cancel recovery
            </button>
          )}
        </div>
      </section>
    </div>
  )
}
