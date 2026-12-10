import assert from 'node:assert/strict'
import test from 'node:test'
import { ApiError, createApiRequest, formatErrorDetail } from '../src/api/client.js'
import {
  adminBootstrapMainAdmin,
  adminChangeUserRole,
  adminGetStatistics,
  adminListAuditLogs,
  adminListJobs,
  adminListUsers,
  adminReactivateUser,
  adminSuspendUser,
  createReport,
  createVisualization,
  deleteDataset,
  deleteModel,
  deleteVisualization,
  fetchDashboard,
  fetchHealth,
  fetchProfileActivity,
  fetchProfileMe,
  getDatasetCorrelation,
  getDatasetDistribution,
  getDatasetDownloadUrl,
  getDatasetOutliers,
  getDatasetStatistics,
  getModelActualVsPredicted,
  getModelFeatureImportance,
  getReport,
  getReportDownloadUrl,
  listDatasets,
  listModelRuns,
  listModels,
  listNotifications,
  listPredictions,
  listReports,
  listVisualizations,
  markNotificationRead,
  previewDataset,
  processDataset,
  runPrediction,
  trainModel,
  updateProfileMe,
  uploadDatasetFile,
  validateDatasetFile,
} from '../src/api/endpoints.js'
import {
  buildActualVsPredictedChartData,
  buildAlgorithmBreakdownData,
  buildDatasetSizeChartData,
  buildFeatureImportanceChartData,
  buildHistogramChartData,
  buildModelBreakdownData,
  buildPredictionHistoryChartData,
  buildPredictionRows,
  buildProcessPayload,
  buildSupervisedMetricsChartData,
  isAdminRole,
  resolveEvaluationChartState,
  resolveRoleLabel,
  supportsActualVsPredicted,
  supportsFeatureImportance,
  validateCsvFileClient,
  validateProfileUpdate,
  validateTrainingConfig,
} from '../src/lib/domain.js'

test('apiRequest rejects missing session with 401 ApiError', async () => {
  const req = createApiRequest({ apiUrl: 'http://localhost:8000', fetchImpl: async () => new Response('{}') })
  await assert.rejects(
    () => req('/api/v1/datasets', null),
    (err) => err instanceof ApiError && err.status === 401 && err.isUnauthorized === true,
  )
})

