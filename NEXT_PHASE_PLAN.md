# Predicta AI Next Phase Plan

## 1. Current State

### Frontend completed

- React/Vite application with protected routing
- Supabase signup, signin, signout, email verification, password reset and recovery
- Live authentication session handling
- Responsive sidebar and mobile navigation
- Dataset validation, upload, pagination, preview, signed download and deletion
- ML training UI for regression, classification and clustering
- Metrics, confusion matrix and model metadata display
- Prediction form/JSON input and prediction history
- Dataset/model/prediction/report charts
- Profile, password, and Main Admin bootstrap UI
- Administrator user list and suspend/reactivate/role mutation UI
- Error, loading, empty, suspended, unauthorized and forbidden states
- API and domain unit tests
- Production build and lint pass
- Remaining frontend tasks: integrate model charts, expose processed datasets, and
  paginate admin job/audit-log views; see Section 10

### Validation status

- Frontend unit tests: 13 passed
- Frontend production build: passed
- Frontend lint: passed
- Backend unit tests: 20 passed
- Supabase migrations 001-004: applied (003/004 confirmed by user)
- Supabase Storage buckets: 3 available
- Live API health passed in the previous deployment check; the new model chart
  endpoints have only been verified locally

## 2. Initial Contract Mismatches (Resolved)

### Profile contract

The frontend currently expects:

- `profile.full_name`
- `profile.avatar_url`
- `profile.role`
- `profile.status`

The current backend `GET /api/v1/profiles/me` returns only:

- `id`
- `email`

The backend must extend this endpoint and optionally add `PATCH /api/v1/profiles/me`.

### Admin user contract

The frontend expects each `/api/v1/admin/users` item to include:

- `id`
- `email`
- `full_name`
- `role`
- `status`
- `created_at`

The current response uses raw profile rows and does not include role/status.

### Dashboard integration

The backend exposes `GET /api/v1/dashboard`, but the frontend dashboard currently calls:

- `GET /api/v1/datasets`
- `GET /api/v1/ml/models`
- `GET /api/v1/ml/predictions`
- `GET /api/v1/reports`

It should switch to the dashboard aggregate endpoint while retaining resource-list requests
only for charts and recent data.

### Notification integration

Both backend and frontend have notification concepts, but the frontend does not currently
consume:

- `GET /api/v1/notifications`
- `POST /api/v1/notifications/{notification_id}/read`

### Initial placeholder audit

The original placeholders for dashboard data, notifications, processing,
visualization persistence, reports, model history/deletion, and admin monitoring
have since been integrated with their backend contracts. The remaining model
chart endpoints are implemented locally and are listed in the latest progress
section below.

## 3. Original Backend Contract Checklist

This checklist records the original integration contracts. Latest completion and
remaining-work status is in Sections 8-10.

### A. Profile contract

`GET /api/v1/profiles/me`

Response:

```json
{
  "id": "uuid",
  "email": "user@example.com",
  "full_name": "Optional name",
  "avatar_url": "Optional URL",
  "role": "user",
  "status": "active",
  "created_at": "timestamp",
  "updated_at": "timestamp"
}
```

`PATCH /api/v1/profiles/me`

Allowed fields:

- `full_name`
- `avatar_url`

Reject role, status, user ID and account timestamps as protected fields.

### B. Admin users contract

`GET /api/v1/admin/users`

Each item must include profile, role and account status. The response must support:

- Pagination
- Search
- Role filtering
- Account-status filtering
- Main Admin protection

The backend must join or retrieve:

- `profiles`
- `user_roles`
- `account_status`

The ordinary profile fields must never return private dataset or model data.

### C. Dashboard contract

Connect `GET /api/v1/dashboard` to the frontend.

Expected response:

```json
{
  "datasets": 0,
  "completed_analyses": 0,
  "trained_models": 0,
  "predictions": 0,
  "reports": 0,
  "recent_datasets": [],
  "recent_models": [],
  "recent_predictions": [],
  "recent_reports": [],
  "notifications": []
}
```

The frontend must not combine independent counts in a way that contradicts this endpoint.

### D. Notifications contract

Add frontend endpoints and UI for:

- Notification list
- Unread count
- Mark notification read
- Realtime updates

Do not expose other users' notifications.

### E. Processing contract

Expose processing and analysis routes through the frontend API module:

- `POST /api/v1/processing/process`
- `GET /api/v1/datasets/{dataset_id}/statistics`
- `GET /api/v1/datasets/{dataset_id}/correlation`
- `GET /api/v1/datasets/{dataset_id}/distribution`
- `GET /api/v1/datasets/{dataset_id}/outliers`

The frontend must provide:

- Missing-value strategy selection
- Duplicate removal selection
- Numeric conversion column selection
- Before/after processing summary
- Statistics and chart views
- Processed dataset reference

