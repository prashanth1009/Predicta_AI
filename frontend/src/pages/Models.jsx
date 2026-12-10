import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BrainCircuit, Sparkles, Trash2 } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  deleteModel,
  listDatasets,
  listModelRuns,
  listModels,
  previewDataset,
  trainModel,
} from '../api/endpoints'
import { useAuth } from '../auth/useAuth'
import {
  ALGORITHMS_BY_PROBLEM,
  buildSupervisedMetricsChartData,
  validateTrainingConfig,
} from '../lib/domain'
import ConfirmModal from '../components/ConfirmModal'
import { EmptyState, LoadingState, StatusBanner } from '../components/StateViews'

const INITIAL_FORM = {
  dataset_id: '',
  name: '',
  problem_type: 'regression',
  algorithm: 'linear',
  target: '',
  features: [],
  test_size: 0.2,
  random_state: 42,
  clusters: 3,
}

function EvaluationPanel({ problemType, metrics, metadata, limitations }) {
  const metricsChartData = useMemo(
    () => buildSupervisedMetricsChartData(problemType, metrics),
    [problemType, metrics],
  )

  return (
    <div className="stack-md">
      <div className="mini-stat-grid">
        {problemType === 'regression' &&
          ['mae', 'mse', 'rmse', 'r2'].map((key) => (
            <div className="mini-stat" key={key}>
              <span>{key.toUpperCase()}</span>
              <strong>
                {typeof metrics?.[key] === 'number' ? metrics[key].toFixed(4) : '—'}
              </strong>
            </div>
          ))}

        {problemType === 'classification' &&
          ['accuracy', 'precision', 'recall', 'f1'].map((key) => (
            <div className="mini-stat" key={key}>
              <span>{key.toUpperCase()}</span>
              <strong>
                {typeof metrics?.[key] === 'number'
                  ? `${(metrics[key] * 100).toFixed(2)}%`
                  : '—'}
              </strong>
            </div>
          ))}

        {problemType === 'clustering' && (
          <div className="mini-stat">
            <span>Silhouette Score</span>
            <strong>
              {typeof metrics?.silhouette_score === 'number'
                ? metrics.silhouette_score.toFixed(4)
                : '—'}
            </strong>
          </div>
        )}
      </div>

      {metricsChartData.length > 0 && (
        <div className="chart-box">
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={metricsChartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#22344d" />
              <XAxis dataKey="metric" stroke="#98a7bf" fontSize={12} />
              <YAxis stroke="#98a7bf" fontSize={12} />
              <Tooltip
                contentStyle={{
                  background: '#0c1727',
                  border: '1px solid #263650',
                  borderRadius: 8,
                }}
              />
              <Bar dataKey="value" fill="#5da8ff" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {Array.isArray(metrics?.confusion_matrix) && (
        <div className="stack-sm">
          <h3>Confusion matrix</h3>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Actual \ Predicted</th>
                  {(metrics.labels || []).map((label) => (
                    <th key={label}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {metrics.confusion_matrix.map((row, rowIdx) => (
                  <tr key={rowIdx}>
                    <td>
                      <strong>{metrics.labels?.[rowIdx] ?? rowIdx}</strong>
                    </td>
                    {row.map((val, colIdx) => (
                      <td key={colIdx} className={rowIdx === colIdx ? 'cm-diag' : 'cm-off'}>
                        {val}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {metadata && (
        <div className="pill-group">
          <span className="badge badge-neutral">Train rows: {metadata.training_rows ?? '—'}</span>
          {metadata.evaluation_rows !== undefined && (
            <span className="badge badge-neutral">Eval rows: {metadata.evaluation_rows}</span>
          )}
          <span className="badge badge-neutral">Seed: {metadata.random_state ?? 42}</span>
        </div>
      )}

      {limitations && <p className="limitation">{limitations}</p>}
    </div>
  )
}

export default function Models() {
  const { session, handleApiError } = useAuth()
  const [datasets, setDatasets] = useState([])
  const [includeProcessed, setIncludeProcessed] = useState(false)
  const [models, setModels] = useState([])
  const [datasetMeta, setDatasetMeta] = useState(null)
  const [selectedModel, setSelectedModel] = useState(null)
  const [modelRuns, setModelRuns] = useState([])
  const [runsLoading, setRunsLoading] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [form, setForm] = useState(INITIAL_FORM)
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadingCols, setLoadingCols] = useState(false)
  const [training, setTraining] = useState(false)
  const [banner, setBanner] = useState(null)

  useEffect(() => {
    if (!session) return undefined
    const controller = new AbortController()
    let active = true

    Promise.all([
      listDatasets(
        session,
        { limit: 100, offset: 0, include_processed: includeProcessed },
        controller.signal,
      ),
      listModels(session, controller.signal),
    ])
      .then(([datasetRes, modelRes]) => {
        if (!active) return
        setDatasets(datasetRes.items || [])
        setModels(modelRes.items || [])
      })
      .catch((error) => {
        if (!active || error?.name === 'AbortError') return
        handleApiError(error)
        setBanner({ variant: 'error', text: error.message })
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [session, includeProcessed, handleApiError])

  const columns = useMemo(() => {
    if (!datasetMeta?.preview?.length) return []
    return Object.keys(datasetMeta.preview[0])
  }, [datasetMeta])

  const numericSet = useMemo(
    () => new Set(datasetMeta?.numerical_columns || []),
    [datasetMeta],
  )

  async function handleDatasetChange(datasetId) {
    setForm((prev) => ({ ...prev, dataset_id: datasetId, target: '', features: [] }))
    setDatasetMeta(null)
    setBanner(null)
    if (!datasetId) return
    setLoadingCols(true)
    try {
      const preview = await previewDataset(session, datasetId)
      setDatasetMeta(preview)
    } catch (error) {
      handleApiError(error)
      setBanner({ variant: 'error', text: error.message })
    } finally {
      setLoadingCols(false)
    }
  }

  function handleProblemTypeChange(problemType) {
    const nextAlgo = ALGORITHMS_BY_PROBLEM[problemType][0].value
    setForm((prev) => ({
      ...prev,
      problem_type: problemType,
      algorithm: nextAlgo,
      target: problemType === 'clustering' ? '' : prev.target,
    }))
  }

  function handleTargetChange(target) {
    setForm((prev) => ({
      ...prev,
      target,
      features: prev.features.filter((f) => f !== target),
    }))
  }

  function toggleFeature(feature) {
    setForm((prev) => ({
      ...prev,
      features: prev.features.includes(feature)
        ? prev.features.filter((f) => f !== feature)
        : [...prev.features, feature],
    }))
  }

  function selectAllFeatures(numericOnly = false) {
    const candidates = columns.filter((col) => {
      if (form.problem_type !== 'clustering' && col === form.target) return false
      if (numericOnly && !numericSet.has(col)) return false
      return true
    })
    setForm((prev) => ({ ...prev, features: candidates }))
  }

  async function handleInspectModel(model) {
    setSelectedModel(model)
    setModelRuns([])
    setRunsLoading(true)
    try {
      const data = await listModelRuns(session, model.id)
      setModelRuns(data.items || [])
    } catch (error) {
      handleApiError(error)
      setBanner({ variant: 'error', text: error.message })
    } finally {
      setRunsLoading(false)
    }
  }

  async function handleTrain(event) {
    event.preventDefault()
    const validationError = validateTrainingConfig(form, datasetMeta)
    if (validationError) {
      setBanner({ variant: 'error', text: validationError })
      return
    }

    setTraining(true)
    setBanner(null)
    const payload = {
      dataset_id: form.dataset_id,
      name: form.name.trim(),
      problem_type: form.problem_type,
      algorithm: form.algorithm,
      features: form.features,
      target: form.problem_type === 'clustering' ? null : form.target,
      test_size: Number(form.test_size),
      random_state: Number(form.random_state),
      clusters: Number(form.clusters),
    }

    try {
      const trained = await trainModel(session, payload)
      setResult(trained)
      setModels((prev) => [trained.model, ...prev])
      setSelectedModel(trained.model)
      setModelRuns(trained.training_run ? [trained.training_run] : [])
      setBanner({ variant: 'success', text: `Model "${trained.model?.name}" trained successfully.` })
    } catch (error) {
      handleApiError(error)
      setBanner({ variant: 'error', text: error.message })
    } finally {
      setTraining(false)
    }
  }

  async function confirmDeleteModel() {
    if (!deleteTarget) return
    setDeleting(true)
    setBanner(null)
    try {
      await deleteModel(session, deleteTarget.id)
      setModels((prev) => prev.filter((item) => item.id !== deleteTarget.id))
      if (selectedModel?.id === deleteTarget.id) {
        setSelectedModel(null)
        setModelRuns([])
      }
      setBanner({ variant: 'success', text: `Deleted model "${deleteTarget.name}".` })
      setDeleteTarget(null)
    } catch (error) {
      handleApiError(error)
      setBanner({ variant: 'error', text: error.message })
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Machine Learning</span>
          <h1>Training workspace</h1>
        </div>
      </div>

      <StatusBanner
        variant={banner?.variant}
        message={banner?.text}
        onDismiss={() => setBanner(null)}
      />

      {loading ? (
        <LoadingState message="Loading datasets and trained models..." variant="workspace" />
      ) : (
        <>
          <div className="two-column">
            <form className="panel form-stack" onSubmit={handleTrain}>
              <h2>Configure training run</h2>

              <label>
                <span>Dataset</span>
                <select
                  value={form.dataset_id}
                  onChange={(e) => handleDatasetChange(e.target.value)}
                  required
                >
                  <option value="">Select dataset</option>
                  {datasets.map((item) => (
                    <option value={item.id} key={item.id}>
                      {item.original_filename} ({item.row_count ?? '?'} rows)
                      {item.is_processed ? ' [processed]' : ''}
                    </option>
                  ))}
                </select>
              </label>

              <label className="check-row">
                <input
                  type="checkbox"
                  checked={includeProcessed}
                  onChange={(e) => setIncludeProcessed(e.target.checked)}
                />
                <span>Include processed datasets</span>
              </label>

              <label>
                <span>Model name</span>
                <input
                  value={form.name}
                  maxLength={120}
                  placeholder="e.g. Housing Price Random Forest"
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </label>

              <div className="form-row-2">
                <label>
                  <span>Problem type</span>
                  <select
                    value={form.problem_type}
                    onChange={(e) => handleProblemTypeChange(e.target.value)}
                  >
                    <option value="regression">Regression</option>
                    <option value="classification">Classification</option>
                    <option value="clustering">Clustering</option>
                  </select>
                </label>

                <label>
                  <span>Algorithm</span>
                  <select
                    value={form.algorithm}
                    onChange={(e) => setForm({ ...form, algorithm: e.target.value })}
                  >
                    {ALGORITHMS_BY_PROBLEM[form.problem_type].map((algo) => (
                      <option value={algo.value} key={algo.value}>
                        {algo.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {form.problem_type !== 'clustering' ? (
                <>
                  <label>
                    <span>Target column</span>
                    <select
                      value={form.target}
                      onChange={(e) => handleTargetChange(e.target.value)}
                      required
                      disabled={!columns.length}
                    >
                      <option value="">Select target</option>
                      {columns.map((col) => (
                        <option value={col} key={col}>
                          {col} ({numericSet.has(col) ? 'numerical' : 'categorical'})
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="form-row-2">
                    <label>
                      <span>Test split (0.05 – 0.49)</span>
                      <input
                        type="number"
                        step="0.05"
                        min="0.05"
                        max="0.49"
                        value={form.test_size}
                        onChange={(e) => setForm({ ...form, test_size: e.target.value })}
                      />
                    </label>
                    <label>
                      <span>Random state</span>
                      <input
                        type="number"
                        step="1"
                        value={form.random_state}
                        onChange={(e) => setForm({ ...form, random_state: e.target.value })}
                      />
                    </label>
                  </div>
                </>
              ) : (
                <div className="form-row-2">
                  <label>
                    <span>Clusters (K)</span>
                    <input
                      type="number"
                      min="2"
                      step="1"
                      value={form.clusters}
                      onChange={(e) => setForm({ ...form, clusters: e.target.value })}
                    />
                  </label>
                  <label>
                    <span>Random state</span>
                    <input
                      type="number"
                      step="1"
                      value={form.random_state}
                      onChange={(e) => setForm({ ...form, random_state: e.target.value })}
                    />
                  </label>
                </div>
              )}

              <fieldset>
                <legend>Input features</legend>
                {loadingCols ? (
                  <LoadingState message="Inspecting dataset columns..." />
                ) : columns.length > 0 ? (
                  <>
                    <div className="feature-toolbar">
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => selectAllFeatures(form.problem_type === 'clustering')}
                      >
                        Select {form.problem_type === 'clustering' ? 'numerical' : 'eligible'}
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => setForm((prev) => ({ ...prev, features: [] }))}
                      >
                        Clear
                      </button>
                    </div>
                    <div className="feature-grid">
                      {columns.map((col) => {
                        const isTarget = form.problem_type !== 'clustering' && col === form.target
                        const isNum = numericSet.has(col)
                        const clusteringBlocked = form.problem_type === 'clustering' && !isNum
                        return (
                          <label className="check-row" key={col}>
                            <input
                              type="checkbox"
                              checked={form.features.includes(col)}
                              disabled={isTarget || clusteringBlocked}
                              onChange={() => toggleFeature(col)}
                            />
                            <span>{col}</span>
                            <small className="muted-tag">{isNum ? 'num' : 'cat'}</small>
                          </label>
                        )
                      })}
                    </div>
                  </>
                ) : (
                  <p className="empty-copy">Select a dataset to load available columns.</p>
                )}
              </fieldset>

              <button type="submit" className="primary-button" disabled={training || !form.dataset_id}>
                {training ? 'Training pipeline...' : 'Train model'}
              </button>
            </form>

            <section className="panel stack-md">
              <h2>Evaluation results</h2>
              {result ? (
                <EvaluationPanel
                  problemType={result.model?.problem_type}
                  metrics={result.metrics}
                  metadata={result.model?.metadata}
                  limitations={result.limitations}
                />
              ) : (
                <EmptyState
                  icon={BrainCircuit}
                  title="No active training run"
                  description="Configure a dataset, algorithm, and features on the left to evaluate a held-out model pipeline."
                />
              )}
            </section>
          </div>

          <section className="panel stack-md" style={{ marginTop: 16 }}>
            <div className="section-header">
              <h2>Saved models ({models.length})</h2>
            </div>
            {models.length > 0 ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Problem type</th>
                      <th>Algorithm</th>
                      <th>Features</th>
                      <th>Created</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {models.map((item) => (
                      <tr key={item.id}>
                        <td>{item.name}</td>
                        <td>
                          <span className="badge badge-blue">{item.problem_type}</span>
                        </td>
                        <td>{item.algorithm}</td>
                        <td>{item.feature_schema?.length ?? 0}</td>
                        <td>{item.created_at ? new Date(item.created_at).toLocaleDateString() : '—'}</td>
                        <td>
                          <div className="action-row">
                            <button
                              type="button"
                              className="secondary-button"
                              onClick={() => handleInspectModel(item)}
                            >
                              Inspect & runs
                            </button>
                            <Link
                              className="secondary-button icon-text-button"
                              to={`/predictions?modelId=${encodeURIComponent(item.id)}`}
                            >
                              <Sparkles size={13} />
                              Predict
                            </Link>
                            <button
                              type="button"
                              className="icon-button danger"
                              title="Delete model"
                              onClick={() => setDeleteTarget(item)}
                            >
                              <Trash2 size={15} />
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
                icon={BrainCircuit}
                title="No saved models"
                description="Trained scikit-learn pipelines will appear here once saved."
              />
            )}

            {selectedModel && (
              <div className="panel-inset stack-md">
                <div className="section-header">
                  <h3>Model history & metadata: {selectedModel.name}</h3>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      setSelectedModel(null)
                      setModelRuns([])
                    }}
                  >
                    Close
                  </button>
                </div>

                <div className="pill-group">
                  {(selectedModel.feature_schema || []).map((f) => (
                    <span className="badge badge-neutral" key={f.name}>
                      {f.name}
                    </span>
                  ))}
                </div>

                {runsLoading ? (
                  <LoadingState message="Loading model training runs..." />
                ) : modelRuns.length > 0 ? (
                  <div className="stack-md">
                    {modelRuns.map((run) => (
                      <div className="panel-inset stack-sm" key={run.id}>
                        <div className="section-header">
                          <span className="badge badge-blue">{run.status}</span>
                          <span className="muted-caption">
                            {run.created_at ? new Date(run.created_at).toLocaleString() : '—'}
                          </span>
                        </div>
                        <EvaluationPanel
                          problemType={selectedModel.problem_type}
                          metrics={run.metrics}
                          metadata={selectedModel.metadata}
                        />
                        {run.error_message && <p className="limitation">{run.error_message}</p>}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="empty-copy">No recorded training runs found for this model.</p>
                )}

                <pre>{JSON.stringify(selectedModel.metadata, null, 2)}</pre>
              </div>
            )}
          </section>
        </>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete trained model?"
        description={`This will permanently remove "${deleteTarget?.name}", its training runs, and its stored model artifact.`}
        confirmLabel="Delete model"
        danger
        busy={deleting}
        onConfirm={confirmDeleteModel}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
