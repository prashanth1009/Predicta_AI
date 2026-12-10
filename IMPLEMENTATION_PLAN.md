# Predicta AI Implementation Plan

## 1. Objective

Build **Predicta AI – Advanced Data Prediction & Analytics Platform** as a secure,
modular web application. This plan assigns implementation ownership to the backend
agent and defines stable integration contracts for a separate frontend agent.

The backend agent owns:

- FastAPI application and API routes
- Supabase authentication verification
- PostgreSQL schema and migrations
- Row Level Security
- Private dataset and report Storage
- Dataset processing
- Machine learning training and prediction
- Background jobs
- Reports and visualization data
- Administrative authorization
- API tests and deployment configuration

The frontend agent owns:

- React/Vite interface
- Supabase browser authentication
- Protected client-side routes
- API integration
- Loading, error, and empty states
- Charts and report presentation
- Responsive layout and accessibility

The frontend must not own authorization decisions or contain service-role credentials.

## 2. Implementation Sequence

Backend work must proceed in this order:

1. Environment and application foundation
2. Supabase database schema and migrations
3. Authentication and authorization
4. Dataset management
5. Processing and statistical analysis
6. Machine learning training and evaluation
7. Prediction history
8. Visualizations and reports
9. Dashboard data and realtime events
10. Administrative operations
11. Security hardening and testing
12. Deployment preparation

Frontend development may begin only after the relevant API contracts and migration
are available. Contract changes require explicit backend and frontend updates.

## 3. Current Implementation Baseline

The repository already contains a FastAPI foundation, initial CSV validation,
Supabase authentication verification, a PostgreSQL migration, an initial ML service,
and a React/Vite scaffold.

Backend files to extend rather than replace:

- `app/main.py`
- `app/config.py`
- `app/auth.py`
- `app/database.py`
- `app/routes/datasets.py`
- `app/routes/ml.py`
- `app/routes/admin.py`
- `app/routes/reports.py`
- `app/services/datasets.py`
- `app/services/ml.py`
- `supabase/migrations/202612100001_initial_schema.sql`

## 4. System Architecture

```text
React/Vite Frontend
        |
        | Supabase Auth and bearer access token
        v
FastAPI REST API
        |
        +--> Supabase Auth user verification
        +--> PostgreSQL using Supabase client
        +--> Private Supabase Storage
        +--> Pandas/NumPy/SciPy processing
        +--> Scikit-learn training and prediction
        +--> Background job runner
        |
        v
Supabase PostgreSQL, Storage, Realtime, and RLS
```

The React application communicates with:

- Supabase directly for browser authentication and Realtime subscriptions
- FastAPI for sensitive operations and all ML processing
- Supabase Storage only through signed URLs issued by FastAPI

The browser must use only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
The service-role key remains in server environment variables only.

## 5. Backend Module Structure

```text
app/
  auth.py
  config.py
  database.py
  main.py
  routes/
    health.py
    profiles.py
    datasets.py
    processing.py
    ml.py
    predictions.py
    visualizations.py
    reports.py
    dashboard.py
    notifications.py
    admin.py
  services/
    datasets.py
    processing.py
    ml.py
    predictions.py
    visualizations.py
    reports.py
    dashboard.py
  schemas/
    datasets.py
    jobs.py
    ml.py
    predictions.py
    reports.py
    admin.py
  jobs/
    worker.py
supabase/
  migrations/
tests/
  test_auth.py
  test_datasets.py
  test_processing.py
  test_ml.py
  test_predictions.py
  test_admin.py
```

## 6. Database Deliverables

Implement the normalized Supabase PostgreSQL schema and migrations.

| Table | Purpose |
|---|---|
| `profiles` | Public-safe user profile fields |
| `user_roles` | User, Admin, and Main Admin role assignments |
| `account_status` | Active/suspended account state |
| `datasets` | Dataset ownership and storage metadata |
| `dataset_columns` | Column name, type, missing and uniqueness metadata |
| `analysis_jobs` | Cleaning, analysis, and report job state |
| `machine_learning_models` | Owner, algorithm, artifact and feature metadata |
| `model_training_runs` | Metrics, parameters and training status |
| `prediction_results` | Prediction input and authorized results |
| `visualizations` | Saved chart configuration |
| `reports` | Generated report metadata and Storage paths |
| `notifications` | Per-user notifications |
| `audit_logs` | Administrative and security audit trail |
| `application_settings` | Restricted platform configuration |

