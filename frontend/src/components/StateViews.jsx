import { AlertTriangle, Ban, CheckCircle2, Info, Lock, ServerOff } from 'lucide-react'

export function SkeletonBlock({ width = '100%', height = 16, radius = 8, className = '' }) {
  return (
    <div
      className={`skeleton-block ${className}`.trim()}
      style={{ width, height, borderRadius: radius }}
      aria-hidden="true"
    />
  )
}

export function PageSkeleton({ variant = 'workspace' }) {
  if (variant === 'fullscreen') {
    return (
      <div className="app-shell" aria-busy="true" aria-label="Loading Predicta AI workspace">
        <aside className="sidebar">
          <SkeletonBlock width="140px" height={26} />
          <div className="stack-sm" style={{ marginTop: 28 }}>
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <SkeletonBlock key={idx} height={42} />
            ))}
          </div>
        </aside>
        <main className="main-content">
          <div className="topbar">
            <div className="topbar-user" style={{ gap: 6 }}>
              <SkeletonBlock width="80px" height={12} />
              <SkeletonBlock width="160px" height={16} />
            </div>
          </div>
          <div className="page">
            <PageSkeleton variant="dashboard" />
          </div>
        </main>
      </div>
    )
  }

  if (variant === 'dashboard') {
    return (
      <div className="stack-md" aria-busy="true">
        <div className="metric-grid metric-grid-5">
          {[1, 2, 3, 4, 5].map((idx) => (
            <div className="metric-card" key={idx}>
              <SkeletonBlock width="36px" height={36} />
              <SkeletonBlock width="60px" height={28} className="mt-14" />
              <SkeletonBlock width="110px" height={14} className="mt-8" />
            </div>
          ))}
        </div>
        <div className="two-column">
          {[1, 2].map((idx) => (
            <div className="panel stack-md" key={idx}>
              <SkeletonBlock width="180px" height={20} />
              <SkeletonBlock height={220} radius={10} />
            </div>
          ))}
        </div>
        <div className="two-column">
          {[1, 2].map((idx) => (
            <div className="panel stack-sm" key={idx}>
              <SkeletonBlock width="150px" height={20} />
              {[1, 2, 3, 4].map((row) => (
                <SkeletonBlock key={row} height={42} />
              ))}
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (variant === 'table') {
    return (
      <div className="stack-sm" aria-busy="true">
        <div className="skeleton-table-head">
          <SkeletonBlock width="24%" height={14} />
          <SkeletonBlock width="14%" height={14} />
          <SkeletonBlock width="14%" height={14} />
          <SkeletonBlock width="18%" height={14} />
          <SkeletonBlock width="18%" height={14} />
        </div>
        {[1, 2, 3, 4, 5].map((row) => (
          <div className="skeleton-table-row" key={row}>
            <SkeletonBlock height={38} />
          </div>
        ))}
      </div>
    )
  }

  if (variant === 'list') {
    return (
      <div className="stack-sm" aria-busy="true">
        {[1, 2, 3, 4].map((row) => (
          <SkeletonBlock key={row} height={48} />
        ))}
      </div>
    )
  }

  if (variant === 'chart') {
    return (
      <div className="stack-md" aria-busy="true">
        <div className="mini-stat-grid">
          {[1, 2, 3, 4].map((idx) => (
            <SkeletonBlock key={idx} height={64} />
          ))}
        </div>
        <SkeletonBlock height={210} radius={10} />
      </div>
    )
  }

  return (
    <div className="two-column" aria-busy="true">
      <div className="panel stack-md">
        <SkeletonBlock width="190px" height={22} />
        <SkeletonBlock height={44} />
        <SkeletonBlock height={44} />
        <SkeletonBlock height={110} />
        <SkeletonBlock width="160px" height={42} />
      </div>
      <div className="panel stack-md">
        <SkeletonBlock width="180px" height={22} />
        <div className="mini-stat-grid">
          {[1, 2, 3, 4].map((idx) => (
            <SkeletonBlock key={idx} height={64} />
          ))}
        </div>
        <SkeletonBlock height={200} radius={10} />
      </div>
    </div>
  )
}

export function LoadingState({
  message = 'Loading Predicta AI...',
  fullScreen = false,
  variant = null,
}) {
  const resolvedVariant = variant || (fullScreen ? 'fullscreen' : 'list')
  return (
    <div role="status" aria-live="polite" aria-label={message}>
      <PageSkeleton variant={resolvedVariant} />
    </div>
  )
}

export function EmptyState({ icon: Icon = Info, title, description, action = null }) {
  return (
    <div className="empty-state">
      <div className="empty-state-icon">
        <Icon size={26} />
      </div>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action && <div className="empty-state-action">{action}</div>}
    </div>
  )
}

export function StatusBanner({ variant = 'info', title, message, onDismiss = null, action = null }) {
  if (!message && !title) return null
  const Icon =
    variant === 'error'
      ? AlertTriangle
      : variant === 'success'
        ? CheckCircle2
        : variant === 'warning'
          ? AlertTriangle
          : Info

  return (
    <div className={`status-banner status-banner-${variant}`} role={variant === 'error' ? 'alert' : 'status'}>
      <Icon size={18} className="status-banner-icon" />
      <div className="status-banner-body">
        {title && <strong>{title}</strong>}
        {message && <span>{message}</span>}
      </div>
      {action}
      {onDismiss && (
        <button type="button" className="text-button" onClick={onDismiss} aria-label="Dismiss message">
          Dismiss
        </button>
      )}
    </div>
  )
}

export function UnauthorizedState({
  title = 'Access restricted',
  message = 'You do not have permission to view this resource or your session has expired.',
  action = null,
}) {
  return (
    <section className="panel state-card" role="alert">
      <div className="state-badge state-badge-warning">
        <Lock size={24} />
      </div>
      <h2>{title}</h2>
      <p>{message}</p>
      {action && <div className="state-card-actions">{action}</div>}
    </section>
  )
}

export function SuspendedState({ reason = '', onSignOut }) {
  return (
    <div className="suspended-screen">
      <section className="panel state-card" role="alert">
        <div className="state-badge state-badge-danger">
          <Ban size={26} />
        </div>
        <span className="eyebrow">Account suspended</span>
        <h2>Your workspace access is currently suspended</h2>
        <p>
          Protected API operations are disabled by the server for this account.
          {reason ? ` Reason: ${reason}` : ' Contact a Predicta AI administrator for reactivation.'}
        </p>
        {onSignOut && (
          <div className="state-card-actions">
            <button type="button" className="primary-button" onClick={onSignOut}>
              Sign out
            </button>
          </div>
        )}
      </section>
    </div>
  )
}

export function UnavailableFeatureCard({ title, description, missingEndpoints = [] }) {
  return (
    <div className="unavailable-card">
      <div className="unavailable-header">
        <span className="badge badge-unavailable">
          <ServerOff size={13} />
          Backend contract pending
        </span>
        <h3>{title}</h3>
      </div>
      <p>{description}</p>
      {missingEndpoints.length > 0 && (
        <ul className="endpoint-list">
          {missingEndpoints.map((ep) => (
            <li key={ep}>
              <code>{ep}</code>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
