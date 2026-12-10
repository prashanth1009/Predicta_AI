import { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchProfileMe } from '../api/endpoints'
import { supabase } from '../lib/supabase'
import { AuthContext } from './context'

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(() => Boolean(supabase))
  const [authInitializationError, setAuthInitializationError] = useState('')
  const [authEvent, setAuthEvent] = useState(null)
  const [profile, setProfile] = useState(null)
  const [profileLoading, setProfileLoading] = useState(false)
  const [profileError, setProfileError] = useState('')
  const [suspendedDetail, setSuspendedDetail] = useState('')
  const [unauthorizedDetail, setUnauthorizedDetail] = useState('')

  const applyProfileResult = useCallback((data) => {
    setProfile(data)
    if (data?.status === 'suspended') {
      setSuspendedDetail(data.reason || 'Your account has been suspended by an administrator.')
    } else {
      setSuspendedDetail('')
    }
    setUnauthorizedDetail('')
  }, [])

  const applyProfileError = useCallback((error) => {
    if (error?.isSuspended) {
      setSuspendedDetail(error.detail || 'Account suspended')
    } else if (error?.isUnauthorized) {
      setUnauthorizedDetail(error.detail || 'Session expired or invalid.')
    } else {
      setProfileError(error?.message || 'Unable to load profile')
    }
  }, [])

  useEffect(() => {
    if (!supabase) return undefined

    let active = true
    let sessionResolved = false
    const timeoutId = setTimeout(() => {
      if (!active || sessionResolved) return
      sessionResolved = true
      setAuthInitializationError(
        'Restoring your session timed out. Check your connection and sign in again.',
      )
      setSession(null)
      setLoading(false)
    }, 12000)

    supabase.auth.getSession().then(({ data, error }) => {
      if (!active || sessionResolved) return
      sessionResolved = true
      setAuthInitializationError(error?.message || '')
      setSession(data?.session ?? null)
    }).catch((error) => {
      if (!active || sessionResolved) return
      sessionResolved = true
      setAuthInitializationError(
        error?.message || 'Unable to restore your saved session. Please sign in again.',
      )
      setSession(null)
    }).finally(() => {
      clearTimeout(timeoutId)
      if (active) setLoading(false)
    })

    const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return
      if (!sessionResolved) {
        sessionResolved = true
        clearTimeout(timeoutId)
        setLoading(false)
      }
      setAuthInitializationError('')
      setAuthEvent(event)
      setSession(nextSession)
      if (!nextSession) {
        setProfile(null)
        setSuspendedDetail('')
        setUnauthorizedDetail('')
      }
    })

    return () => {
      active = false
      clearTimeout(timeoutId)
      data.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!session?.access_token) return undefined
    const controller = new AbortController()
    let active = true

    async function syncProfile() {
      try {
        const data = await fetchProfileMe(session, controller.signal)
        if (!active) return
        applyProfileResult(data)
        setProfileError('')
      } catch (error) {
        if (!active || error?.name === 'AbortError') return
        applyProfileError(error)
      } finally {
        if (active) setProfileLoading(false)
      }
    }

    syncProfile()
    return () => {
      active = false
      controller.abort()
    }
  }, [session, applyProfileResult, applyProfileError])

  const handleApiError = useCallback((error) => {
    if (!error) return
    if (error.isSuspended) {
      setSuspendedDetail(error.detail || 'Account suspended')
    } else if (error.isUnauthorized) {
      setUnauthorizedDetail(error.detail || 'Your session is invalid or expired. Please sign in again.')
    }
  }, [])

  const signOut = useCallback(async () => {
    setSuspendedDetail('')
    setUnauthorizedDetail('')
    setAuthEvent(null)
    setProfile(null)
    if (supabase) {
      await supabase.auth.signOut()
    }
    setSession(null)
  }, [])

  const refreshProfile = useCallback(async () => {
    if (!session?.access_token) return null
    setProfileLoading(true)
    setProfileError('')
    try {
      const data = await fetchProfileMe(session)
      applyProfileResult(data)
      return data
    } catch (error) {
      applyProfileError(error)
      return null
    } finally {
      setProfileLoading(false)
    }
  }, [session, applyProfileResult, applyProfileError])

  const clearRecoveryEvent = useCallback(() => {
    setAuthEvent(null)
  }, [])

  const value = useMemo(
    () => ({
      supabase,
      session,
      loading,
      authInitializationError,
      user: session?.user ?? null,
      authEvent,
      clearRecoveryEvent,
      profile,
      profileLoading,
      profileError,
      role: profile?.role ?? null,
      accountStatus: profile?.status ?? (suspendedDetail ? 'suspended' : null),
      isSuspended: Boolean(suspendedDetail) || profile?.status === 'suspended',
      suspendedDetail,
      unauthorizedDetail,
      handleApiError,
      refreshProfile,
      signOut,
    }),
    [
      session,
      loading,
      authInitializationError,
      authEvent,
      clearRecoveryEvent,
      profile,
      profileLoading,
      profileError,
      suspendedDetail,
      unauthorizedDetail,
      handleApiError,
      refreshProfile,
      signOut,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