Required database work:

- Add UUID primary keys and foreign keys
- Add ownership and cascade behavior
- Add status constraints and JSON schema validation where appropriate
- Add indexes for owner, status, creation time and foreign keys
- Prevent role changes through public client policies
- Add RLS policies for every user-owned table
- Restrict administrative tables to authorized roles
- Use private Supabase Storage buckets
- Store only metadata in PostgreSQL
- Store dataset, model and report artifacts in private Storage
- Add a profile/role/status trigger for new Supabase Auth users
- Add Realtime publication only for relevant owner-visible changes

Storage paths must follow:

```text
predicta-datasets/{owner_id}/{dataset_id}/{safe_filename}
predicta-models/{owner_id}/{model_id}/model.joblib
predicta-reports/{owner_id}/{report_id}/{safe_filename}
```

No browser-supplied path is trusted. The backend creates and validates every path.

## 7. Authentication and Authorization

### Authentication flow

1. Supabase browser client signs up or signs in.
2. Browser sends the Supabase access token as a Bearer token.
3. FastAPI verifies the token through Supabase Auth.
4. FastAPI loads account status and role from the server or database.
5. FastAPI enforces route authorization.
6. Supabase RLS provides a database-level safety boundary.

The backend must verify every protected operation. Frontend route protection is not
authorization.

### Roles

| Capability | User | Admin | Main Admin |
|---|---:|---:|---:|
| Own datasets/models/predictions | Yes | Yes | Yes |
| View own profile | Yes | Yes | Yes |
| View admin dashboard | No | Yes | Yes |
| Suspend/reactivate user | No | Yes | Yes |
| Modify ordinary admin role | No | No | Yes |
| Modify Main Admin role | No | No | No |

Main Admin provisioning must remain server-side and protected. The bootstrap flow
must verify the authenticated email and reject the operation if any administrator
configuration already exists.

## 8. Dataset Management

### Backend endpoints

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/v1/datasets/upload` | Upload and register a CSV |
| `POST` | `/api/v1/datasets/validate` | Validate without persisting |
| `GET` | `/api/v1/datasets` | Paginated owner dataset list |
| `GET` | `/api/v1/datasets/{dataset_id}/preview` | Authorized preview |
| `GET` | `/api/v1/datasets/{dataset_id}/download` | Short-lived signed download URL |
| `DELETE` | `/api/v1/datasets/{dataset_id}` | Soft delete and remove owned artifact |

Dataset validation requirements:

- CSV-only in the initial version
- UTF-8 decoding
- Maximum configured file size
- Exact extension and MIME validation
- Null-byte and binary-content rejection
- CSV dialect validation
- Header and duplicate-header checks
- Empty-row and empty-column checks
- Pandas parsing without code execution
- Row and column limits

For every CSV, persist or return:

- Filename
- Size
- Row count
- Column count
- Duplicate row count
- Missing-value count
- Numerical columns
- Categorical columns
- First ten preview rows

Uploaded content is preserved unchanged. Cleaning and preprocessing create separate
processed artifacts and job metadata.

## 9. Processing and Statistical Analysis

Add these backend endpoints:

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/v1/datasets/{dataset_id}/process` | Start or complete processing |
| `GET` | `/api/v1/datasets/{dataset_id}/statistics` | Descriptive statistics |
| `GET` | `/api/v1/datasets/{dataset_id}/correlation` | Correlation matrix |
| `GET` | `/api/v1/datasets/{dataset_id}/distribution` | Distribution summaries |
| `GET` | `/api/v1/datasets/{dataset_id}/outliers` | Outlier analysis |

Processing options must be explicit and auditable:

