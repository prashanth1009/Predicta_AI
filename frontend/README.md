# Predicta AI Frontend

React + Vite single-page application for **Predicta AI – Advanced Data Prediction & Analytics Platform**.

## Security Boundaries

- Browser authentication uses **only** `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
- Never place `SUPABASE_SERVICE_ROLE_KEY` or private storage credentials in `frontend/.env` or client code.
- All protected data, ML training, predictions, dataset/report signed downloads, and administrative actions are sent to FastAPI (`VITE_API_URL`) with `Authorization: Bearer <access_token>`.
- Role-based navigation hiding in the UI is a UX convenience only; FastAPI and PostgreSQL RLS enforce all authorization.

## Setup

```powershell
Set-Location frontend
npm install
Copy-Item .env.example .env
```

Edit `frontend/.env` with your Supabase project URL, public anon key, and FastAPI base URL.

## Scripts

- `npm run dev` — Start Vite development server (`http://localhost:5173`)
- `npm run build` — Build production bundle in `dist/`
- `npm run preview` — Preview production build locally
- `npm run lint` — Run `oxlint` static checks
- `npm test` — Run frontend unit/contract tests with `node --test`

## Integrated Workspaces

- **Auth (`/auth`)**: Sign in, sign up, email verification resend, password reset request, and recovery password update via Supabase Auth.
- **Dashboard (`/dashboard`)**: Live aggregates (`GET /api/v1/dashboard`), recent datasets/models/predictions/reports, Recharts visualizations, notification feed (`GET /api/v1/notifications`, `POST /api/v1/notifications/{id}/read`), and cleaned-up Realtime listeners.
- **Datasets & Statistical Analysis (`/datasets`)**: CSV pre-upload validation (`POST /api/v1/datasets/validate`), upload (`POST /api/v1/datasets/upload`), paginated listing (`GET /api/v1/datasets` with optional `include_processed=true` and `total`), preview, signed download, deletion, dataset processing (`POST /api/v1/processing/process`), and descriptive statistics, correlation matrix, distribution histograms, and IQR outlier analysis.
- **ML Workspace (`/models`)**: Regression, classification, and clustering training (`POST /api/v1/ml/train`), evaluation metrics, confusion matrix grid, limitations disclosure, historical training runs (`GET /api/v1/ml/models/{id}/runs`), and model deletion (`DELETE /api/v1/ml/models/{id}`).
- **Predictions (`/predictions`)**: Dynamic schema-aware form + JSON batch prediction (`POST /api/v1/ml/predict`) and history (`GET /api/v1/ml/predictions`).
- **Visualizations & Reports (`/reports`)**: Live Recharts analytics, model evaluation charts (`GET /api/v1/ml/models/{id}/feature-importance`, `GET /api/v1/ml/models/{id}/actual-vs-predicted`), dataset distribution/correlation views, saved visualization CRUD (`GET/POST/DELETE /api/v1/visualizations`), report creation (`POST /api/v1/reports`), status polling (`GET /api/v1/reports/{id}`), and signed export downloads (`GET /api/v1/reports/{id}/download`).
- **Profile (`/profile`)**: Profile summary and edits (`GET/PATCH /api/v1/profiles/me`), activity/notifications (`GET /api/v1/profiles/activity`), Supabase password update, and server-verified initial Main Admin bootstrap (`POST /api/v1/admin/bootstrap-main-admin`).
- **Administration (`/admin`)**: Platform statistics (`GET /api/v1/admin/statistics`), filtered/paginated user management (`GET /api/v1/admin/users`), suspend/reactivate with audit reason, Main Admin role assignment (`POST /api/v1/admin/roles`), paginated analysis jobs (`GET /api/v1/admin/jobs`), and paginated audit logs (`GET /api/v1/admin/audit-logs`).
