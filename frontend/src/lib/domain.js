export const DEFAULT_MAX_UPLOAD_MB = 25

export function getMaxUploadSizeMb() {
  if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_MAX_UPLOAD_SIZE_MB) {
    const parsed = Number(import.meta.env.VITE_MAX_UPLOAD_SIZE_MB)
    if (Number.isFinite(parsed) && parsed > 0) return parsed
  }
  return DEFAULT_MAX_UPLOAD_MB
}

export const ALLOWED_CSV_MIME_TYPES = new Set([
  'text/csv',
  'application/vnd.ms-excel',
  'text/plain',
  '',
])

/**
 * Validate a CSV file client-side before sending FormData to FastAPI.
 */
export function validateCsvFileClient(file, maxMb = getMaxUploadSizeMb()) {
  if (!file) return 'Please choose a CSV file first.'
  const name = (file.name || '').toLowerCase()
  if (!name.endsWith('.csv')) {
    return 'Only .csv files are supported.'
  }
  if (file.type && !ALLOWED_CSV_MIME_TYPES.has(file.type)) {
    return `Unsupported file type (${file.type}). Expected a CSV file.`
  }
  if (file.size <= 0) {
    return 'The selected file is empty.'
  }
  const maxBytes = maxMb * 1024 * 1024
  if (file.size > maxBytes) {
    return `File exceeds the ${maxMb} MB maximum upload limit.`
  }
  return null
}

