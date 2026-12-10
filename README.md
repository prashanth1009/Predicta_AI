# Predicta AI

Predicta AI is a secure data analytics and machine-learning platform. This repository implements the backend and database foundation before the React client.

## Development setup

See [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) for the backend-led implementation
sequence and frontend synchronization contracts.

```powershell
python -m venv .venv
.\\.venv\\Scripts\\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Set the Supabase values in `.env`, start the API, and open the interactive documentation:

```powershell
uvicorn app.main:app --reload
```

- API: http://localhost:8000
- Swagger: http://localhost:8000/docs
- OpenAPI: http://localhost:8000/openapi.json

Run the durable report worker in a separate process:

```powershell
python -m app.jobs.worker
```

The worker claims queued report records atomically through the Supabase migration
function and writes completed JSON reports to private Storage.

Supervised model charts use the saved holdout split from the model's original
training dataset. The API exposes feature permutation importance and regression
actual-vs-predicted series at:

- `GET /api/v1/ml/models/{model_id}/feature-importance`
- `GET /api/v1/ml/models/{model_id}/actual-vs-predicted`

Both endpoints are owner-scoped and return at most 1,000 evaluation samples by
default (adjustable up to 5,000 with `sample_size`). Feature importance is
permutation-based; it is unavailable for clustering models, and actual-vs-predicted
is available for regression models only.

Never expose `SUPABASE_SERVICE_ROLE_KEY` to the React application.

## React frontend

```powershell
Set-Location frontend
npm install
Copy-Item .env.example .env
npm run dev
```

The frontend reads `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_API_URL` from `frontend/.env`.

