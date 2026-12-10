import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  Bell,
  BrainCircuit,
  Check,
  Database,
  FileText,
  RefreshCw,
  Sparkles,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { fetchDashboard, listNotifications, markNotificationRead } from '../api/endpoints'
import { useAuth } from '../auth/useAuth'
import { useRealtimeTable } from '../auth/useRealtimeTable'
import { buildDatasetSizeChartData, buildModelBreakdownData } from '../lib/domain'
import { EmptyState, LoadingState, StatusBanner } from '../components/StateViews'

const CHART_COLORS = ['#5da8ff', '#4ce0b3', '#9d8cff', '#ffb86c']

export default function Dashboard() {
  const { session, user, handleApiError } = useAuth()
  const [dashboard, setDashboard] = useState(null)
  const [notifications, setNotifications] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadTick, setReloadTick] = useState(0)

  const refreshDashboard = useCallback(() => {
    setLoading(true)
    setReloadTick((t) => t + 1)
  }, [])

  useEffect(() => {
    if (!session) return undefined
    const controller = new AbortController()
    let active = true

    Promise.all([
      fetchDashboard(session, controller.signal),
      listNotifications(session, controller.signal),
    ])
      .then(([dashData, notifData]) => {
        if (!active) return
        setDashboard(dashData)
        setNotifications(notifData.items || dashData.notifications || [])
        setError('')
      })
      .catch((caught) => {
        if (!active || caught?.name === 'AbortError') return
        handleApiError(caught)
        setError(caught?.message || 'Unable to load dashboard data.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [session, handleApiError, reloadTick])

  const handleRealtimeChange = useCallback(() => {
    setReloadTick((t) => t + 1)
  }, [])

  const userId = user?.id
  const realtimeTables = useMemo(
    () =>
      userId
        ? [
            { table: 'datasets', filter: `owner_id=eq.${userId}` },
            { table: 'machine_learning_models', filter: `owner_id=eq.${userId}` },
            { table: 'analysis_jobs', filter: `owner_id=eq.${userId}` },
            { table: 'notifications', filter: `recipient_id=eq.${userId}` },
          ]
        : [],
    [userId],
  )

  useRealtimeTable({
    tables: realtimeTables,
    enabled: Boolean(session && user?.id),
    onChange: handleRealtimeChange,
  })

  async function handleMarkRead(notificationId) {
    try {
      const updated = await markNotificationRead(session, notificationId)
      setNotifications((prev) =>
        prev.map((item) => (item.id === notificationId ? updated : item)),
      )
    } catch (caught) {
      handleApiError(caught)
      setError(caught?.message || 'Unable to update notification.')
    }
  }

  const unreadCount = useMemo(
    () => notifications.filter((item) => !item.read_at).length,
    [notifications],
  )

  const recentDatasets = dashboard?.recent_datasets || []
  const recentModels = dashboard?.recent_models || []
  const recentPredictions = dashboard?.recent_predictions || []
  const recentReports = dashboard?.recent_reports || []

  const cards = [
    [Database, dashboard?.datasets ?? 0, 'Uploaded datasets', '/datasets'],
    [Activity, dashboard?.completed_analyses ?? 0, 'Completed analyses', '/datasets'],
    [BrainCircuit, dashboard?.trained_models ?? 0, 'Trained models', '/models'],
    [Sparkles, dashboard?.predictions ?? 0, 'Predictions', '/predictions'],
    [FileText, dashboard?.reports ?? 0, 'Analytical reports', '/reports'],
  ]

  const datasetChartData = buildDatasetSizeChartData(recentDatasets)
  const modelBreakdownData = buildModelBreakdownData(recentModels)

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Live Workspace Overview</span>
          <h1>Dashboard</h1>
        </div>
        <button
          type="button"
          className="secondary-button icon-text-button"
          onClick={refreshDashboard}
          disabled={loading}
        >
          <RefreshCw size={15} className={loading ? 'spin' : ''} />
          Refresh
        </button>
      </div>

      <StatusBanner variant="error" message={error} onDismiss={() => setError('')} />

      {loading ? (
        <LoadingState message="Loading live workspace metrics..." variant="dashboard" />
      ) : (
        <>
          <div className="metric-grid metric-grid-5">
            {cards.map(([Icon, value, label, path]) => (
              <Link className="metric-card" to={path} key={label}>
                <div className="metric-icon">
                  <Icon size={20} />
                </div>
                <strong>{value}</strong>
                <span>{label}</span>
              </Link>
            ))}
          </div>

          <div className="two-column">
            <section className="panel">
              <h2>Recent dataset volume (rows)</h2>
              {datasetChartData.length > 0 ? (
                <div className="chart-box">
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={datasetChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#22344d" />
                      <XAxis dataKey="name" stroke="#98a7bf" fontSize={12} />
                      <YAxis stroke="#98a7bf" fontSize={12} />
                      <Tooltip
                        contentStyle={{
                          background: '#0c1727',
                          border: '1px solid #263650',
                          borderRadius: 8,
                        }}
                      />
                      <Bar dataKey="rows" fill="#5da8ff" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyState
                  icon={Database}
                  title="No dataset telemetry yet"
                  description="Upload a CSV dataset to visualize row counts here."
                  action={
                    <Link className="secondary-button" to="/datasets">
                      Upload dataset
                    </Link>
                  }
                />
              )}
            </section>

            <section className="panel">
              <h2>Recent models by problem type</h2>
              {modelBreakdownData.length > 0 ? (
                <div className="chart-box">
                  <ResponsiveContainer width="100%" height={240}>
                    <PieChart>
                      <Pie
                        data={modelBreakdownData}
                        dataKey="count"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={86}
                        paddingAngle={3}
                      >
                        {modelBreakdownData.map((entry, idx) => (
                          <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          background: '#0c1727',
                          border: '1px solid #263650',
                          borderRadius: 8,
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyState
                  icon={BrainCircuit}
                  title="No trained models yet"
                  description="Train a regression, classification, or clustering model to view distribution."
                  action={
                    <Link className="secondary-button" to="/models">
                      Open ML workspace
                    </Link>
                  }
                />
              )}
            </section>
          </div>

          <div className="two-column">
            <section className="panel">
              <h2>Recent datasets</h2>
              {recentDatasets.length > 0 ? (
                recentDatasets.map((item) => (
                  <div className="list-row" key={item.id}>
                    <span>{item.original_filename}</span>
                    <b>{item.row_count ?? 0} rows</b>
                  </div>
                ))
              ) : (
                <p className="empty-copy">No datasets uploaded yet.</p>
              )}
            </section>

            <section className="panel">
              <h2>Recent models</h2>
              {recentModels.length > 0 ? (
                recentModels.map((item) => (
                  <div className="list-row" key={item.id}>
                    <span>{item.name}</span>
                    <b>
                      {item.problem_type} · {item.algorithm}
                    </b>
                  </div>
                ))
              ) : (
                <p className="empty-copy">No trained models yet.</p>
              )}
            </section>
          </div>

          <div className="two-column">
            <section className="panel">
              <h2>Recent predictions & reports</h2>
              {recentPredictions.length > 0 || recentReports.length > 0 ? (
                <>
                  {recentPredictions.map((item) => (
                    <div className="list-row" key={`pred-${item.id}`}>
                      <span>Prediction · {new Date(item.created_at).toLocaleString()}</span>
                      <b>{item.predictions?.values?.length ?? 0} output(s)</b>
                    </div>
                  ))}
                  {recentReports.map((item) => (
                    <div className="list-row" key={`rep-${item.id}`}>
                      <span>Report · {item.title}</span>
                      <b>{item.status}</b>
                    </div>
                  ))}
                </>
              ) : (
                <p className="empty-copy">No recent predictions or reports yet.</p>
              )}
            </section>

            <section className="panel">
              <div className="section-header">
                <div className="section-title-row">
                  <Bell size={17} />
                  <h2>Notifications</h2>
                </div>
                <span className={unreadCount > 0 ? 'badge badge-blue' : 'badge badge-neutral'}>
                  {unreadCount} unread
                </span>
              </div>
              {notifications.length > 0 ? (
                notifications.slice(0, 8).map((item) => (
                  <div className="list-row" key={item.id}>
                    <div className="cell-stack">
                      <strong>{item.title}</strong>
                      {item.body && <small className="muted-tag">{item.body}</small>}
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
                ))
              ) : (
                <EmptyState
                  icon={Bell}
                  title="All caught up"
                  description="No notifications have been issued for your account."
                />
              )}
            </section>
          </div>
        </>
      )}
    </div>
  )
}