- Missing-value strategy: leave, drop, mean, median, mode or constant
- Duplicate handling: keep or remove
- Data type conversion
- Feature selection
- Scaling
- Encoding
- Outlier handling

Before/after metadata must record the strategy, dropped or changed row counts,
columns changed and processing timestamp.

## 10. Machine Learning

Supported algorithms:

Regression:

- Linear Regression
- Ridge Regression
- Lasso Regression
- Decision Tree Regressor
- Random Forest Regressor

Classification:

- Logistic Regression
- Decision Tree Classifier
- Random Forest Classifier
- Support Vector Machine
- K-Nearest Neighbors

Clustering:

- K-Means

### Training endpoint

`POST /api/v1/ml/train`

The request must contain:

- Dataset ID
- Model name
- Problem type
- Algorithm
- Input features
- Optional target column
- Train/test configuration
- Preprocessing configuration
- Reproducible random state

Training must:

- Use only the requesting user's dataset
- Reject target leakage
- Use separate train/test data
- Apply preprocessing inside a pipeline
- Prevent fitting preprocessing on test data
- Use appropriate stratification
- Return metrics and limitations
- Save artifact and metadata atomically
- Create a completed or failed training run

Evaluation:

- Regression: MAE, MSE, RMSE, R-squared
- Classification: accuracy, precision, recall, F1, confusion matrix
- Clustering: silhouette score where applicable

Clustering input will be numerical initially. Categorical clustering support is not
part of the first implementation.

### Prediction endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/ml/models` | Owner model list |
| `POST` | `/api/v1/ml/predict` | Generate predictions |
| `GET` | `/api/v1/ml/predictions` | Owner prediction history |

Prediction input must match the stored feature schema, training types and feature
order. Unknown fields must be rejected or explicitly ignored only as configured.

## 11. Background Jobs

Training and large processing work must not block an HTTP worker indefinitely.

Add a durable `analysis_jobs` workflow:

- `POST` creates a job
- Worker moves it to `running`
- Worker updates `completed` or `failed`
- Retry handling records attempt count and error
- Frontend receives status through polling or Supabase Realtime

Initial implementation may use FastAPI's task system for short jobs, but production
must use a durable worker queue before deploying for large datasets.

Job cancellation must stop or safely invalidate the result. Artifacts must not be
published unless validation succeeds.

## 12. Visualization and Reports

### Visualization data endpoints

Use backend-generated JSON suitable for React chart libraries:

- Bar
- Line
- Pie
- Histogram
- Scatter
- Correlation heatmap
- Confusion matrix
- Feature importance
- Actual versus predicted

Endpoints must accept dataset or model IDs and authorize ownership before returning
data.

### Report endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/reports` | Owner report list |
| `POST` | `/api/v1/reports` | Create report job |
| `GET` | `/api/v1/reports/{report_id}` | Report status and metadata |
| `GET` | `/api/v1/reports/{report_id}/download` | Signed report download |

Reports contain data-derived summaries and training metrics only. They must not
contain fabricated values.

## 13. Dashboard Contract

`GET /api/v1/dashboard`

The response must derive every value from live Supabase data:

- Uploaded dataset count
- Completed analysis count
- Trained model count
- Prediction count
- Recent datasets
- Recent models
- Recent predictions
- Recent reports
- Notifications
- Recent account activity

No frontend-only placeholder or hardcoded production count is allowed.

## 14. Administrative API

| Method | Path | Role |
|---|---|---|
| `GET` | `/api/v1/admin/users` | Admin/Main Admin |
| `POST` | `/api/v1/admin/suspend` | Admin/Main Admin |
| `POST` | `/api/v1/admin/reactivate` | Admin/Main Admin |
| `POST` | `/api/v1/admin/roles` | Main Admin |
| `GET` | `/api/v1/admin/jobs` | Admin/Main Admin |
| `GET` | `/api/v1/admin/audit-logs` | Admin/Main Admin |
| `GET` | `/api/v1/admin/statistics` | Admin/Main Admin |

Every administrative mutation must:

