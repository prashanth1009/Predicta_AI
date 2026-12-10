import { apiRequest } from './client.js'

export function fetchHealth(signal) {
  return apiRequest('/api/v1/health', null, { requireAuth: false, signal })
}

export function fetchProfileMe(session, signal) {
  return apiRequest('/api/v1/profiles/me', session, { signal })
}

export function updateProfileMe(session, payload) {
  return apiRequest('/api/v1/profiles/me', session, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export function fetchProfileActivity(session, signal) {
  return apiRequest('/api/v1/profiles/activity', session, { signal })
}

export function fetchDashboard(session, signal) {
  return apiRequest('/api/v1/dashboard', session, { signal })
}

export function listNotifications(session, signal) {
  return apiRequest('/api/v1/notifications', session, { signal })
}

export function markNotificationRead(session, notificationId) {
  return apiRequest(`/api/v1/notifications/${encodeURIComponent(notificationId)}/read`, session, {
    method: 'POST',
  })
}

export function validateDatasetFile(session, file) {
  const form = new FormData()
  form.append('file', file)
  return apiRequest('/api/v1/datasets/validate', session, {
    method: 'POST',
    body: form,
  })
}

export function uploadDatasetFile(session, file) {
  const form = new FormData()
  form.append('file', file)
  return apiRequest('/api/v1/datasets/upload', session, {
    method: 'POST',
    body: form,
    timeoutMs: 120000,
  })
}

export function listDatasets(
  session,
  { limit = 25, offset = 0, include_processed = false } = {},
  signal,
) {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  })
  if (include_processed) {
    params.set('include_processed', 'true')
  }
  return apiRequest(`/api/v1/datasets?${params.toString()}`, session, { signal })
}

export function previewDataset(session, datasetId, signal) {
  return apiRequest(`/api/v1/datasets/${encodeURIComponent(datasetId)}/preview`, session, { signal })
}

export function getDatasetDownloadUrl(session, datasetId) {
  return apiRequest(`/api/v1/datasets/${encodeURIComponent(datasetId)}/download`, session)
}

export function deleteDataset(session, datasetId) {
  return apiRequest(`/api/v1/datasets/${encodeURIComponent(datasetId)}`, session, {
    method: 'DELETE',
  })
}

export function processDataset(session, payload) {
  return apiRequest('/api/v1/processing/process', session, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    timeoutMs: 120000,
  })
}

export function getDatasetStatistics(session, datasetId, signal) {
  return apiRequest(`/api/v1/datasets/${encodeURIComponent(datasetId)}/statistics`, session, {
    signal,
  })
}

export function getDatasetCorrelation(session, datasetId, signal) {
  return apiRequest(`/api/v1/datasets/${encodeURIComponent(datasetId)}/correlation`, session, {
    signal,
  })
}

export function getDatasetDistribution(session, datasetId, bins = 10, signal) {
  const params = new URLSearchParams({ bins: String(bins) })
  return apiRequest(
    `/api/v1/datasets/${encodeURIComponent(datasetId)}/distribution?${params.toString()}`,
    session,
    { signal },
  )
}

export function getDatasetOutliers(session, datasetId, signal) {
  return apiRequest(`/api/v1/datasets/${encodeURIComponent(datasetId)}/outliers`, session, {
    signal,
  })
}

export function trainModel(session, payload) {
  return apiRequest('/api/v1/ml/train', session, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    timeoutMs: 120000,
  })
}

export function listModels(session, signal) {
  return apiRequest('/api/v1/ml/models', session, { signal })
}

export function listModelRuns(session, modelId, signal) {
  return apiRequest(`/api/v1/ml/models/${encodeURIComponent(modelId)}/runs`, session, { signal })
}

export function getModelFeatureImportance(session, modelId, { sampleSize = 1000 } = {}, signal) {
  const params = new URLSearchParams({ sample_size: String(sampleSize) })
  return apiRequest(
    `/api/v1/ml/models/${encodeURIComponent(modelId)}/feature-importance?${params.toString()}`,
    session,
    { signal },
  )
}

export function getModelActualVsPredicted(session, modelId, { sampleSize = 1000 } = {}, signal) {
  const params = new URLSearchParams({ sample_size: String(sampleSize) })
  return apiRequest(
    `/api/v1/ml/models/${encodeURIComponent(modelId)}/actual-vs-predicted?${params.toString()}`,
    session,
    { signal },
  )
}

export function deleteModel(session, modelId) {
  return apiRequest(`/api/v1/ml/models/${encodeURIComponent(modelId)}`, session, {
    method: 'DELETE',
  })
}

export function runPrediction(session, payload) {
  return apiRequest('/api/v1/ml/predict', session, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export function listPredictions(session, signal) {
  return apiRequest('/api/v1/ml/predictions', session, { signal })
}

export function listVisualizations(session, { limit = 25, offset = 0 } = {}, signal) {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  })
  return apiRequest(`/api/v1/visualizations?${params.toString()}`, session, { signal })
}

export function createVisualization(session, payload) {
  return apiRequest('/api/v1/visualizations', session, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export function deleteVisualization(session, visualizationId) {
  return apiRequest(`/api/v1/visualizations/${encodeURIComponent(visualizationId)}`, session, {
    method: 'DELETE',
  })
}

export function listReports(session, signal) {
  return apiRequest('/api/v1/reports', session, { signal })
}

export function createReport(session, payload) {
  return apiRequest('/api/v1/reports', session, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export function getReport(session, reportId, signal) {
  return apiRequest(`/api/v1/reports/${encodeURIComponent(reportId)}`, session, { signal })
}

export function getReportDownloadUrl(session, reportId) {
  return apiRequest(`/api/v1/reports/${encodeURIComponent(reportId)}/download`, session)
}

export function adminBootstrapMainAdmin(session) {
  return apiRequest('/api/v1/admin/bootstrap-main-admin', session, {
    method: 'POST',
  })
}

export function adminListUsers(
  session,
  { search = '', role = '', account_status = '', limit = 25, offset = 0 } = {},
  signal,
) {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  })
  if (search?.trim()) params.set('search', search.trim())
  if (role) params.set('role', role)
  if (account_status) params.set('account_status', account_status)
  return apiRequest(`/api/v1/admin/users?${params.toString()}`, session, { signal })
}

export function adminSuspendUser(session, { userId, reason }) {
  return apiRequest('/api/v1/admin/suspend', session, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      user_id: userId,
      reason: reason?.trim() || null,
    }),
  })
}

export function adminReactivateUser(session, { userId, reason }) {
  return apiRequest('/api/v1/admin/reactivate', session, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      user_id: userId,
      reason: reason?.trim() || null,
    }),
  })
}

export function adminChangeUserRole(session, { userId, role }) {
  return apiRequest('/api/v1/admin/roles', session, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: userId, role }),
  })
}

export function adminGetStatistics(session, signal) {
  return apiRequest('/api/v1/admin/statistics', session, { signal })
}

export function adminListJobs(session, { limit = 25, offset = 0 } = {}, signal) {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  })
  return apiRequest(`/api/v1/admin/jobs?${params.toString()}`, session, { signal })
}

export function adminListAuditLogs(session, { limit = 25, offset = 0 } = {}, signal) {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  })
  return apiRequest(`/api/v1/admin/audit-logs?${params.toString()}`, session, { signal })
}