test('apiRequest sends Authorization Bearer token and parses JSON', async () => {
  let capturedUrl = ''
  let capturedAuth = ''
  const req = createApiRequest({
    apiUrl: 'http://localhost:8000/',
    fetchImpl: async (url, init) => {
      capturedUrl = url
      capturedAuth = init.headers.get('Authorization')
      return new Response(JSON.stringify({ items: [{ id: 'd1' }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    },
  })

  const res = await req('/api/v1/datasets?limit=10&offset=0', { access_token: 'tok_123' })
  assert.equal(capturedUrl, 'http://localhost:8000/api/v1/datasets?limit=10&offset=0')
  assert.equal(capturedAuth, 'Bearer tok_123')
  assert.deepEqual(res, { items: [{ id: 'd1' }] })
})

test('apiRequest times out stalled requests instead of leaving pages loading', async () => {
  const req = createApiRequest({
    apiUrl: 'http://localhost:8000',
    timeoutMs: 5,
    fetchImpl: (_url, { signal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener(
          'abort',
          () => {
            const error = new Error('aborted')
            error.name = 'AbortError'
            reject(error)
          },
          { once: true },
        )
      }),
  })

  await assert.rejects(
    () => req('/api/v1/dashboard', { access_token: 'token' }),
    (error) =>
      error instanceof ApiError &&
      error.status === 504 &&
      error.code === 'REQUEST_TIMEOUT',
  )
})

test('apiRequest classifies suspended account (403) vs admin forbidden (403)', async () => {
  const suspendedReq = createApiRequest({
    apiUrl: 'http://localhost:8000',
    fetchImpl: async () =>
      new Response(JSON.stringify({ detail: 'Account suspended' }), {
        status: 403,
        headers: { 'content-type': 'application/json' },
      }),
  })
  await assert.rejects(
    () => suspendedReq('/api/v1/datasets', { access_token: 'tok' }),
    (err) => err instanceof ApiError && err.isSuspended === true && err.isForbidden === false,
  )

  const adminDeniedReq = createApiRequest({
    apiUrl: 'http://localhost:8000',
    fetchImpl: async () =>
      new Response(JSON.stringify({ detail: 'Administrator access required' }), {
        status: 403,
        headers: { 'content-type': 'application/json' },
      }),
  })
  await assert.rejects(
    () => adminDeniedReq('/api/v1/admin/users', { access_token: 'tok' }),
    (err) => err instanceof ApiError && err.isForbidden === true && err.isSuspended === false,
  )
})

test('formatErrorDetail formats Pydantic 422 validation errors cleanly', () => {
  const formatted = formatErrorDetail({
    detail: [
      { loc: ['body', 'name'], msg: 'String should have at least 1 character' },
      { loc: ['body', 'test_size'], msg: 'Input should be a valid number' },
    ],
  })
  assert.equal(
    formatted,
    'name: String should have at least 1 character; test_size: Input should be a valid number',
  )
})

test('validateCsvFileClient validates extension, MIME, empty, and max size', () => {
  assert.equal(validateCsvFileClient(null), 'Please choose a CSV file first.')
  assert.equal(
    validateCsvFileClient({ name: 'data.xlsx', type: 'text/csv', size: 100 }),
    'Only .csv files are supported.',
  )
  assert.equal(
    validateCsvFileClient({ name: 'data.csv', type: 'application/pdf', size: 100 }),
    'Unsupported file type (application/pdf). Expected a CSV file.',
  )
  assert.equal(
    validateCsvFileClient({ name: 'empty.csv', type: 'text/csv', size: 0 }),
    'The selected file is empty.',
  )
  assert.equal(
    validateCsvFileClient({ name: 'big.csv', type: 'text/csv', size: 26 * 1024 * 1024 }, 25),
    'File exceeds the 25 MB maximum upload limit.',
  )
  assert.equal(validateCsvFileClient({ name: 'valid.csv', type: 'text/csv', size: 2048 }, 25), null)
})

test('validateProfileUpdate enforces HTTPS avatar URL and length bounds', () => {
  assert.throws(() => validateProfileUpdate({}), /at least one profile field/i)
  assert.throws(
    () => validateProfileUpdate({ avatar_url: 'http://insecure.example.com/a.png' }),
    /HTTPS/i,
  )
  assert.deepEqual(
    validateProfileUpdate({ full_name: '  Ada Lovelace ', avatar_url: 'https://cdn.example.com/a.png' }),
    { full_name: 'Ada Lovelace', avatar_url: 'https://cdn.example.com/a.png' },
  )
})

test('buildProcessPayload validates dataset_id and missing_strategy', () => {
  assert.throws(() => buildProcessPayload({ dataset_id: '', missing_strategy: 'mean' }), /dataset/i)
  assert.throws(
    () => buildProcessPayload({ dataset_id: 'ds-1', missing_strategy: 'constant' }),
    /valid missing-value strategy/i,
  )
  assert.deepEqual(
    buildProcessPayload({
      dataset_id: 'ds-1',
      missing_strategy: 'median',
      remove_duplicates: true,
      convert_numeric: ['age', 'income'],
    }),
    {
      dataset_id: 'ds-1',
      missing_strategy: 'median',
      remove_duplicates: true,
      convert_numeric: ['age', 'income'],
    },
  )
})

test('validateTrainingConfig guards against target leakage, invalid split, and categorical clustering', () => {
  assert.match(
    validateTrainingConfig({
      dataset_id: 'd1',
      name: 'Model',
      problem_type: 'regression',
      target: 'price',
      features: ['sqft', 'price'],
      test_size: 0.2,
    }),
    /target leakage/i,
  )

  assert.match(
    validateTrainingConfig({
      dataset_id: 'd1',
      name: 'Model',
      problem_type: 'classification',
      target: 'label',
      features: ['f1'],
      test_size: 0.5,
    }),
    /0.05 and less than 0.50/,
  )

  assert.match(
    validateTrainingConfig(
      {
        dataset_id: 'd1',
        name: 'Clusters',
        problem_type: 'clustering',
        features: ['age', 'city'],
        clusters: 3,
      },
      { categorical_columns: ['city'] },
    ),
    /numerical columns/i,
  )

  assert.equal(
    validateTrainingConfig({
      dataset_id: 'd1',
      name: 'Valid RF',
      problem_type: 'regression',
      target: 'price',
      features: ['sqft', 'rooms'],
      test_size: 0.2,
    }),
    null,
  )
})

test('buildPredictionRows normalizes numeric types and rejects missing features', () => {
  const rows = buildPredictionRows({
    mode: 'form',
    featureNames: ['sqft', 'city'],
    numericalFeatures: ['sqft'],
    formRows: [{ sqft: '1450', city: 'Austin' }],
  })
  assert.deepEqual(rows, [{ sqft: 1450, city: 'Austin' }])

  assert.throws(
    () =>
      buildPredictionRows({
        mode: 'json',
        featureNames: ['sqft', 'city'],
        numericalFeatures: ['sqft'],
        jsonText: '{"sqft": 1200}',
      }),
    /missing required features: city/i,
  )
})

test('role navigation helpers and chart derivations reflect real inputs without fake defaults', () => {
  assert.equal(isAdminRole('user'), false)
  assert.equal(isAdminRole('admin'), true)
  assert.equal(isAdminRole('main_admin'), true)
  assert.equal(resolveRoleLabel('main_admin'), 'Main Admin')

  assert.deepEqual(buildDatasetSizeChartData([]), [])
  assert.deepEqual(buildModelBreakdownData([]), [])
  assert.deepEqual(buildAlgorithmBreakdownData([]), [])
  assert.deepEqual(buildPredictionHistoryChartData([]), [])
  assert.deepEqual(buildHistogramChartData(null), [])

  assert.deepEqual(buildHistogramChartData({ counts: [3, 7], edges: [0, 10, 20] }), [
    { bin: '0.0–10.0', count: 3 },
    { bin: '10.0–20.0', count: 7 },
  ])

  const metricsData = buildSupervisedMetricsChartData('classification', {
    accuracy: 0.92,
    precision: 0.9,
    recall: 0.91,
    f1: 0.905,
  })
  assert.equal(metricsData[0].metric, 'Accuracy')
  assert.equal(metricsData[0].value, 92)
})

test('endpoints call exact backend API paths, methods, query params, and auth headers', async () => {
  const originalFetch = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, init) => {
    calls.push({
      url,
      method: init?.method || 'GET',
      auth: init?.headers?.get('Authorization'),
      body: init?.body,
    })
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }

  try {
    const session = { access_token: 'jwt_abc' }
    await fetchHealth()
    await fetchProfileMe(session)
    await updateProfileMe(session, { full_name: 'Ada' })
    await fetchProfileActivity(session)
    await fetchDashboard(session)
    await listNotifications(session)
    await markNotificationRead(session, 'n-1')
    await listDatasets(session, { limit: 10, offset: 20 })
    await listDatasets(session, { limit: 15, offset: 0, include_processed: true })
    await validateDatasetFile(session, new Blob(['a,b\n1,2'], { type: 'text/csv' }))
    await uploadDatasetFile(session, new Blob(['a,b\n1,2'], { type: 'text/csv' }))
    await previewDataset(session, 'ds-1')
    await getDatasetDownloadUrl(session, 'ds-1')
    await deleteDataset(session, 'ds-1')
    await processDataset(session, { dataset_id: 'ds-1', missing_strategy: 'mean' })
    await getDatasetStatistics(session, 'ds-1')
    await getDatasetCorrelation(session, 'ds-1')
    await getDatasetDistribution(session, 'ds-1', 15)
    await getDatasetOutliers(session, 'ds-1')
    await trainModel(session, { dataset_id: 'ds-1', name: 'm1' })
    await listModels(session)
    await listModelRuns(session, 'm-1')
    await getModelFeatureImportance(session, 'm-1', { sampleSize: 500 })
    await getModelActualVsPredicted(session, 'm-1', { sampleSize: 250 })
    await deleteModel(session, 'm-1')
    await runPrediction(session, { model_id: 'm-1', input_rows: [{ a: 1 }] })
    await listPredictions(session)
    await listVisualizations(session, { limit: 15, offset: 5 })
    await createVisualization(session, { name: 'V1', chart_type: 'bar' })
    await deleteVisualization(session, 'v-1')
    await listReports(session)
    await createReport(session, { title: 'R1', dataset_id: 'ds-1' })
    await getReport(session, 'r-1')
    await getReportDownloadUrl(session, 'r-1')
    await adminBootstrapMainAdmin(session)
    await adminListUsers(session, { search: 'ada', role: 'admin', account_status: 'active', limit: 20, offset: 40 })
    await adminSuspendUser(session, { userId: 'u-1', reason: 'abuse' })
    await adminReactivateUser(session, { userId: 'u-1', reason: 'cleared' })
    await adminChangeUserRole(session, { userId: 'u-1', role: 'admin' })
    await adminGetStatistics(session)
    await adminListJobs(session, { limit: 25, offset: 50 })
    await adminListAuditLogs(session, { limit: 10, offset: 20 })

    const expected = [
      ['http://localhost:8000/api/v1/health', 'GET', null],
      ['http://localhost:8000/api/v1/profiles/me', 'GET', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/profiles/me', 'PATCH', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/profiles/activity', 'GET', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/dashboard', 'GET', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/notifications', 'GET', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/notifications/n-1/read', 'POST', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/datasets?limit=10&offset=20', 'GET', 'Bearer jwt_abc'],
      [
        'http://localhost:8000/api/v1/datasets?limit=15&offset=0&include_processed=true',
        'GET',
        'Bearer jwt_abc',
      ],
      ['http://localhost:8000/api/v1/datasets/validate', 'POST', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/datasets/upload', 'POST', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/datasets/ds-1/preview', 'GET', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/datasets/ds-1/download', 'GET', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/datasets/ds-1', 'DELETE', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/processing/process', 'POST', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/datasets/ds-1/statistics', 'GET', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/datasets/ds-1/correlation', 'GET', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/datasets/ds-1/distribution?bins=15', 'GET', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/datasets/ds-1/outliers', 'GET', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/ml/train', 'POST', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/ml/models', 'GET', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/ml/models/m-1/runs', 'GET', 'Bearer jwt_abc'],
      [
        'http://localhost:8000/api/v1/ml/models/m-1/feature-importance?sample_size=500',
        'GET',
        'Bearer jwt_abc',
      ],
      [
        'http://localhost:8000/api/v1/ml/models/m-1/actual-vs-predicted?sample_size=250',
        'GET',
        'Bearer jwt_abc',
      ],
      ['http://localhost:8000/api/v1/ml/models/m-1', 'DELETE', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/ml/predict', 'POST', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/ml/predictions', 'GET', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/visualizations?limit=15&offset=5', 'GET', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/visualizations', 'POST', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/visualizations/v-1', 'DELETE', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/reports', 'GET', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/reports', 'POST', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/reports/r-1', 'GET', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/reports/r-1/download', 'GET', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/admin/bootstrap-main-admin', 'POST', 'Bearer jwt_abc'],
      [
        'http://localhost:8000/api/v1/admin/users?limit=20&offset=40&search=ada&role=admin&account_status=active',
        'GET',
        'Bearer jwt_abc',
      ],
      ['http://localhost:8000/api/v1/admin/suspend', 'POST', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/admin/reactivate', 'POST', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/admin/roles', 'POST', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/admin/statistics', 'GET', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/admin/jobs?limit=25&offset=50', 'GET', 'Bearer jwt_abc'],
      ['http://localhost:8000/api/v1/admin/audit-logs?limit=10&offset=20', 'GET', 'Bearer jwt_abc'],
    ]

    assert.equal(calls.length, expected.length)
    expected.forEach(([url, method, auth], idx) => {
      assert.equal(calls[idx].url, url, `URL mismatch at index ${idx}`)
      assert.equal(calls[idx].method, method, `Method mismatch at index ${idx}`)
      assert.equal(calls[idx].auth, auth, `Auth header mismatch at index ${idx}`)
    })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('model evaluation chart support and state mapping handle regression, classification, and clustering', () => {
  const reg = { id: 'm1', problem_type: 'regression' }
  const clf = { id: 'm2', problem_type: 'classification' }
  const km = { id: 'm3', problem_type: 'clustering' }

  assert.equal(supportsFeatureImportance(reg), true)
  assert.equal(supportsFeatureImportance(clf), true)
  assert.equal(supportsFeatureImportance(km), false)
  assert.equal(supportsFeatureImportance(null), false)

  assert.equal(supportsActualVsPredicted(reg), true)
  assert.equal(supportsActualVsPredicted(clf), false)
  assert.equal(supportsActualVsPredicted(km), false)

  // Unsupported models must resolve to 'unsupported', never 'empty'
  assert.equal(
    resolveEvaluationChartState({
      supported: supportsFeatureImportance(km),
      loading: false,
      error: '',
      data: { items: [] },
    }),
    'unsupported',
  )
  assert.equal(
    resolveEvaluationChartState({
      supported: supportsActualVsPredicted(clf),
      loading: false,
      error: '',
      data: { items: [] },
    }),
    'unsupported',
  )
  assert.equal(
    resolveEvaluationChartState({ supported: true, loading: true, error: '', data: null }),
    'loading',
  )
  assert.equal(
    resolveEvaluationChartState({ supported: true, loading: false, error: 'Dataset missing', data: null }),
    'error',
  )
  assert.equal(
    resolveEvaluationChartState({ supported: true, loading: false, error: '', data: { items: [] } }),
    'empty',
  )
  assert.equal(
    resolveEvaluationChartState({
      supported: true,
      loading: false,
      error: '',
      data: { items: [{ feature: 'sqft', importance: 0.42, std: 0.03 }], evaluation_rows: 100, sample_size: 100 },
    }),
    'ready',
  )

  assert.deepEqual(
    buildFeatureImportanceChartData([
      { feature: 'sqft', importance: 0.71234, std: 0.04567 },
      { feature: 'invalid', importance: null },
    ]),
    [{ feature: 'sqft', importance: 0.7123, std: 0.0457 }],
  )

  assert.deepEqual(
    buildActualVsPredictedChartData([
      { actual: 100.12345, predicted: 98.54321 },
      { actual: 'bad', predicted: 10 },
    ]),
    [{ index: 1, actual: 100.1235, predicted: 98.5432 }],
  )
})
