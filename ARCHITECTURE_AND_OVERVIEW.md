# Predicta AI — Need, Use Cases & System Architecture

## 1. The Need (Problem Statement)
Teams, analysts, and students frequently work with raw CSV datasets that contain missing values, duplicates, or mixed column types. Turning that data into actionable predictions normally requires writing custom Python pipelines, managing model artifacts, building charts, and securing user data—all separately.

**Predicta AI** solves this by providing a unified, no-code/low-code analytics and machine-learning workspace with strict per-user data isolation, role-based administration, and real-time synchronization across Web and Mobile.

---

## 2. Core Uses & Capabilities
1. **Isolated Multi-User Workspaces:** Users register and sign in securely via Supabase Auth from any network; every dataset, model, prediction, and report is scoped strictly to its owner.
2. **CSV Validation & Data Preprocessing:** Upload UTF-8 `.csv` files (up to 25 MB), inspect row/column summaries, and clean data (drop/impute missing values with mean/median/mode, remove duplicates, convert numeric columns).
3. **No-Code Machine Learning Training:** Train **Regression**, **Classification**, and **Clustering** models directly from uploaded datasets using `scikit-learn` pipelines.
4. **Live Predictions & Model Evaluation:** Run single or batch predictions on trained models and inspect **Feature Importance** and **Actual vs. Predicted** charts.
5. **Asynchronous Report Generation:** Queue summary reports processed by a durable background worker (`app.jobs.worker`) and stored in private Supabase Storage.
6. **Role-Based Administration:** Dedicated admin console (`admin` / `main_admin`) to monitor platform statistics, audit logs, background jobs, and user status (active/suspended).

---

## 3. System Architecture

```mermaid
flowchart TB
    subgraph Clients
        Web["React Web App (frontend/)"]
        Mobile["Flutter App (mobile_app/)"]
    end

    subgraph Supabase["Supabase Cloud"]
        Auth["Supabase Auth (JWT)"]
        Realtime["Supabase Realtime"]
        PG["PostgreSQL + RLS (supabase/migrations/)"]
        Storage["Private Storage Buckets"]
    end

    subgraph Backend["FastAPI Backend (app/)"]
        API["FastAPI REST API (/api/v1/*)"]
        ML["Scikit-Learn ML & Processing Services"]
        Worker["Report Worker (app.jobs.worker)"]
    end

    Web -->|"Sign in / Realtime"| Auth
    Mobile -->|"Sign in / Realtime"| Auth
    Web <-->|"Live Table Sync"| Realtime
    Mobile <-->|"Live Table Sync"| Realtime

    Web -->|"Bearer JWT"| API
    Mobile -->|"Bearer JWT"| API

    API -->|"Verify JWT"| Auth
    API --> ML
    API -->|"Service Role"| PG
    API -->|"Service Role"| Storage
    Worker -->|"Claim Jobs & Save Reports"| PG
    Worker --> Storage
```

### Component Breakdown
- **`frontend/` (React + Vite):** Single-page web application with protected routes, `AdminRoute` guard, Recharts visualizations, and Supabase Realtime listeners.
- **`mobile_app/` (Flutter):** Cross-platform client sharing the exact same Supabase Auth/Realtime project and FastAPI `/api/v1/*` endpoints.
- **`app/` (Python FastAPI Backend):** Enforces JWT authentication, account suspension checks, RBAC (`require_admin`, `require_main_admin`), CSV validation, `scikit-learn` training/inference, and report job queuing.
- **`supabase/` (Database Migrations):** SQL schema, row-level security (RLS) policies, indexes, and atomic report-job claiming functions.

---

## 4. End-to-End Model Training Workflow
1. **Upload Dataset:** Navigate to **Datasets** and upload a UTF-8 `.csv` file (with column headers in row 1). Sample datasets are included in `sample_datasets/`.
2. **Preprocess (Optional):** Clean missing values or duplicates in **Datasets / Processing**.
3. **Train Model:** Open **ML Workspace**, select your dataset, choose `regression`, `classification`, or `clustering`, pick an algorithm, select feature columns and target column (for supervised models), and click **Train**.
4. **Predict & Report:** Use **Predictions** for inference and **Visualizations & Reports** to view charts and generate reports.