- Reverify the current token
- Recheck account status
- Recheck role server-side
- Write an immutable audit record
- Never allow the frontend to supply role trust
- Never allow ordinary admins to modify Main Admin privileges

## 15. API Response and Error Convention

Use consistent HTTP status codes and JSON errors:

```json
{
  "detail": "Human-readable error",
  "code": "OPTIONAL_MACHINE_READABLE_CODE"
}
```

Use:

- `400` for invalid request content
- `401` for missing or invalid authentication
- `403` for authenticated but forbidden operations
- `404` for inaccessible or nonexistent resources
- `409` for conflicting state
- `422` for Pydantic validation failures
- `429` for rate limits
- `503` for unavailable dependencies

Do not expose SQL details, Storage keys, stack traces or service-role configuration.

## 16. Frontend Synchronization Contracts

Before frontend integration, the backend must publish:

- FastAPI OpenAPI schema
- Dataset response shape
- Pagination response shape
- ML training response shape
- ML prediction response shape
- Dashboard response shape
- Error response conventions
- Environment variable names

Suggested frontend environment variables:

```text
VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY
VITE_API_URL
```

The frontend agent must use these conventions:

- Send `Authorization: Bearer <Supabase access token>`
- Send multipart files using `FormData`
- Send JSON requests with `Content-Type: application/json`
- Treat every API item as potentially missing or unauthorized
- Implement loading and error states
- Use no fake metric values
- Use OpenAPI types as documentation, not frontend role authorization
- Clean up Realtime subscriptions
- Refresh owner-owned data after mutations
- Hide admin navigation for ordinary users only as UX, while backend remains enforced

Frontend and backend contract changes must be recorded in the plan or API changelog
before implementation.

## 17. Security Plan

Required controls:

- Supabase token verification on every protected FastAPI route
- RLS on every user-owned table
- Private Storage with signed URLs
- Server-side role verification
- Account suspension enforcement
- Filename sanitization
- Path-traversal prevention
- CSV size and format limits
- No uploaded code execution
- SQL injection protection by Supabase parameterized operations
- XSS-safe React rendering
- CSRF considerations for cookie-based operations
- Rate limiting for auth and expensive endpoints
- No secrets in frontend or committed source
- Audit logs for privileged actions
- Least-privilege service account use
- Dependency and migration review

## 18. Testing Plan

Backend tests must cover:

### Authentication

- Valid token
- Missing token
- Expired token
- Suspended account
- Invalid role
- Privilege escalation attempts

### Datasets

- Valid and malformed CSV
- Wrong extension and MIME
- Oversized files
- Binary content
- Ownership isolation
- Preview and signed download
- Unauthorized delete
- Duplicate detection

### Processing

- Missing-value handling
- Duplicate handling
- Numeric conversion
- Correlation and distribution
- Outlier handling
- Processed artifact isolation

### Machine learning

- All regression algorithms
- All classification algorithms
- K-Means
- Invalid target/features
- Target leakage rejection
- Data leakage prevention
- Metric correctness
- Invalid prediction schema
- Owner model isolation

### Administration

- Ordinary user access denial
- Ordinary admin access denial to role changes
- Main Admin role protection
- Suspension/reactivation audit logs

### Security

- Cross-owner object access
- Cross-owner model access
- Cross-owner prediction access
- Forged ID/routing
- Invalid Storage paths
- SQL and JSON payload abuse
- RLS policy verification

## 19. Performance and Scalability

- Paginate every list endpoint
- Limit preview and prediction rows
- Stream large uploads and downloads where supported
- Limit in-memory DataFrames
- Use job queues for long operations
- Index owner/status/date columns
- Cache only derived, authorized data
- Add explicit upload and processing limits
- Clean Realtime subscriptions
- Store artifacts in private Storage rather than database byte columns
- Add retries with bounded attempts

## 20. Backend Delivery Phases

### Phase A: Backend foundation

- Finalize configuration
- Finalize Pydantic schemas
- Verify OpenAPI startup
- Add global exception handling
- Add CORS allowlist

Exit criteria:

- API starts with environment validation
- Health and protected routes run
- OpenAPI is available