export function formatBytes(bytes) {
  if (bytes === null || bytes === undefined || Number.isNaN(Number(bytes))) return '—'
  const num = Number(bytes)
  if (num < 1024) return `${num} B`
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`
  return `${(num / (1024 * 1024)).toFixed(2)} MB`
}

export const MISSING_STRATEGIES = [
  { value: 'leave', label: 'Leave unchanged' },
  { value: 'drop', label: 'Drop rows with missing values' },
  { value: 'mean', label: 'Impute numeric columns with mean' },
  { value: 'median', label: 'Impute numeric columns with median' },
  { value: 'mode', label: 'Impute columns with mode' },
]

const VALID_MISSING_STRATEGY_SET = new Set(MISSING_STRATEGIES.map((item) => item.value))

/**
 * Build and validate the request payload for POST /api/v1/processing/process.
 */
export function buildProcessPayload({
  dataset_id,
  missing_strategy = 'leave',
  remove_duplicates = false,
  convert_numeric = [],
}) {
  if (!dataset_id) {
    throw new Error('Select a dataset before processing.')
  }
  if (!VALID_MISSING_STRATEGY_SET.has(missing_strategy)) {
    throw new Error('Select a valid missing-value strategy.')
  }
  return {
    dataset_id,
    missing_strategy,
    remove_duplicates: Boolean(remove_duplicates),
    convert_numeric: Array.isArray(convert_numeric) ? convert_numeric : [],
  }
}

export const VISUALIZATION_CHART_TYPES = [
  { value: 'bar', label: 'Bar chart' },
  { value: 'line', label: 'Line chart' },
  { value: 'pie', label: 'Pie chart' },
  { value: 'histogram', label: 'Histogram' },
  { value: 'scatter', label: 'Scatter plot' },
  { value: 'correlation_heatmap', label: 'Correlation heatmap' },
  { value: 'confusion_matrix', label: 'Confusion matrix' },
  { value: 'feature_importance', label: 'Feature importance' },
  { value: 'actual_vs_predicted', label: 'Actual vs predicted' },
]

/**
 * Validate profile update fields matching PATCH /api/v1/profiles/me.
 */
export function validateProfileUpdate({ full_name, avatar_url }) {
  const payload = {}
  if (full_name !== undefined) {
    const trimmed = String(full_name).trim()
    if (trimmed.length > 120) {
      throw new Error('Full name must be 120 characters or fewer.')
    }
    payload.full_name = trimmed
  }
  if (avatar_url !== undefined) {
    const trimmed = String(avatar_url).trim()
    if (trimmed.length > 2048) {
      throw new Error('Avatar URL must be 2048 characters or fewer.')
    }
    if (trimmed !== '') {
      let parsed
      try {
        parsed = new URL(trimmed)
      } catch {
        throw new Error('Avatar URL must be a valid HTTPS URL.')
      }
      if (parsed.protocol !== 'https:' || !parsed.host) {
        throw new Error('Avatar URL must use HTTPS.')
      }
    }
    payload.avatar_url = trimmed
  }
  if (Object.keys(payload).length === 0) {
    throw new Error('Provide at least one profile field to update.')
  }
  return payload
}

export const ALGORITHMS_BY_PROBLEM = {
  regression: [
    { value: 'linear', label: 'Linear Regression' },
    { value: 'ridge', label: 'Ridge Regression' },
    { value: 'lasso', label: 'Lasso Regression' },
    { value: 'decision_tree', label: 'Decision Tree Regressor' },
    { value: 'random_forest', label: 'Random Forest Regressor' },
  ],
  classification: [
    { value: 'logistic', label: 'Logistic Regression' },
    { value: 'decision_tree', label: 'Decision Tree Classifier' },
    { value: 'random_forest', label: 'Random Forest Classifier' },
    { value: 'svm', label: 'Support Vector Machine (SVM)' },
    { value: 'knn', label: 'K-Nearest Neighbors (KNN)' },
  ],
  clustering: [{ value: 'kmeans', label: 'K-Means Clustering' }],
}

/**
 * Validate ML training request parameters against backend rules before submission.
 */
export function validateTrainingConfig(config, columnMeta = null) {
  if (!config.dataset_id) return 'Please select a dataset.'
  if (!config.name?.trim()) return 'Please provide a model name.'
  if (!Array.isArray(config.features) || config.features.length === 0) {
    return 'Select at least one input feature.'
  }

  if (config.problem_type === 'clustering') {
    const clusters = Number(config.clusters)
    if (!Number.isInteger(clusters) || clusters < 2) {
      return 'Cluster count must be an integer of at least 2.'
    }
    if (columnMeta?.categorical_columns?.length) {
      const nonNumeric = config.features.filter((f) => columnMeta.categorical_columns.includes(f))
      if (nonNumeric.length > 0) {
        return `K-Means clustering requires only numerical columns. Remove: ${nonNumeric.join(', ')}`
      }
    }
    return null
  }

  if (!config.target) return 'Please select a target column.'
  if (config.features.includes(config.target)) {
    return 'Target column cannot also be selected as an input feature (target leakage).'
  }
  const testSize = Number(config.test_size)
  if (!Number.isFinite(testSize) || testSize < 0.05 || testSize >= 0.5) {
    return 'Test split must be between 0.05 and less than 0.50.'
  }
  return null
}

/**
 * Coerce and validate prediction input rows against model feature schema.
 */
export function buildPredictionRows({ mode, featureNames, numericalFeatures = [], formRows = [], jsonText = '' }) {
  if (!featureNames.length) {
    throw new Error('Selected model has no feature schema.')
  }

  const numericSet = new Set(numericalFeatures)

  if (mode === 'json') {
    let parsed
    try {
      parsed = JSON.parse(jsonText)
    } catch {
      throw new Error('Prediction JSON is invalid. Provide a JSON object or array of row objects.')
    }
    const rows = Array.isArray(parsed) ? parsed : [parsed]
    if (rows.length === 0) {
      throw new Error('Provide at least one input row.')
    }
    if (rows.length > 1000) {
      throw new Error('Maximum 1,000 rows per prediction request.')
    }
    return rows.map((row, index) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        throw new Error(`Row ${index + 1} must be a JSON object.`)
      }
      const missing = featureNames.filter((name) => row[name] === undefined || row[name] === '')
      if (missing.length > 0) {
        throw new Error(`Row ${index + 1} is missing required features: ${missing.join(', ')}`)
      }
      const normalized = {}
      for (const name of featureNames) {
        const rawVal = row[name]
        if (numericSet.has(name)) {
          const num = Number(rawVal)
          if (!Number.isFinite(num)) {
            throw new Error(`Row ${index + 1}: feature "${name}" must be numeric.`)
          }
          normalized[name] = num
        } else {
          normalized[name] = rawVal
        }
      }
      return normalized
    })
  }

  if (formRows.length === 0) {
    throw new Error('Add at least one input row.')
  }
  if (formRows.length > 1000) {
    throw new Error('Maximum 1,000 rows per prediction request.')
  }

  return formRows.map((row, index) => {
    const normalized = {}
    for (const name of featureNames) {
      const rawVal = row?.[name]
      if (rawVal === undefined || rawVal === null || String(rawVal).trim() === '') {
        throw new Error(`Row ${index + 1}: "${name}" is required.`)
      }
      if (numericSet.has(name)) {
        const num = Number(rawVal)
        if (!Number.isFinite(num)) {
          throw new Error(`Row ${index + 1}: "${name}" must be a valid number.`)
        }
        normalized[name] = num
      } else {
        normalized[name] = String(rawVal)
      }
    }
    return normalized
  })
}

export function resolveRoleLabel(role) {
  if (role === 'main_admin') return 'Main Admin'
  if (role === 'admin') return 'Admin'
  if (role === 'user') return 'User'
  return 'Standard'
}

export function isAdminRole(role) {
  return role === 'admin' || role === 'main_admin'
}

export function buildDatasetSizeChartData(datasets = []) {
  return datasets.slice(0, 8).map((item) => ({
    name: (item.name || item.original_filename || 'Dataset').slice(0, 18),
    rows: Number(item.row_count || 0),
    columns: Number(item.column_count || 0),
  }))
}

export function buildModelBreakdownData(models = []) {
  const counts = new Map()
  for (const model of models) {
    const key = model.problem_type || 'unknown'
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  return Array.from(counts.entries()).map(([name, count]) => ({ name, count }))
}

export function buildAlgorithmBreakdownData(models = []) {
  const counts = new Map()
  for (const model of models) {
    const key = model.algorithm || 'unknown'
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  return Array.from(counts.entries()).map(([algorithm, count]) => ({ algorithm, count }))
}

export function buildPredictionHistoryChartData(predictions = []) {
  return predictions
    .slice(0, 10)
    .reverse()
    .map((item, idx) => ({
      run: `#${idx + 1}`,
      rows: Array.isArray(item.predictions?.values) ? item.predictions.values.length : 0,
      date: item.created_at ? new Date(item.created_at).toLocaleDateString() : '',
    }))
}

