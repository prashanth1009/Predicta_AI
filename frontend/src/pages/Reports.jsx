import { useCallback, useEffect, useMemo, useState } from 'react'
import { Ban, BarChart3, BrainCircuit, Download, FileBarChart, Plus, RefreshCw, Trash2 } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  createReport,
  createVisualization,
  deleteVisualization,
  getDatasetCorrelation,
  getDatasetDistribution,
  getModelActualVsPredicted,
  getModelFeatureImportance,
  getReport,
  getReportDownloadUrl,
  listDatasets,
  listModels,
  listPredictions,
  listReports,
  listVisualizations,
} from '../api/endpoints'
import { useAuth } from '../auth/useAuth'
import { useRealtimeTable } from '../auth/useRealtimeTable'
import {
  VISUALIZATION_CHART_TYPES,
  buildActualVsPredictedChartData,
  buildAlgorithmBreakdownData,
  buildDatasetSizeChartData,
  buildFeatureImportanceChartData,
  buildHistogramChartData,
  buildPredictionHistoryChartData,
  resolveEvaluationChartState,
  supportsActualVsPredicted,
  supportsFeatureImportance,
} from '../lib/domain'
import ConfirmModal from '../components/ConfirmModal'
import { EmptyState, LoadingState, StatusBanner } from '../components/StateViews'

const SAMPLE_SIZES = [100, 250, 500, 1000, 2500, 5000]