### F. Visualization contract

Implement and integrate:

- `GET /api/v1/visualizations`
- `POST /api/v1/visualizations`
- `DELETE /api/v1/visualizations/{visualization_id}`
- Chart data endpoints for correlation, histogram, scatter and feature importance

Use actual dataset/model data only.

### G. Report contract

Complete and integrate:

- `POST /api/v1/reports`
- `GET /api/v1/reports/{report_id}`
- `GET /api/v1/reports/{report_id}/download`

Report creation must create a durable job. The frontend must poll status or use Realtime.

### H. Model history contract

Implement:

- `GET /api/v1/ml/models/{model_id}/runs`
- `DELETE /api/v1/ml/models/{model_id}`

Delete must remove owned metadata and private model artifact only after authorization.

### I. Admin monitoring contract

Integrate:

- `GET /api/v1/admin/statistics`
- `GET /api/v1/admin/jobs`
- `GET /api/v1/admin/audit-logs`

All responses must remain admin/Main Admin restricted.

## 4. Original Frontend Integration Checklist

After backend contract changes:

1. Update `frontend/src/api/endpoints.js`
2. Update profile context and role handling
3. Replace dashboard placeholder aggregate card
4. Wire notification list and unread state
5. Extend datasets with processing controls
6. Add processing results and processed-dataset selection
7. Extend visualizations page with saved chart configurations
8. Add report creation, status and signed download
9. Add model training history and delete confirmation
10. Add admin statistics, job queue and audit log UI
11. Add Realtime listeners for notifications and jobs
12. Clean up all feature placeholders

## 5. Security Deliverables

Before live user testing:

- Verify all profile fields are ownership scoped
- Verify ordinary admins cannot modify Main Admin
- Verify main-admin bootstrap cannot run twice
- Verify RLS and API grants in production
- Verify signed Storage URLs expire
- Verify users cannot access cross-owner datasets/models/predictions
- Verify suspended users receive a `403` response
- Verify privileged mutations create audit records
- Verify profile updates cannot change role/status
- Verify uploaded artifacts are not executable or public

## 6. Testing Phase

Add frontend tests for:

- Profile role/status contract
- Dashboard aggregate contract
- Notification read state
- Processing form payload
- Visualization save/delete
- Report create/download
- Historical model run display
- Model delete confirmation
- Admin monitoring data
- Suspended user blocking

Add backend tests for:

- Profile updates
- Protected profile fields
- Admin user row enrichment
- Dashboard aggregates
- Notification ownership
- Processing ownership
- Report ownership and signed export
- Visualization ownership
- Model run history
- Model deletion
- RLS isolation

## 7. Deployment Gate

Do not mark the application complete until:

- Frontend and backend contract tests pass
- Supabase Auth redirects work locally and in production
- New migrations apply to a clean project
- RLS policy verification is automated
- Backend and frontend builds pass
- Live signup, verification, reset and logout pass
- Live upload, processing, training, prediction and report flows pass
- Admin role and suspension flows pass
- No dummy or hardcoded operational data remains
- No personal access, database or service-role secrets are in source control

## 8. Latest Backend Contract Progress

Completed after the initial audit:

- `GET /api/v1/profiles/me` now returns profile details, role and account status
- `PATCH /api/v1/profiles/me` updates only full name and HTTPS avatar URL
- `GET /api/v1/admin/users` now returns paginated profile rows enriched with role/status
- Added `GET /api/v1/visualizations`
- Added `POST /api/v1/visualizations`
- Added `DELETE /api/v1/visualizations/{visualization_id}`
- Added `GET /api/v1/ml/models/{model_id}/runs`
- Added `DELETE /api/v1/ml/models/{model_id}`
- Added owner-scoped `GET /api/v1/ml/models/{model_id}/feature-importance`
- Added owner-scoped `GET /api/v1/ml/models/{model_id}/actual-vs-predicted`
- Model chart data is recomputed from the saved model's original held-out split;
  results are capped at 1,000 samples by default (up to 5,000)
- Feature importance uses permutation importance for supervised models;
  actual-vs-predicted is available for regression models
- Added a unique Main Admin role index and query indexes in migration 003
  (migration 003 has now been applied)
- Added typed OpenAPI response schemas for both model chart endpoints
- Added `include_processed` to dataset listing, defaulting to current behavior,
  and included exact pagination totals
- Added validated limit/offset pagination and totals to admin jobs and audit logs
- Added a 15-second default frontend API timeout, with 120-second timeouts for
  upload, dataset processing, and model training
- Session restoration now surfaces errors and exits loading after a 12-second timeout
- Database-backed FastAPI routes and authorization database checks now run as
  synchronous handlers/dependencies, so blocking Supabase calls use FastAPI's
  threadpool rather than blocking the event loop
- Added a concurrency regression test proving slow dashboard database calls do
  not block the health endpoint
