import { Suspense, lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { useAuth } from './auth/useAuth'
import Shell from './components/Shell'
import { LoadingState, PageSkeleton } from './components/StateViews'
import { isAdminRole } from './lib/domain'

const AuthPage = lazy(() => import('./pages/AuthPage'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Datasets = lazy(() => import('./pages/Datasets'))
const Models = lazy(() => import('./pages/Models'))
const Predictions = lazy(() => import('./pages/Predictions'))
const Reports = lazy(() => import('./pages/Reports'))
const Profile = lazy(() => import('./pages/Profile'))
const Admin = lazy(() => import('./pages/Admin'))

function ProtectedRoute({ children }) {
  const { session, loading } = useAuth()
  if (loading) return <LoadingState message="Verifying Predicta AI session..." fullScreen />
  if (!session) return <Navigate to="/auth" replace />
  return children
}

function AdminRoute({ children }) {
  const { session, loading, profileLoading, role } = useAuth()
  if (loading || profileLoading) {
    return <LoadingState message="Verifying administrator access..." />
  }
  if (!session) return <Navigate to="/auth" replace />
  if (!isAdminRole(role)) return <Navigate to="/dashboard" replace />
  return children
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<PageSkeleton variant="fullscreen" />}>
          <Routes>
            <Route path="/auth" element={<AuthPage />} />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <Shell />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="/dashboard" replace />} />
              <Route path="dashboard" element={<Suspense fallback={<div className="page"><PageSkeleton variant="dashboard" /></div>}><Dashboard /></Suspense>} />
              <Route path="datasets" element={<Suspense fallback={<div className="page"><PageSkeleton variant="table" /></div>}><Datasets /></Suspense>} />
              <Route path="models" element={<Suspense fallback={<div className="page"><PageSkeleton variant="workspace" /></div>}><Models /></Suspense>} />
              <Route path="predictions" element={<Suspense fallback={<div className="page"><PageSkeleton variant="workspace" /></div>}><Predictions /></Suspense>} />
              <Route path="reports" element={<Suspense fallback={<div className="page"><PageSkeleton variant="dashboard" /></div>}><Reports /></Suspense>} />
              <Route path="profile" element={<Suspense fallback={<div className="page"><PageSkeleton variant="list" /></div>}><Profile /></Suspense>} />
              <Route
                path="admin"
                element={
                  <AdminRoute>
                    <Suspense fallback={<div className="page"><PageSkeleton variant="table" /></div>}>
                      <Admin />
                    </Suspense>
                  </AdminRoute>
                }
              />
            </Route>
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  )
}
