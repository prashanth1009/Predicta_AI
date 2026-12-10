import { useCallback, useEffect, useState } from 'react'
import { Bell, Check, LockKeyhole, RefreshCw, ShieldAlert, UserRound } from 'lucide-react'
import {
  adminBootstrapMainAdmin,
  fetchProfileActivity,
  markNotificationRead,
  updateProfileMe,
} from '../api/endpoints'
import { useAuth } from '../auth/useAuth'
import { resolveRoleLabel, validateProfileUpdate } from '../lib/domain'
import { EmptyState, LoadingState, StatusBanner } from '../components/StateViews'

export default function Profile() {
  const {
    supabase,
    session,
    user,
    profile,
    profileLoading,
    role,
    accountStatus,
    refreshProfile,
    handleApiError,
  } = useAuth()

  const [fullName, setFullName] = useState(() => profile?.full_name || '')
  const [avatarUrl, setAvatarUrl] = useState(() => profile?.avatar_url || '')
  const [profileBanner, setProfileBanner] = useState(null)
  const [profileBusy, setProfileBusy] = useState(false)

  const [activityNotifications, setActivityNotifications] = useState([])
  const [activityLoading, setActivityLoading] = useState(true)
  const [activityBanner, setActivityBanner] = useState(null)
  const [reloadTick, setReloadTick] = useState(0)

  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordBanner, setPasswordBanner] = useState(null)
  const [passwordBusy, setPasswordBusy] = useState(false)

  const [bootstrapBanner, setBootstrapBanner] = useState(null)
  const [bootstrapBusy, setBootstrapBusy] = useState(false)

  useEffect(() => {
    if (!session) return undefined
    const controller = new AbortController()
    let active = true

    fetchProfileActivity(session, controller.signal)
      .then((data) => {
        if (!active) return
        setActivityNotifications(data.notifications || [])
        if (data.profile) {
          setFullName(data.profile.full_name || '')
          setAvatarUrl(data.profile.avatar_url || '')
        }
        setActivityBanner(null)
      })
      .catch((error) => {
        if (!active || error?.name === 'AbortError') return
        handleApiError(error)
        setActivityBanner({ variant: 'error', text: error.message })
      })
      .finally(() => {
        if (active) setActivityLoading(false)
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [session, handleApiError, reloadTick])

  const refreshAll = useCallback(async () => {
    setActivityLoading(true)
    setReloadTick((t) => t + 1)
    await refreshProfile()
  }, [refreshProfile])

  async function handleProfileSave(event) {
    event.preventDefault()
    setProfileBanner(null)
    let payload
    try {
      payload = validateProfileUpdate({ full_name: fullName, avatar_url: avatarUrl })
    } catch (validationError) {
      setProfileBanner({ variant: 'error', text: validationError.message })
      return
    }

    setProfileBusy(true)
    try {
      const updated = await updateProfileMe(session, payload)
      setFullName(updated.full_name || '')
      setAvatarUrl(updated.avatar_url || '')
      await refreshProfile()
      setProfileBanner({ variant: 'success', text: 'Profile updated successfully.' })
    } catch (error) {
      handleApiError(error)
      setProfileBanner({ variant: 'error', text: error.message })
    } finally {
      setProfileBusy(false)
    }
  }

  async function handleMarkRead(notificationId) {
    try {
      const updated = await markNotificationRead(session, notificationId)
      setActivityNotifications((prev) =>
        prev.map((item) => (item.id === notificationId ? updated : item)),
      )
    } catch (error) {
      handleApiError(error)
      setActivityBanner({ variant: 'error', text: error.message })
    }
  }

  async function handlePasswordUpdate(event) {
    event.preventDefault()
    if (!supabase) {
      setPasswordBanner({ variant: 'error', text: 'Supabase client is not configured.' })
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordBanner({ variant: 'error', text: 'Passwords do not match.' })
      return
    }

    setPasswordBusy(true)
    setPasswordBanner(null)
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword })
      if (error) throw error
      setNewPassword('')
      setConfirmPassword('')
      setPasswordBanner({ variant: 'success', text: 'Password updated successfully.' })
    } catch (error) {
      setPasswordBanner({ variant: 'error', text: error?.message || 'Unable to update password.' })
    } finally {
      setPasswordBusy(false)
    }
  }

  async function handleBootstrapMainAdmin() {
    setBootstrapBusy(true)
    setBootstrapBanner(null)
    try {
      const data = await adminBootstrapMainAdmin(session)
      await refreshProfile()
      setBootstrapBanner({
        variant: 'success',
        text: `Main Admin provisioned for user ${data.user_id}.`,
      })
    } catch (error) {
      handleApiError(error)
      setBootstrapBanner({ variant: 'error', text: error.message })
    } finally {
      setBootstrapBusy(false)
    }
  }

  const email = profile?.email || user?.email || 'Unavailable'
  const verifiedAt = user?.email_confirmed_at
    ? new Date(user.email_confirmed_at).toLocaleString()
    : 'Not confirmed'

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Account</span>
          <h1>Profile and settings</h1>
        </div>
        <button
          type="button"
          className="secondary-button icon-text-button"
          onClick={refreshAll}
          disabled={profileLoading || activityLoading}
        >
          <RefreshCw size={15} className={profileLoading || activityLoading ? 'spin' : ''} />
          Sync profile
        </button>
      </div>

      <section className="panel profile-summary-grid">
        {profile?.avatar_url ? (
          <img className="avatar-img" src={profile.avatar_url} alt={profile.full_name || email} />
        ) : (
          <div className="avatar">{(profile?.full_name || email)?.[0]?.toUpperCase() || 'U'}</div>
        )}
        <div>
          <span>Display name</span>
          <strong>{profile?.full_name || 'Not set'}</strong>
        </div>
        <div>
          <span>Email</span>
          <strong>{email}</strong>
        </div>
        <div>
          <span>Role</span>
          <strong>{resolveRoleLabel(role)}</strong>
        </div>
        <div>
          <span>Account status</span>
          <strong>{accountStatus || 'active'}</strong>
        </div>
        <div>
          <span>Email verified</span>
          <strong>{verifiedAt}</strong>
        </div>
      </section>

      <div className="two-column">
        <section className="panel form-stack">
          <div className="section-title-row">
            <UserRound size={18} />
            <h2>Profile details</h2>
          </div>
          <form className="form-stack" onSubmit={handleProfileSave}>
            <label>
              <span>Full name</span>
              <input
                type="text"
                maxLength={120}
                placeholder="Your display name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </label>
            <label>
              <span>Avatar URL (HTTPS only)</span>
              <input
                type="url"
                maxLength={2048}
                placeholder="https://example.com/avatar.png"
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
              />
            </label>
            <StatusBanner
              variant={profileBanner?.variant}
              message={profileBanner?.text}
              onDismiss={() => setProfileBanner(null)}
            />
            <button type="submit" className="primary-button" disabled={profileBusy}>
              {profileBusy ? 'Saving...' : 'Save profile'}
            </button>
          </form>
        </section>

        <section className="panel form-stack">
          <div className="section-title-row">
            <LockKeyhole size={18} />
            <h2>Security & password</h2>
          </div>
          <form className="form-stack" onSubmit={handlePasswordUpdate}>
            <label>
              <span>New password</span>
              <input
                type="password"
                minLength={8}
                required
                placeholder="Minimum 8 characters"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </label>
            <label>
              <span>Confirm new password</span>
              <input
                type="password"
                minLength={8}
                required
                placeholder="Re-enter password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </label>
            <StatusBanner
              variant={passwordBanner?.variant}
              message={passwordBanner?.text}
              onDismiss={() => setPasswordBanner(null)}
            />
            <button type="submit" className="primary-button" disabled={passwordBusy}>
              {passwordBusy ? 'Updating...' : 'Update password'}
            </button>
          </form>
        </section>
      </div>

      <div className="two-column">
        <section className="panel stack-md">
          <div className="section-title-row">
            <Bell size={18} />
            <h2>Account activity & notifications</h2>
          </div>
          <StatusBanner
            variant={activityBanner?.variant}
            message={activityBanner?.text}
            onDismiss={() => setActivityBanner(null)}
          />
          {activityLoading ? (
            <LoadingState message="Loading account activity..." />
          ) : activityNotifications.length > 0 ? (
            <div className="stack-sm">
              {activityNotifications.map((item) => (
                <div className="list-row" key={item.id}>
                  <div className="cell-stack">
                    <strong>{item.title}</strong>
                    {item.body && <small className="muted-tag">{item.body}</small>}
                    <small className="muted-tag">
                      {item.created_at ? new Date(item.created_at).toLocaleString() : '—'}
                    </small>
                  </div>
                  {item.read_at ? (
                    <span className="badge badge-neutral">Read</span>
                  ) : (
                    <button
                      type="button"
                      className="secondary-button icon-text-button"
                      onClick={() => handleMarkRead(item.id)}
                    >
                      <Check size={13} />
                      Mark read
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Bell}
              title="No recent account activity"
              description="Notifications and account events will appear here when triggered."
            />
          )}
        </section>

        <section className="panel stack-md">
          <div className="section-title-row">
            <ShieldAlert size={18} />
            <h2>Initial Main Admin provisioning</h2>
          </div>
          <p className="empty-copy">
            One-time bootstrap verified strictly by the server. Rejected if an administrator already
            exists or the account is ineligible.
          </p>
          <StatusBanner
            variant={bootstrapBanner?.variant}
            message={bootstrapBanner?.text}
            onDismiss={() => setBootstrapBanner(null)}
          />
          <div>
            <button
              type="button"
              className="secondary-button"
              onClick={handleBootstrapMainAdmin}
              disabled={bootstrapBusy}
            >
              {bootstrapBusy ? 'Verifying...' : 'Bootstrap Main Admin'}
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}