- Frontend tests: 13 passed; lint and production build pass
- Backend tests: 20 passed after the responsiveness fix
- Frontend now consumes dashboard, notifications, processing, profile updates,
  admin monitoring, visualization persistence, reports, and model history

The frontend agent still needs to integrate the model charts, processed dataset
listing option, and admin jobs/audit-log pagination.

## 9. Remaining Integration and Deployment Work

- Migration 004 is applied; the report worker implementation exists in
  `app/jobs/worker.py`. The remaining report gap is to run it and verify queued
  report completion and signed download in the deployed environment.
- ML model training and dataset processing remain synchronous; move these to durable
  jobs before accepting large datasets or production workload
- Run live end-to-end flows after frontend integration and worker verification

## 10. Frontend Agent Handoff Prompt

```text
Continue Predicta AI frontend work only in frontend/. Read IMPLEMENTATION_PLAN.md
and NEXT_PHASE_PLAN.md, inspect the current UI, and verify backend OpenAPI before
coding. Coordinate against the backend contracts in Section 11.

Do not modify backend code or migrations. Use only Supabase browser auth with the
public anon key; never use service-role credentials. Preserve the existing design,
API client and tests. Do not add demo data or treat the frontend as a security
boundary.

Implement the frontend work after the backend confirms and publishes these API
contracts:
- Add model chart calls and UI for GET
  /api/v1/ml/models/{model_id}/feature-importance and
  /api/v1/ml/models/{model_id}/actual-vs-predicted. Use actual models and charts.
  Actual-vs-predicted is regression-only; feature importance is unsupported for
  clustering. Handle unsupported responses distinctly from empty data.
- Add an option to include processed datasets in the dataset list and make
  processed outputs discoverable after reload. Preserve the current default list.
- Add pagination for admin jobs and audit logs using `limit`, `offset`, and
  `total` returned by the backend.
- Keep loading, error, empty, forbidden, and confirmation states. Do not hide a
  backend failure as an empty result.

Remove placeholders only when the corresponding UI and focused tests work. Run
`npm test`, `npm run lint`, and `npm run build`. Change only frontend files and
report changed files, results, and any remaining gaps.
```

## 11. Parallel Build Plan

The following implementation lanes can run concurrently because backend tasks
own separate route files. Keep one frontend owner for shared API client changes.

### Backend lane A — Typed ML chart responses (completed)

- Owner: backend agent A; edit `app/routes/ml.py` and focused ML contract tests.
- Add typed Pydantic response models for feature importance and actual-vs-predicted,
  including `model_id`, `items`, `evaluation_rows`, `sample_size`, and the current
  method/scoring/target fields. Item fields remain `feature`/`importance`/`std` or
  `actual`/`predicted`, respectively.
- Acceptance: `/openapi.json` exposes explicit item/response schemas; values and
  runtime behavior remain unchanged; relevant backend tests pass.

### Backend lane B — Processed dataset discovery (completed)

- Owner: backend agent B; edit `app/routes/datasets.py` and dataset route tests.
- Add an optional `include_processed` query parameter (default `false`). When true,
  include both processed and original datasets, while always enforcing owner and
  soft-delete filters. Preserve current behavior when omitted.
- Acceptance: tests cover default filtering, opt-in results, pagination, ownership,
  and deleted rows.

### Backend lane C — Admin list pagination (completed)

- Owner: backend agent C; edit `app/routes/admin.py` and focused tests. No new
  migration was needed for the initial pagination implementation; add created-at
  indexes later if production query plans warrant them.
- Add validated `limit`/`offset` parameters and `total` to `/admin/jobs` and
  `/admin/audit-logs`; retain admin authorization and newest-first ordering.
- Acceptance: tests cover page boundaries and totals; admin authorization remains
  in place.

### Frontend lane — Existing agent

- Own `frontend/` only. Integrate the two model charts, processed-dataset opt-in,
  and paginated admin jobs/audit logs after matching finalized backend schemas.
- Coordinate shared edits to `frontend/src/api/endpoints.js` in one branch/owner;
  do not split that file across agents.
- Acceptance: focused UI/API tests, `npm test`, lint, and production build pass.

### Integration / operations lane — remaining

- Verify migration 004 and its `claim_report_jobs` function exist in the deployed
- A one-shot report-worker poll connected successfully and returned zero claimed
  jobs, confirming the deployed claim RPC is reachable; there were no queued
  reports to exercise generation.
- Create a report through the authenticated app, run `python -m app.jobs.worker`
  separately, confirm it reaches `completed`, and confirm the owner can download
  it while another user cannot.
- Backend suite passes with 19 tests and OpenAPI has typed model chart schemas.
  Run frontend tests after the frontend lane is merged, then run authenticated
  end-to-end checks for dataset discovery and admin pagination.