### Phase B: Database foundation

- Apply initial migration
- Add missing migrations
- Add triggers and RLS
- Add Storage policies
- Add profile/role bootstrap

Exit criteria:

- Supabase migration applies cleanly
- Cross-user database access fails
- Storage access requires ownership

### Phase C: Authentication

- Complete profile creation
- Complete suspended-account enforcement
- Complete role guards
- Complete Main Admin bootstrap
- Complete audit logging

Exit criteria:

- Public registration cannot grant admin
- Ordinary admins cannot modify protected roles
- Suspended users cannot use protected APIs

### Phase D: Dataset processing

- Complete Storage upload metadata
- Complete preview/download/delete
- Complete statistics and processing
- Complete processed dataset persistence

Exit criteria:

- Original data remains unchanged
- Processed data is separate
- Cross-owner operations return not found

### Phase E: ML and prediction

- Complete algorithm coverage
- Complete preprocessing pipelines
- Complete training runs
- Complete model artifact Storage
- Complete prediction schema validation
- Complete prediction history

Exit criteria:

- Training is reproducible
- Preprocessing is fitted without leakage
- Metrics correspond to held-out or explicit evaluation data
- Unauthorized models cannot be loaded

### Phase F: Dashboard and reports

- Complete dashboard aggregate endpoint
- Complete visualization data endpoints
- Complete report job and export
- Complete notifications
- Complete Realtime events

Exit criteria:

- Dashboard contains only live values
- Reports contain source-derived data
- Signed reports expire

### Phase G: Hardening and deployment

- Complete rate limiting
- Complete logging
- Complete failed-job handling
- Complete test suite
- Complete deployment configuration
- Complete environment documentation

Exit criteria:

- Tests pass
- Frontend build succeeds
- Backend API starts successfully
- Database migrations apply in a clean project
- No secrets are committed

## 21. Deployment Plan

### Backend

- Build a Docker image or platform deployment package
- Use server environment secrets
- Configure Supabase URL and keys
- Configure database URL only if required
- Configure CORS for the deployed frontend origin
- Run migrations before application traffic
- Add `/api/v1/health` monitoring
- Run migrations and smoke tests as deployment gates

### Supabase

- Configure Auth email verification
- Configure password reset redirect URLs
- Apply migrations
- Configure private Storage buckets
- Configure RLS and Realtime
- Restrict service-role key use to server processes

### Frontend handoff

The frontend agent should wait for the backend completion gates in each phase.
It may implement screens independently only while preserving this API contract.
No frontend implementation should depend on database service-role access.

## 22. Backend Implementation Status

The following implementation status is synchronized with the repository:

- FastAPI foundation and OpenAPI: implemented
- Supabase schema and private Storage migration: implemented
- Bearer token verification: implemented
- Account status and role guards: implemented
- Owner-scoped CSV validation and CRUD: implemented
- Processing, statistics, correlation, distribution and IQR outliers: implemented
- Regression, classification and K-Means training: implemented
- Model and prediction persistence: implemented
- Dashboard aggregates: implemented
- Notification and profile activity endpoints: implemented
- Job listing and cancellation: implemented
- Report metadata and download contract: implemented
- Admin users, role, suspension, audit and statistics: implemented
- Remaining deployment work: configure real Supabase project secrets, apply migrations,
  configure Auth redirect URLs, and run an integrated Supabase test project
  - Integration update: migrations `202612100001_initial_schema` and
    `202612100002_api_grants` are applied to the linked Supabase project

Frontend agents must consume the OpenAPI routes listed at `/openapi.json`.

## 23. Definition of Done

The backend implementation is complete only when:

- Every requested module has working API endpoints
- Supabase schema and RLS are deployed
- Authentication and authorization are server enforced
- All dataset operations preserve user isolation
- ML training and prediction use actual data
- Metrics and limitations are reported accurately
- Reports and visualizations come from actual records
- Jobs handle success and failure safely
- Tests cover security and core functionality
- OpenAPI contracts match frontend integration
- No dummy production data or fake dashboard statistics remain
- Secrets are absent from the repository
