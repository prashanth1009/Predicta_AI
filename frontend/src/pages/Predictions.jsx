import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Plus, Sparkles, Trash2 } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { listModels, listPredictions, runPrediction } from '../api/endpoints'
import { useAuth } from '../auth/useAuth'
import { buildPredictionRows } from '../lib/domain'
import { EmptyState, LoadingState, StatusBanner } from '../components/StateViews'

function buildEmptyRow(featureNames) {
  const row = {}
  for (const name of featureNames) row[name] = ''
  return row
}

export default function Predictions() {
  const { session, handleApiError } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [models, setModels] = useState([])
  const [history, setHistory] = useState([])
  const [modelId, setModelId] = useState(() => searchParams.get('modelId') || '')
  const [inputMode, setInputMode] = useState('form')
  const [formRows, setFormRows] = useState([{}])
  const [jsonText, setJsonText] = useState('[\n  {}\n]')
  const [result, setResult] = useState(null)
  const [lastSubmittedRows, setLastSubmittedRows] = useState([])
  const [expandedHistoryId, setExpandedHistoryId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [banner, setBanner] = useState(null)

  useEffect(() => {
    if (!session) return undefined
    const controller = new AbortController()
    let active = true

    Promise.all([
      listModels(session, controller.signal),
      listPredictions(session, controller.signal),
    ])
      .then(([modelData, predictionData]) => {
        if (!active) return
        setModels(modelData.items || [])
        setHistory(predictionData.items || [])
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
  }, [session, handleApiError])

  const modelById = useMemo(() => {
    const map = new Map()
    for (const model of models) map.set(model.id, model)
    return map
  }, [models])

  const selectedModel = modelById.get(modelId) || null
  const featureNames = useMemo(
    () => (selectedModel?.feature_schema || []).map((item) => item.name),
    [selectedModel],
  )
  const numericalFeatures = useMemo(
    () => selectedModel?.metadata?.feature_types?.numerical || [],
    [selectedModel],
  )
  const numericSet = useMemo(() => new Set(numericalFeatures), [numericalFeatures])

  function handleSelectModel(nextId) {
    setModelId(nextId)
    setSearchParams(nextId ? { modelId: nextId } : {})
    setResult(null)
    setBanner(null)
    const model = modelById.get(nextId)
    const names = (model?.feature_schema || []).map((item) => item.name)
    const numSet = new Set(model?.metadata?.feature_types?.numerical || [])
    const templateRow = {}
    for (const name of names) {
      templateRow[name] = numSet.has(name) ? 0 : ''
    }
    setFormRows([buildEmptyRow(names)])
    setJsonText(JSON.stringify([templateRow], null, 2))
  }

  function updateFormCell(rowIdx, feature, value) {
    setFormRows((prev) =>
      prev.map((row, idx) => (idx === rowIdx ? { ...row, [feature]: value } : row)),
    )
  }

  function addFormRow() {
    setFormRows((prev) => [...prev, buildEmptyRow(featureNames)])
  }

  function removeFormRow(rowIdx) {
    setFormRows((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== rowIdx) : prev))
  }

  async function handlePredict(event) {
    event.preventDefault()
    if (!selectedModel) {
      setBanner({ variant: 'error', text: 'Select a trained model first.' })
      return
    }
    setBanner(null)

    let normalizedRows
    try {
      normalizedRows = buildPredictionRows({
        mode: inputMode,
        featureNames,
        numericalFeatures,
        formRows,
        jsonText,
      })
    } catch (validationError) {
      setBanner({ variant: 'error', text: validationError.message })
      return
    }

    setSubmitting(true)
    try {
      const data = await runPrediction(session, {
        model_id: selectedModel.id,
        input_rows: normalizedRows,
      })
      setResult(data)
      setLastSubmittedRows(normalizedRows)
      setBanner({
        variant: 'success',
        text: `Generated ${data.predictions?.length ?? 0} prediction(s) successfully.`,
      })
      const refreshed = await listPredictions(session)
      setHistory(refreshed.items || [])
    } catch (error) {
      handleApiError(error)
      setBanner({ variant: 'error', text: error.message })
    } finally {
      setSubmitting(false)
    }
  }

  const outputChartData = useMemo(() => {
    const values = result?.predictions || []
    if (values.length < 2) return []
    const allNumeric = values.every((v) => typeof v === 'number' && Number.isFinite(v))
    if (allNumeric) {
      return values.map((val, idx) => ({ label: `Row ${idx + 1}`, value: val }))
    }
    const counts = new Map()
    for (const val of values) {
      const key = String(val)
      counts.set(key, (counts.get(key) || 0) + 1)
    }
    return Array.from(counts.entries()).map(([label, value]) => ({ label, value }))
  }, [result])

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Prediction Engine</span>
          <h1>Generate predictions</h1>
        </div>
      </div>

      <StatusBanner
        variant={banner?.variant}
        message={banner?.text}
        onDismiss={() => setBanner(null)}
      />

      {loading ? (
        <LoadingState message="Loading trained models and prediction history..." variant="workspace" />
      ) : (
        <>
          <div className="two-column">
            <form className="panel form-stack" onSubmit={handlePredict}>
              <div className="section-header">
                <h2>Prediction input</h2>
                <div className="pill-tabs">
                  <button
                    type="button"
                    className={inputMode === 'form' ? 'active' : ''}
                    onClick={() => setInputMode('form')}
                  >
                    Form
                  </button>
                  <button
                    type="button"
                    className={inputMode === 'json' ? 'active' : ''}
                    onClick={() => setInputMode('json')}
                  >
                    JSON batch
                  </button>
                </div>
              </div>

              <label>
                <span>Trained model</span>
                <select
                  value={modelId}
                  onChange={(e) => handleSelectModel(e.target.value)}
                  required
                >
                  <option value="">Select model</option>
                  {models.map((item) => (
                    <option value={item.id} key={item.id}>
                      {item.name} ({item.problem_type} · {item.algorithm})
                    </option>
                  ))}
                </select>
              </label>

              {selectedModel && (
                <div className="pill-group">
                  <span className="badge badge-blue">{selectedModel.problem_type}</span>
                  <span className="badge badge-neutral">{selectedModel.algorithm}</span>
                  <span className="badge badge-neutral">
                    {featureNames.length} feature(s) required
                  </span>
                </div>
              )}

              {selectedModel && inputMode === 'form' && (
                <div className="stack-md">
                  {formRows.map((row, rowIdx) => (
                    <div className="panel-inset stack-sm" key={rowIdx}>
                      <div className="section-header">
                        <strong>Row #{rowIdx + 1}</strong>
                        {formRows.length > 1 && (
                          <button
                            type="button"
                            className="icon-button danger"
                            onClick={() => removeFormRow(rowIdx)}
                            title="Remove row"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                      <div className="form-grid-auto">
                        {featureNames.map((feature) => {
                          const isNum = numericSet.has(feature)
                          return (
                            <label key={feature}>
                              <span>
                                {feature} <small className="muted-tag">{isNum ? 'number' : 'text'}</small>
                              </span>
                              <input
                                type={isNum ? 'number' : 'text'}
                                step={isNum ? 'any' : undefined}
                                value={row[feature] ?? ''}
                                onChange={(e) => updateFormCell(rowIdx, feature, e.target.value)}
                                required
                              />
                            </label>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="secondary-button icon-text-button"
                    onClick={addFormRow}
                  >
                    <Plus size={14} />
                    Add input row
                  </button>
                </div>
              )}

              {selectedModel && inputMode === 'json' && (
                <label>
                  <span>Input rows (JSON object or array, max 1,000 rows)</span>
                  <textarea
                    rows="11"
                    value={jsonText}
                    onChange={(e) => setJsonText(e.target.value)}
                  />
                </label>
              )}

              {!selectedModel && (
                <p className="empty-copy">
                  Choose a trained model above to render its exact required feature schema.
                </p>
              )}

              <button
                type="submit"
                className="primary-button"
                disabled={submitting || !selectedModel}
              >
                {submitting ? 'Running inference...' : 'Generate prediction'}
              </button>
            </form>

            <section className="panel stack-md">
              <h2>Latest prediction output</h2>
              {result ? (
                <>
                  <div className="pill-group">
                    <span className="badge badge-blue">Run ID: {result.prediction_id}</span>
                    <span className="badge badge-neutral">
                      {result.predictions?.length ?? 0} result(s)
                    </span>
                  </div>

                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Row</th>
                          {featureNames.map((f) => (
                            <th key={f}>{f}</th>
                          ))}
                          <th>Prediction</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(result.predictions || []).map((pred, idx) => (
                          <tr key={idx}>
                            <td>#{idx + 1}</td>
                            {featureNames.map((f) => (
                              <td key={f}>{String(lastSubmittedRows[idx]?.[f] ?? '—')}</td>
                            ))}
                            <td>
                              <strong className="prediction-value">{String(pred)}</strong>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {outputChartData.length > 0 && (
                    <div className="chart-box">
                      <ResponsiveContainer width="100%" height={200}>
                        <BarChart data={outputChartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#22344d" />
                          <XAxis dataKey="label" stroke="#98a7bf" fontSize={12} />
                          <YAxis stroke="#98a7bf" fontSize={12} />
                          <Tooltip
                            contentStyle={{
                              background: '#0c1727',
                              border: '1px solid #263650',
                              borderRadius: 8,
                            }}
                          />
                          <Bar dataKey="value" fill="#4ce0b3" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </>
              ) : (
                <EmptyState
                  icon={Sparkles}
                  title="No active prediction"
                  description="Submit valid feature values on the left to run inference against your trained pipeline."
                />
              )}
            </section>
          </div>

          <section className="panel stack-md" style={{ marginTop: 16 }}>
            <h2>Prediction history ({history.length})</h2>
            {history.length > 0 ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Timestamp</th>
                      <th>Model</th>
                      <th>Rows</th>
                      <th>Outputs</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((item) => {
                      const modelName = modelById.get(item.model_id)?.name || item.model_id
                      const values = item.predictions?.values || []
                      const isExpanded = expandedHistoryId === item.id
                      return (
                        <tr key={item.id}>
                          <td>{new Date(item.created_at).toLocaleString()}</td>
                          <td>{modelName}</td>
                          <td>{item.input_payload?.rows?.length ?? values.length}</td>
                          <td>{values.slice(0, 4).join(', ')}{values.length > 4 ? '…' : ''}</td>
                          <td>
                            <button
                              type="button"
                              className="secondary-button"
                              onClick={() =>
                                setExpandedHistoryId(isExpanded ? null : item.id)
                              }
                            >
                              {isExpanded ? 'Hide' : 'Inspect'}
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                icon={Sparkles}
                title="No prediction history"
                description="Completed predictions will be logged here with their input payloads."
              />
            )}

            {expandedHistoryId && (
              <div className="panel-inset">
                <h3>Stored prediction payload</h3>
                <pre>
                  {JSON.stringify(
                    history.find((item) => item.id === expandedHistoryId),
                    null,
                    2,
                  )}
                </pre>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
