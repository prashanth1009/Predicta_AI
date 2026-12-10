import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  CheckCircle2,
  Database,
  Download,
  Eye,
  FileCheck2,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react'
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
  deleteDataset,
  getDatasetCorrelation,
  getDatasetDistribution,
  getDatasetDownloadUrl,
  getDatasetOutliers,
  getDatasetStatistics,
  listDatasets,
  previewDataset,
  processDataset,
  uploadDatasetFile,
  validateDatasetFile,
} from '../api/endpoints'
import { useAuth } from '../auth/useAuth'
import {
  MISSING_STRATEGIES,
  buildHistogramChartData,
  buildProcessPayload,
  formatBytes,
  getMaxUploadSizeMb,
  validateCsvFileClient,
} from '../lib/domain'
import ConfirmModal from '../components/ConfirmModal'
import { EmptyState, LoadingState, StatusBanner } from '../components/StateViews'

function SummaryMetrics({ summary }) {
  if (!summary) return null
  const previewRows = summary.preview || []
  const columns = previewRows.length > 0 ? Object.keys(previewRows[0]) : []
  const typeChartData = [
    { type: 'Numerical', count: summary.numerical_columns?.length ?? 0 },
    { type: 'Categorical', count: summary.categorical_columns?.length ?? 0 },
  ]

  return (
    <div className="stack-md">
      <div className="mini-stat-grid">
        <div className="mini-stat">
          <span>Rows</span>
          <strong>{summary.row_count ?? '—'}</strong>
        </div>
        <div className="mini-stat">
          <span>Columns</span>
          <strong>{summary.column_count ?? '—'}</strong>
        </div>
        <div className="mini-stat">
          <span>Duplicates</span>
          <strong>{summary.duplicate_rows ?? 0}</strong>
        </div>
        <div className="mini-stat">
          <span>Missing cells</span>
          <strong>{summary.missing_values ?? 0}</strong>
        </div>
      </div>

      <div className="two-column" style={{ marginTop: 0 }}>
        <div className="panel-inset">
          <h3>Column classification</h3>
          <div className="pill-group">
            {(summary.numerical_columns || []).map((col) => (
              <span className="badge badge-blue" key={`num-${col}`}>
                {col} · num
              </span>
            ))}
            {(summary.categorical_columns || []).map((col) => (
              <span className="badge badge-purple" key={`cat-${col}`}>
                {col} · cat
              </span>
            ))}
          </div>
        </div>
        <div className="panel-inset">
          <h3>Schema type split</h3>
          <ResponsiveContainer width="100%" height={140}>
            <BarChart data={typeChartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#22344d" />
              <XAxis dataKey="type" stroke="#98a7bf" fontSize={12} />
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
      </div>

      {columns.length > 0 && (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {columns.map((col) => (
                  <th key={col}>{col}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {previewRows.map((row, idx) => (
                <tr key={idx}>
                  {columns.map((col) => (
                    <td key={col}>
                      {row[col] === null || row[col] === undefined ? '—' : String(row[col])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function formatStat(val) {
  if (val === null || val === undefined) return '—'
  if (typeof val === 'number') return Number.isInteger(val) ? String(val) : val.toFixed(4)
  return String(val)
}

export default function Datasets() {
  const { session, handleApiError } = useAuth()
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [includeProcessed, setIncludeProcessed] = useState(false)
  const [processedItems, setProcessedItems] = useState([])
  const [limit] = useState(10)
  const [offset, setOffset] = useState(0)
  const [loading, setLoading] = useState(true)
  const [busyAction, setBusyAction] = useState('')
  const [file, setFile] = useState(null)
  const [fileInputKey, setFileInputKey] = useState(0)
  const [banner, setBanner] = useState(null)
  const [validationResult, setValidationResult] = useState(null)
  const [previewData, setPreviewData] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [reloadTick, setReloadTick] = useState(0)

  // Processing & statistical analysis state
  const [analysisDatasetId, setAnalysisDatasetId] = useState('')
  const [analysisColumns, setAnalysisColumns] = useState([])
  const [missingStrategy, setMissingStrategy] = useState('leave')
  const [removeDuplicates, setRemoveDuplicates] = useState(false)
  const [convertNumeric, setConvertNumeric] = useState([])
  const [processingResult, setProcessingResult] = useState(null)

  const [analysisTab, setAnalysisTab] = useState('statistics')
  const [analysisBusy, setAnalysisBusy] = useState(false)
  const [statsData, setStatsData] = useState(null)
  const [correlationData, setCorrelationData] = useState(null)
  const [distributionData, setDistributionData] = useState(null)
  const [outliersData, setOutliersData] = useState(null)
  const [bins, setBins] = useState(10)
  const [selectedDistCol, setSelectedDistCol] = useState('')

  const maxMb = getMaxUploadSizeMb()

  const loadDatasets = useCallback(() => {
    setLoading(true)
    setReloadTick((t) => t + 1)
  }, [])

  useEffect(() => {
    if (!session) return undefined
    const controller = new AbortController()
    let active = true

    listDatasets(session, { limit, offset, include_processed: includeProcessed }, controller.signal)
      .then((data) => {
        if (!active) return
        setItems(data.items || [])
        setTotal(data.total ?? (data.items || []).length)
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
  }, [session, limit, offset, includeProcessed, handleApiError, reloadTick])

  const selectableDatasets = useMemo(() => {
    const seen = new Set(items.map((item) => item.id))
    return [...items, ...processedItems.filter((item) => !seen.has(item.id))]
  }, [items, processedItems])

  function handleFileSelect(selected) {
    setFile(selected || null)
    setValidationResult(null)
    if (!selected) return
    const clientError = validateCsvFileClient(selected, maxMb)
    if (clientError) {
      setBanner({ variant: 'error', text: clientError })
    } else {
      setBanner(null)
    }
  }

  async function handleValidate() {
    const clientError = validateCsvFileClient(file, maxMb)
    if (clientError) {
      setBanner({ variant: 'error', text: clientError })
      return
    }
    setBusyAction('validate')
    setBanner(null)
    try {
      const data = await validateDatasetFile(session, file)
      setValidationResult(data)
      setBanner({
        variant: 'success',
        text: `Validated ${data.filename}: ${data.row_count} rows, ${data.column_count} columns.`,
      })
    } catch (error) {
      handleApiError(error)
      setBanner({ variant: 'error', text: error.message })
    } finally {
      setBusyAction('')
    }
  }

  async function handleUpload(event) {
    event.preventDefault()
    const clientError = validateCsvFileClient(file, maxMb)
    if (clientError) {
      setBanner({ variant: 'error', text: clientError })
      return
    }
    setBusyAction('upload')
    setBanner(null)
    try {
      const data = await uploadDatasetFile(session, file)
      setFile(null)
      setFileInputKey((k) => k + 1)
      setValidationResult(null)
      setPreviewData({ dataset: data.dataset, ...data.summary })
      setOffset(0)
      setBanner({
        variant: 'success',
        text: `Dataset "${data.dataset?.original_filename}" uploaded and stored securely.`,
      })
      loadDatasets()
    } catch (error) {
      handleApiError(error)
      setBanner({ variant: 'error', text: error.message })
    } finally {
      setBusyAction('')
    }
  }

  async function handlePreview(datasetId) {
    setBusyAction(`preview:${datasetId}`)
    setBanner(null)
    try {
      const data = await previewDataset(session, datasetId)
      setPreviewData(data)
    } catch (error) {
      handleApiError(error)
      setBanner({ variant: 'error', text: error.message })
    } finally {
      setBusyAction('')
    }
  }

  async function handleDownload(dataset) {
    setBusyAction(`download:${dataset.id}`)
    setBanner(null)
    try {
      const data = await getDatasetDownloadUrl(session, dataset.id)
      if (!data?.url) {
        throw new Error('Backend did not return a signed download URL.')
      }
      window.open(data.url, '_blank', 'noopener,noreferrer')
      setBanner({
        variant: 'success',
        text: `Signed download link generated for ${dataset.original_filename} (expires in ${data.expires_in ?? 300}s).`,
      })
    } catch (error) {
      handleApiError(error)
      setBanner({ variant: 'error', text: error.message })
    } finally {
      setBusyAction('')
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    setBusyAction(`delete:${deleteTarget.id}`)
    setBanner(null)
    try {
      await deleteDataset(session, deleteTarget.id)
      if (previewData?.dataset?.id === deleteTarget.id) {
        setPreviewData(null)
      }
      if (analysisDatasetId === deleteTarget.id) {
        setAnalysisDatasetId('')
        setStatsData(null)
        setCorrelationData(null)
        setDistributionData(null)
        setOutliersData(null)
      }
      setProcessedItems((prev) => prev.filter((item) => item.id !== deleteTarget.id))
      setBanner({
        variant: 'success',
        text: `Deleted dataset "${deleteTarget.original_filename}".`,
      })
      setDeleteTarget(null)
      loadDatasets()
    } catch (error) {
      handleApiError(error)
      setBanner({ variant: 'error', text: error.message })
    } finally {
      setBusyAction('')
    }
  }

  async function handleSelectAnalysisDataset(datasetId) {
    setAnalysisDatasetId(datasetId)
    setConvertNumeric([])
    setStatsData(null)
    setCorrelationData(null)
    setDistributionData(null)
    setOutliersData(null)
    setSelectedDistCol('')
    if (!datasetId) {
      setAnalysisColumns([])
      return
    }
    setAnalysisBusy(true)
    try {
      const [stats, corr, dist, outliers] = await Promise.all([
        getDatasetStatistics(session, datasetId),
        getDatasetCorrelation(session, datasetId),
        getDatasetDistribution(session, datasetId, bins),
        getDatasetOutliers(session, datasetId),
      ])
      setStatsData(stats)
      setCorrelationData(corr)
      setDistributionData(dist)
      setOutliersData(outliers)
      const cols = [
        ...Object.keys(stats.numerical || {}),
        ...Object.keys(stats.categorical || {}),
      ]
      setAnalysisColumns(cols)
      const distKeys = Object.keys(dist.distributions || {})
      setSelectedDistCol(distKeys[0] || '')
    } catch (error) {
      handleApiError(error)
      setBanner({ variant: 'error', text: error.message })
    } finally {
      setAnalysisBusy(false)
    }
  }

  async function refreshDistribution(nextBins) {
    setBins(nextBins)
    if (!analysisDatasetId) return
    try {
      const dist = await getDatasetDistribution(session, analysisDatasetId, nextBins)
      setDistributionData(dist)
    } catch (error) {
      handleApiError(error)
      setBanner({ variant: 'error', text: error.message })
    }
  }

  function toggleConvertNumeric(col) {
    setConvertNumeric((prev) =>
      prev.includes(col) ? prev.filter((item) => item !== col) : [...prev, col],
    )
  }

  async function handleProcessDataset(event) {
    event.preventDefault()
    setBanner(null)
    let payload
    try {
      payload = buildProcessPayload({
        dataset_id: analysisDatasetId,
        missing_strategy: missingStrategy,
        remove_duplicates: removeDuplicates,
        convert_numeric: convertNumeric,
      })
    } catch (validationError) {
      setBanner({ variant: 'error', text: validationError.message })
      return
    }

    setBusyAction('process')
    try {
      const res = await processDataset(session, payload)
      setProcessingResult(res)
      if (res.processed_dataset) {
        setProcessedItems((prev) => [
          res.processed_dataset,
          ...prev.filter((item) => item.id !== res.processed_dataset.id),
        ])
      }
      setBanner({
        variant: 'success',
        text: `Processed dataset created: ${res.processed_dataset?.original_filename} (${res.metadata?.after_rows ?? '—'} rows).`,
      })
    } catch (error) {
      handleApiError(error)
      setBanner({ variant: 'error', text: error.message })
    } finally {
      setBusyAction('')
    }
  }

  const histogramData = useMemo(() => {
    const entry = distributionData?.distributions?.[selectedDistCol]
    return buildHistogramChartData(entry)
  }, [distributionData, selectedDistCol])

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Data Management</span>
          <h1>Datasets & statistical analysis</h1>
        </div>
      </div>

      <form className="upload-panel" onSubmit={handleUpload}>
        <Upload size={24} />
        <div className="upload-meta">
          <strong>Upload or validate CSV dataset</strong>
          <span>UTF-8 CSV only · maximum {maxMb} MB · original file preserved unmodified</span>
        </div>
        <input
          key={fileInputKey}
          type="file"
          accept=".csv,text/csv"
          onChange={(event) => handleFileSelect(event.target.files?.[0])}
        />
        <div className="button-group">
          <button
            type="button"
            className="secondary-button icon-text-button"
            disabled={!file || Boolean(busyAction)}
            onClick={handleValidate}
          >
            <FileCheck2 size={15} />
            {busyAction === 'validate' ? 'Validating...' : 'Validate CSV'}
          </button>
          <button type="submit" className="primary-button" disabled={!file || Boolean(busyAction)}>
            {busyAction === 'upload' ? 'Uploading...' : 'Upload dataset'}
          </button>
        </div>
      </form>

      <StatusBanner
        variant={banner?.variant}
        message={banner?.text}
        onDismiss={() => setBanner(null)}
      />

      {validationResult && (
        <section className="panel stack-md" style={{ marginBottom: 16 }}>
          <div className="section-header">
            <div className="section-title-row">
              <CheckCircle2 size={18} color="#4ce0b3" />
              <h2>Pre-upload validation: {validationResult.filename}</h2>
            </div>
            <span className="badge badge-blue">{formatBytes(validationResult.size_bytes)}</span>
          </div>
          <SummaryMetrics summary={validationResult} />
        </section>
      )}

      <section className="panel">
        <div className="section-header">
          <h2>Uploaded datasets ({total})</h2>
          <div className="action-row">
            <label className="check-row">
              <input
                type="checkbox"
                checked={includeProcessed}
                onChange={(e) => {
                  setOffset(0)
                  setLoading(true)
                  setIncludeProcessed(e.target.checked)
                }}
              />
              <span>Include processed</span>
            </label>
            <div className="pagination-controls">
              <button
                type="button"
                className="secondary-button"
                disabled={offset === 0 || loading}
                onClick={() => {
                  setLoading(true)
                  setOffset((prev) => Math.max(0, prev - limit))
                }}
              >
                Previous
              </button>
              <span className="muted-caption">
                {items.length > 0
                  ? `Showing ${offset + 1}–${Math.min(offset + items.length, total)} of ${total}`
                  : `0 of ${total}`}
              </span>
              <button
                type="button"
                className="secondary-button"
                disabled={offset + items.length >= total || loading}
                onClick={() => {
                  setLoading(true)
                  setOffset((prev) => prev + limit)
                }}
              >
                Next
              </button>
            </div>
          </div>
        </div>

        {loading ? (
          <LoadingState message="Loading datasets..." variant="table" />
        ) : items.length > 0 ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Filename</th>
                  <th>Size</th>
                  <th>Rows</th>
                  <th>Columns</th>
                  <th>Status</th>
                  <th>Uploaded</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className="action-row">
                        <span>{item.original_filename}</span>
                        {item.is_processed && <span className="badge badge-blue">processed</span>}
                      </div>
                    </td>
                    <td>{formatBytes(item.file_size_bytes)}</td>
                    <td>{item.row_count ?? '—'}</td>
                    <td>{item.column_count ?? '—'}</td>
                    <td>
                      <span className="badge badge-neutral">{item.status}</span>
                    </td>
                    <td>{item.created_at ? new Date(item.created_at).toLocaleDateString() : '—'}</td>
                    <td>
                      <div className="action-row">
                        <button
                          type="button"
                          className="icon-button"
                          onClick={() => handlePreview(item.id)}
                          title="Preview dataset"
                          disabled={Boolean(busyAction)}
                        >
                          <Eye size={16} />
                        </button>
                        <button
                          type="button"
                          className="icon-button"
                          onClick={() => handleDownload(item)}
                          title="Download via signed URL"
                          disabled={Boolean(busyAction)}
                        >
                          <Download size={16} />
                        </button>
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() => handleSelectAnalysisDataset(item.id)}
                          disabled={Boolean(busyAction)}
                        >
                          Analyze
                        </button>
                        <button
                          type="button"
                          className="icon-button danger"
                          onClick={() => setDeleteTarget(item)}
                          title="Delete dataset"
                          disabled={Boolean(busyAction)}
                        >
                          <Trash2 size={16} />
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
            icon={Database}
            title="No datasets uploaded"
            description="Upload a UTF-8 CSV file above to inspect columns, preview rows, process data, and train models."
          />
        )}
      </section>

      {processedItems.length > 0 && (
        <section className="panel stack-sm" style={{ marginTop: 16 }}>
          <h2>Processed datasets created in this session</h2>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Filename</th>
                  <th>Rows</th>
                  <th>Columns</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {processedItems.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className="action-row">
                        <span>{item.original_filename}</span>
                        {item.is_processed && <span className="badge badge-blue">processed</span>}
                      </div>
                    </td>
                    <td>{item.row_count ?? '—'}</td>
                    <td>{item.column_count ?? '—'}</td>
                    <td>
                      <span className="badge badge-blue">{item.status}</span>
                    </td>
                    <td>
                      <div className="action-row">
                        <button
                          type="button"
                          className="icon-button"
                          onClick={() => handlePreview(item.id)}
                          title="Preview processed dataset"
                        >
                          <Eye size={16} />
                        </button>
                        <button
                          type="button"
                          className="icon-button"
                          onClick={() => handleDownload(item)}
                          title="Download processed dataset"
                        >
                          <Download size={16} />
                        </button>
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() => handleSelectAnalysisDataset(item.id)}
                        >
                          Analyze
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {previewData && (
        <section className="panel stack-md" style={{ marginTop: 16 }}>
          <div className="section-header">
            <h2>Dataset preview: {previewData.dataset?.original_filename}</h2>
            <button type="button" className="secondary-button" onClick={() => setPreviewData(null)}>
              Close preview
            </button>
          </div>
          <SummaryMetrics summary={previewData} />
        </section>
      )}

      <div className="two-column">
        <form className="panel form-stack" onSubmit={handleProcessDataset}>
          <div className="section-title-row">
            <SlidersHorizontal size={18} />
            <h2>Process dataset</h2>
          </div>

          <label>
            <span>Target dataset</span>
            <select
              value={analysisDatasetId}
              onChange={(e) => handleSelectAnalysisDataset(e.target.value)}
              required
            >
              <option value="">Select dataset</option>
              {selectableDatasets.map((item) => (
                <option value={item.id} key={item.id}>
                  {item.original_filename} {item.is_processed ? '(processed)' : ''}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span>Missing-value strategy</span>
            <select
              value={missingStrategy}
              onChange={(e) => setMissingStrategy(e.target.value)}
            >
              {MISSING_STRATEGIES.map((strategy) => (
                <option value={strategy.value} key={strategy.value}>
                  {strategy.label}
                </option>
              ))}
            </select>
          </label>

          <label className="check-row">
            <input
              type="checkbox"
              checked={removeDuplicates}
              onChange={(e) => setRemoveDuplicates(e.target.checked)}
            />
            <span>Remove duplicate rows</span>
          </label>

          <fieldset>
            <legend>Convert columns to numeric</legend>
            {analysisColumns.length > 0 ? (
              <div className="feature-grid">
                {analysisColumns.map((col) => (
                  <label className="check-row" key={`conv-${col}`}>
                    <input
                      type="checkbox"
                      checked={convertNumeric.includes(col)}
                      onChange={() => toggleConvertNumeric(col)}
                    />
                    <span>{col}</span>
                  </label>
                ))}
              </div>
            ) : (
              <p className="empty-copy">Select a dataset to view columns.</p>
            )}
          </fieldset>

          <button
            type="submit"
            className="primary-button"
            disabled={!analysisDatasetId || busyAction === 'process'}
          >
            {busyAction === 'process' ? 'Processing...' : 'Run processing'}
          </button>

          {processingResult && (
            <div className="panel-inset stack-sm">
              <h3>Before / after summary</h3>
              <div className="mini-stat-grid">
                <div className="mini-stat">
                  <span>Rows</span>
                  <strong>
                    {processingResult.metadata?.before_rows} → {processingResult.metadata?.after_rows}
                  </strong>
                </div>
                <div className="mini-stat">
                  <span>Missing</span>
                  <strong>
                    {processingResult.metadata?.before_missing} →{' '}
                    {processingResult.metadata?.after_missing}
                  </strong>
                </div>
                <div className="mini-stat">
                  <span>Duplicates removed</span>
                  <strong>{processingResult.metadata?.removed_duplicates ?? 0}</strong>
                </div>
                <div className="mini-stat">
                  <span>Job status</span>
                  <strong>{processingResult.job?.status || 'completed'}</strong>
                </div>
              </div>
              {processingResult.processed_dataset && (
                <div className="action-row">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => handlePreview(processingResult.processed_dataset.id)}
                  >
                    Preview processed
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => handleDownload(processingResult.processed_dataset)}
                  >
                    Download processed
                  </button>
                </div>
              )}
            </div>
          )}
        </form>

        <section className="panel stack-md">
          <div className="section-header">
            <div className="section-title-row">
              <Activity size={18} />
              <h2>Statistical analysis</h2>
            </div>
            <div className="pill-tabs">
              {[
                ['statistics', 'Stats'],
                ['correlation', 'Correlation'],
                ['distribution', 'Distribution'],
                ['outliers', 'Outliers'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={analysisTab === key ? 'active' : ''}
                  onClick={() => setAnalysisTab(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {!analysisDatasetId ? (
            <EmptyState
              icon={Activity}
              title="No dataset selected"
              description="Click Analyze on any dataset or select one on the left to compute descriptive statistics, correlation, distributions, and IQR outliers."
            />
          ) : analysisBusy ? (
            <LoadingState message="Computing statistical summaries..." variant="chart" />
          ) : (
            <>
              {analysisTab === 'statistics' && statsData && (
                <div className="stack-md">
                  <div className="mini-stat-grid">
                    <div className="mini-stat">
                      <span>Rows</span>
                      <strong>{statsData.row_count}</strong>
                    </div>
                    <div className="mini-stat">
                      <span>Columns</span>
                      <strong>{statsData.column_count}</strong>
                    </div>
                    <div className="mini-stat">
                      <span>Missing</span>
                      <strong>{statsData.missing_values}</strong>
                    </div>
                    <div className="mini-stat">
                      <span>Duplicates</span>
                      <strong>{statsData.duplicate_rows}</strong>
                    </div>
                  </div>

                  {Object.keys(statsData.numerical || {}).length > 0 && (
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Numerical column</th>
                            <th>Mean</th>
                            <th>Median</th>
                            <th>Std dev</th>
                            <th>Min</th>
                            <th>Max</th>
                            <th>Missing</th>
                          </tr>
                        </thead>
                        <tbody>
                          {Object.entries(statsData.numerical).map(([col, vals]) => (
                            <tr key={col}>
                              <td>{col}</td>
                              <td>{formatStat(vals.mean)}</td>
                              <td>{formatStat(vals.median)}</td>
                              <td>{formatStat(vals.standard_deviation)}</td>
                              <td>{formatStat(vals.minimum)}</td>
                              <td>{formatStat(vals.maximum)}</td>
                              <td>{vals.missing_values}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {Object.keys(statsData.categorical || {}).length > 0 && (
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Categorical column</th>
                            <th>Count</th>
                            <th>Unique</th>
                            <th>Mode</th>
                            <th>Missing</th>
                          </tr>
                        </thead>
                        <tbody>
                          {Object.entries(statsData.categorical).map(([col, vals]) => (
                            <tr key={col}>
                              <td>{col}</td>
                              <td>{vals.count}</td>
                              <td>{vals.unique}</td>
                              <td>{formatStat(vals.mode)}</td>
                              <td>{vals.missing_values}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {analysisTab === 'correlation' && correlationData && (
                correlationData.columns?.length >= 2 ? (
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Column</th>
                          {correlationData.columns.map((col) => (
                            <th key={col}>{col}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {correlationData.columns.map((rowCol, idx) => (
                          <tr key={rowCol}>
                            <td>
                              <strong>{rowCol}</strong>
                            </td>
                            {correlationData.columns.map((col) => {
                              const val = correlationData.matrix?.[idx]?.[col] ?? 0
                              return (
                                <td
                                  key={col}
                                  className={Math.abs(val) >= 0.7 ? 'cm-diag' : ''}
                                >
                                  {Number(val).toFixed(3)}
                                </td>
                              )
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="empty-copy">
                    At least two numerical columns are required to compute a correlation matrix.
                  </p>
                )
              )}

              {analysisTab === 'distribution' && distributionData && (
                Object.keys(distributionData.distributions || {}).length > 0 ? (
                  <div className="stack-md">
                    <div className="form-row-2">
                      <label>
                        <span>Numerical column</span>
                        <select
                          value={selectedDistCol}
                          onChange={(e) => setSelectedDistCol(e.target.value)}
                        >
                          {Object.keys(distributionData.distributions).map((col) => (
                            <option value={col} key={col}>
                              {col}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        <span>Histogram bins (2–100)</span>
                        <input
                          type="number"
                          min="2"
                          max="100"
                          value={bins}
                          onChange={(e) => refreshDistribution(Number(e.target.value) || 10)}
                        />
                      </label>
                    </div>
                    <div className="chart-box">
                      <ResponsiveContainer width="100%" height={220}>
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
                          <Bar dataKey="count" fill="#5da8ff" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                ) : (
                  <p className="empty-copy">No numerical columns available for distribution bins.</p>
                )
              )}

              {analysisTab === 'outliers' && outliersData && (
                Object.keys(outliersData.outliers || {}).length > 0 ? (
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Column</th>
                          <th>Method</th>
                          <th>Lower bound</th>
                          <th>Upper bound</th>
                          <th>Outlier count</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.entries(outliersData.outliers).map(([col, info]) => (
                          <tr key={col}>
                            <td>{col}</td>
                            <td>{(info.method || 'iqr').toUpperCase()}</td>
                            <td>{formatStat(info.lower_bound)}</td>
                            <td>{formatStat(info.upper_bound)}</td>
                            <td>
                              <strong>{info.count ?? 0}</strong>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="empty-copy">No numerical columns available for outlier analysis.</p>
                )
              )}
            </>
          )}
        </section>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete dataset?"
        description={`This will permanently remove "${deleteTarget?.original_filename}" and its private storage artifact.`}
        confirmLabel="Delete dataset"
        danger
        busy={Boolean(busyAction)}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