export function buildSupervisedMetricsChartData(problemType, metrics) {
  if (!metrics) return []
  if (problemType === 'regression') {
    return ['mae', 'mse', 'rmse', 'r2']
      .filter((key) => typeof metrics[key] === 'number')
      .map((key) => ({ metric: key.toUpperCase(), value: Number(metrics[key].toFixed(4)) }))
  }
  if (problemType === 'classification') {
    return ['accuracy', 'precision', 'recall', 'f1']
      .filter((key) => typeof metrics[key] === 'number')
      .map((key) => ({
        metric: key.charAt(0).toUpperCase() + key.slice(1),
        value: Number((metrics[key] * 100).toFixed(2)),
      }))
  }
  return []
}

export function buildHistogramChartData(entry) {
  if (!entry || !Array.isArray(entry.counts) || !Array.isArray(entry.edges)) {
    return []
  }
  return entry.counts.map((count, idx) => {
    const start = entry.edges[idx]
    const end = entry.edges[idx + 1]
    const label =
      typeof start === 'number' && typeof end === 'number'
        ? `${start.toFixed(1)}–${end.toFixed(1)}`
        : `Bin ${idx + 1}`
    return { bin: label, count: Number(count || 0) }
  })
}

export function supportsFeatureImportance(model) {
  return Boolean(
    model && (model.problem_type === 'regression' || model.problem_type === 'classification'),
  )
}

export function supportsActualVsPredicted(model) {
  return Boolean(model && model.problem_type === 'regression')
}

export function buildFeatureImportanceChartData(items = []) {
  if (!Array.isArray(items)) return []
  return items
    .filter((item) => item && typeof item.feature === 'string' && typeof item.importance === 'number')
    .map((item) => ({
      feature: item.feature,
      importance: Number(item.importance.toFixed(4)),
      std: typeof item.std === 'number' ? Number(item.std.toFixed(4)) : 0,
    }))
}

export function buildActualVsPredictedChartData(items = []) {
  if (!Array.isArray(items)) return []
  return items
    .filter(
      (item) =>
        item &&
        typeof item.actual === 'number' &&
        Number.isFinite(item.actual) &&
        typeof item.predicted === 'number' &&
        Number.isFinite(item.predicted),
    )
    .map((item, idx) => ({
      index: idx + 1,
      actual: Number(item.actual.toFixed(4)),
      predicted: Number(item.predicted.toFixed(4)),
    }))
}

/**
 * Determine the exact UI state for model evaluation charts without showing unsupported models as empty charts.
 */
export function resolveEvaluationChartState({ supported, loading, error, data }) {
  if (!supported) return 'unsupported'
  if (loading) return 'loading'
  if (error) return 'error'
  const items = data?.items
  if (!Array.isArray(items) || items.length === 0) return 'empty'
  return 'ready'
}
