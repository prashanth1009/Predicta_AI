import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  ClipboardList,
  Database,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react'
import {
  adminChangeUserRole,
  adminGetStatistics,
  adminListAuditLogs,
  adminListJobs,
  adminListUsers,
  adminReactivateUser,
  adminSuspendUser,
} from '../api/endpoints'
import { useAuth } from '../auth/useAuth'
import ConfirmModal from '../components/ConfirmModal'
import {
  EmptyState,
  LoadingState,
  StatusBanner,
  UnauthorizedState,
} from '../components/StateViews'

export default function Admin() {
  const { session, role, handleApiError } = useAuth()
  const [users, setUsers] = useState([])
  const [usersTotal, setUsersTotal] = useState(0)
  const [stats, setStats] = useState(null)
  const [jobs, setJobs] = useState([])
  const [jobsTotal, setJobsTotal] = useState(0)
  const [jobsOffset, setJobsOffset] = useState(0)
  const [auditLogs, setAuditLogs] = useState([])
  const [logsTotal, setLogsTotal] = useState(0)
  const [logsOffset, setLogsOffset] = useState(0)

  const [searchInput, setSearchInput] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [limit] = useState(25)
  const [offset, setOffset] = useState(0)
  const [activeTab, setActiveTab] = useState('users')

  const [loading, setLoading] = useState(true)
  const [forbiddenMessage, setForbiddenMessage] = useState('')
  const [banner, setBanner] = useState(null)
  const [pendingAction, setPendingAction] = useState(null)
  const [reason, setReason] = useState('')
  const [selectedRoles, setSelectedRoles] = useState({})
  const [busy, setBusy] = useState(false)
  const [reloadTick, setReloadTick] = useState(0)

  const refreshAdmin = useCallback(() => {
    setLoading(true)
    setForbiddenMessage('')
    setReloadTick((t) => t + 1)
  }, [])

  useEffect(() => {
    if (!session) return undefined
    const controller = new AbortController()
    let active = true

    Promise.all([
      adminListUsers(
        session,
        {
          search: appliedSearch,
          role: roleFilter,
          account_status: statusFilter,
          limit,
          offset,
        },
        controller.signal,
      ),
      adminGetStatistics(session, controller.signal),
      adminListJobs(session, { limit, offset: jobsOffset }, controller.signal),
      adminListAuditLogs(session, { limit, offset: logsOffset }, controller.signal),
    ])
      .then(([usersRes, statsRes, jobsRes, logsRes]) => {
        if (!active) return
        setUsers(usersRes.items || [])
        setUsersTotal(usersRes.total ?? (usersRes.items || []).length)
        setStats(statsRes)
        setJobs(jobsRes.items || [])
        setJobsTotal(jobsRes.total ?? (jobsRes.items || []).length)
        setAuditLogs(logsRes.items || [])
        setLogsTotal(logsRes.total ?? (logsRes.items || []).length)
        setForbiddenMessage('')
      })
      .catch((error) => {
        if (!active || error?.name === 'AbortError') return
        handleApiError(error)
        if (error?.isForbidden) {
          setForbiddenMessage(error.detail || 'Administrator access required.')
        } else {
          setBanner({ variant: 'error', text: error.message })
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [
    session,
    appliedSearch,
    roleFilter,
    statusFilter,
    limit,
    offset,
    jobsOffset,
    logsOffset,
    handleApiError,
    reloadTick,
  ])

  function handleSearchSubmit(event) {
    event.preventDefault()
    setOffset(0)
    setAppliedSearch(searchInput)
  }

  async function executePendingAction() {
    if (!pendingAction) return
    setBusy(true)
    setBanner(null)
    try {
      if (pendingAction.type === 'suspend') {
        await adminSuspendUser(session, { userId: pendingAction.user.id, reason })
        setBanner({
          variant: 'success',
          text: `Account ${pendingAction.user.email || pendingAction.user.id} suspended.`,
        })
      } else if (pendingAction.type === 'reactivate') {
        await adminReactivateUser(session, { userId: pendingAction.user.id, reason })
        setBanner({
          variant: 'success',
          text: `Account ${pendingAction.user.email || pendingAction.user.id} reactivated.`,
        })
      } else if (pendingAction.type === 'role') {
        await adminChangeUserRole(session, {
          userId: pendingAction.user.id,
          role: pendingAction.nextRole,
        })
        setBanner({
          variant: 'success',
          text: `Updated role for ${pendingAction.user.email || pendingAction.user.id} to ${pendingAction.nextRole}.`,
        })
      }
      setPendingAction(null)
      setReason('')
      refreshAdmin()
    } catch (error) {
      handleApiError(error)
      setBanner({ variant: 'error', text: error.message })
      setPendingAction(null)
    } finally {
      setBusy(false)
    }
  }

  if (forbiddenMessage) {
    return (
      <div className="page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">Restricted Area</span>
            <h1>Administration</h1>
          </div>
        </div>
        <UnauthorizedState
          title="Administrator access required"
          message={forbiddenMessage}
          action={
            <Link className="primary-button button-link" to="/dashboard">
              Return to dashboard
            </Link>
          }
        />
      </div>
    )
  }

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Restricted Area</span>
          <h1>Administration</h1>
        </div>
        <button
          type="button"
          className="secondary-button icon-text-button"
          onClick={refreshAdmin}
          disabled={loading}
        >
          <RefreshCw size={15} className={loading ? 'spin' : ''} />
          Refresh
        </button>
      </div>

      <StatusBanner
        variant={banner?.variant}
        message={banner?.text}
        onDismiss={() => setBanner(null)}
      />

      {stats && (
        <div className="metric-grid metric-grid-5" style={{ marginBottom: 16 }}>
          <div className="metric-card">
            <div className="metric-icon">
              <Users size={18} />
            </div>
            <strong>{stats.profiles ?? 0}</strong>
            <span>Users ({stats.suspended_users ?? 0} suspended)</span>
          </div>
          <div className="metric-card">
            <div className="metric-icon">
              <Database size={18} />
            </div>
            <strong>{stats.datasets ?? 0}</strong>
            <span>Datasets</span>
          </div>
          <div className="metric-card">
            <div className="metric-icon">
              <Activity size={18} />
            </div>
            <strong>{stats.machine_learning_models ?? 0}</strong>
            <span>ML models</span>
          </div>
          <div className="metric-card">
            <div className="metric-icon">
              <ClipboardList size={18} />
            </div>
            <strong>{stats.prediction_results ?? 0}</strong>
            <span>Predictions</span>
          </div>
          <div className="metric-card">
            <div className="metric-icon">
              <ShieldAlert size={18} />
            </div>
            <strong>{stats.analysis_jobs ?? 0}</strong>
            <span>Jobs ({stats.failed_jobs ?? 0} failed)</span>
          </div>
        </div>
      )}

      <section className="panel stack-md">
        <div className="section-header">
          <div className="pill-tabs">
            <button
              type="button"
              className={activeTab === 'users' ? 'active' : ''}
              onClick={() => setActiveTab('users')}
            >
              Users ({usersTotal})
            </button>
            <button
              type="button"
              className={activeTab === 'jobs' ? 'active' : ''}
              onClick={() => setActiveTab('jobs')}
            >
              Analysis Jobs ({jobsTotal})
            </button>
            <button
              type="button"
              className={activeTab === 'audit' ? 'active' : ''}
              onClick={() => setActiveTab('audit')}
            >
              Audit Logs ({logsTotal})
            </button>
          </div>
        </div>

        {loading ? (
          <LoadingState message="Verifying administrator permissions and loading telemetry..." variant="table" />
        ) : (
          <>
            {activeTab === 'users' && (
              <div className="stack-md">
                <form className="filter-bar" onSubmit={handleSearchSubmit}>
                  <div className="input-wrap search-wrap">
                    <Search size={16} />
                    <input
                      type="search"
                      placeholder="Search email or name..."
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                    />
                  </div>
                  <select
                    aria-label="Filter by role"
                    value={roleFilter}
                    onChange={(e) => {
                      setOffset(0)
                      setRoleFilter(e.target.value)
                    }}
                  >
                    <option value="">All roles</option>
                    <option value="user">user</option>
                    <option value="admin">admin</option>
                    <option value="main_admin">main_admin</option>
                  </select>
                  <select
                    aria-label="Filter by account status"
                    value={statusFilter}
                    onChange={(e) => {
                      setOffset(0)
                      setStatusFilter(e.target.value)
                    }}
                  >
                    <option value="">All statuses</option>
                    <option value="active">active</option>
                    <option value="suspended">suspended</option>
                  </select>
                  <button type="submit" className="secondary-button">
                    Search
                  </button>
                </form>

                {users.length > 0 ? (
                  <>
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>User</th>
                            <th>Role</th>
                            <th>Status</th>
                            <th>Created</th>
                            <th>Account actions</th>
                            <th>
                              Role assignment{' '}
                              {role && role !== 'main_admin' ? '(Main Admin only)' : ''}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {users.map((item) => {
                            const chosenRole = selectedRoles[item.id] ?? item.role ?? 'user'
                            const isMainAdmin = item.role === 'main_admin'
                            const isSuspendedRow = item.status === 'suspended'
                            return (
                              <tr key={item.id}>
                                <td>
                                  <div className="cell-stack">
                                    <strong>{item.email || item.id}</strong>
                                    {item.full_name && <small>{item.full_name}</small>}
                                    <small className="muted-tag">{item.id}</small>
                                  </div>
                                </td>
                                <td>
                                  <span
                                    className={`badge ${isMainAdmin ? 'badge-purple' : item.role === 'admin' ? 'badge-blue' : 'badge-neutral'}`}
                                  >
                                    {item.role || 'user'}
                                  </span>
                                </td>
                                <td>
                                  <span
                                    className={`badge ${isSuspendedRow ? 'badge-unavailable' : 'badge-neutral'}`}
                                  >
                                    {item.status || 'active'}
                                  </span>
                                </td>
                                <td>
                                  {item.created_at
                                    ? new Date(item.created_at).toLocaleDateString()
                                    : '—'}
                                </td>
                                <td>
                                  <div className="action-row">
                                    <button
                                      type="button"
                                      className="secondary-button"
                                      disabled={isMainAdmin || isSuspendedRow}
                                      onClick={() => {
                                        setReason('')
                                        setPendingAction({ type: 'suspend', user: item })
                                      }}
                                    >
                                      Suspend
                                    </button>
                                    <button
                                      type="button"
                                      className="secondary-button"
                                      disabled={!isSuspendedRow}
                                      onClick={() => {
                                        setReason('')
                                        setPendingAction({ type: 'reactivate', user: item })
                                      }}
                                    >
                                      Reactivate
                                    </button>
                                  </div>
                                </td>
                                <td>
                                  <div className="action-row">
                                    <select
                                      aria-label={`Role for ${item.email || item.id}`}
                                      value={chosenRole === 'main_admin' ? 'admin' : chosenRole}
                                      disabled={isMainAdmin}
                                      onChange={(e) =>
                                        setSelectedRoles((prev) => ({
                                          ...prev,
                                          [item.id]: e.target.value,
                                        }))
                                      }
                                    >
                                      <option value="user">user</option>
                                      <option value="admin">admin</option>
                                    </select>
                                    <button
                                      type="button"
                                      className="secondary-button"
                                      disabled={isMainAdmin}
                                      onClick={() =>
                                        setPendingAction({
                                          type: 'role',
                                          user: item,
                                          nextRole:
                                            chosenRole === 'main_admin' ? 'admin' : chosenRole,
                                        })
                                      }
                                    >
                                      Apply
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div className="pagination-controls">
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={offset === 0}
                        onClick={() => setOffset((prev) => Math.max(0, prev - limit))}
                      >
                        Previous
                      </button>
                      <span className="muted-caption">
                        Showing {offset + 1}–{Math.min(offset + users.length, usersTotal)} of{' '}
                        {usersTotal}
                      </span>
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={offset + users.length >= usersTotal}
                        onClick={() => setOffset((prev) => prev + limit)}
                      >
                        Next
                      </button>
                    </div>
                  </>
                ) : (
                  <EmptyState
                    icon={ShieldCheck}
                    title="No matching users"
                    description="No registered profiles match the current filters."
                  />
                )}
              </div>
            )}

            {activeTab === 'jobs' && (
              jobs.length > 0 ? (
                <div className="stack-md">
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Job type</th>
                          <th>Status</th>
                          <th>Owner ID</th>
                          <th>Dataset ID</th>
                          <th>Error</th>
                          <th>Created</th>
                        </tr>
                      </thead>
                      <tbody>
                        {jobs.map((job) => (
                          <tr key={job.id}>
                            <td>{job.job_type}</td>
                            <td>
                              <span
                                className={`badge ${job.status === 'failed' ? 'badge-unavailable' : 'badge-blue'}`}
                              >
                                {job.status}
                              </span>
                            </td>
                            <td>
                              <code>{job.owner_id}</code>
                            </td>
                            <td>
                              <code>{job.dataset_id || '—'}</code>
                            </td>
                            <td>{job.error_message || '—'}</td>
                            <td>
                              {job.created_at ? new Date(job.created_at).toLocaleString() : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="pagination-controls">
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={jobsOffset === 0}
                      onClick={() => setJobsOffset((prev) => Math.max(0, prev - limit))}
                    >
                      Previous
                    </button>
                    <span className="muted-caption">
                      Showing {jobsOffset + 1}–{Math.min(jobsOffset + jobs.length, jobsTotal)} of{' '}
                      {jobsTotal}
                    </span>
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={jobsOffset + jobs.length >= jobsTotal}
                      onClick={() => setJobsOffset((prev) => prev + limit)}
                    >
                      Next
                    </button>
                  </div>
                </div>
              ) : (
                <EmptyState
                  icon={Activity}
                  title="No background jobs"
                  description="Analysis and processing jobs across the platform will appear here."
                />
              )
            )}

            {activeTab === 'audit' && (
              auditLogs.length > 0 ? (
                <div className="stack-md">
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Action</th>
                          <th>Actor ID</th>
                          <th>Target</th>
                          <th>Metadata</th>
                          <th>Timestamp</th>
                        </tr>
                      </thead>
                      <tbody>
                        {auditLogs.map((entry) => (
                          <tr key={entry.id}>
                            <td>
                              <span className="badge badge-blue">{entry.action}</span>
                            </td>
                            <td>
                              <code>{entry.actor_id || '—'}</code>
                            </td>
                            <td>
                              {entry.target_type}: <code>{entry.target_id || '—'}</code>
                            </td>
                            <td>
                              <code>{JSON.stringify(entry.metadata || {})}</code>
                            </td>
                            <td>
                              {entry.created_at ? new Date(entry.created_at).toLocaleString() : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="pagination-controls">
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={logsOffset === 0}
                      onClick={() => setLogsOffset((prev) => Math.max(0, prev - limit))}
                    >
                      Previous
                    </button>
                    <span className="muted-caption">
                      Showing {logsOffset + 1}–{Math.min(logsOffset + auditLogs.length, logsTotal)}{' '}
                      of {logsTotal}
                    </span>
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={logsOffset + auditLogs.length >= logsTotal}
                      onClick={() => setLogsOffset((prev) => prev + limit)}
                    >
                      Next
                    </button>
                  </div>
                </div>
              ) : (
                <EmptyState
                  icon={ClipboardList}
                  title="No audit events"
                  description="Privileged role and account status changes are recorded here."
                />
              )
            )}
          </>
        )}
      </section>

      <ConfirmModal
        open={Boolean(pendingAction)}
        title={
          pendingAction?.type === 'suspend'
            ? 'Suspend user account?'
            : pendingAction?.type === 'reactivate'
              ? 'Reactivate user account?'
              : 'Change user role?'
        }
        description={
          pendingAction?.type === 'role'
            ? `Assign role "${pendingAction.nextRole}" to ${pendingAction.user?.email || pendingAction.user?.id}? Requires Main Admin privileges.`
            : `Target account: ${pendingAction?.user?.email || pendingAction?.user?.id}`
        }
        confirmLabel={
          pendingAction?.type === 'suspend'
            ? 'Suspend account'
            : pendingAction?.type === 'reactivate'
              ? 'Reactivate account'
              : 'Update role'
        }
        danger={pendingAction?.type === 'suspend'}
        busy={busy}
        onConfirm={executePendingAction}
        onCancel={() => setPendingAction(null)}
      >
        {(pendingAction?.type === 'suspend' || pendingAction?.type === 'reactivate') && (
          <label style={{ marginTop: 12 }}>
            <span>Audit reason (optional)</span>
            <input
              type="text"
              placeholder="Enter reason for audit log..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
        )}
      </ConfirmModal>
    </div>
  )
}
