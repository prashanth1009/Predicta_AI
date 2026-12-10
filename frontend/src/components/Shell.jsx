import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity,
  BarChart3,
  BrainCircuit,
  Database,
  FileBarChart,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react'
import { fetchHealth } from '../api/endpoints'
import { useAuth } from '../auth/useAuth'
import { isAdminRole, resolveRoleLabel } from '../lib/domain'
import { StatusBanner, SuspendedState } from './StateViews'

const primaryLinks = [
  ['/dashboard', LayoutDashboard, 'Dashboard'],
  ['/datasets', Database, 'Datasets'],
  ['/models', BrainCircuit, 'ML Workspace'],
  ['/predictions', Sparkles, 'Predictions'],
  ['/reports', FileBarChart, 'Visualizations & Reports'],
  ['/profile', UserRound, 'Profile & Settings'],
]

export default function Shell() {
  const {
    user,
    profile,
    role,
    isSuspended,
    suspendedDetail,
    unauthorizedDetail,
    signOut,
  } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [apiHealth, setApiHealth] = useState({ status: 'checking', label: 'Checking API...' })

  useEffect(() => {
    const controller = new AbortController()
    function checkHealth() {
      fetchHealth(controller.signal)
        .then((data) => {
          if (data?.status === 'ok') {
            setApiHealth({ status: 'online', label: 'API Online' })
          } else {
            setApiHealth({ status: 'degraded', label: 'API Degraded' })
          }
        })
        .catch((error) => {
          if (error?.name === 'AbortError') return
          setApiHealth({ status: 'offline', label: 'API Unreachable' })
        })
    }
    checkHealth()
    const timer = setInterval(checkHealth, 60000)
    return () => {
      controller.abort()
      clearInterval(timer)
    }
  }, [])

  async function handleLogout() {
    await signOut()
    navigate('/auth')
  }

  if (isSuspended) {
    return <SuspendedState reason={suspendedDetail} onSignOut={handleLogout} />
  }

  // Navigation hiding is strictly UX convenience; FastAPI enforces all role checks server-side.
  const showAdminNav = isAdminRole(role)
  const displayName = profile?.full_name || user?.email || 'Authenticated user'

  return (
    <div className="app-shell">
      {menuOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setMenuOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-top">
          <div className="brand">
            <BarChart3 size={22} />
            <span>Predicta AI</span>
          </div>
          <button
            type="button"
            className="icon-button mobile-only"
            onClick={() => setMenuOpen(false)}
            aria-label="Close navigation menu"
          >
            <X size={18} />
          </button>
        </div>

        <nav aria-label="Main navigation">
          {primaryLinks.map(([path, Icon, label]) => (
            <NavLink key={path} to={path} onClick={() => setMenuOpen(false)}>
              <Icon size={18} />
              <span>{label}</span>
            </NavLink>
          ))}
          {showAdminNav && (
            <NavLink to="/admin" onClick={() => setMenuOpen(false)}>
              <ShieldCheck size={18} />
              <span>Administration</span>
            </NavLink>
          )}
        </nav>

        <div className="sidebar-footer">
          <div className={`health-pill health-${apiHealth.status}`}>
            <Activity size={14} />
            <span>{apiHealth.label}</span>
          </div>
          <button type="button" className="logout-button" onClick={handleLogout}>
            <LogOut size={18} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <button
            type="button"
            className="icon-button mobile-only"
            onClick={() => setMenuOpen(true)}
            aria-label="Open navigation menu"
          >
            <Menu size={18} />
          </button>
          <div className="topbar-user">
            <span className="eyebrow">{resolveRoleLabel(role)}</span>
            <strong>{displayName}</strong>
          </div>
        </header>

        {unauthorizedDetail && (
          <div className="topbar-alert">
            <StatusBanner
              variant="error"
              title="Authentication expired or rejected"
              message={unauthorizedDetail}
              action={
                <button type="button" className="secondary-button" onClick={handleLogout}>
                  Sign in again
                </button>
              }
            />
          </div>
        )}

        <Outlet />
      </main>
    </div>
  )
}