export default function Reports() {
  const { session, user, handleApiError } = useAuth()
  const [datasets, setDatasets] = useState([])
  const [models, setModels] = useState([])
  const [predictions, setPredictions] = useState([])
  const [visualizations, setVisualizations] = useState([])
  const [vizTotal, setVizTotal] = useState(0)
  const [reports, setReports] = useState([])
  const [loading, setLoading] = useState(true)
  const [banner, setBanner] = useState(null)
  const [reloadTick, setReloadTick] = useState(0)

  // Interactive dataset chart explorer
  const [chartDatasetId, setChartDatasetId] = useState('')
  const [distData, setDistData] = useState(null)
  const [distCol, setDistCol] = useState('')
  const [corrData, setCorrData] = useState(null)
  const [datasetChartBusy, setDatasetChartBusy] = useState(false)

  // Model evaluation charts (feature importance + actual vs predicted)
  const [evalModelId, setEvalModelId] = useState('')
  const [evalSampleSize, setEvalSampleSize] = useState(1000)
  const [featureImpState, setFeatureImpState] = useState({ loading: false, error: '', data: null })
  const [actualPredState, setActualPredState] = useState({ loading: false, error: '', data: null })

  // Visualization config creation & deletion
  const [vizName, setVizName] = useState('')
  const [vizType, setVizType] = useState('bar')
  const [vizDatasetId, setVizDatasetId] = useState('')
  const [vizConfigText, setVizConfigText] = useState('{}')
  const [vizBusy, setVizBusy] = useState(false)
  const [deleteVizTarget, setDeleteVizTarget] = useState(null)

  // Report creation & status/download
  const [reportTitle, setReportTitle] = useState('')
  const [reportDatasetId, setReportDatasetId] = useState('')
  const [reportBusy, setReportBusy] = useState(false)
  const [busyReportId, setBusyReportId] = useState('')

  const loadAnalytics = useCallback(() => {
    setLoading(true)
    setReloadTick((t) => t + 1)
  }, [])

  const handleRealtimeReports = useCallback(() => {
    setReloadTick((t) => t + 1)
  }, [])

  useRealtimeTable({
    table: 'reports',
    filter: user?.id ? `owner_id=eq.${user.id}` : undefined,
    enabled: Boolean(session && user?.id),
    onChange: handleRealtimeReports,
  })

  useEffect(() => {
    if (!session) return undefined
    const controller = new AbortController()
    let active = true

    Promise.all([
      listDatasets(session, { limit: 25, offset: 0 }, controller.signal),
      listModels(session, controller.signal),
      listPredictions(session, controller.signal),
      listVisualizations(session, { limit: 25, offset: 0 }, controller.signal),
      listReports(session, controller.signal),
    ])
      .then(([datasetData, modelData, predictionData, vizData, reportData]) => {
        if (!active) return
        setDatasets(datasetData.items || [])
        setModels(modelData.items || [])
        setPredictions(predictionData.items || [])
        setVisualizations(vizData.items || [])
        setVizTotal(vizData.total ?? (vizData.items || []).length)
        setReports(reportData.items || [])
      })
      .catch((caught) => {
        if (!active || caught?.name === 'AbortError') return
        handleApiError(caught)
        setBanner({
          variant: 'error',
          text: caught?.message || 'Unable to load visualization and report data.',
        })
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [session, handleApiError, reloadTick])

  const selectedEvalModel = useMemo(
    () => models.find((item) => item.id === evalModelId) || null,
    [models, evalModelId],
  )

  useEffect(() => {
    if (!session || !selectedEvalModel) return undefined
    const controller = new AbortController()
    let active = true

    if (supportsFeatureImportance(selectedEvalModel)) {
      getModelFeatureImportance(
        session,
        selectedEvalModel.id,
        { sampleSize: evalSampleSize },
        controller.signal,
      )
        .then((data) => {
          if (!active) return
          setFeatureImpState({ loading: false, error: '', data })
        })
        .catch((error) => {
          if (!active || error?.name === 'AbortError') return
          handleApiError(error)
          setFeatureImpState({
            loading: false,
            error: error?.message || 'Unable to load feature importance.',
            data: null,
          })
        })
    }

    if (supportsActualVsPredicted(selectedEvalModel)) {
      getModelActualVsPredicted(
        session,
        selectedEvalModel.id,
        { sampleSize: evalSampleSize },
        controller.signal,
      )
        .then((data) => {
          if (!active) return
          setActualPredState({ loading: false, error: '', data })
        })
        .catch((error) => {
          if (!active || error?.name === 'AbortError') return
          handleApiError(error)
          setActualPredState({
            loading: false,
            error: error?.message || 'Unable to load actual vs predicted data.',
            data: null,
          })
        })
    }

    return () => {
      active = false
      controller.abort()
    }
  }, [session, selectedEvalModel, evalSampleSize, handleApiError])

  function handleSelectEvalModel(nextModelId) {
    setEvalModelId(nextModelId)
    const model = models.find((item) => item.id === nextModelId) || null
    setFeatureImpState({
      loading: supportsFeatureImportance(model),
      error: '',
      data: null,
    })
    setActualPredState({
      loading: supportsActualVsPredicted(model),
      error: '',
      data: null,
    })
  }

  function handleSampleSizeChange(nextSize) {
    setEvalSampleSize(nextSize)
    if (!selectedEvalModel) return
    setFeatureImpState((prev) => ({
      ...prev,
      loading: supportsFeatureImportance(selectedEvalModel),
      error: '',
    }))
    setActualPredState((prev) => ({
      ...prev,
      loading: supportsActualVsPredicted(selectedEvalModel),
      error: '',
    }))
  }

  async function handleSelectChartDataset(datasetId) {
    setChartDatasetId(datasetId)
    setDistData(null)
    setCorrData(null)
    setDistCol('')
    if (!datasetId) return
    setDatasetChartBusy(true)
    try {
      const [dist, corr] = await Promise.all([
        getDatasetDistribution(session, datasetId, 10),
        getDatasetCorrelation(session, datasetId),
      ])
      setDistData(dist)
      setCorrData(corr)
      const cols = Object.keys(dist.distributions || {})
      setDistCol(cols[0] || '')
    } catch (error) {
      handleApiError(error)
      setBanner({ variant: 'error', text: error.message })
    } finally {
      setDatasetChartBusy(false)
    }
  }

  async function handleCreateVisualization(event) {
    event.preventDefault()
    setBanner(null)
    let configuration
    try {
      configuration = JSON.parse(vizConfigText || '{}')
      if (!configuration || typeof configuration !== 'object' || Array.isArray(configuration)) {
        throw new Error('Configuration must be a JSON object.')
      }
    } catch (parseErr) {
      setBanner({ variant: 'error', text: parseErr.message || 'Invalid JSON configuration.' })
      return
    }

    setVizBusy(true)
    try {
      const created = await createVisualization(session, {
        name: vizName.trim(),
        chart_type: vizType,
        dataset_id: vizDatasetId || null,
        configuration,
      })
      setVisualizations((prev) => [created, ...prev])
      setVizTotal((t) => t + 1)
      setVizName('')
      setVizConfigText('{}')
      setBanner({ variant: 'success', text: `Saved visualization "${created.name}".` })
    } catch (error) {
      handleApiError(error)
      setBanner({ variant: 'error', text: error.message })
    } finally {
      setVizBusy(false)
    }
  }

  async function confirmDeleteViz() {
    if (!deleteVizTarget) return
    setVizBusy(true)
    setBanner(null)
    try {
      await deleteVisualization(session, deleteVizTarget.id)
      setVisualizations((prev) => prev.filter((item) => item.id !== deleteVizTarget.id))
      setVizTotal((t) => Math.max(0, t - 1))
      setBanner({ variant: 'success', text: `Deleted visualization "${deleteVizTarget.name}".` })
      setDeleteVizTarget(null)
    } catch (error) {
      handleApiError(error)
      setBanner({ variant: 'error', text: error.message })
    } finally {
      setVizBusy(false)
    }
  }

  async function handleCreateReport(event) {
    event.preventDefault()
    if (!reportTitle.trim()) return
    setReportBusy(true)
    setBanner(null)
    try {
      const created = await createReport(session, {
        title: reportTitle.trim(),
        dataset_id: reportDatasetId || null,
      })
      setReports((prev) => [created, ...prev])
      setReportTitle('')
      setBanner({
        variant: 'success',
        text: `Report "${created.title}" queued (status: ${created.status}).`,
      })
    } catch (error) {
      handleApiError(error)
      setBanner({ variant: 'error', text: error.message })
    } finally {
      setReportBusy(false)
    }
  }

  async function handleCheckReportStatus(reportId) {
    setBusyReportId(reportId)
    setBanner(null)
    try {
      const latest = await getReport(session, reportId)
      setReports((prev) => prev.map((item) => (item.id === reportId ? latest : item)))
      setBanner({
        variant: 'info',
        text: `Report "${latest.title}" status: ${latest.status}.`,
      })
    } catch (error) {
      handleApiError(error)
      setBanner({ variant: 'error', text: error.message })
    } finally {
      setBusyReportId('')
    }
  }

  async function handleDownloadReport(report) {
    setBusyReportId(report.id)
    setBanner(null)
    try {
      const res = await getReportDownloadUrl(session, report.id)
      if (!res?.url) {
        throw new Error('Backend did not return a signed download URL.')
      }
      const fileResp = await fetch(res.url)
      if (!fileResp.ok) {
        throw new Error(`Unable to fetch report file (${fileResp.status}).`)
      }
      const data = await fileResp.json()
      const lines = [
        '============================================================',
        `PREDICTA AI — ANALYTICAL REPORT: ${data.title || report.title}`,
        '============================================================',
        `Report ID    : ${data.report_id || report.id}`,
        `Generated At : ${data.generated_at ? new Date(data.generated_at).toLocaleString() : 'N/A'}`,
        '',
      ]
      if (data.dataset) {
        lines.push(
          '--- DATASET SUMMARY ---',
          `File Name : ${data.dataset.filename || 'N/A'}`,
          `Rows      : ${data.dataset.rows ?? 'N/A'}`,
          `Columns   : ${data.dataset.columns ?? 'N/A'}`,
          '',
        )
      }
      if (data.analysis?.workspace_counts) {
        const c = data.analysis.workspace_counts
        lines.push(
          '--- WORKSPACE SUMMARY ---',
          `Uploaded Datasets : ${c.datasets ?? 0}`,
          `Trained ML Models : ${c.machine_learning_models ?? 0}`,
          `Prediction Runs   : ${c.prediction_results ?? 0}`,
          '',
        )
      }
      if (data.analysis?.statistics) {
        lines.push('--- DESCRIPTIVE STATISTICS ---', JSON.stringify(data.analysis.statistics, null, 2), '')
      }
      if (data.analysis?.outliers) {
        lines.push('--- OUTLIER SUMMARY ---', JSON.stringify(data.analysis.outliers, null, 2), '')
      }
      const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' })
      const objectUrl = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      const safeName = String(report.title || 'predicta-report').replace(/[^a-z0-9_-]+/gi, '_')
      anchor.href = objectUrl
      anchor.download = `${safeName}_report.txt`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(objectUrl)
      setBanner({
        variant: 'success',
        text: `Downloaded "${safeName}_report.txt".`,
      })
    } catch (error) {
      handleApiError(error)
      setBanner({ variant: 'error', text: error.message })
    } finally {
      setBusyReportId('')
    }
  }

  const datasetChart = buildDatasetSizeChartData(datasets)
  const algorithmChart = buildAlgorithmBreakdownData(models)
  const predictionChart = buildPredictionHistoryChartData(predictions)
  const histogramData = useMemo(
    () => buildHistogramChartData(distData?.distributions?.[distCol]),
    [distData, distCol],
  )

  const featureChartState = resolveEvaluationChartState({
    supported: supportsFeatureImportance(selectedEvalModel),
    loading: featureImpState.loading,
    error: featureImpState.error,
    data: featureImpState.data,
  })
  const actualChartState = resolveEvaluationChartState({
    supported: supportsActualVsPredicted(selectedEvalModel),
    loading: actualPredState.loading,
    error: actualPredState.error,
    data: actualPredState.data,
  })
  const featureImportanceData = useMemo(
    () => buildFeatureImportanceChartData(featureImpState.data?.items),
    [featureImpState.data],
  )
  const actualVsPredictedData = useMemo(
    () => buildActualVsPredictedChartData(actualPredState.data?.items),
    [actualPredState.data],
  )

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Analytics & Exports</span>
          <h1>Visualizations and reports</h1>
        </div>
        <button
          type="button"
          className="secondary-button icon-text-button"
          onClick={loadAnalytics}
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

      {loading ? (
        <LoadingState message="Loading live analytics, visualizations, and reports..." variant="dashboard" />
      ) : (
        <>
          <div className="two-column">
            <section className="panel">
              <h2>Dataset dimensions (rows vs columns)</h2>
              {datasetChart.length > 0 ? (
                <div className="chart-box">
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={datasetChart}>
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
                      <Bar dataKey="rows" name="Rows" fill="#5da8ff" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="columns" name="Columns" fill="#4ce0b3" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyState
                  icon={BarChart3}
                  title="No datasets available"
                  description="Charts reflect only live backend dataset records."
                />
              )}
            </section>

            <section className="panel">
              <h2>Models by algorithm</h2>
              {algorithmChart.length > 0 ? (
                <div className="chart-box">
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={algorithmChart}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#22344d" />
                      <XAxis dataKey="algorithm" stroke="#98a7bf" fontSize={12} />
                      <YAxis allowDecimals={false} stroke="#98a7bf" fontSize={12} />
                      <Tooltip
                        contentStyle={{
                          background: '#0c1727',
                          border: '1px solid #263650',
                          borderRadius: 8,
                        }}
                      />
                      <Bar dataKey="count" name="Models" fill="#9d8cff" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyState
                  icon={BarChart3}
                  title="No trained models available"
                  description="Train models in the ML workspace to visualize algorithm distribution."
                />
              )}
            </section>
          </div>

          <section className="panel stack-md" style={{ marginTop: 16 }}>
            <div className="section-header">
              <div className="section-title-row">
                <BrainCircuit size={18} />
                <h2>Model evaluation charts</h2>
              </div>
              <div className="action-row">
                <select
                  aria-label="Model for evaluation charts"
                  value={evalModelId}
                  onChange={(e) => handleSelectEvalModel(e.target.value)}
                >
                  <option value="">Select trained model</option>
                  {models.map((item) => (
                    <option value={item.id} key={item.id}>
                      {item.name} ({item.problem_type} · {item.algorithm})
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Evaluation sample size"
                  value={evalSampleSize}
                  disabled={!selectedEvalModel}
                  onChange={(e) => handleSampleSizeChange(Number(e.target.value))}
                >
                  {SAMPLE_SIZES.map((size) => (
                    <option value={size} key={size}>
                      Sample: {size} rows
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!selectedEvalModel ? (
              <EmptyState
                icon={BrainCircuit}
                title={models.length ? 'Select a model to evaluate' : 'No trained models available'}
                description={
                  models.length
                    ? 'Choose a trained model above to inspect permutation feature importance and regression actual-vs-predicted plots.'
                    : 'Train a supervised model in the ML workspace first.'
                }
              />
            ) : (
              <div className="two-column" style={{ marginTop: 0 }}>
                <div className="panel-inset stack-md">
                  <div className="section-header">
                    <h3>Feature importance</h3>
                    <span className="badge badge-blue">{selectedEvalModel.problem_type}</span>
                  </div>

                  {featureChartState === 'unsupported' && (
                    <div className="unsupported-state" role="note">
                      <Ban size={18} />
                      <div>
                        <strong>Unsupported for clustering models</strong>
                        <p>
                          Permutation feature importance requires supervised targets and is available
                          only for regression and classification models.
                        </p>
                      </div>
                    </div>
                  )}

                  {featureChartState === 'loading' && (
                    <LoadingState message="Calculating permutation feature importance..." variant="chart" />
                  )}

                  {featureChartState === 'error' && (
                    <StatusBanner variant="error" message={featureImpState.error} />
                  )}

                  {featureChartState === 'empty' && (
                    <EmptyState
                      icon={BarChart3}
                      title="No feature importance scores returned"
                      description="The evaluation dataset produced no feature importance entries."
                    />
                  )}

                  {featureChartState === 'ready' && (
                    <>
                      <div className="pill-group">
                        <span className="badge badge-neutral">
                          Method: {featureImpState.data?.method || 'permutation_importance'}
                        </span>
                        {featureImpState.data?.scoring && (
                          <span className="badge badge-neutral">
                            Scoring: {featureImpState.data.scoring}
                          </span>
                        )}
                        <span className="badge badge-neutral">
                          Sample: {featureImpState.data?.sample_size ?? 0} /{' '}
                          {featureImpState.data?.evaluation_rows ?? 0} eval rows
                        </span>
                      </div>
                      <div className="chart-box">
                        <ResponsiveContainer width="100%" height={240}>
                          <BarChart data={featureImportanceData} layout="vertical">
                            <CartesianGrid strokeDasharray="3 3" stroke="#22344d" />
                            <XAxis type="number" stroke="#98a7bf" fontSize={12} />
                            <YAxis
                              type="category"
                              dataKey="feature"
                              stroke="#98a7bf"
                              fontSize={12}
                              width={110}
                            />
                            <Tooltip
                              contentStyle={{
                                background: '#0c1727',
                                border: '1px solid #263650',
                                borderRadius: 8,
                              }}
                              formatter={(value, _name, item) => [
                                `${value} (± ${item?.payload?.std ?? 0})`,
                                'Importance',
                              ]}
                            />
                            <Bar dataKey="importance" fill="#5da8ff" radius={[0, 6, 6, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </>
                  )}
                </div>

                <div className="panel-inset stack-md">
                  <div className="section-header">
                    <h3>Actual vs predicted</h3>
                    <span className="badge badge-purple">{selectedEvalModel.problem_type}</span>
                  </div>

                  {actualChartState === 'unsupported' && (
                    <div className="unsupported-state" role="note">
                      <Ban size={18} />
                      <div>
                        <strong>Supported only for regression models</strong>
                        <p>
                          Actual vs predicted scatter plots are available only for regression models
                          (selected model type: {selectedEvalModel.problem_type}).
                        </p>
                      </div>
                    </div>
                  )}

                  {actualChartState === 'loading' && (
                    <LoadingState message="Loading held-out actual vs predicted values..." variant="chart" />
                  )}

                  {actualChartState === 'error' && (
                    <StatusBanner variant="error" message={actualPredState.error} />
                  )}

                  {actualChartState === 'empty' && (
                    <EmptyState
                      icon={BarChart3}
                      title="No evaluation points returned"
                      description="No held-out evaluation rows were returned for this regression model."
                    />
                  )}

                  {actualChartState === 'ready' && (
                    <>
                      <div className="pill-group">
                        <span className="badge badge-blue">
                          Target: {actualPredState.data?.target || '—'}
                        </span>
                        <span className="badge badge-neutral">
                          Sample: {actualPredState.data?.sample_size ?? 0} /{' '}
                          {actualPredState.data?.evaluation_rows ?? 0} eval rows
                        </span>
                      </div>
                      <div className="chart-box">
                        <ResponsiveContainer width="100%" height={240}>
                          <ScatterChart>
                            <CartesianGrid strokeDasharray="3 3" stroke="#22344d" />
                            <XAxis
                              type="number"
                              dataKey="actual"
                              name="Actual"
                              stroke="#98a7bf"
                              fontSize={12}
                            />
                            <YAxis
                              type="number"
                              dataKey="predicted"
                              name="Predicted"
                              stroke="#98a7bf"
                              fontSize={12}
                            />
                            <Tooltip
                              cursor={{ strokeDasharray: '3 3' }}
                              contentStyle={{
                                background: '#0c1727',
                                border: '1px solid #263650',
                                borderRadius: 8,
                              }}
                            />
                            <Scatter
                              name="Evaluation rows"
                              data={actualVsPredictedData}
                              fill="#4ce0b3"
                            />
                          </ScatterChart>
                        </ResponsiveContainer>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </section>

          <div className="two-column">
            <section className="panel">
              <h2>Prediction batch volume</h2>
              {predictionChart.length > 0 ? (
                <div className="chart-box">
                  <ResponsiveContainer width="100%" height={220}>
                    <LineChart data={predictionChart}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#22344d" />
                      <XAxis dataKey="run" stroke="#98a7bf" fontSize={12} />
                      <YAxis allowDecimals={false} stroke="#98a7bf" fontSize={12} />
                      <Tooltip
                        contentStyle={{
                          background: '#0c1727',
                          border: '1px solid #263650',
                          borderRadius: 8,
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="rows"
                        name="Predicted rows"
                        stroke="#5da8ff"
                        strokeWidth={2}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyState
                  icon={BarChart3}
                  title="No prediction runs yet"
                  description="Run predictions to chart batch inference volume."
                />
              )}
            </section>

            <section className="panel stack-md">
              <div className="section-header">
                <h2>Dataset distribution & correlation</h2>
                <select
                  aria-label="Dataset for charts"
                  value={chartDatasetId}
                  onChange={(e) => handleSelectChartDataset(e.target.value)}
                >
                  <option value="">Select dataset</option>
                  {datasets.map((item) => (
                    <option value={item.id} key={item.id}>
                      {item.original_filename}
                    </option>
                  ))}
                </select>
              </div>
              {datasetChartBusy ? (
                <LoadingState message="Loading dataset distributions..." variant="chart" />
              ) : chartDatasetId && distData ? (
                <div className="stack-md">
                  {Object.keys(distData.distributions || {}).length > 0 ? (
                    <>
                      <select
                        aria-label="Histogram column"
                        value={distCol}
                        onChange={(e) => setDistCol(e.target.value)}
                      >
                        {Object.keys(distData.distributions).map((col) => (
                          <option value={col} key={col}>
                            Histogram: {col}
                          </option>
                        ))}
                      </select>
                      <div className="chart-box">
                        <ResponsiveContainer width="100%" height={180}>
                          <BarChart data={histogramData}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#22344d" />
                            <XAxis dataKey="bin" stroke="#98a7bf" fontSize={11} />
                            <YAxis allowDecimals={false} stroke="#98a7bf" fontSize={12} />
                            <Tooltip
                              contentStyle={{
                                background: '#0c1727',
                                border: '1px solid #263650',
                                borderRadius: 8,
                              }}
                            />
                            <Bar dataKey="count" fill="#4ce0b3" radius={[6, 6, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </>
                  ) : (
                    <p className="empty-copy">No numerical distributions available for this dataset.</p>
                  )}

                  {corrData?.columns?.length >= 2 && (
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Correlation</th>
                            {corrData.columns.map((col) => (
                              <th key={col}>{col}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {corrData.columns.map((rowCol, idx) => (
                            <tr key={rowCol}>
                              <td>
                                <strong>{rowCol}</strong>
                              </td>
                              {corrData.columns.map((col) => (
                                <td key={col}>
                                  {Number(corrData.matrix?.[idx]?.[col] ?? 0).toFixed(2)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ) : (
                <p className="empty-copy">
                  Choose a dataset to inspect live distribution histograms and Pearson correlations.
                </p>
              )}
            </section>
          </div>

          <div className="two-column">
            <form className="panel form-stack" onSubmit={handleCreateVisualization}>
              <div className="section-title-row">
                <Plus size={18} />
                <h2>Save visualization configuration</h2>
              </div>
              <label>
                <span>Visualization name</span>
                <input
                  value={vizName}
                  maxLength={120}
                  required
                  placeholder="e.g. Revenue Correlation Heatmap"
                  onChange={(e) => setVizName(e.target.value)}
                />
              </label>
              <div className="form-row-2">
                <label>
                  <span>Chart type</span>
                  <select value={vizType} onChange={(e) => setVizType(e.target.value)}>
                    {VISUALIZATION_CHART_TYPES.map((item) => (
                      <option value={item.value} key={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Dataset (optional)</span>
                  <select value={vizDatasetId} onChange={(e) => setVizDatasetId(e.target.value)}>
                    <option value="">None</option>
                    {datasets.map((item) => (
                      <option value={item.id} key={item.id}>
                        {item.original_filename}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                <span>Configuration JSON</span>
                <textarea
                  rows="4"
                  value={vizConfigText}
                  onChange={(e) => setVizConfigText(e.target.value)}
                />
              </label>
              <button type="submit" className="primary-button" disabled={vizBusy}>
                {vizBusy ? 'Saving...' : 'Save visualization'}
              </button>
            </form>

            <section className="panel stack-md">
              <div className="section-header">
                <h2>Saved visualizations ({vizTotal})</h2>
              </div>
              {visualizations.length > 0 ? (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Type</th>
                        <th>Created</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visualizations.map((item) => (
                        <tr key={item.id}>
                          <td>{item.name}</td>
                          <td>
                            <span className="badge badge-blue">{item.chart_type}</span>
                          </td>
                          <td>
                            {item.created_at ? new Date(item.created_at).toLocaleDateString() : '—'}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="icon-button danger"
                              title="Delete visualization"
                              onClick={() => setDeleteVizTarget(item)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState
                  icon={BarChart3}
                  title="No saved visualizations"
                  description="Save chart configurations on the left to persist them in your workspace."
                />
              )}
            </section>
          </div>

          <section className="panel stack-md" style={{ marginTop: 16 }}>
            <div className="section-header">
              <div className="section-title-row">
                <FileBarChart size={18} />
                <h2>Analytical reports ({reports.length})</h2>
              </div>
            </div>

            <form className="report-create-row" onSubmit={handleCreateReport}>
              <input
                type="text"
                maxLength={160}
                placeholder="Report title (e.g. Q4 Churn Summary)"
                value={reportTitle}
                onChange={(e) => setReportTitle(e.target.value)}
                required
              />
              <select
                aria-label="Dataset for report"
                value={reportDatasetId}
                onChange={(e) => setReportDatasetId(e.target.value)}
              >
                <option value="">Optional dataset</option>
                {datasets.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.original_filename}
                  </option>
                ))}
              </select>
              <button type="submit" className="primary-button" disabled={reportBusy}>
                {reportBusy ? 'Creating...' : 'Create report'}
              </button>
            </form>

            {reports.length > 0 ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Title</th>
                      <th>Status</th>
                      <th>Dataset ID</th>
                      <th>Created</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reports.map((item) => (
                      <tr key={item.id}>
                        <td>{item.title}</td>
                        <td>
                          <span className="badge badge-neutral">{item.status}</span>
                        </td>
                        <td>
                          <code>{item.dataset_id || '—'}</code>
                        </td>
                        <td>{item.created_at ? new Date(item.created_at).toLocaleString() : '—'}</td>
                        <td>
                          <div className="action-row">
                            <button
                              type="button"
                              className="secondary-button"
                              disabled={busyReportId === item.id}
                              onClick={() => handleCheckReportStatus(item.id)}
                            >
                              Check status
                            </button>
                            <button
                              type="button"
                              className="secondary-button icon-text-button"
                              disabled={busyReportId === item.id}
                              onClick={() => handleDownloadReport(item)}
                            >
                              <Download size={13} />
                              Download
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                icon={FileBarChart}
                title="No reports saved yet"
                description="Create a report job above to track its status and download exports once ready."
              />
            )}
          </section>
        </>
      )}

      <ConfirmModal
        open={Boolean(deleteVizTarget)}
        title="Delete visualization?"
        description={`Remove saved visualization "${deleteVizTarget?.name}"?`}
        confirmLabel="Delete"
        danger
        busy={vizBusy}
        onConfirm={confirmDeleteViz}
        onCancel={() => setDeleteVizTarget(null)}
      />
    </div>
  )
}
